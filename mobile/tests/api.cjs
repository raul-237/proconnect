const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const source = fs.readFileSync(require.resolve('../src/services/api.ts'), 'utf8');
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function service(os, device, endpoint, dev = true, request = fetch) {
  const exports = {};
  const modules = { 'react-native': { Platform: { OS: os } }, 'expo-device': { isDevice: device } };
  new Function('require', 'exports', 'process', '__DEV__', 'fetch', code)(
    (name) => modules[name],
    exports,
    { env: { EXPO_PUBLIC_API_URL: endpoint } },
    dev,
    request,
  );
  return exports;
}
test('Adresses des simulateurs', () => {
  assert.equal(service('android', false).API_URL, 'http://10.0.2.2:5001/api');
  assert.equal(service('ios', false).API_URL, 'http://localhost:5001/api');
});
test('Téléphone physique et HTTPS', async () => {
  for (const address of [
    undefined,
    'http://localhost:5000',
    'http://127.0.0.1:5001',
    'http://10.0.2.2:5001',
  ]) {
    await assert.rejects(service('android', true, address).getProducts(), /téléphone/);
  }
  await assert.rejects(service('ios', true, 'http://192.168.1.20:5000', false).getProducts(), /HTTPS/);
  const shop = service('ios', true, 'https://example.org/api/', false, async (url, options) => {
    assert.equal(url, 'https://example.org/api/shop');
    assert.equal(options.credentials, 'include');
    return Response.json([]);
  });
  assert.deepEqual(await shop.getProducts(), []);
});
test('Erreur serveur transmise à l’écran', async () => {
  const shop = service('android', true, 'http://192.168.1.20:5000/api', true, async () =>
    Response.json({ message: 'Indisponible' }, { status: 503 }),
  );
  await assert.rejects(shop.getProducts(), /Indisponible/);
});
test('Catalogue et session du backend local', { skip: !process.env.TEST_LOCAL_API }, async (t) => {
  let endpoint;
  if (process.env.TEST_LOCAL_API === 'isolated') {
    assert.match(new URL(process.env.DATABASE_URL).pathname, /^\/pc_test_\d+$/);
    const db = require('../../backend/src/config/database');
    const server = require('node:http').createServer(require('../../backend/src/app'));
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(async () => {
      server.close();
      await db.$disconnect();
    });
    endpoint = 'http://127.0.0.1:' + server.address().port;
  }
  const api = service('ios', false, endpoint);
  assert.ok(Array.isArray(await api.getProducts()));
  assert.equal((await api.getSession()).user, null);
});
