// ★ 숨김 상품 채우기 (쿠쿠) — 관리자 상품목록(goods.php) 안에서 실행 (같은 사이트라 로그인 그대로)
//  오른쪽 패널(cuckoo_fill.js)이 보낸 값으로, 목록에서 체크한 상품을 한 건씩:
//   ① 상세페이지 이미지를 에디터 업로드 주소로 올림
//   ② 상품 본체 저장: 상품명 · 쿠쿠 단독몰 분류(사이즈) · 필터 · 스펙 · 대표썸네일 · 상세이미지 #1~#5 · 상품설명 · 추천문구 · 검색키워드
//   ③ 렌탈사 쿠쿠(1009) 줄을 관리방법(셀프관리 / N개월방문)마다 등록 (이미 있는 관리방법은 건너뜀)
//   ④ 다시 읽어서 확인 (저장 응답이 500이거나 멈춰도 서버엔 저장됐을 수 있어 항상 재확인)
(() => {
  if (window.__tncAutoCuckoo) return;
  window.__tncAutoCuckoo = true;

  const ADM = '/admin/';
  const BRAND = '1009';
  const UPLOAD_URL = '/SE/photo_uploader/popup/file_uploader_html5.php';
  const SLOTS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10'];
  const IMG_NAMES = ['goods_thum', 'goods_image_1', 'goods_image_2', 'goods_image_3', 'goods_image_4', 'goods_image_5'];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const parse = (html) => new DOMParser().parseFromString(html, 'text/html');
  const fv = (f, n) => (f && f.elements[n] ? String(f.elements[n].value || '') : '');

  async function fetchDoc(url) {
    const res = await fetch(url, { credentials: 'include', cache: 'no-store' });
    const t = await res.text();
    if (/login\.php/.test(res.url)) throw new Error('로그인이 풀렸습니다. 다시 로그인한 뒤 해 주세요.');
    return parse(t);
  }
  async function editDoc(code) {
    const d = await fetchDoc(`${ADM}goods_input.php?mode=mod&code=${code}`);
    const f = d.forms.modifyForm;
    return f && fv(f, 'goods_code') === code ? d : null;
  }
  // redirect 는 따라가지 않음: 저장 응답이 상품목록(goods.php)으로 넘어가 목록까지 받느라 연결을 오래 잡고 있었음 (2026-11-30)
  async function post(url, fd, ms) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), ms || 30000);
    try {
      const r = await fetch(url, { method: 'POST', body: fd, credentials: 'include', redirect: 'manual', signal: ctrl.signal });
      if (r.type !== 'opaqueredirect') await r.text();
      return r.type === 'opaqueredirect' ? 302 : r.status;
    } catch (e) { return 0; } finally { clearTimeout(t); }
  }
  // 저장 요청을 보내 놓고 응답을 기다리지 않고 0.4초마다 check() → 맞으면 요청을 끊고 끝. 응답이 온 뒤 4번 더 봐도 안 맞으면 false
  async function saveAndPoll(url, fd, ms, check) {
    const ctrl = new AbortController();
    let http = null;
    const kill = setTimeout(() => ctrl.abort(), ms);
    const sent = fetch(url, { method: 'POST', body: fd, credentials: 'include', redirect: 'manual', signal: ctrl.signal })
      .then((r) => { http = r.type === 'opaqueredirect' ? 302 : r.status; }, () => { http = http || 0; })
      .finally(() => clearTimeout(kill));
    const t0 = Date.now();
    let after = 0;
    try {
      while (Date.now() - t0 < ms + 5000) {
        await sleep(400);
        try { if (await check()) return { ok: true, http: http == null ? '응답 전' : http }; } catch (e) { /* 다음에 다시 */ }
        if (http != null && ++after >= 4) break;
      }
      return { ok: false, http };
    } finally { ctrl.abort(); await sent; }
  }
  async function pool(list, n, fn) {
    const out = new Array(list.length);
    let i = 0;
    await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length) { const k = i++; out[k] = await fn(list[k], k); } }));
    return out;
  }
  async function pollUntil(fn, waits = [500, 1000, 2000, 3000, 5000]) {
    for (const w of waits) { await sleep(w); try { if (await fn()) return true; } catch (e) { /* 다음에 다시 */ } }
    return false;
  }
  const dataUrlToFile = async (u, name) => {
    const blob = await (await fetch(u)).blob();
    return new File([blob], name, { type: blob.type || 'image/jpeg' });
  };

  // ---------- 목록에서 체크한 상품 ----------
  function checkedCodes() {
    const out = [];
    document.querySelectorAll('input[type=checkbox][name="idx[]"]:checked').forEach((c) => {
      const tr = c.closest('tr');
      const m = tr && tr.innerHTML.match(/code=(G\d+)/);
      if (m && !out.includes(m[1])) out.push(m[1]);
    });
    return out;
  }

  // ---------- 렌탈사 줄 ----------
  const priceForms = (d) => [...d.querySelectorAll('form')].filter((f) => /^PriceInputForm_/.test(f.id || f.name || '') && fv(f, 'mode') === 'mod' && fv(f, 'goods_status') !== 'd');
  const slotsOf = (f) => SLOTS.filter((s) => f.elements['goods_price_' + s]).map((s) => ({
    s, per: fv(f, 'goods_period_' + s), price: fv(f, 'goods_price_' + s), promo: fv(f, 'goods_promo_' + s), mt: fv(f, 'goods_mtype_' + s), mc: fv(f, 'goods_mcycle_' + s),
  })).filter((x) => x.per || x.price);
  // 관리방법: 관리주기 "N개월방문" → N, "셀프관리"/관리유형 셀프 → 0, 모르면 -1
  function visitOf(f) {
    const sl = slotsOf(f);
    for (const x of sl) { const m = x.mc.match(/(\d+)\s*개월\s*방문/); if (m) return Number(m[1]); }
    if (sl.some((x) => x.mt === 'self' || /셀프|자가/.test(x.mc))) return 0;
    return -1;
  }
  const ckForms = (d) => priceForms(d).filter((f) => fv(f, 'goods_brand') === BRAND);

  // ---------- 미리보기용 읽기 ----------
  async function read(codes) {
    // 6건씩 동시에 읽음 (순서는 체크한 순서 그대로)
    const out = await pool(codes, 6, async (code) => {
      const d = await editDoc(code).catch(() => null);
      if (!d) return { code, error: '수정 화면을 읽지 못함' };
      const f = d.forms.modifyForm;
      const spec = {}, specLabels = {};
      [...f.elements].forEach((e) => {
        if (!/^spec_\d+$/.test(e.name)) return;
        spec[e.name] = e.value;
        // 칸 이름 = 입력칸이 들어 있는 그 칸(td)의 글자. 화면 구조: <td>색상<br><input name="spec_04"></td>
        //  (0.7.0 은 바로 앞 칸 글자를 읽어 이름이 한 칸씩 밀렸음 → spec_04(색상)를 "품목"으로 알려 줌)
        const td = e.closest('td');
        let lab = '';
        if (td) {
          const c = td.cloneNode(true);
          c.querySelectorAll('input,select,textarea,script,style,button').forEach((x) => x.remove());
          lab = c.textContent;
        }
        specLabels[e.name] = lab.replace(/\s+/g, ' ').trim().slice(0, 30);
      });
      const descSrcs = [...parse(fv(f, 'goods_description')).querySelectorAll('img')].map((i) => i.getAttribute('src') || '').filter(Boolean)
        .map((s) => new URL(s, location.origin).href);
      const c2 = f.elements.goods_cuckoo_cate2;
      const radio = (n) => { const r = [...f.querySelectorAll(`input[name="${n}"]`)].find((x) => x.checked); return r ? r.value : ''; };
      return ({
        code,
        model: fv(f, 'goods_modelname').trim(),
        name: fv(f, 'goods_name'),
        open: radio('goods_status_open'),
        one: radio('goods_one_brand'),
        cate1: fv(f, 'goods_cuckoo_cate1'),
        cate2: fv(f, 'goods_cuckoo_cate2'),
        cate2Opts: c2 && c2.options ? [...c2.options].filter((o) => o.value).map((o) => ({ v: o.value, t: o.text.trim() })) : [],
        filter2: fv(f, 'goods_filter2'), filterOne: fv(f, 'goods_filter_one'), filterOne2: fv(f, 'goods_filter_one2'),
        recommend: fv(f, 'goods_recommend'), keyword: fv(f, 'goods_keyword'),
        spec, specLabels, descSrcs,
        imgs: IMG_NAMES.map((n) => fv(f, n + '_old')),
        descImgs: (fv(f, 'goods_description').match(/<img/gi) || []).length,
        forms: ckForms(d).map((p) => ({ fc: fv(p, 'code'), visit: visitOf(p), slots: slotsOf(p) })),
      });
    });
    const card = Number(((await (await fetch(`${ADM}goods_card_action.php?brand=${BRAND}`, { credentials: 'include', cache: 'no-store' })).text()).match(/\d+/) || ['0'])[0]);
    return { items: out, card };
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

  // ---------- 한 건 적용 ----------
  async function apply(job) {
    const steps = [];
    const say = (s) => steps.push(s);
    const d0 = await editDoc(job.code);
    if (!d0) throw new Error(`${job.code} 수정 화면을 읽지 못함`);
    const f0 = d0.forms.modifyForm;
    if (fv(f0, 'goods_modelname').trim().toUpperCase() !== job.model.toUpperCase()) throw new Error(`모델명이 다름 (사이트 ${fv(f0, 'goods_modelname')}) — 중단`);
    const before = IMG_NAMES.map((n) => fv(f0, n + '_old'));

    // ① 상세페이지 업로드
    let desc = null;
    if (job.details && job.details.length) {
      const urls = [];
      for (const x of job.details) urls.push(await upload(await dataUrlToFile(x.dataUrl, x.name)));
      desc = '<p>' + urls.map((u) => `<img src="${u}" title="${u.split('/').pop()}"><br style="clear:both;">`).join('') + '</p>';
      say(`상세 ${urls.length}장 업로드`);
    }

    // ② 상품 본체 저장
    if (job.body || desc || job.images) {
      const fd = new FormData(f0);
      Object.entries(job.body || {}).forEach(([k, v]) => fd.set(k, v));
      if (desc) fd.set('goods_description', desc);
      IMG_NAMES.forEach((n) => fd.delete(n + '[]'));
      ['goods_image_detail[]'].forEach((n) => fd.delete(n));
      let nImg = 0, nDel = 0;
      for (let i = 0; i < IMG_NAMES.length; i++) {
        const n = IMG_NAMES[i];
        const img = job.images ? job.images[i] : null;
        if (img) { fd.append(n + '[]', await dataUrlToFile(img.dataUrl, img.name)); nImg++; }
        else {
          fd.append(n + '[]', new File([], ''), '');
          if (job.images && job.delOld && before[i]) {
            const cb = f0.querySelector(`input[type=checkbox][name="${n}_del"]`);
            if (cb) { fd.set(n + '_del', cb.value || 'y'); nDel++; }
          }
        }
      }
      if (fd.get('goods_code') !== job.code) throw new Error('저장할 상품코드가 다름 (중단)');
      const t0 = Date.now();
      const sv = await saveAndPoll(`${ADM}goods_action.php?mode=mod&move=list`, fd, 90000, async () => !(await checkBody(job, before, desc)).length);
      say(`상품 저장 (HTTP ${sv.http || '응답 지연'} · ${((Date.now() - t0) / 1000).toFixed(1)}초) · 이미지 ${nImg}장${nDel ? ` · 이전 이미지 ${nDel}개 지움` : ''}`);
      if (!sv.ok) {
        const bad = await checkBody(job, before, desc);
        throw new Error('상품 저장이 확인되지 않음: ' + bad.join(', '));
      }
    }

    // ③ 렌탈사 줄 (관리방법별)
    for (const g of job.rental ? job.rental.groups : []) {
      const d = await editDoc(job.code);
      if (!d) throw new Error('상품을 다시 읽지 못함');
      if (ckForms(d).some((f) => visitOf(f) === g.visit)) { say(`${g.label} 줄 이미 있음`); continue; }
      const nf = d.getElementById('PriceInputForm');
      if (!nf || !nf.elements.goods_brand) throw new Error('렌탈사 신규 등록 폼을 찾지 못함');
      [...nf.elements].forEach((e) => { e.disabled = false; e.readOnly = false; });
      nf.elements.goods_brand.value = BRAND;
      if (nf.elements.goods_brand.value !== BRAND) throw new Error('신규 등록 폼에 쿠쿠(1009) 항목이 없음');
      const set = (n, v) => { if (nf.elements[n]) nf.elements[n].value = v; };
      SLOTS.forEach((s, i) => {
        const r = g.rows[i];
        ['goods_period_', 'goods_con_', 'goods_price_', 'goods_price_saved_', 'goods_fixprice_', 'goods_promo_', 'goods_mtype_', 'goods_mcycle_'].forEach((p) => set(p + s, ''));
        if (!r) return;
        set('goods_period_' + s, '의무' + r.period);
        set('goods_con_' + s, '계약' + r.period + '개월');
        set('goods_price_' + s, String(r.price));
        set('goods_price_saved_' + s, String(Math.max(0, r.price - job.rental.card)));
        set('goods_promo_' + s, r.promo || '');
        set('goods_mtype_' + s, g.visit ? 'visit' : 'self');
        set('goods_mcycle_' + s, g.visit ? `${g.visit}개월방문` : '셀프관리');
      });
      set('goods_discount_card', String(job.rental.card));
      if (g.brief != null) set('goods_briefing', g.brief);
      set('goods_status', 'a');
      const fd = new FormData(nf);
      if (fd.get('goods_code') !== job.code) throw new Error('렌탈사 폼의 상품코드가 다름 (중단)');
      const http = await post(`${ADM}goodsprice_action.php`, fd, 30000);
      const ok = await pollUntil(async () => {
        const dd = await editDoc(job.code);
        const f = dd && ckForms(dd).find((x) => visitOf(x) === g.visit);
        return f && g.rows.every((r) => slotsOf(f).some((x) => x.per === '의무' + r.period && Number(x.price) === r.price));
      }, [500, 1000, 2000, 3000, 5000, 6000]);
      if (!ok) throw new Error(`${g.label} 렌탈사 줄 등록이 확인되지 않음${http && http !== 200 ? ' (HTTP ' + http + ')' : ''}`);
      say(`${g.label} 줄 등록`);
    }
    return { ok: true, steps };
  }

  async function checkBody(job, before, desc) {
    const d = await editDoc(job.code);
    if (!d) return ['상품을 다시 읽지 못함'];
    const f = d.forms.modifyForm;
    const bad = [];
    Object.entries(job.body || {}).forEach(([k, v]) => {
      const e = f.elements[k];
      if (!e) return;
      const norm = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
      if (norm(e.value) !== norm(v)) bad.push(k);
    });
    if (job.images) IMG_NAMES.forEach((n, i) => {
      const now = fv(f, n + '_old');
      if (job.images[i] && (!now || now === before[i])) bad.push(n + ' 안 바뀜');
    });
    if (desc && (fv(f, 'goods_description').match(/<img/gi) || []).length < job.details.length) bad.push('상품설명 이미지 수 부족');
    return bad;
  }

  // ---------- 스펙·필터 AI 일괄 채우기용: 가전종합 필터 1·2차 선택지 + 렌탈사 줄 최저 렌탈료 ----------
  //  필터 [관리] 팝업(goods_filter.php)을 읽어 그룹(브랜드 / 월렌탈료 / 사이즈 …)별 체크박스 값·이름을 돌려준다
  async function filterGroups(url) {
    const d = await fetchDoc(url);
    return [...d.querySelectorAll('#ncp_tbl tr')].map((tr) => ({
      title: (tr.querySelector('th') ? tr.querySelector('th').textContent : '').replace(/\s+/g, ' ').trim(),
      opts: [...tr.querySelectorAll("input[name='goods_filter[]']")].map((c) => {
        const lb = d.querySelector(`label[for="${c.id}"]`);
        return { value: c.value, label: (lb ? lb.textContent : c.value.replace(/\*/g, '')).replace(/\s+/g, ' ').trim() };
      }).filter((o) => o.label),
    })).filter((g) => g.opts.length);
  }
  async function filterInfo(code) {
    const d = await editDoc(code);
    if (!d) throw new Error(`${code} 수정 화면을 읽지 못함`);
    const f = d.forms.modifyForm;
    const a1 = fv(f, 'goods_all_cate1'), a2 = fv(f, 'goods_all_cate2');
    const cateName = (n) => { const s = f.elements[n]; const o = s && s.options ? [...s.options].find((x) => x.value === s.value) : null; return o ? o.text.trim() : ''; };
    const out = { code, a1, a2, cate: [cateName('goods_all_cate1'), cateName('goods_all_cate2')].filter(Boolean).join(' > '),
      filter1: fv(f, 'goods_filter'), filter2: fv(f, 'goods_filter2'), brandName: fv(f, 'goods_rental_name'), depth1: [], depth2: [] };
    if (a1) {
      [out.depth1, out.depth2] = await Promise.all([1, 2].map((dp) => filterGroups(`${ADM}goods_filter.php?goods=${code}&depth=${dp}&all1=${a1}&all2=${a2}`)));
    }
    const fees = priceForms(d).flatMap((p) => slotsOf(p).map((x) => Number(String(x.price).replace(/\D/g, '')))).filter((n) => n > 0);
    out.minFee = fees.length ? Math.min(...fees) : null;
    return out;
  }

  chrome.runtime.onMessage.addListener((msg, _s, sendResponse) => {
    if (msg && msg.type === 'tnc-spec-filters') { filterInfo(msg.code).then((r) => sendResponse({ ok: true, ...r })).catch((e) => sendResponse({ ok: false, error: String(e.message || e) })); return true; }
    if (!msg || typeof msg.type !== 'string' || !msg.type.startsWith('tnc-ck-')) return;
    if (msg.type === 'tnc-ck-checked') { sendResponse({ ok: true, codes: checkedCodes(), page: location.pathname }); return; }
    if (msg.type === 'tnc-ck-read') { read(msg.codes).then((r) => sendResponse({ ok: true, ...r })).catch((e) => sendResponse({ ok: false, error: String(e.message || e) })); return true; }
    if (msg.type === 'tnc-ck-apply') { apply(msg.job).then((r) => sendResponse(r)).catch((e) => sendResponse({ ok: false, error: String(e.message || e) })); return true; }
  });
})();
