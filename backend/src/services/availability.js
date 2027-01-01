// A confirmed sale has already reduced physical stock in PostgreSQL.
async function held(tx, ids, exclude) {
  if (!ids.length) return new Map();
  const rows = await tx.orderItem.groupBy({
    by: ['stock_id'],
    where: {
      stock_id: { in: ids },
      order: {
        status: { in: ['CONFIRMEE', 'EN_PREPARATION', 'EN_LIVRAISON', 'LIVREE'] },
        ...(exclude ? { id: { not: exclude } } : {}),
        NOT: { sales: { is: { status: 'CONFIRMED' } } },
      },
    },
    _sum: { quantity: true },
  });
  return new Map(rows.map((r) => [r.stock_id, r._sum.quantity]));
}

async function catalog(db, query) {
  return db.$transaction(
    async (tx) => {
      const products = await tx.product.findMany(query);
      const rows = products.flatMap((p) => p.stocks);
      const reserved = await held(
        tx,
        rows.map((s) => s.id),
      );
      for (const row of rows) row.quantity = Math.max(0, row.quantity - (reserved.get(row.id) || 0));
      return products;
    },
    { isolationLevel: 'RepeatableRead' },
  );
}
module.exports = { held, catalog };
