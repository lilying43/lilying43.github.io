/** @OnlyCurrentDoc */
/* Code.gs：LINE 訂位小幫手（Google Apps Script 版）
 *
 * 對話邏輯在 Bot.gs（和網站上的 demo 是同一份）。這個檔案負責：
 *   1. 接收 LINE 傳來的訊息（Webhook）→ 交給 Bot → 回覆客人
 *   2. 讀寫這張 Google 試算表：設定、常見問題、訂位、客人問題
 *   3. 定時工作：每 15 分鐘檢查要不要提醒明天的客人；每天早上 9 點傳今日總覽給老闆
 *
 * 安裝教學：https://lilying43.github.io/kit/line-booking-bot/
 * 需要的指令碼屬性（專案設定 → 指令碼屬性）：
 *   LINE_TOKEN   LINE Developers 後台發的 Channel access token（長期）
 *   WEBHOOK_KEY  執行 setup() 時自動產生，Webhook 網址後面要加 ?key=這串
 */

const SHEETS = { set: '設定', faq: '常見問題', book: '訂位', q: '客人問題' };
const BOOK_HEAD = ['編號', '日期', '時間', '人數', '稱呼', '電話', '來源', '狀態', '已提醒', '會到', 'LINE userId', '建立時間'];
const Q_HEAD = ['編號', '時間', '稱呼', '問題', '狀態', '回覆', 'LINE userId', '加進常見問題'];
const FAQ_HEAD = ['問題', '關鍵字（用、隔開）', '回答'];
const STATUS = { booked: '已預約', cancelled: '已取消', moved: '已改期' };
const STATUS_BACK = { 已預約: 'booked', 已取消: 'cancelled', 已改期: 'moved' };
// 老闆指令要整句符合，老闆才能用自己的 LINE 當客人測試（例如「明天晚上 7 點 2 位」會當成訂位）
const OWNER_CMD = /^(回覆\s*#?Q\d+\s|加入常見問題\s*#?Q\d+|(今天|今日|明天)(的?(訂位|預約|試聽))?[?？]?$|(待回覆|問題|不用|說明|指令|help)[?？]?$)/i;
const CARD_COLORS = { green: '#2E9B6A', blue: '#56708F', warn: '#C98A2B', bad: '#C0504D', dark: '#3B4A5E' };

const DEFAULT_SETTINGS = [
  ['店名', '範例・小森餐酒館', '顯示在訊息裡的店名'],
  ['簡稱', '小森餐酒館', '老闆回覆客人時的署名'],
  ['電話', '02-0000-0000', '人數太多或額滿時，請客人打這支'],
  ['預約名稱', '訂位', '訂位／預約'],
  ['單位', '位', '位／人'],
  ['位子說法', '位子', '位子／名額'],
  ['額滿說法', '訂滿', '訂滿／額滿'],
  ['營業日', '二、三、四、五、六、日', '用、隔開：日一二三四五六'],
  ['時段', '17:30、18:00、18:30、19:00、19:30、20:00、20:30、21:00', '可以訂的開始時間'],
  ['每個時段最多', 30, '同一時間最多接幾位（座位數）'],
  ['每組最多', 8, '超過請客人打電話'],
  ['每組佔用分鐘', 120, '一組客人大約用多久，用來算重疊的座位'],
  ['開放預約天數', 14, '可以訂幾天內'],
  ['最晚提前幾分鐘', 60, '開始前多久停止接受 LINE 訂位'],
  ['前一天提醒時間', '20:00', '前一天幾點傳提醒（15 分鐘內送出）'],
  ['附註', '位子保留 15 分鐘，會晚到請在這裡說一聲 🙏', '訂好、提醒時附上的話'],
  ['歡迎詞', '你好，這裡是小森餐酒館 🍷\n可以直接問價格、營業時間、停車，或按「我要訂位」，24 小時都能訂。', '加好友和打招呼時回覆；留白就不回'],
  ['預約按鈕文字', '我要訂位', '要和圖文選單上的文字一樣'],
  ['快速回覆', '我要訂位、營業時間、地址、停車', '回答下面出現的快速按鈕'],
  ['新預約通知老闆', '否', '是＝每筆新訂位都傳 LINE 給老闆（每則算 1 則推播）'],
  ['官方帳號ID', '', '例如 @123abcde；填了之後，問題通知會有「回覆」按鈕'],
  ['老闆登記密碼', '', '執行 setup 時自動產生；老闆用 LINE 傳「老闆登記 密碼」']
];
const DEFAULT_FAQS = [
  ['菜單價格', '菜單、價格、價錢、多少錢、menu、低消、價位', '📖 價格參考：\n・下酒小點 NT$180 起\n・主餐 NT$320–580\n・調酒 NT$280 起，無酒精特調 NT$200\n低消：每人一杯飲品'],
  ['營業時間', '營業時間、幾點、開到、公休、休息、有開、打烊、開門', '🕐 營業時間：\n週二到週日 17:30–24:00（最後點餐 23:00）\n週一公休'],
  ['地址交通', '地址、在哪、怎麼去、位置、捷運、交通', '📍 台北市範例區示範路 12 號 1 樓（範例地址）\n捷運範例站 2 號出口，走路 5 分鐘'],
  ['停車', '停車、車位、停哪、開車、機車', '🚗 店門口沒有停車位；走路 3 分鐘有範例路平面停車場（約 NT$40／小時）'],
  ['寵物', '狗、貓、寵物、毛孩', '🐶 可以！戶外座位歡迎毛孩；室內請用推車或提籠'],
  ['保留和遲到', '保留、遲到、訂金、晚到', '位子保留 15 分鐘，不收訂金。會晚到請在這裡說一聲就好 🙏']
];

/* ====================== LINE 傳訊息進來 ====================== */
function doPost(e) {
  const key = props_().getProperty('WEBHOOK_KEY');
  if (!key || !e || !e.parameter || e.parameter.key !== key) return text_('forbidden');
  let body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return text_('bad request'); }
  const events = (body.events || []).filter((ev) => ev.source && ev.source.type === 'user' && ev.source.userId
    && !(ev.deliveryContext && ev.deliveryContext.isRedelivery)); // Google 回給 LINE 的是轉址，LINE 會以為沒送到；重送的不處理，避免重複回覆
  if (!events.length) return text_('ok'); // LINE 後台按「Verify」時會送空的 events
  const lock = LockService.getScriptLock();
  lock.waitLock(25000); // 同一時間只處理一個，避免兩個人搶到同一個位子
  let ctx;
  try {
    ctx = load_();
    for (const ev of events) {
      try { handleEvent_(ctx, ev); } catch (err) { console.error(err && err.stack ? err.stack : err); }
    }
    persist_(ctx); // 先存進試算表，再回覆客人
  } finally { lock.releaseLock(); }
  send_(ctx);
  return text_('ok');
}
function doGet() { return text_('LINE 訂位小幫手運作中'); }

