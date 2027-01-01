const db = require('../config/database');
const sessionHash = require('./session');
const { saleLines, customerData } = require('./sales');
const { randomUUID } = require('node:crypto');
const include = {
  sale:{select:{reference:true,sold_at:true,customer:{select:{name:true}},seller:{select:{name:true}},
    sale_items:{select:{stock_id:true,location_snapshot:true,quantity:true,unit_price:true}}}},
  reviewer:{select:{name:true}}
};
const methods = ['Espèces','MTN MoMo','Orange Money','Carte','Virement'];
const valid = n => Number.isInteger(n) && n > 0 && n <= 2147483647;
function fail(message,status=400) { throw Object.assign(Error(message),{status}); }
function text(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 100) fail('Vérifiez le bien et sa localisation.');
  return value.trim();
}
async function parse(req) {
  if (req.headers['x-proconnect'] !== 'barter' || req.headers['sec-fetch-site'] === 'cross-site') fail('Accès refusé.',403);
  let raw = '';
  req.setEncoding('utf8');
  for await (const part of req) {
    raw += part;
    if (raw.length > 8192) fail('Requête trop longue.',413);
  }
  try { return JSON.parse(raw) || {}; } catch { fail('Requête invalide.'); }
}

async function propose(tx,user,body) {
  const { stock_id, given_value, received_value, received_category, received_condition, request_id } = body;
  const sold_at = new Date(body.date);
  if (typeof body.date !== 'string' || !Number.isFinite(+sold_at) || +sold_at > Date.now()+60000)
    fail('Date de transaction invalide.');
  if (typeof request_id !== 'string' || !/^[a-f0-9-]{36}$/.test(request_id)) fail('Référence invalide.');
  if (!valid(stock_id) || !['Téléphones','Autres biens'].includes(received_category) ||
      !['NEW','USED','REFURBISHED'].includes(received_condition)) fail('Article ou état invalide.');
  const supplement = complement(given_value,received_value);
  if (supplement && !methods.includes(body.method)) fail('Choisissez un moyen de paiement.');
  const [line] = await saleLines(tx,[{stock_id,quantity:1,unit_price:given_value}]);
  const { product } = await tx.stock.findUnique({where:{id:stock_id},include:{product:true}});
  if (body.given_condition !== product.condition) fail('État du produit modifié. Actualisez la liste.',409);
  let customer_id = body.customer_id;
  if (customer_id == null) customer_id = (await tx.customer.create({data:customerData(body.customer)})).id;
  else if (!valid(customer_id) || !await tx.customer.findUnique({where:{id:customer_id}})) fail('Client introuvable.');
  const sale = await tx.sale.create({data:{reference:'TRC-'+request_id.toUpperCase(),sold_at,
    customer_id,seller_id:user.id,sale_items:{create:line}}});
  return tx.barterTransaction.create({data:{
    sale_id:sale.id,received_goods:text(body.received_goods),received_brand:body.received_brand ? text(body.received_brand) : null,
    received_category,received_condition,received_value,location:text(body.location),
    given_goods:line.product_label,given_condition:product.condition,given_value,supplement,
    payment_method:supplement ? body.method : null
  },include});
}

