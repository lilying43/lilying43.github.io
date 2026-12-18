/* 評論回覆產生器（示範版）
   正式版每則評論由 AI 依「店家資料」即時撰寫；示範版沒有連 AI，
   用這支規則程式模擬：讀出客人提到的品項、稱讚、抱怨、情境，
   再組成一則「針對這則評論」的回覆，只引用店家資料裡寫的事實，不自己編。 */

export const PROFILE = {
  name: '範例・巷口早午餐',
  sign: '巷口早午餐',
  signEn: 'Xiangkou Brunch',
  line: '@xiangkou',
  phone: '02-0000-0000',
  facts: [
    { about: ['起司蛋餅', '玉米蛋餅', '蛋餅', '餅皮'], text: '蛋餅皮是每天早上現桿的' },
    { about: ['醬料', '辣椒醬'], text: '醬料是老闆娘自己調的' },
    { about: ['鮮奶茶', '大冰奶', '奶茶', '紅茶'], text: '紅茶是每天早上現煮的' },
    { about: ['parking'], text: '開車的話，往前 100 公尺有範例路停車場（約 NT$30／小時）' },
  ],
  custom: ['醬少一點', '少糖', '不加蔥', '蛋全熟'],
  hours: '每天 06:30–13:30，週一公休',
  rules: '負評先道歉、不爭辯；公開回覆不談補償，請客人私訊處理；食安問題店長當天聯繫。',
  tone: '親切、像鄰居，稱呼用「您」，一則 2–4 句'
};

const ITEMS = ['起司蛋餅', '玉米蛋餅', '鮪魚蛋餅', '蔥抓餅', '蛋餅', '鐵板麵', '義大利麵', '總匯三明治', '三明治', '花生厚片', '巧克力厚片', '厚片', '蘿蔔糕', '鬆餅', '薯餅', '漢堡', '鮮奶茶', '大冰奶', '奶茶', '紅茶', '咖啡', '豆漿', '吐司', '飯糰', '雞塊', '熱狗', '沙拉', '燒餅', '醬油膏', '醬料'];
const DRINKS = /奶茶|紅茶|咖啡|豆漿|冰奶/;
const STAFF = [['老闆娘', '老闆娘'], ['老闆', '老闆'], ['店長', '店長'], ['阿姨', '阿姨'], ['小姐姐', '夥伴'], ['店員', '夥伴'], ['外場', '夥伴'], ['員工', '夥伴'], ['服務生', '夥伴']];
const PRAISE = /好吃|好香|很香|香香|酥|脆|入味|好喝|不會太甜|剛剛好|剛好|料多|料很多|很多料|份量(很多|十足|很夠|夠)|好大|很厚|新鮮|不錯|推|讚|超愛|喜歡|乾淨|舒服|親切|熱情|貼心|笑容|很快|好快|迅速|有效率|便宜|實在|划算|CP ?值(很)?高|好找|方便|安心/i;
/* 「不會太甜」「不太油」是稱讚，判斷抱怨前先拿掉 */
const unNeg = (t) => String(t || '').replace(/不(會|至於)?(太|很|過)[鹹甜油淡辣膩]|甜度剛好|不油不膩/g, '　');

