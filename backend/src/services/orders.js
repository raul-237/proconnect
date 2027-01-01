const { randomUUID } = require('node:crypto');
const { Prisma } = require('@prisma/client');
const db = require('../config/database');
const sessionHash = require('./session');

const { saleLines } = require('./sales');
const { invoice, saleInclude, methods } = require('./finance');

const transitions = {
  EN_ATTENTE: ['CONFIRMEE','ANNULEE'],
  CONFIRMEE: ['EN_PREPARATION','ANNULEE'],
  EN_PREPARATION: ['EN_LIVRAISON','LIVREE','ANNULEE'],
  EN_LIVRAISON: ['LIVREE'],
  LIVREE: [], ANNULEE: []
};
const include = {
  customer: { select: { id:true, name:true } },
  order_items: { include: { stock: { select: { location:true, product:{ select:{ name:true,brand:true } } } } } },
  deliveries: true,
  history: { orderBy:{id:'asc'}, include:{ actor:{select:{name:true}} } },
  sales: { include: saleInclude }, payments:{select:{amount:true}}
};
function fail(message, status = 400) { throw Object.assign(Error(message),{status}); }
const validId = id => Number.isInteger(id) && id > 0 && id <= 2147483647;

async function read(req) {
  if (req.headers['x-proconnect'] !== 'orders' || req.headers['sec-fetch-site'] === 'cross-site')
    fail('Requête refusée.',403);
  let raw = '';
  req.setEncoding('utf8');
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 16384) fail('Commande trop volumineuse.',413);
  }
  try { return JSON.parse(raw) || {}; } catch { fail('Requête invalide.'); }
}

function actions(order, admin) {
  let allowed = transitions[order.status];
  if (!admin) allowed = order.status === 'EN_ATTENTE' ? ['ANNULEE'] : [];
  if (order.sales?.status === 'CONFIRMED' || order.payments.length)
    allowed = allowed.filter(s => s !== 'ANNULEE');
  if (order.status === 'EN_PREPARATION')
    allowed = allowed.filter(s => s !== (order.deliveries.length ? 'LIVREE' : 'EN_LIVRAISON'));
  return allowed;
}
function present(order, admin) {
  const { sales, payments, ...rest } = order;
  const total = order.order_items.reduce((sum,item) => sum.plus(item.unit_price.times(item.quantity)),new Prisma.Decimal(0));
  const bill = sales?.status === 'CONFIRMED' ? invoice(sales) : null;
  const received = bill?.received ?? payments.reduce((sum,p)=>sum.plus(p.amount),new Prisma.Decimal(0));
  const due = bill?.due ?? Prisma.Decimal.max(0,total.minus(received));
  const settlement = admin ? {sold:!!bill, received, due, methods} : undefined;
  return { ...rest, settlement, received:received.toString(),due:due.toString(), total:(bill?.gross??total).toString(), allowed:actions(order,admin),
    canDeliver:!order.deliveries.length && (admin ? ['EN_ATTENTE','CONFIRMEE','EN_PREPARATION'] : ['EN_ATTENTE']).includes(order.status) };
}
function addressOf(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 500) fail('Indiquez une adresse de livraison valide.');
  return value.trim();
}
const event = (actor_id,status,action) => ({actor_id,status,action});

