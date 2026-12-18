/* 小店 AI 自動化 demos：共用小工具（LINE、評論、工作室接案三個 demo 共用；毛利試算頁有自己的一份）
   聯絡方式跟首頁 index.html 的 SITE_CONFIG.contact 一致；要換只改 CONTACT 這裡。 */
export const CONTACT = {
  line: 'https://line.me/ti/p/~gggn892',
  instagram: 'https://www.instagram.com/ying_43_pingu/',
  home: '../../#w-shop'
};

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const money = (n) => 'NT$' + Math.round(Number(n) || 0).toLocaleString('zh-TW');
export const WD = ['日', '一', '二', '三', '四', '五', '六'];
export const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* 台北時間的日期工具：一律用 YYYY-MM-DD 字串，避免時區問題 */
export const isoDate = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(d);
export const addDays = (iso, n) => isoDate(new Date(Date.parse(iso + 'T12:00:00+08:00') + n * 864e5));
export const weekday = (iso) => new Date(iso + 'T12:00:00Z').getUTCDay();
export const dLabel = (iso) => { const [, m, d] = iso.split('-'); return `${+m}/${+d}（${WD[weekday(iso)]}）`; };

/* 示範動畫的節奏：按「跳過動畫」或系統設定減少動態時，等待時間縮到很短 */
export const pace = { fast: false };
export const sleep = (ms) => new Promise((r) => setTimeout(r, pace.fast || reduced() ? Math.min(ms, 40) : ms));

let toastEl;
export function toast(msg, ms = 2400) {
  if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'toast'; toastEl.setAttribute('role', 'status'); document.body.appendChild(toastEl); }
  toastEl.textContent = msg; toastEl.classList.add('on');
  clearTimeout(toastEl._t); toastEl._t = setTimeout(() => toastEl.classList.remove('on'), ms);
}

/* 存在瀏覽器裡的示範資料（版本不同就重建） */
export function store(name, version, seed) {
  const KEY = 'demo-kit:' + name;
  let cur = null;
  return {
    get() {
      if (cur) return cur;
      try { const v = JSON.parse(localStorage.getItem(KEY)); if (v && v._v === version) cur = v; } catch (e) { /* 沒有資料 */ }
      if (!cur) cur = { _v: version, ...seed() };
      return cur;
    },
    save() { try { localStorage.setItem(KEY, JSON.stringify(cur)); } catch (e) { /* 只留在記憶體 */ } },
    reset(...a) { cur = { _v: version, ...seed(...a) }; this.save(); return cur; }
  };
}

/* 上方選單：四個小店 demo 互相切換 */
export function topnav(active) {
  const items = [
    [active ? `../../#w-${active}` : CONTACT.home, '← 作品集', 'home'],
    ['../line/', 'LINE 自動回覆＋預約', 'line'],
    ['../reviews/', '評論自動回覆', 'reviews'],
    ['../studio/', '工作室接案', 'studio'],
    ['../margin/', '毛利試算', 'margin']
  ];
  const el = document.createElement('header');
  el.className = 'topnav';
  el.innerHTML = `<div class="in"><a class="brand" href="${CONTACT.home}"><i></i>小店 AI 自動化</a><nav aria-label="切換 demo">${items.map(([h, t, k]) => `<a href="${h}"${k === active ? ' class="on" aria-current="page"' : ''}>${t}</a>`).join('')}</nav><span class="demo-flag">示範版・資料都是範例</span></div>`;
  document.body.prepend(el);
}

/* 頁尾的聯絡區：每個 demo 都是廣告，看完要知道下一步找誰 */
export function ctaBand(root, { title, text }) {
  const el = document.createElement('section');
  el.className = 'cta-band';
  el.id = 'contact';
  el.innerHTML = `<h2>${esc(title)}</h2><p>${esc(text)}</p>
    <div class="row"><a class="btn green" href="${CONTACT.line}" target="_blank" rel="noopener">LINE 聊聊</a><a class="btn" href="${CONTACT.instagram}" target="_blank" rel="noopener">IG 私訊</a><a class="btn ghost" href="${CONTACT.home}">看其他作品</a></div>`;
  root.appendChild(el);
}

/* 手機裡的聊天室 */
export function chat(box) {
  const add = (el) => { box.appendChild(el); box.scrollTop = box.scrollHeight; return el; };
  return {
    say(from, text, who) {
      const el = document.createElement('div');
      el.className = 'msg ' + from;
      if (who) { const w = document.createElement('span'); w.className = 'who'; w.textContent = who; el.appendChild(w); el.appendChild(document.createTextNode(text)); } else el.textContent = text;
      return add(el);
    },
    sys(text) { const el = document.createElement('div'); el.className = 'msg sys'; el.textContent = text; return add(el); },
    html(html) { const t = document.createElement('div'); t.innerHTML = html.trim(); return add(t.firstElementChild); },
    async typing(ms = 650) { const el = document.createElement('div'); el.className = 'msg bot typing'; el.textContent = '輸入中…'; add(el); await sleep(ms); el.remove(); },
    clear() { box.innerHTML = ''; },
    scroll() { box.scrollTop = box.scrollHeight; }
  };
}

/* 「真的上線怎麼串？」區塊：每個 demo 用同一個版型 */
export function connectSection(root, c) {
  const el = document.createElement('section');
  el.className = 'sec'; el.id = 'connect';
  el.innerHTML = `<div class="sec-h"><span class="label">真的上線怎麼串？</span><h2>${esc(c.title)}</h2><p>${esc(c.sub)}</p></div>
    <div class="flow">${c.flow.map((s) => `<div class="flow-step${s.you ? ' you' : ''}"><span class="ic" aria-hidden="true">${s.ic}</span><b>${esc(s.t)}</b><span>${esc(s.d)}</span></div>`).join('')}</div>
    <div class="facts3">
      <div class="fact"><h3>你要準備的</h3><ul>${c.prepare.map((x) => `<li>${x}</li>`).join('')}</ul></div>
      <div class="fact"><h3>上線時間</h3><div class="big">${esc(c.time.big)}</div><ol>${c.time.steps.map((x) => `<li>${x}</li>`).join('')}</ol></div>
      <div class="fact"><h3>每月費用</h3><table class="cost">${c.cost.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</table>${c.costNote ? `<p class="small muted" style="margin:8px 0 0">${c.costNote}</p>` : ''}</div>
    </div>
    ${c.more ? c.more.map((m) => `<details class="more"><summary>${esc(m.q)}</summary>${m.a}</details>`).join('') : ''}
    <p class="honest">${c.honest}</p>`;
  root.appendChild(el);
  return el;
}
