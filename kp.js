// 킨더퍼피 앱: 체크리스트가 쓰는 저장, 로그인, 사진 기능을 충은 님 구글 계정의 저장소(server/Code.gs)에 이어 준다.
// 기록은 로그인하고 허가받은 사람만 받을 수 있다. 실제로 막는 것은 저장소 쪽이다.
(() => {
  const ADMIN = 'yce932', URL_ = window.KP_SERVER, FAST = 4000, SLOW = 12000;
  let me = '', token = '', key = '', gates = {};
  const fail = (code) => Object.assign(new Error(code), { code });
  const copy = (v) => JSON.parse(JSON.stringify(v));
  const post = async (op, data, ms = 30000) => {
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), ms), mine = token;
    let out;
    try {
      const res = await fetch(URL_, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ op, token: mine, data }), signal: stop.signal, credentials: 'omit' });
      out = await res.json();
    } catch (e) { throw fail('unavailable'); } finally { clearTimeout(t); }
    if (!out || !out.ok) { const code = (out && out.code) || 'server'; if (mine && mine === token && ['denied', 'stop', 'leave'].includes(code) && op === 'sync') kicked(code); throw fail(code); }
    return out.data;
  };

  // 저장과 읽기를 모아 한 번에 보내고, 몇 초마다 다른 기기에서 바뀐 것을 받아 온다
  let rev = 0, busy = false, timer = 0, queue = [], subs = [], calm = 0;
  const snap = (docs) => ({ docs: docs.map((d) => ({ id: d.p.split('/')[1], exists: true, data: () => copy(d.v) })), metadata: { fromCache: false } });
  const fits = (s, d) => d.p.startsWith(s.c + '/') && (!s.day || (d.v && d.v.day === s.day));
  const show = (s) => { if (s.on) try { s.ok(snap([...s.has.values()])); } catch (e) { console.error(e); } };
  const land = (docs) => {
    for (const s of subs) {
      if (!s.has) continue;
      let hit = false;
      for (const d of docs) {
        const was = s.has.get(d.p), fit = d.v && fits(s, d);
        if (!fit && !was) continue;
        if (fit && was && JSON.stringify(was.v) === JSON.stringify(d.v)) continue;
        if (fit) s.has.set(d.p, d); else s.has.delete(d.p);
        hit = true;
      }
      if (hit) show(s);
    }
  };
  const plan = (ms) => { clearTimeout(timer); timer = setTimeout(turn, ms); };
  const ask = (w) => new Promise((ok, no) => { queue.push(Object.assign(w, { ok, no })); if (!busy) plan(15); });
  const turn = async () => {
    if (busy || !token) return;
    busy = true;
    const jobs = queue; queue = [];
    const writes = jobs.filter((j) => j.w), reads = jobs.filter((j) => j.r);
    let next = document.hidden ? 0 : Date.now() - calm > 120000 ? SLOW : FAST;
    try {
      const a = await post('sync', { since: rev, writes: writes.map((j) => j.w), reads: reads.map((j) => j.r) });
      writes.forEach((j, i) => j.ok(a.writes[i]));
      if (a.docs.length || writes.length) calm = Date.now();
      land(a.docs);
      reads.forEach((j, i) => { const g = a.reads[i]; if (g.code) j.no(fail(g.code)); else j.ok(g.docs); });
      rev = a.rev;
    } catch (e) { jobs.forEach((j) => j.no(e)); next = next && SLOW; }
    busy = false;
    if (!token) return;
    if (queue.length) plan(15); else if (next) plan(next);
  };
  const write = async (w) => { const r = await ask({ w }); if (r !== 'ok' && r !== 'taken' && r !== 'kept') throw fail(r); return r; };
  const wake = () => { if (!document.hidden && token) { calm = Date.now(); if (!busy) plan(0); } };
  document.addEventListener('visibilitychange', wake);
  document.addEventListener('pointerdown', () => { const slow = Date.now() - calm > 120000; calm = Date.now(); if (slow && token && !busy) plan(0); }, { passive: true });
  addEventListener('online', () => { wake(); if (window.KP.online) window.KP.online(); });

  const list = (c, day) => ({
    where: (f, op, v) => list(c, f === 'day' ? v : day),
    get: async () => snap(await ask({ r: { c, day } })),
    onSnapshot: (ok, no) => {
      const s = { c, day, ok, on: true, has: null };
      subs.push(s);
      const start = (n) => ask({ r: { c, day } }).then((docs) => { if (!s.on) return; s.has = new Map(docs.map((d) => [d.p, d])); show(s); }).catch((e) => {
        if (!s.on) return;
        if (e.code === 'permission_denied') { if (no) no(e); return; }
        if (n > 3 && no) no(e);
        if (token) setTimeout(() => { if (s.on && !s.has) start(n + 1); }, 3000);
      });
      start(0);
      return () => { s.on = false; subs = subs.filter((x) => x !== s); };
    }
  });
  const db = {
    doc: (p) => ({
      get: async () => { const d = (await ask({ r: { p } }))[0]; return { exists: !!d.v, data: () => copy(d.v), metadata: { fromCache: false } }; },
      set: (v) => write({ p, o: 'set', v }),
      add: (v) => write({ p, o: 'new', v }),
      update: (v) => write({ p, o: 'update', v }),
      delete: () => write({ p, o: 'delete' }),
      // 여러 기기 가운데 하나만 백업하도록 잠깐 차례를 맡는다
      acquire: async (v) => ({ acquired: (await write({ p, o: 'lock', v })) === 'ok' })
    }),
    collection: (c) => list(c, '')
  };

  // 비밀번호는 그대로 보내지 않고 이 기기에서 섞어서 보낸다
  const mixPw = async (id, pw) => {
    const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
    const b = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode('kinderpuppy|' + id), iterations: 300000 }, k, 256);
    return Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');
  };
  const device = () => { const u = navigator.userAgent; return /Android/.test(u) ? '안드로이드' : /iPhone|iPad/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1) ? '아이폰' : /Windows/.test(u) ? '윈도우 컴퓨터' : /Mac/.test(u) ? '맥 컴퓨터' : ''; };
  // 결과: admin(관리자), ok(회원), wait(허가 기다림), stop(이용정지), none(신청 없음)
  const signIn = async (id, pw) => {
    if (!/^[a-z0-9][a-z0-9_-]{2,19}$/.test(id) || !pw) throw fail('wrong');
    const r = await post('login', { id, key: await mixPw(id, pw), device: device() }, 45000);
    if (r.token) { me = id; token = r.token; key = r.key; gates = r.gates; rev = 0; calm = Date.now(); }
    return r;
  };
  const signUp = async (id, name, pw, pledge) => { if (id === ADMIN) throw fail('taken'); await post('join', { id, name, key: await mixPw(id, pw), pledge }, 45000); };
  const signOut = async () => { me = token = key = ''; clearTimeout(timer); queue.splice(0).forEach((j) => j.no(fail('denied'))); subs = []; };
  const setFirst = async (code, pw) => post('first', { code, key: await mixPw(ADMIN, pw) }, 45000);
  const kicked = (code) => { const say = code === 'stop' ? '이용이 정지된 아이디예요. 관리자에게 문의해 주세요.' : code === 'leave' ? '탈퇴된 아이디예요. 관리자에게 문의해 주세요.' : '로그인한 지 오래되어 다시 로그인해야 해요.'; if (window.KP.out) window.KP.out(say); };

  // 사진: 큰 사진은 화질을 낮춰 보낸다
  const pics = {};
  const asUrl = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });
  const shrink = async (blob) => {
    let url = await asUrl(blob);
    if (url.length < 700000 && url.startsWith('data:image/jpeg;base64,')) return url;
    const bmp = await createImageBitmap(blob), c = document.createElement('canvas');
    for (const [k, q] of [[1, 0.85], [1, 0.7], [0.85, 0.65], [0.7, 0.6], [0.5, 0.6]]) {
      c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      url = c.toDataURL('image/jpeg', q);
      if (url.length < 700000) break;
    }
    return url;
  };
  const putPic = async (src) => { const { id } = await post('pic', { src }, 60000); pics[id] = src; return id; };
  const assets = { upload: async (blob) => ({ id: await putPic(await shrink(blob)) }) };
  const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  // 화면에 처음 나올 때 여러 장을 한 번에 받아 오고, 받으면 화면을 다시 그린다
  let need = [], needT = 0;
  const redraw = () => { if (window.KP.redraw) window.KP.redraw(); };
  const fetchPics = () => {
    needT = 0;
    for (let i = 0; i < need.length; i += 8) {
      const ids = need.slice(i, i + 8);
      post('pics', { ids }, 60000).then((got) => { for (const id of ids) if (/^data:image\/jpeg;base64,/.test(got[id] || '')) pics[id] = got[id]; redraw(); })
        .catch(() => setTimeout(() => { ids.forEach((id) => { if (!pics[id]) delete pics[id]; }); redraw(); }, 15000));
    }
    need = [];
  };
  const pic = (id, blank) => {
    if (pics[id]) return pics[id];
    if (me && !(id in pics)) { pics[id] = ''; need.push(id); if (!needT) needT = setTimeout(fetchPics, 50); }
    return blank ? BLANK : '';
  };
  const mcp = { callTool: async (_, tool, i) => ({ payload: await post(tool, i, 90000) }) };
  const sample = { json: (prompt) => post('polish', { prompt }, 90000) };

  // 체크리스트 코드는 잠긴 파일로 두고, 여는 열쇠는 로그인한 회원만 받는다.
  // 오전 8시 전에는 쓰던 버전으로, 8시 이후에 로그인하면 새 버전으로 연다
  const bin = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const piece = async (v) => {
    const res = await fetch('app/' + v + '.bin', { cache: 'no-cache' }); if (!res.ok) throw fail('code');
    const all = new Uint8Array(await res.arrayBuffer()), k = await crypto.subtle.importKey('raw', bin(key), 'AES-GCM', false, ['decrypt']);
    return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12) }, k, all.slice(12))));
  };
  const code = async (hour = new Date().getHours()) => {
    const res = await fetch('app/now.json', { cache: 'no-store' }).catch(() => { throw fail('unavailable'); });
    if (!res.ok) throw fail('nocode');
    const now = await res.json();
    let had = ''; try { had = localStorage.getItem('kp-ver') || ''; } catch (e) { /* 번호를 못 읽으면 새 버전으로 연다 */ }
    if (hour < 8 && had !== now.v && (now.old || []).includes(had)) try { return Object.assign(await piece(had), { v: had }); } catch (e) { /* 새 버전으로 연다 */ }
    const app = await piece(now.v);
    try { localStorage.setItem('kp-ver', now.v); } catch (e) { /* 다음에도 새 버전으로 연다 */ }
    return Object.assign(app, { v: now.v });
  };

  const parts = { db, mcp, sample, assets, user: { isOwner: async () => me === ADMIN, id: async () => me } };
  window.KP = { code, who: () => me, signIn, signUp, signOut, setFirst, pic, putPic, db, redraw: null, out: null, online: null, gates: () => gates, own: (ok) => db.collection('members').onSnapshot(ok, () => {}) };
  window.claude = { use: async (name) => parts[name] || null };
})();