function handleEvent_(ctx, ev) {
  const userId = ev.source.userId;
  const S = ctx.data.settings;
  if (ev.type === 'follow') {
    if (S.welcome) ctx.replies.push({ token: ev.replyToken, messages: [toLine_({ type: 'text', text: S.welcome, quick: S.quick })] });
    return;
  }
  if (ev.type !== 'message' || !ev.message || ev.message.type !== 'text') return;
  const text = String(ev.message.text || '');

  const reg = norm(text).match(/^老闆登記\s*(\S+)/);
  if (reg) {
    const ok = S.ownerPass && reg[1] === S.ownerPass;
    if (ok) addOwner_(userId);
    ctx.replies.push({ token: ev.replyToken, messages: [toLine_({ type: 'text', text: ok ? '✅ 已登記為老闆。客人問題、取消訂位、每天早上的總覽都會傳到這裡。\n打「說明」看老闆指令。' : '密碼不對 🙏 請看試算表「設定」分頁的「老闆登記密碼」。' })] });
    return;
  }
  if (ownerIds_().includes(userId) && OWNER_CMD.test(norm(text))) {
    const r = ctx.bot.ownerCommand(text);
    ctx.replies.push({ token: ev.replyToken, messages: r.replies.map(toLine_) });
    for (const p of r.pushes) ctx.pushes.push({ to: p.to, messages: p.messages.map(toLine_) });
    return;
  }

  if (!ctx.touched.has(userId)) { // 同一批訊息裡的第二則，用記憶體裡最新的進度
    const cached = CacheService.getScriptCache().get('flow:' + userId);
    if (cached) ctx.data.flows[userId] = JSON.parse(cached);
    ctx.touched.add(userId);
  }
  const profile = { get displayName() { return displayName_(userId); } }; // 要用到才去問 LINE
  const r = ctx.bot.handle(userId, text, profile);
  ctx.replies.push({ token: ev.replyToken, messages: r.replies.map(toLine_) });
  for (const e2 of r.events) notifyOwner_(ctx, e2);
}

