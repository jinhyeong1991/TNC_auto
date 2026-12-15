// 엑셀에서 렌탈료 찾기 — 엑셀 양식은 렌탈사·달마다 다르므로 정해진 열 위치를 쓰지 않는다.
// 순서: ① 모델명이 들어 있는 줄 찾기 → ② 렌탈기간 찾기 → ③ 렌탈료 찾기
//  - 세로형: 한 줄 = 한 기간 (예: 모델명 | 상품명 | 렌탈기간 36 | 렌탈료 20,900 | 방문주기)
//  - 가로형: 한 줄 = 여러 기간 (예: 모델명 | 36개월 | 48개월 | 60개월 | 72개월  또는 3년 | 4년 | 5년 | 6년)
//  - 같은 모델에 서비스타입·방문주기 등이 다른 줄이 여러 개면 "선택지"로 나눠서 돌려준다.
window.TncExcel = (() => {
  // 모델명 비교: 대소문자·기호 무시, LG Suffix(.AKOR/.CKOR …) 무시
  const normModel = (s) => String(s == null ? '' : s).toUpperCase().trim().replace(/\.[A-Z]{4}$/, '').replace(/[^A-Z0-9]/g, '');
  const PERIODS = [12, 24, 36, 48, 60, 72, 84, 96, 120];

  function periodOf(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return PERIODS.includes(v) ? v : null;
    const s = String(v).replace(/\s/g, '');
    let m = s.match(/(\d{2,3})개월/) || s.match(/^(?:의무|계약)?(\d{2,3})(?:M|개월)?$/i);
    if (m && PERIODS.includes(+m[1])) return +m[1];
    m = s.match(/^(\d{1,2})년/);
    if (m && PERIODS.includes(+m[1] * 12)) return +m[1] * 12;
    return null;
  }
  function feeOf(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return v >= 1000 && v < 1e7 ? Math.round(v) : null;
    const s = String(v).replace(/[,\s원₩]/g, '');
    return /^\d{4,7}$/.test(s) ? +s : null;
  }
  const isText = (v) => typeof v === 'string' && v.trim() !== '' && feeOf(v) == null;

  function load(arrayBuffer, name) {
    const wb = XLSX.read(arrayBuffer, { type: 'array' });
    const sheets = wb.SheetNames.map((sn) => ({
      name: sn,
      rows: XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, defval: '' }),
    }));
    return { name, sheets, rowCount: sheets.reduce((n, s) => n + s.rows.length, 0) };
  }

  // 머리글 줄: 시트 위쪽(첫 모델 줄 전까지, 최대 60줄)에서 "모델명·렌탈기간·렌탈료·36개월·3년…" 같은 머리글 낱말이 가장 많은 줄
  const RE_HEAD = /모델|기간|약정|렌탈료|구독료|요금|금액|개월|방문|품목|상품명|제품명|구분|관리/;
  function headerOf(rows, firstHit) {
    let best = -1, bestScore = 1;
    for (let r = 0; r < Math.min(firstHit, 60); r++) {
      const row = rows[r] || [];
      const score = row.filter((c) => typeof c === 'string' && RE_HEAD.test(c)).length + row.filter((c) => periodOf(c)).length;
      if (score > bestScore) { best = r; bestScore = score; }
    }
    return best;
  }

  const RE_PERIOD = /기간|약정|개월|의무|계약/;
  const RE_FEE = /렌탈료|구독료|요금|금액|렌탈비|월\s*납|월\s*렌탈|가격|정상가/;
  const RE_VISIT = /방문|관리\s*주기|관리유형|관리방법/;
  const SERVICE_RE = /(라이트|스탠다드|스탠더드|프리미엄|베이직|일반|셀프|플러스)/;

  // 한 시트에서 찾기 → { sheet, header, groups:[{ label, fees:{36:20900,…}, visit, service, rows }] }
  function findInSheet(sheet, target) {
    const rows = sheet.rows;
    const hits = [];
    rows.forEach((row, i) => {
      const c = row.findIndex((v) => typeof v === 'string' || typeof v === 'number' ? normModel(v) === target : false);
      if (c >= 0) hits.push({ i, c });
    });
    if (!hits.length) return null;
    const hr = headerOf(rows, hits[0].i);
    const header = hr >= 0 ? rows[hr].map((h) => String(h).replace(/\s+/g, ' ').trim()) : [];
    const modelCol = hits[0].c;
    const width = Math.max(header.length, ...hits.map((h) => rows[h.i].length));

    // 가로형: 머리글 칸 자체가 기간(36개월, 3년 …)
    const wideCols = header.map((h, i) => [i, periodOf(h)]).filter((x) => x[1] && x[0] !== modelCol);
    // 세로형: "렌탈기간" 열 + "렌탈료" 열 (머리글이 없으면 값 모양으로 추측)
    let periodCol = -1, feeCol = -1;
    for (let i = 0; i < width; i++) {
      if (i === modelCol) continue;
      const vals = hits.map((h) => rows[h.i][i]);
      const okP = vals.every((v) => periodOf(v)), okF = vals.every((v) => feeOf(v));
      if (periodCol < 0 && okP && (RE_PERIOD.test(header[i] || '') || !header[i])) periodCol = i;
      else if (feeCol < 0 && okF && (RE_FEE.test(header[i] || '') || !header[i])) feeCol = i;
    }
    const long = periodCol >= 0 && feeCol >= 0 && wideCols.length < 2;
    if (!long && wideCols.length < 2) return { sheet: sheet.name, header, groups: [], note: '렌탈기간·렌탈료 열을 찾지 못했습니다' };

    const skip = new Set([modelCol, periodCol, feeCol, ...(long ? [] : wideCols.map((x) => x[0]))]);
    // 모델 줄들끼리 값이 다른 글자 열 = 선택지를 나누는 기준 (서비스타입, 방문주기, 필터주기 …)
    //  (번호처럼 숫자만 있는 열은 빼고, 모델명 칸 글자가 다르면(예: WD724RK / WD724RK_타사보상) 그것도 기준에 넣는다)
    const diffCols = [];
    for (let i = 0; i < width; i++) {
      if (skip.has(i) && i !== modelCol) continue;
      const raw = hits.map((h) => rows[h.i][i]);
      const vals = new Set(raw.map((v) => String(v).trim()));
      if (vals.size > 1 && raw.some(isText)) diffCols.push(i);
    }
    const visitCol = header.findIndex((h) => RE_VISIT.test(h));
    const groups = new Map();
    for (const h of hits) {
      const row = rows[h.i];
      const label = diffCols.map((i) => String(row[i]).trim()).filter(Boolean).join(' / ') || '기본';
      if (!groups.has(label)) {
        const textAll = row.filter((v) => typeof v === 'string').join(' ');
        const sm = textAll.match(new RegExp('\\(' + SERVICE_RE.source + '[^)]*\\)')) || textAll.match(SERVICE_RE);
        groups.set(label, {
          label, fees: {}, rows: [],
          visit: visitCol >= 0 ? String(row[visitCol]).trim() : '',
          service: sm ? sm[1] : '',
          name: String(row.find((v, i) => i !== modelCol && isText(v)) || ''),
        });
      }
      const g = groups.get(label);
      g.rows.push(h.i + 1);
      if (long) {
        const p = periodOf(row[periodCol]), f = feeOf(row[feeCol]);
        if (p && f) { if (g.fees[p] && g.fees[p] !== f) g.conflict = true; g.fees[p] = f; }
      } else {
        wideCols.forEach(([i, p]) => { const f = feeOf(row[i]); if (f) { if (g.fees[p] && g.fees[p] !== f) g.conflict = true; g.fees[p] = f; } });
      }
    }
    return {
      sheet: sheet.name, header, layout: long ? '세로형' : '가로형',
      cols: long ? { 기간: header[periodCol] || `${periodCol + 1}열`, 렌탈료: header[feeCol] || `${feeCol + 1}열` } : { 기간: wideCols.map((x) => header[x[0]]).join(', ') },
      groups: [...groups.values()].filter((g) => Object.keys(g.fees).length),
    };
  }

  function find(book, model) {
    const target = normModel(model);
    if (!target) return [];
    return book.sheets.map((s) => findInSheet(s, target)).filter(Boolean);
  }

  // 등록 리스트 엑셀 전체 읽기 (일괄 등록용): 머리글 줄에서 상품명·모델명·기간(36개월…) 열을 찾고, 그 아래 모델명이 있는 줄을 모두 돌려준다
  //  예) 상품명 | 모델명 | 월 렌탈료(36개월) | 월 렌탈료(48개월) | 월 렌탈료(60개월)
  function listProducts(book) {
    const out = [];
    for (const sh of book.sheets) {
      const rows = sh.rows;
      let hr = -1;
      for (let r = 0; r < Math.min(rows.length, 30); r++) {
        const row = (rows[r] || []).map((c) => String(c).replace(/\s+/g, ''));
        if (row.some((c) => /모델/.test(c)) && row.filter((c) => periodOf(c)).length >= 1) { hr = r; break; }
      }
      if (hr < 0) { out.push(...listLong(sh, book.name)); continue; }
      const head = rows[hr].map((c) => String(c).replace(/\s+/g, ''));
      const mCol = head.findIndex((c) => /모델/.test(c));
      const nCol = head.findIndex((c) => /상품명|제품명/.test(c));
      // 옵션 열 (예: 설치 = 스탠드 / 벽걸이) — 같은 모델 여러 줄을 한 상품의 렌탈사 줄 안에 "계약36개월_스탠드" 처럼 넣을 때 씀 (2026-11-30)
      const oCol = head.findIndex((c) => /^(옵션|설치|설치타입|설치방식)$/.test(c));
      const pCols = head.map((c, i) => [i, periodOf(c)]).filter((x) => x[1] && x[0] !== mCol);
      for (let r = hr + 1; r < rows.length; r++) {
        const row = rows[r] || [];
        const model = String(row[mCol] == null ? '' : row[mCol]).trim();
        if (!model) continue;
        const fees = {};
        pCols.forEach(([i, p]) => { const f = feeOf(row[i]); if (f) fees[p] = f; });
        const opt = oCol >= 0 ? String(row[oCol] == null ? '' : row[oCol]).trim() : '';
        out.push({ sheet: sh.name, row: r + 1, model, name: nCol >= 0 ? String(row[nCol]).replace(/\s+/g, ' ').trim() : '', fees, ...(opt ? { opt } : {}) });
      }
    }
    return out;
  }

  // 세로형(신전산 CMS 양식 등): 한 줄 = 한 약정. 같은 모델 줄을 모아 기간별 렌탈료로 합친다
  //  예) 제품코드 | 품목 | 모델명 | … | 약정방법 | 의무(060·072) | 렌탈가 | 방문주기 | 프로모션
  //  상품명 앞에 렌탈사 이름이 없으면 파일 이름 맨 앞(예: 현대큐밍_매트리스.xlsx → 현대큐밍)을 [ ]로 붙여 브랜드로 쓴다
  function listLong(sh, fileName) {
    const rows = sh.rows;
    for (let hr = 0; hr < Math.min(rows.length, 30); hr++) {
      const head = (rows[hr] || []).map((c) => String(c).replace(/\s+/g, ''));
      const mCol = head.findIndex((c) => /모델/.test(c));
      if (mCol < 0) continue;
      const data = rows.slice(hr + 1).filter((r) => String(r[mCol] == null ? '' : r[mCol]).trim());
      if (!data.length) continue;
      const okRatio = (i, fn) => data.filter((r) => fn(r[i])).length / data.length >= 0.8;
      // 기간 열: 머리글이 의무 → 기간 → 약정 순으로 우선, 값이 기간 모양(060, 36개월, 5년…)인 열
      let pCol = -1;
      for (const re of [/의무/, /기간|개월/, /약정|계약/]) {
        pCol = head.findIndex((c, i) => i !== mCol && re.test(c) && okRatio(i, periodOf));
        if (pCol >= 0) break;
      }
      const fCol = head.findIndex((c, i) => i !== mCol && i !== pCol && /렌탈가|렌탈료|구독료|요금|금액|월렌탈/.test(c) && okRatio(i, feeOf));
      if (pCol < 0 || fCol < 0) continue;
      const nCol = head.findIndex((c) => /상품명|제품명|품목/.test(c));
      const prefix = String(fileName || '').replace(/\.[^.]+$/, '').split(/[_\s]/)[0].trim();
      const byModel = new Map();
      for (let r = hr + 1; r < rows.length; r++) {
        const row = rows[r] || [];
        const model = String(row[mCol] == null ? '' : row[mCol]).trim();
        if (!model) continue;
        if (!byModel.has(model)) {
          let name = nCol >= 0 ? String(row[nCol]).replace(/\s+/g, ' ').trim() : '';
          if (prefix && /[가-힣]/.test(prefix) && name && !name.includes(prefix) && !/^\[/.test(name)) name = `[${prefix}] ${name}`;
          byModel.set(model, { sheet: sh.name, row: r + 1, model, name, fees: {}, layout: '세로형' });
        }
        const p = periodOf(row[pCol]), f = feeOf(row[fCol]);
        if (p && f) byModel.get(model).fees[p] = f;
      }
      return [...byModel.values()];
    }
    return [];
  }

  return { load, find, listProducts, normModel, periodOf, feeOf };
})();
