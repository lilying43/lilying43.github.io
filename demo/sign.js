/* 作者署名＋防搬運（每個 demo 共用）
   © 2026 小穎 HongYing Tu．https://lilying43.github.io/ 保留所有權利。
   1. 頁尾加作者卡：誰做的、怎麼找我。
   2. 如果這頁被搬到別的網域，頂端會出現「原作在這裡」的紅色橫幅，並附原始網址。 */
(function () {
  var HOME = 'https://lilying43.github.io/';
  var LINE = 'https://line.me/ti/p/~gggn892';
  var OWN = ['lilying43.github.io', 'localhost', '127.0.0.1', ''];
  var here = location.hostname;
  var original = HOME + location.pathname.replace(/^\/+/, '');

  function css(t) { var s = document.createElement('style'); s.textContent = t; document.head.appendChild(s); }
  css(
    '.hy-sign{max-width:960px;margin:40px auto 28px;padding:18px 20px;border:1px solid #d5e1db;border-radius:16px;background:#f5faf7;color:#10231c;font:15px/1.6 "Noto Sans TC","PingFang TC","Microsoft JhengHei",system-ui,sans-serif;display:flex;flex-wrap:wrap;gap:10px 18px;align-items:center;justify-content:space-between}' +
    '.hy-sign b{font-size:16px}.hy-sign small{display:block;color:#4b5f57;font-size:13px}' +
    '.hy-sign a{display:inline-flex;align-items:center;min-height:44px;padding:0 18px;border-radius:999px;background:#06c755;color:#fff;font-weight:700;text-decoration:none;white-space:nowrap}' +
    '.hy-sign a.alt{background:transparent;color:#1d6a55;border:1px solid #1d6a55}' +
    '.hy-sign .acts{display:flex;gap:8px;flex-wrap:wrap}' +
    '@media(max-width:700px){.hy-sign{margin:28px 12px 96px}}' +
    '.hy-stolen{position:sticky;top:0;z-index:2147483647;background:#d93f3a;color:#fff;padding:12px 16px;text-align:center;font:700 15px/1.5 system-ui,sans-serif}' +
    '.hy-stolen a{color:#fff;text-decoration:underline}'
  );

  function mount() {
    var card = document.createElement('aside');
    card.className = 'hy-sign';
    card.setAttribute('aria-label', '作者');
    card.innerHTML =
      '<div><b>這個 demo 是小穎 HongYing Tu 做的</b>' +
      '<small>想把同樣的自動化裝到你的店？傳 LINE 給我，聊聊你每天最花時間的事。</small>' +
      '<small>© 2026 HongYing Tu．原始網址 ' + HOME.replace('https://', '') + '．未經同意請勿轉載或改作</small></div>' +
      '<div class="acts"><a href="' + LINE + '" target="_blank" rel="noopener">LINE 找我</a>' +
      '<a class="alt" href="' + HOME + '#w-shop">看全部作品</a></div>';
    document.body.appendChild(card);

    if (OWN.indexOf(here) === -1 && location.protocol !== 'file:') {
      var bar = document.createElement('div');
      bar.className = 'hy-stolen';
      bar.innerHTML = '⚠ 這個頁面是未經授權的複製。原作者：小穎 HongYing Tu，原始頁面：<a href="' + original + '">' + original + '</a>';
      document.body.insertBefore(bar, document.body.firstChild);
    }
  }
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
})();
