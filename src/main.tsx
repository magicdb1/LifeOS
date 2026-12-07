import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import { migrateFromV1 } from './lib/migrate';
import { initSync } from './lib/sync';
import './index.css';

registerSW({ immediate: true });
navigator.storage?.persist?.().catch(() => {});
migrateFromV1()
  .catch((e) => console.error('Migration fehlgeschlagen', e))
  .finally(() => initSync());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
