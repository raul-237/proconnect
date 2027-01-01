const $ = id => document.getElementById(id);
const money = n => Number(n).toLocaleString('fr-FR') + ' FCFA';
const date = value => new Date(value).toLocaleString('fr-FR');
const localDate = d => new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
const product = s => [s.product.brand,s.product.name].filter(Boolean).join(' ');
const subtotal = items => items.reduce((sum,i) => sum + Number(i.unit_price)*i.quantity,0);
let data, requestId, current, timeout, revealVersion = 0;
function el(tag,text,cls = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = cls;
  return node;
}
async function api(path = '',body) {
  const response = await fetch('/api/sales'+path,body ? {
    method:'POST',headers:{'X-Proconnect':'sales','Content-Type':'application/json'},body:JSON.stringify(body)
  } : {});
  if (response.status === 401) location.replace('/');
  if (response.status === 403 && !path) location.replace('/products');
  const result = await response.json();
  if (!response.ok) throw Error(result.message);
  return result;
}
function render() {
  const term = $('search').value.trim().toLowerCase();
  $('orders').replaceChildren();
  const filtered = data.sales.filter(s => {
    const day = localDate(new Date(s.sold_at)).slice(0,10);
    return (!$('from').value || day >= $('from').value) && (!$('to').value || day <= $('to').value) &&
      [s.customer.name,s.reference,s.order?.reference,...s.sale_items.map(i => i.product_label || product(i.stock))]
        .join(' ').toLowerCase().includes(term);
  });
  $('notice').textContent = filtered.length ? filtered.length + ' vente(s) · ' +
    money(filtered.reduce((sum,s) => sum+subtotal(s.sale_items),0)) : 'Aucune vente trouvée.';
  for (const s of filtered) {
    const card = el('article','','order-card');
    const title = el('b',s.reference.slice(0,12));
    title.append(el('p',date(s.sold_at)));
    const details = el('button','Détails');
    details.onclick = () => show(s);
    card.append(title,el('span',s.customer.name),el('p',s.sale_items.reduce((n,i)=>n+i.quantity,0)+' unité(s)'),
      el('b',money(subtotal(s.sale_items)),'price'),details);
    $('orders').append(card);
  }
}
async function load() {
  try {
    data = await api();
    $('new').disabled = false;
    render();
  } catch(e) { $('notice').textContent = e.message; }
}
function items() {
  return [...$('lines').children].map(row => ({
    stock_id:Number(row.querySelector('select').value),
    quantity:row.querySelector('.qty').valueAsNumber,
    unit_price:row.querySelector('.amount').valueAsNumber
  }));
}
function total() {
  const lines = items();
  $('total').textContent = 'Total · ' + money(subtotal(lines) || 0);
  $('add').disabled = lines.length >= Math.min(50,data.stocks.length);
  const trade=$('trade').checked && !$('order').value;
  const value=$('valuation').valueAsNumber || 0;
  const due=subtotal(lines)-value;
  $('exchange').hidden=$('exchange').disabled=!trade;
  $('valuation').setCustomValidity(trade && due<0?'La reprise dépasse le prix de vente.':'');
  $('trade').setCustomValidity(trade && (lines.length!==1 || lines[0].quantity!==1)?'Le troc nécessite un seul article de quantité 1.':'');
  $('payLabel').hidden=$('payMethod').disabled=trade && due===0;
  $('payMethod').required=trade && due>0;
  $('remainder').textContent=trade?'Complément à payer · '+money(due):'';
  const used = new Set();
  for (const row of $('lines').children) {
    const pick = row.querySelector('select');
    pick.setCustomValidity(used.has(pick.value) ? 'Regroupez les articles identiques.' : '');
    used.add(pick.value);
    row.querySelector('button').disabled = lines.length === 1;
  }
}
function addLine(item) {
  const row = el('div','','order-line');
  const pick = el('select','');
  const stock = item ? data.stocks.find(s=>s.id===item.stock_id) :
    data.stocks.find(s=>s.quantity && !items().some(line=>line.stock_id===s.id));
  if (!stock) {
    $('error').textContent = 'Aucun autre stock disponible.';
    if (item || !items().length) $('save').disabled = true;
    return;
  }
  for (const s of data.stocks) pick.add(new Option(product(s)+' · '+s.location+' ('+s.quantity+')',s.id));
  pick.value = stock.id;
  const qty = el('input','','qty');
  const amount = el('input','','amount');
  for (const input of [qty,amount]) {
    input.type='number';
    input.min='1';
    input.required=true;
  }
  qty.max = stock.quantity;
  qty.value = item?.quantity ?? 1;
  amount.max = '999999999999';
  amount.value = item?.unit_price ?? stock.product.price;
  pick.onchange = () => {
    const s = data.stocks.find(s=>s.id===Number(pick.value));
    amount.value = s.product.price;
    qty.max = s.quantity;
    total();
  };
  const remove = el('button','Retirer');
  remove.type = 'button';
  remove.onclick = () => { row.remove(); total(); };
  pick.disabled = qty.readOnly = remove.hidden = !!item;
  for (const [label,input] of [['Téléphone et site',pick],['Quantité',qty],['Prix réel (FCFA)',amount]]) {
    const wrap = el('label',label);
    wrap.append(input);
    row.append(wrap);
  }
  row.append(remove);
  $('lines').append(row);
  total();
}
function clearIdentity() {
  $('cni').value = '';
  $('collect').checked = $('cni').required = false;
  $('fields').hidden = true;
}
function buyer() {
  clearIdentity();
  const create = $('customer').value === 'new';
  $('newCustomer').hidden = !create;
  $('name').required = create;
  $('name').value = $('phone').value = '';
}
function source() {
  const order = data.orders.find(o=>o.id===Number($('order').value));
  $('direct').hidden=!!order;
  $('trade').checked=false;
  $('payMethod').value='';
  $('customer').disabled = $('add').hidden = !!order;
  $('customer').value = order?.customer_id ?? '';
  buyer();
  $('lines').replaceChildren();
  $('error').textContent = '';
  $('save').disabled = false;
  if (order) order.order_items.forEach(addLine);
  else addLine();
}
$('new').onclick = () => {
  $('saleForm').reset();
  requestId = crypto.randomUUID();
  $('date').value = localDate(new Date());
  $('customer').replaceChildren(new Option('Choisir un client',''),new Option('＋ Créer un client','new'),
    ...data.customers.map(c=>new Option(c.name+' · '+(c.phone || c.email || '#'+c.id),c.id)));
  $('order').replaceChildren(new Option('Vente directe',''),...data.orders.map(o =>
    new Option(o.reference+' · '+data.customers.find(c=>c.id===o.customer_id)?.name,o.id)));
  $('identity').hidden = !data.retention;
  $('policy').textContent = 'Uniquement si nécessaire. Numéro chiffré, conservé '+data.retention+' jours. Aucune photo requise.';
  source();
  $('editor').showModal();
  $('editor').scrollTop = 0;
};
$('collect').onchange = () => {
  if (!$('collect').checked) return clearIdentity();
  $('fields').hidden = false;
  $('cni').required = true;
};
$('editor').onclose = () => { clearIdentity(); $('saleForm').reset(); };
$('order').onchange = source;
$('customer').onchange = buyer;
$('lines').oninput = $('trade').onchange = $('valuation').oninput = total;
$('add').onclick = () => addLine();
$('saleForm').onsubmit = async event => {
  event.preventDefault();
  if ($('save').disabled) return;
  const body = {request_id:requestId,items:items(),sold_at:new Date($('date').value).toISOString(),
    order_id:Number($('order').value)||null};
  if ($('customer').value === 'new') body.customer = {name:$('name').value,phone:$('phone').value};
  else body.customer_id = Number($('customer').value);
  if(!body.order_id){
    if($('trade').checked){
      const stock=data.stocks.find(s=>s.id===body.items[0].stock_id);
      body.trade={received_goods:$('goods').value,received_condition:$('condition').value,
        received_value:$('valuation').valueAsNumber,received_category:$('category').value,
        given_condition:stock.product.condition,location:$('site').value,
        inspected:$('accepted').checked,accepted:$('accepted').checked};
    }
    if(!$('payMethod').disabled && $('payMethod').value){
      body.method=$('payMethod').value;
      const due=subtotal(body.items)-(body.trade?.received_value||0);
      if(!confirm('Confirmer la réception de '+money(due)+' par '+body.method+' ?'))return;
      body.paid=true;
    }
  }
  if ($('collect').checked) body.cni = $('cni').value.trim();
  $('save').disabled = true;
  try {
    const sale = await api('',body);
    $('editor').close();
    $('search').value = $('from').value = $('to').value = '';
    await load();
    show(sale);
  } catch(e) {
    $('cni').value = '';
    $('error').textContent = e.message;
  } finally { $('save').disabled = false; }
};
function mask() {
  revealVersion++;
  clearTimeout(timeout);
  $('access').reset();
  $('access').hidden = !data?.readable.includes(current);
  $('number').textContent = '';
  $('secret').hidden = true;
}
function show(s) {
  current = s.id;
  mask();
  $('problem').textContent = '';
  $('ref').textContent = s.reference;
  $('summary').replaceChildren(el('b',s.customer.name),el('p',date(s.sold_at)+' · '+s.seller.name),
    el('p',s.order?.reference || 'Vente directe'));
  for (const t of s.barter_transactions) $('summary').append(el('p','Troc · '+t.received_goods+' · Reprise : '+money(t.received_value)+' · Complément : '+money(t.supplement)+(t.payment_method ? ' · '+t.payment_method : '')));
  for (const i of s.sale_items) $('summary').append(el('p',
    (i.product_label || product(i.stock))+' · '+(i.location_snapshot || i.stock.location)+' · '+i.quantity+' × '+money(i.unit_price)));
  $('summary').append(el('b',money(subtotal(s.sale_items)),'price'));
  $('detail').showModal();
}
$('access').onsubmit = async event => {
  event.preventDefault();
  const version = ++revealVersion;
  $('reveal').disabled = true;
  $('problem').textContent = '';
  const body = { password:$('password').value,purpose:$('purpose').value };
  $('password').value = '';
  try {
    const result = await api('/'+current+'/identity',body);
    if (version !== revealVersion || !$('detail').open || document.hidden) return;
    $('number').textContent = result.number;
    $('secret').hidden = false;
    $('access').hidden = true;
    timeout = setTimeout(mask,20000);
  } catch(e) { $('problem').textContent = e.message; }
  finally { $('reveal').disabled = false; }
};
$('hide').onclick = $('detail').onclose = mask;
document.addEventListener('visibilitychange',()=>{ if (document.hidden) { mask(); $('cni').value = ''; } });
window.addEventListener('pagehide',()=>{mask();clearIdentity();});
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
for (const id of ['search','from','to']) $(id).oninput = render;
$('reload').onclick = load;
load();

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !document.querySelector('dialog[open]')) load();
});
