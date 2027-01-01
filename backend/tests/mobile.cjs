const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const db = require('../src/config/database');
assert.match(new URL(process.env.DATABASE_URL).pathname, /^\/pc_test_\d+$/);

const dist = path.resolve(__dirname, '../../mobile/dist');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  const p = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const errors = [];
  const media = require('../src/services/product-media');
  const photo = await media.store(
    new File(
      [fs.readFileSync(path.resolve(__dirname, '../../mobile/assets/images/phones.png'))],
      'test.png',
      { type: 'image/png' },
    ),
  );
  p.setDefaultTimeout(15000);
  p.on('pageerror', (e) => {
    errors.push(e.message);
    console.log(e.message);
  });
  p.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text().slice(0, 180));
  });
  const web = require('node:http').createServer((req, res) => {
    if (req.url.startsWith('/api/')) return require('../src/app')(req, res);
    const file = path.join(dist, decodeURIComponent(new URL(req.url, 'http://localhost').pathname));
    if (!file.startsWith(dist + '/') || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.setHeader('Content-Type', 'text/html');
      return fs.createReadStream(path.join(dist, 'index.html')).pipe(res);
    }
    if (file.endsWith('.js')) {
      res.setHeader('Content-Type', 'application/javascript');
      return res.end(
        fs
          .readFileSync(file, 'utf8')
          .replaceAll('http://localhost:5001', 'http://localhost:' + web.address().port),
      );
    }
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((resolve) => web.listen(0, '127.0.0.1', resolve));
  const click = async (text) =>
    p.getByText(text, { exact: true }).filter({ visible: true }).last().click();
  const fill = async (label, value) => p.getByLabel(label, { exact: true }).last().fill(value);
  try {
    const admin = await db.user.create({
      data: { name: 'Demo', role: 'ADMIN', email: 'staff@example.org' },
    });
    await db.product.create({
      data: {
        sku: 'DEMO',
        product_images: { create: photo },
        name: 'Galaxy Test',
        brand: 'Samsung',
        price: 185000,
        condition: 'NEW',
        published: true,
        editor: { connect: { id: admin.id } },
        category: { create: { name: 'Téléphones' } },
        stocks: { create: { location: 'Douala', quantity: 3 } },
      },
    });
    const started = Date.now();
    const origin = 'http://localhost:' + web.address().port;
    await p.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    await p.goto(origin + '/');
    await p.getByText('Découvrir la boutique', { exact: false }).waitFor();
    console.log('Accueil initial visible en', Date.now() - started, 'ms');
    await click('Passer →');
    await p.getByText('Samsung Galaxy Test', { exact: true }).waitFor();
    await p.waitForFunction(() =>
      Array.from(document.images).some((i) => i.src.includes('/api/shop/media/') && i.naturalWidth),
    );
    await p.screenshot({ path: '/tmp/pc-accueil.png' });
    await click('Voir les produits  →');
    await click('Rechercher et filtrer');
    await fill('Rechercher', 'Galaxy');
    await click('Samsung Galaxy Test');
    await click('Ajouter au panier');
    await click('Se connecter pour commander');
    await click('Créer un compte');
    await fill('Nom complet', 'Marie');
    await fill('Adresse e-mail', 'mobile@example.org');
    await fill('Mot de passe', 'Motdepassetest123');
    await fill('Confirmation', 'Motdepassetest123');
    await click('Créer mon compte');
    await click('Choisir la livraison');
    await click('Livraison à domicile');
    await fill('Ville, quartier, repère et téléphone', 'Douala, Akwa');
    await p.context().setOffline(true);
    await click('Choisir le paiement');
    await p.getByText(/Boutique inaccessible/).waitFor();
    await p.context().setOffline(false);
    assert.equal(await db.order.count(), 0);
    const stock = await db.stock.findFirst();
    await db.stock.update({ where: { id: stock.id }, data: { quantity: 0 } });
    await click('Choisir le paiement');
    await p.getByText(/Stock insuffisant/).waitFor();
    assert.equal(await db.order.count(), 0);
    await db.stock.update({ where: { id: stock.id }, data: { quantity: 3 } });
    await click('Choisir le paiement');
    await click('Orange Money');
    await click('Valider ma commande');
    await p.getByText(/Commande CMD-.*enregistrée/).waitFor();
    const order = await db.order.findFirst({ include: { deliveries: true } });
    assert.equal(order.payment_preference, 'Orange Money');
    assert.equal(order.deliveries[0].address, 'Douala, Akwa');
    assert.equal(await db.payment.count(), 0);
    const staff = await browser.newContext({ baseURL: origin });
    await staff.request.post('/api/auth/register', {
      data: { name: 'QA', email: 'cash@example.org', password: 'Secret-test-only-2026' },
    });
    await db.user.update({ where: { email: 'cash@example.org' }, data: { role: 'ADMIN' } });
    for (const step of [
      { expected: 'EN_ATTENTE', status: 'CONFIRMEE' },
      {
        expected: 'CONFIRMEE',
        status: 'EN_PREPARATION',
        payment: { method: 'Orange Money', amount: '185000' },
      },
    ]) {
      const res = await staff.request.patch('/api/orders/' + order.id, {
        headers: { 'X-Proconnect': 'orders' },
        data: step,
      });
      assert.equal(res.status(), 200);
    }
    await staff.close();
    await p.reload();
    await p.getByText('Paiement reçu', { exact: true }).waitFor();
    assert.equal(await db.payment.count({ where: { order_id: order.id } }), 1);
    await click('Profil');
    await click('Informations personnelles');
    await p.getByText('mobile@example.org').filter({ visible: true }).last().waitFor();
    await click('Commandes');
    await click('Nouvelle commande');
    await click('Samsung Galaxy Test');
    await click('Ajouter aux favoris');
    await p.getByText('Retirer des favoris').filter({ visible: true }).last().waitFor();
    await click('Profil');
    await click('Se déconnecter');
    await p.waitForURL('**/accueil');
    await click('Profil');
    await click('Se connecter');
    await fill('Adresse e-mail', 'mobile@example.org');
    await fill('Mot de passe', 'Motdepassetest123');
    await click('Se connecter');
    await p.waitForURL('**/accueil');
    await click('Profil');
    await p.getByText('Mon profil', { exact: true }).filter({ visible: true }).last().waitFor();
    await click('Favoris');
    await click('Samsung Galaxy Test');
    await click('Retirer des favoris');
    await p.getByText('Ajouter aux favoris').filter({ visible: true }).last().waitFor();
    assert.equal(await db.favorite.count(), 0);
    await click('Profil');
    await click('Sécurité');
    await fill('Mot de passe actuel', 'Motdepassetest123');
    await fill('Nouveau mot de passe', 'Nouveautest1234');
    await fill('Confirmation', 'Nouveautest1234');
    await click('Modifier le mot de passe');
    await p.getByText('Mot de passe modifié. Reconnectez-vous.').waitFor();
    await fill('Adresse e-mail', 'mobile@example.org');
    await fill('Mot de passe', 'Nouveautest1234');
    await click('Se connecter');
    await p.waitForURL('**/accueil');
    await click('Profil');
    await click('Contacter ProConnect+');
    await p.getByText('+237 620 726 309').waitFor();
    assert.deepEqual(errors, []);
    console.log('Mobile OK');
  } catch (e) {
    console.log(p.url(), (await p.locator('body').innerText()).slice(-480));
    await p.screenshot({ path: '/tmp/pc-error.png' });
    throw e;
  } finally {
    await media.remove([photo]);
    await browser.close();
    web.close();

    await db.$disconnect();
  }
})().catch((e) => {
  console.error(e.message);

  process.exitCode = 1;
});
