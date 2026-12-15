// Service worker do FIBRALTEX (PWA).
//
// Estratégia: stale-while-revalidate para GET same-origin do app shell
// (index.html, assets com hash do Vite, ícones, manifest). Isso deixa o
// app instalável e rápido em revisitas, sem servir versão velha por
// muito tempo: a resposta vem do cache e o cache é atualizado em segundo
// plano.
//
// NUNCA cacheia:
// - /api/* (dados do cliente, sempre rede);
// - requisições de autenticação ou qualquer coisa cross-origin
//   (Supabase fica fora por ser outro domínio);
// - métodos diferentes de GET.

const CACHE_NAME = 'fbraltex-shell-v2';
const APP_SHELL = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Só same-origin: Supabase (auth/dados) e qualquer outro domínio vão
  // direto para a rede, sem passar pelo cache.
  if (url.origin !== self.location.origin) return;
  // API nunca é cacheada.
  if (url.pathname.startsWith('/api/')) return;

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(request);
      const network = fetch(request)
        .then((response) => {
          if (response.ok) {
            cache.put(request, response.clone());
          }
          return response;
        })
        .catch(() => cached);
      // Navegação (abrir o app): rede primeiro para pegar a versão nova
      // do index; se estiver offline, cai para o shell em cache.
      if (request.mode === 'navigate') {
        const response = await network;
        return response || cache.match('/index.html');
      }
      // Assets (JS/CSS com hash, ícones): cache primeiro, atualiza atrás.
      return cached || network;
    }),
  );
});
