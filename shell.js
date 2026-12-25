// 로그인, 회원가입, 전자서약서, 설치 화면. 체크리스트 코드는 허가받은 회원이 로그인한 뒤에만 내려온다
(() => {
  const $ = (id) => document.getElementById(id), P = window.KP_PLEDGE;
  const say = (el, text, good) => { el.textContent = text || ''; el.hidden = !text; el.className = good ? 'good' : ''; };
  const line = (box, head, text) => { const p = document.createElement('p'), b = document.createElement('b'); b.textContent = head; p.append(b, ' ' + text); box.append(p); };

  let bye = null;
  try { bye = JSON.parse(sessionStorage.getItem('kp-bye') || 'null'); sessionStorage.removeItem('kp-bye'); } catch (e) { /* 안내 문구만 나오지 않는다 */ }
  if (bye) say($('msg'), bye.msg, bye.good);

  const run = (app) => {
    const style = document.createElement('style'); style.textContent = app.css; document.head.append(style);
    const view = document.createElement('template'); view.id = 'view'; view.innerHTML = app.view; document.body.append(view);
    $('gate').remove();
    // 로그인 화면의 모양이 체크리스트에 섞이지 않게 거둔다
    document.querySelector('link[href="shell.css"]').remove();
    for (const text of app.js) { const s = document.createElement('script'); s.textContent = text; document.body.append(s); }
  };
  $('login').onsubmit = async (e) => {
    e.preventDefault();
    const go = $('go'), no = (text) => { $('pw').value = ''; say($('msg'), text); };
    if (go.disabled) return;
    const id = $('id').value.trim().toLowerCase(), pw = $('pw').value.trim();
    go.disabled = true; go.textContent = '확인하는 중…'; say($('msg'), '');
    try {
      const r = await KP.signIn(id, pw);
      if (r.role === 'wait') return no('아직 관리자의 허가를 기다리고 있어요.');
      if (r.role === 'stop') return no('이용이 정지된 아이디예요. 관리자에게 문의해 주세요.');
      if (r.role === 'none') return no('가입이 거절되었거나 탈퇴된 아이디예요. 같은 비밀번호로 회원가입을 다시 신청할 수 있어요.');
      go.textContent = '여는 중…';
      const app = await KP.code();
      KP.session = { me: r.role === 'admin' ? '' : id, rec: r.rec || null, v: app.v };
      run(app);
    } catch (x) {
      await KP.signOut();
      no(x.code === 'wrong' ? '아이디나 비밀번호가 맞지 않아요.' : x.code === 'many' ? '여러 번 틀려서 잠시 막혔어요. 몇 분 뒤에 다시 눌러 주세요.' : x.code === 'setup' ? '아직 처음 설정을 마치지 않았어요. 관리자에게 알려 주세요.' : x.code === 'nocode' ? '아직 앱을 올리지 않았어요. 관리자에게 알려 주세요.' : '지금은 확인할 수 없어요. 인터넷 연결을 보고 다시 눌러 주세요.');
    } finally { go.disabled = false; go.textContent = '들어가기'; }
  };

  // 전자서약서
  const box = $('pledge');
  line(box, P.title, ''); line(box, '', P.to); line(box, '', P.lead);
  P.items.forEach(([a, b], i) => line(box, (i + 1) + '. ' + a + ':', b));
  line(box, '전자서명:', P.sign);
  P.privacy.forEach(([a, b]) => line($('privacy'), a + ':', b));
  $('leak').textContent = P.leak;

  // 서명: 손가락이나 마우스로 쓴다. 점만 찍은 것은 서명으로 받지 않는다
  const c = $('sign'), g = c.getContext('2d');
  let last = null, ink = 0;
  const clear = () => { const w = c.clientWidth, h = c.clientHeight; if (!w) return; c.width = w * 2; c.height = h * 2; g.scale(2, 2); g.lineWidth = 2.6; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#17202E'; ink = 0; };
  const at = (e) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  c.onpointerdown = (e) => { last = at(e); c.setPointerCapture(e.pointerId); };
  c.onpointermove = (e) => { if (!last) return; const p = at(e); g.beginPath(); g.moveTo(...last); g.lineTo(...p); g.stroke(); ink += Math.hypot(p[0] - last[0], p[1] - last[1]); last = p; };
  c.onpointerup = c.onpointercancel = () => { last = null; };
  $('wipe').onclick = clear;
  let wide = 0;
  addEventListener('resize', () => { if (!$('join').hidden && c.clientWidth !== wide) { wide = c.clientWidth; clear(); } });
  // 배경 없이 작은 그림으로 줄여 저장한다
  const sig = () => { const o = document.createElement('canvas'); o.width = 600; o.height = Math.round(600 * c.height / c.width); o.getContext('2d').drawImage(c, 0, 0, o.width, o.height); return o.toDataURL('image/png'); };

  const show = (join) => { $('login').hidden = join; $('join').hidden = !join; $('install').hidden = join || !canPut(); say($('jmsg'), ''); if (join) { wide = c.clientWidth; clear(); } scrollTo(0, 0); };
  $('toJoin').onclick = () => { say($('msg'), ''); history.pushState({ join: 1 }, ''); show(true); $('jn').focus(); };
  $('toLogin').onclick = () => history.back();
  addEventListener('popstate', () => { if ($('gate')) show(!!(history.state && history.state.join)); });
  if (history.state && history.state.join) history.replaceState(null, '');

  $('join').onsubmit = async (e) => {
    e.preventDefault();
    const send = $('send'), no = (text, el) => { say($('jmsg'), text); if (el) el.focus(); };
    if (send.disabled) return;
    const name = $('jn').value.trim(), id = $('ji').value.trim().toLowerCase(), pw = $('jp').value.trim();
    if (!name || name.length > 20) return no('이름을 20자 안으로 적어 주세요.', $('jn'));
    if (!/^[a-z0-9][a-z0-9_-]{2,19}$/.test(id)) return no('아이디는 영어와 숫자로 3~20자로 적어 주세요.', $('ji'));
    if (pw.length < 6) return no('비밀번호는 6자 이상으로 적어 주세요.', $('jp'));
    if (pw !== $('jq').value.trim()) return no('비밀번호 두 개가 서로 달라요.', $('jq'));
    if (!$('agree').checked) return no('서약 내용을 읽고 동의해 주세요.', $('agree'));
    if (!$('private').checked) return no('개인정보 안내를 읽고 동의해 주세요.', $('private'));
    if (ink < 60) return no('서명 칸에 손가락으로 서명해 주세요.');
    send.disabled = true; send.textContent = '보내는 중…'; say($('jmsg'), '');
    try {
      await KP.signUp(id, name, pw, { sig: sig(), ver: P.ver, text: P.text });
      $('join').reset();
      history.replaceState(null, ''); show(false);
      $('id').value = id;
      say($('msg'), '가입을 신청했어요. 관리자가 허가하면 이 아이디로 들어올 수 있어요.', true);
    } catch (x) { no(x.code === 'taken' ? '이미 있는 아이디예요. 다른 아이디를 적어 주세요.' : x.code === 'many' ? '지금은 신청이 너무 많아요. 한 시간 뒤에 다시 눌러 주세요.' : '신청을 보내지 못했어요. 다시 눌러도 안 되면 관리자에게 알려 주세요.'); }
    finally { send.disabled = false; send.textContent = '서명하고 가입 신청'; }
  };

  // 설치: 안드로이드와 컴퓨터는 설치 창을 띄우고, 아이폰은 방법을 알려 준다
  let ask = null;
  const inApp = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const canPut = () => !inApp && (!!ask || apple);
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ask = e; if ($('gate')) $('install').hidden = !canPut() || $('login').hidden; });
  addEventListener('appinstalled', () => { ask = null; if ($('gate')) $('install').hidden = true; });
  $('put').onclick = async () => {
    if (ask) { const a = ask; ask = null; a.prompt(); await a.userChoice; $('install').hidden = !canPut(); return; }
    $('how').textContent = '사파리 화면의 공유 버튼을 누르고 "홈 화면에 추가"를 고르면 홈 화면에 아이콘이 생겨요.'; $('how').hidden = false;
  };
  $('install').hidden = !canPut();
  // 아주 좁은 휴대폰(폭 360 미만)에서는 버튼이 잘리지 않게 전체를 조금 줄여 보인다
  if (screen.width < 360) document.querySelector('meta[name=viewport]').content = 'width=360, viewport-fit=cover';
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
