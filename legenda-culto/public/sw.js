// Liga o isolamento da página (COOP/COEP) para a transcrição usar vários núcleos
// do processador. A hospedagem estática não deixa definir esses cabeçalhos.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (e) => {
  if (new URL(e.request.url).origin !== self.location.origin || e.request.headers.has('range')) return
  e.respondWith(
    fetch(e.request).then((r) => {
      const headers = new Headers(r.headers)
      headers.set('Cross-Origin-Opener-Policy', 'same-origin')
      headers.set('Cross-Origin-Embedder-Policy', 'require-corp')
      const semCorpo = [101, 204, 205, 304].includes(r.status)
      return new Response(semCorpo ? null : r.body, { status: r.status, statusText: r.statusText, headers })
    }),
  )
})
