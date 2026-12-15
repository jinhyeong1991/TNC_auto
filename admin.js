// 상품 등록/수정 화면(goods_input.php)에서 실행 — 오른쪽 패널(panel.js)이 보낸 값으로 화면 칸을 채운다.
// 저장은 하지 않는다: 값을 넣은 뒤 사용자가 화면을 확인하고 렌탈사 [등록]/[수정], [저장 후 현재페이지]를 누른다.
(() => {
  if (window.__tncAutoAdmin) return;
  window.__tncAutoAdmin = true;

  const UPLOAD_URL = '/SE/photo_uploader/popup/file_uploader_html5.php';
  const MAX_BYTES = 10 * 1024 * 1024;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const form = () => document.forms.modifyForm || document.getElementById('modifyForm');
  const code = () => (form() && form().goods_code ? form().goods_code.value : new URLSearchParams(location.search).get('code')) || '';

  // 사람이 입력한 것처럼 값 넣기 (jQuery change 핸들러도 돌도록 이벤트 발생)
  function setVal(e, v) {
    if (!e) return false;
    e.value = v;
    e.dispatchEvent(new Event('input', { bubbles: true }));
    e.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }
  async function waitFor(fn, ms = 6000) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { const v = fn(); if (v) return v; await sleep(150); }
    return null;
  }
  const dataUrlToFile = async (u, name) => {
    const blob = await (await fetch(u)).blob();
    return new File([blob], name, { type: blob.type || 'image/jpeg' });
  };

  // ---------- 브랜드(goods_rental): [브랜드 선택] 팝업과 같은 검색 → '승인' 상태 이름이 같은 것 ----------
  const normB = (s) => String(s).replace(/\s|\(|\)|㈜|주식회사/g, '').toLowerCase();
  async function setBrand(name) {
    const html = await (await fetch('/admin/goods_brand_select.php?search_item=rental_name&search_keyword=' + encodeURIComponent(name), { credentials: 'include' })).text();
    const rows = [...html.matchAll(/<tr>\s*<td>\s*\d+\s*<\/td>\s*<td>(RN\d+)<\/td>\s*<td>([^<]*)<\/td>\s*<td><span class='label[^']*'>([^<]*)<\/span><\/td>/g)]
      .map((m) => ({ code: m[1], name: m[2].trim(), status: m[3].trim() }));
    const hit = rows.find((r) => r.status === '승인' && normB(r.name) === normB(name));
    if (!hit) return `브랜드 "${name}" 승인 항목을 못 찾음 → [브랜드 선택]에서 직접 고르세요`;
    setVal(document.getElementById('goods_rental'), hit.code);
    setVal(document.getElementById('goods_rental_name'), hit.name);
    return `브랜드 ${hit.name} (${hit.code})`;
  }

  // ---------- 분류: 구분1 마다 구분2 목록(goods_category2_list.php)을 받아 이름이 같은 구분2를 찾는다 ----------
  async function cate2List(site, c1) {
    const t = await (await fetch(`/admin/goods_category2_list.php?site=${site}&cate=${c1}`, { credentials: 'include' })).text();
    try { return JSON.parse(t).list || []; } catch (e) { return (Function('return (' + t + ')')() || {}).list || []; }
  }
  const normC = (s) => String(s).replace(/[˚°]/g, '도').replace(/\s|&|\//g, '');
  async function findCate(site, sel1, names) {
    const c1s = [...sel1.options].filter((o) => o.value);
    const want = names.map(normC).filter(Boolean);
    let best = null;
    for (const o of c1s) {
      for (const c2 of await cate2List(site, o.value)) {
        const n = normC(c2.name);
        // 1순위: 이름이 똑같음, 2순위: 제품 이름 안에 구분2 이름이 들어 있음(긴 것 우선)
        const score = want.some((w) => w === n) ? 1000 + n.length : want.some((w) => w.includes(n)) ? n.length : 0;
        if (score && (!best || score > best.score)) best = { c1: o.value, c1n: o.text.trim(), c2: c2.code, c2n: c2.name, score };
      }
    }
    // 구분2가 안 맞으면 구분1 이름만이라도 같은 것 (예: LG 공기청정기 > 구분2는 직접)
    if (!best) {
      const o = c1s.find((x) => want.includes(normC(x.text)));
      if (o) best = { c1: o.value, c1n: o.text.trim(), c2: '', c2n: '(구분2 직접 선택)', score: 0 };
    }
    return best;
  }
  async function setCate(sel1, sel2Name, hit) {
    setVal(sel1, hit.c1);
    if (!hit.c2) return true;
    const sel2 = await waitFor(() => { const s = form()[sel2Name]; return s && [...s.options].some((o) => o.value === hit.c2) ? s : null; });
    if (!sel2) return false;
    setVal(sel2, hit.c2);
    return true;
  }
  async function fillCats(job, log) {
    const f = form();
    const names = job.cats.names || [];
    const all = await findCate('all', f.goods_all_cate1, names);
    if (all && await setCate(f.goods_all_cate1, 'goods_all_cate2', all)) log(`가전종합 분류: ${all.c1n} > ${all.c2n}`, 'ok');
    else log(`가전종합 분류를 못 찾음 (${names.join(', ')}) → 직접 고르세요`, 'err');
    let one = null;
    const site = job.cats.one;
    if (site && f[`goods_${site}_cate1`]) {
      const radio = [...document.querySelectorAll('input[name=goods_one_brand]')].find((r) => r.value === site);
      if (radio && !radio.checked) { radio.checked = true; radio.dispatchEvent(new Event('click', { bubbles: true })); radio.dispatchEvent(new Event('change', { bubbles: true })); }
      one = await findCate(site, f[`goods_${site}_cate1`], names);
      if (one && await setCate(f[`goods_${site}_cate1`], `goods_${site}_cate2`, one)) log(`단독몰 분류: ${one.c1n} > ${one.c2n}`, 'ok');
      else log(`단독몰 분류를 못 찾음 (${names.join(', ')}) → 직접 고르세요`, 'err');
    }
    return { all, one, site };
  }

  // ---------- 필터: 필터 [관리] 팝업 HTML 을 읽어 그룹(브랜드/용량/타입/월렌탈료…)별로 맞는 체크박스 값을 고른다 ----------
  async function filterGroups(url) {
    const html = await (await fetch(url, { credentials: 'include' })).text();
    const d = new DOMParser().parseFromString(html, 'text/html');
    return [...d.querySelectorAll('#ncp_tbl tr')].map((tr) => ({
      title: (tr.querySelector('th') ? tr.querySelector('th').textContent : '').trim(),
      opts: [...tr.querySelectorAll("input[name='goods_filter[]']")].map((c) => {
        const lb = d.querySelector(`label[for="${c.id}"]`);
        return { value: c.value, label: (lb ? lb.textContent : c.value.replace(/\*/g, '')).trim() };
      }).filter((o) => o.label),
    })).filter((g) => g.opts.length);
  }
  // "~100L" "101~300L" "901L~" "1~2만원" "10만원 이상" → { lo, hi }
  function rangeOf(label) {
    const s = label.replace(/\s|,/g, '');
    const unit = /만원/.test(s) ? 10000 : 1;
    const m = s.match(/^(\d+(?:\.\d+)?)?[^\d~]*~(\d+(?:\.\d+)?)?/);
    if (m && (m[1] || m[2])) return { lo: m[1] ? +m[1] * unit : -Infinity, hi: m[2] ? +m[2] * unit : Infinity };
    const up = s.match(/^(\d+(?:\.\d+)?)[^\d]*이상/);
    if (up) return { lo: +up[1] * unit, hi: Infinity };
    const dn = s.match(/^(\d+(?:\.\d+)?)[^\d]*(이하|미만)/);
    if (dn) return { lo: -Infinity, hi: +dn[1] * unit };
    return null;
  }
  function pickRange(opts, x) {
    if (x == null || isNaN(x)) return null;
    const rs = opts.map((o) => ({ o, r: rangeOf(o.label) })).filter((v) => v.r);
    // 경계값(예: 20,000원)은 "1~2만원"과 "2~3만원" 둘 다 걸리므로 아래 끝이 같은 쪽(2~3만원)을 먼저 본다
    return (rs.find((v) => x >= v.r.lo && x < v.r.hi) || rs.find((v) => x >= v.r.lo && x <= v.r.hi) || {}).o || null;
  }
  function chooseFilters(groups, ctx) {
    const picked = [];
    const text = normB(ctx.text || '');
    for (const g of groups) {
      let hit = [];
      if (/브랜드|제조사/.test(g.title)) hit = g.opts.filter((o) => normB(o.label) === normB(ctx.brand));
      else if (/렌탈료|월\s*요금|가격/.test(g.title)) hit = [pickRange(g.opts, ctx.fee)].filter(Boolean);
      else if (/용량/.test(g.title)) hit = [pickRange(g.opts, ctx.capacity)].filter(Boolean);
      else hit = g.opts.filter((o) => normB(o.label).length >= 2 && text.includes(normB(o.label)));
      hit = [...new Map(hit.map((o) => [o.value, o])).values()];
      if (hit.length) picked.push({ title: g.title, opts: hit });
    }
    return picked;
  }
  async function fillFilters(job, cats, log) {
    const f = form();
    const ctx = job.filter;
    const sets = [];
    const a1 = f.goods_all_cate1.value, a2 = f.goods_all_cate2.value;
    if (a1) {
      sets.push(['goods_filter', '가전종합 1차', `/admin/goods_filter.php?goods=${code()}&depth=1&all1=${a1}&all2=${a2}`]);
      sets.push(['goods_filter2', '가전종합 2차', `/admin/goods_filter.php?goods=${code()}&depth=2&all1=${a1}&all2=${a2}`]);
    }
    if (cats && cats.site && f[`goods_${cats.site}_cate1`] && f[`goods_${cats.site}_cate1`].value) {
      const o1 = f[`goods_${cats.site}_cate1`].value, o2 = f[`goods_${cats.site}_cate2`].value;
      sets.push(['goods_filter_one', '단독몰 1차', `/admin/goods_filter_one.php?goods=${code()}&depth=1&one1=${o1}&one2=${o2}`]);
      sets.push(['goods_filter_one2', '단독몰 2차', `/admin/goods_filter_one.php?goods=${code()}&depth=2&one1=${o1}&one2=${o2}`]);
    }
    for (const [name, label, url] of sets) {
      const groups = await filterGroups(url);
      if (!groups.length) { log(`필터 ${label}: 이 분류에는 선택지가 없음`); continue; }
      const picked = chooseFilters(groups, ctx);
      const values = picked.flatMap((p) => p.opts.map((o) => o.value));
      // 팝업 [저장]과 같은 모양: 앞에 공백 하나 + ", " 로 연결
      setVal(f[name], values.length ? ' ' + values.join(', ') : '');
      const missed = groups.filter((g) => !picked.some((p) => p.title === g.title)).map((g) => g.title);
      log(`필터 ${label}: ` + (picked.length ? picked.map((p) => `${p.title}=${p.opts.map((o) => o.label).join('/')}`).join(', ') : '고른 것 없음')
        + (missed.length ? `  (못 고름: ${missed.join(', ')})` : ''), missed.length ? 'err' : 'ok');
    }
  }

  // ---------- 이미지: 대표 01 → 대표 썸네일, 02~06 → 상세이미지 #1~#5 ----------
  const IMG_SLOTS = ['goods_thum[]', 'goods_image_1[]', 'goods_image_2[]', 'goods_image_3[]', 'goods_image_4[]', 'goods_image_5[]'];
  function setFileInput(input, file) {
    const dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  async function fillImages(job, log) {
    let n = 0;
    for (let i = 0; i < job.images.length && i < IMG_SLOTS.length; i++) {
      const input = document.querySelector(`input[type=file][name="${IMG_SLOTS[i]}"]`);
      if (!input) { log(`${IMG_SLOTS[i]} 칸 없음`, 'err'); continue; }
      setFileInput(input, await dataUrlToFile(job.images[i].dataUrl, job.images[i].name));
      n++;
    }
    log(`대표 썸네일 + 상세이미지 #1~#${n - 1} 칸에 ${n}장 넣음`, 'ok');
  }

  // ---------- 상품설명: 상세 이미지를 에디터 업로드 주소로 올리고 본문에 넣는다 ----------
  async function toJpegUnder(file) {
    const bmp = await createImageBitmap(file);
    let scale = 1;
    for (let round = 0; round < 8; round++) {
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(bmp, 0, 0, c.width, c.height);
      for (const q of [0.92, 0.85, 0.75]) {
        const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', q));
        if (b && b.size <= MAX_BYTES) return new File([b], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
      }
      scale *= 0.85;
    }
    throw new Error(file.name + ': 10MB 이하로 줄이지 못했습니다');
  }
  async function uploadToEditor(file) {
    if (!/\.(jpe?g|png|gif|bmp)$/i.test(file.name) || file.size > MAX_BYTES) file = await toJpegUnder(file);
    const res = await fetch(UPLOAD_URL, {
      method: 'POST', credentials: 'include',
      headers: { 'file-name': encodeURIComponent(file.name), 'file-size': String(file.size), 'file-type': file.type || 'application/octet-stream' },
      body: file,
    });
    const text = await res.text();
    const m = text.match(/sFileURL=([^&\s]+)/);
    if (!res.ok || !m) throw new Error(file.name + ': 업로드 실패 (' + res.status + ') ' + text.slice(0, 80));
    return { url: decodeURIComponent(m[1]), name: file.name };
  }
  let msgId = 0;
  function editorInsert(html, replace) {
    return new Promise((resolve, reject) => {
      const id = ++msgId;
      const onMsg = (ev) => {
        if (ev.source !== window || !ev.data || ev.data.channel !== 'tnc-auto-reply' || ev.data.id !== id) return;
        window.removeEventListener('message', onMsg);
        clearTimeout(timer);
        ev.data.ok ? resolve() : reject(new Error(ev.data.error));
      };
      const timer = setTimeout(() => { window.removeEventListener('message', onMsg); reject(new Error('에디터 응답 없음 (페이지를 새로고침해 보세요)')); }, 8000);
      window.addEventListener('message', onMsg);
      window.postMessage({ channel: 'tnc-auto', id, type: 'editor-insert', html, replace, editorId: 'ir1' }, '*');
    });
  }
  async function fillDesc(job, log) {
    const ups = [];
    for (const d of job.detail) {
      log(`상세 올리는 중: ${d.name}`);
      ups.push(await uploadToEditor(await dataUrlToFile(d.dataUrl, d.name)));
    }
    await editorInsert(ups.map((u) => `<p><img src="${u.url}" title="${u.name}"></p>`).join(''), job.descReplace);
    log(`상품설명에 상세 ${ups.length}장 넣음` + (job.descReplace ? ' (기존 내용 지움)' : ''), 'ok');
  }

  // ---------- 스펙 ----------
  function fillSpecs(job, log) {
    if (job.specClear) document.querySelectorAll('input[name^="spec_"]').forEach((e) => { if (e.type === 'text' && e.value) setVal(e, ''); });
    const done = [];
    for (const [name, v] of Object.entries(job.specs)) {
      const e = document.querySelector(`input[name="${name}"]`);
      if (!e) continue;
      setVal(e, e.maxLength > 0 ? String(v).slice(0, e.maxLength) : String(v));
      done.push(name.replace('spec_', '') + '=' + v);
    }
    log(`스펙 ${done.length}칸: ${done.join(' · ')}`, 'ok');
  }

  // ---------- 렌탈료: 같은 렌탈사 폼이 이미 있으면 그 폼([수정]), 없으면 신규 폼([등록]) ----------
  const SLOTS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10'];
  async function fillRental(job, log) {
    const r = job.rental;
    const forms = [...document.querySelectorAll('form[id^="PriceInputForm_"]')].filter((f) => f.goods_brand && f.goods_brand.value === r.brand && f.goods_status && f.goods_status.value !== 'd');
    const f = forms[0] || document.getElementById('PriceInputForm');
    if (!f) return log('렌탈사 폼을 찾지 못했습니다', 'err');
    const isNew = f.id === 'PriceInputForm';
    if (isNew) setVal(f.goods_brand, r.brand);
    let card = parseInt(String(f.goods_discount_card ? f.goods_discount_card.value : '').replace(/\D/g, ''), 10);
    if (!card) {
      const t = await (await fetch('/admin/goods_card_action.php?brand=' + r.brand, { credentials: 'include' })).text();
      card = parseInt(t.replace(/\D/g, ''), 10) || 0;
    }
    if (f.goods_discount_card) setVal(f.goods_discount_card, String(card));
    const self = /자가|셀프/.test(r.visit || '');
    SLOTS.forEach((s, i) => {
      const row = r.rows[i];
      const set = (n, v) => { if (f[`${n}_${s}`]) setVal(f[`${n}_${s}`], v); };
      set('goods_period', row ? `의무${row.period}` : '');
      set('goods_con', row ? `계약${row.period}개월` : '');
      set('goods_price', row ? String(row.price) : '');
      set('goods_price_saved', row ? String(Math.max(0, row.price - card)) : '');
      const mt = f[`goods_mtype_${s}`], mc = f[`goods_mcycle_${s}`];
      if (mt) setVal(mt, row && r.visit ? (self ? 'self' : 'visit') : '');
      if (mc) { mc.disabled = !(row && r.visit && !self); setVal(mc, row && r.visit && !self ? r.visit : ''); }
    });
    if (r.briefing != null && f.goods_briefing) setVal(f.goods_briefing, r.briefing);
    if (f.goods_status && !f.goods_status.value) setVal(f.goods_status, 'a');
    f.scrollIntoView({ block: 'center' });
    f.style.outline = '3px solid #2ecc71';
    setTimeout(() => { f.style.outline = ''; }, 6000);
    log(`렌탈료 ${isNew ? '신규 렌탈사 폼' : '기존 렌탈사 폼(' + f.id.replace('PriceInputForm_', '') + ')'}: `
      + r.rows.map((x) => `${x.period}개월 ${x.price.toLocaleString()}원`).join(' · ') + ` / 제휴카드 ${card.toLocaleString()}원`
      + (r.visit ? ` / ${r.visit}` : '') + ` → 확인 후 렌탈사 [${isNew ? '등록' : '수정'}]을 누르세요`, 'ok');
  }

  async function run(job) {
    const out = [];
    const log = (msg, cls) => out.push({ msg, cls });
    const f = form();
    if (!f) throw new Error('상품 등록/수정 화면(modifyForm)이 아닙니다.');
    const step = async (on, label, fn) => {
      if (!on) return;
      try { await fn(); } catch (e) { log(`${label} 실패: ${e.message || e}`, 'err'); }
    };
    let cats = null;
    await step(job.parts.basic, '기본정보', async () => {
      if (job.model) { setVal(f.goods_modelname, job.model); log(`모델명 ${job.model}`, 'ok'); }
      if (job.goodsName && (!f.goods_name.value.trim() || job.nameOverwrite)) { setVal(f.goods_name, job.goodsName); log(`상품명 ${job.goodsName}`, 'ok'); }
      if (job.brandName) log(await setBrand(job.brandName), 'ok');
    });
    await step(job.parts.cats, '분류', async () => { cats = await fillCats(job, log); });
    await step(job.parts.filter, '필터', () => fillFilters(job, cats || { site: job.cats.one }, log));
    await step(job.parts.images && job.images.length, '이미지', () => fillImages(job, log));
    await step(job.parts.spec && Object.keys(job.specs || {}).length, '스펙', () => fillSpecs(job, log));
    await step(job.parts.rental && job.rental && job.rental.rows.length, '렌탈료', () => fillRental(job, log));
    await step(job.parts.desc && job.detail.length, '상품설명', () => fillDesc(job, log));
    log('끝. 화면에서 값을 확인한 뒤 렌탈사 [등록]/[수정] → [저장 후 현재페이지] 순서로 눌러 주세요.', 'ok');
    return out;
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || typeof msg.type !== 'string' || !msg.type.startsWith('tnc-auto-')) return;
    if (msg.type === 'tnc-auto-info') {
      const f = form();
      sendResponse({ ok: !!f, code: code(), name: f ? f.goods_name.value : '', model: f ? f.goods_modelname.value : '', mode: new URLSearchParams(location.search).get('mode') || '' });
      return;
    }
    if (msg.type === 'tnc-auto-fill') {
      run(msg.job).then((log) => sendResponse({ ok: true, log })).catch((e) => sendResponse({ ok: false, error: String(e.message || e) }));
      return true;
    }
  });
})();
