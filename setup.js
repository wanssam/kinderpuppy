// 처음 설정: 관리자 비밀번호 정하기와 클로드 페이지의 기록 옮기기
(() => {
  const $ = (id) => document.getElementById(id), say = (el, text, good) => { el.textContent = text; el.hidden = !text; el.className = good ? 'good' : ''; };
  const run = (form, msg, work) => { form.onsubmit = async (e) => { e.preventDefault(); const b = form.querySelector('.main'); if (b.disabled) return; b.disabled = true; say(msg, '하는 중이에요. 화면을 닫지 마세요…', true); try { say(msg, await work(), true); } catch (x) { say(msg, x.say || (x.code === 'many' ? '여러 번 틀려서 잠시 막혔어요. 10분 뒤에 다시 눌러 주세요.' : x.code === 'wrong' ? '번호나 비밀번호가 맞지 않아요.' : '저장소에 닿지 못했어요. 인터넷 연결을 보고 다시 눌러 주세요.')); } b.disabled = false; }; };
  run($('first'), $('m1'), async () => {
    const a = $('a').value.trim();
    if (a.length < 8) throw { say: '비밀번호는 8자 이상으로 적어 주세요.' };
    if (a !== $('b').value.trim()) throw { say: '비밀번호 두 개가 서로 달라요.' };
    await KP.setFirst($('code').value.trim(), a); $('first').reset();
    return '관리자 비밀번호를 정했어요. 아이디는 yce932예요.';
  });
  run($('move'), $('m2'), async () => {
    let d; try { d = JSON.parse(await $('file').files[0].text()); } catch (e) { d = {}; }
    if (d.kind !== 'kinderpuppy-data' || !d.docs) throw { say: '기록 파일이 아니에요. kinderpuppy-data로 시작하는 파일을 골라 주세요.' };
    const r = await KP.signIn('yce932', $('pw').value.trim());
    if (r.role !== 'admin') throw { code: 'wrong' };
    try {
      const docs = Object.entries(d.docs).filter(([p]) => /^(now|kids|roster|snack|conf|backup)\/[\w-]+$/.test(p)), ids = {};
      // 이미 넣은 기록은 건너뛰므로, 중간에 끊겨도 다시 누르면 이어서 옮긴다
      const have = new Set(); for (const c of ['now', 'kids', 'roster', 'snack', 'backup', 'conf']) (await KP.db.collection(c).get()).docs.forEach((x) => have.add(c + '/' + x.id));
      const put = docs.filter(([p]) => !have.has(p));
      const used = JSON.stringify(put.map((x) => x[1]));
      for (const [p, v] of Object.entries(d.docs)) { const id = p.slice(5); if (p.startsWith('pics/') && used.includes('"' + id + '"')) ids[id] = await KP.putPic(v.src); }
      const swap = (v) => (typeof v === 'string' ? ids[v] || v : Array.isArray(v) ? v.map(swap) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x)])) : v);
      await Promise.all(put.map(([p, v]) => KP.db.doc(p).add(swap(v))));
      // 저장소에서 다시 읽어 빠짐없이 들어갔는지 대 본다
      const now = {}; for (const c of ['now', 'kids', 'roster', 'snack', 'backup', 'conf']) (await KP.db.collection(c).get()).docs.forEach((x) => { now[c + '/' + x.id] = x.data(); });
      const flat = (v) => JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));
      const miss = put.filter(([p, v]) => flat(now[p]) !== flat(swap(v))).length;
      if (miss) throw { say: miss + '개가 제대로 들어가지 않았어요. 한 번 더 눌러 주세요.' };
      $('move').reset();
      return '기록 ' + put.length + '개와 사진 ' + Object.keys(ids).length + '장을 옮기고 똑같은지 확인했어요.' + (docs.length > put.length ? ' 이미 있던 ' + (docs.length - put.length) + '개는 그대로 두었어요.' : '');
    } finally { await KP.signOut(); }
  });
})();