/* 抱怨：每一類都有「怎麼描述」和「我們會怎麼做」 */
const GRIPES = [
  { k: 'sick', urgent: true, re: /拉肚子|腹瀉|食物中毒|(吃完|吃了).{0,6}不舒服|過敏|嘔吐|吐了/, say: '用餐後身體不舒服', act: '我們會立刻檢查當天的食材與備餐流程' },
  { k: 'hair', urgent: true, re: /頭髮|毛髮/, say: '餐點裡出現頭髮', act: '我們會立刻檢查備餐時戴帽子、髮網的規定' },
  { k: 'bug', urgent: true, re: /蟲|蟑螂|蒼蠅|異物|塑膠片|鐵絲|指甲/, say: '餐點裡出現異物', act: '我們會立刻全面檢查備料區和餐點的清潔' },
  { k: 'dirty', re: /髒|黏黏|很黏|油膩膩|不乾淨|灰塵|很臭/, say: '店裡的環境沒有整理乾淨', act: '我們會加強每個時段的清潔' },
  { k: 'wait', re: /等了?\s*(快|將近|超過|差不多)?\s*([0-9０-９一二三四五六七八九十半兩]+)\s*多?\s*(分鐘|分|個?小時)|等(很|超|好|太|蠻)久|出餐(很|超|好|有點|太|蠻)?慢|太久|要排隊|排隊/, act: '我們會重新安排尖峰時段的出餐順序' },
  { k: 'cold', re: /冷掉|涼掉|不熱|軟掉|不夠熱/, act: '外帶的包裝和出餐時間我們會再調整' },
  { k: 'taste', re: /太鹹|偏鹹|有點鹹|很鹹|太甜|偏甜|太油|很油|太淡|沒味道|不好吃|難吃|味道普通|口味普通|中規中矩/, act: '我們會請廚房再調整' },
  { k: 'wrong', re: /做錯|送錯|點錯|給錯|少給|漏給|漏做|漏掉|做成|拿錯/, say: '餐點和您點的不一樣', act: '之後出餐前我們會多核對一次' },
  { k: 'attitude', re: /態度(很差|不好|不佳|差|不太好|很糟)|不耐煩|臭臉|很兇|好兇|愛理不理|不理人|口氣(很差|不好)/, say: '現場的應對讓您不舒服', act: '我們會和當天的夥伴一起檢討' },
  { k: 'price', re: /太貴|偏貴|有點貴|價格.{0,3}貴|不划算|CP ?值(不高|很低|低)/i, say: '價格讓您覺得偏高', act: '我們會想辦法讓每一份餐點更值得這個價格' },
  { k: 'portion', re: /份量(少|太少|偏少|不夠|變少)|吃不飽/, say: '份量讓您覺得不夠', act: '份量的部分我們會再評估' },
  { k: 'space', re: /擠|很吵|太吵|好吵|座位(少|不多|不夠)|沒位子|好熱|太熱|冷氣(不夠|不涼)/, act: '座位的安排我們會再想辦法調整' },
  { k: 'parking', re: /(不好|難|很難|不方便)停車|停車(不便|不方便|很難|困難)|沒有停車/, say: '附近不好停車' },
  { k: 'payment', re: /不能刷卡|只收現金|不能用(行動支付|Line ?Pay|街口|悠遊卡)/i, say: '目前還不能刷卡', act: '付款方式我們會再評估' }
];
const TOPIC_OF = { sick: '食安', hair: '食安', bug: '食安', dirty: '環境衛生', wait: '等候時間', cold: '餐點', taste: '餐點', wrong: '點餐出錯', attitude: '服務', price: '價格', portion: '份量', space: '環境', parking: '停車', payment: '付款' };

const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const pick = (arr, seed, salt = 0) => arr[(seed + salt * 7) % arr.length];
const isEnglish = (t) => { const s = String(t || ''); const latin = (s.match(/[A-Za-z]/g) || []).length; const han = (s.match(/[\u4e00-\u9fff]/g) || []).length; return latin > 12 && latin > han * 3; };
const clauses = (t) => String(t || '').replace(/不但|不只是/g, '不只').split(/[，,。.！!？?；;～~\n]|(?=但|不過|可惜|只是)/).map((c) => c.replace(/^(但是?|不過|可惜|只是)/, '').trim()).filter(Boolean);

export function itemsIn(text) {
  const found = []; let rest = String(text || '');
  for (const it of [...ITEMS].sort((a, b) => b.length - a.length)) if (rest.includes(it)) { found.push({ it, at: text.indexOf(it) }); rest = rest.split(it).join('　'); }
  return found.sort((a, b) => a.at - b.at).map((x) => x.it);
}
function nameOf(author) {
  const a = String(author || '').trim();
  if (/^[\u4e00-\u9fff]{1,2}(小姐|先生|太太|媽媽|爸爸)$/.test(a)) return a;
  return '';
}

/* 讀出評論內容：情緒、主題、要不要優先處理 */
export function analyse(rating, text) {
  const t = String(text || '');
  const gripes = GRIPES.filter((g) => g.re.test(unNeg(t)));
  const urgent = gripes.some((g) => g.urgent);
  const praised = clauses(t).filter((c) => PRAISE.test(c) && !GRIPES.some((g) => g.re.test(unNeg(c))));
  let label = rating >= 4 ? (gripes.length ? '好評但有建議' : '好評') : rating === 3 ? '普通' : '負評';
  if (urgent) label = '食安客訴';
  const has = (re, name) => (re.test(t) ? [name] : []);
  const topics = [...new Set([...(itemsIn(t).length ? ['餐點'] : has(/口味|味道|餐點|好吃|egg|tea|food/i, '餐點')), ...has(/老闆|店員|服務|親切|態度|熱情|貼心|笑容/, '服務'), ...has(/乾淨|環境|座位|冷氣|(^|[^不])舒服/, '環境'), ...has(/便宜|實在|划算|CP|價格|價錢/i, '價格'), ...has(/很快|出餐快|效率/, '出餐速度'), ...has(/捷運|好找|交通/, '交通'), ...gripes.map((g) => TOPIC_OF[g.k])])];
  return { label, urgent, topics, lang: isEnglish(t) ? 'en' : 'zh', gripes: gripes.map((g) => g.k), praised: praised.length, items: itemsIn(t) };
}

