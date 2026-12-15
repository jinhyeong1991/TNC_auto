// ★ 엑셀로 분류 일괄 바꾸기 (오른쪽 패널) — 2026-11-30 v0.10.4
//  엑셀(모델명 · 구분1 · 구분2 이름) → 모델명으로 사이트 상품을 찾아 가전종합 구분1·2만 바꿔 다시 저장한다.
//  예) 일괄 등록으로 숨김 등록한 현대유버스 461개 중 "기타 > 기타"로 들어간 쇼케이스 → 주방가전 > 냉장고
//  - 엑셀: 머리글 줄에 "모델" 열과 "구분1"·"구분2" 열 (일괄 등록용 등록리스트에 열 두 개만 더 붙이면 됨). "상품코드" 열이 있으면 그 코드로 바로 씀
//  - 실제 저장은 관리자 탭 안의 bulk_admin.js (tnc-bulk-cates / tnc-bulk-find / tnc-bulk-cate-read / tnc-bulk-cate-move)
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
  const normC = (s) => String(s == null ? '' : s).replace(/\s|&|\/|\+|>/g, '');
  const str = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();

  // ---------- 엑셀 ----------
  //  rows: [{ row, model, code, c1n, c2n }]
  let rows = [];
  $('ceXlPick').onclick = () => $('ceXlFile').click();
  $('ceXlFile').onchange = async () => {
    const f = $('ceXlFile').files[0];
    if (!f) return;
    try {
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
      rows = [];
      for (const sn of wb.SheetNames) {
        const data = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: false, defval: '' });
        let hr = -1;
        for (let r = 0; r < Math.min(data.length, 30); r++) {
          const h = (data[r] || []).map((c) => String(c).replace(/\s+/g, ''));
          if (h.some((c) => /모델/.test(c)) && h.some((c) => /^구분1|^분류1|^1차분류/.test(c)) && h.some((c) => /^구분2|^분류2|^2차분류/.test(c))) { hr = r; break; }
        }
        if (hr < 0) continue;                                   // 구분1·2 열이 없는 시트(이미지 없음·참고 등)는 건너뜀
        const h = data[hr].map((c) => String(c).replace(/\s+/g, ''));
        const mCol = h.findIndex((c) => /모델/.test(c));
        const kCol = h.findIndex((c) => /^상품코드$|^goods_?code$/i.test(c));
        const c1Col = h.findIndex((c) => /^구분1|^분류1|^1차분류/.test(c));
        const c2Col = h.findIndex((c) => /^구분2|^분류2|^2차분류/.test(c));
        for (let r = hr + 1; r < data.length; r++) {
          const d = data[r] || [];
          const model = str(d[mCol]);
          let c1n = str(d[c1Col]), c2n = str(d[c2Col]);
          // "주방가전 > 냉장고" 처럼 한 칸에 둘 다 쓴 경우
          if (!c2n && /[>›]/.test(c1n)) [c1n, c2n] = c1n.split(/\s*[>›]\s*/);
          if (!model || !c1n || !c2n) continue;
          rows.push({ sheet: sn, row: r + 1, model, code: kCol >= 0 ? str(d[kCol]).toUpperCase() : '', c1n, c2n });
        }
      }
      $('ceXlName').textContent = `${f.name} · ${rows.length}줄`;
      $('ceXlName').className = rows.length ? '' : 'warn';
      log(rows.length ? `분류 엑셀: ${f.name} → ${rows.length}줄` : `분류 엑셀: ${f.name} 에서 "모델명 · 구분1 · 구분2" 머리글을 찾지 못했습니다`, rows.length ? 'ok' : 'err');
      plan = null; render();
    } catch (e) { log('엑셀 읽기 실패: ' + e.message, 'err'); }
  };

  // ---------- 1. 미리보기 ----------
  let plan = null, busy = false, stop = false;
  let cats = [];
  const nameOf = (c1, c2) => { const c = cats.find((x) => x.c1 === c1 && x.c2 === c2); return c ? `${c.c1n} > ${c.c2n}` : `${c1 || '없음'} > ${c2 || '없음'}`; };
  async function preview() {
    if (!rows.length) return alert('먼저 [엑셀 고르기]로 모델명 · 구분1 · 구분2 가 있는 엑셀을 고르세요.');
    const tab = await adminTab();
    if (!tab) return alert('관리자 상품목록(goods.php) 화면을 띄운 탭에서 눌러 주세요.');
    log('분류 목록 읽는 중…');
    const cr = await sendTab(tab.id, { type: 'tnc-bulk-cates' });
    if (!cr || !cr.ok) throw new Error(cr ? cr.error : '응답 없음');
    cats = cr.cats;
    // 엑셀 분류 이름 → 코드
    for (const r of rows) {
      const same2 = cats.filter((c) => normC(c.c2n) === normC(r.c2n));
      const hit = same2.find((c) => normC(c.c1n) === normC(r.c1n));
      r.to = hit ? { c1: hit.c1, c2: hit.c2 } : null;
      r.toErr = hit ? '' : same2.length ? `"${r.c1n}" 아래에 "${r.c2n}" 없음` : `구분2 "${r.c2n}" 없음`;
    }
    // 모델명 → 상품코드 (상품코드 열이 있으면 그대로)
    const need = [...new Set(rows.filter((r) => !r.code).map((r) => r.model))];
    log(`모델 ${need.length}개 사이트에서 찾는 중…`);
    const fr = need.length ? await sendTab(tab.id, { type: 'tnc-bulk-find', models: need }) : { ok: true, found: [] };
    if (!fr || !fr.ok) throw new Error(fr ? fr.error : '응답 없음');
    const byModel = new Map(fr.found.map((x) => [x.model, x.list.map((g) => g.code)]));
    const codes = [...new Set(rows.flatMap((r) => (r.code ? [r.code] : byModel.get(r.model) || [])))];
    log(`상품 ${codes.length}개 지금 분류 읽는 중…`);
    const rr = codes.length ? await sendTab(tab.id, { type: 'tnc-bulk-cate-read', codes }) : { ok: true, items: [] };
    if (!rr || !rr.ok) throw new Error(rr ? rr.error : '응답 없음');
    const info = new Map(rr.items.map((x) => [x.code, x]));
    const hiddenOnly = $('ceHiddenOnly').checked;
    const out = [];
    for (const r of rows) {
      const list = r.code ? [r.code] : byModel.get(r.model) || [];
      if (!list.length) { out.push({ ...r, code: '', status: 'nogoods', note: '사이트에 이 모델 상품 없음', check: false }); continue; }
      for (const code of list) {
        const g = info.get(code) || { code, error: '상품을 읽지 못함' };
        const x = { ...r, code, name: g.name || '', c1: g.c1, c2: g.c2, open: g.open, check: false, note: '' };
        if (g.error) { x.status = 'fail'; x.note = g.error; }
        else if (!r.to) { x.status = 'nocate'; x.note = r.toErr; }
        else if (hiddenOnly && g.open !== 'n') { x.status = 'shown'; x.note = '진열 중인 상품 (숨김만 바꾸기)'; }
        else if (g.c1 === r.to.c1 && g.c2 === r.to.c2) x.status = 'same';
        else { x.status = 'ok'; x.check = true; }
        if (list.length > 1) x.note = (x.note ? x.note + ' · ' : '') + `같은 모델 상품 ${list.length}개`;
        out.push(x);
      }
    }
    plan = { rows: out };
    render();
    const n = (s) => out.filter((x) => x.status === s).length;
    log(`미리보기: 바꿀 대상 ${n('ok')} · 이미 같은 분류 ${n('same')} · 진열 중 ${n('shown')} · 상품 없음 ${n('nogoods')} · 분류 이름 틀림 ${n('nocate')}`, 'ok');
  }

  const ST = { ok: '바꿀 대상', same: '이미 같은 분류', shown: '건너뜀', nogoods: '상품 없음', nocate: '분류 이름 확인', work: '… 바꾸는 중', done: '✓ 바꿈', fail: '✗ 실패' };
  function render() {
    const box = $('cePlan');
    box.textContent = '';
    if (!plan) return;
    const all = el('input', { type: 'checkbox' });
    all.checked = plan.rows.some((r) => r.check);
    all.onchange = () => { plan.rows.forEach((r) => { if (['ok', 'fail'].includes(r.status) && r.to) r.check = all.checked; }); render(); };
    const t = el('table', {}, el('tr', {}, el('th', {}, all), el('th', {}, '상품코드 / 모델 / 상품명'), el('th', {}, '지금 분류 → 바꿀 분류'), el('th', {}, '상태')));
    plan.rows.forEach((r) => {
      const c = el('input', { type: 'checkbox' });
      c.checked = r.check; c.disabled = !(['ok', 'fail'].includes(r.status) && r.to);
      c.onchange = () => { r.check = c.checked; };
      t.append(el('tr', {}, el('td', {}, c),
        el('td', {}, el('b', {}, r.code || '—'), ` ${r.model}`, el('br'), r.name || ''),
        el('td', {}, r.c1 ? nameOf(r.c1, r.c2) : '—', el('br'), '→ ', el('b', {}, `${r.c1n} > ${r.c2n}`)),
        el('td', { class: r.status === 'done' ? 'ok' : ['fail', 'nocate', 'nogoods'].includes(r.status) ? 'warn' : '' }, ST[r.status] + (r.note ? ` ${r.note}` : ''))));
    });
    box.append(t);
  }

  // ---------- 2·3. 바꾸기 ----------
  const lock = (on) => { busy = on; ['ceXlPick', 'cePrev', 'ceTest', 'ceAll'].forEach((id) => { $(id).disabled = on; }); $('ceStop').disabled = !on; };
  async function run(mode) {
    if (busy) return;
    if (!plan) return alert('먼저 [1. 미리보기]를 누르세요.');
    const todo = plan.rows.filter((r) => r.check && r.to && r.code && ['ok', 'fail'].includes(r.status));
    if (!todo.length) return alert('바꿀 상품이 없습니다.');
    const list = mode === 'test' ? todo.slice(0, 1) : todo;
    const tab = await adminTab();
    if (!tab) return alert('관리자 상품목록(goods.php) 화면을 띄운 탭에서 눌러 주세요.');
    if (!confirm(`${list.length}개 상품의 분류를 엑셀대로 바꿉니다. (이미지·상품설명·렌탈료·진열상태는 그대로)\n\n진행할까요?`)) return;
    stop = false; lock(true);
    let ok = 0, fail = 0;
    const t0 = Date.now();
    try {
      // 4건씩 동시에 (체크한 상품 분류 바꾸기와 같은 방식)
      let next = 0;
      await Promise.all(Array.from({ length: Math.min(4, list.length) }, async () => { while (next < list.length) {
        if (stop) return;
        const r = list[next++];
        r.status = 'work'; render();
        try {
          const res = await sendTab(tab.id, { type: 'tnc-bulk-cate-move', job: { code: r.code, c1: r.to.c1, c2: r.to.c2 } });
          if (res && res.ok) { r.status = 'done'; r.c1 = r.to.c1; r.c2 = r.to.c2; r.check = false; ok++; log(`✓ ${r.code} ${r.model} → ${r.c1n} > ${r.c2n}`, 'ok'); }
          else { r.status = 'fail'; r.note = res ? res.error : '응답 없음'; fail++; log(`✗ ${r.code} ${r.note}`, 'err'); }
        } catch (e) { r.status = 'fail'; r.note = e.message; fail++; log(`✗ ${r.code} ${e.message}`, 'err'); }
        render();
      } }));
      if (stop) log('중지했습니다.', 'err');
      log(`엑셀 분류 바꾸기 끝: 성공 ${ok} · 실패 ${fail} · ${Math.round((Date.now() - t0) / 1000)}초`, fail ? 'err' : 'ok');
    } finally { lock(false); }
  }

  const guard = (fn) => async () => { if (busy) return; lock(true); try { await fn(); } catch (e) { log('실패: ' + e.message, 'err'); } finally { lock(false); } };
  $('cePrev').onclick = guard(preview);
  $('ceTest').onclick = () => run('test');
  $('ceAll').onclick = () => run('all');
  $('ceStop').onclick = () => { stop = true; log('중지하는 중… (지금 바꾸는 건은 끝까지 처리합니다)'); };
  $('ceStop').disabled = true;
})();
