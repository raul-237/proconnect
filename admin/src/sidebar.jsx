import React, { useState, useEffect } from 'react';
import logo from './assets/proconnect-plus.jpeg';
import './sidebar.css';

const routes = [
  ['dashboard', 'Tableau de bord', '\ue871'],
  ['products', 'Produits', '\ue32c'],
  ['stock', 'Stocks', '\ue179'],
  ['orders', 'Commandes', '\ue8cb'],
  ['sales', 'Ventes', '\ue24b'],
  ['barter', 'Troc', '\ue8d4'],
  ['finance', 'Finances', '\ue850'],
];
function Item({ label, icon, href, onClick }) {
  const Tag = href ? 'a' : 'button';
  return (
    <li className="nav_item">
      <Tag
        className="nav_link"
        href={href}
        onClick={onClick}
        aria-label={label}
        aria-current={href === location.pathname ? 'page' : undefined}
      >
        <span aria-hidden="true" className="pc-symbol">
          {icon}
        </span>
        <span className="nav_label">{label}</span>
      </Tag>
      <span aria-hidden="true" className="nav_tooltip">
        {label}
      </span>
    </li>
  );
}
export default function Sidebar({ name }) {
  const [collapsed, collapse] = useState(() => localStorage.getItem('pc.sidebar') === 'compact');
  const [open, toggle] = useState(false);
  useEffect(() => {
    const escape = (e) => {
      if (e.key === 'Escape') toggle(false);
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, []);
  async function logout() {
    try {
      const response = await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      if (!response.ok) throw Error();
      location.replace('/');
    } catch {
      window.alert('Déconnexion impossible. Réessayez.');
    }
  }
  return (
    <>
      <button
        className="pc-menu pc-symbol"
        aria-expanded={open}
        aria-label="Menu"
        onClick={() => toggle(true)}
      >
        &#xe5d2;
      </button>
      {open && <button className="pc-veil" aria-label="Fermer" onClick={() => toggle(false)} />}
      <aside className={'sidebar' + (collapsed ? ' collapsed' : '') + (open ? ' open' : '')}>
        <div className="sidebar_header">
          <a className="header_logo" href="/dashboard">
            <img src={logo} alt="ProConnect+" />
          </a>
          <button
            className="toggler sidebar-toggler"
            aria-label={open ? 'Fermer le menu' : collapsed ? 'Déplier le menu' : 'Réduire le menu'}
            aria-expanded={open || !collapsed}
            onClick={() => {
              if (open) {
                toggle(false);
                return;
              }
              localStorage.setItem('pc.sidebar', collapsed ? 'full' : 'compact');
              collapse(!collapsed);
            }}
          >
            <span aria-hidden="true" className="pc-symbol">
              &#xe5cb;
            </span>
          </button>
        </div>
        <div role="navigation" aria-label="Administration" className="sidebar_nav">
          <ul className="nav_list primary_nav">
            {routes.map(([path, label, icon]) => (
              <Item key={path} href={'/' + path} icon={icon} label={label} />
            ))}
          </ul>
          <ul className="nav_list secondary_nav">
            <li className="nav_item">
              <div className="nav_link identity" tabIndex={0}>
                <span aria-hidden="true" className="pc-symbol">
                  &#xe853;
                </span>
                <span className="nav_label">{name || 'Administrateur'}</span>
              </div>
              <span className="nav_tooltip">{name || 'Administrateur'}</span>
            </li>
            <Item label="Déconnexion" icon="&#xe9ba;" onClick={logout} />
          </ul>
        </div>
      </aside>
    </>
  );
}
