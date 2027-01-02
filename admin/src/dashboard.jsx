import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Smartphone,
  Boxes,
  ShoppingBag,
  Wallet,
  ChartNoAxesCombined,
  RefreshCw,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  CalendarDays,
} from './icons';
import Sidebar from './sidebar';
import '@fontsource-variable/plus-jakarta-sans/index.css';
import './dashboard.css';

const cards = [
  ['revenue', 'Chiffre d’affaires', 'finance', ChartNoAxesCombined, 'Après remboursements commerciaux'],
  ['saleCount', 'Ventes du mois', 'sales', ShoppingBag, 'Ventes confirmées'],
  ['orders', 'Commandes', 'orders', ShoppingBag, 'Créées dans le mois'],
  ['products', 'Produits disponibles', 'stock', Smartphone, 'Références en stock aujourd’hui'],
  ['balance', 'Solde de caisse', 'finance', Wallet, 'Solde actuel · tous moyens de paiement'],
  ['expenses', 'Dépenses', 'finance', Wallet, 'Dépenses du mois'],
];
const statuses = {
  EN_ATTENTE: 'En attente',
  CONFIRMEE: 'Confirmée',
  EN_PREPARATION: 'En préparation',
  EN_LIVRAISON: 'En livraison',
  LIVREE: 'Livrée',
  ANNULEE: 'Annulée',
};
const number = (n) => Number(n).toLocaleString('fr-FR');
const date = (value, options) =>
  new Date(value).toLocaleDateString('fr-FR', { timeZone: 'Africa/Douala', ...options });
