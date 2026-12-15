// ★ 숨김 상품 채우기 (쿠쿠) — 오른쪽 패널
//  관리자 상품목록(goods.php)에서 체크한 숨김 상품마다 모델명으로
//   · 쿠쿠 정책 엑셀(모델명 | 방문주기 | 의무 | 렌탈가 | 프로모션 …) → 관리방법별 렌탈사 줄(의무/계약 60·72 …)
//   · 이미지 폴더(모델명 폴더 안 대표썸네일_N_600.png · 상세페이지_…) → 대표썸네일 · 상세이미지 #1~#5 · 상품설명
//   · 상품명 / 쿠쿠 단독몰 분류(사이즈) / 필터 / 스펙(크기·모델명, 빈 칸은 같은 시리즈 값) / 추천문구 · 검색키워드
//  실제 저장은 관리자 탭 안의 cuckoo_admin.js 가 한다. 순서: 1. 미리보기 → 2. 1건만 시험 → 3. 체크한 것 전체 · 중지
(() => {
  const $ = (id) => document.getElementById(id);
  if (!$('ckSec')) return;
  const el = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') e.className = v; else if (k.startsWith('on')) e[k] = v; else e.setAttribute(k, v);
    }
    kids.flat().forEach((c) => e.append(c instanceof Node ? c : document.createTextNode(String(c))));
    return e;
  };
  const won = (n) => Number(n).toLocaleString('ko-KR');
  const MAX_BYTES = 10 * 1024 * 1024;
  const MONTH = new Date().getMonth() + 1;
  function log(msg, cls) {
    const t = new Date().toLocaleTimeString('ko-KR', { hour12: false });
    $('log').prepend(el('div', cls ? { class: cls } : {}, `[${t}] ${msg}`));
  }
  const store = {
    get: (k) => new Promise((r) => chrome.storage.local.get(k, (o) => r(o[k]))),
    set: (k, v) => new Promise((r) => chrome.storage.local.set({ [k]: v }, r)),
  };
  const normModel = (s) => String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9]/g, '');

  // ---------- 모델명 → 시리즈 · 사이즈 · 경도 ----------
  //  CRM-C01SEMSS → 시리즈 CRM-C01SE · 경도 미디엄 · SS / CRM-E01HEMSSS → CRM-E01HEMS · SS / CHM-ECC10Q → CHM-ECC10 · Q
  const SIZE_TXT = { SS: 'SS(슈퍼싱글)', S: 'S(싱글)', Q: 'Q(퀸)', K: 'K(킹)', LK: 'LK(라지킹)' };
  const SIZE_W = { S: 1000, SS: 1100, Q: 1500, K: 1650, LK: 1800 };
  function modelInfo(model) {
    const m = String(model).toUpperCase().trim();
    const sm = m.match(/(LK|SS|S|Q|K)$/);
    const size = sm ? sm[1] : '';
    let base = size ? m.slice(0, -size.length) : m;
    let hard = '';
    const hm = base.match(/^(CRM-[A-Z]\d{2}(?:SE|HE))([MH])$/);
    if (hm) { base = hm[1]; hard = hm[2] === 'M' ? '미디엄' : '하드'; }
    return { series: base, size, hard };
  }
  const DEFAULT_SERIES = [
    'CRM-C01SE = 레스티노 유로탑 매트리스',
    'CRM-D01HE = 레스티노 매트리스',
    'CRM-E01HEMS = 레스티노 매트리스',
    'CRM-F01HPS = 레스티노 매트리스',
    'CRM-J01STMH = 레스티노 커버 분리형 매트리스',
    'CHM-ECC10 = 온열 흙 토퍼 매트리스',
  ].join('\n');
  const seriesMap = () => {
    const m = new Map();
    $('ckSeries').value.split('\n').forEach((line) => {
      const i = line.indexOf('=');
      if (i > 0) m.set(line.slice(0, i).trim().toUpperCase(), line.slice(i + 1).trim());
    });
    return m;
  };
  function newName(model) {
    const { series, size, hard } = modelInfo(model);
    const nm = seriesMap().get(series);
    if (!nm) return null;
    return `쿠쿠 ${nm}${size ? ' ' + size : ''}${hard ? ` [경도:${hard}]` : ''}`;
  }
  store.get('ckSeries').then((v) => { $('ckSeries').value = v || DEFAULT_SERIES; });
  $('ckSeries').addEventListener('change', () => { store.set('ckSeries', $('ckSeries').value); if (plan) { plan.rows.forEach(rebuildRow); renderPlan(); } });
  $('ckSeriesReset').onclick = () => { $('ckSeries').value = DEFAULT_SERIES; store.set('ckSeries', DEFAULT_SERIES); };

  // ---------- 쿠쿠 정책 엑셀 ----------
  //  머리글 줄에 모델명 · 렌탈가 · 의무(…) 가 있는 시트. 방문주기 "없음" = 셀프관리. 토퍼·커버 교체 줄은 옵션이라 뺀다.
  let xl = null;   // { name, groups: Map<모델, Map<관리방법, {base:{기간:Set}, promo:{기간:Set}, rows:[]}>> }
  $('ckXlPick').onclick = () => $('ckXlFile').click();
  $('ckXlFile').onchange = async () => {
    const f = $('ckXlFile').files[0];
    $('ckXlFile').value = '';
    if (!f) return;
    try {
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
      const groups = new Map();
      let n = 0;
      for (const sn of wb.SheetNames) {
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, defval: '' });
        let h = -1, col = {};
        for (let i = 0; i < Math.min(rows.length, 30); i++) {
          const r = rows[i].map((c) => String(c == null ? '' : c).replace(/\s+/g, ''));
          const iM = r.indexOf('모델명'), iP = r.findIndex((c) => /^렌탈가|^렌탈료/.test(c)), iD = r.findIndex((c) => /^의무/.test(c));
          if (iM >= 0 && iP >= 0 && iD >= 0) { h = i; col = { m: iM, p: iP, d: iD, v: r.indexOf('방문주기'), pr: r.indexOf('프로모션') }; break; }
        }
        if (h < 0) continue;
        for (let i = h + 1; i < rows.length; i++) {
          const r = rows[i];
          const model = String(r[col.m] || '').trim();
          const period = Number((String(r[col.d]).match(/\d{2,3}/) || [0])[0]);
          const price = Number(String(r[col.p]).replace(/[^\d]/g, '')) || 0;
          if (!model || !period || !price) continue;
          const vt = col.v >= 0 ? String(r[col.v] || '').trim() : '';
          const visit = vt === '' || /없음|자가|셀프/.test(vt) ? 0 : Number((vt.match(/\d+/) || [0])[0]);
          const promo = col.pr >= 0 ? String(r[col.pr] || '').trim() : '';
          if (/토퍼|커버/.test(promo)) continue;                       // 교체 옵션 줄은 기본 렌탈료가 아님
          const key = normModel(model);
          if (!groups.has(key)) groups.set(key, new Map());
          const gm = groups.get(key);
          if (!gm.has(visit)) gm.set(visit, { base: {}, promo: {}, rows: [] });
          const g = gm.get(visit);
          (g.base[period] = g.base[period] || new Set()).add(price);
          if (promo) (g.promo[period] = g.promo[period] || new Set()).add(promo);
          g.rows.push(`${sn} ${i + 1}행`);
          n++;
        }
      }
      if (!groups.size) throw new Error('모델명 · 렌탈가 · 의무 머리글이 있는 시트를 찾지 못했습니다');
      xl = { name: f.name, groups };
      $('ckXlName').textContent = `${f.name} · 모델 ${groups.size}개 (${n}줄)`;
      $('ckXlName').className = '';
      log(`쿠쿠 엑셀: ${f.name} → 모델 ${groups.size}개, 렌탈료 ${n}줄 (토퍼·커버 교체 줄 제외)`, 'ok');
      plan = null; renderPlan();
    } catch (e) { log('엑셀 읽기 실패: ' + e.message, 'err'); }
  };
  const cmpPromo = (raw) => String(raw || '').replace(/(\d+)\s*M\s*반값/gi, '$1개월반값').trim();
  const labelPromo = (raw) => String(raw || '').replace(/(\d+)\s*M\s*반값/gi, '$1개월 렌탈료 반값').trim();
  const visitLabel = (v) => (v ? `${v}개월방문` : '셀프관리');
  const VISIT_ORDER = (v) => ({ 0: 0, 6: 1, 12: 2, 4: 3 }[v] ?? 10 + v);
  function briefOf(rows) {
    const last = rows[rows.length - 1];
    if (!last) return null;
    const yrs = last.period % 12 === 0 ? `${last.period / 12}년계약` : `${last.period}개월계약`;
    return `렌탈료 총합 : ${yrs} ${won(last.price * last.period)}원 \n(렌탈등록비 미포함 / 정상가 적용 기준)\n\n* 회사의 귀책사유로 인한 해지를 제외하고 렌탈등록비는 환불하지 않습니다.\n* 구체적인 피해보상기준은 품질보증서 및 소비자분쟁해결기준(공정거래위원회 고시)을 적용합니다.`;
  }
  // 모델의 엑셀 묶음 → [{ visit, label, rows:[{period, price, promo}], brief, conflict }]
  function feeGroups(model) {
    const gm = xl && xl.groups.get(normModel(model));
    if (!gm) return null;
    return [...gm.entries()].sort((a, b) => VISIT_ORDER(a[0]) - VISIT_ORDER(b[0])).map(([visit, g]) => {
      const periods = Object.keys(g.base).map(Number).sort((a, b) => a - b);
      const conflict = periods.filter((p) => g.base[p].size > 1);
      const rows = periods.map((p) => ({ period: p, price: Math.min(...g.base[p]), promo: g.promo[p] ? [...g.promo[p]].map(cmpPromo).join('+') : '' }));
      return { visit, label: visitLabel(visit), rows, brief: briefOf(rows), conflict, promos: Object.values(g.promo).flatMap((s) => [...s]) };
    });
  }

  // ---------- 이미지 폴더 ----------
  let dir = null;   // { name, folders: Map<폴더이름, [{file, path}]> }
  $('ckDirPick').onclick = () => $('ckDirFile').click();
  $('ckDirFile').onchange = () => {
    const files = [...$('ckDirFile').files];
    $('ckDirFile').value = '';
    if (!files.length) return;
    const folders = new Map();
    let root = '';
    for (const f of files) {
      const parts = (f.webkitRelativePath || f.name).split('/');
      root = root || parts[0];
      if (parts.length < 3) continue;
      if (!folders.has(parts[1])) folders.set(parts[1], []);
      folders.get(parts[1]).push({ file: f, path: parts.slice(1).join('/') });
    }
    dir = { name: root, folders };
    $('ckDirName').textContent = `📁 ${root} · 모델 폴더 ${folders.size}개`;
    $('ckDirName').className = '';
    log(`이미지 폴더: ${root} (모델 폴더 ${folders.size}개, 파일 ${files.length}개)`, 'ok');
    plan = null; renderPlan();
  };
  // 모델 폴더 → 대표썸네일 1~6 (…_600 우선) · 상세페이지
  function filesOf(model) {
    if (!dir) return null;
    const key = [...dir.folders.keys()].find((k) => normModel(k) === normModel(model));
    if (!key) return null;
    const list = dir.folders.get(key);
    const thumbs = new Map();
    for (const x of list) {
      const m = x.file.name.match(/^대표썸네일_(\d+)(_600)?\.(png|jpe?g|webp)$/i);
      if (!m) continue;
      const n = Number(m[1]), is600 = !!m[2];
      const cur = thumbs.get(n);
      if (!cur || (is600 && !cur.is600)) thumbs.set(n, { ...x, is600 });
    }
    const imgs = [...thumbs.keys()].sort((a, b) => a - b).slice(0, 6).map((n) => thumbs.get(n));
    const details = list.filter((x) => /^상세페이지_.*\.(jpe?g|png|gif|webp|bmp)$/i.test(x.file.name)).sort((a, b) => b.file.name.localeCompare(a.file.name)).slice(0, 1);
    return { key, imgs, details };
  }

  // ---------- 관리자 탭 ----------
  async function adminTab() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !/^https:\/\/devadmin\.tncrental\.co\.kr\/admin\/goods\.php/.test(tab.url || '')) return null;
    return tab;
  }
  const sendTab = (tabId, msg) => new Promise((resolve, reject) => chrome.tabs.sendMessage(tabId, msg, (res) => {
    if (chrome.runtime.lastError) return reject(new Error('관리자 화면과 연결이 안 됩니다. 상품목록(goods.php) 화면을 새로고침(F5)한 뒤 상품을 다시 체크하고 누르세요.'));
    resolve(res);
  }));

  // ---------- 스펙 ----------
  //  크기(spec_05): 같은 시리즈 상품의 spec_30 안 "SS(슈퍼싱글) 1,100x2,000x320mm" 표 → 없으면 표준 폭 + 2,000 + 높이(지금 값)
  //  spec_30: "모델명: …" 을 이 상품 모델명으로 / 빈 스펙 칸: 같은 시리즈의 다른 상품 값
  function seriesDims(items) {
    const t = {};
    items.forEach((it) => {
      const s = String(it.spec.spec_30 || '');
      for (const m of s.matchAll(/(LK|SS|S|Q|K)\s*\([^)]*\)\s*([\d,]+)\s*[x×*]\s*([\d,]+)\s*[x×*]\s*([\d,]+)\s*mm/gi)) {
        t[m[1].toUpperCase()] = [m[2], m[3], m[4]].map((v) => Number(v.replace(/,/g, '')));
      }
    });
    return t;
  }
  const heightOf = (s) => { const m = String(s || '').match(/[\d,]+\s*[x×*]\s*[\d,]+\s*[x×*]\s*([\d,]+)/); return m ? Number(m[1].replace(/,/g, '')) : 0; };
  function specPlan(it, sibs, notes) {
    const { size } = modelInfo(it.model);
    const out = {};
    const dims = seriesDims(sibs);
    let d = dims[size];
    if (!d && SIZE_W[size]) {
      // 높이: 같은 시리즈 스펙 표 → 지금 값 → 같은 시리즈 다른 상품 값
      const tableH = Object.values(dims).map((x) => x[2]).find(Boolean);
      const h = tableH || heightOf(it.spec.spec_05) || sibs.map((x) => heightOf(x.spec.spec_05)).find(Boolean) || 0;
      if (h) d = [SIZE_W[size], 2000, h];
      if (h && !tableH && notes) notes.push(`크기 높이 ${h}mm는 지금 값 그대로 (시리즈 스펙 표 없음 → 확인 필요)`);
    }
    if (d) {
      // 사이트 기존 표기와 같게: 1100x2000x340mm (WxHxD)
      const want = `${d[0]}x${d[1]}x${d[2]}mm (WxHxD)`;
      const nums = (String(it.spec.spec_05).replace(/,/g, '').match(/\d+/g) || []).slice(0, 3).map(Number);
      if (nums.join('x') !== d.join('x') || String(it.spec.spec_05).trim() !== want) out.spec_05 = want;
    }
    Object.keys(it.spec).forEach((k) => {
      if (k === 'spec_05' || String(it.spec[k]).trim()) return;
      const cnt = new Map();
      sibs.forEach((x) => { const v = String(x.spec[k] || '').trim(); if (v) cnt.set(v, (cnt.get(v) || 0) + 1); });
      const best = [...cnt.entries()].sort((a, b) => b[1] - a[1])[0];
      if (best) out[k] = best[0];
    });
    // spec_30 의 "모델명: …" 은 (빈 칸을 시리즈 값으로 채운 경우도) 이 상품 모델명으로
    const s30 = String(out.spec_30 != null ? out.spec_30 : it.spec.spec_30 || '');
    if (/모델명\s*:/.test(s30)) {
      const fixed = s30.replace(/모델명\s*:\s*[^,]*/, `모델명: ${it.model}`);
      if (fixed !== String(it.spec.spec_30 || '')) out.spec_30 = fixed;
    }
    return out;
  }

  // ---------- 1. 미리보기 ----------
  let plan = null, stop = false, busy = false;
  const ST = { ok: '적용 대상', nomodel: '모델명 없음', nofee: '엑셀에 없음', nofolder: '이미지 폴더 없음', noname: '시리즈 이름 없음', nothing: '바꿀 것 없음',
    done: '✓ 완료', fail: '✗ 실패', work: '… 적용 중' };
  const opt = () => ({
    name: $('ckDoName').checked, cate: $('ckDoCate').checked, spec: $('ckDoSpec').checked, img: $('ckDoImg').checked, delOld: $('ckDelOld').checked,
    desc: $('ckDoDesc').checked, fee: $('ckDoFee').checked, promo: $('ckDoPromo').checked,
  });
  function rebuildRow(r) {
    const it = r.it, o = opt();
    const info = modelInfo(it.model);
    r.notes = [];
    r.body = {};
    // 상품명
    r.nameNew = r.nameEdit != null ? r.nameEdit : newName(it.model);
    if (o.name && r.nameNew && r.nameNew !== it.name) r.body.goods_name = r.nameNew;
    // 분류 (쿠쿠 단독몰 매트리스/프레임 > 사이즈)
    let sz = info.size;
    if (sz === 'S') { sz = 'SS'; r.notes.push('싱글(S) 분류가 없어 SS(슈퍼싱글)로'); }
    const c2 = it.cate2Opts.find((x) => x.t.toUpperCase().startsWith(sz + '('));
    r.cate = c2 || null;
    if (o.cate && c2) {
      if (it.cate2 !== c2.v) r.body.goods_cuckoo_cate2 = c2.v;
      const f2 = `*쿠쿠전자*, *${SIZE_TXT[sz]}*`;
      if (it.filter2 !== f2) r.body.goods_filter2 = f2;
    }
    // 렌탈료
    r.fees = feeGroups(it.model);
    const self = r.fees && (r.fees.find((g) => g.visit === 0) || r.fees[0]);
    if (o.cate && self && self.rows.length) {
      const p = Math.min(...self.rows.map((x) => x.price));
      const man = Math.floor(p / 10000);
      const band = man >= 10 ? '*10만원 이상*' : `*${man}~${man + 1}만원*`;
      if (it.filterOne !== band) r.body.goods_filter_one = band;
      if (it.filterOne2 !== band) r.body.goods_filter_one2 = band;
    }
    r.addFees = o.fee && r.fees ? r.fees.filter((g) => !it.forms.some((f) => f.visit === g.visit)) : [];
    r.fees && r.fees.filter((g) => g.conflict.length).forEach((g) => r.notes.push(`${g.label} ${g.conflict.join('·')}개월 렌탈료가 엑셀에 둘 이상 → 낮은 값`));
    const unknown = it.forms.filter((f) => f.visit === -1).length;
    if (unknown) r.notes.push(`관리방법을 모르는 쿠쿠 줄 ${unknown}개 있음`);
    // 프로모션: 추천문구 · 검색키워드
    if (o.promo && r.fees) {
      const ps = [...new Set(r.fees.flatMap((g) => g.promos))];
      if (ps.length) {
        const rec = ps.map(labelPromo).join(' / ') + `(${MONTH}월)`;
        if (it.recommend !== rec) r.body.goods_recommend = rec;
        const want = `${MONTH}월 프로모션`;
        const toks = String(it.keyword || '').split(',').map((x) => x.trim()).filter(Boolean);
        if (!toks.includes(want)) {
          const i = toks.findIndex((x) => /\d{1,2}\s*월\s*프로모션/.test(x));
          if (i >= 0) toks[i] = want; else toks.push(want);
          r.body.goods_keyword = toks.join(',');
        }
      }
    }
    // 스펙
    r.spec = o.spec ? specPlan(it, plan ? plan.items.filter((x) => modelInfo(x.model).series === info.series) : [it], r.notes) : {};
    Object.assign(r.body, r.spec);
    // 이미지
    r.files = filesOf(it.model);
    // 상태
    r.status = 'ok';
    if (!it.model) r.status = 'nomodel';
    else if (o.name && !r.nameNew) r.status = 'noname';
    else if ((o.fee || o.promo) && !r.fees && !Object.keys(r.body).length && !(r.files && (o.img || o.desc))) r.status = 'nofee';
    else if ((o.img || o.desc) && !r.files && !Object.keys(r.body).length && !r.addFees.length) r.status = 'nofolder';
    if (!r.fees && (o.fee || o.promo)) r.notes.push('엑셀에 이 모델 없음 → 렌탈료 안 넣음');
    if (!r.files && (o.img || o.desc)) r.notes.push('이미지 폴더에 이 모델 없음 → 이미지 안 넣음');
    const hasWork = Object.keys(r.body).length || r.addFees.length || (r.files && ((o.img && r.files.imgs.length) || (o.desc && r.files.details.length)));
    if (r.status === 'ok' && !hasWork) r.status = 'nothing';
    if (r.status !== 'ok' && r.status !== 'done') r.check = false;
  }

  async function preview() {
    const tab = await adminTab();
    if (!tab) return alert('관리자 상품목록(goods.php) 화면을 띄운 탭에서 눌러 주세요.');
    if (!xl && opt().fee) return alert('먼저 [쿠쿠 정책 엑셀]을 고르세요. (렌탈료를 넣지 않으려면 "렌탈료" 체크를 끄세요)');
    if (!dir && (opt().img || opt().desc)) return alert('먼저 [이미지 폴더]를 고르세요.\n예) D:\\11월\\이미지 로 가서 202611183 폴더를 한 번 클릭 → [업로드] → 확인창 [업로드]\n(내 컴퓨터에서 읽기만 하고 어디에도 보내지 않습니다)');
    const ck = await sendTab(tab.id, { type: 'tnc-ck-checked' });
    if (!ck || !ck.codes || !ck.codes.length) return alert('상품목록에서 채울 상품을 체크한 뒤 눌러 주세요.\n(예: 진열상태 숨김으로 검색 → 체크박스 체크)');
    log(`미리보기: 체크한 상품 ${ck.codes.length}개 읽는 중…`);
    const info = await sendTab(tab.id, { type: 'tnc-ck-read', codes: ck.codes });
    if (!info || !info.ok) throw new Error(info ? info.error : '응답 없음');
    plan = { items: info.items.filter((x) => !x.error), card: info.card, rows: [] };
    info.items.filter((x) => x.error).forEach((x) => log(`✗ ${x.code} ${x.error}`, 'err'));
    plan.rows = plan.items.map((it) => ({ it, check: true, nameEdit: null }));
    plan.rows.forEach((r) => { r.check = true; rebuildRow(r); r.check = r.status === 'ok'; });
    renderPlan();
    const n = plan.rows.filter((r) => r.status === 'ok').length;
    log(`미리보기 끝: 적용 대상 ${n}개 / 체크 ${plan.rows.length}개 · 쿠쿠 제휴카드 ${won(plan.card)}원`, 'ok');
    const notOpen = plan.items.filter((x) => x.open && x.open !== 'n');
    if (notOpen.length) log(`※ 진열 중인 상품도 체크돼 있습니다: ${notOpen.map((x) => x.code).join(', ')}`, 'err');
  }

  function renderPlan() {
    const box = $('ckPlan');
    box.textContent = '';
    if (!plan) return;
    box.append(el('div', { class: 'grp' }, '렌탈사 ', el('b', {}, '쿠쿠 (1009)'), ` · 제휴카드 ${won(plan.card)}원 · 금액(제휴카드) = 렌탈료 − 제휴카드`));
    const all = el('input', { type: 'checkbox' });
    all.checked = plan.rows.filter((r) => r.status === 'ok').every((r) => r.check);
    all.onchange = () => { plan.rows.forEach((r) => { if (r.status === 'ok' || r.status === 'fail') r.check = all.checked; }); renderPlan(); };
    const t = el('table', {}, el('tr', {}, el('th', {}, all), el('th', {}, '상품 / 상품명'), el('th', {}, '분류 · 스펙'), el('th', {}, '이미지'), el('th', {}, '렌탈료 (추가할 줄)'), el('th', {}, '상태')));
    const o = opt();
    plan.rows.forEach((r) => {
      const it = r.it;
      const c = el('input', { type: 'checkbox' });
      c.checked = r.check; c.disabled = !(r.status === 'ok' || r.status === 'fail');
      c.onchange = () => { r.check = c.checked; };
      const nameIn = el('input', { type: 'text', value: r.nameNew || '' });
      nameIn.style.width = '100%';
      nameIn.onchange = () => { r.nameEdit = nameIn.value.trim(); rebuildRow(r); renderPlan(); };
      const specTxt = Object.entries(r.spec || {}).map(([k, v]) => `${k}: ${String(v).slice(0, 40)}`).join('\n');
      const imgTxt = r.files ? `${r.files.imgs.map((x, i) => (i ? '#' + i : '썸네일') + ' ' + x.file.name).join('\n')}\n상세 ${r.files.details.length ? r.files.details[0].file.name : '없음'}` : '폴더 없음';
      const feeTxt = !r.fees ? '엑셀에 없음' : r.fees.map((g) => {
        const has = it.forms.some((f) => f.visit === g.visit);
        return `${has ? '· (있음) ' : '+ '}${g.label}: ${g.rows.map((x) => `${x.period}개월 ${won(x.price)}${x.promo ? '(' + x.promo + ')' : ''}`).join(', ')}`;
      }).join('\n');
      const cls = r.status === 'done' ? 'ok' : /fail|nofee|nofolder|noname|nomodel/.test(r.status) ? 'warn' : '';
      const tr = el('tr', {},
        el('td', {}, c),
        el('td', {}, el('b', {}, `${it.code} ${it.model}`), el('br'), el('span', { class: 'muted' }, it.name), el('br'), o.name ? nameIn : ''),
        el('td', {}, r.cate ? `${r.cate.t}${it.cate2 !== r.cate.v ? ' (바뀜)' : ''}` : '분류 못 찾음', specTxt ? '\n' + specTxt : ''),
        el('td', {}, o.img || o.desc ? imgTxt : '—'),
        el('td', {}, o.fee ? feeTxt : '—'),
        el('td', { class: cls }, (ST[r.status] || r.status) + (r.notes.length ? '\n' + r.notes.join('\n') : '') + (r.err ? '\n' + r.err : '')));
      tr.querySelectorAll('td').forEach((td) => { td.style.whiteSpace = 'pre-line'; });
      t.append(tr);
    });
    box.append(t);
  }
  ['ckDoName', 'ckDoCate', 'ckDoSpec', 'ckDoImg', 'ckDelOld', 'ckDoDesc', 'ckDoFee', 'ckDoPromo'].forEach((id) => $(id).addEventListener('change', () => {
    if (!plan) return;
    plan.rows.forEach((r) => { if (r.status !== 'done') { const was = r.check; rebuildRow(r); r.check = r.status === 'ok' && was !== false; } });
    renderPlan();
  }));

  // ---------- 이미지 → dataURL (10MB 넘으면 JPG로 줄임) ----------
  const toDataUrl = (blob) => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(blob); });
  async function shrink(file) {
    if (/\.(jpe?g|png|gif)$/i.test(file.name) && file.size <= MAX_BYTES) return file;
    const bmp = await createImageBitmap(file);
    let scale = 1;
    for (let round = 0; round < 8; round++) {
      const c = new OffscreenCanvas(Math.round(bmp.width * scale), Math.round(bmp.height * scale));
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(bmp, 0, 0, c.width, c.height);
      for (const q of [0.92, 0.85, 0.75]) {
        const b = await c.convertToBlob({ type: 'image/jpeg', quality: q });
        if (b.size <= MAX_BYTES) return new File([b], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
      }
      scale *= 0.85;
    }
    throw new Error(file.name + ': 10MB 이하로 줄이지 못했습니다');
  }
  async function pack(file) { const f = await shrink(file); return { name: f.name, dataUrl: await toDataUrl(f) }; }

  async function buildJob(r) {
    const o = opt(), it = r.it;
    const job = { code: it.code, model: it.model, body: Object.keys(r.body).length ? r.body : null, images: null, delOld: o.delOld, details: [], rental: null };
    if (o.img && r.files && r.files.imgs.length) {
      job.images = [];
      for (let i = 0; i < 6; i++) job.images.push(r.files.imgs[i] ? await pack(r.files.imgs[i].file) : null);
    }
    if (o.desc && r.files && r.files.details.length) for (const x of r.files.details) job.details.push(await pack(x.file));
    if (r.addFees.length) job.rental = { card: plan.card, groups: r.addFees.map((g) => ({ visit: g.visit, label: g.label, rows: g.rows, brief: g.brief })) };
    return job;
  }

  // ---------- 2. 시험 / 3. 전체 ----------
  const lock = (on) => { busy = on; ['ckPrev', 'ckTest', 'ckAll'].forEach((id) => { $(id).disabled = on; }); $('ckStop').disabled = !on; };
  async function run(mode) {
    if (busy) return;
    if (!plan) return alert('먼저 [1. 미리보기]를 누르세요.');
    const todo = plan.rows.filter((r) => r.check && (r.status === 'ok' || r.status === 'fail'));
    if (!todo.length) return alert('체크된 적용 대상이 없습니다.');
    const list = mode === 'test' ? todo.slice(0, 1) : todo;
    const tab = await adminTab();
    if (!tab) return alert('관리자 상품목록(goods.php) 화면을 띄운 탭에서 눌러 주세요.');
    const o = opt();
    const what = [o.name && '상품명', o.cate && '분류·필터', o.spec && '스펙', o.img && '대표썸네일·상세이미지', o.desc && '상품설명(상세페이지)', o.fee && '렌탈료', o.promo && '추천문구·키워드'].filter(Boolean).join(' · ');
    const msg = mode === 'test'
      ? `1건만 시험 적용합니다.\n\n${list[0].it.code} ${list[0].it.model}\n→ ${list[0].nameNew || list[0].it.name}\n\n바꿀 것: ${what}\n실제 사이트 상품이 바뀝니다. 진행할까요?`
      : `체크한 ${list.length}건에 적용합니다.\n바꿀 것: ${what}\n\n실제 사이트 상품이 바뀝니다. 진행할까요?`;
    if (!confirm(msg)) return;
    stop = false; lock(true);
    let ok = 0, fail = 0;
    try {
      for (const r of list) {
        if (stop) { log('중지했습니다.', 'err'); break; }
        r.status = 'work'; r.err = ''; renderPlan();
        try {
          log(`${r.it.code} ${r.it.model} 이미지 읽는 중…`);
          const job = await buildJob(r);
          log(`${r.it.code} 적용 중… (본체 ${job.body ? Object.keys(job.body).length + '칸' : '-'} · 이미지 ${job.images ? job.images.filter(Boolean).length : 0} · 상세 ${job.details.length} · 렌탈사 줄 ${job.rental ? job.rental.groups.length : 0})`);
          const res = await sendTab(tab.id, { type: 'tnc-ck-apply', job });
          if (res && res.ok) { r.status = 'done'; r.check = false; ok++; log(`✓ ${r.it.code} ${r.it.model} (${(res.steps || []).join(' · ')})`, 'ok'); }
          else { r.status = 'fail'; r.err = res ? res.error : '응답 없음'; fail++; log(`✗ ${r.it.code} ${r.it.model} ${r.err}`, 'err'); }
        } catch (e) { r.status = 'fail'; r.err = e.message; fail++; log(`✗ ${r.it.code} ${e.message}`, 'err'); }
        renderPlan();
      }
    } finally { lock(false); }
    log(`${mode === 'test' ? '시험 적용' : '전체 적용'} 끝: 완료 ${ok} · 실패 ${fail}` + (mode === 'test' && ok ? ' → 관리자에서 그 상품을 열어 확인한 뒤 [3. 체크한 것 전체 적용]' : ''), fail ? 'err' : 'ok');
  }

  $('ckPrev').onclick = async () => { lock(true); try { await preview(); } catch (e) { log('미리보기 실패: ' + e.message, 'err'); } finally { lock(false); } };
  $('ckTest').onclick = () => run('test');
  $('ckAll').onclick = () => run('all');
  $('ckStop').onclick = () => { stop = true; log('중지하는 중… (지금 처리 중인 상품은 끝까지 합니다)'); };
  $('ckStop').disabled = true;
})();
