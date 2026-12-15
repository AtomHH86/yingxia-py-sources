# 央视全频道 · 映匣訂閱（分享版）

央視 21 個頻道站點蜘蛛（CCTV-1~17、5+、4K/8K 超高清、CGTN），適配映匣（iOS）。附直播清單 319 台。

線路維護方式：蜘蛛播放時即時向三個持續維護的公開清單取線（iptv-org、reysc/M3U8、ANOKO1122，均每日自動更新），逐線驗證挑最高畫質；清單暫時取不到時自動改用內建實測備用線。維護方更新清單，使用者端不用換訂閱。

## 訂閱地址

把本倉庫推到 GitHub 後，訂閱地址二選一（把 `<user>/<repo>` 換成你的）：

- GitHub raw：`https://raw.githubusercontent.com/<user>/<repo>/main/subscription.json`
- jsDelivr（國內較快）：`https://cdn.jsdelivr.net/gh/<user>/<repo>@main/subscription.json`

映匣 → 設定 → 訂閱 → 貼上地址即可。之後更新倉庫，使用者端自動跟上。

## 內容

| 檔案 | 說明 |
|---|---|
| `cctv.js` | 全頻道蜘蛛（主推）：21 台、6 分類，即時取線＋備用線雙保險 |
| `cctv4k.js` | 4K 專版蜘蛛：只含 CCTV-4K/8K |
| `subscription.json` | 訂閱入口（站點＋直播） |
| `lives.txt` | 直播清單（央視、港台、境外等 5 組，319 台） |
| `cctv4k.js.md5` | 蜘蛛校驗值 |

## 線路說明（2026-12-09 實測）

- 21 台全部驗活通過：CCTV-4K 有真 4K（2160p）線，其餘多為 1080p。
- 央視官方 4K CDN 線部分地區會被區域封鎖，蜘蛛會自動改走其他線。
- 全部線路不可用時，蜘蛛會回報每條線的失敗原因，不會靜默黑屏。

## 推上 GitHub

```bash
git init && git add. && git commit -m "央视4K v1.0.0"
git remote add origin https://github.com/<user>/<repo>.git
git push -u origin main
```

## TG 發布文案

```
【映匣訂閱】央视全频道 v1.1.0
CCTV 21 台（含 4K/8K 超高清）+ 直播 319 台
訂閱：<訂閱地址>
映匣 → 設定 → 訂閱 → 貼上即可
線路即時取自每日維護的公開清單，失效自動切線，不用換訂閱
```

版本紀錄：v1.1.0（2026-12-09）全頻道＋即時取線；v1.0.0 央视4K 首發
