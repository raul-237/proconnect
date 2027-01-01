const db = require('../config/database');
const sessionHash = require('./session');
const { Prisma } = require('@prisma/client');
const hour = 3600000; // Africa/Douala
const localDate = (date) => new Date(+date + hour).toISOString().slice(0, 10);

module.exports = async function dashboard(req, res, json) {
  if (req.method !== 'GET') return json(res, 405, { message: 'Méthode refusée.' });
  try {
    const user = await db.user.findFirst({
      where: { active: true, session_hash: sessionHash(req), session_until: { gt: new Date() } },
      select: { role: true, name: true },
    });
    if (!user || user.role !== 'ADMIN')
      return json(res, user ? 403 : 401, {
        message: user ? 'Accès réservé aux administrateurs.' : 'Veuillez vous connecter.',
      });
    const today = localDate(Date.now());
    const params = new URL(req.url, 'http://localhost').searchParams;
    const threshold = Number(params.get('threshold') ?? 20);
    if (!Number.isInteger(threshold) || threshold < 1 || threshold > 1000000)
      return json(res, 400, { message: 'Seuil de stock invalide.' });
    const month = params.get('month') ?? today.slice(0, 7);
    if (!/^20\d\d-(0[1-9]|1[012])$/.test(month) || month > today.slice(0, 7))
      return json(res, 400, { message: 'Mois invalide.' });
    const start = new Date(month + '-01T00:00:00Z');
    const end = new Date(start);
    end.setUTCMonth(start.getUTCMonth() + 1);
    const period = { gte: new Date(+start - hour), lt: new Date(+end - hour) };
    const stockSelect = {
      id: true,
      location: true,
      quantity: true,
      product: { select: { name: true, brand: true, sku: true } },
    };
    const active = { product: { deleted_at: null } };
    const [sales, expenses, orders, inventory, recent, refunds, outages, highStock, ledger] =
      await db.$transaction(
        [
          db.sale.findMany({
            where: { status: 'CONFIRMED', sold_at: period },
            select: {
              sold_at: true,
              sale_items: {
                select: {
                  unit_price: true,
                  quantity: true,
                  stock: {
                    select: { product: { select: { id: true, name: true, brand: true, sku: true } } },
                  },
                },
              },
            },
          }),
          db.expense.aggregate({ where: { spent_on: { gte: start, lt: end } }, _sum: { amount: true } }),
          db.order.count({ where: { created_at: period } }),
          db.product.findMany({
            select: {
              stocks: {
                select: {
                  quantity: true,
                  order_items: {
                    where: {
                      order: {
                        status: { in: ['CONFIRMEE', 'EN_PREPARATION', 'EN_LIVRAISON', 'LIVREE'] },
                        NOT: { sales: { is: { status: 'CONFIRMED' } } },
                      },
                    },
                    select: { quantity: true },
                  },
                },
              },
            },
            where: { published: true, deleted_at: null, stocks: { some: { quantity: { gt: 0 } } } },
          }),
          db.order.findMany({
            where: { created_at: period },
            orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
            take: 5,
            select: { reference: true, status: true, created_at: true },
          }),
          db.refund.aggregate({
            where: {
              refunded_at: period,
              payment: {
                OR: [{ sale_id: { not: null } }, { order: { sales: { status: 'CONFIRMED' } } }],
              },
            },
            _sum: { amount: true },
          }),
          db.stock.findMany({
            where: { ...active, quantity: 0 },
            select: stockSelect,
            orderBy: [{ location: 'asc' }, { id: 'asc' }],
          }),
          db.stock.findMany({
            where: { ...active, quantity: { gte: threshold } },
            select: stockSelect,
            orderBy: [{ quantity: 'desc' }, { id: 'asc' }],
          }),
          db.financialTransaction.groupBy({ by: ['direction'], _sum: { amount: true } }),
        ],
        { isolationLevel: 'RepeatableRead' },
      );
    const days = month === today.slice(0, 7) ? Number(today.slice(-2)) : (+end - start) / 86400000;
    const daily = Array.from({ length: days }, () => new Prisma.Decimal(0));
    const ranking = new Map();
    let saleCount = 0;
    for (const sale of sales) {
      const i = Number(localDate(sale.sold_at).slice(-2)) - 1;
      if (i >= days) continue;
      saleCount++;
      for (const item of sale.sale_items) {
        daily[i] = daily[i].plus(item.unit_price.times(item.quantity));
        const product = item.stock.product;
        const entry = ranking.get(product.id) ?? { product, quantity: 0 };
        entry.quantity += item.quantity;
        ranking.set(product.id, entry);
      }
    }
    const gross = daily.reduce((a, b) => a.plus(b));
    const returns = refunds._sum.amount ?? 0;
    return json(res, 200, {
      balance: ledger.reduce(
        (sum, row) => (row.direction === 'IN' ? sum.plus(row._sum.amount) : sum.minus(row._sum.amount)),
        new Prisma.Decimal(0),
      ),
      name: user.name,
      month,
      today,
      daily,
      orders,
      products: inventory.filter((p) =>
        p.stocks.some(
          (stock) => stock.quantity > stock.order_items.reduce((sum, i) => sum + i.quantity, 0),
        ),
      ).length,
      recent,
      gross,
      returns,
      revenue: gross.minus(returns),
      saleCount,
      top: [...ranking.values()]
        .sort((a, b) => b.quantity - a.quantity || a.product.id - b.product.id)
        .slice(0, 5),
      outages,
      highStock,
      threshold,
      expenses: expenses._sum.amount ?? 0,
    });
  } catch (error) {
    console.error('Tableau de bord', error.code || error.name);
    return json(res, 503, { message: 'Données indisponibles. Réessayez dans un instant.' });
  }
};
