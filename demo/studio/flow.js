/* 工作室接案自動化：流程邏輯
   不碰畫面、不寄信：給它「價目表＋案件」，它回傳「該寄什麼信給客人、該通知老闆什麼、什麼時候自動提醒」。
   示範頁在瀏覽器裡跑它；正式版用同一套規則跑在 Google Apps Script（寄信用 Gmail、通知用 LINE）。

   data 長這樣：
   {
     studio: { name, short, owner, phone, email, bank, addr, w: { event, eventDay, deliver, thing, making },
               slots: [{ id, label, time }], openDays: [0-6], leadDays, holdHours, payDays, prep: [], deliverNote, reviewNote },
     price:  { depositPct, services: [{ id, name, unit, min, max, step, def, base, extra, per, days, inc }],
               addons: [{ id, label, price | per | pct, manual, days, half, for: [serviceId] }] },
     cases:  [{ id, name, email, service, qty, addons, date, slot, note, stage, q, createdAt, ... }],
     seq: 1040
   } */

const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
function parts(ms) { const o = {}; for (const p of fmt.formatToParts(new Date(ms))) o[p.type] = p.value; return o; }
export const WD = ['日', '一', '二', '三', '四', '五', '六'];
export const isoOf = (ms) => { const p = parts(ms); return `${p.year}-${p.month}-${p.day}`; };
export const hmOf = (ms) => { const p = parts(ms); return `${p.hour}:${p.minute}`; };
export const msAt = (iso, hm = '00:00') => Date.parse(`${iso}T${hm}:00+08:00`);
export const addDays = (iso, n) => isoOf(msAt(iso, '12:00') + n * 864e5);
export const wday = (iso) => new Date(msAt(iso, '12:00')).getUTCDay();
export const md = (iso) => `${+iso.slice(5, 7)}/${+iso.slice(8)}`;
export const dl = (iso) => `${md(iso)}（${WD[wday(iso)]}）`;
export const money = (n) => 'NT$' + Math.round(Number(n) || 0).toLocaleString('en-US');
const H = 36e5;
const r100 = (n) => Math.round(n / 100) * 100;

export const STAGES = [
  { id: 'inquiry', name: '詢價', hint: '等你按接案' },
  { id: 'deposit', name: '待訂金', hint: '檔期保留中' },
  { id: 'scheduled', name: '已排程', hint: '訂金已收' },
  { id: 'billing', name: '待尾款', hint: '已交件' },
  { id: 'done', name: '結案', hint: '' }
];
const HOLDS = ['inquiry', 'deposit', 'scheduled']; // 這些狀態會佔住檔期