/* 抱怨的描述：盡量用客人自己的說法 */
function gripeSay(g, t, items) {
  if (g.say && g.k !== 'wrong') return g.say;
  if (g.k === 'wait') {
    const m = t.match(/等了?\s*(快|將近|超過|差不多)?\s*([0-9０-９一二三四五六七八九十半兩]+)\s*多?\s*(分鐘|分|個?小時)/);
    if (m) return `讓您等了${m[1] || ''}${/[0-9０-９]/.test(m[2]) ? ` ${m[2]} ` : m[2]}${m[3] === '分' ? '分鐘' : m[3]}`;
    return /排隊/.test(t) && !/出餐|等/.test(t) ? '要排隊才能用餐' : '出餐讓您等比較久';
  }
  if (g.k === 'cold') { const it = items.find((x) => !DRINKS.test(x)); return `${it ? `您的${it}` : '餐點'}拿到時已經${/軟掉/.test(t) && !/冷掉|涼掉/.test(t) ? '軟掉' : '冷掉'}`; }
  if (g.k === 'taste') {
    const c = clauses(t).find((x) => g.re.test(x)) || '';
    const short = c.replace(/^(而且|然後|另外|還有|就是|覺得|感覺)/, '').replace(/[了啦耶喔呢啊]+$/, '');
    return short.length <= 14 && !/難吃|不好吃/.test(short) ? `${short}` : '這次的餐點口味沒有讓您滿意';
  }
  if (g.k === 'wrong') {
    const it = items.find((x) => t.indexOf(x) < t.search(g.re)); const m = t.match(/做成([\u4e00-\u9fff]{1,4}?)(了|的|，|。|$)/);
    return it ? (m ? `您點的${it}做成了${m[1]}` : `您點的${it}做錯了`) : g.say;
  }
  if (g.k === 'space') return /擠/.test(t) ? '座位比較擠' : /吵/.test(t) ? '店裡比較吵' : /熱|冷氣/.test(t) ? '店裡比較熱' : '座位不夠';
  return g.say || '';
}
const when = (t) => (t.match(/(週[一二三四五六日末]|星期[一二三四五六日天]|假日|禮拜[一二三四五六天])(早上|中午)?/) || [''])[0];

function customFor(t, profile, used) {
  if (used.has('custom') || !profile.custom?.length) return '';
  used.add('custom');
  const c = /甜/.test(t) ? '少糖' : /鹹|醬/.test(t) ? '醬少一點' : '';
  return c && profile.custom.includes(c) ? `點餐時可以跟我們說「${c}」` : `點餐時可以跟我們說「${profile.custom.slice(0, 3).join('」「')}」`;
}
function factFor(keys, profile, used) {
  for (const f of profile.facts) if (!used.has(f.text) && f.about.some((a) => keys.includes(a))) { used.add(f.text); return f.text; }
  return '';
}

