import React from 'react';
import { createRoot } from 'react-dom/client';
import Sidebar from './sidebar';
async function mount() {
  const response = await fetch('/api/auth/session');
  if (!response.ok) return;
  const { user } = await response.json();
  if (user?.role !== 'ADMIN') return;
  const root = document.createElement('div');
  document.body.prepend(root);
  document.body.classList.add('pc-module');
  createRoot(root).render(<Sidebar name={user.name} />);
}
mount().catch((error) => console.error('Navigation indisponible', error));
