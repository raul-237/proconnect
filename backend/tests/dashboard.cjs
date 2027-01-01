const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const db = require('../src/config/database');
assert.match(new URL(process.env.DATABASE_URL).pathname, /^\/pc_test_\d+$/);
const server = require('node:http').createServer(require('../src/app'));
(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    p.setDefaultTimeout(5000);
    p.on('pageerror', (e) => console.log(e.message));
    assert.equal((await fetch(url + '/api/dashboard')).status, 401);
    const fixtures = require('node:fs')
      .readFileSync('prisma/test.sql', 'utf8')
      .split('\n')
      .filter((line) => line.startsWith('INSERT INTO'))
      .slice(0, 9);
    for (const sql of fixtures) await db.$executeRawUnsafe(sql);
    const session = crypto.randomBytes(32).toString('hex');
    const data = {
      session_hash: crypto.createHash('sha256').update(session).digest('hex'),
      session_until: new Date(Date.now() + 120000),
    };
    await db.user.update({
      where: { id: 1 },
      data: { ...data, role: 'CUSTOMER' },
    });
    const headers = { cookie: 'pc_session=' + session };
    assert.equal((await fetch(url + '/api/dashboard', { headers })).status, 403);
    await db.user.update({ where: { id: 1 }, data: { role: 'ADMIN' } });
    await db.product.update({ where: { id: 1 }, data: { published: true } });
    await db.stock.update({ where: { id: 2 }, data: { quantity: 3 } });
    await db.sale.update({ where: { id: 1 }, data: { status: 'CONFIRMED' } });
    await db.expense.create({
      data: {
        category: 'Loyer',
        actor_id: 1,
        amount: 200,
        spent_on: new Date(Date.now() + 3600000),
      },
    });
    const payment = await db.payment.create({
      data: {
        reference: 'PAY',
        sale_id: 1,
        actor_id: 1,
        amount: 300,
        method: 'Espèces',
      },
    });
    await db.refund.create({
      data: {
        reference: 'REF',
        payment_id: payment.id,
        actor_id: 1,
        amount: 40,
        method: 'Espèces',
        reason: 'Retour produit',
        refunded_at: new Date(),
      },
    });
    const report = await (await fetch(url + '/api/dashboard', { headers })).json();
    assert.deepEqual(
      [+report.gross, +report.expenses, report.orders, report.products],
      [300, 200, 1, 1],
    );
    assert.equal(+report.revenue, 260);
    assert.equal(report.saleCount, 1);
    assert.equal(report.top[0].quantity, 3);
    assert.equal(report.outages[0].location, 'A');
    assert.equal(report.highStock.length, 0);
    const custom = await (await fetch(url + '/api/dashboard?threshold=2', { headers })).json();
    assert.equal(custom.highStock[0].location, 'B');
    await p.context().addCookies([{ name: 'pc_session', value: session, url }]);
    await p.addInitScript(() => localStorage.setItem('pc.threshold', '2'));
    await p.goto(url + '/dashboard');
    await p.getByText('Alertes de rupture').waitFor();
    await p.getByText('3 u.', { exact: true }).waitFor();
    await p.getByText('2 u.', { exact: true }).waitFor();
    await p.locator('.bars').waitFor();
    await p.screenshot({ path: '/tmp/dashboard-pc.png' });
    const checkWidth = (width) =>
      p.waitForFunction((w) => document.querySelector('.sidebar')?.offsetWidth === w, width);
    await checkWidth(270);
    await p.getByLabel('Réduire le menu').click();
    await checkWidth(85);
    await p.locator('.sidebar a.nav_link[href="/stock"]').hover();
    await p.waitForFunction(
      () =>
        getComputedStyle(document.querySelector('.primary_nav li:nth-child(3) .nav_tooltip')).opacity ===
        '1',
    );
    await p.screenshot({ path: '/tmp/pc-sidebar.png' });
    await p.getByLabel('Déplier le menu').click();
    await checkWidth(270);
    await p.getByLabel('Mois précédent').click();
    await p.getByText('Aucune vente confirmée ce mois-ci').waitFor();
    await p.setViewportSize({ width: 375, height: 800 });
    await p.getByLabel('Mois suivant').click();
    await p.locator('.bars').waitFor();
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.getByLabel('Menu', { exact: true }).click();
    await p.getByRole('link', { name: 'Produits', exact: true }).click();
    await p.waitForURL('**/products');
    await p.setViewportSize({ width: 1366, height: 768 });
    await checkWidth(270);
    await p.getByLabel('Réduire le menu').click();
    await checkWidth(85);
    for (const page of ['stock', 'orders', 'sales', 'barter', 'finance', 'dashboard']) {
      await p.locator('.sidebar a.nav_link[href="/' + page + '"]').click();
      await p.waitForURL('**/' + page);
      await checkWidth(85);
    }
    console.log('Dashboard OK');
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