/* 主程式：回傳一則針對這則評論的回覆 */
export function compose({ rating, text, author }, profile = PROFILE) {
  const t = String(text || '').trim();
  const a = analyse(rating, t);
  const seed = hash(t + rating);
  const name = nameOf(author);
  if (a.lang === 'en') return composeEn(rating, t, author, profile, a, seed);
  const items = itemsIn(t);
  const gripes = GRIPES.filter((g) => g.re.test(unNeg(t)));
  const used = new Set();
  const end = `— ${profile.sign}`;
  const hi = name ? `${name}您好，` : '您好，';

  if (!t) {
    if (rating >= 4) return `謝謝您給我們 ${rating} 顆星！期待下次再為您做一份早午餐 😊 ${end}`;
    return `${hi}很抱歉這次沒有讓您滿意。方便的話請私訊我們的 LINE（${profile.line}），告訴我們哪裡可以做得更好。${end}`;
  }

  if (a.urgent) {
    const g = gripes.find((x) => x.urgent);
    const extra = gripes.find((x) => x.k === 'attitude') ? '，又讓您感受到不好的應對' : '';
    return `${hi}${g.say}${extra}，真的非常抱歉。食品安全是我們最重視的事，${g.act}${extra ? '，也會和當天的夥伴確認處理方式' : ''}。請私訊我們的 LINE（${profile.line}）或來電 ${profile.phone}，店長會親自跟您聯繫。${end}`;
  }

  if (rating <= 2) {
    const g1 = gripes[0]; const g2 = gripes[1];
    const w = when(t);
    let say = g1 ? gripeSay(g1, t, items) : '這次的用餐經驗不如預期';
    if (g1?.k === 'wait' && w && !say.includes(w)) say = `${w}${say}`;
    const both = g2 ? `${say}，${gripeSay(g2, t, items).replace(/^讓您/, '')}` : say;
    const noExplain = /沒有?說明|沒解釋|沒人理|沒有人理|沒人處理|也沒說/.test(t);
    const feel = noExplain ? (g1?.k === 'wait' ? '等了那麼久又沒有人說明，換作是我們也會很失望。' : '還沒有得到說明，換作是我們也會很失望。') : '';
    const acts = [g1?.act, g2?.act].filter(Boolean);
    if (g1?.k === 'wait' && noExplain) acts.push('也會提醒夥伴主動告知等候時間');
    if (g1?.k === 'taste' || g2?.k === 'taste') { const f = customFor(t, profile, used); if (f) acts.push(`下次${f.replace(/^點餐時/, '點餐時也')}`); }
    if (g1?.k === 'parking' || g2?.k === 'parking') { const f = factFor(['parking'], profile, used); if (f) acts.unshift(f); }
    const act = acts.length ? acts.map((x, i) => (i ? x.replace(/^我們會/, '也會') : x)).join('，') + '。' : '我們會確認當時的狀況並改進。';
    const close = pick(['方便的話請私訊我們的 LINE（{line}）告訴我們用餐日期，讓我們有機會補救。', '如果願意，請私訊我們的 LINE（{line}），讓我們好好了解當天的狀況。'], seed).replace('{line}', profile.line);
    return `${hi}${both}，真的非常抱歉。${feel}${act}${close}${end}`;
  }

  if (rating === 3) {
    const parts = gripes.slice(0, 2).map((g) => {
      if (g.k === 'parking') { const f = factFor(['parking'], profile, used); return `附近確實不好停車，${f || '我們會把附近的停車資訊補上'}，下次可以參考。`; }
      if (g.k === 'taste') return `${gripeSay(g, t, items)}的部分，${g.act}。`;
      return `${gripeSay(g, t, items).replace(/^讓您/, '')}的部分，${g.act}。`;
    });
    const good = items.length && clauses(t).some((c) => PRAISE.test(c) && c.includes(items[0])) ? `很高興您喜歡我們的${items[0]}；` : '';
    const close = parts.length ? '希望下次能讓您吃得更滿意。' : '我們會繼續努力，希望下次能讓您留下更好的印象。';
    return `${hi}謝謝您給我們真實的回饋。${good}${parts.join('')}${close}${end}`;
  }

  /* 4～5 星 */
  const open = name ? pick([`${name}您好！`, `謝謝${name}的好評！`], seed) : pick(['謝謝您的好評！', '謝謝您特地留下評論！', '謝謝您來用餐，還寫了這麼用心的評論！'], seed);
  const lines = [];
  const quoteC = clauses(t).find((c) => PRAISE.test(c) && items.some((it) => c.includes(it)) && !GRIPES.some((g) => g.re.test(c)) && c.length <= 16);
  const it = items.find((x) => !/醬油膏/.test(x));
  if (quoteC) lines.push(`聽到您說「${quoteC.replace(/[！!～~啦耶喔]+$/, '')}」，我們真的很開心 😊`);
  else if (it && clauses(t).some((c) => PRAISE.test(c) && c.includes(it))) lines.push(`您喜歡我們的${it}，是我們最開心的事 😊`);
  const fact = it ? factFor(items, profile, used) : '';
  if (fact) lines.push(`${fact}，${pick([`能被您${DRINKS.test(it) ? '喝' : '吃'}出來真的很感動。`, '被您注意到真的很開心。'], seed, 1)}`);
  const staff = STAFF.find(([w]) => t.includes(w));
  if (staff && /親切|熱情|貼心|笑容|記得|服務|好|讚|可愛|溫柔/.test(t)) {
    if (staff[1] === '老闆') lines.push(/記得/.test(t) ? '記得常客的口味，是我們很珍惜的事。' : '被您稱讚服務好，我們真的很開心。');
    else lines.push(staff[1] === '夥伴' ? '您對夥伴的稱讚，我們都會轉達。' : `您對${staff[1]}的稱讚，我們會轉告${staff[1]}。`);
  }
  if (!lines.length) {
    if (/乾淨|消毒|安心/.test(t)) lines.push('店裡的乾淨被您注意到，夥伴們每天的整理都值得了。');
    else if (/很快|好快|迅速|有效率/.test(t)) lines.push('出餐快是我們一直在努力的事，謝謝您注意到。');
    else if (/便宜|實在|划算|CP/i.test(t)) lines.push('能讓您覺得實在，我們就放心了。');
    else if (/好找|捷運|方便/.test(t)) lines.push('很高興您一下就找到我們。');
    else if (t.length <= 12) lines.push(`看到「${t.replace(/[！!。.～~]+$/, '')}」，是我們最好的鼓勵 😊`);
    else lines.push('謝謝您的肯定，我們會繼續保持 😊');
  }
  if (gripes.length) {
    const g = gripes[0];
    if (g.k === 'parking') { const f = factFor(['parking'], profile, used); lines.push(`停車不方便的部分，${f || '我們會把附近的停車資訊補上'}。`); }
    else if (g.k === 'taste') { const f = customFor(t, profile, used); lines.push(`${gripeSay(g, t, items)}的部分，${g.act}${f ? `；下次${f}` : ''}。`); }
    else if (g.k === 'wait') { const w = when(t); lines.push(`${w ? w + '尖峰' : '尖峰時段'}${gripeSay(g, t, items).replace(/^出餐/, '出餐')}，真的不好意思，${g.act}。`); }
    else lines.push(`也謝謝您提醒我們${gripeSay(g, t, items).replace(/^讓您/, '')}，${g.act}。`);
  }
  const next = t.match(/(下次|下回|改天)(想|要|會|再)?(試試看?|試|吃|點|來吃)?([\u4e00-\u9fff]{0,4}?)(鬆餅|蛋餅|鐵板麵|三明治|厚片|蘿蔔糕|漢堡|奶茶|咖啡|義大利麵|薯餅)/);
  if (next) lines.push(`下次來試試${next[5]}，再告訴我們喜不喜歡！`);
  else if (/第一次/.test(t)) lines.push('第一次來就喜歡上我們，希望之後常常見到您！');
  else if (/每天|常常|常客|每次|天天/.test(t)) lines.push('謝謝您常常來報到，明天見！');
  else if (/小朋友|小孩|孩子/.test(t)) lines.push('也謝謝小朋友的捧場，期待下次再見！');
  else lines.push(pick(['期待下次再見！', '下次見！', '期待您再來！'], seed, 2));
  return `${open}${lines.join('')}${end}`.replace(/！！/g, '！').replace(/(😊|🙌)(?=[^\s])/g, '$1 ');
}

