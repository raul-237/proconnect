const { Prisma } = require('@prisma/client');
const db = require('../config/database');
const sessionHash = require('./session');
const categories = ['Loyer','Transport','Électricité','Internet','Salaires','Entretien','Autres dépenses'];
const methods = ['Espèces','MTN MoMo','Orange Money','Carte','Virement'];
const zero = new Prisma.Decimal(0);
const sum = (rows,field) => rows.reduce((total,row)=>total.plus(field(row)),zero);
const saleInclude = {
  customer:{select:{name:true}},sale_items:{select:{unit_price:true,quantity:true}},
  payments:{select:{amount:true}},order:{select:{payments:{select:{amount:true}}}},
  barter_transactions:{select:{received_value:true,status:true}},cost:true
};
function fail(message,status=400) { throw Object.assign(Error(message),{status}); }
function dateOnly(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
      !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0,10)!==value) fail('Date invalide.');
  return value;
}
const day = value => new Date(+value + 3600000).toISOString().slice(0,10); // Douala, UTC+1
const validId = id => Number.isInteger(id) && id>0 && id<=2147483647;

function invoice(sale) {
  const gross = sum(sale.sale_items,i=>i.unit_price.times(i.quantity));
  const received = sum([...sale.payments,...(sale.order?.payments || [])],p=>p.amount);
  const trade = sum(sale.barter_transactions.filter(t=>t.status !== 'REJECTED'),t=>t.received_value);
  return { id:sale.id,reference:sale.reference,customer:sale.customer.name,date:day(sale.sold_at),
    gross,trade,received,due:Prisma.Decimal.max(0,gross.minus(trade).minus(received)),cost:sale.cost?.amount ?? null };
}
const paymentSelect = {
  id:true,reference:true,paid_at:true,method:true,amount:true,
  sale:{select:{reference:true,barter_transactions:{select:{status:true}}}},
  order:{select:{reference:true,sales:{select:{status:true}}}},
  refunds:{select:{amount:true}}
};
function movement(row) {
  const common = {id:row.id,actor:row.actor.name,amount:row.amount,direction:row.direction};
  const {expense:e,refund:r,payment:p} = row;
  if (e) return {...common,type:'expense',date:e.spent_on.toISOString().slice(0,10),label:e.category,detail:e.description};
  if (r) return {...common,type:'refund',date:day(r.refunded_at),label:r.payment.reference,detail:r.reason,method:r.method,
    commercial:!!r.payment.sale_id || r.payment.order?.sales?.status === 'CONFIRMED'};
  return {...common,type:p.sale?.barter_transactions.some(t=>t.status==='ACCEPTED') ? 'trade' : 'payment',
    date:day(p.paid_at),label:p.sale?.reference || p.order?.reference,detail:p.reference,method:p.method};
}
async function report(tx,params) {
  const start = params.get('from') ? dateOnly(params.get('from')) : '0001-01-01';
  const end = params.get('to') ? dateOnly(params.get('to')) : '9999-12-31';
  if (start>end) fail('La date de début doit précéder la date de fin.');
  const period = row => row.date>=start && row.date<=end;
  const sales = (await tx.sale.findMany({where:{status:'CONFIRMED'},include:saleInclude,orderBy:{sold_at:'desc'}})).map(invoice);
  const entries = await tx.financialTransaction.findMany({
    include:{actor:{select:{name:true}},expense:true,payment:{select:paymentSelect},
      refund:{include:{payment:{select:{sale_id:true,reference:true,order:{select:{sales:{select:{status:true}}}}}}}}},
    orderBy:{id:'desc'}
  });
  const refundable = entries.filter(e=>e.payment).map(({payment:p})=>({
    id:p.id,label:p.sale?.reference || p.order?.reference,reference:p.reference,date:day(p.paid_at),
    remaining:p.amount.minus(sum(p.refunds,r=>r.amount))
  })).filter(p=>p.remaining.gt(0));
  const all = entries.map(movement);
  const movements = all.filter(period).sort((a,b)=>b.date.localeCompare(a.date));
  const issued = sales.filter(period);
  const gross = sum(issued,s=>s.gross);
  const costs = sum(issued,s=>s.cost ?? zero);
  const missing = issued.filter(s=>s.cost===null).length;
  const amount = type => sum(movements.filter(m=>m.type===type),m=>m.amount);
  const trade = amount('trade');
  const receipts = amount('payment').plus(trade);
  const expenses = amount('expense');
  const refunds = amount('refund');
  const returns = sum(movements.filter(m=>m.commercial),m=>m.amount);
  const revenue = gross.minus(returns);
  const opening = sum(all.filter(m=>m.date<start),m=>m.direction==='IN'?m.amount:m.amount.negated());
  return {categories,methods,movements,refundable,sales:issued,outstanding:sales.filter(s=>s.due.gt(0)),
    totals:{gross,returns,revenue,receipts,trade,expenses,refunds,costs,missing,opening,...balances({receipts,expenses,refunds,opening,revenue,costs,missing})}};
}
async function write(tx,actor_id,b) {
  const {amount,request_id,method} = b;
  if (!Number.isSafeInteger(amount) || amount < (b.type==='cost'?0:1) || amount>99999999999999)
    fail('Montant entier en FCFA invalide.');
  if (typeof request_id!=='string' || !/^[a-f0-9-]{36}$/.test(request_id)) fail('Référence invalide.');
  const note = typeof b.note==='string' ? b.note.trim() : '';
  if (note.length>400) fail('Description trop longue.');
  if (b.type==='expense') {
    if (!categories.includes(b.category) || dateOnly(b.date)>day(new Date())) fail('Catégorie ou date de dépense invalide.');
    await tx.expense.create({data:{actor_id,request_id,category:b.category,amount,spent_on:new Date(b.date),description:note || null}});
    return;
  }
  if (b.type==='cost' || b.type==='payment') {
    if (!validId(b.sale_id)) fail('Sélectionnez une vente.');
    const sale = await tx.sale.findFirst({where:{id:b.sale_id,status:'CONFIRMED'},include:saleInclude});
    if (!sale) fail('Vente introuvable.',404);
    if (b.type==='cost') {
      if (sale.cost) fail('Coût déjà renseigné.',409);
      await tx.saleCost.create({data:{actor_id,sale_id:sale.id,amount}});
      return;
    }
    if (!methods.includes(method)) fail('Mode de paiement invalide.');
    if (invoice(sale).due.lt(amount)) fail('Montant supérieur au reste à payer.',409);
    await tx.payment.create({data:{actor_id,sale_id:sale.id,amount,method,reference:'REG-'+request_id}});
    return;
  }
  if (b.type==='refund') {
    if (!validId(b.payment_id) || !note || !methods.includes(method)) fail('Indiquez le règlement, le moyen et le motif.');
    const p = await tx.payment.findUnique({where:{id:b.payment_id},select:paymentSelect});
    if (!p || p.amount.minus(sum(p.refunds,r=>r.amount)).lt(amount)) fail('Montant supérieur au solde remboursable.',409);
    await tx.refund.create({data:{actor_id,payment_id:p.id,reason:note,method,amount,refunded_at:new Date(),reference:'RMB-'+request_id}});
    return;
  }
  fail('Opération invalide.');
}

