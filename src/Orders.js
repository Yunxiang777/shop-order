/** 訂單驗證與寫入。前端傳來的資料一律視為不可信。 */

function readProducts_(ss) {
  return readRows_(ss, SHEET.PRODUCTS)
    .map((r, i) => ({
      row: i + 2,
      id: String(r[0]).trim(),
      name: String(r[1]).trim(),
      description: String(r[2]).trim(),
      price: Number(r[3]),
      // 庫存空白 = 不限量；填錯則視為 0，避免超賣
      stock: r[4] === '' ? null : Math.max(0, Math.floor(Number(r[4]) || 0)),
      image: /^https:\/\//.test(String(r[5])) ? String(r[5]).trim() : '',
      active: r[6] === true && r[3] !== '',
    }))
    .filter((p) => p.id && p.name && Number.isFinite(p.price) && p.price >= 0);
}

function validateOrder_(input, settings) {
  const data = input && typeof input === 'object' ? input : {};
  const text = (v) => (typeof v === 'string' ? v.trim() : '');

  // 蜜罐欄位：真人看不到，有填就是機器人
  if (text(data.website)) throw new UserError('無法送出訂單');
  if (!settings.accepting) throw new UserError('目前暫停接單');

  const requestId = text(data.requestId);
  if (!/^[0-9a-f-]{36}$/i.test(requestId)) throw new UserError('請重新整理頁面後再試');

  const name = text(data.name);
  if (!name || name.length > LIMIT.NAME) throw new UserError('請填寫姓名（30 字以內）');

  const phone = text(data.phone).replace(/[\s()-]/g, '');
  if (!/^0\d{8,9}$/.test(phone)) throw new UserError('請填寫正確的電話，例如 0912345678');

  const note = text(data.note);
  if (note.length > LIMIT.NOTE) throw new UserError('備註請在 200 字以內');

  const date = text(data.pickupDate);
  const today = today_();
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(date + 'T00:00:00Z') : null;
  if (!parsed || isNaN(parsed) || parsed.toISOString().slice(0, 10) !== date) {
    throw new UserError('請選擇取貨日期');
  }
  if (date < addDays_(today, settings.minDays) || date > addDays_(today, settings.maxDays)) {
    throw new UserError('取貨日期不在可預訂範圍');
  }
  if (settings.closedDays.includes(parsed.getUTCDay())) {
    throw new UserError('這天公休，請選擇其他日期');
  }

  const slot = text(data.pickupSlot);
  if (!settings.slots.includes(slot)) throw new UserError('請選擇取貨時段');

  if (!Array.isArray(data.items) || !data.items.length) throw new UserError('請先選擇商品');
  if (data.items.length > LIMIT.ITEM_KINDS) throw new UserError('商品種類過多');
  const quantities = new Map();
  data.items.forEach((item) => {
    const id = text(item && item.id);
    const qty = item && item.qty;
    if (!id || !Number.isInteger(qty) || qty < 1) throw new UserError('商品數量有誤');
    quantities.set(id, (quantities.get(id) || 0) + qty);
  });
  quantities.forEach((qty) => {
    if (qty > LIMIT.QTY_PER_ITEM) throw new UserError('單項商品最多 99 份');
  });

  return { requestId, name, phone, note, date, slot, quantities, expectedTotal: data.expectedTotal };
}

function placeOrder_(input) {
  const ss = getSpreadsheet_();
  const settings = readSettings_(ss);
  const order = validateOrder_(input, settings);

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) throw new UserError('目前訂購人數較多，請再送出一次');

  let result;
  try {
    // 必須在鎖內重新讀取，庫存與流水號才會正確
    const existing = readRows_(ss, SHEET.ORDERS);
    const duplicate = existing.find((r) => r[10] === order.requestId);
    if (duplicate) return { orderId: String(duplicate[0]), total: Number(duplicate[7]) };

    const orderId = nextOrderId_(existing, settings.dailyLimit);
    const lines = buildLines_(ss, order.quantities);
    const total = lines.reduce((sum, l) => sum + l.subtotal, 0);
    if (total !== order.expectedTotal) {
      throw new UserError('商品價格已更新，請重新整理頁面後再訂購');
    }
    writeOrder_(ss, orderId, order, lines, total);
    result = { orderId, total, lines };
  } finally {
    lock.releaseLock();
  }

  notifyShop_(settings, order, result);
  return { orderId: result.orderId, total: result.total };
}

