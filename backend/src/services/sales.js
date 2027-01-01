const db = require('../config/database');
const sessionHash = require('./session');
const identity = require('./identity');
const statuses = ['CONFIRMEE','EN_PREPARATION','EN_LIVRAISON','LIVREE'];
const validId = id => Number.isInteger(id) && id > 0 && id <= 2147483647;
function fail(message,status = 400) { throw Object.assign(Error(message),{status}); }
const include = {
  barter_transactions:{select:{received_goods:true,received_value:true,supplement:true,payment_method:true}},
  customer:{ select:{name:true} }, seller:{select:{name:true}}, order:{select:{reference:true}},
  sale_items:{include:{stock:{select:{location:true,product:{select:{name:true,brand:true}}}}}}
};

async function readBody(req) {
  if (req.headers['x-proconnect'] !== 'sales' || req.headers['sec-fetch-site'] === 'cross-site')
    fail('Requête refusée.',403);
  let raw = '';
  req.setEncoding('utf8');
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 32768) fail('Requête trop longue.',413);
  }
  try { return JSON.parse(raw) || {}; } catch { fail('Requête invalide.'); }
}

function customerData(customer) {
  const name = typeof customer?.name === 'string' && customer.name.trim();
  const phone = typeof customer?.phone === 'string' && customer.phone.trim();
  if (!name || name.length > 100) fail('Indiquez le nom du client.');
  if (phone && !/^[+0-9 ()-]{6,25}$/.test(phone)) fail('Téléphone invalide.');
  return { name, phone:phone || null };
}

async function saleLines(tx,items,order_id) {
  const ids = items.map(i=>i.stock_id);
  const stocks = await tx.stock.findMany({where:{id:{in:ids},product:{deleted_at:null}},include:{product:true}});
  const reserved=await require('./availability').held(tx,ids,order_id);
  return items.map(({stock_id,quantity,unit_price})=>{
    const row = stocks.find(s=>s.id === stock_id);
    const held = reserved.get(stock_id) || 0;
    if (!row || row.quantity-held < quantity) fail('Stock insuffisant après prise en compte des commandes.',409);
    return {stock_id,quantity,unit_price,location_snapshot:row.location,
      product_label:[row.product.brand,row.product.name].filter(Boolean).join(' ')};
  });
}

async function create(tx,user,body) {
  const {items,order_id,request_id} = body;
  const sold_at = new Date(body.sold_at);
  if (typeof body.sold_at !== 'string' || !Number.isFinite(+sold_at) || +sold_at > Date.now()+60000)
    fail('Date de vente invalide ou future.');
  if (typeof request_id !== 'string' || !/^[0-9a-f-]{36}$/.test(request_id)) fail('Référence manquante.');
  if (!Array.isArray(items) || !items.length || items.length > 50 ||
      items.some(i => !validId(i?.stock_id) || !validId(i.quantity) || i.quantity > 1000000 ||
        !Number.isSafeInteger(i.unit_price) || i.unit_price < 1 || i.unit_price > 999999999999))
    fail('Vérifiez les articles, les quantités et les prix unitaires.');
  const ids = items.map(i=>i.stock_id);
  if (new Set(ids).size !== ids.length) fail('Regroupez les lignes identiques.');
  if (body.cni != null) {
    if (!identity.enabled) fail('Collecte CNI désactivée.',503);
    if (typeof body.cni !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9 -]{3,39}$/.test(body.cni))
      fail('Numéro de CNI invalide.');
  }
  if(body.trade){
    if(order_id!=null || items.length!==1 || items[0].quantity!==1) fail('Une reprise concerne une seule unité en vente directe.');
    const {propose,review}=require('./barter');
    const line=items[0];
    const trade=await propose(tx,user,{...body.trade,request_id,date:body.sold_at,
      customer:body.customer,customer_id:body.customer_id,stock_id:line.stock_id,
      given_value:line.unit_price,method:body.method});
    const sale=await tx.sale.findUniqueOrThrow({where:{id:trade.sale_id}});
    if(body.cni!=null) await identity.store(tx,sale,body.cni);
    await review(tx,user,trade.id,{status:'ACCEPTED',inspected:body.trade.inspected,accepted:body.trade.accepted,paid:body.paid});
    return tx.sale.findUniqueOrThrow({where:{id:sale.id},include});
  }
  let customer_id = body.customer_id;
  if (order_id != null) {
    if (!validId(order_id)) fail('Commande invalide.');
    const order = await tx.order.findFirst({where:{id:order_id,status:{in:statuses},sales:null},include:{order_items:true,payments:true}});
    if (!order || order.customer_id !== customer_id || order.order_items.length !== items.length ||
        order.order_items.some(line=>!items.some(i=>i.stock_id === line.stock_id && i.quantity === line.quantity)))
      fail('La commande, le client ou ses articles ne correspondent pas.',409);
    if(order.payments.length && order.order_items.some(line=>!line.unit_price.equals(items.find(i=>i.stock_id===line.stock_id).unit_price)))
      fail('Le prix d’une commande déjà réglée ne peut pas être modifié.',409);
  }
  if (customer_id == null) {
    customer_id = (await tx.customer.create({data:customerData(body.customer)})).id;
  } else if (!validId(customer_id) || !await tx.customer.findUnique({where:{id:customer_id}})) fail('Client introuvable.');
  const lines = await saleLines(tx,items,order_id);
  const sale = await tx.sale.create({data:{reference:'VTE-'+request_id.toUpperCase(),sold_at,
    seller_id:user.id,customer_id,order_id:order_id ?? null,sale_items:{create:lines}}});
  if (body.cni != null) await identity.store(tx,sale,body.cni);
  // The existing confirmation trigger debits the stock and records each movement.
  const confirmed=await tx.sale.update({where:{id:sale.id},data:{status:'CONFIRMED'},include});
  if(body.method){
    const {methods,invoice,saleInclude}=require('./finance');
    if(order_id!=null || body.paid!==true || !methods.includes(body.method)) fail('Confirmez le paiement de la vente directe.');
    const {due}=invoice(await tx.sale.findUniqueOrThrow({where:{id:sale.id},include:saleInclude}));
    await tx.payment.create({data:{sale_id:sale.id,amount:due,actor_id:user.id,method:body.method,reference:'REG-'+request_id}});
  }
  return confirmed;
}

