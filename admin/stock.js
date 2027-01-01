const $ = id => document.getElementById(id);
const kinds = { IN:'Entrée', OUT:'Sortie', ADJUST:'Ajustement' };
const label = p => [p.brand,p.name].filter(Boolean).join(' ');
const number = n => n.toLocaleString('fr-FR');
let rows = [], view = 'all', historyMode = false, cursor, generation = 0, timer;
$('threshold').value = localStorage.getItem('pc.threshold') || '20';

async function api(route, options) {
  const response = await fetch('/api/stock' + route, options);
  if (response.status === 401) location.replace('/');
  if (response.status === 403) location.replace('/products');
  const result = await response.json();
  if (!response.ok) throw Error(result.message);
  return result;
}
function options(select, values, selected) {
  select.replaceChildren(...values.map(([id,text]) => new Option(text,id)));
  if (values.some(([id]) => String(id) === selected)) select.value = selected;
}
function cell(text, cls = '') {
  const node = document.createElement('td');
  node.textContent = text;
  node.className = cls;
  return node;
}
function line(cells) {
  const tr = document.createElement('tr');
  cells.forEach((td,i) => td.dataset.label = $('head').querySelectorAll('th')[i].textContent);
  tr.append(...cells);
  $('rows').append(tr);
}
function table(headers) {
  const tr = document.createElement('tr');
  for (const name of headers) {
    const th = document.createElement('th');
    th.textContent = name;
    tr.append(th);
  }
  $('head').replaceChildren(tr);
  $('rows').replaceChildren();
  $('none').textContent = '';
  $('more').hidden = true;
}
function filtered() {
  const term = $('search').value.trim().toLowerCase();
  return rows.filter(r => (!$('site').value || $('site').value === r.location) &&
    (label(r.product) + ' ' + r.product.sku).toLowerCase().includes(term));
}
async function historyPage(append = false) {
  const version = ++generation;
  const params = new URLSearchParams({search:$('search').value,location:$('site').value,kind:$('type').value});
  if (append) params.set('before',cursor);
  else table(['Date','Téléphone','Localisation','Opération','Variation','Solde','Motif','Auteur']);
  $('more').disabled = true;
  try {
    const { movements, more } = await api('/movements?' + params);
    if (version !== generation) return;
    for (const m of movements) {
      line([cell(new Date(m.created_at).toLocaleString('fr-FR')),cell(label(m.stock.product)),
        cell(m.location_snapshot ?? m.stock.location),cell(kinds[m.kind]),
        cell((m.delta>0?'+':'') + number(m.delta), m.delta>0?'in':'out'),cell(m.quantity_after ?? '—'),
        cell(m.reason || (m.sale_id ? 'Vente n°' + m.sale_id : '—')),cell(m.actor.name)]);
      cursor = m.id;
    }
    $('more').hidden = !more;
    if (!$('rows').children.length) $('none').textContent = 'Aucun mouvement trouvé.';
  } catch(error) { $('notice').textContent = error.message; }
  finally { $('more').disabled = false; }
}
function render() {
  generation++;
  const threshold = $('threshold').valueAsNumber || 20;
  const data = filtered();
  const empty = data.filter(r => !r.quantity);
  const high = data.filter(r => r.quantity >= threshold);
  $('sum').textContent = number(data.reduce((total,r) => total + r.quantity,0));
  $('empty').textContent = empty.length;
  $('high').textContent = high.length;
  $('notice').textContent = empty.length ? 'Alerte : ' + empty.length + ' rupture(s) par emplacement. Sélectionnez « En rupture » pour les consulter.' : '';
  $('type').hidden = !historyMode;
  $('list').setAttribute('aria-pressed', !historyMode);
  $('log').setAttribute('aria-pressed', historyMode);
  document.querySelectorAll('[data-view]').forEach(btn => btn.setAttribute('aria-pressed', !historyMode && btn.dataset.view === view));
  if (historyMode) return historyPage();
  table(['Téléphone','Localisation','Quantité','État','']);
  for (const r of { all:data,empty,high }[view]) {
    const actions = cell('');
    for (const [key,text] of Object.entries(kinds)) {
      const btn = document.createElement('button');
      btn.textContent = text;
      btn.disabled = key === 'OUT' && !r.quantity;
      btn.onclick = () => openMovement(r,key);
      actions.append(btn);
    }
    const product = cell(label(r.product));
    product.title = r.product.sku;
    line([product,cell(r.location),cell(number(r.quantity)),!r.quantity ? cell('Rupture','out') :
      r.quantity >= threshold ? cell('Stock élevé','in') : cell('Disponible'),actions]);
  }
  if (!$('rows').children.length) $('none').textContent = rows.length ? 'Aucun stock pour ce filtre.' : 'Ajoutez un téléphone dans le catalogue.';
}
async function load() {
  try {
    rows = (await api('')).rows;
    const sites = [...new Set(rows.map(r => r.location))].sort();
    options($('site'),[['','Toutes les localisations'],...sites.map(s => [s,s])],$('site').value);
    $('new').disabled = !rows.length;
    render();
  } catch(error) { $('notice').textContent = error.message; }
}
const source = () => rows.find(r => r.id === Number($('source').value));
function calculate() {
  const row = source();
  const kind = $('kind').value;
  const amount = $('amount').valueAsNumber || 0;
  const before = row?.quantity || 0;
  const after = kind === 'ADJUST' ? amount : before + (kind === 'IN' ? amount : -amount);
  $('place').hidden = !!row;
  $('location').required = !row;
  $('unit').textContent = kind === 'ADJUST' ? 'Quantité finale' : 'Quantité';
  $('amount').min = kind === 'ADJUST' ? 0 : 1;
  $('result').textContent = before + ' → ' + after + ' unités';
  $('amount').setCustomValidity(after < 0 ? 'Stock insuffisant.' : after === before ? 'Quantité inchangée.' : '');
}
function sites(selected) {
  const values = rows.filter(r => r.product_id === Number($('product').value)).map(r => [r.id,r.location]);
  if ($('kind').value === 'IN') values.push(['','＋ Autre localisation']);
  options($('source'),values,selected);
  calculate();
}
function openMovement(row, kind) {
  $('movement').reset();
  $('error').textContent = '';
  const products = new Map(rows.map(r => [r.product_id,label(r.product) + ' · #' + r.product_id]));
  options($('product'),[...products],String(row.product_id));
  $('kind').value = kind;
  sites(String(row.id));
  $('modal').showModal();
}
$('movement').onsubmit = async event => {
  event.preventDefault();
  const row = source();
  $('save').disabled = true;
  try {
    await api('/movements',{method:'POST',headers:{'X-Proconnect':'stock','Content-Type':'application/json'},
      body:JSON.stringify({ product_id:Number($('product').value),stock_id:row?.id ?? null, expected:row?.quantity ?? 0,
        location:$('location').value,kind:$('kind').value,amount:$('amount').valueAsNumber,reason:$('reason').value })});
    $('modal').close();
    await load();
    $('notice').textContent = 'Mouvement enregistré. ' + $('notice').textContent;
  } catch(error) { $('error').textContent = error.message; }
  finally { $('save').disabled = false; }
};
$('new').onclick = () => openMovement(filtered()[0] || rows[0],'IN');
$('product').onchange = () => sites();
$('kind').onchange = () => sites($('source').value);
$('source').onchange = $('amount').oninput = calculate;
$('cancel').onclick = () => $('modal').close();
$('log').onclick = () => { historyMode = true; render(); };
$('list').onclick = () => { historyMode = false; view = 'all'; render(); };
$('more').onclick = () => historyPage(true);
$('site').onchange = $('type').onchange = render;
$('search').oninput = () => { clearTimeout(timer); timer = setTimeout(render,180); };
$('refresh').onclick = load;
$('threshold').onchange = () => {
  if (!$('threshold').value || !$('threshold').checkValidity()) $('threshold').value = 20;
  localStorage.setItem('pc.threshold',$('threshold').value);
  render();
};
document.querySelectorAll('[data-view]').forEach(btn => btn.onclick = () => {
  historyMode = false;
  view = btn.dataset.view;
  render();
});
load();

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !document.querySelector('dialog[open]')) load();
});
