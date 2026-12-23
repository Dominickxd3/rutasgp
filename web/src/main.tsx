import React from 'react';
import ReactDOM from 'react-dom/client';
import { PrimeReactProvider } from 'primereact/api';

import 'primereact/resources/themes/lara-light-blue/theme.css';
import 'primeicons/primeicons.css';
import './estilos/main.scss';

import App from './App';

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('No se encontró el elemento #root para montar la aplicación.');
}

// Tras publicar una versión nueva, una página abierta puede pedir un archivo que ya no existe:
// se recarga una vez para tomar la versión actual.
window.addEventListener('vite:preloadError', (event) => {
  const last = Number(sessionStorage.getItem('rutas.recarga') ?? 0);
  if (Date.now() - last < 60_000) return;
  event.preventDefault();
  sessionStorage.setItem('rutas.recarga', String(Date.now()));
  window.location.reload();
});

// Aplicación instalable: solo muestra un aviso propio cuando no hay conexión, no guarda datos ni versiones
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => undefined); });
}

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <PrimeReactProvider value={{ ripple: true }}>
      <App />
    </PrimeReactProvider>
  </React.StrictMode>,
);
