// 로그인 화면에 필요한 파일만 둔다. 늘 새 파일을 먼저 받고, 인터넷이 없을 때만 둔 것을 쓴다. 기록과 체크리스트 코드는 두지 않는다
const BOX = 'kp-shell';
// 처음 열 때는 도우미보다 화면이 먼저 받아지므로, 설치할 때 로그인 화면 파일을 직접 받아 둔다
const SHELL = ['./', 'shell.css?v=3', 'font/font.css', 'config.js', 'kp.js?v=2', 'pledge.js', 'shell.js?v=4', 'manifest.webmanifest', 'icon-192.png', 'logo.png', 'lib/react.production.min.js', 'lib/react-dom.production.min.js'];
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(BOX).then((c) => c.addAll(SHELL))); });
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || /\/(setup|app\/)/.test(u.pathname)) return;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(BOX).then((c) => c.put(e.request, copy))); }
    return r;
  }).catch(async () => (await caches.match(e.request)) || Response.error()));
});