function nextOrderId_(rows, dailyLimit) {
  const prefix = today_().replace(/-/g, '') + '-';
  const latest = rows.reduce((max, r) => {
    const id = String(r[0]);
    return id.startsWith(prefix) ? Math.max(max, Number(id.slice(prefix.length)) || 0) : max;
  }, 0);
  if (latest >= dailyLimit) throw new UserError('今日訂單已滿，請明天再訂購');
  return prefix + String(latest + 1).padStart(3, '0');
}

function buildLines_(ss, quantities) {
  const products = new Map(readProducts_(ss).map((p) => [p.id, p]));
  return [...quantities].map(([id, qty]) => {
    const product = products.get(id);
    if (!product || !product.active) throw new UserError('有商品已下架，請重新整理頁面');
    if (product.stock !== null && product.stock < qty) {
      throw new UserError(`「${product.name}」庫存不足，剩下 ${product.stock} 份`);
    }
    return { product, qty, subtotal: product.price * qty };
  });
}

function writeOrder_(ss, orderId, order, lines, total) {
  const products = ss.getSheetByName(SHEET.PRODUCTS);
  const items = ss.getSheetByName(SHEET.ITEMS);
  const orders = ss.getSheetByName(SHEET.ORDERS);
  const itemStart = items.getLastRow() + 1;
  const stockLines = lines.filter((l) => l.product.stock !== null);
  const setStock = (l, value) => products.getRange(l.product.row, 5).setValue(value);

  try {
    stockLines.forEach((l) => setStock(l, l.product.stock - l.qty));
    items.getRange(itemStart, 1, lines.length, HEADERS[SHEET.ITEMS].length).setValues(
      lines.map((l) => [cellText_(orderId), cellText_(l.product.id), cellText_(l.product.name), l.product.price, l.qty, l.subtotal])
    );
    // 訂單列最後才寫：有這一列才算訂單成立
    orders.getRange(orders.getLastRow() + 1, 1, 1, HEADERS[SHEET.ORDERS].length).setValues([[
      cellText_(orderId),
      new Date(),
      cellText_(order.name),
      cellText_(order.phone),
      cellText_(order.date),
      cellText_(order.slot),
      cellText_(summary_(lines)),
      total,
      cellText_(order.note),
      ORDER_STATUSES[0],
      cellText_(order.requestId),
    ]]);
    SpreadsheetApp.flush();
  } catch (err) {
    stockLines.forEach((l) => setStock(l, l.product.stock));
    items.getRange(itemStart, 1, lines.length, HEADERS[SHEET.ITEMS].length).clearContent();
    throw err;
  }
}

/** 開頭加單引號，強制存成純文字：防止公式注入，也保留電話開頭的 0。 */
function cellText_(value) {
  return value === '' ? '' : "'" + value;
}

function summary_(lines) {
  return lines.map((l) => `${l.product.name} x${l.qty}`).join('、');
}

function notifyShop_(settings, order, result) {
  try {
    const to = PropertiesService.getScriptProperties().getProperty(PROP.NOTIFY_EMAIL);
    if (!to || MailApp.getRemainingDailyQuota() < 1) return;
    MailApp.sendEmail({
      to: to,
      subject: `[${settings.shopName}] 新訂單 ${result.orderId}`,
      body: [
        `訂單編號：${result.orderId}`,
        `取貨：${order.date} ${order.slot}`,
        `姓名：${order.name}`,
        `電話：${order.phone}`,
        `品項：${summary_(result.lines)}`,
        `總金額：NT$ ${result.total}`,
        `備註：${order.note || '無'}`,
      ].join('\n'),
    });
  } catch (err) {
    // 訂單已成立，寄信失敗不影響顧客；記錄中不放個資
    console.error('通知信寄送失敗：' + result.orderId);
  }
}
