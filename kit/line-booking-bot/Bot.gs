/* Bot.gs：LINE 訂位小幫手的對話邏輯（和網站 demo 是同一份程式）
   店的資料（營業時間、時段、常見問題…）都在試算表改，這個檔不用動。
   開發者備註：本檔由 demo/line/bot.js 去掉 export 產生，改邏輯請改 bot.js 再重新產生。 */
/* LINE 訂位小幫手：對話邏輯
   demo 頁面和正式版（Google Apps Script）用的是同一份邏輯。
   這個檔案不碰畫面、不碰網路：給它「誰說了什麼」，它回傳「要回什麼」和「要通知老闆什麼」。

   data 長這樣（demo 存在瀏覽器，正式版存在 Google 試算表）：
   {
     settings: { store: { name, short, phone, ... }, booking: { noun, unit, ... }, quick: [] },
     faqs: [{ id, q, keys: [], a }],
     bookings: [{ id, code, date, time, people, name, phone, userId, source, status, reminded, attend, createdAt }],
     questions: [{ id, userId, name, text, at, status, answer }],
     flows: { [userId]: 進行中的訂位流程 },
     seq: 0
   } */

const WD = ['日', '一', '二', '三', '四', '五', '六'];

/* ---------- 台北時間的日期工具（一律用 YYYY-MM-DD、HH:MM 字串） ---------- */
const FMT = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
function parts(ms) { const o = {}; for (const p of FMT.formatToParts(new Date(ms))) o[p.type] = p.value; return o; }
const isoOf = (ms) => { const p = parts(ms); return `${p.year}-${p.month}-${p.day}`; };
const hmOf = (ms) => { const p = parts(ms); return `${p.hour === '24' ? '00' : p.hour}:${p.minute}`; };
const msAt = (d, t) => Date.parse(`${d}T${t}:00+08:00`);
const addDays = (d, n) => isoOf(msAt(d, '12:00') + n * 864e5);
const wday = (d) => new Date(msAt(d, '12:00')).getUTCDay();
const dl = (d) => { const [, m, dd] = d.split('-'); return `${+m}/${+dd}（${WD[wday(d)]}）`; };
const mins = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const daysBetween = (a, b) => Math.round((msAt(b, '12:00') - msAt(a, '12:00')) / 864e5);