function shift(month, n) {
  const d = new Date(month + '-01T00:00:00Z');
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
}
function Chart({ data }) {
  const [hover, setHover] = useState(null);
  const max = Math.max(...data.daily.map(Number));
  const peak = data.daily.findIndex((v) => Number(v) === max);
  const index = hover ?? peak;
  const label = (i) =>
    date(data.month + '-' + String(i + 1).padStart(2, '0'), { day: 'numeric', month: 'long' }) +
    ' · ' +
    number(data.daily[i]) +
    ' FCFA';
  return (
    <section className="chart">
      <header>
        <h2>Analyse des ventes</h2>
        <span className="legend">Ventes brutes par jour</span>
      </header>
      {max > 0 ? (
        <>
          <p aria-live="polite">
            {hover === null ? 'Meilleure journée · ' : ''}
            {label(index)}
          </p>
          <div className="plot" onMouseLeave={() => setHover(null)}>
            <div className="axis">
              {[1, 0.75, 0.5, 0.25, 0].map((k) => (
                <span key={k}>
                  {Intl.NumberFormat('fr-FR', { notation: 'compact' }).format(max * k)}
                </span>
              ))}
            </div>
            <div className="bars">
              {data.daily.map((value, i) => (
                <button
                  key={i}
                  aria-label={label(i)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                  onMouseEnter={() => setHover(i)}
                  onClick={() => setHover(i)}
                >
                  <i
                    className={i === index ? 'highlight' : ''}
                    style={{ height: (Number(value) / max) * 100 + '%' }}
                  />
                  <small>{i % 5 === 0 ? i + 1 : ''}</small>
                </button>
              ))}
            </div>
          </div>
        </>
      ) : (
        <div className="empty">
          <ChartNoAxesCombined size={38} />
          <b>Aucune vente confirmée ce mois-ci</b>
          <a href="/sales">Accéder aux ventes →</a>
        </div>
      )}
    </section>
  );
}
function ProductList({ title, items, caption, empty, stock = false, warning = false }) {
  const [expanded, expand] = useState(false);
  return (
    <section className={'ranking' + (warning && items.length ? ' warning' : '')}>
      <header>
        <h2>{title}</h2>
        {stock && <strong>{items.length}</strong>}
      </header>
      <p>{caption}</p>
      {!items.length && <div className="blank">{empty}</div>}
      {(expanded ? items : items.slice(0, 5)).map(({ id, product, location, quantity }) => (
        <div className="rank" key={id ?? product.id}>
          <div>
            <b>{[product.brand, product.name].filter(Boolean).join(' ')}</b>
            <p>
              {product.sku}
              {stock ? ' · ' + location : ''}
            </p>
          </div>
          <strong>{number(quantity)} u.</strong>
          {!warning && (
            <meter
              aria-label={'Quantité de ' + product.name}
              min="0"
              max={items[0].quantity}
              value={quantity}
            />
          )}
        </div>
      ))}
      {items.length > 5 && (
        <button aria-expanded={expanded} onClick={() => expand(!expanded)}>
          {expanded ? 'Réduire' : 'Voir les ' + items.length + ' emplacements'}
        </button>
      )}
      {stock && <a href="/stock">Gérer les stocks →</a>}
    </section>
  );
}
function App() {
  const [month, setMonth] = useState('');
  const [reload, refresh] = useState(0);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    setData(null);
    const timer = setTimeout(() => controller.abort('timeout'), 15000);
    (async () => {
      try {
        const params = new URLSearchParams();
        if (month) params.set('month', month);
        const threshold = Number(localStorage.getItem('pc.threshold'));
        if (Number.isInteger(threshold) && threshold >= 1 && threshold <= 1000000)
          params.set('threshold', String(threshold));
        const response = await fetch('/api/dashboard?' + params, {
          signal: controller.signal,
        });
        if (response.status === 401) return location.replace('/');
        const body = await response.json();
        if (!response.ok) throw Error(body.message);
        if (!controller.signal.aborted) {
          setData(body);
          window.offerProConnect?.();
        }
      } catch (e) {
        if (controller.signal.reason !== 'dispose')
          setError(controller.signal.aborted ? 'Délai dépassé.' : e.message);
      } finally {
        clearTimeout(timer);
      }
    })();
    return () => {
      clearTimeout(timer);
      controller.abort('dispose');
    };
  }, [month, reload]);
  useEffect(() => {
    const resume = () => {
      if (!document.hidden) refresh((n) => n + 1);
    };
    document.addEventListener('visibilitychange', resume);
    return () => document.removeEventListener('visibilitychange', resume);
  }, []);
  return (
    <>
      <Sidebar name={data?.name} />
      <main>
        <header>
          <div className="heading">
            <div>
              <div className="eyebrow">PROCONNECT+ ADMIN</div>
              <h1>Tableau de bord</h1>
            </div>
          </div>
          <div className="actions">
            {data && (
              <div className="month">
                <button
                  aria-label="Mois précédent"
                  disabled={data.month === '2000-01'}
                  onClick={() => setMonth(shift(data.month, -1))}
                >
                  <ChevronLeft />
                </button>
                <CalendarDays />
                {date(data.month + '-01', { month: 'long', year: 'numeric' })}
                <button
                  aria-label="Mois suivant"
                  disabled={data.month === data.today.slice(0, 7)}
                  onClick={() => setMonth(shift(data.month, 1))}
                >
                  <ChevronRight />
                </button>
              </div>
            )}
            <button title="Actualiser" aria-label="Actualiser" onClick={() => refresh((n) => n + 1)}>
              <RefreshCw />
            </button>
          </div>
        </header>
        {error ? (
          <section role="alert">
            {error} <a href="/products">Retour au catalogue</a>
          </section>
        ) : !data ? (
          <p role="status">Chargement des indicateurs…</p>
        ) : (
          <>
            <div className="cards">
              {cards.map(([key, label, path, Icon, hint]) => (
                <a key={key} href={'/' + path}>
                  <header>
                    <span>
                      <Icon />
                    </span>
                    <ArrowUpRight />
                  </header>
                  <h3>{label}</h3>
                  <strong>
                    {number(data[key])}
                    {['revenue', 'expenses', 'balance'].includes(key) && <small> FCFA</small>}
                  </strong>
                  <p>
                    {key === 'saleCount' ? 'Confirmées · ' + number(data.gross) + ' FCFA bruts' : hint}
                  </p>
                </a>
              ))}
            </div>
            {data.outages.length > 0 && (
              <a className="alert" href="#ruptures">
                <Boxes />
                Ruptures par emplacement · {data.outages.length} <span>Consulter ↓</span>
              </a>
            )}
            <div className="details">
              <Chart key={data.month} data={data} />
              <section>
                <header>
                  <h2>Dernières commandes</h2>
                  <a href="/orders">Voir tout →</a>
                </header>
                {data.recent.length ? (
                  data.recent.map((row) => (
                    <a className="order" key={row.reference} href="/orders">
                      <div>
                        <b>{row.reference}</b>
                        <p>{date(row.created_at, { day: 'numeric', month: 'long' })}</p>
                      </div>
                      <span className={row.status}>{statuses[row.status] || row.status}</span>
                    </a>
                  ))
                ) : (
                  <div className="empty">
                    <ShoppingBag size={36} />
                    Aucune commande ce mois-ci
                  </div>
                )}
              </section>
            </div>
            <div className="rankings" id="ruptures" key={data.month}>
              <ProductList
                title="Produits les plus vendus"
                caption="Top 5 du mois en unités vendues"
                items={data.top}
                empty="Aucun produit vendu ce mois-ci."
              />
              <ProductList
                title="Alertes de rupture"
                caption="Stock actuel par emplacement"
                items={data.outages}
                empty="Aucune rupture de stock."
                stock
                warning
              />
              <ProductList
                title="Stocks élevés"
                caption={'Dès ' + number(data.threshold) + ' unités par emplacement aujourd’hui'}
                items={data.highStock}
                stock
                empty="Aucun stock élevé."
              />
            </div>
          </>
        )}
      </main>
    </>
  );
}
createRoot(document.getElementById('root')).render(<App />);
