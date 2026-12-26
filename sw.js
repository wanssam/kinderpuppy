// 로그인 화면에 필요한 파일만 둔다. 늘 새 파일을 먼저 받고, 인터넷이 없을 때만 둔 것을 쓴다. 기록과 체크리스트 코드는 두지 않는다
const BOX = 'kp-shell';
// 처음 열 때는 도우미보다 화면이 먼저 받아지므로, 설치할 때 로그인 화면 파일을 직접 받아 둔다
const SHELL = ['./', 'shell.css?v=3', 'font/font.css', 'config.js', 'kp.js?v=4', 'pledge.js', 'shell.js?v=5', 'manifest.webmanifest', 'icon-192.png', 'logo.png', 'lib/react.production.min.js', 'lib/react-dom.production.min.js'];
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
// 매너벨트 체크 알림과 한 시간 미입력 알림. 어느 것인지는 저장소에 물어본다. 이름은 넣지 않는다(잠금 화면에 보이기 때문). 앱을 보고 있으면 앱이 소리를 내므로 조용히 띄운다
const SAY = {
  belt: ['매너벨트 체크할 시간이에요', '앱을 열고 체크를 눌러 주세요. 체크할 때까지 3분마다 알려요.'],
  miss: ['입력이 빠진 아이가 있어요', '50분 넘게 빠져 있어요. 앱을 열고 입력해 주세요. 입력할 때까지 3분마다 알려요.'],
  idle: ['한 시간 넘게 입력이 없어요', '앱에 로그인해서 기록을 입력해 주세요.'],
  off: ['알림을 끈 선생님이 있어요', '관리자 모드의 "선생님별 확인"에서 누구인지 볼 수 있어요.'],
  any: ['킨더퍼피 알림', '앱을 열고 매너벨트 체크와 입력할 것을 확인해 주세요.']
};
const whyNow = async () => {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), 8000);
  try {
    const box = (await caches.match('config.js')) || (await fetch('config.js')), url = (await box.text()).match(/KP_SERVER\s*=\s*['"]([^'"]+)/)[1], sub = await self.registration.pushManager.getSubscription();
    const r = await (await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ op: 'bell', data: { url: sub.endpoint } }), credentials: 'omit', signal: stop.signal })).json();
    return r.data.kinds;
  } catch (e) { return null; } finally { clearTimeout(t); }
};
const ringing = async () => {
  const kinds = await whyNow(), seen = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).some((c) => c.visibilityState === 'visible');
  const show = (k, quiet) => self.registration.showNotification(SAY[k][0], { body: SAY[k][1], tag: k, renotify: !quiet, silent: quiet, icon: 'icon-192.png', badge: 'icon-192.png', ...(quiet ? {} : { vibrate: [400, 200, 400, 200, 400] }) });
  // 두 알림이 함께 오면 먼저 온 쪽이 둘 다 보인다. 뒤에 온 쪽은 이미 보이는 것을 조용히 다시 둔다
  const had = kinds && !kinds.length ? (await self.registration.getNotifications()).map((n) => n.tag).find((k) => SAY[k]) : '';
  if (had) return show(had, true);
  for (const k of (kinds || []).filter((x) => SAY[x]).concat(kinds && kinds.length ? [] : ['any'])) await show(k, seen);
};
self.addEventListener('push', (e) => e.waitUntil(ringing()));
self.addEventListener('notificationclick', (e) => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((l) => (l[0] ? l[0].focus() : self.clients.openWindow('./')))); });