function composeEn(rating, t, author, profile, a, seed) {
  const first = String(author || '').trim().split(/\s+/)[0];
  const hi = /^[A-Za-z]+$/.test(first) ? `Hi ${first}, ` : '';
  const end = ` — ${profile.signEn}`;
  const food = (t.match(/egg crepe|danbing|milk tea|sandwich|pancake|radish cake|noodles|toast|coffee|burger/i) || [])[0];
  if (a.urgent || rating <= 2) return `${hi}we're truly sorry about your experience. We take this seriously and will look into what happened right away. Please message us on LINE (${profile.line}) so our manager can follow up with you personally.${end}`;
  if (rating === 3) return `${hi}thank you for the honest feedback. We'll keep working on it and hope to give you a better meal next time.${end}`;
  return `${hi}thank you so much for the kind words!${food ? ` We're thrilled you enjoyed the ${food.toLowerCase()}${/egg crepe|danbing/i.test(food) ? ' — we roll the crust fresh every morning' : ''}.` : ' We\'re so glad you enjoyed your visit.'} ${pick(['Hope to see you again soon!', 'See you next time!'], seed)}${end}`;
}

/* 老闆修改回覆時的把關：公開回覆不要承諾補償、不要說「保證」 */
export function riskCheck(text) {
  const t = String(text || ''); const out = [];
  if (/保證|絕對|一定不會|永遠不會/.test(t)) out.push('避免「保證、絕對」這類說法，做不到會更傷');
  if (/退款|退錢|賠償|賠您|免費|招待|折扣|優惠券|送您/.test(t)) out.push('公開回覆不要承諾補償，改成「請私訊我們」處理');
  if (/09\d{2}-?\d{3}-?\d{3}/.test(t)) out.push('不要在公開回覆寫客人的電話');
  if (/(你|妳)(自己|根本|才)|奧客|亂寫|造謠/.test(t)) out.push('語氣像在反駁客人，建議先道歉再說明');
  return out;
}
