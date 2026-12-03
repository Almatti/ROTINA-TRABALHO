import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { initStore, loadSeed } from './data/store';
import { seedData } from './data/seed';
import './styles.css';

const root = ReactDOM.createRoot(document.getElementById('root')!);

initStore()
  .then(async (isNew) => {
    if (isNew) await loadSeed(seedData());
    if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
    root.render(
      <React.StrictMode>
        <App />
      </React.StrictMode>,
    );
  })
  .catch((e) => {
    root.render(
      <div style={{ padding: 24, fontFamily: 'sans-serif' }}>
        <h1>Não foi possível abrir o armazenamento do navegador</h1>
        <p>Se estiver em aba anônima, abra em uma aba normal. Detalhe: {String(e)}</p>
      </div>,
    );
  });
