/* 工作室接案 demo：三種工作室的範例價目表和案件（全部是範例資料） */
import { createStudio, isoOf, addDays, msAt, wday } from './flow.js?v=1';

const H = 36e5;
export const PRESETS = {
  photo: {
    tab: '📷 攝影工作室', icon: '📷', tagline: '個人形象照・商品攝影・活動側拍',
    studio: {
      name: '範例・光點攝影', short: '光點攝影', owner: '小光', phone: '02-0000-0000', email: 'hello@example.com',
      bank: '範例銀行（000）0000-000-000000', addr: '台北市範例區示範路 88 號 3 樓（範例地址）',
      w: { event: '拍攝', eventDay: '拍攝日', deliver: '交件', thing: '照片', making: '修圖中' },
      slots: [{ id: 'am', label: '上午', time: '10:00' }, { id: 'pm', label: '下午', time: '14:00' }],
      openDays: [0, 1, 3, 4, 5, 6], leadDays: 3, holdHours: 48, payDays: 3, makingBefore: false,
      prep: ['帶 2–3 套衣服（素色為主，避免細格紋和大 logo）', '有加購妝髮的話，妝髮師會提早 1 小時到', '想參考的照片風格，可以先回信傳給我們'],
      deliverNote: '照片都修好了！已經上傳到雲端相簿（範例連結），30 天內可以下載。',
      reviewNote: '如果喜歡這次的照片，可以花 30 秒幫我們留個 Google 評論嗎？對小工作室幫助很大 🙏'
    },
    price: {
      depositPct: 30,
      services: [
        { id: 'portrait', name: '個人形象照', unit: '小時', min: 1, max: 3, step: 1, def: 1, base: 3500, extra: 2500, days: 10, inc: '1 小時 15 張精修，每多 1 小時多 10 張' },
        { id: 'product', name: '商品攝影', unit: '件', min: 6, max: 40, step: 1, def: 10, per: 450, days: 7, inc: '每件 2 張：白底＋情境，最少 6 件' },
        { id: 'event', name: '活動／婚禮側拍', unit: '小時', min: 3, max: 10, step: 1, def: 4, per: 3800, days: 21, inc: '全部照片調色，另精修 50 張' }
      ],
      addons: [
        { id: 'makeup', label: '妝髮（含 1 次換造型）', short: '妝髮', price: 2000, for: ['portrait', 'event'] },
        { id: 'cutout', label: '商品去背', short: '去背', per: 80, for: ['product'] },
        { id: 'more', label: '加修 10 張', short: '加修', price: 1500, for: ['portrait', 'event'] },
        { id: 'rush', label: '急件（3 天內交件）', short: '急件', pct: 30, days: 3 },
        { id: 'far', label: '雙北以外外拍', short: '外縣市', manual: true }
      ]
    },
    script: { name: '王小姐', email: 'wang@example.com', service: 'portrait', qty: 2, addons: ['makeup'], slot: 'pm', note: '想拍 LinkedIn 和個人網站用的形象照，自然一點', last5: '20481' },
    seed: [
      { name: 'Amy', service: 'portrait', qty: 1, addons: [], slot: 'pm', dateIn: 6, stage: 'deposit', acceptedH: -20 },
      { name: '陳小姐', service: 'event', qty: 4, addons: ['makeup'], slot: 'am', dateIn: 4, stage: 'scheduled' },
      { name: '林先生', service: 'product', qty: 20, addons: ['cutout'], slot: 'pm', dateIn: -12, stage: 'billing', deliveredIn: -5, reminded: true },
      { name: '張先生', service: 'portrait', qty: 2, addons: ['makeup'], slot: 'am', dateIn: -20, stage: 'done' },
      { name: '黃小姐', service: 'event', qty: 6, addons: [], slot: 'pm', dateIn: -34, stage: 'done' }
    ]
  },

  design: {
    tab: '🎨 設計工作室', icon: '🎨', tagline: 'Logo・名片・菜單設計',
    studio: {
      name: '範例・小島設計', short: '小島設計', owner: '小島', phone: '02-0000-0000', email: 'hello@example.com',
      bank: '範例銀行（000）0000-000-000000', addr: '線上進行（範例）',
      w: { event: '開工', eventDay: '開工日', deliver: '交付', thing: '設計完稿', making: '設計中' },
      slots: [], openDays: [1, 2, 3, 4, 5], leadDays: 5, holdHours: 48, payDays: 5, makingBefore: false,
      prep: ['把品牌名稱、喜歡和不喜歡的參考圖，上傳到共用資料夾（範例連結）', '開工當天會寄一份 10 分鐘的問卷', '第一次提案：開工後 5 個工作天'],
      deliverNote: '完稿檔案已經放在共用資料夾（範例連結），印刷檔和網路用檔都有。',
      reviewNote: '如果喜歡這次的設計，可以花 30 秒幫我們留個 Google 評論嗎？對小工作室幫助很大 🙏'
    },
    price: {
      depositPct: 50,
      services: [
        { id: 'logo', name: 'Logo 設計', base: 16000, days: 21, inc: '3 款提案、2 次修改，交付 AI／PNG／SVG' },
        { id: 'card', name: '名片設計', unit: '款', min: 1, max: 5, step: 1, def: 1, base: 3000, extra: 1500, days: 7, inc: '雙面設計，含印刷檔' },
        { id: 'menu', name: '菜單設計', unit: '頁', min: 1, max: 12, step: 1, def: 4, per: 1800, days: 14, inc: '含 1 次修改、印刷檔' }
      ],
      addons: [
        { id: 'rev', label: '多 1 次修改', short: '加修改', price: 1500 },
        { id: 'src', label: '附原始檔（AI）', short: '原始檔', price: 2000, for: ['card', 'menu'] },
        { id: 'rush', label: '急件（交期減半）', short: '急件', pct: 40, half: true },
        { id: 'print', label: '印刷代辦', short: '印刷', manual: true }
      ]
    },
    script: { name: '陳先生', email: 'chen@example.com', service: 'logo', qty: 1, addons: ['rev'], slot: null, note: '早午餐店，想要溫暖、有手寫感的 Logo', last5: '73105' },
    seed: [
      { name: '周先生', service: 'card', qty: 2, addons: [], dateIn: 8, stage: 'deposit', acceptedH: -20 },
      { name: '好日子烘焙', service: 'logo', qty: 1, addons: [], dateIn: 3, stage: 'scheduled' },
      { name: '林小姐', service: 'menu', qty: 4, addons: ['src'], dateIn: -16, stage: 'billing', deliveredIn: -7, reminded: true },
      { name: '吳老闆', service: 'menu', qty: 6, addons: [], dateIn: -30, stage: 'done' },
      { name: '小樹咖啡', service: 'logo', qty: 1, addons: ['rev'], dateIn: -45, stage: 'done' }
    ]
  },

  wood: {
    tab: '🪵 客製木作', icon: '🪵', tagline: '客製餐桌・層架・砧板',
    studio: {
      name: '範例・樹下木作', short: '樹下木作', owner: '阿樹', phone: '02-0000-0000', email: 'hello@example.com',
      bank: '範例銀行（000）0000-000-000000', addr: '到府交貨（雙北）',
      w: { event: '交貨', eventDay: '交貨日', deliver: '交貨', thing: '家具', making: '製作中' },
      slots: [{ id: 'am', label: '上午', time: '10:00' }, { id: 'pm', label: '下午', time: '14:00' }],
      openDays: [2, 3, 4, 5, 6], leadDays: 21, holdHours: 48, payDays: 0, makingBefore: true,
      prep: ['量好擺放位置的尺寸，確認樓梯或電梯寬度', '交貨當天請預留 30 分鐘驗收', '實木會隨季節微微伸縮，是正常的'],
      deliverNote: '家具已經交貨完成，謝謝你耐心等它慢慢做好！保養方式附在信件最後（範例）。',
      reviewNote: '用起來還喜歡的話，可以花 30 秒幫我們留個 Google 評論嗎？對小工作室幫助很大 🙏'
    },
    price: {
      depositPct: 50,
      services: [
        { id: 'table', name: '客製餐桌', unit: 'cm', min: 120, max: 240, step: 10, def: 160, base: 24000, extra: 1500, days: 0, inc: '白橡木實木、植物油塗裝，保固 1 年' },
        { id: 'shelf', name: '牆面層架', unit: '層', min: 1, max: 6, step: 1, def: 3, per: 2400, days: 0, inc: '含壁掛五金、到府安裝' },
        { id: 'board', name: '砧板', unit: '個', min: 1, max: 20, step: 1, def: 2, per: 1200, days: 0, inc: '原木一體成型' }
      ],
      addons: [
        { id: 'walnut', label: '改胡桃木', short: '胡桃木', pct: 35, for: ['table', 'shelf'] },
        { id: 'install', label: '運送安裝（雙北）', short: '運送安裝', price: 1500, for: ['table'] },
        { id: 'engrave', label: '刻字', short: '刻字', per: 300, for: ['board'] },
        { id: 'far', label: '外縣市運送', short: '外縣市', manual: true }
      ]
    },
    script: { name: '吳先生', email: 'wu@example.com', service: 'table', qty: 180, addons: ['walnut', 'install'], slot: 'pm', note: '6 人餐桌，桌腳想要細一點', last5: '55820' },
    seed: [
      { name: '李小姐', service: 'shelf', qty: 4, addons: [], slot: 'am', dateIn: 26, stage: 'deposit', acceptedH: -20 },
      { name: '蔡先生', service: 'table', qty: 150, addons: ['install'], slot: 'pm', dateIn: 9, stage: 'scheduled' },
      { name: '方小姐', service: 'board', qty: 3, addons: ['engrave'], slot: 'am', dateIn: -3, stage: 'billing', deliveredIn: -3, reminded: true },
      { name: '鄭先生', service: 'table', qty: 200, addons: ['walnut', 'install'], slot: 'am', dateIn: -18, stage: 'done' },
      { name: '豆子咖啡', service: 'shelf', qty: 5, addons: [], slot: 'pm', dateIn: -40, stage: 'done' }
    ]
  }
};

