const db = require('../config/database');
const sessionHash = require('./session');

function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}

async function bodyOf(req) {
  if (req.headers['x-proconnect'] !== 'stock' || req.headers['sec-fetch-site'] === 'cross-site')
    fail('Requête refusée.', 403);
  let raw = '';
  req.setEncoding('utf8');
  for await (const part of req) {
    raw += part;
    if (raw.length > 4096) fail('Requête trop longue.', 413);
  }
  try { return JSON.parse(raw) || {}; }
  catch { fail('Requête invalide.'); }
}

async function record(body, actor_id) {
  const { product_id, stock_id, kind, amount, expected } = body;
  const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
  const location = typeof body.location === 'string' ? body.location.trim().replace(/\s+/g,' ') : '';
  const isId = id => Number.isInteger(id) && id > 0 && id <= 2147483647;
  if (!isId(product_id) || !['IN','OUT','ADJUST'].includes(kind)) fail('Produit ou opération invalide.');
  if (!Number.isInteger(amount) || amount > 1000000 || amount < (kind === 'ADJUST' ? 0 : 1))
    fail('Quantité invalide.');
  if (!reason || reason.length > 300) fail('Précisez le motif du mouvement.');
  if (!isId(stock_id) && !(stock_id === null && kind === 'IN' && location && location.length <= 180))
    fail('Emplacement invalide.');

  return db.$transaction(async tx => {
    const product = await tx.product.findFirst({ where: { id: product_id, deleted_at: null }, include: { stocks:true } });
    if (!product) fail('Produit introuvable.',404);
    let row = product.stocks.find(s => s.id === stock_id);
    if (stock_id === null) {
      if (product.stocks.some(s => s.location.localeCompare(location,'fr',{ sensitivity:'base' }) === 0))
        fail('Cet emplacement existe déjà pour ce produit.',409);
      row = await tx.stock.create({ data: { product_id, location } });
    }
    if (!row) fail('Emplacement introuvable.',404);
    if (row.quantity !== expected) fail('Le stock a changé. Actualisez avant de réessayer.',409);
    const delta = kind === 'ADJUST' ? amount - expected : kind === 'OUT' ? -amount : amount;
    if (!delta) fail('La quantité est inchangée.');
    const quantity = expected + delta;
    if (quantity < 0) fail('Stock insuffisant pour cette sortie.',409);
    if (quantity > 1000000) fail('Limite de 1 000 000 unités par emplacement.');
    if(delta<0 && quantity<((await require('./availability').held(tx,[row.id])).get(row.id)||0))
      fail('Des unités sont réservées pour une commande.',409);
    await tx.stock.update({ where:{ id:row.id }, data:{ quantity } });
    await tx.product.update({ where:{ id:product_id }, data:{ revision:{ increment:1 } } });
    await tx.stockMovement.create({ data:{ stock_id:row.id, actor_id, kind, delta, reason } });
    return { quantity, delta, location:row.location };
  }, { isolationLevel:'Serializable' });
}

module.exports = async function stock(req, res, json) {
  try {
    const user = await db.user.findFirst({ where:{ active:true, session_hash:sessionHash(req),
      session_until:{ gt:new Date() } }, select:{ id:true,role:true } });
    if (!user) fail('Reconnectez-vous.',401);
    if (user.role !== 'ADMIN') fail('Accès réservé aux administrateurs.',403);
    const url = new URL(req.url,'http://localhost');
    if (req.method === 'POST' && url.pathname === '/api/stock/movements')
      return json(res,201,await record(await bodyOf(req),user.id));
    if (req.method !== 'GET') fail('Méthode invalide.',405);
    const product = { select:{ id:true,name:true,brand:true,sku:true } };
    if (url.pathname === '/api/stock') {
      const rows = await db.stock.findMany({ where:{ product:{ deleted_at:null } },
        include:{ product }, orderBy:[{ quantity:'asc' },{ id:'asc' }] });
      return json(res,200,{ rows });
    }
    if (url.pathname !== '/api/stock/movements') fail('Route inconnue.',404);
    const params = url.searchParams;
    const before = Number(params.get('before'));
    const location = params.get('location');
    const search = params.get('search')?.trim();
    const contains = { contains:search || '', mode:'insensitive' };
    const where = {};
    if (before) where.id = { lt:before };
    if (params.get('kind')) where.kind = params.get('kind');
    if (location) where.OR = [{ location_snapshot:location },{ location_snapshot:null,stock:{ location } }];
    if (search) where.stock = { product:{ OR:[{ name:contains },{ brand:contains },{ sku:contains }] } };
    const movements = await db.stockMovement.findMany({ where, take:51, orderBy:{ id:'desc' },
      include:{ actor:{ select:{ name:true } },stock:{ include:{ product } } } });
    json(res,200,{ movements:movements.slice(0,50), more:movements.length > 50 });
  } catch(error) {
    if (['P2034','P2002'].includes(error.code)) return json(res,409,{message:'Stock modifié. Actualisez le tableau.'});
    if (!error.status) console.error('Stock',error.code || error.name);
    json(res,error.status || 500,{message:error.status ? error.message : 'Service de stock indisponible.'});
  }
};
