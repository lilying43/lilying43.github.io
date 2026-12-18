# LINE 訂位小幫手（Google Apps Script）

把 LINE 官方帳號變成會自己回答常見問題、幫客人訂位、前一天自動提醒的小幫手。
資料放在店家自己的 Google 試算表，不用租主機，每月 0 元起。

- **安裝教學（一步一步）**：https://lilying43.github.io/kit/line-booking-bot/
- **先看怎麼運作（demo）**：https://lilying43.github.io/demo/line/

| 檔案 | 做什麼 |
| --- | --- |
| `Code.gs` | 接 LINE Webhook、讀寫試算表（設定／常見問題／訂位／客人問題）、Flex 卡片、定時提醒與每日總覽 |
| `Bot.gs` | 對話邏輯：日期／時間／人數解析、座位計算（含用餐時間重疊）、提醒排程、問題轉給老闆、從老闆的回覆學新問題。不碰網路與試算表，和網站 demo 是同一份程式 |

開發者備註：`Bot.gs` 由 `demo/line/bot.js` 去掉 `export` 產生，改邏輯請改 `bot.js` 再重新產生：

```sh
{ head -3 kit/line-booking-bot/Bot.gs; sed 's/^export //' demo/line/bot.js; } > /tmp/Bot.gs && mv /tmp/Bot.gs kit/line-booking-bot/Bot.gs
```
