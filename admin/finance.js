const $ = id => document.getElementById(id);
const labels = {payment:'Paiement',trade:'Complément de troc',expense:'Dépense',refund:'Remboursement'};
const titles = {payment:'Encaisser un paiement',expense:'Nouvelle dépense',refund:'Rembourser un paiement',cost:'Coût des articles vendus'};
const money = value => Number(value).toLocaleString('fr-FR',{maximumFractionDigits:2})+' FCFA';
const today = () => new Date(Date.now()+3600000).toISOString().slice(0,10);
const date = value => value.split('-').reverse().join('/');
const ref = value => value.slice(0,12);
const saleLabel = s => ref(s.reference)+' · '+s.customer;
let data,view='journal',type,key,request=0;
function node(tag,text,cls='') {
  const el = document.createElement(tag);
  el.textContent=text;
  el.className=cls;
  return el;
}
function options(select,items) {
  select.replaceChildren(...items.map(([value,text])=>new Option(text,value)));
}
async function api(body) {
  const params = new URLSearchParams({from:$('from').value,to:$('to').value});
  const response = await fetch('/api/finance?'+params,body ? {
    method:'POST',headers:{'X-Proconnect':'finance','Content-Type':'application/json'},body:JSON.stringify(body)
  } : {});
  if (response.status===401) location.replace('/');
  if (response.status===403) location.replace('/products');
  const result = await response.json();
  if (!response.ok) throw Error(result.message);
  return result;
}
function card(title,value,detail,cls='') {
  const box=node('article','');
  box.append(node('h3',title),node('b',value===null?'À compléter':money(value),cls),node('p',detail));
  return box;
}
function metrics() {
  const t=data.totals;
  $('metrics').replaceChildren(
    card('Chiffre d’affaires net',t.revenue,'Ventes brutes · '+money(t.gross)),
    card('Encaissements',t.receipts,'Dont troc · '+money(t.trade),'in'),
    card('Dépenses',t.expenses,'Remboursements exclus','out'),
    card('Bénéfice estimé',t.profit,t.missing ? t.missing+' vente(s) sans coût · Voir Ventes et coûts' : 'Coût des articles · '+money(t.costs),
      t.missing?'':Number(t.profit)<0?'out':'in'),
    card('Remboursements',t.refunds,'Dont commerciaux · '+money(t.returns)),
  );
  $('cash').replaceChildren(...[['Solde initial',t.opening],['Variation',t.net],['Solde de clôture',t.balance]]
    .map(([title,value])=>node('b',title+' · '+money(value))));
}
function line(values) {
  const tr=node('tr','');
  values.forEach((value,i)=>{
    const td=node('td','');
    td.dataset.label=$('head').querySelectorAll('th')[i].textContent;
    td.append(value);
    tr.append(td);
  });
  $('rows').append(tr);
}
function render() {
  const filter=$('filter').value;
  const head=node('tr','');
  const columns=view==='invoices' ? ['Date','Vente','Client','Montant','Reste à payer¹','Coût total'] :
    ['Date','Opération','Libellé','Moyen','Auteur','Montant'];
  head.append(...columns.map(c=>node('th',c)));
  $('head').replaceChildren(head);
  $('rows').replaceChildren();
  $('breakdown').replaceChildren();
  if (view==='invoices') {
    for (const sale of data.sales) {
      if ((filter==='missing' && sale.cost!==null) || (filter==='due' && !Number(sale.due))) continue;
      const add=node('button','Saisir le coût');
      add.onclick=()=>openEntry('cost',sale);
      line([date(sale.date),ref(sale.reference),sale.customer,money(sale.gross),money(sale.due),sale.cost===null?add:money(sale.cost)]);
    }
  } else {
    if (view==='charges') {
      for (const category of data.categories) {
        const entries=data.movements.filter(m=>m.type==='expense' && m.label===category);
        if (entries.length) $('breakdown').append(card(category,entries.reduce((n,m)=>n+Number(m.amount),0),entries.length+' opération(s)'));
      }
    }
    for (const m of data.movements) {
      if (view==='charges' ? m.type!=='expense' || (filter && filter!==m.label) : filter && filter!==m.type) continue;
      const text=node('span',m.type==='expense' ? m.label : ref(m.label));
      if (m.detail) text.append(node('p',m.type==='payment'||m.type==='trade'?ref(m.detail):m.detail));
      const positive=m.direction==='IN';
      line([date(m.date),labels[m.type],text,m.method || '—',m.actor,node('b',(positive?'+ ':'− ')+money(m.amount),positive?'in':'out')]);
    }
  }
  $('none').textContent=!$('rows').children.length?'Aucune opération pour ce filtre.':view==='invoices'?'¹ Solde actuel, acomptes et reprises déduits.':'';
}
function tab(next) {
  view=next;
  for (const id of ['journal','charges','invoices']) $(id).setAttribute('aria-pressed',id===view);
  const choices=view==='journal'?Object.entries(labels):view==='charges'?data.categories.map(c=>[c,c]):
    [['missing','Coût manquant'],['due','Reste à payer']];
  options($('filter'),[['','Tous'],...choices]);
  render();
}
async function load(message='') {
  const version=++request;
  try {
    const result=await api();
    if (version!==request) return;
    data=result;
    metrics();
    tab(view);
    $('notice').textContent=message;
  } catch(e) { $('notice').textContent=e.message; }
}
function limit() {
  const id=Number($('target').value);
  const available=type==='payment'?data.outstanding.find(s=>s.id===id)?.due:
    type==='refund'?data.refundable.find(p=>p.id===id)?.remaining:null;
  $('amount').max=available || '99999999999999';
  $('amount').value=available || '';
}
function openEntry(action,sale) {
  if (!data) return;
  type=action;
  const expense=type==='expense',cost=type==='cost',payment=type==='payment';
  const choices=expense?data.categories.map(c=>[c,c]):cost?[[sale.id,saleLabel(sale)]]:
    payment?data.outstanding.map(s=>[s.id,saleLabel(s)+' · '+money(s.due)]):
    data.refundable.map(p=>[p.id,date(p.date)+' · '+ref(p.label)+' · '+ref(p.reference)+' · '+money(p.remaining)]);
  if (!choices.length) {
    $('notice').textContent=payment?'Aucune vente à encaisser.':'Aucun paiement remboursable.';
    return;
  }
  key=crypto.randomUUID();
  $('entry').reset();
  $('error').textContent='';
  $('title').textContent=titles[type];
  $('targetName').textContent=expense?'Catégorie':type==='refund'?'Paiement initial':'Vente';
  options($('target'),choices);
  $('dateLabel').hidden=$('date').disabled=!expense;
  $('date').max=$('date').value=today();
  $('methodLabel').hidden=$('method').disabled=expense||cost;
  options($('method'),[['','Choisir'],...data.methods.map(m=>[m,m])]);
  $('amount').min=cost?'0':'1';
  $('noteLabel').hidden=cost||payment;
  $('noteName').textContent=expense?'Description facultative':'Motif obligatoire';
  $('note').required=type==='refund';
  $('hint').textContent={
    expense:'Dépense réglée, hors achats de stock. Vérifiez les informations avant validation.',
    payment:'Enregistrez uniquement un montant déjà reçu. Un paiement partiel est possible.',
    refund:'Remboursement déjà versé. Sur une vente, il réduit le chiffre d’affaires sans rouvrir la créance ni remettre le produit en stock.',
    cost:'Indiquez le coût d’achat total des unités vendues, hors charges. Cette saisie définitive ne génère aucun décaissement.'
  }[type];
  limit();
  $('editor').showModal();
}
$('entry').onsubmit=async e=>{
  e.preventDefault();
  const target=$('target').value;
  const body={type,request_id:key,amount:$('amount').valueAsNumber,method:$('method').value,note:$('note').value};
  if (type==='expense') Object.assign(body,{category:target,date:$('date').value});
  else if (type==='refund') body.payment_id=Number(target);
  else body.sale_id=Number(target);
  $('save').disabled=true;
  try {
    await api(body);
    $('editor').close();
    if (type==='expense') view='charges';
    else if (type!=='cost') view='journal';
    await load('Opération enregistrée.');
  } catch(e) { $('error').textContent=e.message; }
  finally { $('save').disabled=false; }
};
$('cancel').onclick=()=>$('editor').close();
$('target').onchange=limit;
$('dates').onsubmit=e=>{e.preventDefault();load();};
$('month').onclick=()=>{ $('from').value=today().slice(0,7)+'-01'; $('to').value=today(); load(); };
$('all').onclick=()=>{ $('dates').reset(); load(); };
$('reload').onclick=()=>load();
$('filter').onchange=render;
for (const id of ['payment','refund','expense']) $(id).onclick=()=>openEntry(id);
for (const id of ['journal','charges','invoices']) $(id).onclick=()=>{if(data)tab(id);};
load();

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !document.querySelector('dialog[open]')) load();
});
