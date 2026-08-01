// Service Worker da ficha do Tabula Rasa.
// Estratégia "stale-while-revalidate": serve do cache instantaneamente
// (funciona offline) e, em paralelo, busca na rede pra manter o cache
// atualizado da próxima vez — sem travar a pessoa esperando internet.
//
// IMPORTANTE: sempre que publicar uma nova versão da ficha, aumente o
// número do CACHE_NAME abaixo (ex.: 'v2', 'v3'...). Isso invalida o cache
// antigo e garante que todo mundo receba a atualização.
const CACHE_NAME = 'tabula-rasa-v253';

const ASSETS = [
  './',
  './index.html',
  './ficha.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
];

// Página servida quando alguém navega offline pra um endereço que não está
// no cache (ex.: ficha.html?algo=1, ou um link com hash que nunca foi
// visitado). Sem isso o navegador mostra a tela de "sem internet".
const FALLBACK_NAVEGACAO = './ficha.html';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      // cache: 'reload' força buscar da rede em vez de aceitar o que estiver
      // no cache HTTP do navegador. Sem isso, subir o CACHE_NAME pode acabar
      // "atualizando" o cache com a MESMA versão antiga do arquivo, e a
      // pessoa continua sem receber a mudança.
      .then((cache) => cache.addAll(ASSETS.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  // Só cuida dos arquivos do próprio app. Sem esta checagem, QUALQUER GET
  // pra outro domínio seria interceptado e guardado no cache do app — o
  // comentário aqui já dizia que isso não acontecia, mas o código não fazia
  // a verificação de fato.
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(event.request);

      const networkFetch = fetch(event.request)
        .then((response) => {
          if (response && response.status === 200) {
            cache.put(event.request, response.clone());
          }
          return response;
        })
        .catch(() => null); // sem internet — resolvido abaixo

      if (cached) {
        // Revalida em segundo plano, mas não deixa a promessa "solta":
        // sem o catch, uma falha de rede vira unhandled rejection no console.
        networkFetch.catch(() => {});
        return cached;
      }

      const resposta = await networkFetch;
      if (resposta) return resposta;

      // Offline e sem nada em cache pra este endereço exato. Se a pessoa
      // está NAVEGANDO, devolve o app; qualquer outra coisa vira 504 de
      // verdade em vez de um respondWith(undefined), que estoura como erro
      // de rede genérico e some com a tela inteira.
      if (event.request.mode === 'navigate') {
        const fallback = await cache.match(FALLBACK_NAVEGACAO);
        if (fallback) return fallback;
      }
      return new Response('Offline e sem cópia local deste arquivo.', {
        status: 504,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    })
  );
});