async function review(tx,user,id,body) {
  const trade = await tx.barterTransaction.findUnique({where:{id},include});
  if (!trade) fail('Troc introuvable.',404);
  if (trade.status !== 'PENDING') fail('Cette proposition a déjà été traitée.',409);
  const decision = {reviewed_at:new Date(),reviewer_id:user.id};
  const sale_id = trade.sale_id;
  if (body.status === 'REJECTED') {
    await tx.sale.update({where:{id:sale_id},data:{status:'CANCELLED'}});
    return tx.barterTransaction.update({where:{id},data:{...decision,status:'REJECTED'},include});
  }
  if (body.status !== 'ACCEPTED' || body.inspected !== true || body.accepted !== true)
    fail('Contrôlez l’état et confirmez l’acceptation du bien.');
  if (trade.supplement.gt(0) && body.paid !== true) fail('Confirmez la réception du complément.');
  const [item] = trade.sale.sale_items;
  const [line] = await saleLines(tx,[item]);
  const source = await tx.stock.findUnique({where:{id:item.stock_id},include:{product:true}});
  if (source.product.condition !== trade.given_condition || line.product_label !== trade.given_goods ||
      line.location_snapshot !== item.location_snapshot) fail('Le produit de la boutique a changé. Refaites la proposition.',409);
  // The sale trigger handles the outbound movement. Only the actual cash difference is posted.
  await tx.sale.update({where:{id:sale_id},data:{status:'CONFIRMED'}});
  const category = await tx.category.upsert({where:{name:trade.received_category},create:{name:trade.received_category},update:{}});
  const product = await tx.product.create({data:{sku:'REP-'+randomUUID(),name:trade.received_goods,
    brand:trade.received_brand,condition:trade.received_condition,price:trade.received_value,
    category_id:category.id,editor_id:user.id,published:false}});
  const stock = await tx.stock.create({data:{product_id:product.id,location:trade.location,quantity:1}});
  await tx.stockMovement.create({data:{stock_id:stock.id,actor_id:user.id,kind:'IN',delta:1,
    reason:'Reprise · '+trade.sale.reference}});
  if (trade.supplement.gt(0)) await tx.payment.create({data:{sale_id,reference:'PAY-'+trade.sale.reference,
    amount:trade.supplement,method:trade.payment_method,actor_id:user.id,paid_at:decision.reviewed_at}});
  return tx.barterTransaction.update({where:{id},data:{...decision,status:'ACCEPTED',received_product_id:product.id},include});
}

module.exports = async (req,res,path,json) => {
  try {
    const user = await db.user.findFirst({where:{active:true,session_hash:sessionHash(req),session_until:{gt:new Date()}},
      select:{id:true,role:true}});
    if (!user) fail('Reconnectez-vous.',401);
    if (user.role !== 'ADMIN') fail('Accès réservé aux administrateurs.',403);
    if (path === '/api/barter' && req.method === 'GET') {
      const [trades,customers,stocks] = await Promise.all([
        db.barterTransaction.findMany({include,orderBy:{id:'desc'}}),
        db.customer.findMany({select:{id:true,name:true,phone:true,email:true},orderBy:{name:'asc'}}),
        db.stock.findMany({where:{quantity:{gt:0},product:{deleted_at:null}},select:{id:true,location:true,
          product:{select:{name:true,brand:true,price:true,condition:true}}},orderBy:{id:'asc'}})
      ]);
      return json(res,200,{trades,customers,stocks,methods});
    }
    const match = path.match(/^\/api\/barter\/(\d+)$/);
    const create = path === '/api/barter' && req.method === 'POST';
    if (!create && !(req.method === 'PATCH' && match && valid(Number(match[1])))) fail('Route inconnue.',404);
    const body = await parse(req);
    const result = await db.$transaction(tx=>create ? propose(tx,user,body) : review(tx,user,Number(match[1]),body),
      {isolationLevel:'Serializable'});
    json(res,create ? 201 : 200,result);
  } catch(e) {
    if (['P2002','P2034'].includes(e.code)) return json(res,409,{message:'Opération concurrente ou déjà enregistrée. Actualisez la liste.'});
    if (!e.status) console.error('Troc',e.code || e.name);
    json(res,e.status || 500,{message:e.status ? e.message : 'Service de troc indisponible.'});
  }
};

module.exports.propose = propose;
module.exports.review = review;

function complement(given_value,received_value) {
  if (![received_value,given_value].every(n=>Number.isSafeInteger(n) && n>0 && n<=999999999999))
    fail('Les valeurs doivent être des montants entiers positifs en FCFA.');
  const supplement = given_value - received_value;
  if (supplement < 0) fail('La reprise dépasse le prix de vente. Aucun remboursement automatique.');
  return supplement;
}
module.exports.complement = complement;
