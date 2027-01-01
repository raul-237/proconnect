const $ = id => document.getElementById(id);
const states = { NEW:'Neuf', REFURBISHED:'Reconditionné', USED:'Occasion' };
const statuses = { PENDING:'En attente', ACCEPTED:'Accepté', REJECTED:'Refusé', LEGACY:'Ancien troc' };
const money = value => Number(value).toLocaleString('fr-FR') + ' FCFA';
const when = value => new Date(value).toLocaleString('fr-FR');
const nameOf = p => [p.brand,p.name].filter(Boolean).join(' ');
const received = t => [t.received_brand,t.received_goods].filter(Boolean).join(' ');
const gap = t => t.supplement ?? (Number(t.given_value)-Number(t.received_value));
let data, current, requestId;
function node(tag,text,cls='') {
  const e = document.createElement(tag);
  e.textContent = text;
  e.className = cls;
  return e;
}
function badge(t) {
  const color = {ACCEPTED:'live',REJECTED:'danger',PENDING:'pending'}[t.status] || '';
  return node('span',statuses[t.status],'tag '+color);
}
async function api(body,id) {
  const response = await fetch('/api/barter'+(id ? '/'+id : ''),body ? {
    method:id ? 'PATCH' : 'POST', headers:{'Content-Type':'application/json','X-Proconnect':'barter'},
    body:JSON.stringify(body)
  } : {});
  if (response.status === 401) location.replace('/');
  if (response.status === 403) location.replace('/products');
  const result = await response.json();
  if (!response.ok) throw Error(result.message);
  return result;
}
function render() {
  const term = $('search').value.trim().toLowerCase();
  $('orders').replaceChildren();
  for (const t of data.trades) {
    if ($('filter').value && $('filter').value !== t.status) continue;
    if (![t.sale.reference,t.sale.customer.name,received(t),t.given_goods].join(' ').toLowerCase().includes(term)) continue;
    const card = node('article','','order-card');
    const client = node('b',t.sale.customer.name);
    client.append(node('p',when(t.sale.sold_at)));
    const pair = node('div',received(t));
    pair.append(node('p','Contre '+t.given_goods));
    const amount = node('div',money(gap(t)),'price');
    amount.prepend(node('p','Complément'));
    const btn = node('button',t.status === 'PENDING' ? 'Contrôler' : 'Détails');
    btn.onclick = () => show(t);
    card.append(client,pair,badge(t),amount,btn);
    $('orders').append(card);
  }
  $('notice').textContent = $('orders').children.length ? '' : 'Aucun troc trouvé.';
}
async function load() {
  try {
    data = await api();
    $('new').disabled = false;
    render();
  } catch(e) { $('notice').textContent = e.message; }
}
function calculate() {
  const amount = $('given').valueAsNumber - $('received').valueAsNumber;
  const above = amount < 0;
  $('difference').textContent = above ? 'Reprise supérieure au prix' : Number.isFinite(amount) ? money(amount) : '—';
  $('received').setCustomValidity(above ? 'La valeur de reprise ne peut pas dépasser le prix de vente.' : '');
  $('payment').hidden = amount === 0;
  $('method').required = amount !== 0;
}
const stock = () => data.stocks.find(s=>s.id===Number($('stock').value));
$('new').onclick = () => {
  if (!data.stocks.length) {
    $('notice').textContent = 'Aucun produit en stock.';
    return;
  }
  $('proposal').reset();
  requestId = crypto.randomUUID();
  $('error').textContent = '';
  const now = new Date();
  $('date').value = new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,16);
  $('customer').replaceChildren(new Option('Choisir un client',''),new Option('＋ Créer un client','new'),
    ...data.customers.map(c=>new Option(c.name+' · '+(c.phone || c.email || '#'+c.id),c.id)));
  $('stock').replaceChildren(new Option('Choisir le produit',''),...data.stocks.map(s=>
    new Option(nameOf(s.product)+' · '+s.location+' · #'+s.id,s.id)));
  $('locations').replaceChildren(...[...new Set(data.stocks.map(s=>s.location))].map(s=>new Option(s,s)));
  $('method').replaceChildren(new Option('Choisir le moyen',''),...data.methods.map(m=>new Option(m,m)));
  $('customer').onchange();
  calculate();
  $('editor').showModal();
  $('editor').scrollTop = 0;
};
$('customer').onchange = () => {
  $('name').required = $('customer').value === 'new';
  $('newCustomer').hidden = !$('name').required;
};
$('stock').onchange = () => {
  const s = stock();
  $('state').value = states[s?.product.condition] || '';
  $('given').value = s?.product.price ?? '';
  if (!$('location').value && s) $('location').value = s.location;
  calculate();
};
$('given').oninput = $('received').oninput = calculate;
$('proposal').onsubmit = async event => {
  event.preventDefault();
  const s = stock();
  const body = {request_id:requestId,date:new Date($('date').value).toISOString(),
    stock_id:s.id,given_condition:s.product.condition,given_value:$('given').valueAsNumber,
    received_goods:$('goods').value,received_brand:$('brand').value.trim(),received_category:$('category').value,
    received_condition:$('condition').value,received_value:$('received').valueAsNumber,
    location:$('location').value,method:$('method').value};
  if ($('customer').value === 'new') body.customer = {name:$('name').value,phone:$('phone').value};
  else body.customer_id = Number($('customer').value);
  $('save').disabled = true;
  try {
    const trade = await api(body);
    $('editor').close();
    $('filter').value = $('search').value = '';
    await load();
    show(trade);
  } catch(e) { $('error').textContent = e.message; }
  finally { $('save').disabled = false; }
};
function show(t) {
  current = t;
  $('ref').textContent = t.sale.reference.slice(0,12);
  $('problem').textContent = '';
  const box = $('summary');
  box.replaceChildren(badge(t),node('p',t.sale.customer.name+' · '+when(t.sale.sold_at)),
    node('p','Enregistré par '+t.sale.seller.name),node('h3','Bien du client'),
    node('b',received(t)+' · '+money(t.received_value)),
    node('p',[states[t.received_condition],t.location].filter(Boolean).join(' · ')),
    node('h3','Produit boutique'),node('b',t.given_goods+' · '+money(t.given_value)),
    node('p',[states[t.given_condition],t.sale.sale_items[0]?.location_snapshot].filter(Boolean).join(' · ')));
  const balance = node('div','','balance');
  balance.append(node('span','Complément'),node('output',money(gap(t))));
  box.append(balance);
  if (t.payment_method) box.append(node('p',t.payment_method + (t.status==='ACCEPTED' ? ' · Encaissé' : ' · Non encaissé')));
  if (t.reviewed_at) box.append(node('p',statuses[t.status]+' par '+t.reviewer.name+' · '+when(t.reviewed_at)));
  if (t.received_product_id) box.append(node('p','Bien intégré au stock · Produit n°'+t.received_product_id));
  $('review').reset();
  $('review').hidden = t.status !== 'PENDING';
  $('paid').required = Number(gap(t))>0;
  $('paymentCheck').hidden = !$('paid').required;
  $('paidLabel').textContent = 'J’ai encaissé '+money(gap(t))+' par '+t.payment_method+'.';
  if (!$('detail').open) $('detail').showModal();
  $('detail').scrollTop = 0;
}
async function decide(status) {
  const id = current.id;
  $('approve').disabled = $('reject').disabled = true;
  try {
    const trade = await api({status,inspected:$('inspected').checked,accepted:$('accepted').checked,paid:$('paid').checked},id);
    if (current.id === id && $('detail').open) show(trade);
    await load();
  } catch(e) { $('problem').textContent = e.message; }
  finally { $('approve').disabled = $('reject').disabled = false; }
}
$('review').onsubmit = e => { e.preventDefault(); decide('ACCEPTED'); };
$('reject').onclick = () => { if (confirm('Refuser ce troc sans mouvement de stock ni encaissement ?')) decide('REJECTED'); };
$('filter').onchange = $('search').oninput = render;
$('reload').onclick = load;
document.querySelectorAll('[data-close]').forEach(btn=>btn.onclick=()=>btn.closest('dialog').close());
load();
