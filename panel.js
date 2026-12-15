// TNC 자동상품등록 — 오른쪽 사이드 패널
// 1단계: 제품 URL → 대표썸네일(기준 그리드에 맞춘 600×600) · 원본 · 상세페이지(LG 게시판) · 제품정보를 <저장 폴더>\오늘날짜\모델명\ 에 저장
(() => {
  const $ = (id) => document.getElementById(id);
  const el = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') e.className = v; else if (k.startsWith('on')) e[k] = v; else e.setAttribute(k, v);
    }
    kids.flat().forEach((c) => e.append(c instanceof Node ? c : document.createTextNode(String(c))));
    return e;
  };
  const store = {
    get: (k) => new Promise((r) => chrome.storage.local.get(k, (o) => r(o[k]))),
    set: (k, v) => new Promise((r) => chrome.storage.local.set({ [k]: v }, r)),
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  $('ver').textContent = 'v' + chrome.runtime.getManifest().version;

  // ---------- 로그 ----------
  function log(msg, cls) {
    const t = new Date().toLocaleTimeString('ko-KR', { hour12: false });
    $('log').prepend(el('div', cls ? { class: cls } : {}, `[${t}] ${msg}`));
  }

  // ---------- 0. 저장 폴더 ----------
  async function showRoot() {
    const h = await TncFolder.getRoot();
    $('rootName').textContent = h ? `📁 ${h.name}` : '아직 고르지 않음';
    $('rootName').className = h ? '' : 'muted';
  }
  $('rootPick').onclick = async () => {
    try { await TncFolder.pickRoot(); await showRoot(); log('저장 폴더를 정했습니다.', 'ok'); }
    catch (e) { if (e.name !== 'AbortError') log('폴더 고르기 실패: ' + e.message, 'err'); }
  };

  // ---------- 1. 기준 그리드 ----------
  let grid = null; // { box, mode, valign }
  let refCanvas = null;
  const boxInputs = ['boxL', 'boxT', 'boxR', 'boxB'].map($);

  function renderGrid() {
    const c = $('gridView'), ctx = c.getContext('2d'), sc = c.width / TncFit.OUT;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    if (refCanvas) ctx.drawImage(refCanvas, 0, 0, c.width, refCanvas.height * (c.width / refCanvas.width));
    if (grid && grid.box) {
      TncFit.drawGrid(ctx, grid.box, sc);
      boxInputs.forEach((inp, i) => { inp.value = [grid.box.l, grid.box.t, grid.box.r, grid.box.b][i]; });
    }
    if (grid) { $('mode').value = grid.mode || 'fit'; $('valign').value = grid.valign || 'middle'; }
  }
  const saveGrid = () => store.set('tncAutoGrid', grid);

  async function setRef(file) {
    try {
      refCanvas = await TncFit.blobToCanvas(file);
      const box = TncFit.gridFromCanvas(refCanvas);
      if (!box) throw new Error('제품을 찾지 못했습니다 (전부 흰색/투명).');
      grid = { ...(grid || {}), box };
      renderGrid(); saveGrid();
      log(`기준 그리드: 왼 ${box.l} 위 ${box.t} 오 ${box.r} 아 ${box.b} (600 기준)`, 'ok');
    } catch (e) { log('기준 그리드 오류: ' + e.message, 'err'); }
  }
  boxInputs.forEach((inp) => inp.addEventListener('input', () => {
    const v = boxInputs.map((x) => Math.max(0, Math.min(TncFit.OUT, parseInt(x.value, 10) || 0)));
    if (v[2] <= v[0] || v[3] <= v[1]) return;
    grid = { ...(grid || {}), box: { l: v[0], t: v[1], r: v[2], b: v[3] } };
    renderGrid(); saveGrid();
  }));
  $('mode').onchange = $('valign').onchange = () => {
    grid = { ...(grid || {}), mode: $('mode').value, valign: $('valign').value };
    saveGrid();
  };

  function wireDrop(zone, pickBtn, input, onFiles) {
    zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('over'); });
    zone.addEventListener('dragleave', () => zone.classList.remove('over'));
    zone.addEventListener('drop', (e) => { e.preventDefault(); zone.classList.remove('over'); onFiles([...e.dataTransfer.files]); });
    pickBtn.onclick = () => input.click();
    input.onchange = () => { onFiles([...input.files]); input.value = ''; };
  }
  wireDrop($('gridDrop'), $('gridPick'), $('gridFile'), (fs) => fs[0] && setRef(fs[0]));

  // ---------- 2. 제품 URL ----------
  const urlList = () => $('urls').value.split(/\s+/).map((s) => s.trim()).filter(Boolean);
  let stop = false;

  function itemBox(p) {
    const box = el('div', { class: 'item' },
      el('div', {}, el('b', {}, p.model), `  ${p.name}`),
      el('div', { class: 'help' }, `분류: ${p.categoryKo.join(' > ') || p.category} · 대표썸네일 ${p.gallery.length}장`));
    const thumbs = el('div', { class: 'thumbs' });
    box.append(thumbs);
    $('preview').append(box);
    return thumbs;
  }

  async function readAll() {
    const urls = urlList();
    if (!urls.length) return alert('제품 URL을 넣어 주세요.');
    $('preview').textContent = '';
    for (const u of urls) {
      if (!TncLg.isLg(u)) { log(`LG전자 제품 주소가 아닙니다 (지금은 LG전자만): ${u}`, 'err'); continue; }
      try {
        const p = await TncLg.readProduct(u);
        const thumbs = itemBox(p);
        p.gallery.forEach((g) => thumbs.append(el('figure', {}, el('img', { src: g.urls[2] }), `#${g.no}`)));
        log(`${p.model}: 대표썸네일 ${p.gallery.length}장 찾음`);
      } catch (e) { log(`${u}\n  → ${e.message}`, 'err'); }
    }
  }
  $('readBtn').onclick = readAll;

  async function runAll() {
    const urls = urlList();
    if (!urls.length) return alert('제품 URL을 넣어 주세요.');
    if (!grid || !grid.box) return alert('먼저 1번에서 기준 대표썸네일을 넣어 그리드를 만드세요.');
    let root = await TncFolder.ensureRoot();
    if (!root) {
      try { root = await TncFolder.pickRoot(); await showRoot(); }
      catch (e) { return log('저장 폴더를 고르지 않아 멈췄습니다.', 'err'); }
    }
    stop = false;
    $('runBtn').disabled = $('readBtn').disabled = true;
    $('stopBtn').disabled = false;
    $('preview').textContent = '';
    const date = TncFolder.today();
    const opts = { size: 600, mode: grid.mode || 'fit', valign: grid.valign || 'middle' };
    let okN = 0;
    try {
      for (const u of urls) {
        if (stop) { log('중지했습니다.', 'err'); break; }
        if (!TncLg.isLg(u)) { log(`LG전자 제품 주소가 아닙니다 (지금은 LG전자만): ${u}`, 'err'); continue; }
        try {
          const p = await TncLg.readProduct(u);
          if (!p.gallery.length) throw new Error('대표썸네일(gallery)을 찾지 못했습니다.');
          const modelDir = await TncFolder.dirPath(root, [date, p.model]);
          const repDir = await TncFolder.dirPath(modelDir, ['대표']);
          const orgDir = await TncFolder.dirPath(repDir, ['원본']);
          await TncFolder.dirPath(modelDir, ['상세']);
          const thumbs = itemBox(p);
          const saved = [];
          for (const g of p.gallery) {
            if (stop) break;
            const { url, blob, ext } = await TncLg.fetchBest(g.urls);
            await TncFolder.writeFile(orgDir, `${g.no}.${ext}`, blob);
            const src = await TncFit.blobToCanvas(blob);
            const { canvas, note } = TncFit.fit(src, grid.box, opts);
            await TncFolder.writeFile(repDir, `${g.no}.jpg`, await TncFit.toJpeg(canvas));
            saved.push({ no: g.no, src: url, w: src.width, h: src.height, note });
            const view = el('canvas', { width: 200, height: 200 });
            const vctx = view.getContext('2d');
            vctx.drawImage(canvas, 0, 0, 200, 200);
            TncFit.drawGrid(vctx, grid.box, 200 / 600);
            thumbs.append(el('figure', {}, view, `#${g.no} ${src.width}px → 600 · ${note}`));
            await sleep(0);
          }
          const detail = stop ? null : await saveDetailFromBoard(p, modelDir, repDir, thumbs);
          // 다음 단계(관리자 자동 입력)에서 쓸 제품 정보
          const info = { url: p.url, model: p.model, name: p.name, category: p.category, categoryKo: p.categoryKo,
            title: p.title, date, thumbs: saved, detail, specs: p.specs, specFields: TncLg.specFields(p.specs, p.categoryKo),
            savedAt: new Date().toISOString() };
          await TncFolder.writeFile(modelDir, '제품정보.json', new Blob([JSON.stringify(info, null, 2)], { type: 'application/json' }));
          await store.set('tncAutoLast', { date, model: p.model });
          log(`${p.model}: 대표 ${saved.length}장 저장 → ${root.name}\\${date}\\${p.model}\\대표` + (detail && detail.files.length ? ` · 상세 ${detail.files.length}개` : ' · 상세 없음'), 'ok');
          okN++;
        } catch (e) { log(`${u}\n  → ${e.message}`, 'err'); }
      }
    } finally {
      $('runBtn').disabled = $('readBtn').disabled = false;
      $('stopBtn').disabled = true;
    }
    log(`끝: ${okN}/${urls.length}개 제품 저장`, okN ? 'ok' : 'err');
    await loadProducts();
  }
  $('runBtn').onclick = runAll;

  // LG 게시판에서 모델명 글을 찾아 상세페이지·조각·쿠팡용·썸네일 ZIP 저장. 실패해도 대표썸네일 저장은 그대로 둔다.
  const opt = (id) => $(id).checked;
  async function saveDetailFromBoard(p, modelDir, repDir, thumbs) {
    if (!opt('optDetail') && !opt('optPieces') && !opt('optCoupang') && !opt('optZip')) return null;
    try {
      const posts = await TncLgeit.search(p.model, p.category);
      if (!posts.length) { log(`${p.model}: LG 게시판에 글이 없습니다 → 상세 이미지를 3번에 직접 넣어 주세요.`, 'err'); return null; }
      if (posts.length > 1) log(`${p.model}: 게시판 글 ${posts.length}개 — 첫 번째 글 사용 (${posts.map((x) => x.title).join(' / ')})`);
      const post = await TncLgeit.readPost(posts[0]);
      const res = { board: post.menuName, title: post.title, seq: post.seq, files: [] };
      const detDir = await TncFolder.dirPath(modelDir, ['상세']);
      const save = async (dir, f, label) => {
        const { name, blob } = await TncLgeit.downloadFile(post.menu, f.seq);
        await TncFolder.writeFile(dir, name, blob);
        res.files.push(`${label}/${name}`);
        log(`${p.model}: ${label} ${name} (${Math.round(blob.size / 1024)}KB)`, 'ok');
        return blob;
      };
      if (opt('optDetail')) {
        const f = TncLgeit.pickDetail(post);
        if (!f) log(`${p.model}: 글에 om_…_all 상세 이미지가 없습니다 (파일: ${post.files.map((x) => x.name).join(', ') || '없음'})`, 'err');
        else {
          const blob = await save(detDir, f, '상세');
          thumbs.append(el('figure', {}, el('img', { src: URL.createObjectURL(blob), style: 'max-height:200px;object-fit:cover;object-position:top' }), '상세 ' + f.name));
        }
      }
      if (opt('optPieces') && post.htmlImgs.length) {
        const dir = await TncFolder.dirPath(detDir, ['조각']);
        let i = 0;
        for (const u of post.htmlImgs) {
          const name = String(++i).padStart(2, '0') + '_' + decodeURIComponent(u.split('/').pop());
          try { await TncFolder.writeFile(dir, name, await TncLgeit.fetchImage(u)); res.files.push('상세/조각/' + name); }
          catch (e) { log(`${p.model}: 조각 이미지 실패 ${u} (${e.message})`, 'err'); }
        }
        log(`${p.model}: HTML 조각 ${i}장 → 상세\\조각`, 'ok');
      }
      if (opt('optCoupang')) {
        const f = post.files.find((x) => /^coupang/i.test(x.name) && /\.(jpe?g|png|gif)$/i.test(x.name));
        if (f) await save(await TncFolder.dirPath(detDir, ['쿠팡']), f, '상세/쿠팡');
      }
      if (opt('optZip')) {
        const f = post.files.find((x) => /\.zip$/i.test(x.name));
        if (f) await save(await TncFolder.dirPath(repDir, ['LG썸네일']), f, '대표/LG썸네일');
      }
      return res;
    } catch (e) {
      log(`${p.model}: 상세페이지 받기 실패 → ${e.message}`, 'err');
      return null;
    }
  }
  ['optDetail', 'optPieces', 'optCoupang', 'optZip'].forEach((id) => {
    $(id).onchange = () => store.set('tncAutoOpt_' + id, $(id).checked);
    store.get('tncAutoOpt_' + id).then((v) => { if (typeof v === 'boolean') $(id).checked = v; });
  });
  $('stopBtn').onclick = () => { stop = true; };

  // ---------- 3. 상세페이지 (지금은 직접 넣은 파일 저장) ----------
  async function saveDetails(files) {
    files = files.filter((f) => /^image\//.test(f.type));
    if (!files.length) return;
    const last = await store.get('tncAutoLast');
    if (!last) return alert('먼저 2번에서 제품을 한 번 저장하세요 (어느 모델 폴더에 넣을지 정해야 합니다).');
    let root = await TncFolder.ensureRoot();
    if (!root) return alert('저장 폴더 권한이 없습니다. 0번에서 폴더를 다시 고르세요.');
    if (!confirm(`${last.date}\\${last.model}\\상세 폴더에 ${files.length}장을 저장할까요?`)) return;
    const dir = await TncFolder.dirPath(root, [last.date, last.model, '상세']);
    files.sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true }));
    for (const f of files) await TncFolder.writeFile(dir, f.name, f);
    log(`${last.model}: 상세 ${files.length}장 저장`, 'ok');
  }
  wireDrop($('detailDrop'), $('detailPick'), $('detailFile'), saveDetails);

  // 마지막 모델의 상세만 다시 받기 (LG 게시판 로그인 후)
  $('detailAgain').onclick = async () => {
    const last = await store.get('tncAutoLast');
    const root = await TncFolder.ensureRoot();
    if (!last || !root) return alert('먼저 2번에서 제품을 저장하세요.');
    const modelDir = await TncFolder.getDir(root, [last.date, last.model]);
    const info = modelDir && await readInfo(modelDir);
    if (!info) return alert('제품정보.json 을 찾지 못했습니다. 2번을 다시 실행하세요.');
    $('preview').textContent = '';
    const thumbs = itemBox({ model: info.model, name: info.name, categoryKo: info.categoryKo || [], category: info.category, gallery: info.thumbs || [] });
    const repDir = await TncFolder.dirPath(modelDir, ['대표']);
    const detail = await saveDetailFromBoard(info, modelDir, repDir, thumbs);
    if (detail) {
      info.detail = detail;
      await TncFolder.writeFile(modelDir, '제품정보.json', new Blob([JSON.stringify(info, null, 2)], { type: 'application/json' }));
    }
  };
  async function readInfo(modelDir) {
    try { return JSON.parse(await (await TncFolder.readFile(modelDir, '제품정보.json')).text()); } catch (e) { return null; }
  }

  // ---------- 4. 렌탈료 엑셀 ----------
  let book = null;
  $('xlPick').onclick = () => $('xlFile').click();
  $('xlFile').onchange = async () => {
    const f = $('xlFile').files[0];
    $('xlFile').value = '';
    if (!f) return;
    try {
      book = TncExcel.load(await f.arrayBuffer(), f.name);
      $('xlName').textContent = `${f.name} (시트 ${book.sheets.length}개 · ${book.rowCount.toLocaleString()}줄)`;
      $('xlName').className = '';
      log(`엑셀 읽음: ${f.name}`, 'ok');
      if ($('modelIn').value.trim()) prepare();
    } catch (e) { log('엑셀 읽기 실패: ' + e.message, 'err'); }
  };

  // ---------- 5. 관리자 화면에 넣기 ----------
  // 제품 폴더 목록: <저장 폴더>\날짜\모델명 (제품정보.json 있는 것) — 최근 날짜부터
  async function loadProducts() {
    const sel = $('prodSel');
    const root = await TncFolder.getRoot();
    if (!root || (await root.queryPermission({ mode: 'readwrite' })) !== 'granted') return;
    const keep = sel.value;
    sel.length = 0;
    const dates = (await TncFolder.listDirs(root)).filter((d) => /^\d{8}$/.test(d)).reverse().slice(0, 14);
    for (const d of dates) {
      const dd = await TncFolder.getDir(root, [d]);
      for (const m of await TncFolder.listDirs(dd)) sel.add(new Option(`${d} \\ ${m}`, `${d}/${m}`));
    }
    if (!sel.length) sel.add(new Option('— 먼저 2번에서 저장 —', ''));
    const last = await store.get('tncAutoLast');
    sel.value = keep && [...sel.options].some((o) => o.value === keep) ? keep : last ? `${last.date}/${last.model}` : sel.options[0].value;
    if (!sel.value) sel.selectedIndex = 0;
    onProdChange();
  }
  $('prodReload').onclick = async () => { if (!(await TncFolder.ensureRoot())) return alert('0번에서 저장 폴더를 고르세요.'); loadProducts(); };
  let cur = null; // { dir, info, rep:[names], det:[names] }
  async function onProdChange() {
    cur = null;
    $('prep').textContent = '';
    const v = $('prodSel').value;
    if (!v) return;
    const root = await TncFolder.getRoot();
    const dir = await TncFolder.getDir(root, v.split('/'));
    const info = dir && await readInfo(dir);
    const rep = await TncFolder.getDir(dir, ['대표']), det = await TncFolder.getDir(dir, ['상세']);
    cur = { dir, info: info || { model: v.split('/')[1] },
      rep: rep ? (await TncFolder.listFiles(rep)).filter((n) => /\.(jpe?g|png)$/i.test(n)) : [],
      det: det ? (await TncFolder.listFiles(det)).filter((n) => /\.(jpe?g|png|gif)$/i.test(n)) : [] };
    $('modelIn').value = cur.info.model || '';
    if (book) prepare();
  }
  $('prodSel').onchange = onProdChange;

  // 미리보기 = 넣을 값 정리 (렌탈료 선택지 · 스펙 표). 여기서 고친 값이 그대로 들어간다.
  let plan = null;
  const fmt = (n) => Number(n).toLocaleString();
  async function prepare() {
    $('prep').textContent = '';
    plan = null;
    const model = $('modelIn').value.trim();
    if (!model) return alert('모델명을 넣거나 제품 폴더를 고르세요.');
    const info = cur && cur.info && TncExcel.normModel(cur.info.model) === TncExcel.normModel(model) ? cur.info : null;
    plan = { model, info, groups: [], specs: {} };
    // 렌탈료
    const box = $('prep');
    if (!book) box.append(el('div', { class: 'grp warn' }, '렌탈료: 4번에서 엑셀을 고르면 모델명으로 찾습니다.'));
    else {
      const found = TncExcel.find(book, model).filter((r) => r.groups.length);
      found.forEach((r) => r.groups.forEach((g) => plan.groups.push({ ...g, sheet: r.sheet, layout: r.layout })));
      if (!plan.groups.length) box.append(el('div', { class: 'grp warn' }, `렌탈료: 엑셀에서 "${model}" 을(를) 찾지 못했습니다.`));
      else {
        box.append(el('div', { class: 'grp' }, el('b', {}, `렌탈료 (${found.map((r) => `${r.sheet} 시트 · ${r.layout}`).join(', ')})`)));
        const periods = [...new Set(plan.groups.flatMap((g) => Object.keys(g.fees).map(Number)))].sort((a, b) => a - b);
        const t = el('table', {}, el('tr', {}, el('th', {}, ''), el('th', {}, '선택지'), ...periods.map((p) => el('th', {}, `${p}개월`)), el('th', {}, '관리')));
        plan.groups.forEach((g, i) => {
          const rd = el('input', { type: 'radio', name: 'feeGrp', value: String(i) });
          if (i === 0) rd.checked = true;
          t.append(el('tr', {}, el('td', {}, rd), el('td', {}, g.label + (g.conflict ? ' ⚠값 충돌' : '')),
            ...periods.map((p) => el('td', {}, g.fees[p] ? fmt(g.fees[p]) : '-')), el('td', {}, g.visit || '')));
        });
        const pr = el('tr', {}, el('td', {}, ''), el('td', {}, '넣을 기간'), ...periods.map((p) => {
          const c = el('input', { type: 'checkbox', class: 'perChk', value: String(p) });
          c.checked = true;
          return el('td', {}, c);
        }), el('td', {}, ''));
        t.append(pr);
        box.append(t);
        if (plan.groups.length > 1) box.append(el('div', { class: 'grp warn' }, `선택지가 ${plan.groups.length}개입니다. 등록할 줄을 고르세요.`));
        box.querySelectorAll('input[name=feeGrp]').forEach((r) => (r.onchange = updateName));
      }
    }
    // 스펙
    if (info) {
      let specs = { ...(info.specFields || TncLg.specFields(info.specs || [], info.categoryKo)) };
      if ($('useAi').checked) {
        try {
          log(`${model}: AI가 스펙 정리 중… (10~30초)`);
          specs = { ...specs, ...(await aiSpecs(info)) };
          log(`${model}: AI 스펙 정리 완료`, 'ok');
        } catch (e) { log('AI 스펙 실패 (표에서 읽은 값 사용): ' + e.message, 'err'); }
      }
      plan.specInputs = {};
      const t = el('table', {}, el('tr', {}, el('th', {}, '칸'), el('th', {}, '넣을 값 (수정 가능)')));
      SPEC_LABELS.forEach(([name, label]) => {
        const inp = el('input', { type: 'text', value: specs[name] || '' });
        plan.specInputs[name] = inp;
        t.append(el('tr', {}, el('th', {}, label), el('td', {}, inp)));
      });
      box.append(el('div', { class: 'grp' }, el('b', {}, '스펙 (LG 제품 페이지)')), t);
      box.append(el('div', { class: 'grp' }, `이미지: 대표 ${cur.rep.length}장 (${cur.rep.slice(0, 6).join(', ')}) · 상세 ${cur.det.length}장 (${cur.det.join(', ') || '없음'})`));
      if (!cur.det.length) box.append(el('div', { class: 'grp warn' }, '상세 폴더가 비어 있습니다 → 3번 [마지막 모델 상세만 다시 받기] 또는 직접 넣기'));
    } else {
      box.append(el('div', { class: 'grp warn' }, '스펙·이미지: 이 모델의 제품 폴더(제품정보.json)가 없습니다. 위에서 제품 폴더를 고르세요.'));
    }
    updateName();
  }
  $('prepBtn').onclick = prepare;

  // 상품명 제안: LG전자 구독 {LG 제품명} ({서비스}서비스 / {방문주기}관리)
  function updateName() {
    if (!plan) return;
    const g = selGroup();
    const base = plan.info ? (plan.info.name || '').replace(/^LG\s*/, '') : '';
    const svc = g && g.service ? `${g.service}서비스` : '';
    const visit = g && g.visit ? (/자가|셀프/.test(g.visit) ? '자가관리' : `${g.visit}관리`) : '';
    const tail = [svc, visit].filter(Boolean).join(' / ');
    $('nameIn').value = `LG전자 구독 ${base} ${plan.model}`.replace(/\s+/g, ' ').trim() + (tail ? ` (${tail})` : '');
  }
  function selGroup() {
    const r = document.querySelector('input[name=feeGrp]:checked');
    return r && plan ? plan.groups[Number(r.value)] : null;
  }

  const SPEC_LABELS = [['spec_03', '품목'], ['spec_04', '색상'], ['spec_05', '크기'], ['spec_08', '스탠드 제외 크기'], ['spec_09', '화면크기'],
    ['spec_10', '무게'], ['spec_12', '면적'], ['spec_15', '용량'], ['spec_16', '소비전력'], ['spec_17', '에너지효율등급'], ['spec_18', '출시년월'],
    ['spec_19', '기능'], ['spec_20', '타입'], ['spec_22', '필터구성'], ['spec_23', '도어수'], ['spec_27', '재질'], ['spec_30', '기타'], ['spec_32', '해상도']];

  // LG전자 추가안내정보 양식 (총 케어솔루션 요금 = 가장 긴 약정 요금 × 개월수)
  function lgBriefing(rows, visit) {
    const last = rows.reduce((a, b) => (b.period > a.period ? b : a));
    const years = last.period / 12;
    const v = !visit ? '' : /자가|셀프/.test(visit) ? '자가관리' : visit.replace(/(\d+개월)\s*방문.*/, '$1 방문');
    return [
      `총 케어솔루션 요금 ${fmt(last.price * last.period)}원 (${years}년약정기준${v ? '/' + v + ' 기준' : ''})`,
      '- 대표요금제 기준이며 요금제에 따라 케어솔루션 총비용이 다를 수 있음',
      `- ${years}년동안 무상 A/S(계약기간 내)`,
      '- 초기 구입비용 0원(60개월 분할납부)',
      '',
      "※총 계약기간 동안 상품의 소유권은 'LG전자'에게 있습니다.",
      '※분실료 기준 : 상품판매가-{(상품판매가÷60개월)×사용개월수},',
      '파손의 경우 분실료의 50%',
      '※의무 사용기간 내에 해지 시 위약금 등 비용이 발생할 수 있으며',
      '의무 사용기간이 경과하였더라도, 계약기간 이내에 해지할 경우',
      '철거료 등 부대비용이 일부 발생할 수 있습니다.',
      '※제휴카드의 전월 실적에 따라 월 케어솔루션 요금이 청구할인됩니다.',
    ].join('\n');
  }

  async function fileToDataUrl(file) {
    return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
  }
  async function adminTab() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !/^https:\/\/devadmin\.tncrental\.co\.kr\/admin\/goods_input\.php/.test(tab.url || '')) return null;
    return tab;
  }
  const sendTab = (tabId, msg) => new Promise((resolve, reject) => chrome.tabs.sendMessage(tabId, msg, (res) => {
    if (chrome.runtime.lastError) return reject(new Error('관리자 화면과 연결이 안 됩니다. 상품수정 화면을 새로고침(F5)한 뒤 다시 누르세요.'));
    resolve(res);
  }));

  $('fillBtn').onclick = async () => {
    if (!plan) await prepare();
    if (!plan) return;
    const tab = await adminTab();
    if (!tab) return alert('지금 보고 있는 탭이 관리자 상품 등록/수정 화면(goods_input.php)이 아닙니다.');
    const info = await sendTab(tab.id, { type: 'tnc-auto-info' });
    const parts = { basic: $('pBasic').checked, cats: $('pCats').checked, filter: $('pFilter').checked, images: $('pImages').checked,
      desc: $('pDesc').checked, spec: $('pSpec').checked, rental: $('pRental').checked };
    const g = selGroup();
    const periods = [...document.querySelectorAll('.perChk:checked')].map((c) => Number(c.value));
    const rows = g ? periods.filter((p) => g.fees[p]).map((p) => ({ period: p, price: g.fees[p] })) : [];
    if (parts.rental && !rows.length) { if (!confirm('넣을 렌탈료가 없습니다 (엑셀에서 못 찾음). 렌탈료 빼고 넣을까요?')) return; parts.rental = false; }
    const specs = {};
    if (plan.specInputs) Object.entries(plan.specInputs).forEach(([n, inp]) => { if (inp.value.trim()) specs[n] = inp.value.trim(); });
    const sum = [`상품 ${info.code} (${info.model || '모델명 없음'})`, `→ 모델 ${plan.model}`,
      rows.length ? `렌탈료 ${rows.map((r) => `${r.period}개월 ${fmt(r.price)}`).join(' · ')}${g.visit ? ' / ' + g.visit : ''}` : '렌탈료 없음'];
    if (!confirm(`관리자 화면에 넣을까요? (저장은 하지 않습니다)\n\n${sum.join('\n')}`)) return;

    $('fillBtn').disabled = true;
    try {
      const job = { model: plan.model, parts, specs, specClear: $('specClear').checked, descReplace: $('descReplace').checked, images: [], detail: [],
        brandName: 'LG전자', goodsName: $('pName').checked ? $('nameIn').value.trim() : '', nameOverwrite: true,
        cats: { names: plan.info ? [...(plan.info.categoryKo || []), plan.info.name || ''] : [], one: 'lg' } };
      if (cur && cur.dir) {
        const rep = await TncFolder.getDir(cur.dir, ['대표']), det = await TncFolder.getDir(cur.dir, ['상세']);
        if (parts.images && rep) for (const n of cur.rep.slice(0, 6)) job.images.push({ name: n, dataUrl: await fileToDataUrl(await TncFolder.readFile(rep, n)) });
        if (parts.desc && det) for (const n of cur.det) job.detail.push({ name: n, dataUrl: await fileToDataUrl(await TncFolder.readFile(det, n)) });
      }
      if (rows.length) job.rental = { brand: '1002', rows, visit: g.visit || '', briefing: lgBriefing(rows, g.visit) };
      const base = $('feeBase').value;
      const cap = parseFloat(String(specs.spec_15 || '').replace(/,/g, ''));
      job.filter = { brand: 'LG전자', fee: !rows.length ? null : base === 'min' ? Math.min(...rows.map((r) => r.price)) : (rows.find((r) => r.period === +base) || {}).price,
        capacity: isNaN(cap) ? null : cap, text: [plan.info && plan.info.name, plan.info && plan.info.title, ...Object.values(specs)].filter(Boolean).join(' ') };
      log(`관리자 화면에 넣는 중… (${info.code})`);
      const res = await sendTab(tab.id, { type: 'tnc-auto-fill', job });
      if (!res || !res.ok) throw new Error(res ? res.error : '응답 없음');
      res.log.forEach((l) => log(l.msg, l.cls));
    } catch (e) { log('관리자 화면 넣기 실패: ' + e.message, 'err'); }
    finally { $('fillBtn').disabled = false; }
  };

  // ---------- AI 스펙 (선택) ----------
  const AI_MAP = { item: 'spec_03', color: 'spec_04', size: 'spec_05', size_no_stand: 'spec_08', screen_size: 'spec_09', weight: 'spec_10', area: 'spec_12',
    capacity: 'spec_15', power: 'spec_16', energy_grade: 'spec_17', release_ym: 'spec_18', features: 'spec_19', type: 'spec_20', filter: 'spec_22',
    doors: 'spec_23', material: 'spec_27', other: 'spec_30', resolution: 'spec_32' };
  const AI_PROMPT = `당신은 가전·렌탈 상품의 스펙 정리기입니다. 아래 LG전자 제품 스펙표를 읽어 JSON 객체 하나로만 답하세요.
규칙: 보이는 값만 쓰고 추측하지 마세요. 없으면 "". 값은 한국어 표기 그대로, 단위를 붙입니다.
필드: item(품목 예: 냉장고), color(색상), size(제품 크기 "555x1,573x637mm (WxHxD)" 형식, 원본 순서 그대로 괄호에 표시), size_no_stand(스탠드 제외 크기),
screen_size(화면 크기), weight(무게 예: 46kg), area(사용면적), capacity(용량 예: "241L (냉장:185L / 냉동 56L)"), power(소비전력 예: "28.9 kWh/월"),
energy_grade(예: 2등급), release_ym(예: "2025년 06월"), features(값이 O 인 주요 기능만 쉼표로 10개 안팎), type(설치 타입/형태), filter(필터구성),
doors(도어수 예: 2도어), material(재질), resolution(해상도), other(위에 없는 중요한 사양 한 줄).`;
  async function aiSpecs(info) {
    const { tncAutoAiKey: key, tncAutoAiModel: model } = await new Promise((r) => chrome.storage.local.get(['tncAutoAiKey', 'tncAutoAiModel'], r));
    if (!key) throw new Error('⚙ 설정에 Gemini API 키가 없습니다');
    const text = (info.specs || []).map((s) => `${s.group} | ${s.key} : ${s.value}`).join('\n');
    if (!text) throw new Error('저장된 스펙표가 없습니다 (2번을 다시 실행하세요)');
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model || 'gemini-2.5-flash')}:generateContent?key=${encodeURIComponent(key)}`;
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts: [{ text: AI_PROMPT }, { text: `제품: ${info.title}\n\n${text}` }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0 } }) });
    const body = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status} ${body.slice(0, 150)}`);
    const out = JSON.parse(body).candidates[0].content.parts.map((p) => p.text || '').join('');
    const data = JSON.parse(out.match(/\{[\s\S]*\}/)[0]);
    const specs = {};
    Object.entries(AI_MAP).forEach(([k, n]) => { if (data[k]) specs[n] = String(data[k]).trim(); });
    return specs;
  }
  $('aiSave').onclick = async () => {
    await new Promise((r) => chrome.storage.local.set({ tncAutoAiKey: $('aiKey').value.trim(), tncAutoAiModel: $('aiModel').value.trim() }, r));
    log('AI 설정을 저장했습니다.', 'ok');
  };
  $('useAi').onchange = () => store.set('tncAutoUseAi', $('useAi').checked);

  // ---------- 시작 ----------
  (async () => {
    await showRoot();
    grid = (await store.get('tncAutoGrid')) || null;
    renderGrid();
    const s = await new Promise((r) => chrome.storage.local.get(['tncAutoAiKey', 'tncAutoAiModel', 'tncAutoUseAi'], r));
    $('aiKey').value = s.tncAutoAiKey || '';
    $('aiModel').value = s.tncAutoAiModel || '';
    $('useAi').checked = !!s.tncAutoUseAi;
    await loadProducts();
  })();
})();
