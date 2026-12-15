// 엑셀 일괄 등록 — 관리자 페이지(goods.php / goods_input.php) 안에서 실행 (같은 사이트라 로그인 쿠키가 그대로 쓰임)
// 오른쪽 패널(bulk.js)이 보낸 값으로 상품 한 건씩:
//   ① 모델명 중복 확인 → ② 상세 이미지를 에디터 업로드 주소로 올림 → ③ 신규 상품 등록(goods_action.php?mode=reg, 진열 [숨김])
//   → ④ 새 상품코드 찾기 → ⑤ 렌탈사(스마트렌탈 1020) 신규 폼 [등록](goodsprice_action.php) → ⑥ 다시 읽어서 확인
(() => {
  if (window.__tncAutoBulk) return;
  window.__tncAutoBulk = true;

  const ADM = '/admin/';
  const UPLOAD_URL = '/SE/photo_uploader/popup/file_uploader_html5.php';
  const SLOTS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10'];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // 계약 칸: 계약N개월, 옵션(스탠드/벽걸이 등)이 있으면 계약N개월_옵션 (기존 삼성 TV G050169 와 같은 모양, 2026-11-30)
  const conOf = (row) => `계약${row.period}개월${row.opt ? '_' + row.opt : ''}`;
  const parse = (html) => new DOMParser().parseFromString(html, 'text/html');
  const get = async (url) => {
    const r = await fetch(url, { credentials: 'include' });
    if (!r.ok) throw new Error(`${url.split('?')[0]} HTTP ${r.status}`);
    return r.text();
  };
  const normModel = (s) => String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9]/g, '');
  // 렌탈사 이름 비교: 공백 무시 · '젼'='전' (사이트 표기 LG헬로비젼)
  const normR = (s) => String(s || '').replace(/\s/g, '').replace(/젼/g, '전').toLowerCase();
  const normB = (s) => String(s).replace(/\s|\(|\)|㈜|주식회사/g, '').toLowerCase();
  const normC = (s) => String(s).replace(/\s|&|\/|\+/g, '');
  const dataUrlToFile = async (u, name) => {
    const blob = await (await fetch(u)).blob();
    return new File([blob], name, { type: blob.type || 'image/jpeg' });
  };

  // ---------- 상품 목록에서 모델명으로 찾기 ----------
  // 상조 결합 상품(보람상조·보람상조피플·소노아임레디, 가전종합 "상조 >" 분류)은 같은 모델명이라도 별개 상품 (2026-11-30)
  //  → 일반 렌탈사로 등록할 때는 "이미 있음"으로 세지 않고 새로 등록. 상조사 렌탈사로 등록할 때만 셈
  const SANGJO_RE = /가전\s*:\s*상조\s*>|보람상조|소노아임레디/;
  const SANGJO_CODES = ['1041', '1065', '1071'];
  async function findByModel(model, rentalCode) {
    const list = await findByModelAll(model);
    return rentalCode && SANGJO_CODES.includes(String(rentalCode)) ? list : list.filter((x) => !x.sangjo);
  }
  async function findByModelAll(model) {
    const q = `search_item=goods_modelname&search_keyword=${encodeURIComponent(model)}&rowcount=50`;
    const d = parse(await get(`${ADM}goods.php?${q}`));
    const out = [];
    d.querySelectorAll('button').forEach((b) => {
      if (b.textContent.trim() !== '수정') return;
      const code = ((b.getAttribute('onclick') || '').match(/code=(G\d+)/) || [])[1];
      if (!code || out.some((x) => x.code === code)) return;
      const tr = b.closest('tr');
      const text = tr ? tr.innerText.replace(/\s+/g, ' ').trim() : '';
      out.push({ code, text: text.slice(0, 160), smart: /스마트렌탈/.test(text), sangjo: SANGJO_RE.test(text) });
    });
    // 모델명 검색은 "포함" 검색이라 비슷한 모델(예: QRAE12TW1T ⊂ QRAE12TW1TX)도 나온다 → 줄 글자에 모델명이 낱말로 그대로 있는 것만
    const re = new RegExp('(^|[^A-Z0-9])' + model.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![A-Z0-9])', 'i');
    return out.filter((x) => re.test(x.text));
  }

  // ---------- 준비 정보: 렌탈사 이름 확인, 제휴카드 기본값, 브랜드 코드, 가전종합 분류 ----------
  async function brandRN(name) {
    const html = await get(`${ADM}goods_brand_select.php?search_item=rental_name&search_keyword=${encodeURIComponent(name)}`);
    const rows = [...html.matchAll(/<tr>\s*<td>\s*\d+\s*<\/td>\s*<td>(RN\d+)<\/td>\s*<td>([^<]*)<\/td>\s*<td><span class='label[^']*'>([^<]*)<\/span><\/td>/g)]
      .map((m) => ({ code: m[1], name: m[2].trim(), status: m[3].trim() }));
    return rows.find((r) => r.status === '승인' && normB(r.name) === normB(name)) || null;
  }
  // 브랜드(렌탈사 RN코드) 신규 등록 (0.12.4): rental.php > 브랜드 신규등록(rental_input.php?mode=reg → rental_action.php?mode=reg, 상태 승인)
  //  같은 이름이 상태와 상관없이 이미 있으면 새로 만들지 않는다 (대기/삭제 상태는 건드리지 않고 알려줌)
  async function brandAny(name) {
    const html = await get(`${ADM}goods_brand_select.php?search_item=rental_name&search_keyword=${encodeURIComponent(name)}`);
    return [...html.matchAll(/<tr>\s*<td>\s*\d+\s*<\/td>\s*<td>(RN\d+)<\/td>\s*<td>([^<]*)<\/td>\s*<td><span class='label[^']*'>([^<]*)<\/span><\/td>/g)]
      .map((m) => ({ code: m[1], name: m[2].trim(), status: m[3].trim() })).filter((r) => normB(r.name) === normB(name));
  }
  async function ensureBrands(names) {
    const out = {};
    for (const name of names) {
      let hit = await brandAny(name);
      if (hit.some((r) => r.status === '승인')) { out[name] = { ok: true, made: false }; continue; }
      if (hit.length) { out[name] = { ok: false, error: `이미 있지만 상태가 "${hit[0].status}" (${hit[0].code}) — 관리자에서 승인으로 바꿔 주세요` }; continue; }
      const fd = new FormData();
      fd.append('code', ''); fd.append('mode', 'reg'); fd.append('rental_code', ''); fd.append('rental_name', name); fd.append('rental_status', 'a');
      await post(`${ADM}rental_action.php?mode=reg`, fd, 20000);
      await sleep(400);
      hit = await brandAny(name);   // 응답과 상관없이 다시 읽어서 확인
      out[name] = hit.some((r) => r.status === '승인') ? { ok: true, made: true } : { ok: false, error: '등록 확인 안 됨' };
    }
    return { result: out };
  }
  async function cate2List(c1) {
    const t = await get(`${ADM}goods_category2_list.php?site=all&cate=${c1}`);
    try { return JSON.parse(t).list || []; } catch (e) { return (Function('return (' + t + ')')() || {}).list || []; }
  }
  async function prepare(req) {
    const d = parse(await get(`${ADM}goods.php`));
    const sel = d.querySelector('select[name="brand"]');
    const opt = sel ? [...sel.options].find((o) => o.value === req.rentalCode) : null;
    // 제휴카드 금액은 고른 렌탈사(cardBrand) 기준. 예전 패널(cardBrand 없음)은 등록 렌탈사 기본값
    let cardBrand = req.cardBrand === undefined ? req.rentalCode : req.cardBrand;
    // (0.12.2) 제휴카드를 렌탈사 "이름"으로 고른 경우 (예: LG헬로비젼) → 상품목록의 렌탈사 목록에서 코드를 찾는다
    let cardCode = '';
    if (req.cardName) {
      // "경동나비엔|나비엔" 처럼 | 로 여러 이름을 주면 앞에서부터 차례로 찾음 (0.12.3)
      let o = null;
      for (const nm of String(req.cardName).split('|')) {
        const want = normR(nm);
        if (!want || !sel) continue;
        o = [...sel.options].find((x) => x.value && normR(x.text) === want) || [...sel.options].find((x) => x.value && normR(x.text).includes(want));
        if (o) break;
      }
      cardBrand = o ? o.value : '';
      cardCode = cardBrand;
    }
    const card = cardBrand ? parseInt((await get(`${ADM}goods_card_action.php?brand=${cardBrand}`)).replace(/\D/g, ''), 10) || 0 : 0;
    const brands = {};
    for (const b of req.brands) brands[b] = await brandRN(b);
    const c1sel = d.querySelector('select[name="goods_all_cate1"]');
    const cats = [];
    for (const o of c1sel ? [...c1sel.options].filter((x) => x.value) : []) {
      for (const c2 of await cate2List(o.value)) cats.push({ c1: o.value, c1n: o.text.trim(), c2: c2.code, c2n: c2.name });
    }
    const dup = {};
    for (const m of req.models) dup[m] = await findByModel(m, req.rentalCode);
    return { rentalName: opt ? opt.text.trim() : '', card, cardCode, brands, cats, dup };
  }

  // ---------- 상세 이미지 → 에디터 업로드 ----------
  async function upload(file) {
    const res = await fetch(UPLOAD_URL, {
      method: 'POST', credentials: 'include',
      headers: { 'file-name': encodeURIComponent(file.name), 'file-size': String(file.size), 'file-type': file.type || 'application/octet-stream' },
      body: file,
    });
    const text = await res.text();
    const m = text.match(/sFileURL=([^&\s]+)/);
    if (!res.ok || !m) throw new Error(`${file.name}: 상세 업로드 실패 (HTTP ${res.status})`);
    return decodeURIComponent(m[1]);
  }

  // 응답이 늦거나 멈춰도 서버에는 저장됐을 수 있어 시간 제한을 두고, 결과는 항상 다시 읽어서 확인한다
  async function post(url, fd, ms) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), ms);
    try {
      const r = await fetch(url, { method: 'POST', body: fd, credentials: 'include', signal: ctrl.signal });
      return { status: r.status, text: await r.text() };
    } catch (e) { return { status: 0, text: '' }; } finally { clearTimeout(t); }
  }
  const setRadio = (fd, name, v) => { fd.delete(name); fd.append(name, v); };

  // ---------- 한 건 등록 ----------
  async function register(job) {
    const steps = [];
    const say = (s) => steps.push(s);
    // ① 중복 확인 (미리보기 뒤에 누가 등록했을 수도 있어 다시 본다)
    const before = await findByModel(job.model, job.rental.code);
    if (before.length) return { ok: false, skip: true, steps, error: `이미 있는 모델: ${before.map((x) => x.code + (x.smart ? '(스마트렌탈)' : '')).join(', ')}` };

    // ② 상세 이미지 업로드 → 상품설명
    //    패널이 한 장씩 미리 올려 둔 주소(detailUrls)가 있으면 그대로 씀 (한 번에 보내면 크롬 메시지 64MB 한도를 넘음, v0.11.2)
    const urls = job.detailUrls ? job.detailUrls.slice() : [];
    if (!job.detailUrls) for (const d of job.details) urls.push({ url: await upload(await dataUrlToFile(d.dataUrl, d.name)), name: d.name });
    const desc = urls.length ? '<p>' + urls.map((u) => `<img src="${u.url}" title="${u.url.split('/').pop()}"><br style="clear:both;">`).join('') + '</p>' : '';
    say(`상세 ${urls.length}장 업로드`);

    // ③ 신규 상품 등록 화면의 폼을 그대로 채워서 저장 ([저장 후 목록]과 같은 요청)
    const d = parse(await get(`${ADM}goods_input.php?mode=reg`));
    const f = d.forms.modifyForm;
    if (!f || !f.elements.mode || f.elements.mode.value !== 'reg') throw new Error('신규 등록 화면(modifyForm)을 읽지 못했습니다 (로그인 확인)');
    const fd = new FormData(f);
    const put = (n, v) => fd.set(n, v);
    put('goods_name', job.name);
    put('goods_modelname', job.model);
    put('goods_rental', job.brand.code);
    put('goods_rental_name', job.brand.name);
    put('goods_all_cate1', job.cate.c1);
    put('goods_all_cate2', job.cate.c2);
    put('goods_description', desc);
    if (job.keyword != null) put('goods_keyword', job.keyword);
    if (job.colors) { put('goods_colors', job.colors); say(`색상 스와치 ${job.colors}`); }   // 상품등록 도우미 ⑤ 색상 스와치와 같은 칸
    setRadio(fd, 'goods_status_open', 'n');   // 진열상태 [숨김]
    setRadio(fd, 'goods_status_sales', 'y');
    setRadio(fd, 'goods_status', 'a');
    ['goods_thum[]', 'goods_image_1[]', 'goods_image_2[]', 'goods_image_3[]', 'goods_image_4[]', 'goods_image_5[]', 'goods_image_detail[]'].forEach((n) => fd.delete(n));
    fd.append('goods_thum[]', await dataUrlToFile(job.thumb.dataUrl, job.thumb.name));
    // 상세이미지 #1~#4 = 대표썸네일 2~5번째 (없는 칸·#5는 빈칸)
    const images = (job.images || []).slice(0, 4);
    for (let i = 0; i < images.length; i++) fd.append(`goods_image_${i + 1}[]`, await dataUrlToFile(images[i].dataUrl, images[i].name));
    if (images.length) say(`상세이미지 #1~#${images.length}`);
    const res = await post(`${ADM}goods_action.php?mode=reg&move=list`, fd, 60000);
    say(`상품 저장 요청 (HTTP ${res.status || '응답 지연'})`);

    // ④ 새 상품코드 찾기: 응답 안의 code=G… 또는 목록에서 모델명 검색
    let code = (res.text.match(/code=(G\d+)/) || [])[1] || '';
    for (const w of [0, 800, 2000, 4000]) {
      if (code) break;
      if (w) await sleep(w);
      const now = await findByModel(job.model, job.rental.code);
      if (now.length) code = now.map((x) => x.code).sort().pop();
    }
    if (!code) throw new Error('상품을 저장했지만 목록에서 새 상품코드를 찾지 못했습니다 (목록에서 모델명으로 확인해 주세요)');
    say(`새 상품 ${code}`);

    // ⑤ 렌탈사 신규 폼 → 스마트렌탈 렌탈료 [등록]
    const d2 = parse(await get(`${ADM}goods_input.php?mode=mod&code=${code}`));
    const pf = d2.getElementById('PriceInputForm');
    if (!pf) throw new Error(`${code}: 렌탈사 신규 등록 폼을 찾지 못했습니다`);
    const pd = new FormData(pf);
    pd.set('goods_brand', job.rental.code);
    pd.set('goods_discount_card', String(job.rental.card || ''));
    SLOTS.forEach((s, i) => {
      const row = job.rental.rows[i];
      pd.set(`goods_period_${s}`, row ? `의무${row.period}` : '');
      pd.set(`goods_con_${s}`, row ? conOf(row) : '');
      pd.set(`goods_price_${s}`, row ? String(row.price) : '');
      pd.set(`goods_price_saved_${s}`, row ? String(Math.max(0, row.price - (job.rental.card || 0))) : '');
    });
    pd.set('goods_status', 'a');
    const pres = await post(`${ADM}goodsprice_action.php`, pd, 20000);
    say(`렌탈사 등록 요청 (HTTP ${pres.status || '응답 지연'})`);

    // ⑥ 다시 읽어서 확인
    let bad = [];
    for (const w of [500, 1500, 3000]) {
      await sleep(w);
      bad = await verify(code, job);
      if (!bad.length) break;
    }
    return { ok: !bad.length, code, steps, error: bad.join(' / ') };
  }

  // ---------- 이미 있는 상품에 렌탈사 줄(렌탈료)만 넣기 (2026-11-25, 이니렌탈 신규제품) ----------
  //  같은 모델명 상품마다: 매칭하지 않을 렌탈사(단독몰 등) 줄이 있으면 건너뜀
  //  → 같은 렌탈사 줄이 있으면 그 줄의 기간 칸 렌탈료·금액(제휴카드)만 고침, 없으면 신규 폼으로 [등록] → 다시 읽어 확인
  const EXCL_NAMES = ['세스코', '캐리어', '현대큐밍', 'LG전자구독', '청호나이스', '쿠쿠', 'SK매직', '웰스', '코웨이'];
  let exclMap = null;
  async function exclCodes() {
    if (exclMap) return exclMap;
    const d = parse(await get(`${ADM}goods.php`));
    const sel = d.querySelector('select[name="brand"]');
    exclMap = new Map();
    if (sel) [...sel.options].forEach((o) => { const t = o.text.replace(/\s+/g, ''); if (o.value && EXCL_NAMES.some((w) => t.includes(w))) exclMap.set(o.value, o.text.trim()); });
    return exclMap;
  }
  const fv = (f, n) => (f && f.elements[n] ? String(f.elements[n].value || '') : '');
  const liveRows = (d) => [...d.querySelectorAll('form[id^="PriceInputForm_"]')].filter((p) => fv(p, 'mode') === 'mod' && fv(p, 'goods_status') !== 'd');
  const perOf = (s) => { const m = String(s || '').match(/(\d{1,3})/); return m ? Number(m[1]) : 0; };
  function fillRow(fd, form, rental) {
    // 기간마다 의무N(계약N개월) 칸을 찾고, 없으면 빈 칸에 새로 넣음
    const used = new Set();
    const plain = (x, row) => perOf(fv(form, `goods_period_${x}`)) === row.period && (row.opt
      ? fv(form, `goods_con_${x}`).replace(/\s+/g, '') === conOf(row)                       // 옵션 줄: 계약N개월_옵션 이 같은 칸
      : (!fv(form, `goods_con_${x}`) || new RegExp(`^\\s*계약\\s*${row.period}\\s*개월\\s*$`).test(fv(form, `goods_con_${x}`))));
    const empty = (x) => !fv(form, `goods_period_${x}`) && !fv(form, `goods_con_${x}`) && !fv(form, `goods_price_${x}`);
    rental.rows.forEach((row, i) => {
      let s;
      if (!form) s = SLOTS[i];                                                     // 신규 폼: 01·02·03 차례로
      else s = SLOTS.find((x) => !used.has(x) && plain(x, row))            // 같은 기간 칸
        || SLOTS.find((x) => !used.has(x) && empty(x));                          // 없으면 빈 칸
      if (!s) return;
      used.add(s);
      fd.set(`goods_period_${s}`, `의무${row.period}`);
      fd.set(`goods_con_${s}`, conOf(row));
      fd.set(`goods_price_${s}`, String(row.price));
      fd.set(`goods_price_saved_${s}`, String(Math.max(0, row.price - (rental.card || 0))));
    });
    fd.set('goods_discount_card', String(rental.card || ''));
  }
  function rowOk(form, rental) {
    return form && rental.rows.every((row) => SLOTS.some((x) => perOf(fv(form, `goods_period_${x}`)) === row.period && fv(form, `goods_price_${x}`) === String(row.price) && fv(form, `goods_price_saved_${x}`) === String(Math.max(0, row.price - (rental.card || 0)))
      && (!row.opt || fv(form, `goods_con_${x}`).replace(/\s+/g, '') === conOf(row))));
  }
  // 미리보기용: 같은 모델 상품마다 지금 렌탈사 줄이 넣을 값과 이미 같은지 (저장 안 함, 2026-11-30)
  //  → 넣을 상품이 모두 "이미 같음"이면 미리보기에서 "이미 같은 렌탈료 (그대로 둠)"으로 표시하고 체크를 뺌
  async function sameCheck(job) {
    const excl = await exclCodes();
    const res = [];
    for (const code of job.codes) {
      const d = parse(await get(`${ADM}goods_input.php?mode=mod&code=${code}`));
      const mf = d.forms.modifyForm;
      if (!mf || fv(mf, 'goods_code') !== code || normModel(fv(mf, 'goods_modelname')) !== normModel(job.model)) continue;
      const live = liveRows(d);
      // 등록하는 렌탈사 자신(예: 청호나이스 1012로 넣을 때 청호나이스 줄)은 제외 목록에서 뺌 (2026-12-01 v0.10.5)
      if (live.some((p) => fv(p, 'goods_brand') !== job.rental.code && excl.has(fv(p, 'goods_brand')))) continue;
      const mine = live.find((p) => fv(p, 'goods_brand') === job.rental.code);
      res.push({ code, same: !!(mine && rowOk(mine, job.rental)), has: !!mine });
    }
    return { items: res, same: res.length > 0 && res.every((x) => x.same) };
  }
  async function addRow(job) {
    const steps = [], done = [], skipped = [];
    const excl = await exclCodes();
    for (const code of job.codes) {
      const d = parse(await get(`${ADM}goods_input.php?mode=mod&code=${code}`));
      const mf = d.forms.modifyForm;
      if (!mf || fv(mf, 'goods_code') !== code) { skipped.push(`${code} 열지 못함`); continue; }
      if (normModel(fv(mf, 'goods_modelname')) !== normModel(job.model)) { skipped.push(`${code} 모델명 다름(${fv(mf, 'goods_modelname')})`); continue; }
      const live = liveRows(d);
      const ex = live.filter((p) => fv(p, 'goods_brand') !== job.rental.code && excl.has(fv(p, 'goods_brand'))).map((p) => excl.get(fv(p, 'goods_brand')));
      if (ex.length) { skipped.push(`${code} 매칭하지 않는 렌탈사(${[...new Set(ex)].join(',')}) 상품`); continue; }
      const mine = live.find((p) => fv(p, 'goods_brand') === job.rental.code);
      if (mine && rowOk(mine, job.rental)) { done.push(`${code} 이미 같은 렌탈료`); continue; }
      let pd;
      if (mine) { [...mine.elements].forEach((e) => { e.disabled = false; }); pd = new FormData(mine); fillRow(pd, mine, job.rental); }
      else {
        const pf = d.getElementById('PriceInputForm');
        if (!pf) { skipped.push(`${code} 렌탈사 신규 폼 없음`); continue; }
        [...pf.elements].forEach((e) => { e.disabled = false; });
        pd = new FormData(pf);
        SLOTS.forEach((s) => ['goods_period_', 'goods_con_', 'goods_price_', 'goods_price_saved_'].forEach((k) => pd.set(k + s, '')));
        pd.set('goods_brand', job.rental.code); pd.set('goods_status', 'a');
        fillRow(pd, null, job.rental);
      }
      const res = await post(`${ADM}goodsprice_action.php`, pd, 20000);
      steps.push(`${code} ${mine ? '렌탈사 줄 수정' : '렌탈사 줄 등록'} 요청 (HTTP ${res.status || '응답 지연'})`);
      let ok = false;
      for (const w of [500, 1500, 3000, 5000]) {
        await sleep(w);
        const d2 = parse(await get(`${ADM}goods_input.php?mode=mod&code=${code}`));
        const row = liveRows(d2).find((p) => fv(p, 'goods_brand') === job.rental.code);
        if (rowOk(row, job.rental)) { ok = true; break; }
      }
      if (!ok) return { ok: false, code, steps, error: `${code} 렌탈료 저장이 확인되지 않음` };
      done.push(`${code} ${mine ? '수정' : '등록'}`);
    }
    if (!done.length) return { ok: false, skip: true, steps, error: skipped.join(' / ') || '넣을 상품 없음' };
    const same = done.every((s) => / 이미 같은 렌탈료$/.test(s));   // 하나도 저장하지 않음 (모두 이미 같은 값)
    return { ok: true, same, code: done.join(', '), steps: [...steps, ...skipped.map((s) => '건너뜀 ' + s)] };
  }

  async function verify(code, job) {
    const d = parse(await get(`${ADM}goods_input.php?mode=mod&code=${code}`));
    const f = d.forms.modifyForm;
    if (!f || f.elements.goods_code.value !== code) return ['상품을 다시 읽지 못함'];
    const v = (n) => (f.elements[n] ? f.elements[n].value : '');
    const radio = (n) => { const r = [...f.querySelectorAll(`input[name="${n}"]`)].find((x) => x.checked); return r ? r.value : ''; };
    const bad = [];
    if (v('goods_name') !== job.name) bad.push('상품명 다름');
    if (v('goods_modelname') !== job.model) bad.push('모델명 다름');
    if (v('goods_rental') !== job.brand.code) bad.push('브랜드 다름');
    if (v('goods_all_cate2') !== job.cate.c2) bad.push('분류 다름');
    if (radio('goods_status_open') !== 'n') bad.push('진열상태가 숨김이 아님');
    if (!v('goods_thum_old')) bad.push('대표썸네일 없음');
    if (job.colors && v('goods_colors') !== job.colors) bad.push(`색상 스와치 다름(${v('goods_colors') || '빈칸'})`);
    (job.images || []).slice(0, 4).forEach((im, i) => { if (!v(`goods_image_${i + 1}_old`)) bad.push(`상세이미지 #${i + 1} 없음`); });
    const nd = (job.detailUrls || job.details || []).length;
    if (nd && (v('goods_description').match(/<img/g) || []).length < nd) bad.push('상품설명 이미지 수 부족');
    const pf = [...d.querySelectorAll('form[id^="PriceInputForm_"]')].find((p) => p.elements.goods_brand && p.elements.goods_brand.value === job.rental.code);
    if (!pf) bad.push(`렌탈사(${job.rental.code}) 줄 없음`);
    else job.rental.rows.forEach((r, i) => {
      const s = SLOTS[i];
      if ((pf.elements[`goods_price_${s}`] || {}).value !== String(r.price)) bad.push(`${r.period}개월 렌탈료 다름`);
    });
    return bad;
  }

  // ---------- ★ 체크한 상품 분류 바꾸기 (가전종합 구분1·2, 2026-11-30) ----------
  //  일괄 등록 때 분류를 못 찾아 "기타 > 기타"로 들어간 상품 등을, 목록에서 체크한 뒤 한 번에 다른 분류로 옮긴다.
  //  상품 수정 화면의 폼을 그대로 다시 저장하면서 goods_all_cate1·2 만 바꿈 (이미지는 새로 올리지 않음) → 다시 읽어 확인
  async function allCates() {
    const d = parse(await get(`${ADM}goods_input.php?mode=reg`));
    const c1sel = d.querySelector('select[name="goods_all_cate1"]');
    const c1s = c1sel ? [...c1sel.options].filter((x) => x.value) : [];
    const lists = await Promise.all(c1s.map((o) => cate2List(o.value)));   // 구분1마다 구분2 목록을 한꺼번에
    const cats = [];
    c1s.forEach((o, i) => lists[i].forEach((c2) => cats.push({ c1: o.value, c1n: o.text.trim(), c2: c2.code, c2n: c2.name })));
    return { cats };
  }
  // 여러 건을 n개씩 동시에
  async function pool(list, n, fn) {
    const out = new Array(list.length);
    let i = 0;
    await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length) { const k = i++; out[k] = await fn(list[k], k); } }));
    return out;
  }
  async function readGoods(code) {
    const d = parse(await get(`${ADM}goods_input.php?mode=mod&code=${code}`));
    const f = d.forms.modifyForm;
    if (!f || !f.elements.goods_code || f.elements.goods_code.value !== code) return null;
    return { d, f, v: (n) => (f.elements[n] ? String(f.elements[n].value || '') : '') };
  }
  async function cateRead(codes) {
    const items = await pool(codes, 6, async (code) => {
      const g = await readGoods(code).catch(() => null);
      if (!g) return { code, error: '상품을 읽지 못함' };
      const open = g.f.querySelector('input[name="goods_status_open"]:checked');   // 진열상태 (n = 숨김) — 엑셀로 분류 바꾸기의 "숨김만" 거르기용
      return { code, name: g.v('goods_name'), model: g.v('goods_modelname'), c1: g.v('goods_all_cate1'), c2: g.v('goods_all_cate2'), open: open ? open.value : '' };
    });
    return { items };
  }
  async function cateMove(job) {
    const g = await readGoods(job.code);
    if (!g) throw new Error(`${job.code} 상품을 읽지 못함`);
    if (g.v('goods_all_cate1') === job.c1 && g.v('goods_all_cate2') === job.c2) return { same: true };
    const fd = new FormData(g.f);
    fd.set('goods_all_cate1', job.c1);
    fd.set('goods_all_cate2', job.c2);
    // 이미지 칸은 비운 채 보내서 기존 이미지를 그대로 둠
    ['goods_thum', 'goods_image_1', 'goods_image_2', 'goods_image_3', 'goods_image_4', 'goods_image_5', 'goods_image_detail'].forEach((n) => { fd.delete(n + '[]'); fd.append(n + '[]', new File([], ''), ''); });
    if (fd.get('goods_code') !== job.code) throw new Error('저장할 상품코드가 다름 (중단)');
    // 저장 응답이 늦게 오거나(최대 60초) 멈춰도 서버엔 먼저 저장되는 경우가 많아서, 응답을 기다리지 않고 0.4초마다 다시 읽어
    // 분류가 바뀐 게 보이면 바로 끝냄. 응답이 온 뒤에도 4번 더 읽어 안 바뀌었으면 실패.
    // 저장 응답은 상품목록(goods.php)으로 넘어가는 redirect 라, 그대로 따라가면 목록 페이지를 받느라 연결을 오래 잡고 있어
    // (한 사이트 동시 연결 6개 제한) 다음 건들이 줄을 섬 → redirect 를 따라가지 않고, 분류가 바뀐 게 보이면 요청도 바로 끊음
    let res = null;
    const ctrl = new AbortController();
    const kill = setTimeout(() => ctrl.abort(), 60000);
    const sent = fetch(`${ADM}goods_action.php?mode=mod&move=list`, { method: 'POST', body: fd, credentials: 'include', redirect: 'manual', signal: ctrl.signal })
      .then((r) => { res = { status: r.type === 'opaqueredirect' ? 302 : r.status }; }, () => { res = res || { status: 0 }; })
      .finally(() => clearTimeout(kill));
    const t0 = Date.now();
    let after = 0;
    try {
      while (Date.now() - t0 < 65000) {
        await sleep(400);
        const a = await readGoods(job.code).catch(() => null);
        if (a && a.v('goods_all_cate1') === job.c1 && a.v('goods_all_cate2') === job.c2) return { http: res ? res.status : 'pending', ms: Date.now() - t0 };
        if (res && ++after >= 4) break;
      }
    } finally { ctrl.abort(); await sent; }
    throw new Error(`분류 저장이 확인되지 않음 (HTTP ${res ? res.status || '응답 없음' : '응답 지연'})`);
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || typeof msg.type !== 'string' || !msg.type.startsWith('tnc-bulk-')) return;
    if (msg.type === 'tnc-bulk-cates') { allCates().then((r) => sendResponse({ ok: true, ...r })).catch((e) => sendResponse({ ok: false, error: String(e.message || e) })); return true; }
    if (msg.type === 'tnc-bulk-cate-read') { cateRead(msg.codes).then((r) => sendResponse({ ok: true, ...r })).catch((e) => sendResponse({ ok: false, error: String(e.message || e) })); return true; }
    if (msg.type === 'tnc-bulk-cate-move') { cateMove(msg.job).then((r) => sendResponse({ ok: true, ...r })).catch((e) => sendResponse({ ok: false, error: String(e.message || e) })); return true; }
    const done = (p) => p.then((r) => sendResponse({ ok: true, ...r })).catch((e) => sendResponse({ ok: false, error: String(e.message || e) }));
    if (msg.type === 'tnc-bulk-ping') { sendResponse({ ok: true, page: location.pathname }); return; }
    if (msg.type === 'tnc-bulk-brand-add') { done(ensureBrands(msg.names)); return true; }
    if (msg.type === 'tnc-bulk-prepare') { done(prepare(msg.req)); return true; }
    if (msg.type === 'tnc-bulk-rental-find') { done((async () => {
      const d = parse(await get(`${ADM}goods.php`));
      const sel = d.querySelector('select[name="brand"]');
      const want = normR(msg.name);
      const list = sel ? [...sel.options].filter((o) => o.value && normR(o.text).includes(want)).map((o) => ({ code: o.value, name: o.text.trim() })) : [];
      return { list };
    })()); return true; }
    // 엑셀로 분류 일괄 바꾸기 (cate_excel.js): 모델명마다 사이트 상품 찾기 (상조 상품 빼고, 일괄 등록 중복 확인과 같은 규칙)
    if (msg.type === 'tnc-bulk-find') { done(pool(msg.models, 4, async (m) => ({ model: m, list: await findByModel(m, '') })).then((found) => ({ found }))); return true; }
    if (msg.type === 'tnc-bulk-samecheck') { done(sameCheck(msg.job)); return true; }
    if (msg.type === 'tnc-bulk-addrow') {
      addRow(msg.job).then((r) => sendResponse(r)).catch((e) => sendResponse({ ok: false, error: String(e.message || e) }));
      return true;
    }
    // 상세 이미지 한 장 에디터 업로드 → 주소 (패널이 한 장씩 보냄)
    if (msg.type === 'tnc-bulk-upload') {
      dataUrlToFile(msg.file.dataUrl, msg.file.name).then(upload).then((url) => sendResponse({ ok: true, url })).catch((e) => sendResponse({ ok: false, error: String(e.message || e) }));
      return true;
    }
    if (msg.type === 'tnc-bulk-register') {
      register(msg.job).then((r) => sendResponse(r)).catch((e) => sendResponse({ ok: false, error: String(e.message || e) }));
      return true;
    }
  });
})();
