/**
 * 共用常數與設定讀取。
 * 這個檔案會公開在 GitHub：不要寫入試算表 ID、Email、電話或任何金鑰。
 * 機密值一律放在「指令碼屬性」(Script Properties)。
 */

const TIME_ZONE = 'Asia/Taipei';

const PROP = {
  SPREADSHEET_ID: 'SPREADSHEET_ID',
  NOTIFY_EMAIL: 'NOTIFY_EMAIL',
};

const SHEET = {
  PRODUCTS: '商品',
  ORDERS: '訂單',
  ITEMS: '訂單明細',
  SETTINGS: '設定',
};

/** 欄位順序就是程式讀寫的順序，調整時要連同讀寫程式一起改。 */
const HEADERS = {
  商品: ['商品編號', '名稱', '說明', '單價', '庫存', '圖片網址', '上架'],
  訂單: ['訂單編號', '建立時間', '姓名', '電話', '取貨日期', '取貨時段', '品項', '總金額', '備註', '狀態', '請求識別碼'],
  訂單明細: ['訂單編號', '商品編號', '品名', '單價', '數量', '小計'],
  設定: ['項目', '值', '說明'],
};

const ORDER_STATUSES = ['新訂單', '已確認', '可取貨', '已完成', '已取消'];

const LIMIT = {
  NAME: 30,
  NOTE: 200,
  QTY_PER_ITEM: 99,
  ITEM_KINDS: 50,
};

/** 可以直接顯示給顧客看的錯誤。其他錯誤只會回傳通用訊息。 */
class UserError extends Error {}

function getSpreadsheet_() {
  const id = PropertiesService.getScriptProperties().getProperty(PROP.SPREADSHEET_ID);
  if (!id) throw new Error('尚未初始化，請先在編輯器執行 setup');
  return SpreadsheetApp.openById(id);
}

function readRows_(ss, sheetName) {
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet) throw new Error('找不到工作表：' + sheetName);
  const last = sheet.getLastRow();
  if (last < 2) return [];
  return sheet.getRange(2, 1, last - 1, HEADERS[sheetName].length).getValues();
}

function readSettings_(ss) {
  const map = {};
  readRows_(ss, SHEET.SETTINGS).forEach(([key, value]) => {
    map[String(key).trim()] = String(value).trim();
  });
  const number = (key, fallback) => {
    const n = Number(map[key]);
    return map[key] && Number.isInteger(n) && n >= 0 ? n : fallback;
  };
  const minDays = number('最早幾天後取貨', 1);
  return {
    shopName: map['店名'] || '線上訂購',
    announcement: map['公告'] || '',
    address: map['取貨地址'] || '',
    phone: map['店家電話'] || '',
    accepting: map['接單中'] !== '否',
    slots: (map['取貨時段'] || '').split(/[,，、]/).map((s) => s.trim()).filter(Boolean),
    closedDays: [...(map['公休日'] || '')].map((c) => '日一二三四五六'.indexOf(c)).filter((n) => n >= 0),
    minDays: minDays,
    maxDays: Math.max(minDays, number('最晚幾天後取貨', 14)),
    dailyLimit: number('每日訂單上限', 100),
  };
}

function today_() {
  return Utilities.formatDate(new Date(), TIME_ZONE, 'yyyy-MM-dd');
}

function addDays_(isoDate, days) {
  const d = new Date(isoDate + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