async function create(tx, user, admin, body) {
  const customer_id = admin ? body.customer_id : user.customers?.id;
  if (!validId(customer_id) || !await tx.customer.findUnique({where:{id:customer_id}})) fail('Client introuvable.');
  const {items, payment_preference} = body;
  if (payment_preference != null && !['Espèces','MTN MoMo','Orange Money','Carte'].includes(payment_preference))
    fail('Moyen de paiement invalide.');
  if (!Array.isArray(items) || !items.length || items.length > 50) fail('Sélectionnez 1 à 50 lignes.');
  if (items.some(i => !validId(i?.stock_id) || !validId(i.quantity) || i.quantity > 1000000))
    fail('Quantité ou emplacement invalide.');
  const ids = items.map(i => i.stock_id);
  if (new Set(ids).size !== ids.length) fail('Regroupez les quantités du même produit et du même site.');
  const stocks = await tx.stock.findMany({where:{id:{in:ids},product:{published:true,deleted_at:null}},include:{product:true}});
  const reserved=await require('./availability').held(tx,ids);
  const lines = items.map(({stock_id,quantity}) => {
    const row = stocks.find(s => s.id === stock_id);
    if (!row || row.quantity-(reserved.get(stock_id)||0) < quantity) fail('Produit indisponible ou stock insuffisant.',409);
    const quoted = items.find(i=>i.stock_id===stock_id).price;
    if (quoted != null && (typeof quoted !== 'string' || quoted !== row.product.price.toString()))
      fail('Prix modifié. Actualisez le catalogue.',409);
    return {stock_id, quantity, unit_price:row.product.price};
  });
  const address = body.address == null ? null : addressOf(body.address);
  return tx.order.create({data:{
    reference:'CMD-' + randomUUID().slice(0,13).toUpperCase(),
    user_id:user.id, customer_id, payment_preference,
    order_items:{ create:lines },
    deliveries:address ? {create:{address}} : undefined,
    history:{create:event(user.id,'EN_ATTENTE',address ? 'Création avec livraison' : 'Création')}
  },include});
}

async function confirmStock(tx, order) {
  if (!order.order_items.length) fail('La commande est vide.',409);
  for (const item of order.order_items) {
    const row = await tx.stock.findUnique({where:{id:item.stock_id},include:{product:true}});
    // Sales already confirmed have already debited the physical stock.
    const committed = await tx.orderItem.aggregate({ where:{
      stock_id:item.stock_id, order:{status:{in:['CONFIRMEE','EN_PREPARATION','EN_LIVRAISON','LIVREE']},
        NOT:{sales:{is:{status:'CONFIRMED'}}}}
    },_sum:{quantity:true}});
    if (!row.product.published || row.product.deleted_at || row.quantity - (committed._sum.quantity || 0) < item.quantity)
      fail('Stock disponible insuffisant pour ' + row.product.name + ' à ' + row.location + '.',409);
  }
}

// Confirmation triggers the stock movement. Never deduct the same units here.
async function completeSale(tx,order,user,body) {
  let sale = order.sales;
  if (!sale) {
    const lines = await saleLines(tx,order.order_items,order.id);
    const sold_at = order.history.find(e=>e.status==='LIVREE')?.created_at ?? new Date();
    const draft = await tx.sale.create({data:{
      reference:'VTE-'+randomUUID().toUpperCase(), sold_at, order_id:order.id,
      customer_id:order.customer_id, seller_id:user.id, sale_items:{create:lines}
    }});
    sale = await tx.sale.update({where:{id:draft.id},data:{status:'CONFIRMED'},include:saleInclude});
  }
  if (sale.status!=='CONFIRMED') fail('Vente associée non confirmée.',409);
  if (body.payment) {
    const {method,amount}=body.payment;
    const {due}=invoice(sale);
    if (!methods.includes(method) || !due.gt(0) || amount!==due.toString())
      fail('Solde modifié ou moyen de paiement invalide. Actualisez la commande.',409);
    await tx.payment.create({data:{sale_id:sale.id,amount:due,method,actor_id:user.id,
      reference:'REG-'+randomUUID().toUpperCase()}});
  }
}

