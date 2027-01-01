const { randomUUID } = require('node:crypto');
const db = require('../config/database');
const sessionHash = require('./session');
const media = require('./product-media');
const { reject } = media;
const include = { stocks: true, product_images: { orderBy: { id: 'asc' } } };
const category = 'Téléphones';

function parse(form) {
  const text = (key, max = 100, required = true) => {
    const value = form.get(key);
    if (typeof value !== 'string' || value.length > max || (required && !value.trim()))
      reject('Champ manquant ou invalide : ' + key);
    return value.trim();
  };
  const number = (key, max) => {
    const value = text(key);
    if (!/^\d+$/.test(value) || Number(value) > max) reject('Nombre invalide : ' + key);
    return Number(value);
  };
  const condition = text('condition');
  if (!['NEW','REFURBISHED','USED'].includes(condition)) reject('État invalide.');
  const specifications = {};
  for (const field of ['storage','ram','screen','battery','camera','processor','color','notes']) {
    if (form.has(field)) specifications[field] = text(field, field === 'notes' ? 1500 : 100, false);
  }
  return {
    data: { name: text('name'), brand: text('brand'), price: number('price', 999999999999),
      warranty_months: number('warranty_months', 240), condition, specifications,
      negotiable: form.has('negotiable'), published: form.has('published') },
    location: text('location', 180), quantity: number('quantity', 1000000)
  };
}

module.exports = async (req, res, path, json) => {
  const added = [], removed = [];
  let committed = false;
  try {
    const user = await db.user.findFirst({ where: { active: true, session_hash: sessionHash(req),
      session_until: { gt: new Date() } }, select: { id:true, role:true } });
    if (!user) reject('Reconnectez-vous.', 401);
    const admin = user.role === 'ADMIN';
    const where = { deleted_at:null, category: { name:category }, ...(admin ? {} : { published:true }) };
    if (req.method === 'GET' && path === '/api/products') {
      const query={where,include,orderBy:{id:'desc'}};
      const products = admin ? await db.product.findMany(query) : await require('./availability').catalog(db,query);
      return json(res, 200, { products, admin });
    }
    if (req.method === 'GET' && /^\/api\/products\/media\/[a-f0-9-]{36}\.(jpg|png|webp|mp4|webm)$/.test(path)) {
      if (!await db.productImage.findFirst({ where:{ url:path, product:where } })) reject('Média introuvable.',404);
      return await media.serve(req,res,path);
    }
    if (!admin || req.headers['x-proconnect'] !== 'products' || req.headers['sec-fetch-site'] === 'cross-site')
      reject('Accès réservé aux administrateurs.',403);
    const match = path.match(/^\/api\/products\/(\d+)$/);
    const id = match && Number(match[1]);
    const method = req.method;
    if (!(path === '/api/products' && method === 'POST') && !(id && ['PUT','PATCH','DELETE'].includes(method)))
      reject('Route inconnue.',404);
    const form = ['POST','PUT'].includes(method) ? await media.readForm(req) : null;
    const fields = form && parse(form);
    if (form) {
      const files = form.getAll('media');
      if (files.length > 12) reject('12 médias maximum.');
      for (const file of files) added.push(await media.store(file));
    }
    await db.$transaction(async tx => {
      const old = id && await tx.product.findFirst({ where:{ ...where,id },include });
      if (id && !old) reject('Annonce introuvable.',404);
      if (old && old.revision !== Number(req.headers['if-match'])) reject('Annonce modifiée. Actualisez le catalogue.',409);
      const audit = { editor_id:user.id, revision:{ increment:1 } };
      const held=old && await require('./availability').held(tx,old.stocks.map(s=>s.id));
      if (method==='DELETE' && held?.size) reject('Des unités sont réservées pour une commande.',409);
      if (!form) {
        const change = method === 'DELETE' ? { deleted_at:new Date(), published:false } : { published:!old.published };
        await tx.product.update({ where:{ id }, data:{ ...audit,...change } });
        return;
      }
      const { data, quantity, location } = fields;
      const removeIds = form.getAll('remove').map(Number);
      removed.push(...(old?.product_images || []).filter(image => removeIds.includes(image.id)));
      if ((old?.product_images.length || 0) - removed.length + added.length > 12) reject('12 médias maximum.');
      const product = old ? await tx.product.update({ where:{ id }, data:{ ...audit,...data } }) :
        await tx.product.create({ data:{ ...data, sku:'TEL-' + randomUUID(), editor:{ connect:{ id:user.id } },
          category:{ connectOrCreate:{ where:{ name:category },create:{ name:category } } } } });
      if (!old || old.stocks.length <= 1) {
        const stock = old?.stocks[0];
        if (stock && stock.quantity !== Number(form.get('previousQuantity'))) reject('Stock modifié. Actualisez le catalogue.',409);
        const reserved=stock && held.get(stock.id);
        if (reserved && (quantity<reserved || location!==stock.location)) reject('Stock réservé pour une commande.',409);
        const row = stock ? await tx.stock.update({ where:{ id:stock.id }, data:{ location,quantity } }) :
          await tx.stock.create({ data:{ product_id:product.id,location,quantity } });
        const delta = quantity - (stock?.quantity || 0);
        if (delta) await tx.stockMovement.create({ data:{ stock_id:row.id, actor_id:user.id,
          kind:stock ? 'ADJUST' : 'IN', delta, reason:stock ? 'Mise à jour du catalogue' : 'Stock initial' } });
      }
      if (removed.length) await tx.productImage.deleteMany({ where:{ product_id:id, id:{ in:removeIds } } });
      if (added.length) await tx.productImage.createMany({ data:added.map(item => ({ ...item, product_id:product.id })) });
    }, { isolationLevel:'Serializable' });
    committed = true;
    await media.remove(removed);
    json(res, method === 'POST' ? 201 : 200, { ok:true });
  } catch (error) {
    if (!committed) await media.remove(added);
    if (res.headersSent || res.destroyed) return;
    if (error.code === 'P2034') return json(res,409,{ message:'Conflit de mise à jour. Actualisez le catalogue.' });
    if (!error.status) console.error('Produits',error.code || error.name);
    json(res,error.status || 500,{ message:error.status ? error.message : 'Service produits indisponible.' });
  }
};
module.exports.parse = parse;