/* 範例資料：價目表＋幾個不同階段的案件，讓看板一打開就有東西 */
export function seedData(key, nowMs) {
  const P = PRESETS[key];
  const data = { studio: JSON.parse(JSON.stringify(P.studio)), price: JSON.parse(JSON.stringify(P.price)), cases: [], seq: 1036 };
  const st = createStudio(data, { now: () => nowMs });
  const today = isoOf(nowMs);
  const openOn = (d) => { while (!data.studio.openDays.includes(wday(d))) d = addDays(d, 1); return d; };
  for (const s of P.seed) {
    const date = openOn(addDays(today, s.dateIn));
    const q = st.quote(s);
    const c = { id: 'C' + (++data.seq), mine: false, name: s.name, email: '', service: s.service, qty: q.qty, addons: s.addons, date, slot: s.slot || null, note: '', stage: s.stage, q, flags: {}, sent: 0 };
    c.createdAt = nowMs - (s.stage === 'deposit' ? -s.acceptedH + 2 : Math.max(3, 10 - s.dateIn)) * (s.stage === 'deposit' ? H : 864e5);
    if (s.stage !== 'inquiry') c.acceptedAt = s.stage === 'deposit' ? nowMs + s.acceptedH * H : c.createdAt + 2 * H;
    if (['scheduled', 'billing', 'done'].includes(s.stage)) { c.depositAt = c.acceptedAt + 20 * H; c.flags.depRem = true; }
    if (['billing', 'done'].includes(s.stage)) { c.flags.eve = true; c.flags.ask = true; }
    if (s.stage === 'billing') {
      c.deliveredAt = msAt(addDays(today, s.deliveredIn), '18:00');
      c.due = addDays(isoOf(c.deliveredAt), data.studio.payDays);
      if (s.reminded) c.flags.finRem = msAt(addDays(c.due, 1), '10:00') <= nowMs;
    }
    if (s.stage === 'done') { c.deliveredAt = msAt(addDays(date, Math.max(1, q.days)), '18:00'); c.paidAt = c.deliveredAt + 2 * 864e5; c.closedAt = c.paidAt; }
    data.cases.push(c);
  }
  return data;
}
