/**
 * 網站入口與對外 API。
 *
 * 安全注意：名稱結尾沒有底線的全域函式，任何訪客都能用 google.script.run 呼叫。
 * 內部函式一律以底線結尾（例如 readRows_）。
 */

function doGet() {
  let title = '線上訂購';
  try {
    title = readSettings_(getSpreadsheet_()).shopName;
  } catch (err) {
    console.error(err);
  }
  return HtmlService.createTemplateFromFile('Index')
    .evaluate()
    .setTitle(title)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** 公開：取得商店資訊與上架商品。 */
function getShopData() {
  return respond_(() => {
    const ss = getSpreadsheet_();
    const s = readSettings_(ss);
    const today = today_();
    return {
      shop: {
        name: s.shopName,
        announcement: s.announcement,
        address: s.address,
        phone: s.phone,
        accepting: s.accepting,
        slots: s.slots,
        closedDays: s.closedDays,
        minDate: addDays_(today, s.minDays),
        maxDate: addDays_(today, s.maxDays),
      },
      products: readProducts_(ss)
        .filter((p) => p.active)
        .map((p) => ({
          id: p.id,
          name: p.name,
          description: p.description,
          price: p.price,
          stock: p.stock,
          image: p.image,
        })),
    };
  });
}

/** 公開：建立訂單。 */
function createOrder(input) {
  return respond_(() => placeOrder_(input));
}

function include_(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

function respond_(fn) {
  try {
    return { ok: true, data: fn() };
  } catch (err) {
    if (err instanceof UserError) return { ok: false, message: err.message };
    console.error(err && err.stack ? err.stack : err);
    return { ok: false, message: '系統忙碌中，請稍後再試' };
  }
}
