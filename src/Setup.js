/**
 * 第一次使用時，在 Apps Script 編輯器選擇 setup 並執行。
 * 會建立試算表，並把試算表 ID 與通知信箱存到指令碼屬性。重複執行不會覆蓋資料。
 */
function setup() {
  // setup 必須是公開函式才能在編輯器執行，所以要擋下網站訪客
  const owner = Session.getEffectiveUser().getEmail();
  if (!owner || Session.getActiveUser().getEmail() !== owner) throw new Error('沒有權限');

  const props = PropertiesService.getScriptProperties();
  let id = props.getProperty(PROP.SPREADSHEET_ID);
  const ss = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.create('小店訂購單資料庫');
  if (!id) props.setProperty(PROP.SPREADSHEET_ID, ss.getId());
  if (!props.getProperty(PROP.NOTIFY_EMAIL)) props.setProperty(PROP.NOTIFY_EMAIL, owner);
  ss.setSpreadsheetTimeZone(TIME_ZONE);

  const products = ensureSheet_(ss, SHEET.PRODUCTS, [
    ['P001', '範例：手工餅乾', '請換成你的商品', 120, 20, '', true],
    ['P002', '範例：磅蛋糕', '庫存留空代表不限量', 280, '', '', true],
  ]);
  if (products) {
    products.getRange('A2:A').setNumberFormat('@');
    products.getRange('G2:G200').insertCheckboxes();
  }

  const orders = ensureSheet_(ss, SHEET.ORDERS, []);
  if (orders) {
    orders.getRange('B2:B').setNumberFormat('yyyy-mm-dd hh:mm');
    orders.getRange('J2:J').setDataValidation(
      SpreadsheetApp.newDataValidation().requireValueInList(ORDER_STATUSES, true).build()
    );
  }

  ensureSheet_(ss, SHEET.ITEMS, []);

  const settings = ensureSheet_(ss, SHEET.SETTINGS, []);
  if (settings) {
    const rows = [
      ['店名', '我的小店', '顯示在網站標題'],
      ['公告', '', '顯示在頁面上方，可留空'],
      ['取貨地址', '', '會公開顯示'],
      ['店家電話', '', '會公開顯示'],
      ['接單中', '是', '填「否」即暫停接單'],
      ['取貨時段', '11:00-13:00,13:00-15:00,15:00-18:00', '用逗號分隔'],
      ['公休日', '', '例如「日一」代表週日、週一公休'],
      ['最早幾天後取貨', '1', '建議至少 1；填 0 可選當天，但不會擋已過的時段'],
      ['最晚幾天後取貨', '14', ''],
      ['每日訂單上限', '100', '避免被惡意灌單'],
    ];
    settings.getRange('B2:B').setNumberFormat('@');
    settings.getRange(2, 1, rows.length, 3).setValues(rows);
  }

  // 移除新試算表預設的空白工作表
  if (!id) {
    ss.getSheets()
      .filter((s) => !HEADERS[s.getName()])
      .forEach((s) => ss.deleteSheet(s));
  }
  console.log('完成，試算表網址：' + ss.getUrl());
}

/** 工作表已存在時回傳 null，不更動內容。 */
function ensureSheet_(ss, name, rows) {
  if (ss.getSheetByName(name)) return null;
  const sheet = ss.insertSheet(name);
  const headers = HEADERS[name];
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
  sheet.setFrozenRows(1);
  if (rows.length) sheet.getRange(2, 1, rows.length, headers.length).setValues(rows);
  return sheet;
}
