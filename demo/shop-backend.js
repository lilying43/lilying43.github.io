/* 小店 demos 示範版後端：取代 Google Apps Script，全部在瀏覽器執行。
   店家、客人、評論、案件都是虛構範例；資料只存在這個瀏覽器，不寄信、不傳訊息。
   唯一的對外連線是毛利計算器讀取公開匯率。 */
(() => {
  'use strict';
  const RULES = [
    // 醫療效能：食品、一般商品、餐飲都不能宣稱
    {
      level: "red",
      group: "醫療效能",
      reason: "一般商品／食品不得宣稱醫療效能",
      words: [
        "治療",
        "治癒",
        "根治",
        "療效",
        "消炎",
        "殺菌",
        "抗癌",
        "防癌",
        "降血壓",
        "降血糖",
        "降血脂",
        "降膽固醇",
        "預防疾病",
        "改善失眠",
        "治失眠",
        "增強免疫力",
        "提升免疫力",
        "排毒",
        "解毒",
        "活血",
        "補腎",
        "壯陽",
        "護肝",
        "顧肝",
        "減肥",
        "瘦身",
        "變瘦",
        "會瘦",
        "吃不胖",
        "不發胖",
        "不復胖",
        "燃脂",
        "消脂",
        "溶脂",
        "抑制食慾",
        "幫助消化",
        "改善便秘",
        "降火",
        "消腫",
        "止痛",
        "藥效"
      ]
    },
    // 美容功效：沒有許可證明不要寫
    {
      level: "red",
      group: "美容功效",
      reason: "未經核可的美容功效宣稱",
      words: [
        "美白",
        "淡斑",
        "去斑",
        "除皺",
        "抗皺",
        "抗老",
        "逆齡",
        "凍齡",
        "回春",
        "緊緻拉提",
        "生髮",
        "防掉髮",
        "豐胸",
        "瘦臉",
        "小臉",
        "去痘",
        "消痘",
        "毛孔消失",
        "膠原蛋白增生",
        "換膚"
      ]
    },
    // 投資與金錢承諾
    {
      level: "red",
      group: "投資承諾",
      reason: "不提供投資建議或獲利保證",
      words: [
        "保證獲利",
        "穩賺",
        "穩賺不賠",
        "保本",
        "必漲",
        "飆股",
        "報酬率",
        "年化報酬",
        "投資建議",
        "被動收入保證",
        "躺著賺",
        "財富自由",
        "翻倍"
      ]
    },
    // 超出服務範圍的話題（以 Unicode 跳脫寫，頁面與原始碼都不會出現這些字）
    {
      level: "red",
      group: "超出服務範圍",
      reason: "本服務不涉及此類商品或話題",
      words: ["\u4fdd\u96aa", "\u4fdd\u55ae", "\u7406\u8ce0", "\u6295\u4fdd"]
    },
    // 絕對與誇大用語
    {
      level: "red",
      group: "絕對用語",
      reason: "絕對化或保證式用語容易被認定為誇大不實",
      words: [
        "最好",
        "最強",
        "最佳",
        "最便宜",
        "最低價",
        "全台最低",
        "最有效",
        "最頂級",
        "第一名",
        "第一品牌",
        "NO.1",
        "No.1",
        "唯一",
        "百分之百",
        "100%",
        "保證",
        "絕對",
        "零風險",
        "無副作用",
        "永久有效",
        "立即見效",
        "一次見效"
      ]
    },
    // 需要證據的說法：不能捏造
    {
      level: "amber",
      group: "需有根據",
      reason: "數字、排名、見證都要有真實來源，沒有就刪掉",
      words: [
        "好評如潮",
        "萬人推薦",
        "網友激推",
        "銷售第一",
        "銷量冠軍",
        "回購率",
        "滿意度",
        "見證",
        "親身實證",
        "醫師推薦",
        "專家推薦",
        "營養師推薦",
        "熱銷",
        "秒殺",
        "限量",
        "原價"
      ]
    }
  ];

  /* ========== 共用 ========== */
  const DAY = 864e5;
  const WD = ['日', '一', '二', '三', '四', '五', '六'];
  const iso = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(d);
  const today = () => iso(new Date());
  const addDays = (d, n) => iso(new Date(Date.parse(d + 'T12:00:00+08:00') + n * DAY));
  const weekday = (d) => new Date(d + 'T12:00:00Z').getUTCDay();
  const label = (d) => { const [, m, dd] = d.split('-'); return `${+m}/${+dd}（${WD[weekday(d)]}）`; };
  const at = (d, time) => new Date(`${d}T${time}:00+08:00`);
  const now = () => new Date().toISOString();
  const money = (n) => 'NT$' + Math.round(n).toLocaleString('zh-TW');
  const fail = (msg, status = 400) => { const e = new Error(msg); e.status = status; throw e; };
  const clip = (s, n) => String(s ?? '').trim().slice(0, n);

  function boxOf(name, seed) {
    const KEY = 'demo-shop:' + name; let cur = null;
    const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); if (v && v.v === 1) return v; } catch (e) { /* 沒有資料或停用儲存 */ } return cur; };
    return {
      get() { cur = read() || { v: 1, ...seed() }; return cur; },
      save() { try { localStorage.setItem(KEY, JSON.stringify(cur)); } catch (e) { /* 只留在記憶體 */ } },
      reset(...a) { cur = { v: 1, ...seed(...a) }; return cur; }
    };
  }

  const WORDS = RULES.flatMap((r) => r.words.map((w) => ({ w, level: r.level })));
  function blockers(text) {
    const s = String(text || ''); const low = s.toLowerCase(); const out = [];
    for (const { w, level } of WORDS) if (level === 'red' && (/[A-Za-z]/.test(w) ? low.includes(w.toLowerCase()) : s.includes(w))) out.push(w);
    return { red: out, todo: /【待補[^】]*】/.test(s) };
  }
  function mustBeClean(text, what) {
    const b = blockers(text);
    if (b.red.length) fail(`還有標紅的用語（${b.red[0]}），改掉後才能${what}`);
    if (b.todo) fail(`還有【待補】沒填，補上後才能${what}`);
  }
  function parseCsv(text) {
    const s = String(text || '').replace(/^\uFEFF/, ''); const rows = []; let row = []; let cell = ''; let q = false;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) { if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; } else if (c === '"') q = true;
      else if (c === ',' || c === '\t') { row.push(cell); cell = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; } else cell += c;
    }
    row.push(cell); rows.push(row);
    return rows.map((r) => r.map((x) => x.trim())).filter((r) => r.some(Boolean));
  }
  const toCsv = (rows) => '\uFEFF' + rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const toDate = (v) => { const m = String(v || '').match(/(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})/); return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : null; };
  const file = (body, filename, type) => ({ file: true, body, filename, type });

  /* 草稿都準備 3 個版本，按「重新產生」輪流換：親切 → 正式 → 簡短 → 回到親切 */
  const VERSIONS = ['親切', '正式', '簡短'];
  const verOf = (d) => (Number(d.ver) || 0) % VERSIONS.length;
  const verLabel = (d) => `第 ${verOf(d) + 1}／${VERSIONS.length} 版・${VERSIONS[verOf(d)]}`;
  const CONTACT = '【待補：聯絡方式】';

  /* ========== 毛利計算器 ========== */
  const FX_FALLBACK = {"date": "2026/12/17", "rates": {"JPY": 0.20432, "KRW": 0.024432, "USD": 33.103, "EUR": 35.462, "CNY": 4.9407, "HKD": 4.2273, "GBP": 42.326, "AUD": 21.162, "SGD": 25.424, "THB": 0.9736}};
  const CURS = ['JPY', 'KRW', 'USD', 'EUR', 'CNY', 'HKD', 'GBP', 'AUD', 'SGD', 'THB'];
  async function fx(force) {
    const KEY = 'demo-shop:fx';
    if (!force) { try { const c = JSON.parse(localStorage.getItem(KEY)); if (c && Date.now() - Date.parse(c.fetchedAt) < 6 * 36e5) return { ...c, cached: true }; } catch (e) { /* 重新抓 */ } }
    try {
      const r = await nativeFetch('https://open.er-api.com/v6/latest/TWD', { credentials: 'omit' }); const d = await r.json();
      if (d.result !== 'success') throw new Error('bad response');
      const rates = {}; for (const c of CURS) rates[c] = { mid: Number((1 / d.rates[c]).toPrecision(5)) };
      const out = { kind: 'mid', source: 'er-api', label: 'ExchangeRate-API', rates, fetchedAt: now(), errors: [] };
      try { localStorage.setItem(KEY, JSON.stringify(out)); } catch (e) { /* 不快取 */ }
      return out;
    } catch (e) {
      const rates = {}; for (const c of CURS) rates[c] = { mid: FX_FALLBACK.rates[c] };
      return { kind: 'mid', source: 'offline', label: `離線參考匯率（${FX_FALLBACK.date}）`, rates, fetchedAt: null, errors: ['offline'] };
    }
  }
  const PLATFORM = { shopee: '依蝦皮規定辦理', ruten: '依露天規定辦理', pinkoi: '依 Pinkoi 規定辦理', group: '【待補：團購退換貨規則】', custom: '【待補：退換貨規則】' };
  function listing(b) {
    const name = clip(b.product, 80) || '【待補：商品名稱】'; const origin = clip(b.origin, 20); const eta = clip(b.eta, 30) || '【待補：天數】';
    const feats = String(b.features || '').split(/[,，、\n]/).map((x) => x.trim()).filter(Boolean).slice(0, 8); const price = Number(b.price);
    const L = [`${name}${b.preorder ? `｜${origin || '【待補：國家】'}代購` : '｜現貨'}`, '', '商品特色', ...(feats.length ? feats : ['【待補：商品特色】']).map((f) => '・' + f), ''];
    if (clip(b.spec, 80)) L.push('規格：' + clip(b.spec, 80), '');
    L.push('價格：' + (price > 0 ? money(price) : '【待補：價格】'), '');
    if (b.platform === 'group') L.push('🛒 團購資訊', `・截止：${clip(b.deadline, 40) || '【待補：截止時間】'}`, `・成團：${Number(b.minQty) > 0 ? `滿 ${Number(b.minQty)} 件成團，未成團全額退款` : '【待補：成團件數】'}`, '');
    if (b.preorder) L.push('📦 代購／預購說明', `・下單後向${origin || '【待補：國家】'}訂購，預計 ${eta} 到貨，實際以物流狀況為準。`, '・售價已含國際運費與代購手續費，匯率大幅變動時會事先告知。');
    else L.push('📦 出貨說明', `・現貨，預計 ${eta} 出貨。`);
    L.push('・付款方式：【待補】', `・退換貨：${PLATFORM[b.platform] || PLATFORM.custom}。`, '', '有問題歡迎私訊詢問 🙏');
    return { text: L.join('\n'), source: 'template', note: '示範版使用內建範本' };
  }
  const margin = async (method, path, q, body) => {
    if (path === 'fx') return fx(q.get('force') === '1');
    if (path === 'listing') return listing(body);
    return fail('找不到這個功能', 404);
  };

  /* ========== Google 評論小幫手 ========== */
  const STORE = { name: '範例・巷口早午餐', sign: '巷口早午餐' };
  const TOPICS = [
    ['餐點口味', /好吃|難吃|口味|味道|酥|很香|鹹|冷掉|軟爛/], ['份量', /份量|吃不飽/], ['服務', /服務|店員|態度|親切|熱情|老闆|笑容|貼心/],
    ['等候時間', /等了|出餐|排隊|等很久|太久/], ['價格', /價格|價錢|便宜|貴|CP ?值/i], ['環境衛生', /乾淨|環境|座位|髒|黏|頭髮|消毒|蟲/], ['停車交通', /停車|捷運|交通/]
  ];
  const URGENT = /頭髮|蟲|拉肚子|食物中毒|過期|發霉|異物|受傷/;
  function analyse(rating, text) {
    const sentiment = rating >= 4 ? 'positive' : rating === 3 ? 'neutral' : 'negative';
    const lab = sentiment === 'negative' ? '負評' : sentiment === 'neutral' ? '普通' : /不過|但|可惜|雖然|有點|建議|希望/.test(text) ? '好評但有建議' : '好評';
    return { sentiment, label: lab, topics: TOPICS.filter(([, re]) => re.test(text)).map(([t]) => t), urgent: sentiment === 'negative' && URGENT.test(text) };
  }
  // 負評：依抱怨的主題 [親切, 正式, 簡短]。不辯解、不承諾補償
  const SORRY = {
    urgent: ['您好，用餐時發生這樣的狀況，真的非常抱歉。我們會立刻檢查備餐流程，並和當天的夥伴確認處理方式。', '您好，對於這次的狀況，我們向您致上歉意。您反映的問題我們非常重視，會清查當天的備餐過程與現場處理方式。', '發生這樣的狀況，真的非常抱歉。謝謝您告訴我們，我們會馬上檢查備餐流程。'],
    等候時間: ['您好，讓您等候太久，真的很抱歉。尖峰時段的出餐流程我們正在重新安排。', '您好，讓您久候，我們向您致歉。出餐流程與等候時的說明，我們會重新檢視。', '讓您等這麼久，真的很抱歉。謝謝您告訴我們，尖峰時段的出餐我們會想辦法改善。'],
    外送: ['您好，外送讓您等這麼久，真的很抱歉。出餐和交接的時間，我們會重新確認。', '您好，外送讓您久候，我們向您致歉。出餐、包裝與交接的流程，我們會重新檢視。', '外送讓您等這麼久，真的很抱歉。謝謝您告訴我們，出餐和保溫我們會想辦法改善。'],
    環境衛生: ['您好，店裡的環境讓您不舒服，真的很抱歉。我們會加強每個時段的清潔。', '您好，店裡的環境沒有維持好，我們向您致歉。清潔的頻率與方式，我們會重新檢視。', '店裡沒有整理好，真的很抱歉。謝謝您提醒，我們會把清潔做得更仔細。'],
    餐點口味: ['您好，這次的餐點沒有讓您滿意，真的很抱歉。我們會和廚房確認並調整。', '您好，餐點沒有達到您的期待，我們向您致歉。從製作到交到您手上的過程，我們會和廚房逐一確認。', '沒讓您吃到該有的味道，真的很抱歉。謝謝您告訴我們，我們會和廚房一起改進。'],
    點錯餐: ['您好，餐點和您點的不一樣，真的很抱歉。我們會和當天的夥伴確認，出餐前多核對一次。', '您好，餐點與您點的內容不符，我們向您致歉。點餐與出餐的核對方式，我們會重新檢視。', '餐點做錯了，真的很抱歉。謝謝您告訴我們，之後出餐前會再核對一次。'],
    服務: ['您好，當天的服務讓您覺得不舒服，真的很抱歉。我們會和夥伴確認當時的狀況。', '您好，當天的服務讓您感受不佳，我們向您致歉。現場的應對方式，我們會和夥伴一起檢討。', '當天的服務讓您不舒服，真的很抱歉。謝謝您告訴我們，我們會和夥伴一起檢討。'],
    其他: ['您好，這次沒有讓您滿意，真的很抱歉。我們會確認當時的狀況並改進。', '您好，這次的用餐經驗不如預期，我們向您致歉。當天的狀況，我們會和夥伴逐一確認。', '這次沒讓您滿意，真的很抱歉。謝謝您告訴我們，我們會改進。']
  };
  // 好評：依稱讚的主題 [正式, 簡短]
  const THANKS = {
    餐點口味: ['您對餐點的肯定，我們會轉達給廚房夥伴。', '您吃得開心，我們就有動力。'], 份量: ['份量能讓您滿意，我們很高興。', '能讓您吃飽，我們就放心了。'],
    服務: ['您對服務的肯定，我們會轉達給現場夥伴。', '這則評論我們會念給夥伴聽。'], 等候時間: ['能讓您不必久候，我們很高興。', '我們會繼續快快出餐。'],
    價格: ['價格能讓您覺得實在，我們很高興。', '能讓您覺得划算，我們就放心了。'], 環境衛生: ['能讓您用餐時覺得舒服，是我們每天整理環境的目標。', '我們會繼續把店裡顧得乾乾淨淨。'],
    停車交通: ['位置方便，能讓您輕鬆抵達，我們很高興。', '很高興您一下就找到我們。'], 其他: ['知道您用餐愉快，我們很高興。', '您吃得開心，我們就開心。']
  };
  // 好評裡夾帶的抱怨 [正式, 簡短]
  const NOTED = {
    餐點口味: ['您提到的餐點狀況，我們會請廚房再確認。', '餐點的部分我們會再調整。'], 份量: ['您提到的份量，我們會再評估。', '份量我們會再看看。'],
    服務: ['您提到的服務細節，我們會和夥伴確認。', '服務的部分我們會再加強。'], 等候時間: ['等候較久的部分，我們會重新檢視出餐流程。', '等候的時間我們會想辦法縮短。'],
    價格: ['您對價格的想法，我們會一併參考。', '價格的想法我們收到了。'], 環境衛生: ['您提到的座位與環境，我們會再調整。', '座位和環境我們會再調整。'],
    停車交通: ['停車較不方便的部分，我們會把附近的停車資訊補上。', '停車資訊我們會補上。'], 其他: ['您提出的建議，我們會認真評估。', '您的建議我們收到了。']
  };
  const NOUN = { 餐點口味: '口味', 份量: '份量', 服務: '服務', 等候時間: '等候時間', 價格: '價格', 環境衛生: '環境', 停車交通: '停車問題' };
  const GRIPE = /不過|可惜|只是|有點|偏貴|太貴|[很太超好]慢|排隊|等了|等很久|太久|擠|不能|冷掉|軟掉|太[鹹甜淡油辣酸硬]|難吃|不好|不便|髒|黏|吃不飽|不夠|很吵|太吵|建議|希望能|希望可以/;
  const NOT_GRIPE = /雖然.*但|不會太|不用[等排]|不必[等排]|不能錯過|不好意思/;
  // 好評裡也會夾帶抱怨：逐句分開看，回覆才對得上內容
  function aspects(text) {
    const count = new Map(); let gripe = ''; let loose = false;
    const parts = text.replace(/不但|不只是/g, '不只').replace(/雖然([^，。！？\n]*)，但/g, '雖然$1但').split(/[，。！？；\n]/)
      .flatMap((c) => (NOT_GRIPE.test(c) ? [c] : c.split(/(?=但|不過|可惜|只是)/))).map((c) => c.trim()).filter(Boolean);
    for (const c of parts) {
      const on = TOPICS.filter(([, re]) => re.test(c)).map(([t]) => t);
      if (!NOT_GRIPE.test(c) && (GRIPE.test(c) || /^但/.test(c))) { if (on.length) gripe = gripe || on[0]; else loose = true; } else on.forEach((t) => count.set(t, (count.get(t) || 0) + 1));
    }
    return { praise: [...count].sort((a, b) => b[1] - a[1]).map(([t]) => t), gripe: gripe || (loose ? '其他' : '') };
  }
  function replyFor(r, ver = 0) {
    const { sentiment, label: lab, topics, urgent } = r.analysis; const has = (t) => topics.includes(t); const end = `— ${STORE.sign}`;
    if (sentiment === 'positive') {
      if (ver === 0) {
        const open = has('餐點口味') ? '謝謝您喜歡我們的餐點 😊 ' : has('環境衛生') ? '謝謝您喜歡店裡的環境 😊 ' : has('服務') ? '謝謝您感受到我們的用心 😊 ' : '謝謝您來用餐並留下評論 😊 ';
        return open + (lab === '好評' ? '看到這樣的回饋，是我們每天早起備料的動力。' : '也謝謝您提出的建議，我們已經跟夥伴討論，會持續調整。') + `期待下次再見！${end}`;
      }
      const { praise, gripe } = aspects(r.text); const thanks = (THANKS[praise[0]] || THANKS.其他)[ver - 1];
      if (ver === 1) {
        const both = praise.slice(0, 2).sort().join() === ['餐點口味', '服務'].sort().join();
        const when = gripe === '等候時間' && /假日|週末|週六|週日/.test(r.text) ? '假日' : '';
        return `您好，感謝您特地留下評論。${both ? '您對餐點和服務的肯定，我們會轉達給每一位夥伴。' : thanks}${gripe ? when + NOTED[gripe][0] : ''}歡迎您再次光臨。${end}`;
      }
      return gripe ? `謝謝您的回饋 🙌 ${NOTED[gripe][1]}下次見！${end}` : `謝謝您的好評 🙌 ${thanks}下次見！${end}`;
    }
    if (sentiment === 'neutral') {
      if (ver === 0) {
        const mid = has('價格') ? '價格和份量的部分，我們會一起檢討。' : has('停車交通') ? '附近停車確實比較不方便，我們會把建議的停車位置寫進店家資訊。' : '我們會繼續把餐點和服務做得更穩定。';
        return `您好，謝謝您來用餐，也謝謝您告訴我們真實的感受。${mid}希望下次能讓您更滿意。${end}`;
      }
      const n = topics.map((t) => NOUN[t]); const list = n.length > 1 ? n.slice(0, -1).join('、') + '和' + n[n.length - 1] : n[0];
      return ver === 1 ? `您好，感謝您提供意見。${list ? `您提到的${list}，我們會列入檢討。` : '這次沒能讓您留下深刻的印象，我們會繼續努力。'}期待下次能為您帶來更好的用餐經驗。${end}`
        : `謝謝您說出真實的感受 🙏 ${list ? `${list}我們記下來了。` : '我們會再努力。'}希望下次能讓您更喜歡。${end}`;
    }
    const about = urgent ? 'urgent' : has('等候時間') && /外送/.test(r.text) ? '外送' : ['等候時間', '環境衛生', '餐點口味'].find(has) || (/做成|做錯|送錯|給錯|漏[掉了給]|少給/.test(r.text) ? '點錯餐' : has('服務') ? '服務' : '其他');
    const close = [`如果願意，歡迎透過${CONTACT}告訴我們更多細節。${urgent ? '希望還有機會好好為您服務。' : '希望有機會讓您再感受一次。'}`, `方便的話，請透過${CONTACT}提供用餐日期，讓我們進一步了解。期待有機會再次為您服務。`, '希望還有機會為您好好做一份早午餐。'];
    return SORRY[about][ver] + close[ver] + end;
  }
  const SAMPLE = [
    [1, 5, '2026-12-15', '蛋餅皮很酥，醬料是自己調的很香，老闆娘超親切，每天上班前都來買。'], [2, 4, '2026-12-13', '鐵板麵好吃，份量也夠，不過假日出餐有點慢，等了快 20 分鐘。'],
    [3, 2, '2026-12-12', '週六早上等了 35 分鐘才出餐，問了店員也沒有說明，有點失望。', 'drafted'], [4, 5, '2026-12-10', '環境乾淨，座位雖然不多但很舒服，冷氣也夠涼。'],
    [5, 3, '2026-12-08', '味道普通，價格偏貴一點，可能是附近上班族多吧。'], [6, 5, '2026-12-05', '總匯三明治料很多，CP 值很高，推！'],
    [7, 1, '2026-12-04', '餐點裡面有頭髮，跟店員說只換了一份，態度不太好。'], [8, 4, '2026-12-01', '很好找，捷運站走過來 3 分鐘，奶茶不會太甜，下次想試試看鬆餅。'],
    [9, 5, '2026-11-28', '老闆會記得常客的口味，服務很貼心。'], [10, 4, '2026-11-25', '蘿蔔糕煎得很香，可惜醬油膏有點太鹹。', 38], [11, 2, '2026-11-23', '外帶的薯餅冷掉了，回到公司已經軟掉，有點可惜。'],
    [12, 5, '2026-11-20', '早上 7 點就開，出餐很快，上班族的救星。', 11], [13, 5, '2026-11-16', '厚片很厚，花生醬給很多，小朋友很喜歡。', 20], [14, 3, '2026-11-13', '附近不好停車，騎機車比較方便，餐點中規中矩。'],
    [15, 4, '2026-11-10', '餐點好吃，店員很親切，只是假日要排隊。', 38], [16, 5, '2026-11-07', '很乾淨的早餐店，餐具都有消毒，吃得很安心。', 29], [17, 2, '2026-11-04', '點了大冰奶結果做成小杯，結帳時也沒發現，下次會注意。'],
    [18, 5, '2026-11-01', '起司蛋餅好吃，價格很實在。', 20], [19, 4, '2026-10-28', '義大利麵份量很多，味道不錯，但座位有點擠。', 25], [20, 5, '2026-10-25', '第一次來，被老闆的笑容圈粉，餐點也很好吃。', 34],
    [21, 1, '2026-10-22', '桌子黏黏的，地板也有點髒，沒有想再來。'], [22, 5, '2026-10-18', '鬆餅外酥內軟，配奶茶剛好。', 12], [23, 4, '2026-10-15', '很快就出餐，口味不錯，價格比連鎖店便宜一點。', 26],
    [24, 3, '2026-10-11', '還可以，就是一般的早餐店。'], [25, 5, '2026-10-08', '店員很熱情，雖然人多但點餐很有效率。', 33], [26, 4, '2026-10-04', '蛋餅好吃，可惜不能刷卡。', 10]
  ];
  const noon = (d) => Date.parse(d + 'T12:00:00+08:00');
  const reviewsBox = boxOf('reviews', () => ({
    next: 100, notifications: [],
    reviews: SAMPLE.map(([n, rating, date, text, st]) => {
      const r = { id: 'r' + n, author: '範例顧客 ' + String(n).padStart(2, '0'), rating, date, text, source: 'sample', analysis: analyse(rating, text), status: 'new' };
      if (st === 'drafted') Object.assign(r, { status: 'drafted', draft: replyFor(r), draftSource: 'template' });
      if (typeof st === 'number') Object.assign(r, { status: 'approved', approved: replyFor(r), draftSource: 'template', approvedAt: new Date(noon(date) + st * 36e5).toISOString() });
      return r;
    })
  }));
  const monthsOf = (db) => [...new Set(db.reviews.map((r) => r.date.slice(0, 7)))].sort().reverse();
  const average = (l) => (l.length ? l.reduce((a, r) => a + r.rating, 0) / l.length : null);
  function report(db, month) {
    if (!/^\d{4}-\d{2}$/.test(month || '')) fail('月份格式不對');
    const list = db.reviews.filter((r) => r.date.startsWith(month)); const [y, m] = month.split('-').map(Number);
    const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; const before = db.reviews.filter((r) => r.date.startsWith(prev));
    const count = (f) => list.filter(f).length; const avg = average(list); const prevAvg = average(before); const done = list.filter((r) => r.status === 'approved');
    const hours = done.map((r) => (Date.parse(r.approvedAt) - noon(r.date)) / 36e5).filter((h) => h >= 0);
    const topics = TOPICS.map(([t]) => { const on = list.filter((r) => r.analysis.topics.includes(t)); const pos = on.filter((r) => r.analysis.label === '好評').length; return { topic: t, pos, neg: on.length - pos }; }).filter((t) => t.pos + t.neg);
    const pending = list.filter((r) => r.analysis.sentiment !== 'positive' && r.status !== 'approved' && r.status !== 'skipped').sort((a, b) => b.date.localeCompare(a.date));
    const points = [];
    if (list.length) {
      const diff = prevAvg == null ? null : +avg.toFixed(2) - +prevAvg.toFixed(2);
      points.push(`本月 ${list.length} 則評論，平均 ${avg.toFixed(2)} 星` + (diff == null ? '。' : `（上月 ${prevAvg.toFixed(2)} 星，${diff === 0 ? '持平' : `${diff > 0 ? '上升' : '下降'} ${Math.abs(diff).toFixed(2)}`}）。`));
      const best = [...topics].sort((a, b) => b.pos - a.pos)[0]; if (best && best.pos) points.push(`最常被稱讚：${best.topic}（${best.pos} 則提到）。`);
      const worst = topics.filter((t) => t.neg > t.pos).sort((a, b) => b.neg - a.neg)[0]; if (worst) points.push(`最需要改善：${worst.topic}（${worst.neg} 則提到），建議優先處理。`);
      points.push(`回覆率 ${Math.round(done.length / list.length * 100)}%` + (hours.length ? `，平均 ${Math.round(hours.reduce((a, b) => a + b, 0) / hours.length)} 小時內回覆。` : '。'));
      points.push(pending.length ? `還有 ${pending.length} 則普通／負評尚未回覆。` : '普通和負評都回覆了。');
    } else points.push('這個月還沒有評論。');
    return {
      store: STORE, month, count: list.length, avg, prevCount: before.length, prevAvg, points, topics,
      bySent: { positive: count((r) => r.analysis.sentiment === 'positive'), neutral: count((r) => r.analysis.sentiment === 'neutral'), negative: count((r) => r.analysis.sentiment === 'negative') },
      replyRate: list.length ? done.length / list.length : 0, avgReplyHours: hours.length ? hours.reduce((a, b) => a + b, 0) / hours.length : null,
      dist: [5, 4, 3, 2, 1].map((s) => ({ stars: s, count: count((r) => r.rating === s) })), pending: pending.map(({ date, rating, text }) => ({ date, rating, text }))
    };
  }
  function importReviews(db, csv) {
    const rows = parseCsv(csv); const head = rows.shift() || []; const col = (n) => head.findIndex((h) => h.replace(/\s/g, '') === n);
    const c = { author: col('評論者'), rating: col('星等'), text: col('評論內容'), date: col('日期') };
    if (Object.values(c).some((i) => i < 0)) fail('第一列要有欄名：評論者、星等、評論內容、日期');
    const errors = []; let added = 0; let dup = 0; let bad = 0;
    rows.slice(0, 500).forEach((r, i) => {
      const author = clip(r[c.author], 40); const text = clip(r[c.text], 1000); const rating = Number(String(r[c.rating]).replace(/[^\d]/g, '')); const date = toDate(r[c.date]);
      if (!author || !text) return errors.push(`第 ${i + 2} 列：缺評論者或內容`);
      if (!(rating >= 1 && rating <= 5)) return errors.push(`第 ${i + 2} 列：星等要是 1 到 5`);
      if (!date) return errors.push(`第 ${i + 2} 列：日期格式要像 2026-12-17`);
      if (db.reviews.some((x) => x.author === author && x.text === text)) { dup++; return undefined; }
      const analysis = analyse(rating, text); if (analysis.sentiment === 'negative') bad++;
      db.reviews.push({ id: 'r' + (++db.next), author, rating, date, text, source: 'import', analysis, status: 'new' }); added++;
      return undefined;
    });
    if (added) db.notifications.unshift({ at: now(), read: false, text: `新進 ${added} 則評論` + (bad ? `，其中 ${bad} 則負評` : '') });
    return { added, dup, errors };
  }
  const reviews = (method, path, q, body) => {
    const db = reviewsBox.get(); const done = (r = {}) => { reviewsBox.save(); return r; };
    if (path === 'state') return { store: STORE, notifications: db.notifications, reviews: db.reviews.map((r) => ({ ...r, draftLabel: verLabel(r) })), months: monthsOf(db) };
    if (path === 'report') return report(db, q.get('month'));
    if (path === 'reset') { reviewsBox.reset(); return done(); }
    if (path === 'import') return done(importReviews(db, body.csv));
    if (path === 'notifications/read') { db.notifications.forEach((n) => { n.read = true; }); return done(); }
    if (path === 'sample.csv') {
      const d = today(); return file(toCsv([['評論者', '星等', '評論內容', '日期'], ['範例顧客 31', 5, '新的花生厚片很好吃，會再來。', d], ['範例顧客 32', 2, '外送等了一個小時，餐點都冷掉了。', d], ['範例顧客 33', 4, '環境舒服，適合帶小朋友來。', addDays(d, -1)], ['範例顧客 01', 5, SAMPLE[0][3], SAMPLE[0][2]]]), '範例評論.csv', 'text/csv;charset=utf-8');
    }
    if (path === 'replies.csv') return file(toCsv([['評論者', '日期', '星等', '評論內容', '已核准回覆'], ...db.reviews.filter((r) => r.status === 'approved').map((r) => [r.author, r.date, r.rating, r.text, r.approved])]), '已核准回覆.csv', 'text/csv;charset=utf-8');
    const [id, act] = path.split('/'); const r = db.reviews.find((x) => x.id === id) || fail('找不到這則評論', 404);
    if (act === 'draft') { r.ver = r.draft ? (verOf(r) + 1) % VERSIONS.length : 0; Object.assign(r, { status: 'drafted', draft: replyFor(r, r.ver), draftSource: 'template' }); return done({ note: verLabel(r) }); }
    if (act === 'approve') { const t = clip(body.text, 2000); if (!t) fail('回覆內容是空的'); r.draft = t; reviewsBox.save(); mustBeClean(t, '核准'); Object.assign(r, { status: 'approved', approved: t, approvedAt: now() }); return done(); }
    if (act === 'skip') { r.status = 'skipped'; return done(); }
    if (act === 'reopen') { r.draft = r.approved || r.draft; r.status = r.draft ? 'drafted' : 'new'; delete r.approved; delete r.approvedAt; return done(); }
    return fail('找不到這個功能', 404);
  };

  /* ========== LINE 自動回覆＋預約 ========== */
  const PRESETS = {
    bistro: {
      store: { name: '範例・小森餐酒館', phone: '02-0000-0000（範例）', address: '台北市範例區示範路 12 號 1 樓（範例地址）', hoursText: '週二至週日 17:30–24:00（最後點餐 23:00），週一公休', parking: '店門口無專屬停車位，步行 3 分鐘有「範例路平面停車場」（約 NT$40／小時），建議搭捷運到範例站 2 號出口步行 5 分鐘。', menu: '・下酒小點 NT$180 起\n・主餐 NT$320–580\n・調酒 NT$280 起、無酒精特調 NT$200\n・低消每人一杯飲品\n完整菜單：【待補：菜單連結】' },
      booking: { noun: '訂位', unit: '位', openDays: [2, 3, 4, 5, 6, 0], slots: ['17:30', '18:00', '18:30', '19:00', '19:30', '20:00', '20:30', '21:00'], capacity: 30, durationMin: 120, maxParty: 8, daysAhead: 14, remindHoursBefore: 24, note: '保留 15 分鐘，逾時座位將釋出。' },
      ask: '請問可以帶狗狗嗎？'
    },
    craft: {
      store: { name: '範例・木木手作工作室', phone: '02-0000-0001（範例）', address: '台北市範例區木工街 8 號 2 樓（範例地址）', hoursText: '週三至週日 13:00–20:00，週一、週二公休', parking: '樓下有機車停車格；開車可停「範例街地下停車場」（約 NT$50／小時）。', menu: '・羊毛氈體驗 NT$680／位\n・皮革小物課 NT$1,200／位\n・4 人以上可以包場\n課程照片：【待補：相簿連結】' },
      booking: { noun: '體驗預約', unit: '位', openDays: [3, 4, 5, 6, 0], slots: ['13:30', '15:30', '18:00'], capacity: 8, durationMin: 120, maxParty: 4, daysAhead: 21, remindHoursBefore: 24, note: '材料會先備好，不能來請提前 1 天告知。' },
      ask: '小孩幾歲可以參加？'
    },
    class: {
      store: { name: '範例・晨光數學教室', phone: '02-0000-0002（範例）', address: '新北市範例區教室路 25 號（範例地址）', hoursText: '週一至週五 16:00–21:00，週六 09:00–17:00，週日休息', parking: '門口可以臨停接送，請勿久停；步行 2 分鐘有公有停車場。', menu: '・國小班每期 NT$4,800\n・國中班每期 NT$6,000\n・第一次試聽不收費\n開課時間：【待補：課表連結】' },
      booking: { noun: '試聽預約', unit: '人', openDays: [1, 2, 3, 4, 5, 6], slots: ['16:30', '18:30', '19:30'], capacity: 6, durationMin: 60, maxParty: 2, daysAhead: 14, remindHoursBefore: 24, note: '請帶最近一次的考卷，老師會先看程度。' },
      ask: '有沒有線上課程？'
    }
  };
  const PLANS = { light: { name: '輕用量', fee: 0, quota: 200 }, medium: { name: '中用量', fee: 1000, quota: 3000 }, high: { name: '高用量', fee: 1400, quota: 6000 } };
  const KEYWORDS = () => [
    { id: 'k1', label: '價格／菜單', keywords: ['價格', '價錢', '多少錢', '菜單', 'menu', '費用', '收費', '學費', '課程'], reply: '{store.name} 價格參考：\n{store.menu}', enabled: true },
    { id: 'k2', label: '營業時間', keywords: ['營業時間', '幾點', '開到', '公休', '休息', '有開', '時間'], reply: '{store.name} 營業時間：\n{store.hoursText}', enabled: true },
    { id: 'k3', label: '地址', keywords: ['地址', '在哪', '怎麼去', '位置', '地點', '交通'], reply: '📍 {store.address}\n電話：{store.phone}', enabled: true },
    { id: 'k4', label: '停車', keywords: ['停車', '車位', '停哪', '開車'], reply: '🚗 停車資訊：\n{store.parking}', enabled: true }
  ];
  const DEFAULT_QUICK = ['價格', '營業時間', '地址', '停車', '我要預約'];
  const mins = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const codeOf = () => Array.from({ length: 4 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 31)]).join('');
  const isOpen = (B, d) => B.openDays.includes(weekday(d));
  function reminder(db, b) {
    const { store, booking: B } = db.settings;
    return { id: 'o' + (++db.next), bookingId: b.id, channel: 'LINE 推播', status: 'pending', createdAt: now(), text: `【${store.name}】${B.noun}提醒\n${b.name} 你好，提醒你 ${label(b.date)} ${b.time} 的${B.noun}（${b.people} ${B.unit}），編號 #${b.code}。\n${B.note}\n地址：${store.address}\n如需取消請回覆「取消預約 #${b.code}」，謝謝！` };
  }
  const lineBox = boxOf('line', (preset = 'bistro') => {
    const key = PRESETS[preset] ? preset : 'bistro'; const P = JSON.parse(JSON.stringify(PRESETS[key])); const B = P.booking;
    const days = []; for (let i = 1; days.length < 4; i++) { const d = addDays(today(), i); if (isOpen(B, d)) days.push(d); }
    const db = { next: 100, settings: { preset: key, plan: 'light', store: P.store, booking: B }, keywords: KEYWORDS(), outbox: [], chats: {}, unanswered: [{ id: 'u1', userId: 'demo-9', text: P.ask, at: now(), resolved: false }] };
    db.bookings = [['陳小姐', 2], ['林先生', 3], ['黃小姐', 4], ['張先生', 5]].map(([n, p], i) => ({ id: 'b' + (i + 1), code: codeOf(), date: days[i], time: B.slots[i % B.slots.length], people: Math.min(p, B.maxParty), name: '範例・' + n, phone: '090000010' + i, source: i === 3 ? 'phone' : 'line', status: 'confirmed', userId: 'demo-' + i, createdAt: now() }));
    db.outbox.push(reminder(db, db.bookings[0]));
    return db;
  });
  const active = (db, d) => db.bookings.filter((b) => b.date === d && b.status === 'confirmed');
  const usedAt = (db, d, t) => active(db, d).filter((b) => mins(b.time) <= t && t < mins(b.time) + db.settings.booking.durationMin).reduce((a, b) => a + b.people, 0);
  function left(db, d, time) {
    const B = db.settings.booking; const s = mins(time); let peak = 0;
    for (let t = s; t < s + B.durationMin; t += 15) peak = Math.max(peak, usedAt(db, d, t));
    return Math.max(0, B.capacity - peak);
  }
  const future = (d, t) => at(d, t) > new Date();
  const openSlots = (db, d) => (isOpen(db.settings.booking, d) ? db.settings.booking.slots.filter((t) => future(d, t)).map((t) => ({ time: t, left: left(db, d, t) })).filter((x) => x.left > 0) : []);
  function openDates(db) { const out = []; for (let i = 0; i <= db.settings.booking.daysAhead && out.length < 8; i++) { const d = addDays(today(), i); if (openSlots(db, d).length) out.push(d); } return out; }
  function addBooking(db, b) {
    const B = db.settings.booking; const people = Number(b.people);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date || '')) fail('請選日期');
    if (b.date < today()) fail('日期已經過了');
    if (!isOpen(B, b.date)) fail(`${label(b.date)} 公休`);
    if (!B.slots.includes(b.time)) fail('這個時間沒有開放');
    if (!Number.isInteger(people) || people < 1 || people > B.maxParty) fail(`每組 1 到 ${B.maxParty} ${B.unit}`);
    const rest = left(db, b.date, b.time); if (people > rest) fail(`${label(b.date)} ${b.time} 只剩 ${rest} ${B.unit}`);
    const row = { id: 'b' + (++db.next), code: codeOf(), date: b.date, time: b.time, people, name: clip(b.name, 30) || '未留名', phone: clip(b.phone, 20), source: b.source || 'phone', status: 'confirmed', userId: b.userId || null, createdAt: now() };
    db.bookings.push(row); return row;
  }
  function tickReminders(db) {
    const B = db.settings.booking;
    for (const b of db.bookings) {
      const gap = at(b.date, b.time) - Date.now();
      if (b.status === 'confirmed' && b.source === 'line' && gap > 0 && gap <= B.remindHoursBefore * 36e5 && !db.outbox.some((o) => o.bookingId === b.id)) db.outbox.push(reminder(db, b));
    }
  }
  const fill = (db, s) => s.replace(/\{store\.(\w+)\}/g, (m, k) => db.settings.store[k] ?? m);
  function keywordReply(db, text) { const low = text.toLowerCase(); const k = db.keywords.find((x) => x.enabled && x.keywords.some((w) => w && low.includes(w.toLowerCase()))); return k ? fill(db, k.reply) : null; }
  const ZH = { 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
  function readDate(text) {
    const rel = { 今天: 0, 明天: 1, 後天: 2 }; for (const [w, n] of Object.entries(rel)) if (text.includes(w)) return addDays(today(), n);
    const m = text.match(/(\d{1,2})\s*[/月.-]\s*(\d{1,2})/); if (!m) return null;
    for (let i = 0; i <= 60; i++) { const d = addDays(today(), i); const [, mm, dd] = d.split('-'); if (+mm === +m[1] && +dd === +m[2]) return d; }
    return null;
  }
  function talk(db, userId, text) {
    const B = db.settings.booking; const chat = db.chats[userId] ??= { log: [], flow: null }; const f = chat.flow; const say = (t, quick) => [{ text: t, quick }];
    const askDate = (pre = '') => { const ds = openDates(db); if (!ds.length) { chat.flow = null; return say('最近的時段都滿了，會請真人跟你聯絡。', DEFAULT_QUICK); } chat.flow = { step: 'date' }; return say(`${pre}請選${B.noun}日期。`, ds.map(label)); };
    const askTime = (d, pre = '') => { const s = openSlots(db, d); if (!s.length) return askDate(`${label(d)} 沒有可以${B.noun}的時段，`); chat.flow = { step: 'time', date: d }; return say(`${pre}${label(d)} 可以選：\n${s.map((x) => `・${x.time}（剩 ${x.left} ${B.unit}）`).join('\n')}\n請選時間。`, s.map((x) => x.time)); };
    const askPeople = () => say(`幾${B.unit}？（最多 ${Math.min(B.maxParty, left(db, f.date, f.time))} ${B.unit}）`, Array.from({ length: Math.min(B.maxParty, left(db, f.date, f.time), 6) }, (_, i) => `${i + 1} ${B.unit}`));
    const summary = () => say(`請確認${B.noun}資料：\n📅 ${label(f.date)} ${f.time}\n👥 ${f.people} ${B.unit}\n🙋 ${f.name}\n📞 ${f.phone.slice(0, 4)}***${f.phone.slice(-3)}\n\n${B.note}`, ['確認送出', '重新填寫', '取消']);

    const cancel = text.match(/取消(?:預約|訂位)?\s*#?([A-Z0-9]{4})\b/i);
    if (cancel) {
      const b = db.bookings.find((x) => x.code === cancel[1].toUpperCase() && x.userId === userId && x.status === 'confirmed');
      if (!b) return say(`找不到編號 #${cancel[1].toUpperCase()} 的${B.noun}，請再確認一次編號。`, DEFAULT_QUICK);
      b.status = 'cancelled'; return say(`已取消 ${label(b.date)} ${b.time} 的${B.noun}（#${b.code}）。期待下次見面！`, DEFAULT_QUICK);
    }
    if (f) {
      if (/^(取消|不用了|算了)$/.test(text)) { chat.flow = null; return say('好的，已經取消。需要時再輸入「預約」就可以。', DEFAULT_QUICK); }
      if (text === '重新填寫') return askDate('好的，重新來一次。');
      const aside = () => { const k = keywordReply(db, text); return k ? [{ text: k }] : []; };
      if (f.step === 'date') { const d = readDate(text); if (d && d <= addDays(today(), B.daysAhead)) return askTime(d); const a = aside(); return [...a, ...askDate(a.length ? '' : '我沒看懂日期，')]; }
      if (f.step === 'time') {
        const m = text.match(/(\d{1,2})\s*[:：]\s*(\d{2})/); const t = m && `${m[1].padStart(2, '0')}:${m[2]}`;
        if (t && openSlots(db, f.date).some((x) => x.time === t)) { Object.assign(f, { step: 'people', time: t }); return askPeople(); }
        const a = aside(); return [...a, ...askTime(f.date, a.length ? '' : '這個時間不能選。')];
      }
      if (f.step === 'people') {
        const m = text.match(/\d+/); const n = m ? Number(m[0]) : ZH[[...text].find((c) => ZH[c])] || 0; const max = Math.min(B.maxParty, left(db, f.date, f.time));
        if (n >= 1 && n <= max) { Object.assign(f, { step: 'name', people: n }); return say('請問怎麼稱呼？（例如：王小姐）'); }
        return [...aside(), ...askPeople()];
      }
      if (f.step === 'name') { Object.assign(f, { step: 'phone', name: clip(text, 30) }); return say('留一支聯絡電話，臨時有狀況才會聯絡你。'); }
      if (f.step === 'phone') { const p = text.replace(/\D/g, ''); if (!/^0\d{8,9}$/.test(p)) return say('電話好像不對，請輸入 09 開頭的手機，或含區碼的市話。'); Object.assign(f, { step: 'confirm', phone: p }); return summary(); }
      if (f.step === 'confirm') {
        if (!/確認|送出|^對|^好|ok/i.test(text)) return [...aside(), ...summary()];
        try { const b = addBooking(db, { ...f, userId, source: 'line' }); chat.flow = null; return say(`${B.noun}完成 🎉 編號 #${b.code}\n${label(b.date)} ${b.time}，${b.people} ${B.unit}\n開始前會再提醒你。要取消請回覆「取消預約 #${b.code}」。`, ['我的預約', '地址', '停車']); } catch (e) { return askDate(`${e.message}，`); }
      }
    }
    if (/我的(預約|訂位)|查詢/.test(text)) { const mine = db.bookings.filter((b) => b.userId === userId && b.status === 'confirmed' && b.date >= today()); return say(mine.length ? `你的${B.noun}：\n${mine.map((b) => `・${label(b.date)} ${b.time}，${b.people} ${B.unit}（#${b.code}）`).join('\n')}` : `目前沒有${B.noun}紀錄。`, DEFAULT_QUICK); }
    if (/預約|訂位|預定|報名|試聽/.test(text)) return askDate('好的！');
    const k = keywordReply(db, text); if (k) return say(k, DEFAULT_QUICK);
    if (/^(嗨|你好|哈囉|hi|hello|在嗎)/i.test(text)) return say(`你好，這裡是 ${db.settings.store.name} 🙂\n可以直接問價格、營業時間、地址、停車，或輸入「預約」。`, DEFAULT_QUICK);
    db.unanswered.unshift({ id: 'u' + (++db.next), userId, text, at: now(), resolved: false });
    return say('這個問題我先記下來，會由真人回覆你 🙏', DEFAULT_QUICK);
  }
  const nums = (v, min, max, name) => { const n = Number(v); if (!Number.isInteger(n) || n < min || n > max) fail(`${name}要在 ${min} 到 ${max} 之間`); return n; };
  const line = (method, path, q, body) => {
    const db = lineBox.get(); const done = (r = {}) => { lineBox.save(); return r; };
    if (path === 'state') {
      tickReminders(db); const month = today().slice(0, 7);
      return done({
        settings: db.settings, presets: Object.fromEntries(Object.entries(PRESETS).map(([k, p]) => [k, p.store.name])), today: today(), bookings: db.bookings, outbox: db.outbox, unanswered: db.unanswered, keywords: db.keywords,
        occupancy: db.settings.booking.slots.map((t) => ({ time: t, used: usedAt(db, today(), mins(t)) })),
        stats: { month, planKey: db.settings.plan, plan: PLANS[db.settings.plan], plans: PLANS, pushSent: db.outbox.filter((o) => o.status === 'sent' && o.sentAt.startsWith(month)).length, estimate: db.bookings.filter((b) => b.source === 'line' && b.status === 'confirmed' && b.date.startsWith(month)).length }
      });
    }
    if (path === 'chat') return { log: db.chats[q.get('userId')]?.log || [] };
    if (path === 'message') {
      const userId = clip(body.userId, 30) || 'guest-a'; const text = clip(body.text, 300); if (!text) fail('請輸入訊息');
      const replies = talk(db, userId, text); const log = db.chats[userId].log; log.push({ from: 'user', text }, ...replies.map((r) => ({ from: 'bot', text: r.text, quick: r.quick }))); if (log.length > 80) log.splice(0, log.length - 80);
      return done({ replies });
    }
    if (path === 'reset') { lineBox.reset(body.preset); return done(); }
    if (path === 'bookings') return done(addBooking(db, body));
    if (path === 'keywords') {
      db.keywords = (body.keywords || []).slice(0, 30).map((k) => ({ id: k.id || 'k' + (++db.next), label: clip(k.label, 20) || '未命名', keywords: (Array.isArray(k.keywords) ? k.keywords : String(k.keywords).split(/[,，、]/)).map((w) => w.trim()).filter(Boolean), reply: clip(k.reply, 1000), enabled: !!k.enabled })).filter((k) => k.reply);
      return done();
    }
    if (path === 'settings') {
      const S = db.settings; if (body.plan) { if (!PLANS[body.plan]) fail('沒有這個方案'); S.plan = body.plan; }
      if (body.store) for (const k of Object.keys(S.store)) if (k in body.store) S.store[k] = clip(body.store[k], 600);
      if (body.booking) {
        const b = body.booking; const slots = String(b.slots || '').split(/[,，、\s]+/).filter((t) => /^\d{1,2}:\d{2}$/.test(t)).map((t) => t.padStart(5, '0')).sort();
        if (!slots.length) fail('至少要有一個可預約時段，例如 18:00'); if (!(b.openDays || []).length) fail('至少要開放一天');
        Object.assign(S.booking, { slots: [...new Set(slots)], openDays: b.openDays.map(Number), capacity: nums(b.capacity, 1, 500, '容量'), durationMin: nums(b.durationMin, 15, 720, '時長'), maxParty: nums(b.maxParty, 1, 100, '每組上限'), daysAhead: nums(b.daysAhead, 1, 60, '開放天數'), remindHoursBefore: nums(b.remindHoursBefore, 1, 168, '提醒時數'), note: clip(b.note, 100) });
      }
      return done();
    }
    const [kind, id, act] = path.split('/');
    if (kind === 'bookings' && act === 'status') { const b = db.bookings.find((x) => x.id === id) || fail('找不到這筆', 404); if (!['done', 'noshow', 'cancelled'].includes(body.status)) fail('狀態不對'); b.status = body.status; if (body.status === 'cancelled') db.outbox = db.outbox.filter((o) => !(o.bookingId === id && o.status === 'pending')); return done(); }
    if (kind === 'outbox') { const o = db.outbox.find((x) => x.id === id) || fail('找不到這則草稿', 404); o.text = clip(body.text, 1000) || o.text; if (body.action === 'sent') { mustBeClean(o.text, '送出'); Object.assign(o, { status: 'sent', sentAt: now() }); } else o.status = 'skipped'; return done(); }
    if (kind === 'unanswered') { const u = db.unanswered.find((x) => x.id === id) || fail('找不到這則訊息', 404); u.resolved = true; return done(); }
    return fail('找不到這個功能', 404);
  };

  /* ========== AI 服務經營系統 ========== */
  const SERVICES = { listing: '商品上架文案', reviews: 'Google 評論回覆', line: 'LINE 自動回覆設定', social: '社群貼文（5 則）', menu: '菜單／價目表文字' };
  const STAGES = { received: '已收件', confirmed: '已確認', producing: '製作中', review: '待檢核', delivered: '已交件', closed: '已結案' };
  const KINDS = { confirm: '確認信', deliver: '交件信', pay1: '付款提醒（第 1 次）' };
  const INDUSTRIES = ['團購／代購', '網拍', '早餐店', '餐酒館', '手作工作室', '補習班', '其他'];
  const names = (p) => p.services.map((s) => SERVICES[s]).join('、');
  const foot = (s) => [s.signature, s.studioName, s.contact].filter(Boolean).join('\n');
  const hello = (p) => `${p.client.contact || p.client.shop} 你好：`;
  const MAIL = {
    confirm: (p, s) => ({ subject: `【已收到需求】${p.client.shop}・${names(p)}`, body: `${hello(p)}\n\n謝謝你填寫需求表，我已經收到了，整理如下：\n・店名：${p.client.shop}\n・需要的服務：${names(p)}\n・希望交件日：${p.deadline ? label(p.deadline) : '【待補：交件日】'}\n・需求說明：${p.brief || '【待補：需求說明】'}\n\n報價：${p.price ? money(p.price) : '【待補：金額】（確認細節後提供）'}\n\n接下來我會在 1 個工作天內確認細節，有任何補充直接回覆這封信就可以。\n\n提醒：為了內容正確，產品規格、價格、營業資訊等請以你提供的為準，我不會自行編寫數據或顧客評價。\n\n${foot(s)}` }),
    deliver: (p, s) => ({ subject: `【交件】${p.client.shop}・${names(p)}`, body: `${hello(p)}\n\n${names(p)} 已經完成，內容如下，可以直接複製使用：\n\n――――――\n${p.deliverable.text}\n――――――\n\n想調整的地方，7 天內回覆這封信告訴我，可以修改 1 次。\n\n費用：${money(p.price)}，付款期限 ${label(addDays(today(), 7))}\n付款方式：${s.payment || '【待補：匯款資訊】'}\n\n${foot(s)}` }),
    pay1: (p, s) => ({ subject: `【付款提醒】${p.client.shop}・${names(p)}`, body: `${hello(p)}\n\n不好意思打擾，想跟你確認 ${names(p)} 的費用 ${money(p.invoice.amount)}（付款期限 ${label(p.invoice.dueDate)}）。\n如果已經匯款，麻煩告訴我末五碼方便對帳；若有任何問題也可以直接跟我說。\n\n付款方式：${s.payment || '【待補：匯款資訊】'}\n\n${foot(s)}` })
  };
  // 依產業換用詞
  const TALK = {
    '團購／代購': { thing: '團購商品', price: '價格', when: '截止時間', spot: '取貨方式', cta: '想跟團的直接私訊，告訴我們數量' }, 網拍: { thing: '商品', price: '價格', when: '出貨時間', spot: '寄送方式', cta: '想要的直接私訊下單' },
    早餐店: { thing: '餐點', price: '菜單', when: '營業時間', spot: '地址', cta: '想吃的歡迎來店裡' }, 餐酒館: { thing: '餐點', price: '菜單', when: '營業時間', spot: '地址', cta: '想來的可以先訂位' },
    手作工作室: { thing: '作品', price: '價格', when: '開放時間', spot: '地址', cta: '有興趣的歡迎私訊' }, 補習班: { thing: '課程', price: '學費', when: '上課時間', spot: '地址', cta: '想了解的歡迎私訊或來電' },
    其他: { thing: '商品', price: '價格', when: '營業時間', spot: '地址', cta: '有興趣的歡迎私訊' }
  };
  // 範例客戶已經提供的資料：寫初稿時直接帶入；沒提供的一律留【待補】，不自己編
  const FACTS = {
    p1: { open: '日本零食團', soon: ['下個月要開日本零食團！', '預計下個月開日本零食團', '下個月開日本零食團，想吃什麼先留言！'] },
    p2: { items: [['招牌蛋餅', '外皮現桿'], ['鮮奶茶', '每天早上現煮']] },
    p3: { when: '週一至週五 16:00–21:00' }
  };
  const factOf = (p) => (p.source === 'sample' && FACTS[p.id]) || {};
  const talkOf = (p) => TALK[p.client.industry] || TALK.其他;
  const todo = (what) => `【待補：${what}】`;
  // 每種服務回傳 [親切, 正式, 簡短]
  const DRAFTS = {
    listing: (p) => {
      const shop = p.client.shop; const group = p.client.industry === '團購／代購'; const open = factOf(p).open; const H = '【商品上架文案】\n';
      return [
        `${H}哈囉，${shop} ${group ? `要開${open || '新團'}了` : '有新商品上架了'} 👋\n這次想介紹${todo('商品名稱')}，推薦的三個理由：\n・${todo('特色 1')}\n・${todo('特色 2')}\n・${todo('特色 3')}\n規格是${todo('規格')}，價格${todo('價格')}。\n${group ? `${todo('截止時間')}截止，大約${todo('天數')}到貨。\n想跟團的` : `下單後大約${todo('天數')}出貨。\n想要的`}直接私訊，告訴我們數量就可以 🙏`,
        `${H}${shop}｜${group ? open || '團購商品' : '新品上架'}\n品名：${todo('商品名稱')}\n特色：${todo('特色 1')}、${todo('特色 2')}、${todo('特色 3')}\n規格：${todo('規格')}\n價格：${todo('價格')}\n${group ? `截止時間：${todo('截止時間')}\n到貨時間：截止後${todo('天數')}` : `出貨時間：下單後${todo('天數')}`}\n退換貨：${todo('退換貨規則')}\n下單前請先確認品項與數量，如有疑問，歡迎來訊詢問。`,
        `${H}${shop}｜${group ? open || '新團' : '新品'}\n${todo('商品名稱')}：${todo('一句話特色')}\n${todo('規格')}／${todo('價格')}\n${group ? `${todo('截止時間')}截止，${todo('天數')}到貨\n想跟團的` : `下單後${todo('天數')}出貨\n想要的`}直接私訊，付款和取貨方式會一起說明。有問題也可以直接問。`
      ];
    },
    reviews: (p) => {
      const H = '【Google 評論回覆範本】\n';
      return [
        `${H}好評：謝謝您喜歡我們 😊 看到這樣的回饋，是我們每天努力的動力。期待下次再見！\n普通：謝謝您告訴我們真實的感受，我們會繼續調整，希望下次能讓您更滿意。\n負評：您好，這次沒有讓您滿意，真的很抱歉。我們會確認當時的狀況並改進，也歡迎透過${CONTACT}告訴我們更多細節。\n署名：${p.client.shop}`,
        `${H}好評：您好，感謝您特地留下評論，您的肯定我們會轉達給每一位夥伴。歡迎您再次光臨。\n普通：您好，感謝您提供意見，我們會列入檢討。期待下次能為您帶來更好的體驗。\n負評：您好，這次的經驗不如預期，我們向您致歉。當天的狀況，我們會和夥伴逐一確認。方便的話，請透過${CONTACT}與我們聯繫。\n署名：${p.client.shop}　敬上`,
        `${H}好評：謝謝您的好評 🙌 下次見！\n普通：謝謝您說出真實的感受，我們會再努力。\n負評：這次沒讓您滿意，真的很抱歉。謝謝您告訴我們，我們會改進。\n署名：${p.client.shop}`
      ];
    },
    line: (p) => {
      const shop = p.client.shop; const { price, when, spot } = talkOf(p); const w = factOf(p).when || todo(when); const H = '【LINE 自動回覆設定】\n';
      return [
        `${H}歡迎訊息：嗨，歡迎加入 ${shop} 😊 想問${price}、${when}或${spot}，直接打字就可以。\n${price}：${todo(price)}，想知道更多可以直接留言。\n${when}：我們的${when}是${w}。\n${spot}：${todo(spot)}，有不清楚的可以打${todo('電話')}。\n其他問題：這題我請真人來回答，請稍等一下 🙏`,
        `${H}歡迎訊息：您好，感謝您加入 ${shop}。請輸入「${price}」「${when}」「${spot}」，即可查詢相關資訊。\n${price}：您好，${price}如下：${todo(price)}。如需進一步說明，請直接留言。\n${when}：您好，${when}為${w}。\n${spot}：您好，${spot}為${todo(spot)}，聯絡電話${todo('電話')}。\n其他問題：已收到您的訊息，將由專人為您回覆，請稍候。`,
        `${H}歡迎訊息：歡迎加入 ${shop}！輸入「${price}」「${when}」「${spot}」查詢。\n${price}：${todo(price)}\n${when}：${w}\n${spot}：${todo(spot)}\n其他問題：請留言，由真人回覆。`
      ];
    },
    social: (p) => {
      const shop = p.client.shop; const { thing, when, cta } = talkOf(p); const soon = factOf(p).soon; const H = '【社群貼文 5 則】\n'; const name = todo(`${thing}名稱`);
      return [
        `${H}1. 預告：${soon ? soon[0] : `${shop} 最近在準備新的${thing}，`}最想看到什麼？留言告訴我們 👀\n2. 介紹：這次想先介紹${name}，特色是${todo('一個真實特色')}。\n3. 日常：今天的準備過程，先給大家看一張照片${todo('照片')}。\n4. 問答：最常被問的是「${todo('常見問題')}」，答案是${todo('回答')}。\n5. 提醒：${when}是${todo(when)}，${cta}。`,
        `${H}1. 公告：${shop} ${soon ? soon[1] : `近期將推出新的${thing}`}，詳細內容於${todo('日期')}公布。\n2. 介紹：${name}，主要特色為${todo('一個真實特色')}。\n3. 說明：這次${thing}的準備過程，請見附圖${todo('照片')}。\n4. 常見問題：${todo('常見問題')}。回答：${todo('回答')}。\n5. 提醒：${when}為${todo(when)}，如有疑問，歡迎來訊詢問。`,
        `${H}1. ${soon ? soon[2] : `新的${thing}準備中，猜猜是什麼？`}\n2. ${name}：${todo('一句話特色')}\n3. 準備中 📷 ${todo('照片')}\n4. Q：${todo('常見問題')}／A：${todo('回答')}\n5. ${when}${todo(when)}，${cta}！`
      ];
    },
    menu: (p) => {
      const food = ['早餐店', '餐酒館'].includes(p.client.industry); const cost = todo('價格'); const H = '【菜單／價目表文字】\n';
      const items = [0, 1, 2].map((i) => factOf(p).items?.[i] || [todo('品項'), todo('一句話介紹')]);
      const tail = food ? ['第一次來可以先點這個', '搭著點剛剛好', '想換口味可以試試'] : ['第一次來可以先選這個', '有興趣可以先問我們', '也可以搭配一起選'];
      return [
        `${H}歡迎來到 ${p.client.shop}，不知道怎麼選就問我們 😊\n${items.map(([n, about], i) => `・${n}　${cost}\n　${about}，${tail[i]}。`).join('\n')}`,
        `${H}${p.client.shop}　${food ? '菜單' : '價目表'}\n${items.map(([n, about]) => `${n}：${about}。售價${cost}。`).join('\n')}\n以上價格以新台幣計，如有調整，以現場公告為準。`,
        `${H}${items.map(([n, about]) => `${n}（${about}）　${cost}`).join('\n')}\n${food ? '套餐' : '組合'}：${todo(food ? '套餐內容' : '組合內容')}　${cost}\n價格如有調整，以現場為準。${food ? '有過敏或忌口，點餐前請先告訴我們。' : '有疑問請先跟我們確認。'}`
      ];
    }
  };
  const studioBox = boxOf('studio', () => {
    const t = today(); const ago = (n) => at(addDays(t, -n), '10:30').toISOString(); const thisMonth = Math.min(8, Number(t.slice(8)) - 1);
    const settings = { signature: '小穎', studioName: '【待補：工作室名稱】', contact: '', email: '', payment: '【待補：匯款資訊】' };
    const projects = [
      { id: 'p1', source: 'sample', stage: 'received', client: { shop: '範例・阿珠團購', contact: '阿珠', email: 'azhu@example.com', line: '', phone: '', industry: '團購／代購' }, services: ['listing', 'social'], budget: '3,000–5,000', brief: '下個月要開日本零食團，想要上架文案跟 5 則開團貼文。', price: null, deadline: addDays(t, 5), deliverable: null, invoice: null, timeline: [{ at: ago(0), text: '收到需求表，已產生確認信草稿' }] },
      { id: 'p2', source: 'sample', stage: 'review', client: { shop: '範例・好日早餐', contact: '好日老闆', email: 'haori@example.com', line: '', phone: '', industry: '早餐店' }, services: ['reviews', 'menu'], budget: '3,000 以下', brief: '評論一直沒空回，菜單文字也想重寫。', price: 3000, deadline: addDays(t, 1), deliverable: { text: '【Google 評論回覆範本】\n好評：謝謝您來用餐並留下評論，期待下次再見！\n負評：您好，這次沒有讓您滿意，真的很抱歉。我們會確認當時的狀況並改進。\n\n【菜單／價目表文字】\n・招牌蛋餅：外皮現桿，全台最好吃的早餐。\n・鮮奶茶：每天早上現煮。\n・售價：【待補：價格】', source: 'sample', updatedAt: ago(1), checkPassed: false }, invoice: null, timeline: [{ at: ago(1), text: '產出初稿，等待檢核' }, { at: ago(3), text: '確認信已寄出' }, { at: ago(4), text: '收到需求表' }] },
      { id: 'p3', source: 'sample', stage: 'delivered', client: { shop: '範例・青木數學教室', contact: '青木主任', email: 'aoki@example.com', line: '', phone: '', industry: '補習班' }, services: ['line'], budget: '3,000–5,000', brief: '家長一直問一樣的問題，想先用自動回覆。', price: 4000, deadline: addDays(t, -12), deliverable: { text: '【LINE 自動回覆設定】\n歡迎訊息：歡迎加入，可以直接問課程、上課時間、地址。\n上課時間：週一至週五 16:00–21:00。', source: 'sample', updatedAt: ago(13), checkPassed: true }, invoice: { amount: 4000, dueDate: addDays(t, -5), paidAt: null }, timeline: [{ at: ago(12), text: '交件信已寄出' }, { at: ago(20), text: '收到需求表' }] },
      { id: 'p4', source: 'sample', stage: 'closed', client: { shop: '範例・小島手作', contact: '小島', email: 'island@example.com', line: '', phone: '', industry: '手作工作室' }, services: ['social'], budget: '3,000 以下', brief: '想固定發文但沒時間寫。', price: 2500, deadline: addDays(t, -20), deliverable: { text: '【社群貼文 5 則】\n1. 這週工作室在做羊毛氈小羊，想看完成品的舉手。', source: 'sample', updatedAt: ago(21), checkPassed: true }, invoice: { amount: 2500, dueDate: addDays(t, -13), paidAt: ago(thisMonth) }, timeline: [{ at: ago(thisMonth), text: '已收款，結案' }, { at: ago(20), text: '交件信已寄出' }] }
    ];
    const mail = (id, kind, p) => ({ id, kind, projectId: p.id, to: p.client.email, ...MAIL[kind](p, settings), status: 'pending', edited: false, createdAt: now() });
    return { next: 100, settings, projects, outbox: [mail('m1', 'pay1', projects[2]), mail('m2', 'confirm', projects[0])] };
  });
  const note = (p, text) => p.timeline.unshift({ at: now(), text });
  function draft(db, kind, p) { db.outbox = db.outbox.filter((o) => !(o.projectId === p.id && o.kind === kind && o.status === 'pending')); db.outbox.unshift({ id: 'm' + (++db.next), kind, projectId: p.id, to: p.client.email, ...MAIL[kind](p, db.settings), status: 'pending', edited: false, createdAt: now() }); }
  function refreshDrafts(db, only) { for (const o of db.outbox) if (o.status === 'pending' && !o.edited && (!only || o.projectId === only)) Object.assign(o, MAIL[o.kind](db.projects.find((p) => p.id === o.projectId), db.settings)); }
  function newProject(db, b) {
    const shop = clip(b.shop, 40); const email = clip(b.email, 80); const services = (b.services || []).filter((s) => SERVICES[s]);
    if (!shop) fail('請填店名'); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('Email 格式不對'); if (!services.length) fail('請至少選一項服務');
    const p = { id: 'p' + (++db.next), source: b.source || 'form', stage: 'received', client: { shop, contact: clip(b.contact, 30), email, line: clip(b.line, 40), phone: clip(b.phone, 20), industry: clip(b.industry, 20) || '其他' }, services, budget: clip(b.budget, 30), brief: clip(b.brief, 2000), price: null, deadline: toDate(b.deadline), deliverable: null, invoice: null, timeline: [] };
    note(p, '收到需求表，已產生確認信草稿'); db.projects.unshift(p); draft(db, 'confirm', p); return p;
  }
  function checklist(p, text) {
    const b = blockers(text); const heads = { listing: '商品上架文案', reviews: '評論回覆', line: 'LINE 自動回覆', social: '社群貼文', menu: '菜單' };
    return [{ ok: !b.red.length, label: b.red.length ? `沒有標紅用語（還有：${b.red.slice(0, 3).join('、')}）` : '沒有標紅用語' }, { ok: !b.todo, label: '沒有未填的【待補】' },
      ...p.services.map((s) => ({ ok: text.includes(heads[s]), label: `包含「${SERVICES[s]}」` })), { ok: text.replace(/\s/g, '').length >= 60, label: '內容至少 60 字' }];
  }
  function studioState(db) {
    const t = today(); const gap = (d) => Math.round((Date.parse(d) - Date.parse(t)) / DAY); const alerts = [];
    for (const p of db.projects) {
      if (p.stage === 'delivered' && p.invoice && !p.invoice.paidAt && p.invoice.dueDate < t && !db.outbox.some((o) => o.projectId === p.id && o.kind === 'pay1')) draft(db, 'pay1', p);
      if (p.deadline && !['delivered', 'closed'].includes(p.stage)) { const g = gap(p.deadline); if (g < 0) alerts.push({ level: 'red', projectId: p.id, text: `${p.client.shop} 已經逾期 ${-g} 天（${STAGES[p.stage]}）` }); else if (g <= 2) alerts.push({ level: 'amber', projectId: p.id, text: `${p.client.shop} ${g === 0 ? '今天' : `${g} 天後`}要交件（${STAGES[p.stage]}）` }); }
      if (p.stage === 'review' && !p.deliverable?.checkPassed) alerts.push({ level: 'amber', projectId: p.id, text: `${p.client.shop} 的內容還沒通過檢核` });
      if (p.invoice && !p.invoice.paidAt && p.invoice.dueDate < t) alerts.push({ level: 'red', projectId: p.id, text: `${p.client.shop} 款項 ${money(p.invoice.amount)} 已過期 ${-gap(p.invoice.dueDate)} 天` });
    }
    const pend = db.outbox.filter((o) => o.status === 'pending').length; if (pend) alerts.push({ level: 'amber', text: `有 ${pend} 封草稿等你確認寄出` });
    const inv = db.projects.map((p) => p.invoice).filter(Boolean); const sum = (l) => l.reduce((a, i) => a + i.amount, 0);
    return { today: t, projects: db.projects.map((p) => (p.deliverable ? { ...p, deliverable: { ...p.deliverable, label: verLabel(p.deliverable) } } : p)), outbox: db.outbox, settings: db.settings, services: SERVICES, stages: STAGES, kinds: KINDS, alerts, money: { unpaid: sum(inv.filter((i) => !i.paidAt)), paidThisMonth: sum(inv.filter((i) => i.paidAt && iso(new Date(i.paidAt)).startsWith(t.slice(0, 7)))) } };
  }
  function importForms(db, csv) {
    const rows = parseCsv(csv); const head = (rows.shift() || []).map((h) => h.replace(/\s/g, '')); const col = (n) => head.indexOf(n);
    if (col('店名') < 0 || col('Email') < 0 || col('需要的服務') < 0) fail('欄名至少要有：店名、Email、需要的服務');
    const errors = []; let added = 0;
    rows.slice(0, 200).forEach((r, i) => {
      const v = (n) => (col(n) < 0 ? '' : r[col(n)]); const want = String(v('需要的服務'));
      try { newProject(db, { source: 'import', shop: v('店名'), contact: v('聯絡人'), email: v('Email'), line: v('LINEID'), phone: v('電話'), industry: v('產業'), services: Object.keys(SERVICES).filter((k) => want.includes(SERVICES[k])), deadline: v('希望交件日'), budget: v('預算'), brief: v('需求說明') }); added++; } catch (e) { errors.push(`第 ${i + 2} 列：${e.message}`); }
    });
    return { added, errors };
  }
  function ics(db) {
    const stamp = now().replace(/[-:]|\.\d+/g, ''); const ev = db.projects.filter((p) => p.deadline && !['delivered', 'closed'].includes(p.stage)).map((p) => ['BEGIN:VEVENT', `UID:${p.id}@demo`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${p.deadline.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${addDays(p.deadline, 1).replace(/-/g, '')}`, `SUMMARY:交件：${p.client.shop}`, `DESCRIPTION:${names(p)}`, 'END:VEVENT'].join('\r\n'));
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//demo//studio//ZH', ...ev, 'END:VCALENDAR'].join('\r\n');
  }
  const studio = (method, path, q, body) => {
    const db = studioBox.get(); const done = (r = {}) => { studioBox.save(); return r; };
    if (path === 'state') return done(studioState(db));
    if (path === 'meta') return { services: SERVICES, industries: INDUSTRIES };
    if (path === 'intake') { if (!body.agree) fail('請先勾選同意'); newProject(db, body); return done({ ok: true }); }
    if (path === 'reset') { studioBox.reset(); return done(); }
    if (path === 'import') return done(importForms(db, body.csv));
    if (path === 'deadlines.ics') return file(ics(db), '交件日.ics', 'text/calendar;charset=utf-8');
    if (path === 'settings') { for (const k of Object.keys(db.settings)) if (k in body) db.settings[k] = clip(body[k], 120); refreshDrafts(db); return done(); }
    const [kind, id, act] = path.split('/');
    if (kind === 'outbox') {
      const o = db.outbox.find((x) => x.id === id) || fail('找不到這封草稿', 404); const p = db.projects.find((x) => x.id === o.projectId);
      if (o.subject !== body.subject || o.body !== body.body) o.edited = true;
      Object.assign(o, { to: clip(body.to, 80), subject: clip(body.subject, 200), body: String(body.body || '').slice(0, 8000) });
      if (body.action === 'skip') { o.status = 'skipped'; note(p, `略過${KINDS[o.kind]}`); }
      if (body.action === 'sent') {
        studioBox.save(); mustBeClean(o.subject + '\n' + o.body, '標記送出'); Object.assign(o, { status: 'sent', sentAt: now() }); note(p, `${KINDS[o.kind]}已寄出`);
        if (o.kind === 'confirm' && p.stage === 'received') p.stage = 'confirmed';
        if (o.kind === 'deliver') { p.stage = 'delivered'; p.invoice = { amount: p.price, dueDate: addDays(today(), 7), paidAt: null }; }
      }
      return done();
    }
    if (kind !== 'projects') return fail('找不到這個功能', 404);
    const p = db.projects.find((x) => x.id === id) || fail('找不到這個案件', 404);
    if (!act && method === 'PUT') {
      if ('price' in body) { const n = Number(body.price); if (body.price !== '' && !(n > 0)) fail('報價要大於 0'); p.price = body.price === '' ? null : Math.round(n); }
      if ('deadline' in body) p.deadline = toDate(body.deadline);
      if ('deliverable' in body && p.deliverable && p.deliverable.text !== body.deliverable) Object.assign(p.deliverable, { text: String(body.deliverable).slice(0, 8000), updatedAt: now(), checkPassed: false });
      refreshDrafts(db, p.id); return done();
    }
    if (act === 'generate') {
      const again = p.deliverable?.source === 'template'; const ver = again ? (verOf(p.deliverable) + 1) % VERSIONS.length : 0;
      p.deliverable = { text: p.services.map((s) => DRAFTS[s](p)[ver]).join('\n\n').replace(/([\u4e00-\u9fff]) (?=[\u4e00-\u9fff])/g, '$1'), source: 'template', ver, updatedAt: now(), checkPassed: false }; if (p.stage !== 'delivered') p.stage = 'review';
      const log = `產出初稿（${verLabel(p.deliverable)}），等待檢核`; if (again && p.timeline[0]?.text.startsWith('產出初稿')) Object.assign(p.timeline[0], { at: now(), text: log }); else note(p, log);
      return done({ note: verLabel(p.deliverable) });
    }
    if (act === 'check') {
      if (!p.deliverable) fail('還沒有交件內容'); const list = checklist(p, body.commit ? p.deliverable.text : String(body.text ?? p.deliverable.text));
      if (body.commit) { const miss = list.find((c) => !c.ok); if (miss) fail(`還沒通過：${miss.label}`); p.deliverable.checkPassed = true; note(p, '通過檢核'); studioBox.save(); }
      return { checklist: list };
    }
    if (act === 'deliver') { if (!p.deliverable?.checkPassed) fail('要先通過檢核'); if (!p.price) fail('請先填報價並儲存'); draft(db, 'deliver', p); note(p, '產生交件信草稿'); return done(); }
    if (act === 'paid') { if (!p.invoice) fail('這個案件還沒有款項'); p.invoice.paidAt = now(); p.stage = 'closed'; db.outbox = db.outbox.filter((o) => !(o.projectId === p.id && o.status === 'pending')); note(p, '已收款，結案'); return done(); }
    return fail('找不到這個功能', 404);
  };

  /* ========== 接上原本的畫面：攔下 /api/ 開頭的請求 ========== */
  const nativeFetch = window.fetch.bind(window);
  const APPS = { margin, reviews, line, studio };
  async function handle(url, init = {}) {
    const u = new URL(url, location.origin); const m = u.pathname.match(/^\/api\/(\w+)\/(.+)$/); const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'Content-Type': 'application/json' } });
    try {
      if (!m || !APPS[m[1]]) fail('找不到這個功能', 404);
      const r = await APPS[m[1]](init.method || 'GET', decodeURIComponent(m[2]), u.searchParams, init.body ? JSON.parse(init.body) : {});
      return r.file ? new Response(r.body, { headers: { 'Content-Type': r.type, 'X-Filename': encodeURIComponent(r.filename) } }) : json(r);
    } catch (e) { return json({ error: e.message || '發生錯誤' }, e.status || 500); }
  }
  window.fetch = (input, init) => { const url = typeof input === 'string' ? input : input.url; return url.startsWith('/api/') ? handle(url, init) : nativeFetch(input, init); };
  document.addEventListener('click', async (e) => {
    const a = e.target.closest?.('a[href^="/api/"]'); if (!a) return; e.preventDefault();
    const r = await handle(a.getAttribute('href')); const link = document.createElement('a'); link.href = URL.createObjectURL(await r.blob()); link.download = decodeURIComponent(r.headers.get('X-Filename') || 'download.txt'); document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  }, true);
})();
