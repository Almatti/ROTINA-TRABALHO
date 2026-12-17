import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/plus-jakarta-sans';
import './styles/app.css';
import { App } from './app/App';
import { startAutoSync } from './sync/auto';

document.documentElement.dataset.theme = localStorage.getItem('pdv.theme') || (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Instalação como app e funcionamento sem internet (somente na versão publicada).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  // Quando sai uma versão nova, ela assume e a página recarrega sozinha (uma vez).
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloaded) return;
    reloaded = true;
    location.reload();
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        void reg.update();
        setInterval(() => void reg.update(), 30 * 60_000);
      })
      .catch(() => undefined);
  });
}

// Sincronização com a nuvem (só age se este aparelho estiver ligado a uma loja).
void startAutoSync().catch(() => undefined);