module.exports = async function sales(req,res,path,json) {
  try {
    const session = {active:true,session_hash:sessionHash(req),session_until:{gt:new Date()}};
    const user = await db.user.findFirst({where:session,select:{id:true,role:true,can_read_identity:true}});
    if (!user) fail('Reconnectez-vous.',401);
    if (user.role !== 'ADMIN') fail('Accès réservé aux administrateurs.',403);
    if (req.method === 'GET' && path === '/api/sales') {
      const [sales,customers,orders,stocks] = await Promise.all([
        db.sale.findMany({where:{status:'CONFIRMED'},include,orderBy:[{sold_at:'desc'},{id:'desc'}]}),
        db.customer.findMany({select:{id:true,name:true,phone:true,email:true},orderBy:{name:'asc'}}),
        db.order.findMany({where:{status:{in:statuses},sales:null},include:{order_items:true,payments:true},orderBy:{id:'desc'}}),
        db.stock.findMany({where:{product:{deleted_at:null}},select:{id:true,location:true,quantity:true,
          product:{select:{name:true,brand:true,price:true,condition:true}}},orderBy:{id:'asc'}})
      ]);
      const readable = user.can_read_identity ? await db.identityRecord.findMany({
        where:{expires_at:{gt:new Date()},sale_id:{not:null}},select:{sale_id:true}}) : [];
      return json(res,200,{sales,customers,orders,stocks,readable:readable.map(r=>r.sale_id),
        retention:identity.enabled ? identity.days : null});
    }
    if (req.method !== 'POST') fail('Route inconnue.',404);
    const body = await readBody(req);
    const match = path.match(/^\/api\/sales\/(\d+)\/identity$/);
    if (match && validId(Number(match[1]))) {
      const number = await identity.read({...session,role:'ADMIN'},Number(match[1]),body);
      if (!number) fail('Consultation refusée ou fiche indisponible.',403);
      return json(res,200,{number});
    }
    if (path !== '/api/sales') fail('Route inconnue.',404);
    const sale = await db.$transaction(tx=>create(tx,user,body),{isolationLevel:'Serializable'});
    json(res,201,sale);
  } catch(error) {
    if (['P2002','P2034'].includes(error.code)) return json(res,409,{message:'Conflit ou vente déjà enregistrée. Actualisez la liste.'});
    if (!error.status) console.error('Ventes',error.code || error.name);
    json(res,error.status || 500,{message:error.status ? error.message : 'Service de vente indisponible.'});
  }
};

module.exports.saleLines = saleLines;
module.exports.customerData = customerData;
