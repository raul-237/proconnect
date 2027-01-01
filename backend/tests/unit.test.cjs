const { Prisma } = require('@prisma/client');
jest.mock('../src/config/database', () => ({}));
jest.mock('../src/config/env', () => ({ NODE_ENV: 'test' }));
const { invoice, balances } = require('../src/services/finance');
const { complement } = require('../src/services/barter');
const { saleLines } = require('../src/services/sales');
const { parse } = require('../src/services/products');
const { limited } = require('../src/services/auth');
const session = require('../src/services/session');
const media = require('../src/services/product-media');
const decimal = (n) => new Prisma.Decimal(n);

test('prix réel, quantités, reprise et règlements liés à la commande', () => {
  const bill = invoice({
    sold_at: new Date(),
    customer: { name: 'Test' },
    sale_items: [
      { unit_price: decimal('90000'), quantity: 2 },
      { unit_price: decimal(100), quantity: 3 },
    ],
    payments: [{ amount: decimal(50000) }],
    order: { payments: [{ amount: decimal(10000) }] },
    barter_transactions: [
      { status: 'ACCEPTED', received_value: decimal(100000) },
      { status: 'REJECTED', received_value: decimal(400) },
    ],
  });
  expect([+bill.gross, +bill.received, +bill.due]).toEqual([180300, 60000, 20300]);
});
test.each([
  [180000, 100000, 80000],
  [100, 100, 0],
])('complément de %i contre %i', (a, b, total) => expect(complement(a, b)).toBe(total));
test.each([
  [100, 200],
  [0, 0],
  [100, 1.2],
])('reprise invalide %i / %i', (a, b) => expect(() => complement(a, b)).toThrow());
test('recettes, sorties, report de caisse et bénéfice distincts', () => {
  const input = {
    receipts: decimal(80000),
    opening: decimal(1000),
    expenses: decimal(5000),
    refunds: decimal(10000),
    revenue: decimal(170000),
    costs: decimal(120000),
  };
  const result = balances(input);
  expect([+result.net, +result.balance, +result.profit]).toEqual([65000, 66000, 45000]);
  expect(balances({ ...input, missing: 1 }).profit).toBeNull();
});
test('une réservation empêche de vendre la dernière unité engagée', async () => {
  const tx = {
    stock: { findMany: async () => [{ id: 1, quantity: 3, location: 'A', product: { name: 'Test' } }] },
    orderItem: { groupBy: async () => [{ stock_id: 1, _sum: { quantity: 2 } }] },
  };
  await expect(saleLines(tx, [{ stock_id: 1, quantity: 2 }])).rejects.toMatchObject({ status: 409 });
  await expect(saleLines(tx, [{ stock_id: 1, quantity: 1 }])).resolves.toHaveLength(1);
});
test.each([
  ['name', '  '],
  ['price', '-1'],
  ['quantity', '1.2'],
  ['condition', 'inconnu'],
  ['warranty_months', '241'],
])('formulaire produit invalide %s', (key, value) => {
  const form = new URLSearchParams({
    name: 'Test',
    condition: 'NEW',
    brand: 'Test',
    location: 'A',
    price: '100',
    quantity: '1',
    warranty_months: '12',
  });
  expect(parse(form).data.price).toBe(100);
  form.set(key, value);
  expect(() => parse(form)).toThrow();
});
test('un cookie mal formé ne fournit pas une session', () => {
  const hash = (cookie) => session({ headers: { cookie } });
  expect(hash('pc_session=invalide')).toBe(hash(''));
  expect(hash('pc_session=' + 'a'.repeat(64))).not.toBe(hash(''));
});
test('limite par compte et expiration après dix minutes', () => {
  const clock = jest.spyOn(Date, 'now').mockReturnValue(0);
  try {
    for (let i = 0; i < 12; i++) expect(limited('login:test', 12)).toBe(false);
    expect(limited('login:test', 12)).toBe(true);
    expect(limited('login:other', 12)).toBe(false);
    clock.mockReturnValue(600000);
    expect(limited('login:test', 12)).toBe(false);
  } finally {
    clock.mockRestore();
  }
});
test('refus des fichiers non conformes et des photos de plus de 8 Mo', async () => {
  await expect(
    media.store(new File(['texte'], 'image.jpg', { type: 'image/jpeg' })),
  ).rejects.toMatchObject({ status: 400 });
  await expect(
    media.store(
      new File([Buffer.from('ffd8ff', 'hex'), Buffer.alloc(8 * 1024 * 1024)], 'test.jpg', {
        type: 'image/jpeg',
      }),
    ),
  ).rejects.toMatchObject({ status: 413 });
});
