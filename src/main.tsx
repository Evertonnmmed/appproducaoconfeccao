import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// PWA: o Chrome dispara beforeinstallprompt uma única vez, geralmente
// antes do login. Captura já na abertura e guarda para o botão
// "Instalar app" (que só monta depois, na tela de login/sidebar) usar.
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  (window as any).__fbraltexInstallPrompt = event;
  window.dispatchEvent(new Event('fbraltex-install-available'));
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// PWA: registra o service worker só em produção (em dev ele atrapalharia
// o hot-reload com cache). O SW cacheia apenas o app shell — nunca /api/
// nem autenticação (ver public/sw.js).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  // Quando um service worker novo assume (deploy novo), recarrega uma vez
  // para não ficar preso numa versão antiga do app.
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return;
    reloading = true;
    window.location.reload();
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((error) => {
      console.error('Falha ao registrar o service worker:', error);
    });
  });
}
