// ★ 보람상조피플 휴지통 복원 (엑셀) — 관리자 휴지통(goods_trash.php) 화면에서 실행 (로그인 쿠키 그대로)
// 등록리스트 엑셀(1·2·3구좌)을 넣으면:
//   ① '기존 등록(상품코드)' 칸의 상품코드로 휴지통을 찾음 (코드가 없는 줄은 모델명 + 구좌로 찾되 기본 체크 해제)
//   ② 렌탈사명이 정확히 "보람상조피플"이고 상태가 "삭제"인 것만 대상 (다른 렌탈사는 절대 건드리지 않음)
//   ③ 상태값 → 승인
//   ④ 진열상태 → 진열. 단, 대표썸네일이 없거나 엑셀에 "(숨김)"으로 적힌 코드는 숨김 유지
//   ⑤ 상품목록에서 다시 읽어 결과 확인
(() => {
  if (window.__tncBoramRestore) return;
  window.__tncBoramRestore = true;

  const ADM = '/admin/';
  const RENTAL_NAME = '보람상조피플';
  const ST_RE = /(진열|숨김) (판매|품절|중지) (승인|대기|삭제)/;
  const parse = (html) => new DOMParser().parseFromString(html, 'text/html');
  const get = async (url) => {
    const r = await fetch(url, { credentials: 'include' });
    if (!r.ok) throw new Error(`${url.split('?')[0]} HTTP ${r.status}`);
    const t = await r.text();
    if (t.length < 400 && /관리자만 이용가능|login\.php/.test(t)) throw new Error('관리자 로그인이 풀렸습니다. 다시 로그인한 뒤 F5 하고 실행하세요.');
    return t;
  };
  const sp = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  const norm = (s) => String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9가-힣]/g, '');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  async function pool(list, n, fn) {
    const out = new Array(list.length); let i = 0;
    await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length) { const k = i++; out[k] = await fn(list[k], k); } }));
    return out;
  }

  // ---------- 엑셀 읽기 ----------
  async function readExcel(file) {
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
    const items = [];
    for (const name of wb.SheetNames) {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '' });
      const h = rows.findIndex((r) => r.some((c) => sp(c) === '모델명'));
      if (h < 0) continue;
      const head = rows[h].map(sp);
      const col = (re) => head.findIndex((c) => re.test(c));
      const cCode = col(/^기존 ?등록/), cModel = col(/^모델명$/), cGz = col(/^구좌$/), cName = col(/^상품명$/);
      for (const r of rows.slice(h + 1)) {
        const model = sp(r[cModel]); if (!model) continue;
        const gz = Number((sp(r[cGz]) || sp(r[cName])).match(/(\d)\s*구좌/)?.[1] || 0);
        const raw = cCode >= 0 ? sp(r[cCode]) : '';
        const codes = [...raw.matchAll(/(G\d{6})\s*(\(숨김\))?/g)].map((m) => ({ code: m[1], hidden: !!m[2] }));
        items.push({ file: file.name, model, gz, name: sp(r[cName]), codes });
      }
    }
    return items;
  }

  // ---------- 사이트 조회 ----------
  function rowsOf(d) {
    return [...d.querySelectorAll('input[name="idx[]"]')].map((cb) => {
      const tr = cb.closest('tr'); const tds = [...tr.children].map((td) => sp(td.innerText));
      const text = tds.join(' ');
      return { idx: cb.value, code: (text.match(/G\d{6}/) || [])[0] || '', rental: tds[3] || '', name: tds[5] || '', model: tds[6] || '', text, st: (text.match(ST_RE) || [])[0] || '' };
    });
  }
  const search = async (page, item, kw) => rowsOf(parse(await get(`${ADM}${page}?rowcount=100&search_item=${item}&search_keyword=${encodeURIComponent(kw)}`)));
  async function thumbOf(code) {
    const h = await get(`${ADM}goods_input.php?mode=mod&code=${code}&issue=trash`);
    return (h.match(/name="goods_thum_old" value="([^"]*)"/) || [])[1] || '';
  }

  // ---------- 계획 만들기 ----------
  async function plan(items, log) {
    const jobs = [];
    const seen = new Set();
    // ① 상품코드가 있는 줄
    for (const it of items) for (const c of it.codes) if (!seen.has(c.code)) { seen.add(c.code); jobs.push({ it, code: c.code, hiddenMark: c.hidden, by: 'code' }); }
    // ② 코드가 없는 줄 → 모델명 + 구좌 (기본 체크 해제)
    const noCode = items.filter((it) => !it.codes.length);
    log(`엑셀 ${items.length}줄 · 상품코드 ${jobs.length}개 · 코드 없는 줄 ${noCode.length}개 — 휴지통 조회 중…`);

    await pool(jobs, 6, async (j) => {
      const r = (await search('goods_trash.php', 'goods_code', j.code)).find((x) => x.code === j.code);
      j.row = r || null;
    });
    await pool(noCode, 6, async (it) => {
      const hits = (await search('goods_trash.php', 'goods_modelname', it.model))
        .filter((x) => x.rental === RENTAL_NAME && norm(x.text).includes(norm(it.model)) && (!it.gz || x.text.includes(`${it.gz}구좌`)));
      const live = (await search('goods.php', 'goods_modelname', it.model))
        .filter((x) => x.rental === RENTAL_NAME && (!it.gz || x.text.includes(`${it.gz}구좌`)) && x.st && !x.st.endsWith('삭제'));
      if (hits.length === 1 && !seen.has(hits[0].code)) { seen.add(hits[0].code); jobs.push({ it, code: hits[0].code, hiddenMark: false, by: 'model', row: hits[0], liveDup: live.map((x) => x.code) }); }
      else if (hits.length > 1) jobs.push({ it, code: hits.map((x) => x.code).join(','), by: 'model', row: null, why: `모델명 일치 ${hits.length}개 — 직접 확인` });
    });

    await pool(jobs, 6, async (j) => {
      if (j.why) return;
      if (!j.row) { j.why = '휴지통에 없음'; return; }
      if (j.row.rental !== RENTAL_NAME) { j.why = `렌탈사 다름 (${j.row.rental || '없음'})`; return; }
      if (!j.row.st.endsWith('삭제')) { j.why = `이미 ${j.row.st}`; return; }
      j.thumb = await thumbOf(j.code);
      j.ok = true;
      j.open = j.thumb && !j.hiddenMark ? 'y' : 'n';
      j.note = !j.thumb ? '대표썸네일 없음 → 숨김' : j.hiddenMark ? '엑셀에 (숨김) → 숨김' : '';
      if (j.by === 'model') j.note = ['모델명으로 찾음', j.liveDup && j.liveDup.length ? `같은 모델 사용중: ${j.liveDup.join(',')}` : '', j.note].filter(Boolean).join(' · ');
      j.checked = j.by === 'code';
    });
    return jobs;
  }

  // ---------- 엑셀 없이: 휴지통의 보람상조피플 전체 ----------
  async function planAll(log) {
    log('휴지통에서 보람상조피플 상품을 찾는 중…');
    const byBrand = rowsOf(parse(await get(`${ADM}goods_trash.php?rowcount=1000&brand=1065`)));
    const byName = await search('goods_trash.php', 'goods_name', RENTAL_NAME);
    const map = new Map();
    [...byBrand, ...byName].forEach((r) => { if (r.rental === RENTAL_NAME && r.st.endsWith('삭제')) map.set(r.code, r); });
    const jobs = [...map.values()].map((r) => {
      const gz = Number((r.name.match(/(\d)\s*구좌/) || [])[1] || 0);
      const model = r.model;
      return { it: { model: model || '(모델명 확인)', gz }, code: r.code, row: r, by: 'all', hiddenMark: false };
    });
    log(`휴지통의 보람상조피플 ${jobs.length}개 — 썸네일·중복 확인 중…`);
    await pool(jobs, 6, async (j) => {
      j.thumb = await thumbOf(j.code);
      const live = j.it.model && j.it.gz ? (await search('goods.php', 'goods_modelname', j.it.model))
        .filter((x) => x.rental === RENTAL_NAME && x.text.includes(`${j.it.gz}구좌`) && x.st && !x.st.endsWith('삭제')) : [];
      j.ok = true;
      j.open = j.thumb ? 'y' : 'n';
      j.liveDup = live.map((x) => x.code);
      j.note = [!j.thumb ? '대표썸네일 없음 → 숨김' : '', live.length ? `같은 모델·구좌가 이미 목록에 있음: ${j.liveDup.join(',')} (중복 주의)` : ''].filter(Boolean).join(' · ');
      j.checked = !live.length;      // 목록에 같은 제품이 이미 있으면 기본 체크 해제
    });
    return jobs;
  }

  // ---------- 실행 ----------
  async function modify(item, ids, val) {
    const fd = new FormData();
    ids.forEach((i) => fd.append('idx[]', i));
    fd.append('goods_status_open', item === 'goods_status_open' ? val : 'n');
    fd.append('goods_status_sales', 'y');
    fd.append('goods_status', item === 'goods_status' ? val : 'a');
    const r = await fetch(`${ADM}goods_status_modify_action.php?item=${item}`, { method: 'POST', body: fd, credentials: 'include' });
    const t = await r.text();
    if (!r.ok || !/정상적으로 처리/.test(t)) throw new Error(`${item} 변경 실패 (HTTP ${r.status})`);
  }
  async function run(jobs, log) {
    const sel = jobs.filter((j) => j.ok && j.checked);
    if (!sel.length) return log('체크한 상품이 없습니다.', 'err');
    // 실행 직전에 한 번 더: 렌탈사·삭제 상태 확인
    await pool(sel, 6, async (j) => {
      const r = (await search('goods_trash.php', 'goods_code', j.code)).find((x) => x.code === j.code);
      j.final = r && r.rental === RENTAL_NAME && r.st.endsWith('삭제') && r.idx === j.row.idx;
    });
    const go = sel.filter((j) => j.final);
    if (go.length !== sel.length) log(`${sel.length - go.length}개는 그 사이 상태가 바뀌어 건너뜀`, 'err');
    if (!go.length) return;
    await modify('goods_status', go.map((j) => j.row.idx), 'a');
    log(`상태값 → 승인: ${go.length}개`);
    const show = go.filter((j) => j.open === 'y');
    if (show.length) { await modify('goods_status_open', show.map((j) => j.row.idx), 'y'); log(`진열상태 → 진열: ${show.length}개`); }
    // 확인
    const res = await pool(go, 6, async (j) => {
      const r = (await search('goods.php', 'goods_code', j.code)).find((x) => x.code === j.code);
      const want = `${j.open === 'y' ? '진열' : '숨김'} `;
      return { j, st: r ? r.st : '목록에 없음', good: !!(r && r.st.startsWith(want) && r.st.endsWith('승인')) };
    });
    const bad = res.filter((x) => !x.good);
    log(`완료 — 확인 ${res.length - bad.length}/${res.length}개 정상 (진열 ${show.length} · 숨김 ${go.length - show.length})`, bad.length ? 'err' : 'ok');
    bad.forEach((x) => log(`확인 필요: ${x.j.code} ${x.j.it.model} → ${x.st}`, 'err'));
  }

  // ---------- 화면 (목록 위에 붙는 카드 — 떠 있는 버튼·다른 확장 아이콘과 겹치지 않게) ----------
  const css = `#tnc-rs{margin:12px 0 14px;border:1px solid #cfe3d5;border-left:4px solid #2a9a50;border-radius:8px;background:#fbfdfb;font:12px/1.5 'Malgun Gothic',sans-serif;color:#222}
  #tnc-rs .hd{display:flex;align-items:center;gap:8px;padding:9px 12px;cursor:pointer;user-select:none}
  #tnc-rs .hd b{font-size:13px;color:#1f7a3a} #tnc-rs .hd .sub{color:#777} #tnc-rs .hd .tg{margin-left:auto;color:#2a9a50;font-weight:bold}
  #tnc-rs .bd{display:none;padding:0 12px 12px;border-top:1px solid #e3efe6} #tnc-rs.open .bd{display:block}
  #tnc-rs .bar{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:10px}
  #tnc-rs .bar .sep{width:1px;height:22px;background:#d6e6da;margin:0 4px}
  #tnc-rs button,#tnc-rs label.file{font:12px 'Malgun Gothic',sans-serif;border-radius:5px;padding:6px 12px;cursor:pointer;border:1px solid #2a9a50;line-height:1.2}
  #tnc-rs label.file,#tnc-rs button.sec{background:#fff;color:#1f7a3a} #tnc-rs label.file:hover,#tnc-rs button.sec:hover{background:#eef7f0}
  #tnc-rs button.pri{background:#2a9a50;color:#fff;font-weight:bold} #tnc-rs button.pri:hover{background:#1f7a3a}
  #tnc-rs button:disabled{background:#eee;color:#aaa;border-color:#ddd;cursor:default;font-weight:normal}
  #tnc-rs .fname{color:#555;max-width:320px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  #tnc-rs .sum{margin-top:10px;font-weight:bold} #tnc-rs .tblwrap{max-height:420px;overflow:auto;margin-top:6px;border:1px solid #e3efe6;border-radius:5px}
  #tnc-rs table{border-collapse:collapse;width:100%;background:#fff} #tnc-rs th{position:sticky;top:0;background:#f1f7f2;font-weight:bold}
  #tnc-rs td,#tnc-rs th{border-bottom:1px solid #eee;padding:5px 7px;text-align:left;vertical-align:top}
  #tnc-rs tr.x td{color:#aaa} #tnc-rs .y{color:#1f7a3a;font-weight:bold} #tnc-rs .n{color:#b06000;font-weight:bold}
  #tnc-rs .log{margin-top:8px} #tnc-rs .log div{padding:1px 0} #tnc-rs .log .err{color:#c62828} #tnc-rs .log .ok{color:#1f7a3a;font-weight:bold}`;
  document.head.appendChild(Object.assign(document.createElement('style'), { textContent: css }));
  const box = document.createElement('div'); box.id = 'tnc-rs';
  box.innerHTML = `<div class="hd"><b>♻ 보람상조피플 휴지통 복원</b><span class="sub">렌탈사 보람상조피플 · 휴지통(삭제) 상품만 대상</span><span class="tg">펼치기 ▾</span></div>
    <div class="bd">
      <div class="bar">
        <label class="file">📄 엑셀 고르기<input type="file" accept=".xlsx,.xls" multiple hidden></label>
        <span class="fname">선택된 파일 없음</span>
        <button class="sec" data-a="plan">엑셀로 미리보기</button>
        <span class="sep"></span>
        <button class="sec" data-a="all">엑셀 없이 휴지통 전체 보기</button>
        <span class="sep"></span>
        <button class="pri" data-a="run" disabled>체크한 것 복원</button>
      </div>
      <div class="tbl"></div><div class="log"></div>
    </div>`;
  const anchor = document.forms.ListForm || document.querySelector('table');
  if (anchor) anchor.parentNode.insertBefore(box, anchor); else document.body.prepend(box);
  const hd = box.querySelector('.hd');
  hd.onclick = () => { box.classList.toggle('open'); hd.querySelector('.tg').textContent = box.classList.contains('open') ? '접기 ▴' : '펼치기 ▾'; };
  box.querySelector('input[type=file]').onchange = (e) => {
    const fs = [...e.target.files];
    box.querySelector('.fname').textContent = fs.length ? fs.map((f) => f.name).join(', ') : '선택된 파일 없음';
    box.querySelector('.fname').title = box.querySelector('.fname').textContent;
  };
  const $ = (s) => box.querySelector(s);
  const logEl = $('.log');
  const log = (m, cls) => { const d = document.createElement('div'); d.className = cls || ''; d.textContent = m; logEl.appendChild(d); };
  let jobs = [];

  function draw() {
    const ok = jobs.filter((j) => j.ok), skip = jobs.filter((j) => !j.ok);
    const rows = jobs.map((j, k) => `<tr class="${j.ok ? '' : 'x'}"><td>${j.ok ? `<input type="checkbox" data-k="${k}" ${j.checked ? 'checked' : ''}>` : ''}</td>
      <td>${esc(j.code)}</td><td>${j.it.gz || ''}구좌</td><td>${esc(j.it.model)}</td>
      <td>${j.ok ? `<span class="${j.open === 'y' ? 'y' : 'n'}">승인 + ${j.open === 'y' ? '진열' : '숨김'}</span>` : '건너뜀'}</td>
      <td>${esc(j.ok ? j.note : j.why)}</td></tr>`).join('');
    $('.tbl').innerHTML = `<div class="sum">복원 대상 <b>${ok.length}</b>개 (진열 ${ok.filter((j) => j.open === 'y').length} · 숨김 ${ok.filter((j) => j.open === 'n').length}) · 건너뜀 ${skip.length}개</div>
      <div class="tblwrap"><table><tr><th></th><th>상품코드</th><th>구좌</th><th>모델명</th><th>처리</th><th>메모</th></tr>${rows}</table></div>`;
    box.querySelectorAll('input[data-k]').forEach((c) => { c.onchange = () => { jobs[+c.dataset.k].checked = c.checked; }; });
    $('[data-a="run"]').disabled = !ok.length;
  }

  $('[data-a="plan"]').onclick = async () => {
    const files = [...$('input[type=file]').files];
    logEl.innerHTML = ''; $('.tbl').innerHTML = '';
    if (!files.length) return log('엑셀 파일을 먼저 고르세요.', 'err');
    try {
      const items = (await Promise.all(files.map(readExcel))).flat();
      if (!items.length) return log('엑셀에서 "모델명" 칸을 찾지 못했습니다.', 'err');
      jobs = await plan(items, log);
      draw();
      log('미리보기 완료 — 아직 아무것도 바뀌지 않았습니다. 표를 확인한 뒤 [2. 체크한 것 복원]을 누르세요.', 'ok');
    } catch (e) { log('오류: ' + (e.message || e), 'err'); }
  };
  $('[data-a="all"]').onclick = async () => {
    logEl.innerHTML = ''; $('.tbl').innerHTML = '';
    try {
      jobs = await planAll(log);
      draw();
      log('미리보기 완료 — 아직 아무것도 바뀌지 않았습니다. 중복 주의 표시는 기본 체크 해제돼 있습니다.', 'ok');
    } catch (e) { log('오류: ' + (e.message || e), 'err'); }
  };
  $('[data-a="run"]').onclick = async () => {
    const n = jobs.filter((j) => j.ok && j.checked).length;
    if (!n || !confirm(`보람상조피플 ${n}개를 휴지통에서 복원합니다 (승인 + 진열/숨김). 진행할까요?`)) return;
    $('[data-a="run"]').disabled = true;
    try { await run(jobs, log); } catch (e) { log('오류: ' + (e.message || e), 'err'); }
  };
})();
