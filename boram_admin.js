// ★ 보람상조피플 전용 등록 — 관리자 페이지(goods.php / goods_input.php) 안에서 실행 (로그인 쿠키 그대로)
// 패널(boram.js)이 보낸 값으로 상품 한 건씩:
//   ① 중복 확인(원본 상품코드가 검색키워드에 있거나 같은 모델명 + 같은 구좌) → ② 상세페이지 에디터 업로드(패널이 한 장씩)
//   → ③ 신규 상품 저장: 상품명 · 모델명 · 브랜드 보람상조(RN000253) · 가전종합 상조(CA0315) > 보람상조피플598(CA0316)
//      · 필터 " *가전결합*, *N구좌*" · 강조문구 #1 "N구좌" + 색상(1 파랑 / 2 빨강 / 3 초록) · 네이버쇼핑 연동 [숨김] · 검색키워드 · 진열상태
//   → ④ 새 상품코드 → ⑤ 렌탈사 보람상조피플(1065) 줄 [등록]: 의무 200회차 / 계약 S598 N형 / 렌탈료 / 금액(제휴카드) / 추가안내정보
//   → ⑥ 다시 읽어서 확인
// 기존 보람상조피플 상품(G048075 1구좌 · G048256 2구좌 · G048043 3구좌, 2026-12-02 확인)과 같은 모양으로 넣는다.
(() => {
  if (window.__tncBoramAdmin) return;
  window.__tncBoramAdmin = true;

  const ADM = '/admin/';
  const UPLOAD_URL = '/SE/photo_uploader/popup/file_uploader_html5.php';
  const SLOTS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10'];
  const RENTAL = '1065';                 // 렌탈사 보람상조피플
  const CATE = { c1: 'CA0315', c2: 'CA0316' };   // 가전종합 상조 > 보람상조피플598
  const BRAND_NAME = '보람상조';         // 승인 브랜드 (RN000253)
  const COLOR = { 1: 'blue', 2: 'red', 3: 'green' };
  const HEADER_IMG = 'https://gi.esmplus.com/damoa1215/%EB%B3%B4%EB%9E%8C%EC%83%81%EC%A1%B0/598.png';   // 상세페이지 맨 위 공통 이미지
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const parse = (html) => new DOMParser().parseFromString(html, 'text/html');
  const get = async (url) => { const r = await fetch(url, { credentials: 'include' }); if (!r.ok) throw new Error(`${url.split('?')[0]} HTTP ${r.status}`); return r.text(); };
  const fv = (f, n) => (f && f.elements[n] ? String(f.elements[n].value || '') : '');
  const radio = (f, n) => { const r = f ? f.querySelector(`input[name="${n}"]:checked`) : null; return r ? r.value : ''; };
  const norm = (s) => String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9가-힣]/g, '');
  const sp = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  const dataUrlToFile = async (u, name) => { const blob = await (await fetch(u)).blob(); return new File([blob], name, { type: blob.type || 'image/jpeg' }); };
  async function pool(list, n, fn) {
    const out = new Array(list.length); let i = 0;
    await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length) { const k = i++; out[k] = await fn(list[k], k); } }));
    return out;
  }

  // ---------- 지금 사이트의 보람상조피플 상품 전체 (상품명에 "보람상조피플") ----------
  async function existing() {
    const d = parse(await get(`${ADM}goods.php?search_item=goods_name&search_keyword=${encodeURIComponent('보람상조피플')}&rowcount=1000`));
    const codes = [];
    d.querySelectorAll('button').forEach((b) => { if (b.textContent.trim() !== '수정') return; const c = ((b.getAttribute('onclick') || '').match(/code=(G\d+)/) || [])[1]; if (c && !codes.includes(c)) codes.push(c); });
    const list = await pool(codes, 6, async (code) => {
      try {
        const f = parse(await get(`${ADM}goods_input.php?mode=mod&code=${code}`)).forms.modifyForm;
        if (!f || fv(f, 'goods_code') !== code) return null;
        if (radio(f, 'goods_status') === 'd') return null;
        const name = fv(f, 'goods_name');
        return { code, name, model: fv(f, 'goods_modelname'), kw: fv(f, 'goods_keyword'), open: radio(f, 'goods_status_open'), g: Number((name.match(/\((\d)\s*구좌/) || [])[1] || 0) };
      } catch (e) { return null; }
    });
    return list.filter(Boolean);
  }
  // 원본 상품코드(PREZ02624_01_0002 등)가 검색키워드에 있으면 같은 상품, 없으면 모델명(글자·숫자만) + 같은 구좌
  function matchOf(ex, it) {
    const byKw = ex.filter((e) => e.g === it.g && e.kw.split(/[,\s]+/).includes(it.src));
    if (byKw.length) return byKw;
    const m = norm(it.model);
    return m.length >= 4 ? ex.filter((e) => e.g === it.g && norm(e.model) === m) : [];
  }
  async function brandRN(name) {
    const html = await get(`${ADM}goods_brand_select.php?search_item=rental_name&search_keyword=${encodeURIComponent(name)}`);
    const rows = [...html.matchAll(/<tr>\s*<td>\s*\d+\s*<\/td>\s*<td>(RN\d+)<\/td>\s*<td>([^<]*)<\/td>\s*<td><span class='label[^']*'>([^<]*)<\/span><\/td>/g)]
      .map((m) => ({ code: m[1], name: m[2].trim(), status: m[3].trim() }));
    return rows.find((r) => r.status === '승인' && sp(r.name) === name) || null;
  }
  async function prepare(req) {
    const d = parse(await get(`${ADM}goods.php`));
    const sel = d.querySelector('select[name="brand"]');
    const opt = sel ? [...sel.options].find((o) => o.value === RENTAL) : null;
    const card = parseInt((await get(`${ADM}goods_card_action.php?brand=${RENTAL}`)).replace(/\D/g, ''), 10) || 0;
    const brand = await brandRN(BRAND_NAME);
    const ex = await existing();
    const dup = {};
    req.items.forEach((it) => { dup[it.key] = matchOf(ex, it).map((e) => e.code + (e.open === 'n' ? '(숨김)' : '')); });
    return { rentalName: opt ? opt.text.trim() : '', card, brand, exCount: ex.length, dup };
  }

  async function upload(file) {
    const res = await fetch(UPLOAD_URL, { method: 'POST', credentials: 'include', headers: { 'file-name': encodeURIComponent(file.name), 'file-size': String(file.size), 'file-type': file.type || 'application/octet-stream' }, body: file });
    const text = await res.text();
    const m = text.match(/sFileURL=([^&\s]+)/);
    if (!res.ok || !m) throw new Error(`${file.name}: 상세 업로드 실패 (HTTP ${res.status})`);
    return decodeURIComponent(m[1]);
  }
  async function post(url, fd, ms) {
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), ms);
    try { const r = await fetch(url, { method: 'POST', body: fd, credentials: 'include', signal: ctrl.signal }); return { status: r.status, text: await r.text() }; }
    catch (e) { return { status: 0, text: '' }; } finally { clearTimeout(t); }
  }
  const setRadio = (fd, name, v) => { fd.delete(name); fd.append(name, v); };
  async function findNew(job) {
    const q = `search_item=goods_name&search_keyword=${encodeURIComponent(job.name)}&rowcount=50`;
    const d = parse(await get(`${ADM}goods.php?${q}`));
    const codes = [];
    d.querySelectorAll('button').forEach((b) => { if (b.textContent.trim() !== '수정') return; const c = ((b.getAttribute('onclick') || '').match(/code=(G\d+)/) || [])[1]; if (c) codes.push(c); });
    for (const c of codes.sort().reverse()) {
      const f = parse(await get(`${ADM}goods_input.php?mode=mod&code=${c}`)).forms.modifyForm;
      if (f && fv(f, 'goods_name') === job.name && fv(f, 'goods_keyword').split(/[,\s]+/).includes(job.src)) return c;
    }
    return '';
  }

  // ---------- 한 건 등록 ----------
  async function register(job) {
    const steps = []; const say = (s) => steps.push(s);
    const ex = await existing();
    const before = matchOf(ex, job);
    if (before.length) return { ok: false, skip: true, steps, error: `이미 있음: ${before.map((x) => x.code).join(', ')}` };

    const urls = job.detailUrls || [];
    // 상세페이지 맨 위에 보람상조피플 598 공통 안내 이미지를 항상 넣고, 그 아래에 상품 상세 (2026-12-02 사용자 요청)
    const desc = `<p><img src="${HEADER_IMG}"><br style="clear:both;">` + urls.map((u) => `<img src="${u.url}" title="${u.url.split('/').pop()}"><br style="clear:both;">`).join('') + '</p>';
    say(`상세 ${urls.length}장`);

    const d = parse(await get(`${ADM}goods_input.php?mode=reg`));
    const f = d.forms.modifyForm;
    if (!f || fv(f, 'mode') !== 'reg') throw new Error('신규 등록 화면(modifyForm)을 읽지 못했습니다 (로그인 확인)');
    for (const n of ['goods_item_tag_01', 'goods_item_color_01', 'goods_navershop', 'goods_filter', 'goods_filter2', 'goods_keyword'])
      if (!f.elements[n]) throw new Error(`관리자 화면에 ${n} 칸이 없습니다 (화면이 바뀜 — 확인 필요)`);
    const fd = new FormData(f);
    const put = (n, v) => fd.set(n, v);
    put('goods_name', job.name);
    put('goods_modelname', job.model);
    put('goods_rental', job.brand.code);
    put('goods_rental_name', job.brand.name);
    put('goods_all_cate1', CATE.c1);
    put('goods_all_cate2', CATE.c2);
    put('goods_filter', job.filter);
    put('goods_filter2', job.filter);
    put('goods_item_tag_01', `${job.g}구좌`);
    put('goods_item_color_01', COLOR[job.g]);
    setRadio(fd, 'goods_navershop', 'n');                   // 네이버쇼핑 연동 [숨김] — 보람상조피플은 항상
    put('goods_keyword', job.keyword);
    put('goods_description', desc);
    setRadio(fd, 'goods_status_open', job.open === 'y' ? 'y' : 'n');
    setRadio(fd, 'goods_status_sales', 'y');
    setRadio(fd, 'goods_status', 'a');
    ['goods_thum[]', 'goods_image_1[]', 'goods_image_2[]', 'goods_image_3[]', 'goods_image_4[]', 'goods_image_5[]', 'goods_image_detail[]'].forEach((n) => fd.delete(n));
    fd.append('goods_thum[]', await dataUrlToFile(job.thumb.dataUrl, job.thumb.name));
    const res = await post(`${ADM}goods_action.php?mode=reg&move=list`, fd, 60000);
    say(`상품 저장 (HTTP ${res.status || '응답 지연'})`);

    let code = (res.text.match(/code=(G\d+)/) || [])[1] || '';
    for (const w of [0, 800, 2000, 4000]) { if (code) break; if (w) await sleep(w); code = await findNew(job); }
    if (!code) throw new Error('상품을 저장했지만 새 상품코드를 찾지 못했습니다 (목록에서 상품명으로 확인해 주세요)');
    say(`새 상품 ${code}`);

    const d2 = parse(await get(`${ADM}goods_input.php?mode=mod&code=${code}`));
    const pf = d2.getElementById('PriceInputForm');
    if (!pf) throw new Error(`${code}: 렌탈사 신규 등록 폼을 찾지 못했습니다`);
    [...pf.elements].forEach((e) => { e.disabled = false; });
    const pd = new FormData(pf);
    pd.set('goods_brand', RENTAL);
    pd.set('goods_discount_card', String(job.card));
    pd.set('goods_briefing', job.brief);
    SLOTS.forEach((s, i) => {
      pd.set(`goods_period_${s}`, i ? '' : '200회차');
      pd.set(`goods_con_${s}`, i ? '' : `S598 ${job.g}형`);
      pd.set(`goods_price_${s}`, i ? '' : String(job.price));
      pd.set(`goods_price_saved_${s}`, i ? '' : String(Math.max(0, job.price - job.card)));
    });
    pd.set('goods_status', 'a');
    const pres = await post(`${ADM}goodsprice_action.php`, pd, 20000);
    say(`렌탈사 보람상조피플 줄 (HTTP ${pres.status || '응답 지연'})`);

    let bad = [];
    for (const w of [500, 1500, 3000]) { await sleep(w); bad = await verify(code, job); if (!bad.length) break; }
    return { ok: !bad.length, code, steps, error: bad.join(' / ') };
  }

  async function verify(code, job) {
    const d = parse(await get(`${ADM}goods_input.php?mode=mod&code=${code}`));
    const f = d.forms.modifyForm;
    if (!f || fv(f, 'goods_code') !== code) return ['상품을 다시 읽지 못함'];
    const bad = [];
    if (fv(f, 'goods_name') !== job.name) bad.push('상품명 다름');
    if (fv(f, 'goods_modelname') !== job.model) bad.push('모델명 다름');
    if (fv(f, 'goods_rental') !== job.brand.code) bad.push('브랜드 다름');
    if (fv(f, 'goods_all_cate2') !== CATE.c2) bad.push('분류 다름');
    if (sp(fv(f, 'goods_filter')) !== sp(job.filter)) bad.push('필터 다름');
    if (fv(f, 'goods_item_tag_01') !== `${job.g}구좌` || fv(f, 'goods_item_color_01') !== COLOR[job.g]) bad.push('강조문구·색상 다름');
    if (radio(f, 'goods_navershop') !== 'n') bad.push('네이버쇼핑이 숨김이 아님');
    if (radio(f, 'goods_status_open') !== (job.open === 'y' ? 'y' : 'n')) bad.push('진열상태 다름');
    if (!fv(f, 'goods_thum_old')) bad.push('대표썸네일 없음');
    const nd = (job.detailUrls || []).length;
    if ((fv(f, 'goods_description').match(/<img/g) || []).length < nd + 1) bad.push('상품설명 이미지 수 부족');
    if (!fv(f, 'goods_description').includes('598.png')) bad.push('상세 맨 위 598.png 없음');
    const p = [...d.querySelectorAll('form[id^="PriceInputForm_"]')].find((x) => fv(x, 'goods_brand') === RENTAL && fv(x, 'goods_status') !== 'd');
    if (!p) bad.push('렌탈사 보람상조피플(1065) 줄 없음');
    else {
      if (fv(p, 'goods_price_01') !== String(job.price)) bad.push('렌탈료 다름');
      if (fv(p, 'goods_price_saved_01') !== String(Math.max(0, job.price - job.card))) bad.push('금액(제휴카드) 다름');
      if (fv(p, 'goods_period_01') !== '200회차' || fv(p, 'goods_con_01') !== `S598 ${job.g}형`) bad.push('의무/계약 다름');
      if (sp(fv(p, 'goods_briefing')) !== sp(job.brief)) bad.push('추가안내정보 다름');
    }
    return bad;
  }

  chrome.runtime.onMessage.addListener((msg, _s, sendResponse) => {
    if (!msg || typeof msg.type !== 'string' || !msg.type.startsWith('tnc-boram-')) return;
    const done = (p) => p.then((r) => sendResponse({ ok: true, ...r })).catch((e) => sendResponse({ ok: false, error: String(e.message || e) }));
    if (msg.type === 'tnc-boram-ping') { sendResponse({ ok: true }); return; }
    if (msg.type === 'tnc-boram-prepare') { done(prepare(msg.req)); return true; }
    if (msg.type === 'tnc-boram-upload') { dataUrlToFile(msg.file.dataUrl, msg.file.name).then(upload).then((url) => sendResponse({ ok: true, url })).catch((e) => sendResponse({ ok: false, error: String(e.message || e) })); return true; }
    if (msg.type === 'tnc-boram-register') { register(msg.job).then((r) => sendResponse(r)).catch((e) => sendResponse({ ok: false, error: String(e.message || e) })); return true; }
  });
})();
