// ★ LG전자 TV 신규 등록 — 관리자 페이지(goods.php / goods_input.php) 안에서 실행 (로그인 쿠키 그대로)
// 오른쪽 패널(lgtv_reg.js)이 보낸 값으로 상품 한 건씩:
//   ① 모델명 중복 확인 → ② 상세페이지 이미지 에디터 업로드 → ③ 신규 상품 저장(goods_action.php?mode=reg, 진열 [숨김])
//      상품명 · 모델명 · 브랜드 LG전자 · 가전종합 TV&디지털>TV · 단독몰 LG전자 생활가전>TV · 필터 · 검색키워드 · 스펙(화면크기) · 대표썸네일 · 상세이미지 #1~#5 · 상품설명
//   → ④ 새 상품코드 찾기 → ⑤ 렌탈사 LG전자구독(1002) 줄을 설치타입마다 [등록] (관리유형 셀프관리 · 관리주기 "셀프관리 / 스탠드")
//   → ⑥ 다시 읽어서 확인 (모자란 타입 줄만 다시 등록)
(() => {
  if (window.__tncAutoLgtv) return;
  window.__tncAutoLgtv = true;

  const ADM = '/admin/';
  const BRAND = '1002';
  const UPLOAD_URL = '/SE/photo_uploader/popup/file_uploader_html5.php';
  const SLOTS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10'];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const parse = (html) => new DOMParser().parseFromString(html, 'text/html');
  const get = async (url) => {
    const r = await fetch(url, { credentials: 'include', cache: 'no-store' });
    if (/login\.php/.test(r.url)) throw new Error('관리자 로그인이 풀렸습니다. 다시 로그인한 뒤 해 주세요.');
    if (!r.ok) throw new Error(`${url.split('?')[0]} HTTP ${r.status}`);
    return r.text();
  };
  const normB = (s) => String(s).replace(/\s|\(|\)|㈜|주식회사/g, '').toLowerCase();
  const dataUrlToFile = async (u, name) => {
    const blob = await (await fetch(u)).blob();
    return new File([blob], name, { type: blob.type || 'image/jpeg' });
  };
  const sp = (s) => String(s || '').replace(/\s+/g, ' ').trim();

  // ---------- 모델명으로 찾기 (모든 렌탈사 · 진열/숨김) ----------
  async function findByModel(model) {
    const d = parse(await get(`${ADM}goods.php?search_item=goods_modelname&search_keyword=${encodeURIComponent(model)}&rowcount=50`));
    const out = [];
    d.querySelectorAll('tr').forEach((tr) => {
      const code = (tr.innerHTML.match(/code=(G\d+)/) || [])[1];
      if (!code || out.some((x) => x.code === code)) return;
      out.push({ code, text: tr.innerText.replace(/\s+/g, ' ').trim().slice(0, 200) });
    });
    const re = new RegExp('(^|[^A-Z0-9])' + model.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![A-Z0-9])', 'i');
    return out.filter((x) => re.test(x.text));
  }

  // ---------- 준비: 렌탈사 이름 · 제휴카드 · LG전자 브랜드 · 중복 ----------
  async function brandRN(name) {
    const html = await get(`${ADM}goods_brand_select.php?search_item=rental_name&search_keyword=${encodeURIComponent(name)}`);
    const rows = [...html.matchAll(/<tr>\s*<td>\s*\d+\s*<\/td>\s*<td>(RN\d+)<\/td>\s*<td>([^<]*)<\/td>\s*<td><span class='label[^']*'>([^<]*)<\/span><\/td>/g)]
      .map((m) => ({ code: m[1], name: m[2].trim(), status: m[3].trim() }));
    return rows.find((r) => r.status === '승인' && normB(r.name) === normB(name)) || null;
  }
  async function prepare(req) {
    const d = parse(await get(`${ADM}goods.php`));
    const sel = d.querySelector('select[name="brand"]');
    const opt = sel ? [...sel.options].find((o) => o.value === BRAND) : null;
    const card = parseInt((await get(`${ADM}goods_card_action.php?brand=${BRAND}`)).replace(/\D/g, ''), 10) || 0;
    const brand = await brandRN('LG전자');
    const dup = {};
    for (const m of req.models) dup[m] = await findByModel(m);
    // 템플릿 상품(비슷한 기존 상품)의 분류·필터
    const tmpl = {};
    for (const c of req.tmpls || []) {
      try {
        const f = parse(await get(`${ADM}goods_input.php?mode=mod&code=${encodeURIComponent(c)}`)).forms.modifyForm;
        if (!f || !f.elements.goods_code || f.elements.goods_code.value !== c) continue;
        const o = {};
        ['goods_name', 'goods_all_cate1', 'goods_all_cate2', 'goods_lg_cate1', 'goods_lg_cate2', 'goods_filter', 'goods_filter2', 'goods_filter_one', 'goods_filter_one2'].forEach((n) => { o[n] = fv(f, n); });
        tmpl[c] = o;
      } catch (e) { /* 못 읽으면 미리보기에서 "템플릿 상품 없음" */ }
    }
    return { rentalName: opt ? opt.text.trim() : '', card, brand, dup, tmpl };
  }

  // ---------- 업로드 · 저장 ----------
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
  async function post(url, fd, ms) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), ms);
    try {
      const r = await fetch(url, { method: 'POST', body: fd, credentials: 'include', signal: ctrl.signal });
      return { status: r.status, text: await r.text() };
    } catch (e) { return { status: 0, text: '' }; } finally { clearTimeout(t); }
  }
  const setRadio = (fd, name, v) => { fd.delete(name); fd.append(name, v); };
  const fv = (f, n) => (f && f.elements[n] ? String(f.elements[n].value || '') : '');
  const lgForms = (doc) => [...doc.querySelectorAll('form')].filter((f) => /^PriceInputForm_/.test(f.id || '') && fv(f, 'mode') === 'mod' && fv(f, 'goods_status') !== 'd' && fv(f, 'goods_brand') === BRAND);
  // 렌탈사 줄의 관리주기 글자 (첫 칸) — 줄 하나 = 관리주기 하나 (예: "12개월방문 / 프리미엄")
  const cycleOfForm = (f) => { for (const s of SLOTS) { const v = sp(fv(f, 'goods_mcycle_' + s)); if (v) return v; } return ''; };
  const formOk = (f, g) => g.rows.every((r) => SLOTS.some((s) => fv(f, 'goods_period_' + s) === '의무' + r.period && fv(f, 'goods_price_' + s) === String(r.price) && fv(f, 'goods_mtype_' + s) === g.mtype && sp(fv(f, 'goods_mcycle_' + s)) === sp(g.mcycle)));
  const hasBlock = (fs, g) => fs.some((f) => cycleOfForm(f) === sp(g.mcycle) && formOk(f, g));

  // 렌탈사 신규 폼 → LG전자구독 관리주기 줄 하나 [등록]
  async function regType(code, g, job) {
    const d = parse(await get(`${ADM}goods_input.php?mode=mod&code=${code}`));
    if (hasBlock(lgForms(d), g)) return 'skip';
    const pf = d.getElementById('PriceInputForm');
    if (!pf) throw new Error(`${code}: 렌탈사 신규 등록 폼을 찾지 못했습니다`);
    const pd = new FormData(pf);
    if (pd.get('goods_code') !== code) throw new Error('신규 등록 폼의 상품코드가 다름 (중단)');
    pd.set('goods_brand', BRAND);
    pd.set('goods_discount_card', String(job.card));
    SLOTS.forEach((s, i) => {
      const r = g.rows[i];
      pd.set(`goods_period_${s}`, r ? `의무${r.period}` : '');
      pd.set(`goods_con_${s}`, r ? `계약${r.period}개월` : '');
      pd.set(`goods_price_${s}`, r ? String(r.price) : '');
      pd.set(`goods_price_saved_${s}`, r ? String(Math.max(0, r.price - job.card)) : '');
      pd.set(`goods_fixprice_${s}`, '');
      pd.set(`goods_promo_${s}`, '');
      pd.set(`goods_mtype_${s}`, r ? g.mtype : '');
      pd.set(`goods_mcycle_${s}`, r ? g.mcycle : '');
    });
    pd.set('goods_briefing', g.brief);
    pd.set('goods_status', 'a');
    const res = await post(`${ADM}goodsprice_action.php`, pd, 20000);
    for (const w of [500, 1000, 2000, 3000, 5000]) {
      await sleep(w);
      const d2 = parse(await get(`${ADM}goods_input.php?mode=mod&code=${code}`));
      if (hasBlock(lgForms(d2), g)) return 'done';
    }
    throw new Error(`${g.mcycle} 줄 등록이 확인되지 않음${res.status && res.status !== 200 ? ' (HTTP ' + res.status + ')' : ''}`);
  }

  // ---------- 한 건 등록 ----------
  async function register(job) {
    const steps = [];
    const say = (s) => steps.push(s);
    let code = job.resume || '';
    if (!code) {
      const before = await findByModel(job.model);
      if (before.length) return { ok: false, skip: true, steps, error: `이미 있는 모델: ${before.map((x) => x.code).join(', ')}` };

      // 패널이 한 장씩 미리 올려 둔 주소(detailUrls)를 씀 (v0.11.2)
      const urls = job.detailUrls ? job.detailUrls.slice() : [];
      if (!job.detailUrls) for (const d of job.details) urls.push(await upload(await dataUrlToFile(d.dataUrl, d.name)));
      const desc = urls.length ? '<p>' + urls.map((u) => `<img src="${u}" title="${u.split('/').pop()}"><br style="clear:both;">`).join('') + '</p>' : '';
      say(`상세 ${urls.length}장 업로드`);

      const d = parse(await get(`${ADM}goods_input.php?mode=reg`));
      const f = d.forms.modifyForm;
      if (!f || !f.elements.mode || f.elements.mode.value !== 'reg') throw new Error('신규 등록 화면(modifyForm)을 읽지 못했습니다 (로그인 확인)');
      const fd = new FormData(f);
      Object.entries(job.body).forEach(([k, v]) => fd.set(k, v));
      fd.set('goods_description', desc);
      setRadio(fd, 'goods_one_brand', 'lg');
      setRadio(fd, 'goods_status_open', 'n');   // 진열상태 [숨김]
      setRadio(fd, 'goods_status_sales', 'y');
      setRadio(fd, 'goods_status', 'a');
      ['goods_thum[]', 'goods_image_1[]', 'goods_image_2[]', 'goods_image_3[]', 'goods_image_4[]', 'goods_image_5[]', 'goods_image_detail[]'].forEach((n) => fd.delete(n));
      fd.append('goods_thum[]', await dataUrlToFile(job.thumb.dataUrl, job.thumb.name));
      for (let i = 0; i < 5; i++) {
        const im = job.images[i];
        if (im) fd.append(`goods_image_${i + 1}[]`, await dataUrlToFile(im.dataUrl, im.name));
      }
      const res = await post(`${ADM}goods_action.php?mode=reg&move=list`, fd, 90000);
      say(`상품 저장 요청 (HTTP ${res.status || '응답 지연'})`);

      code = (res.text.match(/code=(G\d+)/) || [])[1] || '';
      for (const w of [0, 800, 2000, 4000, 6000]) {
        if (code) break;
        if (w) await sleep(w);
        const now = await findByModel(job.model);
        if (now.length) code = now.map((x) => x.code).sort().pop();
      }
      if (!code) throw new Error('상품을 저장했지만 새 상품코드를 찾지 못했습니다 (목록에서 모델명으로 확인해 주세요)');
      say(`새 상품 ${code}`);
    } else say(`이어서 ${code}`);

    // 관리주기마다 LG전자구독 줄 (엑셀 순서: 예 12개월방문 / 프리미엄 → 12개월방문 / 라이트 플러스)
    for (const g of job.blocks) {
      const r = await regType(code, g, job);
      say(`${g.mcycle} ${r === 'skip' ? '이미 있음' : '등록'}`);
    }

    let bad = [];
    for (const w of [300, 1500, 3000]) {
      await sleep(w);
      bad = await verify(code, job);
      if (!bad.length) break;
    }
    return { ok: !bad.length, code, steps, error: bad.join(' / ') };
  }

  // ---------- 이미 있는 상품 고치기 (예: ★ 엑셀로 일괄 등록으로 잘못 들어간 LG 상품, 2026-12-01) ----------
  //  ① 상품 정보: 단독몰 [LG전자] 체크 · LG전자 구분1·2 · 가전종합 구분1·2 · 필터(가전종합·단독몰 1·2차) · 검색키워드 · 상품명 (템플릿 기준)
  //     이미지 칸은 빈 채로 보내 기존 이미지·상품설명 유지
  //  ② LG전자구독 렌탈사 줄: 관리주기마다 — 이미 맞는 줄은 그대로, 안 맞는 기존 줄은 고쳐서 쓰고, 모자라면 새로 등록
  const BODY_KEYS = ['goods_name', 'goods_all_cate1', 'goods_all_cate2', 'goods_lg_cate1', 'goods_lg_cate2', 'goods_filter', 'goods_filter2', 'goods_filter_one', 'goods_filter_one2', 'goods_keyword'];
  const radioOf = (f, n) => { const r = [...f.querySelectorAll(`input[name="${n}"]`)].find((x) => x.checked); return r ? r.value : ''; };
  const bodyDiff = (f, body) => BODY_KEYS.filter((n) => body[n] != null && sp(fv(f, n)) !== sp(body[n]));
  async function readMod(code) {
    const d = parse(await get(`${ADM}goods_input.php?mode=mod&code=${code}`));
    const f = d.forms.modifyForm;
    if (!f || fv(f, 'goods_code') !== code) throw new Error(`${code} 상품을 읽지 못함`);
    return { d, f };
  }
  async function fixBody(code, body) {
    const { f } = await readMod(code);
    if (!bodyDiff(f, body).length && radioOf(f, 'goods_one_brand') === 'lg') return 'same';
    const fd = new FormData(f);
    BODY_KEYS.forEach((n) => { if (body[n] != null) fd.set(n, body[n]); });
    setRadio(fd, 'goods_one_brand', 'lg');
    ['goods_thum', 'goods_image_1', 'goods_image_2', 'goods_image_3', 'goods_image_4', 'goods_image_5', 'goods_image_detail'].forEach((n) => { fd.delete(n + '[]'); fd.append(n + '[]', new File([], ''), ''); });
    if (fd.get('goods_code') !== code) throw new Error('저장할 상품코드가 다름 (중단)');
    let res = null;
    const ctrl = new AbortController();
    const kill = setTimeout(() => ctrl.abort(), 60000);
    const sent = fetch(`${ADM}goods_action.php?mode=mod&move=list`, { method: 'POST', body: fd, credentials: 'include', redirect: 'manual', signal: ctrl.signal })
      .then((r) => { res = { status: r.type === 'opaqueredirect' ? 302 : r.status }; }, () => { res = res || { status: 0 }; })
      .finally(() => clearTimeout(kill));
    const t0 = Date.now();
    let after = 0, left = [];
    try {
      while (Date.now() - t0 < 65000) {
        await sleep(500);
        const a = await readMod(code).catch(() => null);
        if (a) { left = bodyDiff(a.f, body); if (!left.length && radioOf(a.f, 'goods_one_brand') === 'lg') return 'done'; }
        if (res && ++after >= 4) break;
      }
    } finally { ctrl.abort(); await sent; }
    throw new Error(`상품 정보 저장이 확인되지 않음 (${left.join(', ') || '단독몰 LG전자'})`);
  }
  async function fixRow(code, form, g, job) {
    [...form.elements].forEach((e) => { e.disabled = false; });
    const pd = new FormData(form);
    pd.set('goods_discount_card', String(job.card));
    SLOTS.forEach((s, i) => {
      const r = g.rows[i];
      pd.set(`goods_period_${s}`, r ? `의무${r.period}` : '');
      pd.set(`goods_con_${s}`, r ? `계약${r.period}개월` : '');
      pd.set(`goods_price_${s}`, r ? String(r.price) : '');
      pd.set(`goods_price_saved_${s}`, r ? String(Math.max(0, r.price - job.card)) : '');
      pd.set(`goods_fixprice_${s}`, '');
      pd.set(`goods_promo_${s}`, '');
      pd.set(`goods_mtype_${s}`, r ? g.mtype : '');
      pd.set(`goods_mcycle_${s}`, r ? g.mcycle : '');
    });
    pd.set('goods_briefing', g.brief);
    const res = await post(`${ADM}goodsprice_action.php`, pd, 20000);
    for (const w of [500, 1000, 2000, 3000, 5000]) {
      await sleep(w);
      const { d } = await readMod(code);
      if (hasBlock(lgForms(d), g)) return;
    }
    throw new Error(`${g.mcycle} 줄 수정이 확인되지 않음${res.status && res.status !== 200 ? ' (HTTP ' + res.status + ')' : ''}`);
  }
  async function fix(job) {
    const steps = [];
    const { f } = await readMod(job.code);
    if (sp(fv(f, 'goods_modelname')).toUpperCase() !== sp(job.model).toUpperCase()) return { ok: false, error: `모델명 다름(${fv(f, 'goods_modelname')})` };
    let changed = false;
    if (job.body) { const r = await fixBody(job.code, job.body); steps.push(r === 'same' ? '상품정보 이미 맞음' : '단독몰 LG전자·분류·필터 고침'); changed = changed || r !== 'same'; }
    for (const g of job.blocks) {
      const { d } = await readMod(job.code);
      const fs = lgForms(d);
      if (hasBlock(fs, g)) { steps.push(`${g.mcycle} 이미 맞음`); continue; }
      const free = fs.filter((x) => !job.blocks.some((b) => hasBlock([x], b)));
      if (free.length) { await fixRow(job.code, free[0], g, job); steps.push(`${g.mcycle} 기존 줄 고침`); }
      else { await regType(job.code, g, job); steps.push(`${g.mcycle} 줄 등록`); }
      changed = true;
    }
    const { d } = await readMod(job.code);
    const fs = lgForms(d);
    const bad = job.blocks.filter((g) => !hasBlock(fs, g)).map((g) => `${g.mcycle} 줄 없음/값 다름`);
    fs.forEach((x) => { const g = job.blocks.find((b) => sp(b.mcycle) === cycleOfForm(x)); if (g && sp(fv(x, 'goods_briefing')) !== sp(g.brief)) bad.push(`${g.mcycle} 추가안내정보 다름`); });
    if (bad.length) return { ok: false, steps, error: bad.join(' / ') };
    const extra = fs.length - job.blocks.length;
    return { ok: true, same: !changed, steps, warn: extra > 0 ? `LG전자구독 줄이 ${extra}개 더 있음 (관리자에서 확인)` : '' };
  }

  async function verify(code, job) {
    const d = parse(await get(`${ADM}goods_input.php?mode=mod&code=${code}`));
    const f = d.forms.modifyForm;
    if (!f || !f.elements.goods_code || f.elements.goods_code.value !== code) return ['상품을 다시 읽지 못함'];
    const v = (n) => (f.elements[n] ? String(f.elements[n].value || '') : '');
    const radio = (n) => { const r = [...f.querySelectorAll(`input[name="${n}"]`)].find((x) => x.checked); return r ? r.value : ''; };
    const bad = [];
    ['goods_name', 'goods_modelname', 'goods_rental', 'goods_all_cate2', 'goods_lg_cate2', 'goods_filter', 'goods_filter2', 'goods_filter_one', 'goods_filter_one2', 'goods_keyword'].forEach((n) => {
      if (job.body[n] != null && v(n).trim() !== String(job.body[n]).trim()) bad.push(`${n} 다름("${v(n)}")`);
    });
    if (radio('goods_one_brand') !== 'lg') bad.push('단독몰이 LG전자가 아님');
    if (radio('goods_status_open') !== 'n') bad.push('진열상태가 숨김이 아님');
    if (!v('goods_thum_old')) bad.push('대표썸네일 없음');
    job.images.forEach((im, i) => { if (im && !v(`goods_image_${i + 1}_old`)) bad.push(`상세이미지 #${i + 1} 없음`); });
    const nd = (job.detailUrls || job.details || []).length;
    if (nd && (v('goods_description').match(/<img/gi) || []).length < nd) bad.push('상품설명 이미지 수 부족');
    const fs = lgForms(d);
    job.blocks.forEach((g) => { if (!hasBlock(fs, g)) bad.push(`${g.mcycle} 줄 없음/값 다름`); });
    if (fs.length > job.blocks.length) bad.push(`LG전자구독 줄이 ${fs.length}개 (예상 ${job.blocks.length}개)`);
    fs.forEach((x) => { const g = job.blocks.find((b) => sp(b.mcycle) === cycleOfForm(x)); if (g && sp(fv(x, 'goods_briefing')) !== sp(g.brief)) bad.push(`${g.mcycle} 추가안내정보 다름`); });
    return bad;
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || typeof msg.type !== 'string' || !msg.type.startsWith('tnc-lgtv-')) return;
    if (msg.type === 'tnc-lgtv-prepare') { prepare(msg.req).then((r) => sendResponse({ ok: true, ...r })).catch((e) => sendResponse({ ok: false, error: String(e.message || e) })); return true; }
    if (msg.type === 'tnc-lgtv-fix') { fix(msg.job).then((r) => sendResponse(r)).catch((e) => sendResponse({ ok: false, error: String(e.message || e) })); return true; }
    if (msg.type === 'tnc-lgtv-upload') { dataUrlToFile(msg.file.dataUrl, msg.file.name).then(upload).then((url) => sendResponse({ ok: true, url })).catch((e) => sendResponse({ ok: false, error: String(e.message || e) })); return true; }
    if (msg.type === 'tnc-lgtv-register') { register(msg.job).then((r) => sendResponse(r)).catch((e) => sendResponse({ ok: false, error: String(e.message || e) })); return true; }
  });
})();
