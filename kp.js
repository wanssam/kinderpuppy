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
  let hush = false, rev = 0, syncing = false, timer = 0, queue = [], subs = [], calm = 0;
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
  const ask = (w) => new Promise((ok, no) => { queue.push(Object.assign(w, { ok, no })); if (!syncing) plan(15); });
  const turn = async () => {
    if (syncing || hush || !token) return;
    syncing = true;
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
    syncing = false;
    if (!token) return;
    if (queue.length) plan(15); else if (next) plan(next);
  };
  const write = async (w) => { const r = await ask({ w }); if (r !== 'ok' && r !== 'taken' && r !== 'kept') throw fail(r); return r; };
  const wake = () => { if (!document.hidden && token) { calm = Date.now(); if (!syncing) plan(0); } };
  document.addEventListener('visibilitychange', wake);
  document.addEventListener('pointerdown', () => { const slow = Date.now() - calm > 120000; calm = Date.now(); if (slow && token && !syncing) plan(0); }, { passive: true });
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
  // 로그인 유지: 비밀번호가 아니라 저장소가 준 표만 이 기기에 둔다
  const KEEP = 'kp-keep';
  const kept = () => { try { return localStorage.getItem(KEEP) || ''; } catch (e) { return ''; } };
  const keepIt = (v) => { try { if (v) localStorage.setItem(KEEP, v); else localStorage.removeItem(KEEP); } catch (e) { /* 다음에 다시 로그인한다 */ } };
  const enter = (id, r) => { me = id; token = r.token; key = r.key; gates = r.gates; rev = 0; calm = Date.now(); };
  const resume = async () => {
    const was = kept();
    let r;
    try { r = await post('resume', { keep: was, device: device() }, 45000); }
    catch (e) { if (['denied', 'stop', 'leave'].includes(e.code) && kept() === was) keepIt(''); throw e; }
    // 기다리는 사이에 유지를 그만두었으면 들어가지 않는다
    if (kept() !== was) throw fail('off');
    enter(r.id, r); keepIt(r.keep);
    return r;
  };
  const signIn = async (id, pw, keep) => {
    if (!/^[a-z0-9][a-z0-9_-]{2,19}$/.test(id) || !pw) throw fail('wrong');
    const r = await post('login', { id, key: await mixPw(id, pw), device: device(), keep: keep === true }, 45000);
    if (r.token) { enter(id, r); if (keep !== undefined) keepIt(r.keep || ''); }
    return r;
  };
  const signUp = async (id, name, pw, pledge, who) => { if (id === ADMIN) throw fail('taken'); return post('join', Object.assign({ id, name, key: await mixPw(id, pw), pledge }, who), 60000); };
  const findId = (email) => post('findid', { email }, 45000);
  const lostPass = (id, email) => post('lost', { id, email }, 45000);
  const resetPass = async (id, num, pw) => post('reset', { id, num, next: await mixPw(id, pw) }, 45000);
  // 본인 이메일로 여섯 자리 번호를 보낸다
  const askMail = (email) => post('mail', { email }, 45000);
  const signOut = async () => { me = token = key = ''; clearTimeout(timer); queue.splice(0).forEach((j) => j.no(fail('denied'))); subs = []; };
  const setFirst = async (code, pw) => post('first', { code, key: await mixPw(ADMIN, pw) }, 45000);
  // 지금 비밀번호가 맞아야 바뀐다
  const changePass = async (id, old, pw) => {
    if (!/^[a-z0-9][a-z0-9_-]{2,19}$/.test(id)) throw fail('wrong');
    const [now, next] = await Promise.all([mixPw(id, old), mixPw(id, pw)]);
    return post('repass', { id, key: now, next, keep: me === id && !!kept() }, 45000);
  };
  // 로그인한 채로 비밀번호를 바꾸는 창. 쓰던 화면은 그대로 이어지고 다른 기기는 나가진다
  const passBox = (id, say) => {
    if (document.getElementById('kp-pass')) return;
    const least = id === ADMIN ? 8 : 6, box = document.createElement('dialog'), field = '-webkit-user-select:text;user-select:text;display:block;width:100%;height:52px;box-sizing:border-box;margin:6px 0 12px;padding:0 14px;border:1px solid #D3DCE9;border-radius:14px;font:inherit;font-size:16px;color:#17202E;background:#fff', big = 'display:block;width:100%;min-height:52px;border:0;border-radius:14px;font:inherit;font-size:16px;font-weight:700;';
    box.id = 'kp-pass'; box.setAttribute('aria-label', '로그인 비밀번호 바꾸기');
    box.style.cssText = '-webkit-user-select:none;user-select:none;box-sizing:border-box;width:min(calc(100% - 32px),400px);margin:72px auto auto;padding:20px;border:0;border-radius:20px;background:#fff;color:#17202E;font-family:inherit;font-size:14px';
    box.innerHTML = `<style>#kp-pass label{outline:0!important}#kp-pass input:focus{outline:2px solid #0047AB!important;outline-offset:-1px}</style><form novalidate><h2 style="margin:0 0 14px;font-size:20px">로그인 비밀번호 바꾸기</h2>
      <input type="text" autocomplete="username" readonly hidden>
      <label>지금 비밀번호<input name="old" type="password" autocomplete="current-password" style="${field}"></label>
      <label>새 비밀번호 (${least}자 이상)<input name="pw" type="password" autocomplete="new-password" style="${field}"></label>
      <label>새 비밀번호 한 번 더<input name="pw2" type="password" autocomplete="new-password" style="${field}"></label>
      <p role="alert" style="margin:0 0 12px;color:#B42318;font-weight:700" hidden></p>
      <button style="${big}background:#0047AB;color:#fff">바꾸기</button>
      <button type="button" style="${big}margin-top:8px;background:#EDF2FA;color:#17325F">취소</button></form>`;
    const form = box.querySelector('form'), [go, off] = form.querySelectorAll('button'), msg = form.querySelector('p'), at = (k) => form.elements[k];
    let busy = false;
    const no = (text, k) => { msg.textContent = text; msg.hidden = false; if (k) at(k).focus(); };
    form.querySelector('[autocomplete=username]').value = id;
    off.onclick = () => { if (!busy) box.close(); };
    box.oncancel = (e) => { if (busy) e.preventDefault(); };
    box.onclose = () => box.remove();
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (busy) return;
      const old = at('old').value.trim(), pw = at('pw').value.trim();
      if (!old) return no('지금 비밀번호를 적어 주세요.', 'old');
      if (pw.length < least) return no(`새 비밀번호는 ${least}자 이상으로 적어 주세요.`, 'pw');
      if (pw !== at('pw2').value.trim()) return no('새 비밀번호 두 개가 서로 달라요.', 'pw2');
      busy = true; go.textContent = '바꾸는 중…'; msg.hidden = true;
      try {
        // 바뀌는 사이에 옛 표로 저장하다 나가지지 않게 저장을 잠깐 세운다(적은 것은 줄에 남아 있다가 이어서 저장된다)
        hush = true;
        for (let i = 0; i < 300 && syncing; i++) await new Promise((r) => setTimeout(r, 100));
        const got = await changePass(id, old, pw);
        if (me === id) { token = got.token; if (got.keep) keepIt(got.keep); }
        box.close(); say('비밀번호를 바꿨어요. 다음부터 새 비밀번호로 들어가 주세요.');
      } catch (x) {
        no(x.code === 'wrong' ? '지금 비밀번호가 맞지 않아요.' : x.code === 'many' ? '여러 번 틀려서 잠시 막혔어요. 10분 뒤에 다시 해 주세요.' : x.code === 'denied' ? '아직 이 기능이 켜지지 않았어요. 관리자에게 알려 주세요.' : '바꾸지 못했어요. 인터넷 연결을 보고 다시 눌러 주세요.', x.code === 'wrong' ? 'old' : '');
      } finally { hush = false; if (token) plan(15); busy = false; go.textContent = '바꾸기'; }
    };
    document.body.append(box); box.showModal(); at('old').focus();
  };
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
  window.KP = { code, who: () => me, signIn, resume, kept: () => !!kept(), forget: () => keepIt(''), signUp, signOut, setFirst, changePass, passBox, askMail, findId, lostPass, resetPass, isAdmin: (id) => id === ADMIN, pic, putPic, db, redraw: null, out: null, online: null, gates: () => gates, own: (ok) => db.collection('members').onSnapshot(ok, () => {}) };
  window.claude = { use: async (name) => parts[name] || null };
})();
