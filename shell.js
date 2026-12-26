// 로그인, 회원가입, 전자서약서, 설치 화면. 체크리스트 코드는 허가받은 회원이 로그인한 뒤에만 내려온다
(() => {
  const $ = (id) => document.getElementById(id), P = window.KP_PLEDGE;
  const say = (el, text, good) => { el.textContent = text || ''; el.hidden = !text; el.className = good ? 'good' : ''; };
  const line = (box, head, text) => { const p = document.createElement('p'), b = document.createElement('b'); b.textContent = head; p.append(b, ' ' + text); box.append(p); };

  const PHONE = '선생님 아이디는 휴대폰에서만 로그인할 수 있어요. 휴대폰으로 열어 주세요.';
  let bye = null;
  try { bye = JSON.parse(sessionStorage.getItem('kp-bye') || 'null'); sessionStorage.removeItem('kp-bye'); } catch (e) { /* 안내 문구만 나오지 않는다 */ }
  if (bye) say($('msg'), bye.msg, bye.good);

  const run = (app) => {
    const style = document.createElement('style'); style.textContent = app.css; document.head.append(style);
    const view = document.createElement('template'); view.id = 'view'; view.innerHTML = app.view; document.body.append(view);
    $('gate').remove();
    // 로그인 화면의 모양이 체크리스트에 섞이지 않게 거둔다
    document.querySelector('link[href^="shell.css"]').remove();
    document.querySelector('meta[name=theme-color]').content = '#FDF6E6';
    for (const text of app.js) { const s = document.createElement('script'); s.textContent = text; document.body.append(s); }
  };
  const start = async (r, id, quit) => {
    const app = await KP.code();
    if (quit && quit()) { await KP.signOut(); return; }
    KP.session = { me: r.role === 'admin' ? '' : id, rec: r.rec || null, v: app.v, work: r.work || null };
    run(app);
  };
  $('login').onsubmit = async (e) => {
    e.preventDefault();
    const go = $('go'), no = (text) => { $('pw').value = ''; say($('msg'), text); };
    if (go.disabled) return;
    const id = $('id').value.trim().toLowerCase(), pw = $('pw').value.trim();
    go.disabled = true; go.textContent = '확인하는 중…'; say($('msg'), '');
    try {
      const r = await KP.signIn(id, pw, $('keep').checked);
      if (r.role === 'wait') return no('아직 관리자의 허가를 기다리고 있어요.');
      if (r.role === 'stop') return no('이용이 정지된 아이디예요. 관리자에게 문의해 주세요.');
      if (r.role === 'none') return no('가입이 거절되었거나 탈퇴된 아이디예요. 같은 비밀번호로 회원가입을 다시 신청할 수 있어요.');
      go.textContent = '여는 중…';
      await start(r, id);
    } catch (x) {
      await KP.signOut();
      no(x.code === 'wrong' ? '아이디나 비밀번호가 맞지 않아요.' : x.code === 'many' ? '여러 번 틀려서 잠시 막혔어요. 몇 분 뒤에 다시 눌러 주세요.' : x.code === 'phone' ? PHONE : x.code === 'setup' ? '아직 처음 설정을 마치지 않았어요. 관리자에게 알려 주세요.' : x.code === 'nocode' ? '아직 앱을 올리지 않았어요. 관리자에게 알려 주세요.' : '지금은 확인할 수 없어요. 인터넷 연결을 보고 다시 눌러 주세요.');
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
  let wide = 0, step = 1;
  addEventListener('resize', () => { if (!$('join').hidden && step === 3) fit(); });
  const fit = () => { if (c.clientWidth !== wide) { wide = c.clientWidth; clear(); } };
  // 배경 없이 작은 그림으로 줄여 저장한다
  const sig = () => { const o = document.createElement('canvas'); o.width = 600; o.height = Math.round(600 * c.height / c.width); o.getContext('2d').drawImage(c, 0, 0, o.width, o.height); return o.toDataURL('image/png'); };

  // 회원가입은 세 단계로 나눈다: 1 내 정보, 2 본인 확인, 3 서약과 서명
  const toStep = (n, quiet) => {
    step = n; $('join').dataset.step = n;
    [1, 2, 3].forEach((k) => { $('s' + k).hidden = k !== n; });
    if (n === 3) fit();
    scrollTo(0, 0);
    if (!quiet) $('s' + n).querySelector('h2').focus({ preventScroll: true });
  };
  // 서약서와 개인정보 안내는 펼쳐 본 뒤에만 동의할 수 있다
  [['agree', 'pledge'], ['private', 'privacy']].forEach(([box, text]) => {
    const d = $(text).closest('details');
    let seen = false;
    d.addEventListener('toggle', () => { if (d.open) seen = true; });
    $(box).onchange = () => { if (!$(box).checked) return; if (seen) { say($('jmsg'), ''); return; } $(box).checked = false; d.open = true; d.scrollIntoView({ block: 'start' }); say($('jmsg'), '내용을 펼쳤어요. 읽고 나서 다시 눌러 주세요.'); };
  });

  // 로그인 화면에서 여는 칸: join(회원가입), find(아이디 찾기), lost(비밀번호 찾기), pass(비밀번호 바꾸기). 빈 글자면 로그인
  const PAGES = ['join', 'find', 'lost', 'pass'];
  const show = (page) => {
    $('login').hidden = $('brand').hidden = !!page; $('top').hidden = !page; $('gate').classList.toggle('inner', !!page);
    $('install').hidden = !!page || !canPut();
    PAGES.forEach((k) => { $(k).hidden = k !== page; if (k !== 'join') $(k).reset(); });
    ['imsg', 'nmsg', 'jmsg', 'cmsg', 'fmsg', 'amsg', 'lmsg'].forEach((k) => say($(k), '')); $('lostAsk').textContent = '확인 번호 받기';
    wide = 0; toStep(1, true);
    scrollTo(0, 0);
  };
  const go = (page) => { say($('msg'), ''); history.pushState({ page }, ''); show(page); };
  const done = (id, text) => { history.replaceState(null, ''); show(''); $('id').value = id; $('pw').value = ''; say($('msg'), text, true); };
  const withId = (page, box, next) => { const id = $('id').value.trim(); go(page); $(box).value = id; $(id ? next : box).focus(); };
  $('toJoin').onclick = () => { go('join'); $('jn').focus(); };
  $('toFind').onclick = () => { go('find'); $('fe').focus(); };
  $('toLost').onclick = () => withId('lost', 'li', 'le');
  $('toPass').onclick = () => withId('pass', 'ci', 'co');
  $('up').onclick = () => { if (!$('join').hidden && step > 1) toStep(step - 1); else history.back(); };
  addEventListener('popstate', () => {
    const p = history.state && history.state.page;
    if (!$('gate')) return;
    // 가입하다가 휴대폰의 뒤로 가기를 누르면 앞 단계로 간다
    if (!$('join').hidden && step > 1 && p !== 'join') { history.pushState({ page: 'join' }, ''); toStep(step - 1); return; }
    show(PAGES.includes(p) ? p : '');
  });
  if (history.state && history.state.page) history.replaceState(null, '');

  const MAIL = /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/, OFF = '아직 이 기능이 켜지지 않았어요. 관리자에게 알려 주세요.', NET = '인터넷 연결을 보고 다시 눌러 주세요.', MANY = '여러 번 눌러서 잠시 막혔어요. 한 시간 뒤에 다시 눌러 주세요.';
  // 누르는 동안 버튼을 잠그고 글자를 바꾼다
  const hold = async (b, text, work) => { if (b.disabled) return; const was = b.textContent; b.disabled = true; b.textContent = text; try { await work(); } finally { b.disabled = false; if (b.textContent === text) b.textContent = was; } };
  $('find').onsubmit = (e) => {
    e.preventDefault();
    const m = $('fe').value.trim().toLowerCase();
    if (!MAIL.test(m)) { say($('fmsg'), '이메일 주소를 다시 봐 주세요.'); $('fe').focus(); return; }
    hold($('findGo'), '보내는 중…', async () => {
      try { await KP.findId(m); say($('fmsg'), '이 이메일로 가입한 아이디가 있으면 메일로 보냈어요. 안 보이면 스팸함도 봐 주세요.', true); }
      catch (x) { say($('fmsg'), x.code === 'many' ? MANY : x.code === 'denied' ? OFF : '보내지 못했어요. ' + NET); }
    });
  };
  $('lostAsk').onclick = () => {
    const id = $('li').value.trim().toLowerCase(), m = $('le').value.trim().toLowerCase(), b = $('lostAsk');
    if (!/^[a-z0-9][a-z0-9_-]{2,19}$/.test(id)) { say($('amsg'), '아이디를 다시 봐 주세요.'); $('li').focus(); return; }
    if (!MAIL.test(m)) { say($('amsg'), '이메일 주소를 다시 봐 주세요.'); $('le').focus(); return; }
    hold(b, '보내는 중…', async () => {
      try { await KP.lostPass(id, m); b.textContent = '확인 번호 다시 받기'; say($('amsg'), '아이디와 이메일이 맞으면 메일로 번호를 보냈어요. 15분 안에 적어 주세요. 안 보이면 스팸함도 봐 주세요.', true); $('lc').focus(); }
      catch (x) { say($('amsg'), x.code === 'many' ? MANY : x.code === 'denied' ? OFF : '보내지 못했어요. ' + NET); }
    });
  };
  $('lost').onsubmit = (e) => {
    e.preventDefault();
    const id = $('li').value.trim().toLowerCase(), num = $('lc').value.trim(), pw = $('lp').value.trim(), least = KP.isAdmin(id) ? 8 : 6, no = (text, el) => { say($('lmsg'), text); if (el) el.focus(); };
    if (!/^\d{6}$/.test(num)) return no('메일로 받은 숫자 6자리를 적어 주세요.', $('lc'));
    if (pw.length < least) return no('새 비밀번호는 ' + least + '자 이상으로 적어 주세요.', $('lp'));
    if (pw !== $('lq').value.trim()) return no('새 비밀번호 두 개가 서로 달라요.', $('lq'));
    hold($('lostGo'), '바꾸는 중…', async () => {
      try { await KP.resetPass(id, num, pw); done(id, '비밀번호를 새로 정했어요. 새 비밀번호로 들어가 주세요.'); }
      catch (x) { no(x.code === 'num' ? '번호가 맞지 않거나 시간이 지났어요. 번호를 다시 받아 주세요.' : x.code === 'denied' ? OFF : '바꾸지 못했어요. ' + NET); }
    });
  };

  $('pass').onsubmit = async (e) => {
    e.preventDefault();
    const b = $('change'), no = (text, el) => { say($('cmsg'), text); if (el) el.focus(); };
    if (b.disabled) return;
    const id = $('ci').value.trim().toLowerCase(), old = $('co').value.trim(), pw = $('cp').value.trim(), least = KP.isAdmin(id) ? 8 : 6;
    if (!id) return no('아이디를 적어 주세요.', $('ci'));
    if (!old) return no('지금 비밀번호를 적어 주세요.', $('co'));
    if (pw.length < least) return no('새 비밀번호는 ' + least + '자 이상으로 적어 주세요.', $('cp'));
    if (pw === old) return no('지금 비밀번호와 다른 것으로 적어 주세요.', $('cp'));
    if (pw !== $('cq').value.trim()) return no('새 비밀번호 두 개가 서로 달라요.', $('cq'));
    b.disabled = true; b.textContent = '바꾸는 중…'; say($('cmsg'), '');
    try {
      await KP.changePass(id, old, pw);
      done(id, '비밀번호를 바꿨어요. 새 비밀번호로 들어가 주세요.');
    } catch (x) { no(x.code === 'wrong' ? '아이디나 지금 비밀번호가 맞지 않아요.' : x.code === 'many' ? '여러 번 틀려서 잠시 막혔어요. 10분 뒤에 다시 눌러 주세요.' : x.code === 'denied' ? OFF : '바꾸지 못했어요. ' + NET); }
    finally { b.disabled = false; b.textContent = '비밀번호 바꾸기'; }
  };

  // 본인 이메일
  const email = () => $('je').value.trim().toLowerCase();
  const BAD = { many: '지금은 신청이 너무 많아요. 한 시간 뒤에 다시 눌러 주세요.', num: '메일로 받은 번호가 맞지 않거나 시간이 지났어요. 번호를 다시 받아 주세요.', mail: '메일을 보내지 못했어요. 이메일 주소를 보고 다시 눌러 주세요.', denied: '아직 회원가입이 열리지 않았어요. 관리자에게 알려 주세요.', invite: '아직 회원가입이 열리지 않았어요. 관리자에게 알려 주세요.' };
  $('ask').onclick = async () => {
    const b = $('ask'), no = (text, el) => { say($('emsg'), text); if (el) el.focus(); };
    if (b.disabled) return;
    if (!MAIL.test(email())) return no('이메일 주소를 다시 봐 주세요.', $('je'));
    b.disabled = true; b.textContent = '보내는 중…'; say($('emsg'), ''); say($('nmsg'), '');
    try { await KP.askMail(email()); say($('emsg'), '메일을 보냈어요. 15분 안에 번호를 적어 주세요. 안 보이면 스팸함도 봐 주세요.', true); $('jc').focus(); b.textContent = '확인 번호 다시 받기'; }
    catch (x) { no(BAD[x.code] || '보내지 못했어요. 인터넷 연결을 보고 다시 눌러 주세요.'); b.textContent = '확인 번호 받기'; }
    finally { b.disabled = false; }
  };

  // 그 단계에서 잘못 적은 것이 있으면 [안내, 칸]을 준다
  const wrong = (n) => {
    const name = $('jn').value.trim(), pw = $('jp').value.trim();
    if (n === 1) {
      if (!name || name.length > 20) return ['이름을 20자 안으로 적어 주세요.', $('jn')];
      if (!/^[a-z0-9][a-z0-9_-]{2,19}$/.test($('ji').value.trim().toLowerCase())) return ['아이디는 영어와 숫자로 3~20자로 적어 주세요.', $('ji')];
      if (pw.length < 6) return ['비밀번호는 6자 이상으로 적어 주세요.', $('jp')];
      if (pw !== $('jq').value.trim()) return ['비밀번호 두 개가 서로 달라요.', $('jq')];
    } else if (n === 2) {
      if (!/^\d{6}$/.test($('jc').value.trim())) return ['"확인 번호 받기"를 누르고 메일로 받은 숫자 6자리를 적어 주세요.', $('jc')];
    } else {
      if (!$('agree').checked) return ['서약 내용을 읽고 동의해 주세요.', $('agree')];
      if (!$('private').checked) return ['개인정보 안내를 읽고 동의해 주세요.', $('private')];
      if (ink < 60) return ['서명 칸에 손가락으로 서명해 주세요.'];
    }
    return null;
  };
  const tell = (n, text, el) => { if (step !== n) toStep(n, true); say($(['imsg', 'nmsg', 'jmsg'][n - 1]), text); if (el) el.focus(); };
  const next = () => { const bad = wrong(step); if (bad) return tell(step, ...bad); say($(['imsg', 'nmsg'][step - 1]), ''); toStep(step + 1); };
  document.querySelectorAll('#join .next').forEach((b) => { b.onclick = next; });
  $('join').onsubmit = async (e) => {
    e.preventDefault();
    const send = $('send');
    if (send.disabled) return;
    if (step < 3) return next();
    for (const n of [1, 2, 3]) { const bad = wrong(n); if (bad) return tell(n, ...bad); }
    const name = $('jn').value.trim(), id = $('ji').value.trim().toLowerCase(), pw = $('jp').value.trim();
    send.disabled = true; send.textContent = '보내는 중…'; say($('jmsg'), '');
    try {
      const got = await KP.signUp(id, name, pw, { sig: sig(), ver: P.ver, text: P.text }, { email: email(), num: $('jc').value.trim() });
      $('join').reset(); say($('emsg'), ''); $('ask').textContent = '확인 번호 받기';
      history.replaceState(null, ''); show('');
      $('id').value = id;
      say($('msg'), '가입을 신청했어요. 관리자가 허가하면 이 아이디로 들어올 수 있어요.' + (got.copy ? ' 서약서 사본은 이메일로 보냈어요.' : ''), true);
    } catch (x) { 
      if (x.code === 'taken') tell(1, '이미 있는 아이디예요. 다른 아이디를 적어 주세요.', $('ji'));
      else if (x.code === 'num') tell(2, BAD.num, $('jc'));
      else tell(3, BAD[x.code] || '신청을 보내지 못했어요. 다시 눌러도 안 되면 관리자에게 알려 주세요.');
    }
    finally { send.disabled = false; send.textContent = '서명하고 가입 신청'; }
  };

  // 설치: 안드로이드와 컴퓨터는 설치 창을 띄우고, 아이폰이나 브라우저가 설치 창을 주지 않을 때는 방법을 알려 준다
  let ask = null, put = false;
  const inApp = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const canPut = () => !inApp && !put;
  const howTo = apple ? '사파리 화면의 공유 버튼을 누르고 "홈 화면에 추가"를 고르면 홈 화면에 아이콘이 생겨요.'
    : /Android/.test(navigator.userAgent) ? '크롬 오른쪽 위 점 3개를 누르고 "홈 화면에 추가"를 골라 주세요. 카톡 같은 다른 앱에서 열었으면 크롬에서 이 주소를 다시 열어 주세요. 예전에 깔린 킨더퍼피 앱이 있으면 먼저 지워 주세요.'
    : '크롬이나 엣지에서 주소창 오른쪽 끝의 설치 아이콘을 눌러 주세요. 아이콘이 없으면 이미 깔려 있는지 확인해 주세요.';
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ask = e; if ($('gate')) $('install').hidden = !canPut() || $('login').hidden; });
  addEventListener('appinstalled', () => { ask = null; put = true; if ($('gate')) $('install').hidden = true; });
  $('put').onclick = async () => {
    if (ask) { const a = ask; ask = null; a.prompt(); await a.userChoice; $('install').hidden = !canPut(); return; }
    $('how').textContent = howTo; $('how').hidden = false;
  };
  $('install').hidden = !canPut();
  // 로그인 유지를 켠 기기는 아이디와 비밀번호 없이 바로 들어간다. 로그아웃하면 유지도 끝난다
  if (bye && bye.good) KP.forget();
  if (KP.kept()) (async () => {
    let off = false;
    const wait = (on) => { $('auto').hidden = !on; $('login').hidden = on; $('install').hidden = on || !canPut(); };
    $('autoOff').onclick = () => { off = true; KP.forget(); wait(false); $('id').focus(); };
    wait(true); say($('msg'), '');
    try { const r = await KP.resume(); if (off) { await KP.signOut(); return; } await start(r, KP.who(), () => off); }
    catch (x) {
      if (off) return;
      await KP.signOut(); wait(false);
      say($('msg'), x.code === 'stop' ? '이용이 정지된 아이디예요. 관리자에게 문의해 주세요.' : x.code === 'leave' ? '탈퇴된 아이디예요. 관리자에게 문의해 주세요.' : x.code === 'moved' ? '다른 기기에서 로그인해서 로그아웃됐어요. 이 기기에서 쓰려면 다시 로그인해 주세요.' : x.code === 'phone' ? PHONE : x.code === 'denied' ? '로그인 유지가 끝났어요. 다시 로그인해 주세요.' : '자동으로 로그인하지 못했어요. 인터넷 연결을 보고 앱을 다시 열어 주세요.');
    }
  })();
  // 아주 좁은 휴대폰(폭 360 미만)에서는 버튼이 잘리지 않게 전체를 조금 줄여 보인다
  if (screen.width < 360) document.querySelector('meta[name=viewport]').content = 'width=360, viewport-fit=cover';
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
