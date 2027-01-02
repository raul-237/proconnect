'use strict';
const $ = id => document.getElementById(id);
const form = $('phone');
const labels = { storage:'Stockage', ram:'Mémoire RAM', screen:'Écran', battery:'Batterie',
  camera:'Appareil photo', processor:'Processeur', color:'Couleur' };
const states = { NEW:'Neuf', USED:'Occasion', REFURBISHED:'Reconditionné' };
let products = [], admin = false, current = null, pending = [], removed = [];

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function button(text, action, className) {
  const node = element('button', text, className);
  node.type = 'button';
  node.onclick = action;
  return node;
}
function media(item, controls = true) {
  const node = element(item.kind === 'VIDEO' ? 'video' : 'img');
  node.src = item.url;
  if (node.tagName === 'VIDEO') {
    node.controls = controls;
    node.preload = 'metadata';
    node.playsInline = true;
  } else {
    node.loading = 'lazy';
    node.alt = 'Photo du téléphone';
  }
  return node;
}
async function request(url, options) {
  const response = await fetch(url, options);
  if (response.status === 401) location.replace('/');
  const result = await response.json();
  if (!response.ok) throw Error(result.message);
  return result;
}
function summary(p) {
  const quantity = p.stocks.reduce((total, s) => total + s.quantity, 0);
  const box = element('div', null, 'body');
  box.append(element('span', p.published ? 'Publiée' : 'Désactivée', 'tag' + (p.published ? ' live' : '')),
    element('h3', [p.brand,p.name].filter(Boolean).join(' ')),
    element('p', [states[p.condition], p.specifications.storage, p.specifications.color].filter(Boolean).join(' · ')),
    element('p', (p.stocks.length > 1 ? p.stocks.length + ' sites' : p.stocks[0]?.location || '') + ' · ' + (quantity ? quantity + ' en stock' : 'Rupture de stock')),
    element('p', Number(p.price).toLocaleString('fr-FR') + ' FCFA' + (p.negotiable ? ' · Négociable' : ''), 'price'));
  return box;
}
function detail(p) {
  $('detail').querySelector('h2').textContent = 'Fiche du téléphone';
  $('info').replaceChildren(summary(p), element('p', p.warranty_months ? 'Garantie de ' + p.warranty_months + ' mois' : 'Sans garantie'));
  if (p.stocks.length > 1) for (const s of p.stocks) $('info').append(element('p', s.location + ' · ' + s.quantity + ' en stock'));
  for (const [key, label] of Object.entries(labels)) {
    if (p.specifications[key]) $('info').append(element('p',label + ' : ' + p.specifications[key]));
  }
  $('info').append(element('p', p.specifications.notes), ...p.product_images.map(item => media(item)));
  $('detail').showModal();
}
function render() {
  const term = $('search').value.toLowerCase().trim();
  const filter = $('filter').value;
  const visible = products.filter(p =>
    [p.brand,p.name,...p.stocks.map(s => s.location)].join(' ').toLowerCase().includes(term) &&
    (!filter || { live:p.published, off:!p.published, empty:!p.stocks.some(s => s.quantity) }[filter]));
  $('count').textContent = visible.length;
  $('grid').replaceChildren();
  if (!visible.length) $('grid').append(element('p',products.length ? 'Aucun résultat pour cette recherche.' :
    admin ? 'Ajoutez votre premier téléphone pour commencer.' : 'Aucun téléphone disponible actuellement.'));
  for (const p of visible) {
    const card = element('article');
    const cover = button(null, () => detail(p));
    cover.setAttribute('aria-label','Voir ' + p.name);
    const item = p.product_images.find(i => i.kind === 'PHOTO') || p.product_images[0];
    cover.append(item ? media(item,false) : element('span',(p.brand || p.name).slice(0,2).toUpperCase()));
    const actions = element('div', null, 'actions');
    actions.append(button('Détails', () => detail(p)));
    const available = p.stocks.find(s => s.quantity > 0);
    if (available && p.published) actions.append(button('Commander', () => location.assign('/orders?stock=' + available.id), 'gold'));
    if (admin) actions.append(button('Modifier', () => edit(p)),
      button(p.published ? 'Désactiver' : 'Activer', () => change(p,'PATCH')),
      button('Supprimer', () => change(p,'DELETE'), 'danger'));
    card.append(cover,summary(p),actions);
    $('grid').append(card);
  }
}
async function load(message = '') {
  try {
    const result = await request('/api/products');
    products = result.products;
    admin = result.admin;
    $('financeLink').hidden = $('barterLink').hidden = $('salesLink').hidden = $('dashboardLink').hidden = $('stockLink').hidden = $('add').hidden = $('filter').hidden = !admin;
    $('status').textContent = message;
    render();
  } catch (error) { $('status').textContent = error.message; }
}
async function change(p, method, body) {
  if (method === 'DELETE' && !confirm('Supprimer « ' + p.name + ' » du catalogue ? Cette action est définitive.')) return;
  try {
    const headers = { 'X-Proconnect':'products' };
    if (p) headers['If-Match'] = String(p.revision);
    await request('/api/products' + (p ? '/' + p.id : ''), { method, headers, body });
    if (body) {
      $('editor').close();
      $('filter').value = $('search').value = '';
    }
    await load({ POST:'Téléphone ajouté.', PUT:'Modifications enregistrées.', DELETE:'Annonce supprimée.',
      PATCH:p?.published ? 'Annonce désactivée.' : 'Annonce publiée.' }[method]);
  } catch (error) { $(body ? 'error' : 'status').textContent = error.message; }
}
for (const [name, text] of Object.entries(labels)) {
  const label = element('label',text);
  const input = element('input');
  input.name = name;
  input.maxLength = 100;
  label.append(input);
  $('specs').append(label);
}
function preview() {
  $('preview').replaceChildren();
  for (const item of [...(current?.product_images || []), ...pending]) {
    if (removed.includes(item.id)) continue;
    const box = element('div');
    box.append(media(item),button('Retirer', () => {
      if (item.id) removed.push(item.id);
      else {
        pending.splice(pending.indexOf(item),1);
        URL.revokeObjectURL(item.url);
      }
      preview();
    }));
    $('preview').append(box);
  }
}
$('files').onchange = event => {
  for (const file of event.target.files) {
    const video = file.type.startsWith('video/');
    if (file.size > (video ? 50 : 8) * 1024 ** 2 ||
        (current?.product_images.length || 0) - removed.length + pending.length >= 12) {
      $('error').textContent = 'Fichier non ajouté. Vérifiez la taille et le nombre de fichiers.';
      break;
    }
    pending.push({ file, kind:video ? 'VIDEO' : 'PHOTO', url:URL.createObjectURL(file) });
  }
  event.target.value = '';
  preview();
};
function edit(p) {
  current = p;
  pending = [];
  removed = [];
  form.reset();
  const multi = p?.stocks.length > 1;
  $('multiple').hidden = !multi;
  for (const field of ['quantity','location']) form.elements[field].closest('label').hidden = multi;
  $('error').textContent = '';
  $('title').textContent = p ? 'Modifier le téléphone' : 'Ajouter un téléphone';
  if (p) {
    const values = { ...p, ...p.specifications, ...p.stocks[0] };
    for (const input of form.elements) {
      if (!input.name) continue;
      if (input.type === 'checkbox') input.checked = values[input.name];
      else input.value = values[input.name] ?? '';
    }
  }
  preview();
  $('editor').showModal();
  $('editor').scrollTop = 0;
}
form.onsubmit = async event => {
  event.preventDefault();
  if ($('save').disabled) return;
  const body = new FormData(form);
  if (current) body.set('previousQuantity', current.stocks[0]?.quantity);
  for (const id of removed) body.append('remove',id);
  for (const { file } of pending) body.append('media',file);
  $('save').disabled = true;
  $('error').textContent = 'Enregistrement…';
  await change(current, current ? 'PUT' : 'POST', body);
  $('save').disabled = false;
};
$('editor').onclose = () => {
  pending.forEach(item => URL.revokeObjectURL(item.url));
  $('preview').replaceChildren();
};
$('detail').onclose = () => $('info').replaceChildren();
document.querySelectorAll('[data-close]').forEach(btn => btn.onclick = () => btn.closest('dialog').close());
$('search').oninput = $('filter').onchange = render;
$('add').onclick = () => edit(null);
$('reload').onclick = () => load();
$('exit').onclick = async () => {
  try {
    await request('/api/auth/logout', { method:'POST', headers:{'Content-Type':'application/json'}, body:'{}' });
    location.replace('/');
  } catch (error) { $('status').textContent = error.message; }
};
request('/api/auth/session').then(({ user }) => {
  if (!user) return location.replace('/');
  window.offerProConnect?.();
  $('account').textContent = user.name;
  return load();
}).catch(error => { $('status').textContent = error.message; });

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !document.querySelector('dialog[open]')) load();
});