function notifyOwner_(ctx, e) {
  const owners = ownerIds_();
  if (!owners.length) return;
  const S = ctx.data.settings, B = S.booking, b = e.booking;
  let card = null;
  if (e.type === 'question') {
    card = { tone: 'warn', title: `❓ 客人問題 #${e.q.id}`, lines: [`${e.q.name}：${e.q.text}`], note: `直接打字回覆：回覆 #${e.q.id} 你的回答` };
    if (S.basicId) card.buttons = [{ label: '💬 回覆', uri: `https://line.me/R/oaMessage/${encodeURIComponent(S.basicId)}/?${encodeURIComponent(`回覆 #${e.q.id} `)}` }];
  } else if (e.type === 'cancel') {
    card = { tone: 'bad', title: `取消${B.noun}`, lines: [`${b.name}・${ctx.bot.dLong(b.date)} ${b.time}`, `${b.people} ${B.unit}・#${b.code}`], note: '座位已自動釋出，不用處理' };
  } else if (e.type === 'reschedule') {
    card = { tone: 'blue', title: '🔁 客人改時間', lines: [`${b.name}・${b.people} ${B.unit}`, `${e.from.date} ${e.from.time} → ${b.date} ${b.time}`], note: '試算表已自動更新' };
  } else if (e.type === 'booking' && S.notifyNew) {
    card = { tone: 'green', title: `🆕 新${B.noun}`, lines: [`${b.name}・${ctx.bot.dLong(b.date)} ${b.time}`, `${b.people} ${B.unit}・#${b.code}`] };
  }
  if (card) for (const to of owners) ctx.pushes.push({ to, messages: [toLine_({ type: 'card', ...card })] });
}

/* ====================== 定時工作 ====================== */
function everyQuarter() { // 每 15 分鐘：到了提醒時間，就提醒明天的客人
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return;
  let ctx;
  try {
    ctx = load_();
    for (const r of ctx.bot.due()) ctx.pushes.push({ to: r.to, messages: r.messages.map(toLine_) });
    persist_(ctx);
  } finally { lock.releaseLock(); }
  send_(ctx);
}
function morning() { // 每天早上 9 點：今天的訂位總覽傳給老闆
  const ctx = load_(), d = ctx.bot.today();
  const busy = ctx.data.bookings.some((b) => b.date === d && b.status === 'booked') || ctx.data.questions.some((q) => q.status === 'open');
  if (!busy) return; // 今天沒有訂位、也沒有待回覆的問題，就不傳（省推播則數）
  const msg = toLine_(ctx.bot.summary(d));
  for (const to of ownerIds_()) push_(to, [msg]);
}

/* ====================== 第一次設定 ====================== */
function setup() {
  const ss = SpreadsheetApp.getActive();
  ensureSheet_(ss, SHEETS.set, [['項目', '內容', '說明'], ...DEFAULT_SETTINGS], (sh) => { sh.getRange('B:B').setNumberFormat('@'); sh.setColumnWidth(1, 130); sh.setColumnWidth(2, 360); sh.setColumnWidth(3, 320); });
  ensureSheet_(ss, SHEETS.faq, [FAQ_HEAD, ...DEFAULT_FAQS], (sh) => { sh.setColumnWidth(1, 120); sh.setColumnWidth(2, 300); sh.setColumnWidth(3, 420); });
  ensureSheet_(ss, SHEETS.book, [BOOK_HEAD], (sh) => { sh.getRange('B:C').setNumberFormat('@'); sh.getRange('F:F').setNumberFormat('@'); });
  ensureSheet_(ss, SHEETS.q, [Q_HEAD], () => {});
  const p = props_();
  if (!p.getProperty('WEBHOOK_KEY')) p.setProperty('WEBHOOK_KEY', Utilities.getUuid().replace(/-/g, '').slice(0, 20));
  if (!p.getProperty('SEQ')) p.setProperty('SEQ', '100');
  const set = ss.getSheetByName(SHEETS.set), rows = set.getDataRange().getValues();
  let pass = '';
  for (let i = 0; i < rows.length; i++) if (rows[i][0] === '老闆登記密碼') {
    pass = String(rows[i][1] || '');
    if (!pass) { pass = String(Math.floor(100000 + Math.random() * 900000)); set.getRange(i + 1, 2).setValue(pass); }
  }
  for (const t of ScriptApp.getProjectTriggers()) if (['everyQuarter', 'morning'].includes(t.getHandlerFunction())) ScriptApp.deleteTrigger(t);
  ScriptApp.newTrigger('everyQuarter').timeBased().everyMinutes(15).create();
  ScriptApp.newTrigger('morning').timeBased().atHour(9).everyDays(1).inTimezone('Asia/Taipei').create();
  const msg = `✅ 設定完成\n\n1. 部署 → 新增部署作業 → 網頁應用程式（執行身分：我；誰可以存取：所有人）\n2. LINE 後台的 Webhook URL 填：部署網址 + ?key=${p.getProperty('WEBHOOK_KEY')}\n3. 老闆用 LINE 傳給官方帳號：老闆登記 ${pass}`;
  console.log(msg);
  try { SpreadsheetApp.getUi().alert(msg); } catch (err) { /* 從編輯器執行時沒有試算表畫面 */ }
  return msg;
}
function showWebhookUrl() {
  const key = props_().getProperty('WEBHOOK_KEY');
  let msg;
  if (!key) msg = '請先執行「第一次設定」（setup）';
  else {
    const url = ScriptApp.getService().getUrl() || '';
    msg = /\/exec$/.test(url)
      ? `Webhook URL（整串貼到 LINE Developers）：\n${url}?key=${key}\n\n如果和「部署」視窗顯示的網址不同，以部署視窗為準，後面一樣加 ?key=${key}`
      : `Webhook URL ＝「部署」時顯示的網頁應用程式網址（結尾是 /exec），後面加上：\n?key=${key}`;
  }
  console.log(msg);
  try { SpreadsheetApp.getUi().alert(msg); } catch (err) { /* 從編輯器執行時沒有試算表畫面 */ }
  return msg;
}
function onOpen() {
  SpreadsheetApp.getUi().createMenu('🤖 LINE 小幫手').addItem('第一次設定', 'setup').addItem('顯示 Webhook 網址', 'showWebhookUrl').addItem('現在檢查提醒', 'everyQuarter').addToUi();
}

/* ====================== 讀寫試算表 ====================== */
function load_() {
  const ss = SpreadsheetApp.getActive();
  const tz = ss.getSpreadsheetTimeZone() || 'Asia/Taipei';
  const data = { settings: readSettings_(ss, tz), faqs: readFaqs_(ss), bookings: readBookings_(ss, tz), questions: readQuestions_(ss), flows: {}, seq: Number(props_().getProperty('SEQ') || 100) };
  return { ss, tz, data, bot: createBot(data), replies: [], pushes: [], touched: new Set() };
}
const str_ = (v) => (v == null ? '' : String(v)).trim();
const list_ = (v) => str_(v).split(/[、,，\s]+/).map((x) => x.trim()).filter(Boolean);
function cellTime_(v, tz) {
  if (v instanceof Date) return Utilities.formatDate(v, tz, 'HH:mm');
  const m = str_(v).match(/^(\d{1,2})[:：](\d{2})$/);
  return m && +m[1] < 24 ? `${m[1].padStart(2, '0')}:${m[2]}` : '';
}
function cellDate_(v, tz) {
  if (v instanceof Date) return Utilities.formatDate(v, tz, 'yyyy-MM-dd');
  const s = str_(v);
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[/-](\d{1,2})$/);
  if (!m) return '';
  const today = isoOf(Date.now());
  let d = `${today.slice(0, 4)}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  if (d < addDays(today, -180)) d = `${+today.slice(0, 4) + 1}${d.slice(4)}`;
  return d;
}
function readSettings_(ss, tz) {
  const m = {};
  for (const [k, v] of ss.getSheetByName(SHEETS.set).getDataRange().getValues()) if (k) m[str_(k)] = v;
  const num = (v, d) => (Number(v) > 0 ? Number(v) : d);
  return {
    store: { name: str_(m['店名']), short: str_(m['簡稱']) || str_(m['店名']), phone: str_(m['電話']) },
    booking: {
      noun: str_(m['預約名稱']) || '訂位', unit: str_(m['單位']) || '位', seatWord: str_(m['位子說法']) || '位子', fullWord: str_(m['額滿說法']) || '訂滿',
      openDays: list_(m['營業日']).map((x) => '日一二三四五六'.indexOf(x.replace(/^(週|周|星期|禮拜)/, ''))).filter((i) => i >= 0),
      slots: list_(m['時段']).map((x) => cellTime_(x, tz)).filter(Boolean).sort(),
      capacity: num(m['每個時段最多'], 20), maxParty: num(m['每組最多'], 6), durationMin: num(m['每組佔用分鐘'], 120),
      daysAhead: num(m['開放預約天數'], 14), leadMin: num(m['最晚提前幾分鐘'], 60), remindAt: cellTime_(m['前一天提醒時間'], tz) || '20:00', note: str_(m['附註'])
    },
    quick: list_(m['快速回覆']), bookLabel: str_(m['預約按鈕文字']) || '我要訂位', welcome: str_(m['歡迎詞']),
    notifyNew: /^(是|要|y|yes|true|on|1)$/i.test(str_(m['新預約通知老闆'])), basicId: str_(m['官方帳號ID']), ownerPass: str_(m['老闆登記密碼'])
  };
}
function readFaqs_(ss) {
  return ss.getSheetByName(SHEETS.faq).getDataRange().getValues()
    .map((r, i) => ({ id: 'F' + (i + 1), q: str_(r[0]), keys: list_(r[1]), a: str_(r[2]), _row: i + 1 }))
    .slice(1).filter((f) => f.a);
}
const bookSig_ = (b) => JSON.stringify([b.code, b.date, b.time, b.people, b.name, b.phone, b.source, b.status, b.reminded, b.attend, b.userId]);
function readBookings_(ss, tz) {
  const vals = ss.getSheetByName(SHEETS.book).getDataRange().getValues();
  const oldest = addDays(isoOf(Date.now()), -2), out = [];
  for (let i = 1; i < vals.length; i++) {
    const r = vals[i], date = cellDate_(r[1], tz), time = cellTime_(r[2], tz);
    if (!date || !time || date < oldest) continue;
    const b = { id: 'R' + (i + 1), code: str_(r[0]) || 'R' + (i + 1), date, time, people: Math.max(1, Number(r[3]) || 1), name: str_(r[4]), phone: str_(r[5]), source: /line/i.test(str_(r[6])) ? 'line' : 'phone', status: STATUS_BACK[str_(r[7])] || 'booked', reminded: !!str_(r[8]), attend: !!str_(r[9]), userId: str_(r[10]) || null, createdAt: r[11] instanceof Date ? r[11].getTime() : Date.now() - 864e5, _row: i + 1 };
    b._sig = bookSig_(b);
    out.push(b);
  }
  return out;
}
const qSig_ = (q) => JSON.stringify([q.status, q.answer || '', q.learned || '']);
function readQuestions_(ss) {
  const vals = ss.getSheetByName(SHEETS.q).getDataRange().getValues(), out = [];
  for (let i = Math.max(1, vals.length - 200); i < vals.length; i++) {
    const r = vals[i];
    if (!str_(r[0])) continue;
    const q = { id: str_(r[0]), at: r[1] instanceof Date ? r[1].getTime() : 0, name: str_(r[2]), text: str_(r[3]), status: str_(r[4]) === '已回覆' ? 'answered' : 'open', answer: str_(r[5]), userId: str_(r[6]), learned: str_(r[7]) || undefined, _row: i + 1 };
    q._sig = qSig_(q);
    out.push(q);
  }
  return out;
}
function persist_(ctx) {
  const { ss, data } = ctx;
  const bs = ss.getSheetByName(SHEETS.book), fresh = [];
  for (const b of data.bookings) {
    const row = [b.code, b.date, b.time, b.people, b.name, b.phone || '', b.source === 'line' ? 'LINE' : '電話', STATUS[b.status] || '已預約', b.reminded ? '✓' : '', b.attend ? '✓' : '', b.userId || '', new Date(b.createdAt)];
    if (!b._row) fresh.push(row);
    else if (bookSig_(b) !== b._sig) bs.getRange(b._row, 1, 1, row.length).setValues([row]);
  }
  if (fresh.length) {
    const r = bs.getLastRow() + 1;
    bs.getRange(r, 2, fresh.length, 2).setNumberFormat('@'); // 日期、時間存成文字，試算表才不會自己改格式
    bs.getRange(r, 6, fresh.length, 1).setNumberFormat('@'); // 電話開頭的 0 不會不見
    bs.getRange(r, 1, fresh.length, fresh[0].length).setValues(fresh);
  }

  const qs = ss.getSheetByName(SHEETS.q), qNew = [];
  for (const q of data.questions) {
    const row = [q.id, new Date(q.at), q.name, q.text, q.status === 'answered' ? '已回覆' : '待回覆', q.answer || '', q.userId || '', q.learned ? '✓' : ''];
    if (!q._row) qNew.push(row);
    else if (qSig_(q) !== q._sig) qs.getRange(q._row, 1, 1, row.length).setValues([row]);
  }
  if (qNew.length) qs.getRange(qs.getLastRow() + 1, 1, qNew.length, qNew[0].length).setValues(qNew);

  const fNew = data.faqs.filter((f) => !f._row).map((f) => [f.q, f.keys.join('、'), f.a]);
  if (fNew.length) { const fs = ss.getSheetByName(SHEETS.faq); fs.getRange(fs.getLastRow() + 1, 1, fNew.length, 3).setValues(fNew); }

  props_().setProperty('SEQ', String(data.seq));
  const cache = CacheService.getScriptCache();
  for (const u of ctx.touched) {
    if (data.flows[u]) cache.put('flow:' + u, JSON.stringify(data.flows[u]), 1800); // 訂到一半，30 分鐘內有效
    else cache.remove('flow:' + u);
  }
}
function ensureSheet_(ss, name, rows, fmt) {
  let sh = ss.getSheetByName(name);
  if (sh && sh.getLastRow() > 0) return sh;
  if (!sh) sh = ss.insertSheet(name);
  fmt(sh);
  const width = Math.max(...rows.map((r) => r.length));
  sh.getRange(1, 1, rows.length, width).setValues(rows.map((r) => r.concat(Array(width - r.length).fill(''))));
  sh.setFrozenRows(1);
  sh.getRange(1, 1, 1, width).setFontWeight('bold').setBackground('#e8f5ee');
  return sh;
}

/* ====================== 老闆名單 ====================== */
function props_() { return PropertiesService.getScriptProperties(); }
function ownerIds_() { try { return JSON.parse(props_().getProperty('OWNER_IDS') || '[]'); } catch (e) { return []; } }
function addOwner_(id) { const l = ownerIds_(); if (!l.includes(id)) { l.push(id); props_().setProperty('OWNER_IDS', JSON.stringify(l)); } }

/* ====================== 和 LINE 溝通 ====================== */
function toLine_(m) {
  const qr = m.quick && m.quick.length ? { quickReply: { items: m.quick.slice(0, 13).map((l) => ({ type: 'action', action: { type: 'message', label: String(l).slice(0, 20), text: String(l) } })) } } : {};
  if (m.type === 'text') return { type: 'text', text: String(m.text).slice(0, 5000), ...qr };
  const body = m.lines.map((l) => ({ type: 'text', text: String(l), size: 'sm', wrap: true }));
  if (m.note) body.push({ type: 'text', text: String(m.note), size: 'xs', color: '#888888', wrap: true });
  const bubble = {
    type: 'bubble', size: 'kilo',
    header: { type: 'box', layout: 'vertical', backgroundColor: CARD_COLORS[m.tone] || CARD_COLORS.blue, paddingAll: '12px', contents: [{ type: 'text', text: String(m.title), color: '#FFFFFF', weight: 'bold', size: 'sm', wrap: true }] },
    body: { type: 'box', layout: 'vertical', spacing: 'sm', paddingAll: '12px', contents: body }
  };
  if (m.buttons && m.buttons.length) {
    bubble.footer = { type: 'box', layout: 'vertical', spacing: 'xs', paddingAll: '8px', contents: m.buttons.map((b, i) => ({ type: 'button', height: 'sm', style: i === 0 ? 'primary' : 'link', ...(i === 0 ? { color: '#06C755' } : {}), action: b.uri ? { type: 'uri', label: b.label.slice(0, 20), uri: b.uri } : { type: 'message', label: b.label.slice(0, 20), text: b.text } })) };
  }
  return { type: 'flex', altText: String(m.title).slice(0, 400), contents: bubble, ...qr };
}
function lineApi_(path, payload) {
  const token = props_().getProperty('LINE_TOKEN');
  if (!token) { console.error('還沒設定 LINE_TOKEN（專案設定 → 指令碼屬性）'); return 0; }
  const res = UrlFetchApp.fetch('https://api.line.me/v2/bot/' + path, { method: 'post', contentType: 'application/json', headers: { Authorization: 'Bearer ' + token }, payload: JSON.stringify(payload), muteHttpExceptions: true });
  const code = res.getResponseCode();
  if (code >= 300) console.error('LINE API ' + path + ' ' + code + ' ' + res.getContentText());
  return code;
}
function reply_(token, messages) { if (token && messages.length) lineApi_('message/reply', { replyToken: token, messages: messages.slice(0, 5) }); }
function push_(to, messages) { if (to && messages.length) lineApi_('message/push', { to, messages: messages.slice(0, 5) }); }
function send_(ctx) {
  if (!ctx) return;
  for (const r of ctx.replies) reply_(r.token, r.messages);
  for (const p of ctx.pushes) push_(p.to, p.messages);
}
function displayName_(userId) {
  const cache = CacheService.getScriptCache(), k = 'name:' + userId, hit = cache.get(k);
  if (hit != null) return hit;
  let name = '';
  try {
    const res = UrlFetchApp.fetch('https://api.line.me/v2/bot/profile/' + userId, { headers: { Authorization: 'Bearer ' + props_().getProperty('LINE_TOKEN') }, muteHttpExceptions: true });
    if (res.getResponseCode() === 200) name = JSON.parse(res.getContentText()).displayName || '';
  } catch (e) { /* 拿不到名字就不顯示快速按鈕 */ }
  cache.put(k, name, 21600);
  return name;
}
function text_(t) { return ContentService.createTextOutput(t); }
