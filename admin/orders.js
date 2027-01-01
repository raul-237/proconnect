const $ = id => document.getElementById(id);
const statuses = { EN_ATTENTE:'En attente', CONFIRMEE:'Confirmée', EN_PREPARATION:'En préparation',
  EN_LIVRAISON:'En livraison', LIVREE:'Livrée', ANNULEE:'Annulée' };
const verbs = { CONFIRMEE:'Confirmer', EN_PREPARATION:'Préparer', EN_LIVRAISON:'Expédier',
  LIVREE:'Marquer comme livrée', ANNULEE:'Annuler la commande' };
const money = value => Number(value).toLocaleString('fr-FR') + ' FCFA';
const date = value => new Date(value).toLocaleString('fr-FR',{ dateStyle:'medium',timeStyle:'short' });
const nameOf = p => [p.brand,p.name].filter(Boolean).join(' ');
let orders = [], stocks = [], selected, admin = false;
for (const [code,label] of Object.entries(statuses)) $('filter').add(new Option(label,code));

function node(tag,text,cls = '') {
  const item = document.createElement(tag);
  item.textContent = text;
  item.className = cls;
  return item;
}
function badge(status) {
  const color = {EN_ATTENTE:'pending',LIVREE:'live',ANNULEE:'danger'}[status] || '';
  return node('span',statuses[status],'tag ' + color);
}
async function api(url,method = 'GET',body) {
  const response = await fetch(url,{method, headers:{'X-Proconnect':'orders','Content-Type':'application/json'},
    body:body && JSON.stringify(body)});
  if (response.status === 401) location.replace('/');
  const result = await response.json();
  if (!response.ok) throw Error(result.message);
  return result;
}
function render() {
  const term = $('search').value.trim().toLowerCase();
  $('orders').replaceChildren();
  for (const o of orders) {
    if ($('filter').value && $('filter').value !== o.status) continue;
    if (![o.reference,o.customer.name,...o.order_items.map(i=>nameOf(i.stock.product))].join(' ').toLowerCase().includes(term)) continue;
    const card = node('article','','order-card');
    const header = node('b',o.reference);
    header.append(node('p',date(o.created_at)));
    const buyer = node('div',o.customer.name);
    buyer.append(node('p',o.deliveries.length ? 'Livraison' : 'Retrait sur place'));
    const show = node('button','Détails');
    show.onclick = () => detail(o);
    card.append(header,buyer,badge(o.status),node('span',money(o.total),'price'),show);
    $('orders').append(card);
  }
  if (!$('orders').children.length) $('orders').append(node('p',orders.length ? 'Aucun résultat.' : 'Aucune commande pour le moment.'));
}
async function load() {
  try {
    const data = await api('/api/orders');
    admin = data.admin;
    orders = data.orders;
    $('title').textContent = admin ? 'Commandes' : 'Mes commandes';
    $('salesLink').hidden = $('dashboardLink').hidden = $('stockLink').hidden = $('buyer').hidden = !admin;
    $('customer').required = admin;
    $('customer').replaceChildren(new Option('Choisir un client',''),...data.customers.map(c =>
      new Option(c.name + ' · ' + (c.email || '#' + c.id),c.id)));
    $('notice').textContent = '';
    $('create').disabled = false;
    render();
  } catch(e) { $('notice').textContent = e.message; }
}
function recalculate() {
  let total = 0;
  const used = new Set();
  for (const row of $('lines').children) {
    const select = row.querySelector('select');
    const input = row.querySelector('input');
    const stock = stocks.find(s => s.id === Number(select.value));
    input.max = stock?.quantity || 1;
    select.setCustomValidity(used.has(select.value) ? 'Regroupez les quantités de cette ligne.' : '');
    used.add(select.value);
    total += (stock?.price || 0) * Number(input.value);
    row.querySelector('button').disabled = $('lines').children.length === 1;
  }
  $('addLine').disabled = used.size >= Math.min(stocks.length,50);
  $('total').textContent = 'Total · ' + money(total);
}
function addLine(preferred) {
  const row = node('div','','order-line');
  const label = node('label','Modèle et localisation');
  const select = node('select','');
  select.required = true;
  const used = [...$('lines').querySelectorAll('select')].map(s => Number(s.value));
  for (const s of stocks) select.add(new Option(s.title + ' · ' + s.location + ' · ' + money(s.price) + ' (' + s.quantity + ')',s.id));
  select.value = (stocks.find(s=>s.id === preferred) || stocks.find(s => !used.includes(s.id))).id;
  label.append(select);
  const qty = node('label','Quantité');
  const input = node('input','');
  input.type = 'number';
  input.required = true;
  input.min = input.value = '1';
  qty.append(input);
  const remove = node('button','Retirer');
  remove.type = 'button';
  remove.onclick = () => { row.remove(); recalculate(); };
  row.append(label,qty,remove);
  $('lines').append(row);
  recalculate();
}
async function start(preferred) {
  $('create').disabled = true;
  try {
    const products = await api('/api/shop');
    stocks = products.flatMap(p => p.stocks.filter(s => s.quantity > 0)
      .map(s => ({...s,title:nameOf(p),price:p.price})));
    if (!stocks.length) throw Error('Aucun téléphone publié en stock.');
    if (preferred && !stocks.some(s => s.id === preferred)) throw Error('Ce téléphone n’est plus disponible.');
    $('purchase').reset();
    $('lines').replaceChildren();
    $('error').textContent = '';
    $('destination').hidden = true;
    $('address').required = false;
    addLine(preferred);
    $('editor').showModal();
  } catch(e) { $('notice').textContent = e.message; }
  finally { $('create').disabled = false; }
}
$('ship').onchange = () => {
  $('destination').hidden = !$('ship').checked;
  $('address').required = $('ship').checked;
};
$('lines').oninput = recalculate;
$('addLine').onclick = () => addLine();
$('purchase').onsubmit = async event => {
  event.preventDefault();
  $('save').disabled = true;
  try {
    const items = [...$('lines').children].map(row => ({
      stock_id:Number(row.querySelector('select').value),quantity:Number(row.querySelector('input').value)
    }));
    const order = await api('/api/orders','POST',{items,payment_preference:$('paymentChoice').value,customer_id:Number($('customer').value),
      address:$('ship').checked ? $('address').value : null});
    $('editor').close();
    $('filter').value = $('search').value = '';
    orders.unshift(order);
    render();
    detail(order);
  } catch(e) { $('error').textContent = e.message; }
  finally { $('save').disabled = false; }
};
function detail(o) {
  selected = o;
  $('ref').textContent = o.reference;
  $('problem').textContent = '';
  $('summary').replaceChildren(badge(o.status),node('p',o.customer.name + ' · ' + date(o.created_at)));
  for (const i of o.order_items) $('summary').append(node('p',nameOf(i.stock.product) + ' · ' + i.stock.location +
    ' · ' + i.quantity + ' × ' + money(i.unit_price)));
  $('summary').append(node('b',money(o.total),'price'));
  if (o.payment_preference) $('summary').append(node('p','Paiement souhaité · ' + o.payment_preference));
  if (!o.deliveries.length) $('summary').append(node('p','Retrait sur place'));
  for (const d of o.deliveries) $('summary').append(node('p','Livraison · ' + d.address +
    (d.delivered_at ? ' · Livrée le ' + date(d.delivered_at) : '')));
  $('delivery').hidden = !o.canDeliver;
  $('delivery').reset();
  $('events').replaceChildren();
  for (const item of o.history) {
    const entry = node('li',item.action === 'Changement de statut' ? statuses[item.status] : item.action + ' · ' + statuses[item.status]);
    entry.append(node('p',[date(item.created_at),item.actor?.name].filter(Boolean).join(' · ')));
    $('events').append(entry);
  }
  $('actions').replaceChildren();
  const bill=o.settlement;
  const repair=admin && o.status==='LIVREE' && bill && !bill.sold;
  const transitions=repair ? ['LIVREE'] : o.allowed;
  const payment=node('select','');
  if(!admin && o.status!=='ANNULEE') $('summary').append(node('p',Number(o.due)===0?'Paiement reçu':'Reste à payer · '+money(o.due)));
  if(admin && bill){
    $('summary').append(node('p','Encaissé · '+money(bill.received)+' — Reste à payer · '+money(bill.due)));
    if(repair) $('summary').append(node('p','Vente manquante. Vérifiez qu’aucune vente séparée n’a déjà été saisie avant de régulariser.'));
    if(bill.sold) $('summary').append(node('p','Vente enregistrée · Stock déduit'));
    if(Number(bill.due)>0 && (transitions.includes('LIVREE') || transitions.includes('EN_PREPARATION'))){
      payment.id='settlement';
      const label=node('label','Paiement effectivement reçu');
      payment.add(new Option('Non encaissé · paiement ultérieur',''));
      for(const method of bill.methods) payment.add(new Option('Encaisser '+money(bill.due)+' · '+method,method));
      label.append(payment);
      $('summary').append(label);
    }else if(bill.sold && Number(bill.due)>0){
      const link=node('a','Enregistrer un paiement dans Finances','price');
      link.href='/finance';
      $('summary').append(link);
    }
  }
  for (const status of transitions) {
    const btn = node('button',repair?'Régulariser la vente':status === 'LIVREE' && !o.deliveries.length ? 'Confirmer le retrait' : verbs[status],
      status === 'ANNULEE' ? 'danger' : 'gold');
    btn.onclick = () => {
      const change={status};
      let prompt=btn.textContent+' · '+o.reference;
      if(['LIVREE','EN_PREPARATION'].includes(status) && bill){
        if(status==='LIVREE' && !bill.sold) prompt+='\nEnregistrer la vente et déduire les articles du stock.';
        if(payment.value){
          change.payment={method:payment.value,amount:bill.due};
          prompt+='\nJe confirme avoir reçu '+money(bill.due)+' par '+payment.value+'.';
        }else if(Number(bill.due)>0) prompt+='\nAucun nouvel encaissement. Solde dû : '+money(bill.due)+'.';
      }
      if(confirm(prompt+'\nConfirmer ?')) update(change);
    };
    $('actions').append(btn);
  }
  if (!$('detail').open) $('detail').showModal();
}
async function update(change) {
  const current = selected;
  const buttons = $('detail').querySelectorAll('button');
  buttons.forEach(b => b.disabled = true);
  try {
    const order = await api('/api/orders/' + current.id,'PATCH',{...change,expected:current.status});
    orders = orders.map(o => o.id === order.id ? order : o);
    render();
    if ($('detail').open && current === selected) detail(order);
  } catch(e) { $('problem').textContent = e.message; }
  finally { buttons.forEach(b => b.disabled = false); }
}
$('delivery').onsubmit = event => { event.preventDefault(); update({address:$('newAddress').value}); };
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());
$('create').onclick = () => start();
$('reload').onclick = load;
$('search').oninput = $('filter').onchange = render;
load().then(() => {
  const preferred = Number(new URLSearchParams(location.search).get('stock'));
  if (preferred && !$('create').disabled) {
    history.replaceState(null,'','/orders');
    start(preferred);
  }
});

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !document.querySelector('dialog[open]')) load();
});
