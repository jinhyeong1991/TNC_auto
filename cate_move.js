// ★ 체크한 상품 분류 바꾸기 (오른쪽 패널) — 2026-11-30
//  관리자 상품목록(goods.php)에서 체크한 상품의 가전종합 구분1·2 만 바꿔 다시 저장한다.
//  (예: 일괄 등록 때 분류를 못 찾아 "기타 > 기타"로 들어간 전기자전거 → 생활가전 > 레저/차량용품)
//  실제 저장은 관리자 탭 안의 bulk_admin.js (tnc-bulk-cates / tnc-bulk-cate-read / tnc-bulk-cate-move)
//  체크한 상품 코드는 cuckoo_admin.js 의 tnc-ck-checked 를 같이 씀
(() => {
  const $ = (id) => document.getElementById(id);
  const el = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else e.setAttribute(k, v); }
    kids.flat().forEach((c) => e.append(c instanceof Node ? c : document.createTextNode(String(c))));
    return e;
  };
  function log(msg, cls) {
    const t = new Date().toLocaleTimeString('ko-KR', { hour12: false });
    $('log').prepend(el('div', cls ? { class: cls } : {}, `[${t}] ${msg}`));
  }
  async function adminTab() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !/^https:\/\/devadmin\.tncrental\.co\.kr\/admin\/goods\.php/.test(tab.url || '')) return null;
    return tab;
  }
  const sendTab = (tabId, msg) => new Promise((resolve, reject) => chrome.tabs.sendMessage(tabId, msg, (res) => {
    if (chrome.runtime.lastError) return reject(new Error('관리자 화면과 연결이 안 됩니다. 관리자 상품목록(goods.php) 화면을 새로고침(F5)한 뒤 다시 누르세요.'));
    resolve(res);
  }));
  const normC = (s) => String(s).replace(/\s|&|\/|\+/g, '');

  // ---------- 분류 목록 ----------
  let cats = [];
  const DEF = { c1: '생활가전', c2: '레저/차량용품' };   // 처음 고를 값 (마지막에 고른 값을 기억)
  let last = { ...DEF };
  chrome.storage.local.get('cateMoveLast', (r) => { if (r && r.cateMoveLast) last = r.cateMoveLast; });
  const nameOf = (c1, c2) => { const c = cats.find((x) => x.c1 === c1 && x.c2 === c2); return c ? `${c.c1n} > ${c.c2n}` : `${c1 || '없음'} > ${c2 || '없음'}`; };
  function fillC2() {
    const c1 = $('cmC1').value;
    $('cmC2').textContent = '';
    cats.filter((c) => c.c1 === c1).forEach((c) => $('cmC2').append(el('option', { value: c.c2 }, c.c2n)));
    const want = cats.find((c) => c.c1 === c1 && normC(c.c2n) === normC(last.c2));
    if (want) $('cmC2').value = want.c2;
  }
  $('cmC1').onchange = fillC2;
  $('cmC2').onchange = () => {
    const c = cats.find((x) => x.c1 === $('cmC1').value && x.c2 === $('cmC2').value);
    if (c) { last = { c1: c.c1n, c2: c.c2n }; chrome.storage.local.set({ cateMoveLast: last }); }
  };
  async function loadCates() {
    const tab = await adminTab();
    if (!tab) return alert('관리자 상품목록(goods.php) 화면을 띄운 탭에서 눌러 주세요.');
    log('분류 읽는 중…');
    const r = await sendTab(tab.id, { type: 'tnc-bulk-cates' });
    if (!r || !r.ok) throw new Error(r ? r.error : '응답 없음');
    cats = r.cats;
    $('cmC1').textContent = '';
    const c1s = [...new Map(cats.map((c) => [c.c1, c.c1n])).entries()];
    c1s.forEach(([v, n]) => $('cmC1').append(el('option', { value: v }, n)));
    const w = c1s.find(([, n]) => normC(n) === normC(last.c1)) || c1s.find(([, n]) => normC(n) === normC(DEF.c1));
    if (w) $('cmC1').value = w[0];
    fillC2();
    log(`분류 ${c1s.length}개 · 구분2 ${cats.length}개 읽음 → ${nameOf($('cmC1').value, $('cmC2').value)}`, 'ok');
  }

  // ---------- 1. 미리보기 ----------
  let plan = null, busy = false, stop = false;
  async function preview() {
    if (!cats.length) await loadCates();
    if (!cats.length) return;
    const tab = await adminTab();
    if (!tab) return alert('관리자 상품목록(goods.php) 화면을 띄운 탭에서 눌러 주세요.');
    const ck = await sendTab(tab.id, { type: 'tnc-ck-checked' });
    if (!ck || !ck.ok || !ck.codes.length) return alert('관리자 상품목록에서 바꿀 상품을 먼저 체크하세요.');
    log(`체크한 상품 ${ck.codes.length}개 읽는 중…`);
    const r = await sendTab(tab.id, { type: 'tnc-bulk-cate-read', codes: ck.codes });
    if (!r || !r.ok) throw new Error(r ? r.error : '응답 없음');
    const to = { c1: $('cmC1').value, c2: $('cmC2').value };
    plan = { to, rows: r.items.map((it) => ({ ...it, status: it.error ? 'fail' : it.c1 === to.c1 && it.c2 === to.c2 ? 'same' : 'ok', note: it.error || '', check: !it.error && !(it.c1 === to.c1 && it.c2 === to.c2) })) };
    render();
    log(`미리보기: ${plan.rows.filter((x) => x.status === 'ok').length}개를 ${nameOf(to.c1, to.c2)} 로 바꿈 (이미 같은 분류 ${plan.rows.filter((x) => x.status === 'same').length}개)`, 'ok');
  }
  const ST = { ok: '바꿀 대상', same: '이미 같은 분류', work: '… 바꾸는 중', done: '✓ 바꿈', fail: '✗ 실패' };
  function render() {
    const box = $('cmPlan');
    box.textContent = '';
    if (!plan) return;
    box.append(el('div', {}, '바꿀 분류: ', el('b', {}, nameOf(plan.to.c1, plan.to.c2))));
    const t = el('table', {}, el('tr', {}, el('th', {}, ''), el('th', {}, '상품코드 / 상품명'), el('th', {}, '지금 분류'), el('th', {}, '상태')));
    plan.rows.forEach((r) => {
      const c = el('input', { type: 'checkbox' });
      c.checked = r.check; c.disabled = !['ok', 'fail'].includes(r.status) || !!r.error;
      c.onchange = () => { r.check = c.checked; };
      t.append(el('tr', {}, el('td', {}, c), el('td', {}, el('b', {}, r.code), ` ${r.model || ''}`, el('br'), r.name || ''),
        el('td', {}, r.error ? '—' : nameOf(r.c1, r.c2)),
        el('td', { class: r.status === 'done' ? 'ok' : r.status === 'fail' ? 'warn' : '' }, ST[r.status] + (r.note ? ` ${r.note}` : ''))));
    });
    box.append(t);
  }

  // ---------- 2·3. 바꾸기 ----------
  const lock = (on) => { busy = on; ['cmLoad', 'cmPrev', 'cmTest', 'cmAll'].forEach((id) => { $(id).disabled = on; }); $('cmStop').disabled = !on; };
  async function run(mode) {
    if (busy) return;
    if (!plan) return alert('먼저 [1. 체크한 상품 미리보기]를 누르세요.');
    const todo = plan.rows.filter((r) => r.check && ['ok', 'fail'].includes(r.status) && !r.error);
    if (!todo.length) return alert('바꿀 상품이 없습니다.');
    const list = mode === 'test' ? todo.slice(0, 1) : todo;
    const tab = await adminTab();
    if (!tab) return alert('관리자 상품목록(goods.php) 화면을 띄운 탭에서 눌러 주세요.');
    if (!confirm(`${list.length}개 상품의 분류를\n${nameOf(plan.to.c1, plan.to.c2)}\n로 바꿉니다. (이미지·상품설명·렌탈료는 그대로)\n\n진행할까요?`)) return;
    stop = false; lock(true);
    let ok = 0, fail = 0;
    try {
      // 4건씩 동시에 (관리자 화면 읽기 0.14초 · 저장은 응답을 기다리지 않고 0.4초마다 다시 읽어 확인)
      let next = 0;
      const t0 = Date.now();
      await Promise.all(Array.from({ length: Math.min(4, list.length) }, async () => { while (next < list.length) {
        if (stop) return;
        const r = list[next++];
        r.status = 'work'; r.note = ''; render();
        try {
          const res = await sendTab(tab.id, { type: 'tnc-bulk-cate-move', job: { code: r.code, c1: plan.to.c1, c2: plan.to.c2 } });
          if (res && res.ok) { r.status = 'done'; r.c1 = plan.to.c1; r.c2 = plan.to.c2; r.check = false; ok++; log(`✓ ${r.code} ${r.model} → ${nameOf(plan.to.c1, plan.to.c2)}`, 'ok'); }
          else { r.status = 'fail'; r.note = res ? res.error : '응답 없음'; fail++; log(`✗ ${r.code} ${r.note}`, 'err'); }
        } catch (e) { r.status = 'fail'; r.note = e.message; fail++; log(`✗ ${r.code} ${e.message}`, 'err'); }
        render();
      } }));
      if (stop) log('중지했습니다.', 'err');
      log(`분류 바꾸기 끝: 성공 ${ok} · 실패 ${fail} · ${Math.round((Date.now() - t0) / 1000)}초`, fail ? 'err' : 'ok');
    } finally { lock(false); }
  }

  const guard = (fn) => async () => { if (busy) return; lock(true); try { await fn(); } catch (e) { log('실패: ' + e.message, 'err'); } finally { lock(false); } };
  $('cmLoad').onclick = guard(loadCates);
  $('cmPrev').onclick = guard(preview);
  $('cmTest').onclick = () => run('test');
  $('cmAll').onclick = () => run('all');
  $('cmStop').onclick = () => { stop = true; log('중지하는 중… (지금 바꾸는 건은 끝까지 처리합니다)'); };
  $('cmStop').disabled = true;
})();
