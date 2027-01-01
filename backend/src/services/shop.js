const db = require('../config/database');
const sessionHash = require('./session');
const media = require('./product-media');

module.exports = async function shop(req, res, path, json) {
  const where = { published: true, deleted_at: null, category: { name: 'Téléphones' } };
  try {
    if (path === '/api/shop/favorites' && ['GET', 'POST'].includes(req.method)) {
      const user = await db.user.findFirst({
        where: { active: true, session_hash: sessionHash(req), session_until: { gt: new Date() } },
        select: { id: true },
      });
      if (!user) return json(res, 401, { message: 'Reconnectez-vous pour consulter vos favoris.' });
      const user_id = user.id;
      if (req.method === 'POST') {
        if (req.headers['x-shop'] !== 'customer' || req.headers['sec-fetch-site'] === 'cross-site' ||
            req.headers['content-type']?.split(';')[0] !== 'application/json')
          return json(res, 403, { message: 'Requête refusée.' });
        let raw = '';
        for await (const chunk of req) {
          raw += chunk;
          if (raw.length > 512) return json(res, 413, { message: 'Requête trop longue.' });
        }
        let body;
        try { body = JSON.parse(raw); } catch { body = null; }
        const { product_id, saved } = body || {};
        if (!Number.isInteger(product_id) || product_id < 1 || product_id > 2147483647 || typeof saved !== 'boolean')
          return json(res, 400, { message: 'Favori invalide.' });
        const key = { user_id, product_id };
        if (saved) {
          if (!await db.product.findFirst({ where: { ...where, id: product_id }, select: { id: true } }))
            return json(res, 404, { message: 'Produit indisponible.' });
          await db.favorite.upsert({ where: { user_id_product_id: key }, create: key, update: {} });
        } else await db.favorite.deleteMany({ where: key });
      }
      const items = await db.favorite.findMany({ where: { user_id, product: where }, select: { product_id: true } });
      return json(res, 200, items.map(item => item.product_id));
    }
    if (req.method !== 'GET') return json(res, 405, { message: 'Lecture uniquement.' });
    if (path === '/api/shop') {
      const products = await require('./availability').catalog(db,{
        where,
        orderBy: { id: 'desc' },
        select: {
          id: true,
          name: true,
          brand: true,
          condition: true,
          price: true,
          specifications: true,
          warranty_months: true,
          negotiable: true,
          stocks: { select: { id: true, location: true, quantity: true }, orderBy: { id: 'asc' } },
          product_images: { where: { kind: 'PHOTO' }, select: { url: true }, orderBy: { id: 'asc' } },
        },
      });
      return json(
        res,
        200,
        products.map(({ product_images, ...p }) => ({
          ...p,
          photos: product_images
            .filter((i) => i.url.startsWith('/api/products/media/'))
            .map((i) => i.url.replace('/api/products/', '/api/shop/')),
        })),
      );
    }
    if (/^\/api\/shop\/media\/[a-f0-9-]{36}\.(jpg|png|webp)$/.test(path)) {
      const url = path.replace('/api/shop/', '/api/products/');
      if (await db.productImage.findFirst({ where: { url, kind: 'PHOTO', product: where } }))
        return await media.serve(req, res, url);
    }
    if (path === '/api/shop/purchases') {
      const user = await db.user.findFirst({
        where: { active: true, session_hash: sessionHash(req), session_until: { gt: new Date() } },
        select: { id: true },
      });
      if (!user) return json(res, 401, { message: 'Reconnectez-vous.' });
      const sales = await db.sale.findMany({
        where: { status: 'CONFIRMED', customer: { user_id: user.id } },
        orderBy: { sold_at: 'desc' },
        select: {
          reference: true,
          sold_at: true,
          sale_items: { select: { quantity: true, unit_price: true, product_label: true } },
        },
      });
      return json(res, 200, sales);
    }
    return json(res, 404, { message: 'Introuvable.' });
  } catch (error) {
    if (!res.headersSent) json(res, error.status || 503, { message: 'Boutique indisponible.' });
  }
};
