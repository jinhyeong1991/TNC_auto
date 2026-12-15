// ★ 스펙·필터 AI 일괄 채우기 — 오른쪽 패널
//  관리자 상품목록(goods.php)에서 체크한 상품마다:
//   ① 상품 수정 화면을 읽음 (상품명 · 모델명 · 지금 스펙 · 상품설명 안 상세 이미지 · 가전종합 필터 1·2차 선택지 · 최저 렌탈료)
//   ② 상세 이미지를 Gemini(⚙ 설정의 API 키)에 보내 스펙 칸 값과 필터 선택지를 고르게 함
//      - 브랜드 필터 = 렌탈사(브랜드) 이름, 월렌탈료 필터 = 최저 렌탈료 구간 (AI 없이 규칙으로)
//   ③ 미리보기 표에서 값 확인·수정 → 1건만 시험 → 체크한 것 전체 (저장은 관리자 탭의 cuckoo_admin.js tnc-ck-apply)
(() => {
  const $ = (id) => document.getElementById(id);
  if (!$('spSec')) return;
  const el = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') e.className = v; else if (k.startsWith('on')) e[k] = v; else e.setAttribute(k, v);
    }
    kids.flat().forEach((c) => e.append(c instanceof Node ? c : document.createTextNode(String(c))));
    return e;
  };
  function log(msg, cls) {
    const t = new Date().toLocaleTimeString('ko-KR', { hour12: false });
    $('log').prepend(el('div', cls ? { class: cls } : {}, `[${t}] ${msg}`));
  }
  const normB = (s) => String(s).replace(/\s|\(|\)|㈜|주식회사/g, '').toLowerCase();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // 중지·시간초과 때 기다리던 작업을 바로 끊는다 (응답 없는 건 하나 때문에 전체가 멈추지 않게)
  const abortable = (p, signal) => new Promise((res, rej) => {
    if (signal.aborted) return rej(signal.reason);
    const on = () => rej(signal.reason);
    signal.addEventListener('abort', on, { once: true });
    p.then((v) => { signal.removeEventListener('abort', on); res(v); }, (e) => { signal.removeEventListener('abort', on); rej(e); });
  });
  const ITEM_TIMEOUT = 180000; // 미리보기 1건 최대 3분

  // 칸 이름을 사이트에서 못 읽었을 때 쓰는 기본 이름 (panel.js SPEC_LABELS 와 같음)
  const SPEC_DEFAULT = { spec_03: '품목', spec_04: '색상', spec_05: '크기', spec_08: '스탠드 제외 크기', spec_09: '화면크기', spec_10: '무게', spec_12: '면적',
    spec_15: '용량', spec_16: '소비전력', spec_17: '에너지효율등급', spec_18: '출시년월', spec_19: '기능', spec_20: '타입', spec_22: '필터구성',
    spec_23: '도어수', spec_27: '재질', spec_30: '기타', spec_32: '해상도' };

  // ---------- 관리자 탭 ----------
  async function adminTab() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !/^https:\/\/devadmin\.tncrental\.co\.kr\/admin\/goods\.php/.test(tab.url || '')) return null;
    return tab;
  }
  const sendTab = (tabId, msg) => new Promise((resolve, reject) => chrome.tabs.sendMessage(tabId, msg, (res) => {
    if (chrome.runtime.lastError) return reject(new Error('관리자 화면과 연결이 안 됩니다. 관리자 상품목록(goods.php) 화면을 새로고침(F5)한 뒤 다시 누르세요.'));
    resolve(res);
  }));

  // ---------- 상세 이미지 → Gemini 에 보낼 조각 (폭 900px, 높이 1600px씩 잘라 JPG) ----------
  const toB64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(blob); });
  async function imageParts(srcs, signal) {
    const parts = [];
    for (const src of srcs) {
      if (signal && signal.aborted) throw signal.reason;
      try {
        const blob = await (await fetch(src, { credentials: 'include', signal })).blob();
        const bmp = await createImageBitmap(blob);
        const s = Math.min(1, 900 / bmp.width);
        const W = Math.round(bmp.width * s), H = Math.round(bmp.height * s);
        for (let y = 0; y < H; y += 1600) {
          const h = Math.min(1600, H - y);
          if (h < 40) break;
          const c = new OffscreenCanvas(W, h);
          const ctx = c.getContext('2d');
          ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, h);
          ctx.drawImage(bmp, 0, y / s, bmp.width, h / s, 0, 0, W, h);
          parts.push({ inline_data: { mime_type: 'image/jpeg', data: await toB64(await c.convertToBlob({ type: 'image/jpeg', quality: 0.8 })) } });
        }
      } catch (e) {
        if (signal && signal.aborted) throw signal.reason;
        log(`상세 이미지 읽기 실패 (건너뜀): ${src.split('/').pop()}`, 'err');
      }
    }
    // 너무 많으면 뒤쪽(스펙 표가 보통 맨 아래)을 남긴다
    return parts.length > 40 ? parts.slice(-40) : parts;
  }

  // ---------- Gemini ----------
  async function askAi(it, fi, imgs, needGroups, signal) {
    const { tncAutoAiKey: key, tncAutoAiModel: model } = await new Promise((r) => chrome.storage.local.get(['tncAutoAiKey', 'tncAutoAiModel'], r));
    if (!key) throw new Error('⚙ 설정 (스펙 AI)에 Gemini API 키가 없습니다');
    // 비우고 새로 넣을 때는 지금 값(잘못 들어간 값일 수 있음)을 보여 주지 않는다
    const specLines = Object.keys(it.spec).filter((k) => it.specLabels[k] || SPEC_DEFAULT[k])
      .map((k) => `${k} (${it.specLabels[k] || SPEC_DEFAULT[k]})` + (opt().clear ? '' : ` — 지금 값: ${it.spec[k] ? JSON.stringify(it.spec[k]) : '없음'}`)).join('\n');
    const groupLines = needGroups.map((g) => `- ${g.title}: ${g.opts.map((o) => o.label).join(' | ')}`).join('\n');
    const prompt = `당신은 렌탈 상품 등록 도우미입니다. 첨부한 상세페이지 이미지(위에서 아래 순서로 잘린 조각)를 읽고 JSON 객체 하나로만 답하세요.
상품명: ${it.name}
모델명: ${it.model}
분류: ${fi.cate || '모름'}

1) "spec": 아래 스펙 칸마다 이미지에서 확인되는 값. 형식 {"spec_05": "값", …}
 - 이미지·상품명에서 보이는 것만 쓰고 추측하지 마세요. 모르면 그 칸은 빼세요.
 - 사이즈별로 값이 다르면(예: SS/Q/K 표) 이 상품의 사이즈(상품명·모델명의 SS/Q/K) 값만 쓰세요.
 - 크기는 "1,100x2,000x300mm (WxDxH)" 처럼 숫자 사이 x, 천 단위 쉼표, 단위, 괄호에 순서. 무게는 "35kg".
 - 기능(spec_19)은 주요 기능을 쉼표로 10개 안팎, 기타(spec_30)는 위 칸에 없는 중요한 사양 한두 줄.
스펙 칸:
${specLines}

2) "filters": 아래 필터 그룹마다 이 상품에 맞는 선택지 이름을 목록 그대로 골라 {"그룹 이름": ["선택지", …]}. 맞는 게 없거나 확실하지 않으면 그 그룹은 빼세요.
${groupLines || '(없음)'}`;
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model || 'gemini-2.5-flash')}:generateContent?key=${encodeURIComponent(key)}`;
    let lastErr;
    for (const wait of [0, 4000, 10000]) {
      if (wait) await abortable(sleep(wait), signal);
      const res = await fetch(url, { method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }, ...imgs] }], generationConfig: { responseMimeType: 'application/json', temperature: 0 } }) });
      const body = await res.text();
      if (res.ok) {
        const out = JSON.parse(body).candidates[0].content.parts.map((p) => p.text || '').join('');
        return JSON.parse(out.match(/\{[\s\S]*\}/)[0]);
      }
      lastErr = new Error(`Gemini HTTP ${res.status} ${body.slice(0, 160)}`);
      if (res.status !== 429 && res.status < 500) break; // 키·요청 오류는 다시 해도 같음
    }
    throw lastErr;
  }

  // ---------- 필터 고르기 ----------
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
    return (rs.find((v) => x >= v.r.lo && x < v.r.hi) || rs.find((v) => x >= v.r.lo && x <= v.r.hi) || {}).o || null;
  }
  const isBrandG = (g) => /브랜드|제조사/.test(g.title);
  const isFeeG = (g) => /렌탈료|월\s*요금|가격/.test(g.title);
  // 상품명에 선택지 이름이 그대로 있으면 AI 없이 고름 (예: "… 블랙 전기자전거" → 분류=전기자전거, "자전거"처럼 더 긴 이름 안에 든 짧은 이름은 뺌)
  function nameHit(g, goodsName) {
    const n = normB(goodsName || '');
    const hit = g.opts.filter((o) => normB(o.label).length >= 2 && n.includes(normB(o.label)));
    return hit.filter((o) => !hit.some((x) => x !== o && normB(x.label).length > normB(o.label).length && normB(x.label).includes(normB(o.label))));
  }
  // 규칙으로 고를 수 있는 그룹(브랜드·월렌탈료)은 규칙으로, 나머지는 AI 답에서 (목록에 있는 이름만 인정)
  function chooseGroups(groups, fi, aiFilters) {
    const picked = [];
    for (const g of groups) {
      let hit = [];
      if (isBrandG(g)) {
        // 브랜드 = 상품의 브랜드 이름(goods_rental_name), 없으면 상품명 첫 낱말 (예: 현대큐밍 네스트라 … → 현대큐밍)
        const names = [fi.brandName, String(fi.goodsName || '').trim().split(/\s+/)[0]].filter(Boolean);
        hit = g.opts.filter((o) => names.some((n) => normB(o.label) === normB(n) || normB(n).includes(normB(o.label)) && normB(o.label).length >= 2));
      } else if (isFeeG(g)) hit = [pickRange(g.opts, fi.minFee)].filter(Boolean);
      else if (nameHit(g, fi.goodsName).length) hit = nameHit(g, fi.goodsName);
      else {
        const want =(aiFilters && (aiFilters[g.title] || Object.entries(aiFilters).find(([k]) => normB(k) === normB(g.title))?.[1])) || [];
        const arr = Array.isArray(want) ? want : [want];
        hit = g.opts.filter((o) => arr.some((w) => normB(w) === normB(o.label)));
      }
      hit = [...new Map(hit.map((o) => [o.value, o])).values()];
      if (hit.length) picked.push({ title: g.title, opts: hit });
    }
    return picked;
  }
  // 필터 [관리] 팝업 [저장]과 같은 모양: 앞에 공백 하나 + ", " 로 연결
  const filterValue = (picked) => { const v = picked.flatMap((p) => p.opts.map((o) => o.value)); return v.length ? ' ' + v.join(', ') : ''; };

  // ---------- 1. 미리보기 (AI 읽기, 저장 안 함) ----------
  let plan = null, busy = false, stop = false, prevCtl = null;
  const ST = { stopped: '■ 중지 (안 읽음)', ok: '적용 대상', nothing: '바꿀 것 없음', fail: '✗ 실패', done: '✓ 적용 완료', work: '… 적용 중', ai: '… AI 읽는 중', wait: '대기' };
  const opt = () => ({ spec: $('spDoSpec').checked, over: $('spOver').checked, clear: $('spClear').checked, filter: $('spDoFilter').checked, keepFilter: $('spKeepFilter').checked });
  const EMPTY = '(비움)';

  async function analyze(tab, r, signal) {
    const o = opt(), it = r.it;
    r.status = 'ai'; r.err = ''; renderPlan();
    const fi = await abortable(sendTab(tab.id, { type: 'tnc-spec-filters', code: it.code }), signal);
    if (!fi || !fi.ok) throw new Error(fi ? fi.error : '필터 정보 응답 없음');
    r.fi = fi;
    fi.goodsName = it.name;
    const groups = [...fi.depth1.map((g) => ({ ...g, depth: 1 })), ...fi.depth2.map((g) => ({ ...g, depth: 2 }))];
    // AI 에 물을 필터 그룹 = 브랜드·월렌탈료가 아니고, 상품명으로도 못 고르는 그룹 (스펙을 안 넣고 이런 그룹도 없으면 AI 안 부름)
    const needGroups = o.filter ? groups.filter((g) => !isBrandG(g) && !isFeeG(g) && !nameHit(g, it.name).length) : [];
    if (o.filter && !o.spec && !needGroups.length) r.notes.push('필터는 브랜드·렌탈료·상품명으로 모두 고름 → AI 안 씀');
    let ai = { spec: {}, filters: {} };
    if (o.spec || needGroups.length) {
      if (!it.descSrcs.length) r.notes.push('상품설명에 상세 이미지가 없음 → 상품명만 보고 판단');
      const imgs = await imageParts(it.descSrcs, signal);
      ai = await askAi(it, fi, imgs, needGroups, signal);
    }
    if (signal.aborted) throw signal.reason; // 중지·시간초과 뒤 늦게 온 답은 버림
    // 칸 이름 확인: spec_03 은 사이트에서 "품목" 이어야 한다 (다르면 화면 구조가 바뀐 것 → 넣지 않음)
    if (o.spec && it.specLabels.spec_03 && !/품목/.test(it.specLabels.spec_03)) throw new Error(`스펙 칸 이름을 잘못 읽음 (spec_03 = "${it.specLabels.spec_03}") — 중단`);
    // 스펙: 빈 칸만 (덮어쓰기 켜면 다른 값도 / 비우고 새로 넣기 켜면 AI가 안 준 칸은 비움)
    r.spec = {};
    if (o.spec) {
      const aiSpec = {};
      Object.entries(ai.spec || {}).forEach(([k, v]) => { if (k in it.spec && v != null && String(v).trim()) aiSpec[k] = String(v).trim(); });
      Object.keys(it.spec).forEach((k) => {
        if (k === 'spec_03') return; // 품목: 사이트 서버가 저장하지 않는 칸(모든 상품이 빈칸) → 보내면 저장 확인이 실패함
        const now = String(it.spec[k] || '').trim();
        const v = aiSpec[k];
        if (o.clear) { if ((v || '') !== now) r.spec[k] = v || ''; return; }
        if (!v || v === now) return;
        if (now && !o.over) return;
        r.spec[k] = v;
      });
    }
    // 필터: 가전종합 1차(goods_filter) · 2차(goods_filter2)
    r.filters = {};
    r.filterTxt = [];
    if (o.filter) {
      if (!fi.a1) r.notes.push('가전종합 분류가 없음 → 필터 못 넣음');
      [['goods_filter', '1차', fi.depth1, fi.filter1], ['goods_filter2', '2차', fi.depth2, fi.filter2]].forEach(([name, label, gs, now]) => {
        if (!gs.length) return;
        if (o.keepFilter && String(now || '').trim()) { r.filterTxt.push(`${label}: 이미 있음 (그대로 둠)`); return; }
        const picked = chooseGroups(gs, fi, ai.filters);
        const v = filterValue(picked);
        const missed = gs.filter((g) => !picked.some((p) => p.title === g.title)).map((g) => g.title);
        r.filterTxt.push(`${label}: ${picked.map((p) => `${p.title}=${p.opts.map((x) => x.label).join('/')}`).join(', ') || '고른 것 없음'}${missed.length ? `  (못 고름: ${missed.join(', ')})` : ''}`);
        if (v && v.trim() !== String(now || '').trim()) r.filters[name] = v;
      });
    }
    r.status = Object.keys(r.spec).length || Object.keys(r.filters).length ? 'ok' : 'nothing';
    r.check = r.status === 'ok';
  }

  async function preview() {
    const tab = await adminTab();
    if (!tab) return alert('관리자 상품목록(goods.php) 화면을 띄운 탭에서 눌러 주세요.');
    if (!opt().spec && !opt().filter) return alert('스펙 또는 필터 중 하나는 체크해 주세요.');
    const ck = await sendTab(tab.id, { type: 'tnc-ck-checked' });
    if (!ck || !ck.codes || !ck.codes.length) return alert('상품목록에서 채울 상품을 체크한 뒤 눌러 주세요.');
    log(`스펙·필터 미리보기: 체크한 상품 ${ck.codes.length}개 읽는 중…`);
    stop = false;
    prevCtl = new AbortController();
    const main = prevCtl.signal;
    let info;
    try { info = await abortable(sendTab(tab.id, { type: 'tnc-ck-read', codes: ck.codes }), main); }
    catch (e) { prevCtl = null; if (stop) { log('미리보기를 중지했습니다 (상품 정보를 읽기 전).', 'err'); return; } throw e; }
    if (!info || !info.ok) throw new Error(info ? info.error : '응답 없음');
    info.items.filter((x) => x.error).forEach((x) => log(`✗ ${x.code} ${x.error}`, 'err'));
    plan = { rows: info.items.filter((x) => !x.error).map((it) => ({ it, status: 'wait', check: false, notes: [], spec: {}, filters: {}, filterTxt: [] })) };
    renderPlan();
    // 3개씩 동시에 (Gemini 한 번에 10~30초)
    //  - 1건이 3분 넘게 응답 없으면 그 건만 실패 처리하고 다음으로
    //  - [중지] 누르면 읽는 중인 건도 바로 끊고, 이미 읽은 건만 남겨 바로 [2]·[3] 적용 가능
    const queue = [...plan.rows];
    let n = 0;
    //  - 스펙을 안 넣으면(필터만) AI 를 거의 안 부르므로 6개씩
    await Promise.all(Array.from({ length: opt().spec ? 3 : 6 }, async () => {
      while (queue.length && !stop) {
        const r = queue.shift();
        const ctl = new AbortController();
        const onStop = () => ctl.abort(new Error('중지됨'));
        main.addEventListener('abort', onStop, { once: true });
        const timer = setTimeout(() => ctl.abort(new Error(`${ITEM_TIMEOUT / 60000}분 넘게 응답 없음 → 건너뜀 (다시 미리보기 하면 다시 읽음)`)), ITEM_TIMEOUT);
        try { await abortable(analyze(tab, r, ctl.signal), ctl.signal); log(`${r.it.code} ${r.it.model}: 스펙 ${Object.keys(r.spec).length}칸 · 필터 ${Object.keys(r.filters).length}개 (${++n}/${plan.rows.length})`, 'ok'); }
        catch (e) {
          r.check = false; r.spec = {}; r.filters = {}; r.filterTxt = [];
          if (stop) { r.status = 'stopped'; r.err = ''; }
          else { r.status = 'fail'; r.err = e.message; log(`✗ ${r.it.code} ${e.message}`, 'err'); }
        } finally { clearTimeout(timer); main.removeEventListener('abort', onStop); }
        renderPlan();
      }
    }));
    prevCtl = null;
    const ok = plan.rows.filter((r) => r.status === 'ok').length;
    if (stop) {
      plan.rows.forEach((r) => { if (r.status === 'wait' || r.status === 'ai') { r.status = 'stopped'; r.check = false; } });
      renderPlan();
      const left = plan.rows.filter((r) => r.status === 'stopped').length;
      log(`미리보기를 중지했습니다: 읽은 ${ok}개만 적용 대상 (안 읽은 ${left}개는 빠짐) — 표 확인 뒤 [2. 1건만 시험 적용] / [3. 체크한 것 전체 적용]`, 'err');
      return;
    }
    log(`스펙·필터 미리보기 끝: 적용 대상 ${ok}개 / ${plan.rows.length}개 — 표에서 값을 확인·수정한 뒤 [2. 1건만 시험 적용]`, 'ok');
  }

  function renderPlan() {
    const box = $('spPlan');
    box.textContent = '';
    if (!plan) return;
    const all = el('input', { type: 'checkbox' });
    all.checked = plan.rows.filter((r) => r.status === 'ok').every((r) => r.check);
    all.onchange = () => { plan.rows.forEach((r) => { if (r.status === 'ok' || r.status === 'fail') r.check = all.checked; }); renderPlan(); };
    const t = el('table', {}, el('tr', {}, el('th', {}, all), el('th', {}, '상품'), el('th', {}, '스펙 (넣을 값 · 고칠 수 있음)'), el('th', {}, '필터 (가전종합)'), el('th', {}, '상태')));
    plan.rows.forEach((r) => {
      const it = r.it;
      const c = el('input', { type: 'checkbox' });
      c.checked = r.check; c.disabled = !(r.status === 'ok' || r.status === 'fail');
      c.onchange = () => { r.check = c.checked; };
      // 스펙은 "칸이름(spec_NN) = 값" 줄로 보여 주고 고치면 다시 읽는다
      const ta = el('textarea', { rows: String(Math.max(2, Object.keys(r.spec).length)) });
      ta.style.width = '100%';
      ta.value = Object.entries(r.spec).map(([k, v]) => `${it.specLabels[k] || SPEC_DEFAULT[k] || k}(${k}) = ${v === '' ? EMPTY : v}`).join('\n');
      ta.onchange = () => {
        r.spec = {};
        ta.value.split('\n').forEach((line) => {
          const m = line.match(/\((spec_\d+)\)\s*=\s*(.*)$/);
          if (!m) return;
          const v = m[2].trim();
          if (v === EMPTY) r.spec[m[1]] = ''; else if (v) r.spec[m[1]] = v;
        });
        if (r.status === 'nothing' && Object.keys(r.spec).length) { r.status = 'ok'; r.check = true; renderPlan(); }
      };
      const cls = r.status === 'done' ? 'ok' : /fail/.test(r.status) ? 'warn' : '';
      const tr = el('tr', {},
        el('td', {}, c),
        el('td', {}, el('b', {}, `${it.code} ${it.model}`), el('br'), el('span', { class: 'muted' }, it.name), r.fi && r.fi.cate ? `\n${r.fi.cate}` : ''),
        el('td', {}, /wait|ai/.test(r.status) ? '—' : ta),
        el('td', {}, r.filterTxt.join('\n') || '—'),
        el('td', { class: cls }, (ST[r.status] || r.status) + (r.notes.length ? '\n' + r.notes.join('\n') : '') + (r.err ? '\n' + r.err : '')));
      tr.querySelectorAll('td').forEach((td) => { td.style.whiteSpace = 'pre-line'; td.style.verticalAlign = 'top'; });
      t.append(tr);
    });
    box.append(t);
  }

  // ---------- 2. 시험 / 3. 전체 ----------
  const lock = (on) => { busy = on; ['spPrev', 'spTest', 'spAll'].forEach((id) => { $(id).disabled = on; }); $('spStop').disabled = !on; };
  async function run(mode) {
    if (busy) return;
    if (!plan) return alert('먼저 [1. 미리보기 (AI 읽기)]를 누르세요.');
    const todo = plan.rows.filter((r) => r.check && (r.status === 'ok' || r.status === 'fail') && (Object.keys(r.spec).length || Object.keys(r.filters).length));
    if (!todo.length) return alert('체크된 적용 대상이 없습니다.');
    const list = mode === 'test' ? todo.slice(0, 1) : todo;
    const tab = await adminTab();
    if (!tab) return alert('관리자 상품목록(goods.php) 화면을 띄운 탭에서 눌러 주세요.');
    const msg = mode === 'test'
      ? `1건만 시험 적용합니다.\n\n${list[0].it.code} ${list[0].it.model}\n스펙 ${Object.keys(list[0].spec).length}칸 · 필터 ${Object.keys(list[0].filters).length}개\n\n실제 사이트 상품이 바뀝니다. 진행할까요?`
      : `체크한 ${list.length}건의 스펙·필터를 저장합니다.\n\n실제 사이트 상품이 바뀝니다. 진행할까요?`;
    if (!confirm(msg)) return;
    stop = false; lock(true);
    let ok = 0, fail = 0, next = 0;
    const t0 = Date.now();
    try {
      // 4건씩 동시에 저장 (저장은 응답을 기다리지 않고 0.4초마다 다시 읽어 확인 — cuckoo_admin.js saveAndPoll)
      await Promise.all(Array.from({ length: Math.min(4, list.length) }, async () => { while (next < list.length) {
        if (stop) return;
        const r = list[next++];
        r.status = 'work'; r.err = ''; renderPlan();
        try {
          const job = { code: r.it.code, model: r.it.model, body: { ...r.spec, ...r.filters } };
          const res = await sendTab(tab.id, { type: 'tnc-ck-apply', job });
          if (res && res.ok) { r.status = 'done'; r.check = false; ok++; log(`✓ ${r.it.code} ${r.it.model} 스펙·필터 저장 (${(res.steps || []).join(' · ')})`, 'ok'); }
          else { r.status = 'fail'; r.err = res ? res.error : '응답 없음'; fail++; log(`✗ ${r.it.code} ${r.err}`, 'err'); }
        } catch (e) { r.status = 'fail'; r.err = e.message; fail++; log(`✗ ${r.it.code} ${e.message}`, 'err'); }
        renderPlan();
      } }));
      if (stop) log('중지했습니다.', 'err');
    } finally { lock(false); }
    log(`${mode === 'test' ? '시험 적용' : '전체 적용'} 끝: 완료 ${ok} · 실패 ${fail} · ${Math.round((Date.now() - t0) / 1000)}초` + (mode === 'test' && ok ? ' → 관리자에서 그 상품의 스펙·필터를 확인한 뒤 [3. 체크한 것 전체 적용]' : ''), fail ? 'err' : 'ok');
  }

  $('spPrev').onclick = async () => { lock(true); try { await preview(); } catch (e) { log('스펙·필터 미리보기 실패: ' + e.message, 'err'); } finally { lock(false); } };
  $('spTest').onclick = () => run('test');
  $('spAll').onclick = () => run('all');
  $('spStop').onclick = () => {
    stop = true;
    if (prevCtl) { prevCtl.abort(new Error('중지됨')); log('미리보기 중지 — 읽는 중인 건은 끊고, 이미 읽은 것만 남깁니다'); }
    else log('중지하는 중… (지금 저장 중인 건은 끝까지 합니다)');
  };
  $('spStop').disabled = true;
})();
