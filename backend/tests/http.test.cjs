const request = require('supertest');
const assert = require('node:assert/strict');
assert.match(new URL(process.env.DATABASE_URL).pathname, /^\/pc_test_\d+$/);
const db = require('../src/config/database');
const app = require('../src/app');
const client = request.agent(app);
const account = {
  name: "N'Diaye - Boutique (SELECT)",
  email: 'qa@example.org',
  password: 'Test-local-only-2026',
};
beforeAll(async () => {
  const result = await client
    .post('/api/auth/register')
    .send({ ...account, role: 'ADMIN' })
    .expect(200);
  expect(result.body.user.role).toBe('CUSTOMER');
  expect(result.headers['set-cookie'][0]).toMatch(/HttpOnly; SameSite=Lax/);
});
afterAll(() => db.$disconnect());
test('PostgreSQL répond et conserve les caractères SQL comme données liées au client', async () => {
  await request(app).get('/health/db').expect(200, { status: 'ok' });
  const user = await db.user.findUniqueOrThrow({
    where: { email: account.email },
    include: { customers: true },
  });
  expect(user.customers.name).toBe(account.name);
  expect(user.customers.user_id).toBe(user.id);
  expect(user.password_hash).not.toContain(account.password);
  expect(user.password_hash).toMatch(/^[a-f0-9]{64}:[a-f0-9]{128}$/);
  expect((await client.get('/api/auth/session')).body.user).not.toHaveProperty('password_hash');
});
test.each(['finance', 'sales', 'barter', 'dashboard', 'stock'])(
  'accès protégé /api/%s',
  async (route) => {
    await request(app)
      .get('/api/' + route)
      .expect(401);
    await client.get('/api/' + route).expect(403);
  },
);
test('une CNI ne peut pas être demandée par un client', async () => {
  await client
    .post('/api/sales/1/identity')
    .set('X-Proconnect', 'sales')
    .send({ purpose: 'VERIFICATION' })
    .expect(403);
});
test('un mot de passe trop court ne crée pas de compte', async () => {
  await request(app)
    .post('/api/auth/register')
    .send({ ...account, email: 'short@example.org', password: 'court' })
    .expect(400);
  expect(await db.user.count()).toBe(1);
});
test('le catalogue public ne donne pas les droits de publication', async () => {
  await request(app).get('/api/shop').expect(200, []);
  await client.post('/api/products').set('X-Proconnect', 'products').send({}).expect(403);
});
test('une session fermée ne donne plus accès aux commandes', async () => {
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send(account).expect(200);
  await agent.get('/api/orders').expect(200);
  await agent.post('/api/auth/logout').send({}).expect(200);
  await agent.get('/api/orders').expect(401);
});
test('la limite de connexion refuse la tentative suivante avec le statut 429', async () => {
  const { limited } = require('../src/services/auth');
  const email = 'limite@example.org';
  for (let i=0;i<12;i++) limited('login:'+email,12);
  await request(app).post('/api/auth/login').send({email,password:account.password}).expect(429);
});
