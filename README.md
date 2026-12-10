# WealthNote 個人資產管理系統（v1.0 MVP）

免費、無廣告、隱私優先的個人資產管理 Web App，採用**純 HTML + CSS + ES Module JavaScript** 搭配 **Firebase CDN** 與 **Chart.js CDN**，無需建置工具，可直接以 Live Server 預覽或部署至 GitHub Pages。

## 已實作功能（v1.0 P0）

- **身分驗證（Google / Email）**：Google 帳號登入、Email／密碼登入與註冊、個人資料保護告知與防詐騙聲明。
- **F1 記帳與月報**：右下角常駐「＋」快速記帳（必填 2 欄、3 次點擊完成）、支出／收入／轉帳／餘額調整、預設分類與分類管理、月份明細與篩選搜尋、分類支出排行與上月比較、支援離線記帳與自動同步。
- **F2 資產總覽**：首頁精簡 4 張卡片（淨資產與近 1M／6M／1Y／全部走勢圖、本月收支、資產配置環圖、即時提醒）、每日自動記錄淨值快照、外幣匯率換算與日期標示。
- **F3 帳戶管理**：依資產／負債類型分組與小計、封存帳戶、餘額調整保留歷史紀錄、無市場報價資產手動估值。
- **F4 資產配置與再平衡**：資產類別／幣別／市場／短中長期四維度檢視、自訂目標比例（強制合計 100%）、偏離百分點提醒與再平衡金額試算（不推薦標的）。
- **F5 投資績效（台股／ETF）**：支援買進、賣出、現金股利、股票股利、分割／合併（含手續費與證交稅）；平均成本法即時計算未實現／已實現損益、股利、總報酬率與 XIRR；點擊任一績效數字可展開計算公式與交易來源；市值旁標示報價日期與逾 1 交易日過期警示。
- **隱私與設定（N1–N10）**：深淺色主題、台股紅漲綠跌／國際綠漲紅跌切換、JSON／CSV 完整匯出、一鍵永久刪除帳號與 `users/{uid}` 全部個人資料。

## 本機預覽（Live Server）

1. 使用 VS Code **Live Server** 開啟根目錄的 `index.html`。
2. 投資績效 10 組人工驗算測試可透過 Live Server 開啟 `tests/verify-finance.html` 即時驗證。

## Firebase Console 前置設定

1. **Authentication**：於 Firebase Console → Authentication → Sign-in method 啟用 **Google** 與 **Email/Password**，並於「授權網域」確認包含 `localhost`、`127.0.0.1` 與您的 `<帳號>.github.io`。
2. **Cloud Firestore**：建立 Firestore 資料庫（建議選 `asia-east1` 台灣），並將根目錄的 `firestore.rules` 內容發佈至「規則（Rules）」，確保所有個人資料嚴格隔離於 `users/{uid}` 底下。
3. **複合索引**：可透過 Firebase CLI 執行 `firebase deploy --only firestore:rules,firestore:indexes` 同步部署 `firestore.indexes.json`。

## GitHub Pages 部署

直接將本專案推送至 GitHub 儲存庫，於 **Settings → Pages** 選擇 `main` 分支根目錄（`/`）即可完成靜態部署（已採用 Hash Router `#/`，重新整理不會 404）。
