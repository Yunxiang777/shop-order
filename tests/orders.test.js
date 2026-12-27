/* 用假的 Google 服務在本機測試後端，不會連到真正的試算表。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

class FakeSheet {
  constructor(name) { this.name = name; this.rows = []; }
  getName() { return this.name; }
  getLastRow() {
    for (let i = this.rows.length; i > 0; i--) if ((this.rows[i - 1] || []).some((v) => v !== '' && v !== undefined)) return i;
    return 0;
  }
  setFrozenRows() {}
  getRange(row, col, h = 1, w = 1) {
    const sheet = this;
    const chain = { setNumberFormat: () => chain, insertCheckboxes: () => chain, setDataValidation: () => chain, setFontWeight: () => chain };
    if (typeof row === 'string') return chain;
    chain.getValues = () => Array.from({ length: h }, (_, r) => Array.from({ length: w }, (_, c) => (sheet.rows[row - 1 + r] || [])[col - 1 + c] ?? ''));
    chain.setValues = (values) => {
      if (sheet.failWrites) throw new Error('write failed');
      assert.equal(values.length, h);
      values.forEach((line, r) => {
        assert.equal(line.length, w);
        const target = (sheet.rows[row - 1 + r] ||= []);
        // Google Sheet 會把開頭的單引號當成純文字標記
        line.forEach((v, c) => { target[col - 1 + c] = typeof v === 'string' && v.startsWith("'") ? v.slice(1) : v; });
      });
      return chain;
    };
    chain.setValue = (v) => chain.setValues([[v]]);
    chain.clearContent = () => { for (let r = 0; r < h; r++) sheet.rows[row - 1 + r] = []; return chain; };
    return chain;
  }
}

function load({ activeUser = 'owner@example.com' } = {}) {
  const props = {};
  const mails = [];
  const sheets = [new FakeSheet('工作表1')];
  const ss = {
    getId: () => 'fake-id', getUrl: () => 'fake-url', setSpreadsheetTimeZone() {},
    getSheets: () => [...sheets],
    getSheetByName: (n) => sheets.find((s) => s.name === n) || null,
    insertSheet: (n) => { const s = new FakeSheet(n); sheets.push(s); return s; },
    deleteSheet: (s) => sheets.splice(sheets.indexOf(s), 1),
  };
  const validation = { requireValueInList: () => validation, build: () => ({}) };
  const session = { active: activeUser };
  const ctx = vm.createContext({
    console: { log() {}, error() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
    SpreadsheetApp: { create: () => ss, openById: () => ss, flush() {}, newDataValidation: () => validation },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'owner@example.com' }), getActiveUser: () => ({ getEmail: () => session.active }) },
    Utilities: { formatDate: (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(d) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    MailApp: { getRemainingDailyQuota: () => 10, sendEmail: (m) => mails.push(m) },
  });
  const dir = path.join(__dirname, '../src');
  fs.readdirSync(dir).filter((f) => f.endsWith('.js')).sort()
    .forEach((f) => vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f }));
  return { ctx, ss, mails, session, rows: (n) => ss.getSheetByName(n).rows };
}

function ready() {
  const app = load();
  app.ctx.setup();
  app.set = (key, value) => { app.rows('設定').find((r) => r[0] === key)[1] = value; };
  app.order = (over = {}) => ({
    requestId: '11111111-1111-1111-1111-111111111111',
    name: '小明', phone: '0912-345-678', note: '', website: '',
    pickupDate: app.ctx.getShopData().data.shop.minDate, pickupSlot: '11:00-13:00',
    expectedTotal: 240, items: [{ id: 'P001', qty: 2 }], ...over,
  });
  app.fails = (over, pattern) => {
    const res = app.ctx.createOrder(app.order(over));
    assert.equal(res.ok, false);
    assert.match(res.message, pattern);
    assert.equal(app.rows('訂單').length, 1);
  };
  return app;
}

test('建立訂單：寫入、扣庫存、保留電話開頭的 0、寄通知', () => {
  const app = ready();
  const res = app.ctx.createOrder(app.order());
  assert.equal(res.ok, true);
  assert.match(res.data.orderId, /^\d{8}-001$/);
  assert.equal(app.rows('訂單')[1][3], '0912345678');
  assert.equal(app.rows('訂單明細')[1][5], 240);
  assert.equal(app.rows('商品')[1][4], 18);
  assert.equal(app.mails.length, 1);
});

test('同一請求重送不會重複下單', () => {
  const app = ready();
  const a = app.ctx.createOrder(app.order());
  const b = app.ctx.createOrder(app.order());
  assert.equal(a.data.orderId, b.data.orderId);
  assert.equal(app.rows('訂單').length, 2);
  assert.equal(app.rows('商品')[1][4], 18);
});

test('庫存不足與拆項超買都會被擋下', () => {
  const app = ready();
  app.fails({ items: [{ id: 'P001', qty: 21 }] }, /庫存不足/);
  app.fails({ items: [{ id: 'P001', qty: 15 }, { id: 'P001', qty: 15 }] }, /庫存不足/);
});

test('金額以後端為準', () => ready().fails({ expectedTotal: 1 }, /價格已更新/));

test('不合法的輸入會被擋下', () => {
  const app = ready();
  app.fails({ name: ' ' }, /姓名/);
  app.fails({ phone: 'abc' }, /電話/);
  app.fails({ pickupDate: '2020-01-01' }, /可預訂範圍/);
  app.fails({ pickupDate: '2026-02-31' }, /取貨日期/);
  app.fails({ pickupSlot: '03:00' }, /時段/);
  app.fails({ items: [] }, /選擇商品/);
  app.fails({ items: [{ id: 'P001', qty: -1 }] }, /數量/);
  app.fails({ items: [{ id: 'P001', qty: 0.5 }] }, /數量/);
  app.fails({ website: 'spam' }, /無法送出/);
  assert.equal(app.ctx.createOrder(null).ok, false);
});

test('暫停接單、公休、下架、每日上限', () => {
  const app = ready();
  app.set('接單中', '否'); app.fails({}, /暫停接單/); app.set('接單中', '是');
  app.set('公休日', '日一二三四五六'); app.fails({}, /公休/); app.set('公休日', '');
  app.set('每日訂單上限', '0'); app.fails({}, /已滿/); app.set('每日訂單上限', '100');
  app.rows('商品')[1][6] = false; app.fails({}, /下架/);
});

test('使用者文字以純文字寫入，防止公式注入', () => {
  const { ctx } = load();
  assert.equal(ctx.cellText_('=IMPORTXML("x")'), '\'=IMPORTXML("x")');
});

test('寫入失敗時還原庫存且不洩漏內部錯誤', () => {
  const app = ready();
  app.ss.getSheetByName('訂單').failWrites = true;
  app.fails({}, /系統忙碌中/);
  assert.equal(app.rows('商品')[1][4], 20);
  assert.equal(app.ss.getSheetByName('訂單明細').getLastRow(), 1);
});

test('訪客不能執行 setup，重複執行不覆蓋資料', () => {
  const visitor = load({ activeUser: '' });
  assert.throws(() => visitor.ctx.setup(), /沒有權限/);
  const app = ready();
  app.set('店名', '測試店');
  app.ctx.setup();
  assert.equal(app.ctx.getShopData().data.shop.name, '測試店');
});

test('對外公開的函式只有這幾個', () => {
  const dir = path.join(__dirname, '../src');
  const names = fs.readdirSync(dir).filter((f) => f.endsWith('.js'))
    .flatMap((f) => [...fs.readFileSync(path.join(dir, f), 'utf8').matchAll(/^function (\w+)/gm)].map((m) => m[1]))
    .filter((n) => !n.endsWith('_')).sort();
  assert.deepEqual(names, ['createOrder', 'doGet', 'getShopData', 'setup']);
});