/* ---------- 讀懂客人打的字 ---------- */
function norm(s) {
  return String(s ?? '')
    .replace(/[０-９Ａ-Ｚａ-ｚ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
    .replace(/：/g, ':').replace(/／/g, '/').replace(/＃/g, '#').replace(/\u3000/g, ' ').trim();
}
const ZH = { 零: 0, 〇: 0, 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
function zhNum(s) {
  if (/^\d+$/.test(s)) return Number(s);
  const m = s.match(/^([一二兩三四五六七八九])?十([一二三四五六七八九])?$/);
  if (m) return (m[1] ? ZH[m[1]] : 1) * 10 + (m[2] ? ZH[m[2]] : 0);
  return s.length === 1 && s in ZH ? ZH[s] : NaN;
}
const N = '(\\d{1,2}|[一二兩三四五六七八九十]{1,3})';

function parseDate(t, today) {
  if (/大後天/.test(t)) return addDays(today, 3);
  if (/後天/.test(t)) return addDays(today, 2);
  if (/明天|明晚|明日|明早/.test(t)) return addDays(today, 1);
  if (/今天|今晚|今日|今早/.test(t)) return today;
  let m = t.match(/(下{1,2})?(?:這|本)?(?:個)?(?:週|周|星期|禮拜)([一二三四五六日天])/);
  if (m) {
    const target = '日一二三四五六'.indexOf(m[2] === '天' ? '日' : m[2]);
    const monday = addDays(today, -((wday(today) + 6) % 7));
    let d = addDays(monday, ((target + 6) % 7) + (m[1] ? 7 * m[1].length : 0));
    if (!m[1] && d < today) d = addDays(d, 7);
    return d;
  }
  m = t.match(/(\d{1,2})\s*[/月-]\s*(\d{1,2})/);
  if (m) return nextMatching(today, (d) => +d.slice(5, 7) === +m[1] && +d.slice(8) === +m[2]);
  m = t.match(/(\d{1,2})\s*(?:號|日)/);
  if (m) return nextMatching(today, (d) => +d.slice(8) === +m[1]);
  return null;
}
function nextMatching(today, ok) {
  for (let i = 0; i < 370; i++) { const d = addDays(today, i); if (ok(d)) return d; }
  return null;
}

function parseTime(t, slots = []) {
  const s = t.replace(/[差早晚少多快慢]一點|一點點/g, ' ');
  let h, m = 0, period = '';
  let x = s.match(/(\d{1,2}):(\d{2})/);
  if (x) { h = +x[1]; m = +x[2]; } else {
    x = s.match(new RegExp(`(早上|上午|中午|下午|傍晚|晚上|晚)?\\s*${N}\\s*點\\s*(?:(半)|${N}\\s*分|(\\d{2})(?!\\s*[位人個名]))?`));
    if (!x) return null;
    period = x[1] || ''; h = zhNum(x[2]);
    if (x[3]) m = 30; else if (x[4]) m = zhNum(x[4]); else if (x[5]) m = +x[5];
  }
  if (!(h >= 0 && h <= 24 && m >= 0 && m < 60)) return null;
  const hs = /下午|傍晚|晚/.test(period) && h < 12 ? [h + 12] : /中午/.test(period) ? [h < 6 ? h + 12 : h] : period ? [h] : h < 12 ? [h, h + 12] : [h];
  const c = hs.map((hh) => `${String(hh).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
  return c.find((x2) => slots.includes(x2)) || c[c.length - 1];
}

function parsePeople(t, loose = false) {
  let x = t.match(new RegExp(`${N}\\s*大\\s*${N}\\s*小`));
  if (x) return zhNum(x[1]) + zhNum(x[2]);
  x = t.match(new RegExp(`${N}\\s*(?:位|個人|人|名|個)(?!\\s*(?:小時|鐘頭|月|禮拜|星期))`));
  if (x) return zhNum(x[1]) || null;
  if (loose) { x = t.match(new RegExp(`^\\s*${N}\\s*$`)); if (x) return zhNum(x[1]) || null; }
  return null;
}

function parsePhone(t) {
  const d = t.replace(/[^\d]/g, '');
  return /^09\d{8}$/.test(d) || /^0[2-8]\d{7,8}$/.test(d) ? d : null;
}
const maskPhone = (p) => (p ? `${p.slice(0, 4)}***${p.slice(-3)}` : '');
const cleanName = (t) => t.replace(/^(我是|我叫|叫我|名字是|名字叫|姓名[:：]?|稱呼[:：]?)/, '').replace(/[，,。.!！~～]+$/, '').trim().slice(0, 20);
const QWORDS = /[?？]|嗎|呢|多少|怎麼|怎樣|如何|可以|能不能|可不可以|有沒有|是否|會不會|幾/;

/* 老闆回答過的問題 → 自動抓關鍵字，下次自動回 */
const FILLERS = ['請問', '想問', '問一下', '可不可以', '能不能', '可以', '有沒有', '是不是', '是否', '會不會', '要不要', '幫忙', '幫我', '準備', '提供', '安排', '一下', '你們', '我們', '這邊', '店裡', '如果', '的話', '需要', '自己'];
const LEXICON = ['蛋糕', '蠟燭', '發票', '統編', '會考', '衝刺', '停車', '寵物', '包場', '素食', '外帶', '外送', '刷卡', '現金', '行動支付', 'line pay', '插座', 'wifi', '包廂', '兒童椅', '嬰兒車', '無障礙', '開瓶費', '酒水', '冷氣', '電梯', '禮物', '包裝', '宅配', '運費', '退費', '請假', '補課', '教材', '作業', '停車場', '捷運', '過敏'];
function keysFrom(text) {
  let s = norm(text).toLowerCase();
  for (const f of FILLERS) s = s.split(f).join(' ');
  const chunks = s.split(/[\s,，.。!！?？、~～()（）「」:：;；]+|[嗎呢吧啊喔哦呀嘛]/)
    .map((c) => c.replace(/^[有想要只上去來在用把讓給跟和與及或請帶]+/, '').trim())
    .filter((c) => c.length >= 2 && c.length <= 10);
  const keys = new Set(chunks);
  for (const w of LEXICON) if (s.includes(w)) keys.add(w);
  return [...keys].slice(0, 6);
}

/* ---------- 訊息格式（demo 畫成 HTML；正式版轉成 LINE 的文字訊息和 Flex 卡片） ---------- */
const T = (text, quick) => ({ type: 'text', text, ...(quick && quick.length ? { quick: quick.slice(0, 13) } : {}) });
const CARD = (o) => ({ type: 'card', ...o });
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const BOOK_RE = /訂位|預約|預訂|訂桌|報名|想訂|要訂|幫我訂|還有位|有空位|有位子|有沒有位|試聽/;
const EXIT_RE = /^(取消(訂位|預約)?|不用了|算了|不訂了|不約了|先不要|不要了|不訂|結束)[!！。.～~]*$/;
const YES_RE = /^(確認|確認送出|送出|對|對的|好|好的|沒問題|ok|是|是的|正確|確定)[!！。.～~]*$/i;

function createBot(data, opt = {}) {
  const now = opt.now || (() => Date.now());
  const rand = opt.random || Math.random;
  const S = () => data.settings;
  const B = () => data.settings.booking;
  const today = () => isoOf(now());
  const uid = (p) => p + (++data.seq);
  const noun = () => B().noun;
  const unit = () => B().unit;
  const QUICK = () => S().quick || [];

  const dayWord = (d) => ['今天', '明天', '後天'][daysBetween(today(), d)] || '';
  const dLong = (d) => { const w = dayWord(d); return (w ? w + ' ' : '') + dl(d); };

  /* ---------- 座位 ---------- */
  const live = (ex) => data.bookings.filter((b) => b.status === 'booked' && b.id !== ex);
  function usedAt(d, minute, ex) {
    const dur = B().durationMin;
    return live(ex).filter((b) => b.date === d && mins(b.time) <= minute && minute < mins(b.time) + dur).reduce((a, b) => a + b.people, 0);
  }
  function leftAt(d, t, ex) {
    const s = mins(t); let peak = 0;
    for (let m = s; m < s + B().durationMin; m += 15) peak = Math.max(peak, usedAt(d, m, ex));
    return Math.max(0, B().capacity - peak);
  }
  const isOpen = (d) => B().openDays.includes(wday(d));
  const tooLate = (d, t) => msAt(d, t) <= now() + (B().leadMin ?? 60) * 6e4;
  function openSlots(d, people = 1, ex) {
    if (!isOpen(d)) return [];
    return B().slots.filter((t) => !tooLate(d, t)).map((t) => ({ time: t, left: leftAt(d, t, ex) })).filter((x) => x.left >= people);
  }
  function openDates(people = 1, ex, limit = 6) {
    const out = [];
    for (let i = 0; i <= B().daysAhead && out.length < limit; i++) { const d = addDays(today(), i); if (openSlots(d, people, ex).length) out.push(d); }
    return out;
  }
  function dateProblem(d, people, ex) {
    if (d < today()) return '這天已經過了，';
    if (d > addDays(today(), B().daysAhead)) return `目前只開放 ${B().daysAhead} 天內的${noun()}，`;
    if (!isOpen(d)) return `${dLong(d)} 公休，`;
    if (B().slots.every((t) => tooLate(d, t))) return `${dLong(d)} 已經來不及${noun()}了，`;
    if (!openSlots(d, people, ex).length) return `${dLong(d)} 已經${B().fullWord || '訂滿'}了，`;
    return '';
  }
  function timeProblem(d, t, people, ex) {
    if (!B().slots.includes(t)) return `${t} 沒有開放${noun()}，`;
    if (tooLate(d, t)) return `${dLong(d)} ${t} 來不及${noun()}了，`;
    const left = leftAt(d, t, ex);
    if (left < people) return left ? `${t} 只剩 ${left} ${unit()}，` : `${t} 已經滿了，`;
    return '';
  }

  /* ---------- 常見問題 ---------- */
  function matchFaq(t) {
    const low = t.toLowerCase(); let best = null, score = 0;
    for (const f of data.faqs) {
      const s = (f.keys || []).reduce((a, k) => { const kk = String(k).trim().toLowerCase(); return kk && low.includes(kk) ? a + Math.min(kk.length, 4) + 1 : a; }, 0);
      if (s > score) { best = f; score = s; }
    }
    return best;
  }

  /* ---------- 訂位流程 ---------- */
  function startFlow(userId, p, profile, out, prefix = '好的！') {
    const st = { date: p.date || null, time: p.time || null, people: p.people || null, name: null, phone: null };
    return next(userId, st, profile, out, (st.date || st.time || st.people) ? '' : prefix);
  }
  function next(userId, st, profile, out, prefix = '') {
    const b = B(), ex = st.reschedule;
    if (st.people && (st.people < 1 || st.people > b.maxParty)) { prefix += `每組最多 ${b.maxParty} ${unit()}，人數更多請直接打電話 ${S().store.phone} 🙏\n`; st.people = null; }
    if (st.date) { const e = dateProblem(st.date, st.people || 1, ex); if (e) { prefix += e; st.date = null; } }
    if (st.date && st.time) { const e = timeProblem(st.date, st.time, st.people || 1, ex); if (e) { prefix += e; st.time = null; } }
    st.ask = !st.date ? 'date' : !st.time ? 'time' : !st.people ? 'people' : !st.name ? 'name' : !st.phone ? 'phone' : 'confirm';
    data.flows[userId] = st;
    const sw = b.seatWord || '位子';
    if (st.ask === 'date') {
      const ds = openDates(st.people || 1, ex);
      if (!ds.length) { delete data.flows[userId]; out.replies.push(T(`${prefix}最近都${b.fullWord || '訂滿'}了 🙏 可以直接打電話 ${S().store.phone} 問問看。`, QUICK())); return out; }
      out.replies.push(T(`${prefix}請選${noun()}日期 👇`, ds.map(dLong)));
    } else if (st.ask === 'time') {
      const sl = openSlots(st.date, st.people || 1, ex);
      out.replies.push(T(`${prefix}${dLong(st.date)} 還有${sw}的時間：\n${sl.map((s) => `・${s.time}（剩 ${s.left} ${unit()}）`).join('\n')}\n請選時間 👇`, sl.map((s) => s.time)));
    } else if (st.ask === 'people') {
      const max = Math.min(b.maxParty, leftAt(st.date, st.time, ex));
      out.replies.push(T(`${prefix}${dLong(st.date)} ${st.time} 有${sw} ✅\n請問幾${unit()}？`, Array.from({ length: Math.min(max, 6) }, (_, i) => `${i + 1} ${unit()}`)));
    } else if (st.ask === 'name') {
      out.replies.push(T(`${prefix}${dLong(st.date)} ${st.time}・${st.people} ${unit()}，有${sw} ✅\n請問怎麼稱呼？`, profile && profile.displayName ? [profile.displayName.slice(0, 20)] : undefined));
    } else if (st.ask === 'phone') {
      out.replies.push(T(`${prefix}${st.name} 你好！留一支手機號碼，臨時有狀況才會聯絡你 📞`));
    } else {
      if (prefix.trim()) out.replies.push(T(prefix.trim()));
      out.replies.push(CARD({ tone: 'blue', title: st.reschedule ? `請確認新的${noun()}時間` : `請確認${noun()}資料`, lines: [`📅 ${dLong(st.date)} ${st.time}`, `👥 ${st.people} ${unit()}`, `🙋 ${st.name}`, `📞 ${maskPhone(st.phone)}`], note: b.note, buttons: [{ label: '✅ 確認送出', text: '確認送出' }, { label: '修改', text: '修改' }] }));
    }
    return out;
  }
  function continueFlow(userId, st, t, profile, out) {
    if (st.ask === 'cancel') {
      delete data.flows[userId];
      if (YES_RE.test(t) || /確定/.test(t)) return cancelBooking(userId, st.code, out);
      out.replies.push(T(`好的，${noun()}幫你保留著 🙂`, QUICK())); return out;
    }
    if (st.ask === 'confirm') {
      if (YES_RE.test(t)) return commit(userId, st, profile, out);
      if (/^(修改|重新|重填|改一下|要改)/.test(t)) { st.date = null; st.time = null; if (!st.reschedule) st.people = null; return next(userId, st, profile, out, '好的，重新選一次。'); }
    }
    const p = { date: parseDate(t, today()), time: parseTime(t, B().slots), people: parsePeople(t, st.ask === 'people') };
    let got = false;
    if (p.date) { st.date = p.date; got = true; }
    if (p.time) { st.time = p.time; got = true; }
    if (p.people) { st.people = p.people; got = true; }
    if (!got && (st.ask === 'name' || st.ask === 'phone')) {
      const ph = parsePhone(t);
      if (ph) { st.phone = ph; got = true; } else if (st.ask === 'phone' && /\d{3,}/.test(t)) {
        out.replies.push(T('電話好像不太對 😅 請輸入 09 開頭的手機（10 碼），或含區碼的市話。')); return out;
      } else if (st.ask === 'name' && !QWORDS.test(t)) { const n = cleanName(t); if (n) { st.name = n; got = true; } }
    }
    if (!got) {
      const f = matchFaq(t);
      if (f) { out.replies.push(T(f.a)); return next(userId, st, profile, out, '回到剛剛的' + noun() + '：'); }
      return next(userId, st, profile, out, '我沒看懂 😅 ');
    }
    return next(userId, st, profile, out, '');
  }
  function commit(userId, st, profile, out) {
    const e = timeProblem(st.date, st.time, st.people, st.reschedule);
    if (e) { st.time = null; return next(userId, st, profile, out, e); }
    let code; do { code = Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(rand() * CODE_CHARS.length)]).join(''); } while (data.bookings.some((x) => x.code === code));
    const b = { id: uid('B'), code, date: st.date, time: st.time, people: st.people, name: st.name, phone: st.phone, userId, source: 'line', status: 'booked', reminded: false, attend: false, createdAt: now() };
    data.bookings.push(b);
    delete data.flows[userId];
    if (st.reschedule) {
      const old = data.bookings.find((x) => x.id === st.reschedule);
      if (old) { old.status = 'moved'; old.movedTo = b.id; }
      out.events.push({ type: 'reschedule', from: old, booking: b });
    } else out.events.push({ type: 'booking', booking: b });
    out.replies.push(CARD({ tone: 'green', title: st.reschedule ? '✅ 時間改好了' : `✅ ${B().doneTitle || noun() + '完成'}`, lines: [`編號 #${b.code}`, `📅 ${dLong(b.date)} ${b.time}`, `👥 ${b.people} ${unit()}`], note: `前一天晚上 ${B().remindAt} 會再提醒你。${B().note || ''}`, quick: QUICK() }));
    return out;
  }

  /* ---------- 已經訂好的：查詢、改時間、取消、確認出席 ---------- */
  const mine = (userId) => data.bookings.filter((b) => b.userId === userId && b.status === 'booked' && msAt(b.date, b.time) > now()).sort((a, b) => msAt(a.date, a.time) - msAt(b.date, b.time));
  const findMine = (userId, code) => mine(userId).find((b) => b.code === String(code).toUpperCase());
  function myBookings(userId, out) {
    const l = mine(userId);
    if (!l.length) { out.replies.push(T(`目前沒有${noun()}喔。要${noun()}請按「${S().bookLabel}」。`, QUICK())); return out; }
    if (l.length === 1) {
      const b = l[0];
      out.replies.push(CARD({ tone: 'blue', title: `你的${noun()}`, lines: [`#${b.code}`, `📅 ${dLong(b.date)} ${b.time}`, `👥 ${b.people} ${unit()}`], buttons: [{ label: '改時間', text: `改時間 #${b.code}` }, { label: `取消${noun()}`, text: `取消${noun()} #${b.code}` }] }));
      return out;
    }
    out.replies.push(T(`你的${noun()}：\n${l.map((b) => `・${dLong(b.date)} ${b.time}，${b.people} ${unit()}（#${b.code}）`).join('\n')}`, l.flatMap((b) => [`改時間 #${b.code}`, `取消 #${b.code}`])));
    return out;
  }
  function askCancel(userId, code, out) {
    const b = findMine(userId, code);
    if (!b) { out.replies.push(T(`找不到編號 #${String(code).toUpperCase()} 的${noun()}，可以按「我的${noun()}」確認一下。`, QUICK())); return out; }
    data.flows[userId] = { ask: 'cancel', code: b.code };
    out.replies.push(CARD({ tone: 'warn', title: `確定要取消${noun()}嗎？`, lines: [`#${b.code}`, `📅 ${dLong(b.date)} ${b.time}`, `👥 ${b.people} ${unit()}`], buttons: [{ label: '確定取消', text: `確定取消 #${b.code}` }, { label: '先不要', text: '先不要' }] }));
    return out;
  }
  function cancelBooking(userId, code, out) {
    const b = findMine(userId, code);
    if (!b) { out.replies.push(T(`這筆${noun()}已經取消或找不到了 🙂`, QUICK())); return out; }
    b.status = 'cancelled'; b.cancelledAt = now();
    delete data.flows[userId];
    out.events.push({ type: 'cancel', booking: b });
    out.replies.push(T(`已取消 ${dLong(b.date)} ${b.time} 的${noun()}（#${b.code}）。\n謝謝你提早說，期待下次見 🙂`, QUICK()));
    return out;
  }
  function reschedule(userId, code, out, profile) {
    const b = findMine(userId, code);
    if (!b) { out.replies.push(T(`找不到編號 #${String(code).toUpperCase()} 的${noun()} 🙏`, QUICK())); return out; }
    return next(userId, { reschedule: b.id, people: b.people, name: b.name, phone: b.phone, date: null, time: null }, profile, out, '好的，幫你改時間。');
  }
  function pick(userId, out, verb, profile) {
    const l = mine(userId);
    if (!l.length) { out.replies.push(T(`目前沒有${noun()}喔 🙂`, QUICK())); return out; }
    if (l.length === 1) return verb === 'cancel' ? askCancel(userId, l[0].code, out) : reschedule(userId, l[0].code, out, profile);
    out.replies.push(T(`要${verb === 'cancel' ? '取消' : '改'}哪一筆？`, l.map((b) => `${verb === 'cancel' ? '取消' : '改時間'} #${b.code}`)));
    return out;
  }
  function attend(userId, code, out) {
    const b = findMine(userId, code);
    if (!b) { out.replies.push(T(`找不到這筆${noun()} 🙏`, QUICK())); return out; }
    const first = !b.attend; b.attend = true;
    if (first) out.events.push({ type: 'attend', booking: b });
    out.replies.push(T(`收到！${dLong(b.date)} ${b.time} 見 🙌`));
    return out;
  }

  /* ---------- 答不出來：轉給老闆 ---------- */
  function forward(userId, profile, text, out) {
    const q = { id: uid('Q'), userId, name: (profile && profile.displayName) || '客人', text, at: now(), status: 'open' };
    data.questions.push(q);
    out.events.push({ type: 'question', q });
    out.replies.push(T('這題我先幫你問老闆，回覆後會直接傳到這裡 🙏', QUICK()));
    return out;
  }

  /* ---------- 主程式：客人傳來一句話 ---------- */
  function handle(userId, raw, profile = {}) {
    const out = { replies: [], events: [] };
    const t = norm(raw).slice(0, 300);
    if (!t) return out;
    const st = data.flows[userId];
    let m;
    if ((m = t.match(/確定取消\s*#?([A-Z0-9]{4})/i))) return cancelBooking(userId, m[1], out);
    if ((m = t.match(/取消(?:訂位|預約|試聽)?\s*#([A-Z0-9]{4})/i))) return askCancel(userId, m[1], out);
    if ((m = t.match(/會準時到\s*#?([A-Z0-9]{4})/i))) return attend(userId, m[1], out);
    if ((m = t.match(/改(?:時間|日期|期)\s*#([A-Z0-9]{4})/i))) return reschedule(userId, m[1], out, profile);
    if (st && st.ask !== 'cancel' && EXIT_RE.test(t)) {
      delete data.flows[userId];
      out.replies.push(T(st.reschedule ? '好的，維持原本的時間 🙂' : `好的，這次先不${noun()}。需要時再按「${S().bookLabel}」就可以 🙂`, QUICK()));
      return out;
    }
    if (st) return continueFlow(userId, st, t, profile, out);
    if (/^(我要|我想|幫我)?取消(訂位|預約|試聽)?$/.test(t)) return pick(userId, out, 'cancel', profile);
    if (/^(我要|我想|幫我)?(改時間|改日期|改期|修改)$/.test(t)) return pick(userId, out, 'move', profile);
    if (/我的(訂位|預約|試聽)|查(詢)?(訂位|預約)/.test(t)) return myBookings(userId, out);
    if (/^(確認|確認送出|送出|確定)[!！。.]*$/.test(t)) { out.replies.push(T(`目前沒有要確認的${noun()}喔 🙂`, QUICK())); return out; }
    if (/^(先不要|不要|不用|沒事|沒關係)[!！。.～~]*$/.test(t)) { out.replies.push(T('好的 🙂')); return out; }

    const p = { date: parseDate(t, today()), time: parseTime(t, B().slots), people: parsePeople(t) };
    const faq = matchFaq(t);
    const wantBook = BOOK_RE.test(t);
    // 像在訂位：說了要訂、說了人數、或同時說了日期和時間。但「今天兩點有開嗎？」這種問句先回答問題。
    const looksBooking = wantBook || !!p.people || !!(p.date && p.time);
    const faqFirst = faq && QWORDS.test(t) && !p.people && !(wantBook && (p.date || p.time));
    if (looksBooking && !faqFirst) return startFlow(userId, p, profile, out);
    if (/^(嗨|hi|hello|哈囉|你好|您好|安安|在嗎|請問一下)[!！~～。.]*$/i.test(t)) { out.replies.push(T(S().welcome, QUICK())); return out; }
    if (/謝謝|感謝|thx|thank/i.test(t) && t.length <= 12) { out.replies.push(T('不客氣，期待見到你 🙂')); return out; }
    if (faq) { out.replies.push(T(faq.a, wantBook ? [S().bookLabel, ...QUICK().filter((q) => q !== S().bookLabel)] : QUICK())); out.faq = faq; return out; }
    if (/^(我想|我要)?問(問題|老闆|一下)?$/.test(t)) { out.replies.push(T('請直接打你的問題 🙂 我會先找答案，找不到就幫你問老闆。')); return out; }
    if (/^[\p{P}\p{S}\s]*$/u.test(t) || /^(好|好的|ok|嗯|喔|哦|收到|了解|知道了|讚)[!！~～。.]*$/i.test(t)) { out.replies.push(T('👌')); return out; }
    return forward(userId, profile, t, out);
  }

  /* ---------- 定時工作：前一天晚上提醒 ---------- */
  function due() {
    const list = [], n = now();
    for (const b of data.bookings) {
      if (b.status !== 'booked' || b.reminded || !b.userId) continue;
      const start = msAt(b.date, b.time), rAt = msAt(addDays(b.date, -1), B().remindAt);
      if (n < rAt || n >= start) continue;
      b.reminded = true;
      if (b.createdAt >= rAt) continue; // 提醒時間之後才訂的，客人剛訂完，不用再提醒
      list.push({ to: b.userId, booking: b, messages: [CARD({ tone: 'blue', title: `🔔 明天的${noun()}提醒`, lines: [`${b.name} 你好！提醒你明天的${noun()}：`, `📅 ${dl(b.date)} ${b.time}`, `👥 ${b.people} ${unit()}・#${b.code}`], note: B().note, buttons: [{ label: '✅ 會準時到', text: `會準時到 #${b.code}` }, { label: '改時間', text: `改時間 #${b.code}` }, { label: '取消', text: `取消${noun()} #${b.code}` }] })] });
    }
    return list;
  }
  function nextReminderAt() {
    const n = now();
    const ts = data.bookings.filter((b) => b.status === 'booked' && !b.reminded && b.userId).map((b) => ({ r: msAt(addDays(b.date, -1), B().remindAt), s: msAt(b.date, b.time), c: b.createdAt })).filter((x) => x.s > n && x.c < x.r && x.r > n).map((x) => x.r);
    return ts.length ? Math.min(...ts) : null;
  }

  /* ---------- 老闆那一邊 ---------- */
  function summary(d) {
    const l = data.bookings.filter((b) => b.date === d && b.status === 'booked').sort((a, b) => mins(a.time) - mins(b.time));
    const open = data.questions.filter((q) => q.status === 'open').length;
    return CARD({ tone: 'dark', title: `📋 ${dLong(d)}的${noun()}：${l.length} 組・${l.reduce((a, b) => a + b.people, 0)} ${unit()}`, lines: (l.length ? l.map((b) => `${b.time} ${b.name} ${b.people} ${unit()}${b.attend ? ' ✅' : ''}${b.source === 'phone' ? ' ☎️' : ''}`) : [isOpen(d) ? `還沒有${noun()}` : '公休日']).concat(open ? [`❓ 還有 ${open} 題客人問題等你回覆`] : []) });
  }
  function answer(qid, text) {
    const q = data.questions.find((x) => x.id === qid);
    if (!q || !String(text || '').trim()) return null;
    q.status = 'answered'; q.answer = String(text).trim(); q.answeredAt = now();
    return { to: q.userId, messages: [T(`關於你問的「${q.text.length > 24 ? q.text.slice(0, 24) + '…' : q.text}」\n${S().store.short}回覆：\n${q.answer}`, QUICK())] };
  }
  function learn(qid) {
    const q = data.questions.find((x) => x.id === qid);
    if (!q || !q.answer) return null;
    if (q.learned) return data.faqs.find((f) => f.id === q.learned) || null;
    const f = { id: uid('F'), q: q.text, keys: keysFrom(q.text), a: q.answer, learned: true };
    data.faqs.push(f); q.learned = f.id;
    return f;
  }
  /* 正式版：老闆在 LINE 打字下指令（demo 用按鈕） */
  function ownerCommand(raw) {
    const t = norm(raw); let m;
    if ((m = t.match(/^回覆\s*#?(Q\d+)\s+([\s\S]+)$/i))) {
      const id = m[1].toUpperCase(), push = answer(id, m[2]);
      if (!push) return { replies: [T(`找不到問題 #${id}`)], pushes: [] };
      return { replies: [T('✅ 已回覆給客人。\n要把這題加進常見問題，下次自動回答嗎？', [`加入常見問題 #${id}`, '不用'])], pushes: [push] };
    }
    if ((m = t.match(/^加入常見問題\s*#?(Q\d+)/i))) {
      const f = learn(m[1].toUpperCase());
      return { replies: [T(f ? `📚 已加進常見問題（關鍵字：${f.keys.join('、')}）。\n可以到試算表「常見問題」分頁修改。` : '這題還沒有回覆，先用「回覆 #Q編號 內容」回覆客人。')], pushes: [] };
    }
    if (/^(今天|今日)/.test(t)) return { replies: [summary(today())], pushes: [] };
    if (/^明天/.test(t)) return { replies: [summary(addDays(today(), 1))], pushes: [] };
    if (/^(待回覆|問題)/.test(t)) {
      const l = data.questions.filter((q) => q.status === 'open');
      return { replies: [T(l.length ? l.map((q) => `#${q.id} ${q.name}：${q.text}`).join('\n') + '\n\n回覆方式：回覆 #Q編號 內容' : '目前沒有待回覆的問題 👍')], pushes: [] };
    }
    if (/^不用/.test(t)) return { replies: [T('好的 👌')], pushes: [] };
    return { replies: [T('老闆指令：\n・今天／明天 → 看訂位\n・待回覆 → 還沒回的客人問題\n・回覆 #Q12 內容 → 回覆客人\n・加入常見問題 #Q12 → 下次自動回答')], pushes: [] };
  }

  return { handle, due, nextReminderAt, summary, answer, learn, ownerCommand, openSlots, openDates, leftAt, usedAt, isOpen, matchFaq, dLong, dayWord, today };
}