module.exports = async function finance(req,res,json) {
  try {
    const actor = await db.user.findFirst({where:{session_hash:sessionHash(req),active:true,session_until:{gt:new Date()}},
      select:{id:true,role:true}});
    if (!actor) fail('Reconnectez-vous.',401);
    if (actor.role!=='ADMIN') fail('Accès réservé aux administrateurs.',403);
    if (req.method==='GET') {
      const params = new URL(req.url,'http://localhost').searchParams;
      return json(res,200,await db.$transaction(tx=>report(tx,params),{isolationLevel:'RepeatableRead'}));
    }
    if (req.method!=='POST' || req.headers['x-proconnect']!=='finance' || req.headers['sec-fetch-site']==='cross-site')
      fail('Action refusée.',403);
    let raw='',body;
    req.setEncoding('utf8');
    for await (const chunk of req) {
      raw+=chunk;
      if (raw.length>4096) fail('Requête trop longue.',413);
    }
    try { body=JSON.parse(raw)||{}; } catch { fail('Requête invalide.'); }
    await db.$transaction(tx=>write(tx,actor.id,body),{isolationLevel:'Serializable'});
    json(res,201,{ok:true});
  } catch(e) {
    if (['P2002','P2034'].includes(e.code)) return json(res,409,{message:'Opération concurrente ou déjà enregistrée. Actualisez la liste.'});
    if (!e.status) console.error('Finance',e.code || e.name);
    json(res,e.status || 500,{message:e.status?e.message:'Service financier indisponible.'});
  }
};

module.exports.invoice = invoice;
module.exports.saleInclude = saleInclude;
module.exports.methods = methods;

function balances({receipts,expenses,refunds,opening,revenue,costs,missing}) {
  const net = receipts.minus(expenses).minus(refunds);
  return {net, balance:opening.plus(net),profit:missing ? null : revenue.minus(costs).minus(expenses)};
}
module.exports.balances = balances;