module.exports = async function orders(req,res,path,json) {
  try {
    const user = await db.user.findFirst({where:{active:true,session_hash:sessionHash(req),session_until:{gt:new Date()}},
      select:{id:true,role:true,customers:{select:{id:true}}}});
    if (!user) fail('Reconnectez-vous.',401);
    const admin = user.role === 'ADMIN' && req.headers['x-shop'] !== 'customer';
    const scope = admin ? {} : {customer:{user_id:user.id}};
    if (path === '/api/orders' && req.method === 'GET') {
      const orders = await db.order.findMany({where:scope,orderBy:{id:'desc'},include});
      const customers = admin ? await db.customer.findMany({select:{id:true,name:true,email:true},orderBy:{name:'asc'}}) : [];
      return json(res,200,{admin,customers,orders:orders.map(o => present(o,admin))});
    }
    const match = path.match(/^\/api\/orders\/(\d+)$/);
    const creating = path === '/api/orders' && req.method === 'POST';
    if (!creating && !(match && validId(Number(match[1])) && req.method === 'PATCH')) fail('Route inconnue.',404);
    const body = await read(req);
    const result = await db.$transaction(async tx => {
      if (creating) return create(tx,user,admin,body);
      const id = Number(match[1]);
      const order = await tx.order.findFirst({where:{id,...scope},include});
      if (!order) fail('Commande introuvable.',404);
      if (body.expected !== order.status) fail('Commande modifiée. Actualisez la liste.',409);
      if (body.address !== undefined) {
        if (body.status || !present(order,admin).canDeliver) fail('Livraison non modifiable.',409);
        await tx.delivery.create({data:{order_id:id,address:addressOf(body.address)}});
        await tx.orderEvent.create({data:{order_id:id,...event(user.id,order.status,'Livraison associée')}});
        return tx.order.findUnique({where:{id},include});
      }
      const status = body.status;
      if (!admin && status !== 'ANNULEE') fail('Action réservée aux administrateurs.',403);
      const repair = admin && order.status==='LIVREE' && status==='LIVREE' && !order.sales;
      if (!repair && !actions(order,admin).includes(status)) fail('Changement de statut impossible.',409);
      if (status === 'CONFIRMEE') await confirmStock(tx,order);
      if (body.payment != null && status!=='LIVREE') {
        if (status!=='EN_PREPARATION' || !admin) fail('Paiement impossible à cette étape.');
        const {method,amount}=body.payment;
        const {due}=present(order,true);
        if (!methods.includes(method) || due==='0' || amount!==due) fail('Solde ou moyen de paiement invalide.',409);
        await tx.payment.create({data:{order_id:id,amount:due,method,actor_id:user.id,reference:'REG-'+randomUUID().toUpperCase()}});
      }
      if (status==='LIVREE') await completeSale(tx,order,user,body);
      const deliveryStatus = {EN_LIVRAISON:'IN_TRANSIT',LIVREE:'DELIVERED',ANNULEE:'CANCELLED'}[status];
      if (deliveryStatus && !repair) await tx.delivery.updateMany({where:{order_id:id},data:{
        status:deliveryStatus,delivered_at:status === 'LIVREE' ? new Date() : null
      }});
      return tx.order.update({where:{id},data:{...(repair?{}:{status}),history:{create:event(user.id,status,repair?'Vente régularisée':'Changement de statut')}},include});
    },{isolationLevel:'Serializable'});
    json(res,creating ? 201 : 200,present(result,admin));
  } catch(error) {
    if (['P2034','P2002'].includes(error.code)) return json(res,409,{message:'Modification concurrente. Actualisez puis réessayez.'});
    if (!error.status) console.error('Commandes',error.code || error.name);
    json(res,error.status || 500,{message:error.status ? error.message : 'Service commandes indisponible.'});
  }
};

// One-time reconciliation of a known legacy pickup, without recording a payment.
module.exports.reconcilePickup = async function reconcilePickup(id) {
  return db.$transaction(async tx => {
    const order = await tx.order.findUnique({where:{id},include});
    if (!order || order.status !== 'LIVREE' || order.deliveries.length)
      fail('Retrait terminé introuvable.');
    if (order.sales) return {changed:false};
    const pickup = order.history.find(e=>e.status==='LIVREE');
    if (!pickup?.actor_id || !order.order_items.length) fail('Historique de retrait incomplet.');
    const ids = order.order_items.map(line=>line.stock_id);
    const separate = await tx.sale.count({where:{order_id:null,
      sale_items:{some:{stock_id:{in:ids}}},status:'CONFIRMED'}});
    if (separate) fail('Vente séparée possible. Vérification nécessaire.');
    const stock = () => tx.stock.findMany({where:{id:{in:ids}},select:{id:true,quantity:true}});
    const before = await stock();
    await completeSale(tx,order,{id:pickup.actor_id},{});
    const after = await stock();
    for (const line of order.order_items) {
      const quantity = rows => rows.find(row=>row.id===line.stock_id).quantity;
      if (quantity(before)-quantity(after)!==line.quantity) fail('Sortie de stock incohérente.');
    }
    await tx.orderEvent.create({data:{order_id:id,...event(null,'LIVREE','Vente synchronisée après retrait')}});
    return {changed:true,before,after};
  },{isolationLevel:'Serializable'});
};
