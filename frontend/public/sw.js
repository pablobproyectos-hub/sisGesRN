// Service worker mínimo: hace la app instalable y muestra un aviso sin conexión.
// No guarda la app ni los datos en caché: el stock tiene que estar siempre al día.
const SIN_CONEXION = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Sin conexión</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f4f1ea;color:#16150f;font-family:system-ui,sans-serif;text-align:center;padding:24px}button{background:#16150f;color:#f4f1ea;border:0;border-radius:10px;padding:12px 20px;font-size:1rem}</style></head>
<body><main><h1>Sin conexión</h1><p>Revisá internet y volvé a intentar.</p><button onclick="location.reload()">Reintentar</button></main></body></html>`;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return;
  event.respondWith(fetch(event.request).catch(() => new Response(SIN_CONEXION, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })));
});
