# 小店訂購單

用 Google Apps Script 和 Google Sheet 做的線上訂購單。顧客不用登入即可訂購，到店取貨時付款。

## 功能

- 商品、價格、庫存和上下架都在試算表管理
- 可設定取貨時段、公休日、可預訂天數與每日訂單上限
- 防止超賣和重複送單
- 新訂單以 Email 通知店家

## 安裝

需要 Node.js 與 Google 帳號。

1. 到 [Apps Script 設定](https://script.google.com/home/usersettings) 開啟「Google Apps Script API」。
2. 到 [Apps Script](https://script.google.com) 新增專案，在「專案設定」複製**指令碼 ID**。
3. 安裝並登入 clasp：

   ```bash
   npm install -g @google/clasp
   npm run login
   ```

4. 把 `.clasp.json.example` 複製成 `.clasp.json`，填入指令碼 ID。
5. 上傳程式。如果詢問是否覆蓋 manifest，選擇是：

   ```bash
   npm run push
   ```

6. 重新整理 Apps Script 編輯器，開啟 `Setup` 檔案，選擇 `setup` 執行並授權。
7. 從執行記錄開啟試算表網址，修改「商品」和「設定」。

## 對外上線

1. 在 Apps Script 編輯器選擇「部署 → 新增部署作業 → 網頁應用程式」。
2. 執行身分選「我」，存取權選「所有人」（不需登入 Google）。
3. 部署後，用無痕視窗開啟網址，實際下一筆測試訂單。

之後更新程式時，先執行 `npm run push`，再到「部署 → 管理部署作業 → 編輯」選擇「新版本」。這樣網址不會改變。

## 日常管理

- **下架商品：** 取消勾選「上架」。
- **不限庫存：** 「庫存」留空。
- **處理訂單：** 在「訂單」工作表修改「狀態」。
- **取消訂單：** 狀態改為「已取消」，並手動把數量加回庫存。
- **改通知信箱：** 在「專案設定 → 指令碼屬性」修改 `NOTIFY_EMAIL`。

不要更改工作表名稱、欄位順序或「設定」的項目名稱。

## 安全

- 試算表含有顧客姓名與電話，**不要開啟「知道連結的任何人」共用**。
- 試算表 ID 和通知信箱存在指令碼屬性，不在程式碼中。
- `.gitignore` 只能擋下尚未提交的檔案。機密一旦被提交過，就要從 Git 歷史移除並更換。
- 定期刪除不再需要的訂單資料。

## 限制

- 網址是 `script.google.com` 開頭，頁面上方可能出現 Google 的提示列。
- 沒有真人驗證，只靠隱藏欄位和每日上限減少惡意灌單。
- 適合訂單量不大的小店。

## 測試

```bash
npm test
```
