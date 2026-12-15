// ★ LG전자 TV 신규 등록 (엑셀 · 숨김) — 오른쪽 패널
//  엑셀: LG전자구독_TV_신규제품_….xlsx (등록할 모델명(B) · 설치타입 · 제품모델명(D) · 36/48/60/72개월) 또는 LG전자 티비 정책표(구분1/단품모델명 · 구분2/설치타입 · 제품모델명(CSMS등록))
//  이미지 폴더: 예) D:\11월\이미지\20261119 → 모델명 폴더\600x600\대표썸네일_N_600.png · 대표썸네일_N.jpg · 상세페이지\상세페이지_NN.jpg
//  실제 등록은 관리자 탭 안의 lgtv_admin.js 가 한다. 순서: 1. 미리보기(읽기만) → 2. 1건만 시험 등록 → 3. 체크한 것 전체 등록 · 중지
(() => {
  const $ = (id) => document.getElementById(id);
  if (!$('tvSec')) return;
  const el = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') e.className = v; else if (k.startsWith('on')) e[k] = v; else e.setAttribute(k, v);
    }
    kids.flat().forEach((c) => e.append(c instanceof Node ? c : document.createTextNode(String(c))));
    return e;
  };
  const fmt = (n) => Number(n).toLocaleString('ko-KR');
  const MAX_BYTES = 10 * 1024 * 1024;
  const norm = (s) => String(s || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  const shortD = (d) => String(d || '').split('.')[0].trim();
  const TYPE_ORDER = ['스탠드', '벽걸이', '밀착벽걸이', '천정형'];
  const typeRank = (t) => { const i = TYPE_ORDER.indexOf(t); return i < 0 ? 50 : i; };
  const cycleTV = (t) => `셀프관리 / ${t}`;
  function log(msg, cls) {
    const t = new Date().toLocaleTimeString('ko-KR', { hour12: false });
    $('log').prepend(el('div', cls ? { class: cls } : {}, `[${t}] ${msg}`));
  }

  // ---------- 상품명 · 분류 · 필터 규칙 ----------
  //  시리즈 (LG전자 본사 제품명 기준, 2026-11 확인)
  const SERIES = [
    [/^OLED\d+B/, '올레드 AI'], [/^OLED\d+[CGWM]/, '올레드 evo AI'],
    [/MRGB9/, 'Micro RGB evo AI'], [/MRGB8/, 'Mini RGB evo AI'],
    [/NANO/, '나노셀 AI'], [/QNED85A/, 'Easy TV AI'], [/QNED[89]\d/, 'QNED evo AI'], [/QNED[67]\d/, 'QNED AI'],
    [/LX7/, '갤러리 TV AI'], [/LX6/, '스탠바이미'], [/UK752|UT\d/, '울트라 HD'],
  ];
  const CM = { 27: 68, 32: 80, 42: 105, 43: 108, 48: 120, 50: 126, 55: 138, 65: 163, 75: 189, 77: 194, 83: 209, 85: 214, 86: 217, 97: 245, 100: 252, 115: 290 };
  const inchOf = (m) => { const x = String(m).match(/^(?:OLED)?(\d{2,3})/i); return x ? Number(x[1]) : 0; };
  const seriesOf = (m) => (SERIES.find(([re]) => re.test(m)) || [null, 'TV'])[1];
  function nameOf(m) {
    const inch = inchOf(m), cm = CM[inch] || Math.round(inch * 2.54);
    return `LG전자 구독 ${seriesOf(m)} ${inch}인치(${cm}cm) TV`.replace(/\s+/g, ' ');
  }
  const allBand = (i) => (i >= 80 ? '80인치~' : `${Math.max(20, Math.floor(i / 10) * 10)}인치대`);
  const oneBand = (i) => (i >= 90 ? '90인치대~' : `${Math.max(20, Math.floor(i / 10) * 10)}인치대`);
  const rentBand = (p) => { const n = Math.floor(p / 10000); return n >= 10 ? '10만원 이상' : `${Math.max(1, n)}~${Math.max(1, n) + 1}만원`; };
  const star = (a) => a.map((x) => `*${x}*`).join(', ');
  // 추가안내정보 (LG전자 기본 양식, 2026-12-01 사용자 지정)
  //  총 케어솔루션 요금 = 가장 긴 약정 렌탈료 × 개월수 (72개월이면 6년약정) · 괄호 = 약정 / 방문주기 · 서비스타입(프리미엄/라이트플러스 등) 기준
  const svcOf = (s) => String(s || '').replace(/\((방문|회수|자가|구스탠다드)\)|_\d+통/g, '').replace(/[()]/g, '').replace(/\s+/g, '').trim();
  const visitOf = (b) => {
    const v = String(b.visit || b.mcycle || '');
    if (/자가|셀프/.test(v) || /자가/.test(b.svc || '') || b.mtype === 'self') return '자가관리';
    const m = v.match(/(\d+)\s*개월/);
    return m ? `${m[1]}개월 방문관리` : v.trim();
  };
  // 관리주기 칸 글자 (2026-12-01 사용자 지정): 방문주기_서비스타입[_케이스/설치]  예) 3개월방문_라이트플러스 · 6개월방문_프리미엄 · 자가관리_베이직 · 36개월방문_라이트_15cm케이스 · 자가관리_스탠드
  function cycleName(b) {
    const raw = String(b.rawCycle || '').replace(/\s+/g, '');
    if (raw.includes('_') && !raw.includes('/')) return raw;   // 엑셀에 이미 "3개월방문_라이트플러스" 형식이면 그대로
    const v = String(b.visit || '').replace(/\s+/g, '');
    const parts = [b.mtype === 'self' ? '자가관리' : (v.match(/\d+개월방문/) || [v])[0]];
    const svc = svcOf(b.svc);
    if (svc) parts.push(svc);
    const after = (String(b.rawCycle || '').split('/')[1] || '').replace(/\s+/g, '');
    if (after && after !== svc && !parts.includes(after)) parts.push(after);
    else if (!after && b.inst && /스탠드|벽걸이|천정/.test(b.inst)) parts.push(String(b.inst).replace(/[()\s]/g, ''));
    return parts.filter(Boolean).join('_');
  }
  // 추가안내정보 (2026-12-01 사용자 샘플): 총요금 = 가장 긴 약정 렌탈료 × 개월수, 괄호 = (N년약정 기준 / 관리주기)
  function BRIEF(b) {
    const per = Object.keys(b.prices).map(Number).sort((x, y) => x - y);
    const long = per[per.length - 1];
    const years = Math.round(long / 12);
    return `케어솔루션 총요금  ${fmt(b.prices[long] * long)}원 (${years}년약정 기준 / ${b.mcycle})
- 대표요금제 기준이며 요금제에 따라 케어솔루션 총비용이 다를 수 있음
- ${years}년동안 무상 A/S (계약기간 내)
- 초기 구입비용 0원 (${long}개월 분할납부)

※분실료 기준 : 상품판매가-{(상품판매가÷60개월)×사용개월수}, 파손의 경우 분실료의 50%
※의무 사용기간 내에 해지 시 위약금 등 비용이 발생할 수 있으며 의무 사용기간이 경과하였더라도,
계약기간 이내에 해지할 경우 철거료 등 부대비용이 일부 발생할 수 있습니다.
※제휴카드의 전월 실적에 따라 월 케어솔루션 요금이 청구할인 됩니다.`;
  }

  // ---------- 엑셀 ----------
  let models = [];   // [{ model, name?, tmpl?, cat, rows:[엑셀행], blocks:[{mtype, mcycle, visit, svc, inst, D:[], prices:{p:v}}], Ds:[], conflict:[] }]
  // ① LG 가전 등록 엑셀 (한 줄 = 렌탈사 줄 하나): 상품명 · 모델명 · 엑셀 모델명 · 템플릿 코드 · 방문주기 · 서비스타입 · 설치타입 · 관리유형 · 관리주기 · 36/48/60/72개월
  //    같은 모델명 줄은 한 상품으로 합치고, 줄마다 LG전자구독 렌탈사 줄(관리주기 "12개월방문 / 프리미엄" …)을 따로 등록한다
  function parseLgSheet(rows) {
    let h = -1; const col = { per: [] };
    for (let i = 0; i < Math.min(rows.length, 20); i++) {
      const r = rows[i].map((c) => String(c == null ? '' : c).replace(/\s+/g, ''));
      const f = (re) => r.findIndex((x) => re.test(x));
      const model = f(/^(사이트)?모델명$/), cyc = f(/^관리주기/);
      if (model < 0 || cyc < 0) continue;
      h = i; Object.assign(col, { model, cyc, name: f(/^상품명/), xm: f(/^(엑셀|제품)모델명/), tmpl: f(/^템플릿/), mtype: f(/^관리유형/), visit: f(/^방문주기/), svc: f(/^서비스타입/), inst: f(/^설치타입/), cat: f(/^분류/) });
      r.forEach((x, k) => { const m = x.match(/^(\d{2,3})개월/); if (m) col.per.push({ k, p: Number(m[1]) }); });
      break;
    }
    if (h < 0 || !col.per.length) return null;
    const map = new Map();
    for (let i = h + 1; i < rows.length; i++) {
      const r = rows[i];
      const g = (k) => (k >= 0 ? String(r[k] == null ? '' : r[k]).trim() : '');
      const model = g(col.model), mcycle = g(col.cyc);
      if (!model || !mcycle) continue;
      const prices = {};
      col.per.forEach(({ k, p }) => { const v = Number(String(r[k] == null ? '' : r[k]).replace(/[,\s원]/g, '')); if (v > 0) prices[p] = v; });
      const key = norm(model);
      if (!map.has(key)) map.set(key, { model, name: g(col.name), tmpl: g(col.tmpl).toUpperCase(), cat: g(col.cat), rows: [], blocks: [], Ds: [], conflict: [] });
      const it = map.get(key);
      it.rows.push(i + 1);
      const xm = g(col.xm);
      if (xm && !it.Ds.includes(xm)) it.Ds.push(xm);
      if (!it.name) it.name = g(col.name);
      const mt = g(col.mtype);
      const svc = g(col.svc), visit = g(col.visit);
      const self = /self|셀프|자가/i.test(mt) || /자가|셀프/.test(svc) || /자가|셀프/.test(visit) || (!mt && /셀프|자가/.test(mcycle));
      const b = { mtype: self ? 'self' : 'visit', rawCycle: mcycle, visit, svc, inst: g(col.inst), D: xm ? [xm] : [], prices };
      b.mcycle = cycleName(b);   // 관리주기 칸 = "3개월방문_라이트플러스" 형식 (엑셀 관리주기 열은 케이스(15cm케이스) 확인용)
      const same = it.blocks.find((x) => x.mcycle === b.mcycle);
      if (same) { if (JSON.stringify(same.prices) !== JSON.stringify(prices)) it.conflict.push(`${b.mcycle} 줄이 두 번 (렌탈료 다름)`); continue; }
      it.blocks.push(b);
    }
    return [...map.values()];
  }
  function parseSheet(rows) {
    const lg = parseLgSheet(rows);
    if (lg && lg.length) return lg;
    let h = -1; const col = { b: -1, c: -1, d: -1, cat: -1, per: [] };
    for (let i = 0; i < Math.min(rows.length, 20); i++) {
      const r = rows[i].map((c) => String(c == null ? '' : c).replace(/\s+/g, ''));
      const b = r.findIndex((x) => /등록할모델명|단품모델명|^구분1/.test(x));
      const d = r.findIndex((x) => /제품모델명|CSMS/.test(x));
      if (b < 0 || d < 0) continue;
      h = i; col.b = b; col.d = d;
      col.c = r.findIndex((x) => /설치타입|^구분2/.test(x));
      col.cat = r.findIndex((x) => /^제품군/.test(x));
      r.forEach((x, k) => { const m = x.match(/^(\d{2,3})개월/); if (m) col.per.push({ k, p: Number(m[1]) }); });
      break;
    }
    if (h < 0 || !col.per.length) return null;
    const map = new Map();
    let lastB = '', lastCat = '';
    for (let i = h + 1; i < rows.length; i++) {
      const r = rows[i];
      const g = (k) => (k >= 0 ? String(r[k] == null ? '' : r[k]).trim() : '');
      let B = g(col.b); const D = g(col.d), C = g(col.c);
      const cat = g(col.cat) || lastCat;
      if (!B && D && C) B = lastB;            // 신규제품 목록 엑셀은 같은 모델 두 번째 줄부터 B가 비어 있음
      if (!B || !D) continue;
      lastB = B; lastCat = cat;
      const prices = {};
      col.per.forEach(({ k, p }) => { const v = Number(String(r[k] == null ? '' : r[k]).replace(/[,\s원]/g, '')); if (v > 0) prices[p] = v; });
      if (!Object.keys(prices).length) continue;
      const key = norm(B);
      if (!map.has(key)) map.set(key, { model: B, cat, rows: [], tmap: new Map(), Ds: [] });
      const it = map.get(key);
      it.rows.push(i + 1);
      if (!it.Ds.includes(D)) it.Ds.push(D);
      (C || '스탠드').split(/[\/,·]/).map((x) => x.replace(/\s+/g, '')).filter(Boolean).forEach((t) => {
        if (!it.tmap.has(t)) it.tmap.set(t, { type: t, D: [], prices: {} });
        const tt = it.tmap.get(t);
        if (!tt.D.includes(D)) tt.D.push(D);
        Object.entries(prices).forEach(([p, v]) => { (tt.prices[p] = tt.prices[p] || new Set()).add(v); });
      });
    }
    return [...map.values()].map((it) => {
      const conflict = [];
      const types = [...it.tmap.values()].sort((a, b) => typeRank(a.type) - typeRank(b.type)).map((t) => {
        const pr = {};
        Object.entries(t.prices).forEach(([p, s]) => { const a = [...s]; if (a.length === 1) pr[p] = a[0]; else conflict.push(`${t.type} ${p}개월 ${a.map(fmt).join('/')}`); });
        return { type: t.type, D: t.D, prices: pr };
      });
      // TV: 설치타입마다 "셀프관리 / 스탠드" 줄
      const blocks = types.map((t) => ({ mtype: 'self', mcycle: cycleTV(t.type), visit: '자가관리', svc: '', inst: t.type, D: t.D, prices: t.prices }));
      return { model: it.model, cat: it.cat, rows: it.rows, blocks, Ds: it.Ds, conflict };
    });
  }
  $('tvXlPick').onclick = () => $('tvXlFile').click();
  $('tvXlFile').onchange = async () => {
    const f = $('tvXlFile').files[0];
    $('tvXlFile').value = '';
    if (!f) return;
    try {
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
      let got = null;
      for (const sn of wb.SheetNames) { const r = parseSheet(XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, defval: '', raw: false })); if (r && r.length) { got = r; break; } }
      if (!got) throw new Error('제목줄을 찾지 못했습니다 (가전: 모델명 · 관리주기 · 36/48/60/72개월 / TV: 모델명(B) · 제품모델명(D) · 36/48/60/72개월)');
      models = got;
      const nb = models.reduce((a, m) => a + m.blocks.length, 0);
      $('tvXlName').textContent = `${f.name} · ${models.length}개 모델 · 렌탈사 줄 ${nb}개`;
      log(`LG 엑셀: ${f.name} → ${models.length}개 모델 · 렌탈사 줄 ${nb}개`, 'ok');
      plan = null; renderPlan();
    } catch (e) { log('엑셀 읽기 실패: ' + e.message, 'err'); }
  };

  // ---------- 이미지 폴더 ----------
  let dir = null;   // Map<모델폴더 이름(정규화), { name, files: [{path, file}] }>
  $('tvDirPick').onclick = () => $('tvDirFile').click();
  $('tvDirFile').onchange = () => {
    const files = [...$('tvDirFile').files];
    if (!files.length) return;
    const m = new Map(); let root = '';
    for (const f of files) {
      const parts = (f.webkitRelativePath || f.name).split('/');
      root = root || parts[0];
      if (parts.length < 3) continue;
      const k = norm(parts[1]);
      if (!m.has(k)) m.set(k, { name: parts[1], files: [] });
      m.get(k).files.push({ path: parts.slice(2).join('/'), file: f });
    }
    dir = m;
    $('tvDirName').textContent = `📁 ${root} · 모델 폴더 ${m.size}개`;
    $('tvDirName').className = '';
    log(`LG TV 이미지 폴더: ${root} (모델 폴더 ${m.size}개, 파일 ${files.length}개)`, 'ok');
    plan = null; renderPlan();
  };
  function filesOf(model) {
    const k = norm(model);
    const ent = dir.get(k) || [...dir.entries()].find(([kk]) => kk.startsWith(k) || k.startsWith(kk))?.[1];
    if (!ent) return null;
    const by = (re) => ent.files.filter((x) => re.test(x.path)).sort((a, b) => a.path.localeCompare(b.path, 'ko', { numeric: true }));
    const numOf = (p) => Number((p.match(/대표썸네일_(\d+)/) || [])[1] || 0);
    const t600 = by(/(^|\/)대표썸네일_\d+_600\.(png|jpe?g)$/i);
    const tOrg = by(/^대표썸네일_\d+\.(png|jpe?g)$/i);
    const thumbs = [];
    for (let n = 1; n <= 6; n++) { const x = t600.find((y) => numOf(y.path) === n) || tOrg.find((y) => numOf(y.path) === n); if (x) thumbs.push(x); }
    const details = by(/(^|\/)상세(페이지)?_[^/]*\.(jpe?g|png|gif|webp)$/i);
    return { dirName: ent.name, thumbs, details, n600: t600.length };
  }

  // ---------- 관리자 탭 ----------
  async function adminTab() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !/^https:\/\/devadmin\.tncrental\.co\.kr\/admin\/goods(_input)?\.php/.test(tab.url || '')) return null;
    return tab;
  }
  const sendTab = (tabId, msg) => new Promise((resolve, reject) => chrome.tabs.sendMessage(tabId, msg, (res) => {
    if (chrome.runtime.lastError) return reject(new Error('관리자 화면과 연결이 안 됩니다. 확장을 새로고침(↻)하고 관리자 상품목록(goods.php)을 F5 한 뒤 다시 누르세요.'));
    resolve(res);
  }));

  // ---------- 1. 미리보기 ----------
  let plan = null, stop = false, busy = false;
  const ST = { ok: '등록 대상', dup: '이미 있음(건너뜀)', nofolder: '폴더 없음', nothumb: '대표썸네일 없음', nofee: '렌탈료 없음', conflict: '엑셀 값 충돌', nobrand: 'LG전자 브랜드 없음', notmpl: '템플릿 상품 없음',
    done: '✓ 등록 완료', fail: '✗ 실패', skip: '건너뜀', work: '… 등록 중',
    fix: '이미 있음 → 렌탈사 줄 고치기', fixed: '✓ 렌탈사 줄 고침', fixfail: '✗ 고치기 실패', same: '이미 맞음 (그대로 둠)' };
  function keywordOf(m) {
    const ds = [...new Set([...m.blocks.flatMap((t) => t.D || []), ...m.Ds, m.model])];
    const out = [];
    ds.forEach((d) => { [d.trim(), shortD(d)].forEach((x) => { if (x && !out.some((y) => y.toUpperCase() === x.toUpperCase())) out.push(x); }); });
    return out.join(',');
  }
  // 월렌탈료 기준 = 렌탈사 줄 중 가장 싼 72개월(없으면 가장 긴 약정) 렌탈료
  const baseRent = (r) => Math.min(...r.blocks.map((b) => b.prices[72] || b.prices[Math.max(...Object.keys(b.prices).map(Number))]));
  const RENT_RE = /^(\d+~\d+만원|10만원 이상)$/;
  // 템플릿 필터 글자에서 월렌탈료 구간만 새 렌탈료로 바꿈 (" *LG전자*, *5~6만원*")
  function refilter(s, rent) {
    const items = String(s || '').split(',').map((x) => x.trim().replace(/^\*|\*$/g, '')).filter(Boolean);
    if (!items.length) return '';
    const had = items.some((x) => RENT_RE.test(x));
    const out = items.filter((x) => !RENT_RE.test(x));
    if (had) out.push(rent);
    return ' ' + star([...new Set(out)]);
  }
  function bodyOf(r, brand) {
    if (r.tmpl) {
      const t = plan && plan.tmpl ? plan.tmpl[r.tmpl] : null;
      if (!t) return null;
      const rent = rentBand(baseRent(r));
      return {
        goods_name: r.name, goods_modelname: r.model,
        goods_rental: brand.code, goods_rental_name: brand.name,
        goods_method: 'rental', goods_type: '렌탈',
        goods_all_cate1: t.goods_all_cate1, goods_all_cate2: t.goods_all_cate2,
        goods_lg_cate1: t.goods_lg_cate1, goods_lg_cate2: t.goods_lg_cate2,
        goods_filter: refilter(t.goods_filter, rent), goods_filter2: refilter(t.goods_filter2, rent),
        goods_filter_one: refilter(t.goods_filter_one, rent), goods_filter_one2: refilter(t.goods_filter_one2, rent),
        goods_keyword: keywordOf(r),
        goods_option: '',
      };
    }
    const inch = inchOf(r.model);
    const types = r.blocks.map((t) => t.inst);
    const p72 = baseRent(r);
    const lineup = [...new Set(types.map((t) => (/벽걸이/.test(t) ? '벽걸이' : /스탠드/.test(t) ? '스탠드' : '')).filter(Boolean))];
    if (/LX6/.test(r.model)) lineup.splice(0, lineup.length, '스탠바이미');
    const rent = rentBand(p72);
    const one2 = [...lineup, oneBand(inch)];
    if (p72 >= 20000) one2.push(rent);
    return {
      goods_name: r.name, goods_modelname: r.model,
      goods_rental: brand.code, goods_rental_name: brand.name,
      goods_method: 'rental', goods_type: '렌탈',
      goods_all_cate1: 'CA0007', goods_all_cate2: 'CA0054',           // 가전종합 TV&디지털 > TV
      goods_lg_cate1: 'CA0116', goods_lg_cate2: 'CA0309',             // 단독몰 LG전자 생활가전 > TV
      goods_filter2: star(['LG전자', allBand(inch)]),
      goods_filter_one: star([rent]),
      goods_filter_one2: star(one2),
      goods_keyword: keywordOf(r),
      goods_option: '',
      spec_09: `${inch}인치 (${CM[inch] || Math.round(inch * 2.54)}cm)`,
    };
  }
  async function preview() {
    if (!models.length) return alert('먼저 LG TV 엑셀을 고르세요.');
    if (!dir) return alert('이미지 폴더를 고르지 않았습니다.\n[이미지 폴더] → D:\\11월\\이미지 로 가서 20261119 폴더를 한 번 클릭 → [업로드] → 확인창 [업로드]\n(내 컴퓨터에서 읽기만 하고 어디에도 보내지 않습니다)');
    const tab = await adminTab();
    if (!tab) return alert('관리자 상품목록(goods.php) 화면을 띄운 탭에서 눌러 주세요.');
    const tmpls = [...new Set(models.map((m) => m.tmpl).filter(Boolean))];
    log(`LG 미리보기: ${models.length}개 모델 확인 중… (사이트에서 중복·렌탈사·브랜드${tmpls.length ? ` · 템플릿 상품 ${tmpls.length}개 분류/필터` : ''} 읽기)`);
    const info = await sendTab(tab.id, { type: 'tnc-lgtv-prepare', req: { models: models.map((m) => m.model), tmpls } });
    if (!info || !info.ok) throw new Error(info ? info.error : '응답 없음');
    if (!/LG전자/.test(info.rentalName) && !confirm(`렌탈사 코드 1002 의 이름이 "${info.rentalName || '없음'}" 입니다. LG전자구독이 아닙니다.\n그래도 계속할까요?`)) return;
    if (!info.card && !confirm('LG전자구독 제휴카드 금액을 사이트에서 받지 못했습니다 (0원).\n0원으로 계속할까요?')) return;
    plan = { rows: [], card: info.card, brand: info.brand, rentalName: info.rentalName, tmpl: info.tmpl || {} };
    const rows = models.map((m) => {
      const r = { ...m, name: m.name || nameOf(m.model), status: 'ok', note: '', check: true, code: '' };
      r.files = filesOf(m.model);
      const dup = info.dup[m.model] || [];
      // 같은 모델 상품이 하나 있으면 (예: 엑셀로 일괄 등록으로 잘못 들어간 상품) → LG전자구독 렌탈사 줄만 관리주기별로 고침
      if (dup.length === 1 && !m.conflict.length && m.blocks.length && m.blocks.length <= 10) { r.status = 'fix'; r.fixCode = dup[0].code; r.note = `${dup[0].code} 의 LG전자구독 줄을 관리주기별로 맞춤 (상품명·이미지·분류는 그대로)`; }
      else if (dup.length) { r.status = 'dup'; r.note = dup.map((x) => x.code).join(', '); }
      else if (!info.brand) r.status = 'nobrand';
      else if (m.tmpl && !plan.tmpl[m.tmpl]) { r.status = 'notmpl'; r.note = `템플릿 ${m.tmpl}을 읽지 못함`; }
      else if (m.conflict.length) { r.status = 'conflict'; r.note = m.conflict.join(' / '); }
      else if (!m.blocks.length || !m.blocks.every((t) => Object.keys(t.prices).length)) r.status = 'nofee';
      else if (!r.files) r.status = 'nofolder';
      else if (!r.files.thumbs.length) r.status = 'nothumb';
      if (r.files && !r.files.details.length) r.note = (r.note ? r.note + ' · ' : '') + '상세페이지 없음(상품설명 빈칸)';
      if (r.files && !r.files.n600) r.note = (r.note ? r.note + ' · ' : '') + '600x600 없음 → 원본 사용';
      if (m.blocks.length > 10) { r.status = 'conflict'; r.note = `렌탈사 줄 ${m.blocks.length}개 (최대 10개)`; }
      r.check = r.status === 'ok' || r.status === 'fix';
      return r;
    });
    plan.rows = rows;
    renderPlan();
    log(`LG 미리보기 끝: 등록 대상 ${rows.filter((r) => r.status === 'ok').length}개 / 전체 ${rows.length}개 · 렌탈사 ${info.rentalName}(1002) · 제휴카드 ${fmt(info.card)}원 · 브랜드 ${info.brand ? info.brand.name + ' ' + info.brand.code : '없음'}`, 'ok');
  }

  function renderPlan() {
    const box = $('tvPlan');
    box.textContent = '';
    if (!plan) return;
    box.append(el('div', { class: 'grp' }, '렌탈사 ', el('b', {}, `${plan.rentalName} (1002)`), ` · 제휴카드 ${fmt(plan.card)}원 · 진열상태 `, el('b', {}, '숨김'), ' · 엑셀 한 줄 = 렌탈사 줄 하나 (관리주기별) · 추가안내정보는 줄마다 자동'));
    const all = el('input', { type: 'checkbox' });
    all.checked = plan.rows.every((r) => r.check || !RUNNABLE.includes(r.status));
    all.onchange = () => { plan.rows.forEach((r) => { if (RUNNABLE.includes(r.status)) r.check = all.checked; }); renderPlan(); };
    const t = el('table', {}, el('tr', {}, el('th', {}, all), el('th', {}, '모델 / 상품명'), el('th', {}, '렌탈료 (관리주기)'), el('th', {}, '필터 · 키워드'), el('th', {}, '이미지'), el('th', {}, '상태')));
    plan.rows.forEach((r) => {
      const c = el('input', { type: 'checkbox' });
      c.checked = r.check; c.disabled = !RUNNABLE.includes(r.status);
      c.onchange = () => { r.check = c.checked; };
      const nameIn = el('input', { type: 'text', value: r.name, style: 'width:100%' });
      nameIn.onchange = () => { r.name = nameIn.value.trim() || r.name; };
      const b = plan.brand ? bodyOf(r, plan.brand) : null;
      const cls = /^(done|fixed)$/.test(r.status) ? 'ok' : /fail|nofolder|nothumb|nofee|conflict|nobrand|notmpl/.test(r.status) ? 'warn' : '';
      const fee = el('td', {}, r.blocks.map((x) => `${x.mcycle} (${x.mtype === 'self' ? '셀프' : '방문'}): ${Object.entries(x.prices).map(([p, v]) => `${p}개월 ${fmt(v)}`).join(', ')}`).join('\n'));
      fee.title = r.blocks.map((x) => BRIEF(x).split('\n')[0]).join('\n');
      const tr = el('tr', {},
        el('td', {}, c),
        el('td', {}, el('b', {}, r.model), r.tmpl ? ` (템플릿 ${r.tmpl})` : '', el('br'), nameIn),
        fee,
        el('td', {}, b ? `${b.goods_filter || ''}${b.goods_filter2}\n단독몰 ${b.goods_filter_one || ''}${b.goods_filter_one2}\n${b.goods_keyword}` : ''),
        el('td', {}, r.files ? `대표 1 + 상세이미지 #1~#4: ${Math.max(0, Math.min(4, r.files.thumbs.length - 1))}장${r.files.n600 ? '(600)' : ''} · 상세 ${r.files.details.length}장` : '폴더 없음'),
        el('td', { class: cls }, (ST[r.status] || r.status) + (r.code ? ` ${r.code}` : '') + (r.note ? `\n${r.note}` : '')));
      tr.querySelectorAll('td').forEach((td) => { td.style.whiteSpace = 'pre-line'; });
      t.append(tr);
    });
    box.append(t);
  }

  // ---------- 이미지 → dataURL ----------
  const toDataUrl = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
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
  const pack = async (x) => { const f = await shrink(x.file); return { name: f.name, dataUrl: await toDataUrl(f) }; };
  const RUNNABLE = ['ok', 'fail', 'fix', 'fixfail'];
  const blocksOf = (r) => r.blocks.map((t) => {
    const per = Object.keys(t.prices).map(Number).sort((a, b) => a - b);
    return { mtype: t.mtype, mcycle: t.mcycle, rows: per.map((p) => ({ period: p, price: t.prices[p] })), brief: BRIEF(t) };
  });
  async function buildJob(r) {
    const th = r.files.thumbs;
    const details = [];   // 상세페이지는 run()에서 한 장씩 따로 올림 (detailUrls)
    // 대표썸네일 = 1번, 상세이미지 #1~#4 = 2~5번 (모델당 5장), #5 는 빈칸
    const images = [];
    for (let i = 0; i < 5; i++) images.push(i < 4 && th[i + 1] ? await pack(th[i + 1]) : null);
    return {
      model: r.model, resume: r.code || '',
      body: { ...bodyOf(r, plan.brand), goods_name: r.name },
      thumb: await pack(th[0]), images, details, card: plan.card,
      blocks: blocksOf(r),
    };
  }

  // ---------- 2. 시험 등록 / 3. 전체 등록 ----------
  const lock = (on) => { busy = on; ['tvPrev', 'tvTest', 'tvAll'].forEach((id) => { $(id).disabled = on; }); $('tvStop').disabled = !on; };
  async function run(mode) {
    if (busy) return;
    if (!plan) return alert('먼저 [1. 미리보기]를 누르세요.');
    const todo = plan.rows.filter((r) => r.check && RUNNABLE.includes(r.status));
    if (!todo.length) return alert('체크된 등록 대상이 없습니다.');
    const list = mode === 'test' ? todo.slice(0, 1) : todo;
    const tab = await adminTab();
    if (!tab) return alert('관리자 상품목록(goods.php) 화면을 띄운 탭에서 눌러 주세요.');
    const nFix = list.filter((r) => r.fixCode).length, nNew = list.length - nFix;
    const head = `렌탈사 LG전자구독(1002) · 제휴카드 ${fmt(plan.card)}원 · 관리주기마다 렌탈사 줄 하나 (관리유형 방문/자가 · 관리주기 예: 3개월방문_라이트플러스) · 추가안내정보 줄마다`;
    if (!confirm(mode === 'test'
      ? `1건만 시험합니다.\n\n${list[0].model}  ${list[0].name}\n${list[0].fixCode ? `이미 있는 상품 ${list[0].fixCode} 의 LG전자구독 줄을 관리주기별로 고칩니다 (있는 줄은 수정, 모자란 줄은 등록).` : '새 상품을 [숨김]으로 만듭니다.'}\n${head}\n\n진행할까요?`
      : `체크한 ${list.length}건을 처리합니다.\n· 새 상품 등록(숨김) ${nNew}건\n· 이미 있는 상품 렌탈사 줄 고치기 ${nFix}건\n${head}\n\n실제 사이트 데이터가 바뀝니다. 진행할까요?`)) return;
    stop = false; lock(true);
    let ok = 0, fail = 0, skip = 0;
    try {
      for (const r of list) {
        if (stop) { log('중지했습니다.', 'err'); break; }
        if (r.fixCode) {   // 이미 있는 상품 → 렌탈사 줄만 고치기
          r.status = 'work'; r.note = ''; renderPlan();
          try {
            log(`${r.model} ${r.fixCode} 렌탈사 줄 고치는 중… (${r.blocks.length}줄)`);
            const body = r.tmpl ? bodyOf(r, plan.brand) : null;
            if (body) { body.goods_name = r.name; ['goods_modelname', 'goods_rental', 'goods_rental_name', 'goods_method', 'goods_type', 'goods_option'].forEach((k) => delete body[k]); }
            const res = await sendTab(tab.id, { type: 'tnc-lgtv-fix', job: { model: r.model, code: r.fixCode, card: plan.card, blocks: blocksOf(r), body } });
            if (res && res.ok) { r.status = res.same ? 'same' : 'fixed'; r.code = r.fixCode; r.note = res.warn || ''; r.check = false; res.same ? skip++ : ok++; log(`✓ ${r.model} ${r.fixCode} (${(res.steps || []).join(' · ')})${res.warn ? ' ⚠ ' + res.warn : ''}`, 'ok'); }
            else { r.status = 'fixfail'; r.note = res ? res.error : '응답 없음'; fail++; log(`✗ ${r.model} ${r.fixCode} ${r.note}`, 'err'); }
          } catch (e) { r.status = 'fixfail'; r.note = e.message; fail++; log(`✗ ${r.model} ${e.message}`, 'err'); }
          renderPlan();
          continue;
        }
        r.status = 'work'; r.note = ''; renderPlan();
        try {
          log(`${r.model} 이미지 읽는 중…`);
          const job = await buildJob(r);
          // 상세페이지: 한 장씩 줄여서(10MB 이하) 관리자 탭으로 보내 에디터에 업로드 → 주소만 모음
          //  (LG 상세는 큰 GIF 가 많아 모델당 수백 MB → 한 번에 보내면 크롬 메시지 64MB 한도 초과)
          //  이어서 처리(r.code 있음)는 상품이 이미 있으니 상세를 다시 올리지 않음
          job.detailUrls = [];
          if (!r.code) {
            for (const [i, x] of r.files.details.entries()) {
              if (stop) throw new Error('중지 (상세 업로드 중)');
              const p = await pack(x);
              const up = await sendTab(tab.id, { type: 'tnc-lgtv-upload', file: p });
              if (!up || !up.ok) throw new Error(up ? up.error : `${x.path}: 업로드 응답 없음`);
              job.detailUrls.push(up.url);
              if ((i + 1) % 10 === 0) log(`${r.model} 상세 ${i + 1}/${r.files.details.length}장 업로드`);
            }
          }
          log(`${r.model} 등록 중… (썸네일 · 상세이미지 ${job.images.filter(Boolean).length} · 상세페이지 ${job.detailUrls.length}장 · 렌탈사 줄 ${job.blocks.length}개)`);
          const res = await sendTab(tab.id, { type: 'tnc-lgtv-register', job });
          if (res && res.ok) { r.status = 'done'; r.code = res.code; r.check = false; ok++; log(`✓ ${r.model} → ${res.code} (${(res.steps || []).join(' · ')})`, 'ok'); }
          else if (res && res.skip) { r.status = 'skip'; r.note = res.error; r.check = false; skip++; log(`· ${r.model} 건너뜀: ${res.error}`); }
          else { r.status = 'fail'; r.code = (res && res.code) || r.code; r.note = res ? res.error : '응답 없음'; fail++; log(`✗ ${r.model} ${r.code || ''} ${r.note}${r.code ? ' (다시 누르면 이 상품에 이어서 처리)' : ''}`, 'err'); }
        } catch (e) { r.status = 'fail'; r.note = e.message; fail++; log(`✗ ${r.model} ${e.message}`, 'err'); }
        renderPlan();
      }
    } finally { lock(false); }
    log(`LG TV ${mode === 'test' ? '시험 등록' : '전체 등록'} 끝: 완료 ${ok} · 실패 ${fail} · 건너뜀 ${skip}` + (mode === 'test' && ok ? ' → 관리자에서 그 상품을 열어 확인한 뒤 [3. 체크한 것 전체 등록]' : ''), fail ? 'err' : 'ok');
  }

  $('tvPrev').onclick = async () => { lock(true); try { await preview(); } catch (e) { log('LG TV 미리보기 실패: ' + e.message, 'err'); } finally { lock(false); } };
  $('tvTest').onclick = () => run('test');
  $('tvAll').onclick = () => run('all');
  $('tvStop').onclick = () => { stop = true; log('중지하는 중… (지금 등록 중인 건은 끝까지 처리합니다)'); };
  $('tvStop').disabled = true;

  window.__tncLgtvReg = { parseSheet, parseLgSheet, nameOf, bodyOf, keywordOf, rentBand, allBand, oneBand, BRIEF, cycleName, refilter };
})();
