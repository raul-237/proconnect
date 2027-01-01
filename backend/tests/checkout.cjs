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
    async function prepare() {
      const response = await client.request.post('/api/orders', {
        headers,
        data: { items: [{ stock_id, quantity: 1 }], payment_preference: 'Espèces' },
      });
      const { id } = await response.json();
      assert.ok((await patch(id, { expected: 'EN_ATTENTE', status: 'CONFIRMEE' })).ok());
      assert.ok((await patch(id, { expected: 'CONFIRMEE', status: 'EN_PREPARATION' })).ok());
      return id;
    }
    async function check(qty, count, cash) {
      const dashboard = await (await page.request.get('/api/dashboard')).json();
      assert.deepEqual(
        [dashboard.saleCount, +dashboard.revenue, +dashboard.balance],
        [count, count * 125000, cash],
      );
      assert.equal((await db.stock.findUnique({ where: { id: stock_id } })).quantity, qty);
      assert.equal(await db.stockMovement.count(), count);
    }
    const id = await prepare();
    const finish = { status: 'LIVREE', expected: 'EN_PREPARATION' };
    assert.equal(
      (await patch(id, { ...finish, payment: { amount: '1', method: 'Espèces' } })).status(),
      409,
    );
    await check(3, 0, 0);
    await page.goto('/orders');
    await page.getByRole('button', { name: 'Détails' }).click();
    await page.selectOption('#settlement', 'Espèces');
    await page.getByRole('button', { name: 'Confirmer le retrait' }).click();
    await page.getByText('Vente enregistrée · Stock déduit').waitFor();
    assert.equal((await patch(id, finish)).status(), 409);
    await check(2, 1, 125000);
    const second = await prepare();
    assert.equal((await patch(second, finish)).status(), 200);
    await check(1, 2, 125000);
    const third = await prepare();
    await db.order.update({ where: { id: third }, data: { status: 'LIVREE',
      history:{create:{actor_id:admin.id,status:'LIVREE',action:'Retrait'}} } });
    const { reconcilePickup }=require('../src/services/orders');
    assert.equal((await reconcilePickup(third)).changed,true);
    assert.equal((await reconcilePickup(third)).changed,false);
    assert.equal((await patch(third, { expected: 'LIVREE', status: 'LIVREE' })).status(), 409);
    await check(0, 3, 125000);
    console.log('Checkout OK');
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