export function createStudio(data, { now = () => Date.now() } = {}) {
  const S = () => data.studio, W = () => data.studio.w, P = () => data.price;
  const today = () => isoOf(now());
  const svc = (id) => P().services.find((s) => s.id === id) || P().services[0];
  const addonsFor = (sid) => P().addons.filter((a) => !a.for || a.for.includes(sid));
  const slotOf = (id) => S().slots.find((s) => s.id === id) || null;
  const when = (c) => { const s = slotOf(c.slot); return `${dl(c.date)}${s ? ' ' + s.time : ''}`; };
  const find = (id) => data.cases.find((c) => c.id === id);

  /* ---------- 報價：照價目表算，特殊需求標成「要老闆確認」 ---------- */
  function clampQty(sv, q) {
    if (!sv.unit) return 1;
    const st = sv.step || 1;
    q = Math.round(Number(q) || sv.def || sv.min);
    q = Math.min(sv.max, Math.max(sv.min, q));
    return sv.min + Math.round((q - sv.min) / st) * st;
  }
  const basePrice = (sv, q) => (!sv.unit ? sv.base : sv.per ? sv.per * q : sv.base + Math.round((q - sv.min) / (sv.step || 1)) * (sv.extra || 0));
  function quote(inp) {
    const sv = svc(inp.service), q = clampQty(sv, inp.qty);
    const qtyTxt = sv.unit ? `${q} ${sv.unit}` : '';
    const lines = [{ t: sv.name + (qtyTxt ? `（${qtyTxt}）` : ''), n: basePrice(sv, q) }];
    const chosen = addonsFor(sv.id).filter((a) => (inp.addons || []).includes(a.id));
    const manual = [];
    let days = sv.days;
    for (const a of chosen) {
      if (a.days != null) days = Math.min(days, a.days);
      if (a.half) days = Math.max(1, Math.ceil(days / 2));
      if (a.manual) { manual.push(a.label); lines.push({ t: a.label, n: null }); continue; }
      if (a.pct) continue;
      lines.push({ t: a.label + (a.per ? `（${qtyTxt}）` : ''), n: a.per ? a.per * q : a.price });
    }
    for (const a of chosen) if (a.pct && !a.manual) lines.push({ t: `${a.label}（+${a.pct}%）`, n: r100(lines[0].n * a.pct / 100) }); // 百分比加價只算在主要項目上
    let total = lines.reduce((s, l) => s + (l.n || 0), 0);
    if (inp.override != null && Number(inp.override) > 0) {
      const o = Math.round(Number(inp.override));
      if (o !== total) lines.push({ t: manual.length ? `${manual.join('、')}（老闆報價）` : '老闆調整', n: o - total });
      total = o;
    }
    const deposit = Math.min(total, r100(total * P().depositPct / 100));
    return { lines, total, deposit, balance: total - deposit, manual: inp.override != null ? [] : manual, days, qty: q, qtyTxt, sname: sv.name };
  }
  const svcLine = (c) => `${c.q.sname}${c.q.qtyTxt ? ' ' + c.q.qtyTxt : ''}${c.addons.length ? '＋' + addonsFor(c.service).filter((a) => c.addons.includes(a.id)).map((a) => a.short || a.label).join('＋') : ''}`;

  /* ---------- 檔期：避開公休、已經有人的時段 ---------- */
  function taken(d, slot, except) {
    return data.cases.some((c) => c.id !== except && HOLDS.includes(c.stage) && c.date === d && (!slot || !c.slot || c.slot === slot));
  }
  function openDates(n = 8) {
    const out = [];
    let d = addDays(today(), S().leadDays);
    for (let i = 0; out.length < n && i < 120; i++, d = addDays(d, 1)) {
      if (!S().openDays.includes(wday(d))) continue;
      const slots = S().slots.length ? S().slots.filter((s) => !taken(d, s.id)).map((s) => s.id) : (taken(d, null) ? [] : [null]);
      if (slots.length) out.push({ date: d, slots });
    }
    return out;
  }

  /* ---------- 要寄的信、要通知的卡片 ---------- */
  const O = () => ({ mails: [], cards: [], logs: [] });
  const quoteText = (c) => c.q.lines.map((l) => `・${l.t}：${l.n == null ? '另外報價' : (l.n < 0 ? '−' : '') + money(Math.abs(l.n))}`).join('\n');
  const payBtn = (c, kind) => ({ label: kind === 'dep' ? '我已匯訂金，回報末五碼' : '我已付尾款，回報末五碼', act: kind === 'dep' ? 'payDep' : 'payFin' });
  function mail(out, c, kind, at) {
    const s = S(), w = W(), hi = `${c.name} 你好，`;
    const T = {
      received: () => [`已收到你的詢價｜${s.short}`, `${hi}謝謝詢問！\n這是系統照價目表算的估價，${s.owner}確認檔期後會寄正式報價（通常 2 小時內）：\n${quoteText(c)}\n合計 ${money(c.q.total)}（訂金 ${P().depositPct}%：${money(c.q.deposit)}）${c.q.manual.length ? `\n「${c.q.manual.join('、')}」會另外報價。` : ''}\n📅 ${w.eventDay}：${when(c)}（先幫你留著）`],
      quote: () => [`報價單與訂金資訊｜${s.short} #${c.id}`, `${hi}檔期確認可以 🎉\n📅 ${w.eventDay}：${when(c)}\n${quoteText(c)}\n💰 總金額 ${money(c.q.total)}\n訂金 ${money(c.q.deposit)}，尾款 ${money(c.q.balance)} 於${w.deliver}${s.payDays ? `後 ${s.payDays} 天內` : '當天'}付清\n\n訂金請匯到：${s.bank}\n檔期保留到 ${dl(isoOf(c.acceptedAt + s.holdHours * H))} ${hmOf(c.acceptedAt + s.holdHours * H)}；匯款後按下面的按鈕回報末五碼就好。`, payBtn(c, 'dep')],
      depRem: () => [`小提醒：檔期保留到明天 ${hmOf(c.acceptedAt + s.holdHours * H)}｜${s.short}`, `${hi}提醒一下，${when(c)} 的${w.event}檔期幫你保留到明天 ${hmOf(c.acceptedAt + s.holdHours * H)}。\n已經匯款的話，按下面的按鈕回報末五碼就好；想改時間也可以直接回信 🙂`, payBtn(c, 'dep')],
      released: () => [`檔期已先釋出｜${s.short}`, `${hi}因為還沒收到訂金，${when(c)} 的檔期已經先釋出了。\n之後還想預約的話，重新填一次報價頁就可以，系統會告訴你最近可以的日期 🙂`],
      depNo: () => [`還沒查到訂金｜${s.short}`, `${hi}我們這邊還沒查到 ${money(c.q.deposit)} 的匯款（末五碼 ${c.lastDep || '—'}），可能銀行還在處理。\n方便的話再確認一下帳號，或回信附上匯款截圖，謝謝 🙏`, payBtn(c, 'dep')],
      confirmed: () => [`訂金收到了！${w.event}前準備清單｜${s.short}`, `${hi}訂金 ${money(c.q.deposit)} 收到了，${when(c)} 正式幫你排定 ✅\n\n準備清單：\n${s.prep.map((x) => '・' + x).join('\n')}\n\n📍 ${s.addr}\n（附件：加入行事曆）`, { label: '📅 加入行事曆', act: 'ics' }],
      eve: () => [`明天見！${w.event}提醒｜${s.short}`, `${hi}明天 ${when(c)} ${w.event}。\n📍 ${s.addr}\n再提醒一次：\n${s.prep.map((x) => '・' + x).join('\n')}\n臨時有狀況請直接回信，或打 ${s.phone}。`],
      delivered: () => [`你的${w.thing}好了＋尾款資訊｜${s.short}`, `${hi}${s.deliverNote}\n\n尾款 ${money(c.q.balance)}，請在 ${dl(c.due)}${s.payDays ? ' 前' : ' 當天'}匯到：${s.bank}\n匯款後按下面的按鈕回報末五碼就好，謝謝！`, payBtn(c, 'fin')],
      finRem: () => [`尾款小提醒｜${s.short}`, `${hi}不好意思打擾，提醒一下尾款 ${money(c.q.balance)}（原訂 ${dl(c.due)} 前）。\n如果已經匯了，按下面回報末五碼就好；有任何問題也歡迎直接回信 🙏`, payBtn(c, 'fin')],
      finRem2: () => [`尾款再次提醒｜${s.short}`, `${hi}再跟你確認一下尾款 ${money(c.q.balance)}（原訂 ${dl(c.due)} 前）。\n最近比較忙的話，回信告訴我們方便的時間就好；已經匯了的話，按下面回報末五碼 🙏`, payBtn(c, 'fin')],
      finNo: () => [`還沒查到尾款｜${s.short}`, `${hi}我們這邊還沒查到 ${money(c.q.balance)} 的匯款（末五碼 ${c.lastFin || '—'}），可能銀行還在處理。\n方便的話再確認一下，或回信附上匯款截圖，謝謝 🙏`, payBtn(c, 'fin')],
      thanks: () => [`謝謝你！可以幫我們留個評論嗎？｜${s.short}`, `${hi}尾款收到了，謝謝你選擇${s.short} 🙏\n${s.reviewNote}`, { label: '⭐ 留 Google 評論', act: 'review' }],
      declined: () => [`關於你的詢價｜${s.short}`, `${hi}謝謝詢問！很可惜 ${when(c)} 這個時間已經排滿了。\n最近可以的時間：${openDates(3).map((o) => dl(o.date) + (o.slots[0] ? ' ' + slotOf(o.slots[0]).time : '')).join('、')}\n方便的話直接回信告訴我們，會重新幫你報價 🙂`]
    }[kind]();
    const m = { id: `${c.id}-${kind}-${(c.sent = (c.sent || 0) + 1)}`, caseId: c.id, mine: !!c.mine, at: at || now(), subject: T[0], body: T[1], btn: T[2] || null, kind };
    out.mails.push(m);
    return m;
  }
  function card(out, c, kind, at) {
    const w = W(), q = c.q;
    const C = {
      new: () => ({ tone: q.manual.length ? 'warn' : 'blue', title: `🆕 新詢價 #${c.id}`, lines: [`${c.name}・${svcLine(c)}`, `📅 ${when(c)}`, `💰 自動估價 ${money(q.total)}（訂金 ${money(q.deposit)}）`].concat(c.note ? [`💬 ${c.note}`] : []), note: q.manual.length ? `⚠️「${q.manual.join('、')}」要另外報價：按「改報價」填總金額` : '照價目表算好了；要調整金額就按「改報價」', btns: [{ label: '✅ 接案', act: 'accept' }, { label: '✏️ 改報價', act: 'adjust' }, { label: '婉拒', act: 'decline' }] }),
      depRep: () => ({ tone: 'green', title: `💰 ${c.name} 回報已匯訂金`, lines: [`#${c.id}・${money(q.deposit)}`, `末五碼 ${c.lastDep}`], note: '看一下網銀，有收到就按確認', btns: [{ label: '✅ 確認收到', act: 'depOk' }, { label: '還沒看到', act: 'depNo' }] }),
      ask: () => ({ tone: 'blue', title: `📦 今天預計${w.deliver}：${c.name}`, lines: [`#${c.id}・${svcLine(c)}`, `${w.eventDay} ${dl(c.date)}`], note: `${w.deliver}後按下面，系統會寄${w.deliver}信＋尾款通知`, btns: [{ label: `📦 已${w.deliver}`, act: 'deliver' }] }),
      finRep: () => ({ tone: 'green', title: `💰 ${c.name} 回報已付尾款`, lines: [`#${c.id}・${money(q.balance)}`, `末五碼 ${c.lastFin}`], note: '有收到就按確認，系統會寄感謝信＋邀請評論', btns: [{ label: '✅ 確認收到，結案', act: 'finOk' }, { label: '還沒看到', act: 'finNo' }] }),
      overdue: () => ({ tone: 'warn', title: `⚠️ ${c.name} 的尾款逾期 7 天`, lines: [`#${c.id}・${money(q.balance)}`, '已自動提醒 2 次（逾期第 1 天、第 7 天）'], note: '系統不會再催了，建議你親自打個電話或傳個訊息' }),
      released: () => ({ tone: 'gray', title: '⌛ 檔期已自動釋出', lines: [`#${c.id} ${c.name}・${when(c)}`], note: `${S().holdHours} 小時內沒收到訂金，已寄信通知客人` })
    }[kind]();
    const k = { id: `${c.id}-${kind}-${(c.sent = (c.sent || 0) + 1)}`, caseId: c.id, at: at || now(), kind, state: C.btns ? 'open' : 'info', ...C };
    out.cards.push(k);
    return k;
  }
  const log = (out, at, ic, text, auto = true) => out.logs.push({ at, ic, text, auto });

  /* ---------- 客人送出詢價 ---------- */
  function submit(inp) {
    const out = O();
    const q = quote(inp);
    const c = { id: 'C' + (++data.seq), mine: !!inp.mine, name: String(inp.name || '').trim() || '客人', email: String(inp.email || '').trim(), service: svc(inp.service).id, qty: q.qty, addons: (inp.addons || []).filter((id) => addonsFor(svc(inp.service).id).some((a) => a.id === id)), date: inp.date, slot: inp.slot || null, note: String(inp.note || '').trim().slice(0, 120), stage: 'inquiry', q, createdAt: now(), flags: {} };
    data.cases.push(c);
    mail(out, c, 'received');
    card(out, c, 'new');
    log(out, now(), '🧾', `${c.name} 送出詢價（${svcLine(c)}）→ 自動寄確認信＋估價、通知你`);
    out.case = c;
    return out;
  }

  /* ---------- 老闆按按鈕 ---------- */
  function act(id, what, payload = {}) {
    const c = find(id), out = O(), w = W();
    if (!c) return out;
    const t = now();
    if (what === 'accept' && c.stage === 'inquiry') {
      if (payload.override != null) c.q = quote({ ...c, override: payload.override });
      c.stage = 'deposit'; c.acceptedAt = t;
      mail(out, c, 'quote');
      log(out, t, '✅', `你按了「接案」→ 自動寄報價單＋訂金資訊給 ${c.name}，檔期保留 ${S().holdHours} 小時`, false);
      out.done = payload.override != null ? `✅ 已用 ${money(c.q.total)} 接案，報價單已寄出` : '✅ 已接案，報價單和訂金資訊已寄給客人';
    } else if (what === 'decline' && c.stage === 'inquiry') {
      c.stage = 'declined'; c.closedAt = t;
      mail(out, c, 'declined');
      log(out, t, '🙏', `你按了「婉拒」→ 自動寄婉拒信，附上最近可以的日期`, false);
      out.done = '已婉拒，客氣的回信和其他可約日期已寄出';
    } else if (what === 'depOk' && c.stage === 'deposit') {
      c.stage = 'scheduled'; c.depositAt = t; c.depRep = null;
      if (msAt(addDays(c.date, -1), '10:00') <= t) c.flags.eve = true; // 太接近了，確認信裡已經有準備清單
      mail(out, c, 'confirmed');
      log(out, t, '📅', `你確認收到訂金 → 自動排進 Google 日曆、寄準備清單給 ${c.name}`, false);
      out.done = '✅ 已確認，排進日曆、準備清單已寄出';
    } else if (what === 'depNo' && c.stage === 'deposit') {
      c.depRep = null;
      mail(out, c, 'depNo');
      log(out, t, '🔎', `還沒查到訂金 → 自動寄信請 ${c.name} 再確認`, false);
      out.done = '已請客人再確認匯款';
    } else if (what === 'deliver' && c.stage === 'scheduled') {
      c.stage = 'billing'; c.deliveredAt = t; c.due = addDays(today(), S().payDays);
      mail(out, c, 'delivered');
      log(out, t, '📦', `你按了「已${w.deliver}」→ 自動寄${w.deliver}信＋尾款通知（期限 ${dl(c.due)}）`, false);
      out.done = `✅ 已${w.deliver}，尾款通知已寄出`;
    } else if (what === 'finOk' && c.stage === 'billing') {
      c.stage = 'done'; c.paidAt = t; c.finRep = null; c.closedAt = t;
      mail(out, c, 'thanks');
      log(out, t, '⭐', `你確認收到尾款 → 結案，自動寄感謝信＋邀請 ${c.name} 留評論`, false);
      out.done = '✅ 已結案，感謝信和評論邀請已寄出';
    } else if (what === 'finNo' && c.stage === 'billing') {
      c.finRep = null;
      mail(out, c, 'finNo');
      log(out, t, '🔎', `還沒查到尾款 → 自動寄信請 ${c.name} 再確認`, false);
      out.done = '已請客人再確認匯款';
    } else out.stale = true; // 這張卡片已經處理過了
    return out;
  }

  /* ---------- 客人回報匯款 ---------- */
  function client(id, what, payload = {}) {
    const c = find(id), out = O(), t = now();
    if (!c) return out;
    const last5 = String(payload.last5 || '').replace(/\D/g, '').slice(-5) || '00000';
    if (what === 'payDep' && c.stage === 'deposit' && !c.depRep) {
      c.depRep = { at: t }; c.lastDep = last5;
      card(out, c, 'depRep');
      log(out, t, '💰', `${c.name} 回報已匯訂金（末五碼 ${last5}）→ 通知你確認`);
    } else if (what === 'payFin' && c.stage === 'billing' && !c.finRep) {
      c.finRep = { at: t }; c.lastFin = last5;
      card(out, c, 'finRep');
      log(out, t, '💰', `${c.name} 回報已付尾款（末五碼 ${last5}）→ 通知你確認`);
    } else out.stale = true;
    return out;
  }

  /* ---------- 定時檢查：每 15 分鐘看一次有沒有該自動做的事 ---------- */
  function pending() {
    const l = [], s = S(), w = W();
    for (const c of data.cases) {
      if (c.stage === 'deposit' && !c.depRep) {
        if (!c.flags.depRem) l.push({ at: c.acceptedAt + 24 * H, c, k: 'depRem', label: `提醒 ${c.name} 匯訂金` });
        l.push({ at: c.acceptedAt + s.holdHours * H, c, k: 'release', label: `${c.name} 的檔期到期` });
      }
      if (c.stage === 'scheduled') {
        if (!c.flags.eve) l.push({ at: msAt(addDays(c.date, -1), '10:00'), c, k: 'eve', label: `${w.event}前一天提醒 ${c.name}` });
        if (!c.flags.ask) l.push({ at: msAt(addDays(c.date, c.q.days), '18:00'), c, k: 'ask', label: `問你 ${c.name} ${w.deliver}了沒` });
      }
      if (c.stage === 'billing' && !c.finRep) {
        if (!c.flags.finRem) l.push({ at: msAt(addDays(c.due, 1), '10:00'), c, k: 'finRem', label: `提醒 ${c.name} 付尾款` });
        else if (!c.flags.finRem2) l.push({ at: msAt(addDays(c.due, 7), '10:00'), c, k: 'finRem2', label: `${c.name} 尾款逾期一週，再提醒並通知你` });
      }
    }
    return l.sort((a, b) => a.at - b.at);
  }
  function run(p, out) {
    const { c, at } = p, w = W();
    if (p.k === 'depRem') { c.flags.depRem = true; mail(out, c, 'depRem', at); log(out, at, '⏰', `${c.name} 24 小時還沒匯訂金 → 自動寄提醒`); }
    if (p.k === 'release') { c.stage = 'expired'; c.closedAt = at; mail(out, c, 'released', at); card(out, c, 'released', at); log(out, at, '⌛', `${c.name} ${S().holdHours} 小時沒付訂金 → 自動釋出檔期、通知雙方`); }
    if (p.k === 'eve') { c.flags.eve = true; mail(out, c, 'eve', at); log(out, at, '🔔', `明天${w.event} → 自動寄行前提醒給 ${c.name}`); }
    if (p.k === 'ask') { c.flags.ask = true; card(out, c, 'ask', at); log(out, at, '📦', `預計${w.deliver}日 → 傳 LINE 問你${w.deliver}了沒`); }
    if (p.k === 'finRem') { c.flags.finRem = true; mail(out, c, 'finRem', at); log(out, at, '⏰', `${c.name} 的尾款過期 1 天 → 自動寄客氣的提醒`); }
    if (p.k === 'finRem2') { c.flags.finRem2 = true; mail(out, c, 'finRem2', at); card(out, c, 'overdue', at); log(out, at, '⚠️', `${c.name} 的尾款逾期 7 天 → 再提醒一次，並通知你親自聯絡`); }
  }
  function due() {
    const out = O(), t = now();
    for (let guard = 0; guard < 50; guard++) { // 一件事做完可能讓下一件到期，照時間順序一件一件做
      const p = pending().find((x) => x.at <= t);
      if (!p) break;
      run(p, out);
    }
    return out;
  }
  function nextAuto() { const t = now(); return pending().find((p) => p.at > t) || null; }

  function money2() { // 收款狀況
    let got = 0, wait = 0;
    for (const c of data.cases) {
      if (['scheduled', 'billing'].includes(c.stage)) got += c.q.deposit;
      if (c.stage === 'done') got += c.q.total;
      if (c.stage === 'deposit') wait += c.q.deposit;
      if (c.stage === 'billing') wait += c.q.balance;
    }
    return { got, wait };
  }

  return { quote, openDates, submit, act, client, due, nextAuto, pending, money: money2, when, svcLine, svc, addonsFor, slotOf, today, find };
}
