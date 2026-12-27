# AGENTS.md

給 AI coding agent 的專案說明。請用繁體中文撰寫介面文字、註解與回覆。

## 專案

小店線上訂購單：顧客不需登入，選商品、填取貨資料後送出；店家在 Google Sheet 管理商品與訂單。

- 後端：Google Apps Script（V8）
- 資料庫：Google Sheet
- 前端：HTML Service + 原生 JavaScript + Bootstrap 5（CDN）
- 取貨方式：到店自取、取貨付款
- **不做金流**，不收集信用卡或銀行帳號

## 檔案

| 路徑 | 用途 |
|---|---|
| `src/appsscript.json` | 權限範圍與網站部署設定 |
| `src/Config.js` | 常數、欄位定義、設定讀取 |
| `src/Code.js` | `doGet` 與對外 API |
| `src/Orders.js` | 訂單驗證、寫入、通知 |
| `src/Setup.js` | 初始化試算表 |
| `src/Index.html` | 頁面結構 |
| `src/Styles.html` | CSS |
| `src/Api.html` | 前端呼叫後端的唯一出口 |
| `src/App.html` | 前端邏輯 |
| `tests/` | 以假的 Google 服務測試後端 |

## 指令

- `npm test`：執行測試，不需安裝套件。改完程式一定要跑。
- `npm run push`：上傳到 Apps Script。只有使用者要求時才執行。

## 安全規則（這是公開 repo）

1. 不得把試算表 ID、指令碼 ID、Email、電話、金鑰或顧客資料寫進程式、測試、文件或 commit 訊息。
2. 機密值只放在指令碼屬性：`SPREADSHEET_ID`、`NOTIFY_EMAIL`。
3. 不得提交 `.clasp.json`、`.clasprc.json` 或試算表匯出檔，也不要放寬 `.gitignore`。
4. **結尾沒有底線的全域函式，任何訪客都能呼叫。** 內部函式一律以 `_` 結尾。新增公開函式時，要驗證輸入並更新測試中的公開函式清單。
5. 不得新增會回傳訂單列表或顧客個資的公開函式。
6. 不信任前端資料。價格、庫存、日期與總金額都由後端重新檢查。
7. 使用者輸入寫進試算表前，要經過 `cellText_()`，防止公式注入。
8. 前端用 `textContent` 顯示資料，不用 `innerHTML`。
9. 記錄檔不得包含姓名或電話。

## 開發慣例

- 會讀後再寫的流程（庫存、訂單編號）要放在 `LockService` 鎖內，並在鎖內重新讀取。
- 寄信放在鎖外；寄信失敗不能讓訂單失敗。
- 用 `getValues` / `setValues` 批次讀寫，避免在迴圈中逐格讀取。
- 可給顧客看的錯誤用 `UserError`，其他錯誤只回傳通用訊息。
- 改試算表欄位時，要同步改 `HEADERS`、讀寫程式與測試，並說明既有試算表如何調整。
- 前端只能透過 `api` 物件呼叫後端，不要在其他檔案使用 `google.script.run`。
- 沒有必要時，不增加套件、打包工具或 OAuth 權限。

## 完成前檢查

- [ ] `npm test` 全部通過
- [ ] `git diff` 沒有機密或個資
- [ ] 手機寬度（375px）可正常操作
- [ ] 部署步驟有變動時已更新 `README.md`
