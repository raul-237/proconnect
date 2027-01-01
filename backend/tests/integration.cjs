const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const db = require('../src/config/database');
const server = require('node:http').createServer(require('../src/app'));
assert.match(new URL(process.env.DATABASE_URL).pathname, /^\/pc_test_\d+$/);
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const baseURL = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage({ baseURL });
    page.setDefaultTimeout(6000);
    page.on('dialog', (dialog) => dialog.accept());
    const client = await browser.newContext({ baseURL });
    for (const [request, name] of [
      [page.request, 'admin'],
      [client.request, 'client'],
    ]) {
      const r = await request.post('/api/auth/register', {
        data: { name, email: name + '@example.org', password: 'Test-123456789' },
      });
      assert.ok(r.ok());
    }
    const admin = await db.user.update({
      where: { email: 'admin@example.org' },
      data: { role: 'ADMIN' },
    });
    const product = await db.product.create({
      data: {
        name: 'Test',
        sku: 'TEST',
        price: 125000,
        published: true,
        condition: 'NEW',
        category: { create: { name: 'Téléphones' } },
        editor: { connect: { id: admin.id } },
        stocks: { create: { location: 'Douala', quantity: 3 } },
      },
      include: { stocks: true },
    });
    const stock_id = product.stocks[0].id;
    const headers = { 'X-Proconnect': 'orders' };
    const patch = (id, data) => page.request.patch('/api/orders/' + id, { headers, data });
    const read = async (path, api = page.request) => {
      const res = await api.get('/api/' + path);
      assert.ok(res.ok(), await res.text());
      return res.json();
    };
    const catalog = async () => (await read('shop', client.request))[0].stocks[0].quantity;
    const order = (quantity) =>
      client.request.post('/api/orders', {
        headers,
        data: {
          items: [{ stock_id, quantity, price: '125000' }],
          payment_preference: 'Orange Money',
          address: 'Douala',
        },
      });
    assert.equal(await catalog(), 3);
    const { id } = await (await order(1)).json();
    const advance = async (expected, status, extra = {}) => {
      const r = await patch(id, { expected, status, ...extra });
      assert.ok(r.ok(), await r.text());
    };
    await advance('EN_ATTENTE', 'CONFIRMEE');
    const confirmed = (await read('orders')).orders[0];
    assert.equal(confirmed.status, 'CONFIRMEE');
    assert.equal(await catalog(), 2);
    assert.equal((await order(3)).status(), 409);
    const payment = { method: 'Orange Money', amount: '125000' };
    await advance('CONFIRMEE', 'EN_PREPARATION', { payment });
    assert.equal(+(await read('finance')).totals.receipts, 125000);
    assert.equal((await read('dashboard')).saleCount, 0);
    await advance('EN_PREPARATION', 'EN_LIVRAISON');
    await advance('EN_LIVRAISON', 'LIVREE');
    const delivered = (await read('orders', client.request)).orders[0];
    assert.equal(delivered.deliveries[0].status, 'DELIVERED');
    assert.equal(+delivered.due, 0);
    assert.equal(await catalog(), 2);
    assert.equal((await read('shop/purchases', client.request)).length, 1);
    assert.equal(await db.payment.count(), 1);
    await page.goto('/sales');
    for (const trade of [true, false]) {
      await page.click('#new');
      await page.selectOption('#customer', String(confirmed.customer_id));
      if (trade) {
        await page.check('#collect');
        await page.fill('#cni', 'TEST-000-FAUX');
        await page.check('#trade');
        await page.fill('#goods', 'Ancien téléphone');
        await page.fill('#valuation', '45000');
        await page.fill('#site', 'Douala');
        await page.check('#accepted');
        assert.match(await page.innerText('#remainder'), /80.000/);
      }
      await page.selectOption('#payMethod', 'Espèces');
      const posted = page.waitForResponse(
        (r) => r.url().endsWith('/api/sales') && r.request().method() === 'POST',
      );
      await page.click('#save');
      const response = await posted;
      assert.ok(response.ok(), await response.text());
      await page.waitForSelector('#detail[open]');
      await page.click('#detail [data-close]');
    }
    assert.equal(await catalog(), 0);
    assert.equal(await db.identityRecord.count(), 1);
    assert.equal(JSON.stringify(await read('sales')).includes('TEST-000-FAUX'), false);
    assert.equal(await db.stockMovement.count({ where: { kind: 'IN' } }), 1);
    assert.equal(await db.stockMovement.count({ where: { delta: -1 } }), 3);
    const trade = (await read('barter')).trades[0];
    assert.equal(trade.status, 'ACCEPTED');
    assert.equal(
      (await db.stock.findFirst({ where: { product_id: trade.received_product_id } })).quantity,
      1,
    );
    const expense = await page.request.post('/api/finance', {
      headers: { 'X-Proconnect': 'finance' },
      data: {
        type: 'expense',
        category: 'Transport',
        amount: 5000,
        date: (await read('dashboard')).today,
        request_id: crypto.randomUUID(),
      },
    });
    assert.ok(expense.ok(), await expense.text());
    const dash = await read('dashboard');
    const { totals } = await read('finance');
    assert.deepEqual(
      [dash.saleCount, +dash.gross, +dash.balance, +dash.expenses],
      [3, 375000, 325000, 5000],
    );
    assert.deepEqual(
      [+totals.receipts, +totals.trade, +totals.balance, +totals.revenue],
      [330000, 80000, 325000, 375000],
    );
    console.log('Phase 6 OK');
  } finally {
    await browser.close();
  }
})()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    server.close();
    await db.$disconnect();
  });
