// ★ 엑셀로 일괄 등록 (오른쪽 패널) — 등록 리스트 엑셀 + 모델명 폴더(대표썸네일·상세페이지)로 상품을 한 건씩 새로 등록한다.
//  - 진열상태 [숨김], 렌탈사 = 스마트렌탈(1020) 확인 후 의무/계약 36·48·60 렌탈료 등록
//  - 실제 등록은 관리자 탭 안의 bulk_admin.js 가 한다 (같은 사이트라 로그인 그대로)
//  - 순서: 1. 미리보기(읽기만) → 2. 1건만 시험 등록 → 3. 체크한 것 전체 등록 · 중지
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
  const fmt = (n) => Number(n).toLocaleString();
  const MAX_BYTES = 10 * 1024 * 1024;
  function log(msg, cls) {
    const t = new Date().toLocaleTimeString('ko-KR', { hour12: false });
    $('log').prepend(el('div', cls ? { class: cls } : {}, `[${t}] ${msg}`));
  }

  // ---------- 이미지 폴더 — 크롬 기본 "폴더 업로드" 창으로 고른다 (파일은 내 컴퓨터에서 읽기만, 어디에도 보내지 않음) ----------
  //  고른 폴더 안의 모든 파일을 { 모델폴더 이름: [File…] } 로 기억한다. 패널을 다시 열면 다시 골라야 한다.
  let dir = null;   // { name, folders: Map<폴더이름, File[]> }
  $('bulkDirPick').onclick = () => $('bulkDirFile').click();
  $('bulkDirFile').onchange = () => {
    const files = [...$('bulkDirFile').files];
    if (!files.length) return;
    const folders = new Map();
    let rootName = '';
    for (const f of files) {
      const parts = (f.webkitRelativePath || f.name).split('/');
      rootName = rootName || parts[0];
      if (parts.length < 3) continue;                       // 루트 바로 아래 파일(엑셀 등)은 빼고, 모델 폴더 안 파일만
      const key = parts[1];
      if (!folders.has(key)) folders.set(key, []);
      folders.get(key).push(f);
    }
    dir = { name: rootName, folders };
    $('bulkDirName').textContent = `📁 ${rootName} · 모델 폴더 ${folders.size}개`;
    $('bulkDirName').className = '';
    log(`이미지 폴더: ${rootName} (모델 폴더 ${folders.size}개, 파일 ${files.length}개)`, 'ok');
    plan = null; renderPlan();
  };
  async function dirReady() { return dir; }

  // ---------- 등록 리스트 엑셀 ----------
  let items = [];
  $('bulkXlPick').onclick = () => $('bulkXlFile').click();
  $('bulkXlFile').onchange = async () => {
    const f = $('bulkXlFile').files[0];
    if (!f) return;
    try {
      const buf = await f.arrayBuffer();
      // LG전자 등록리스트(관리주기 열 · 한 줄 = 렌탈사 줄)는 이 섹션에서 못 넣음 — 서비스타입(프리미엄/라이트플러스)마다 렌탈사 줄을 따로 만들어야 해서
      //  ★ LG전자 신규 등록 (TV·가전) 섹션으로 안내 (2026-12-01: 여기로 넣어 G052248 렌탈료가 섞여 들어간 일 있음)
      if (typeof XLSX !== 'undefined') {
        const wb = XLSX.read(buf, { type: 'array', sheetRows: 20 });
        const r = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
        if (r.some((row) => row.some((c) => /^관리주기/.test(String(c).replace(/\s+/g, ''))))) {
          $('bulkXlFile').value = ''; items = []; plan = null; renderPlan();
          $('bulkXlName').textContent = '없음';
          const m = `${f.name} 은 LG전자 등록 엑셀(관리주기 열)입니다. 이 섹션은 렌탈사 줄을 하나만 넣어서 프리미엄/라이트플러스가 섞입니다.\n위쪽 ★ LG전자 신규 등록 (TV·가전) 섹션의 [LG 엑셀]로 넣어 주세요.`;
          log(m.replace('\n', ' '), 'err'); alert(m);
          return;
        }
      }
      items = mergeOpts(TncExcel.listProducts(TncExcel.load(buf, f.name)));
      $('bulkXlName').textContent = `${f.name} · ${items.length}개 모델`;
      log(`등록 리스트: ${f.name} → ${items.length}개 모델`, items.length ? 'ok' : 'err');
      plan = null; renderPlan();
    } catch (e) { log('엑셀 읽기 실패: ' + e.message, 'err'); }
  };

  // 같은 모델명 + 옵션(스탠드/벽걸이 등) 줄을 한 상품으로 합침 → 렌탈사 줄 하나에 "의무36 / 계약36개월_스탠드" … 처럼 넣음 (2026-11-30)
  //  옵션이 없는 엑셀은 그대로 (한 줄 = 한 상품)
  function mergeOpts(list) {
    const out = [], by = new Map();
    for (const it of list) {
      if (!it.opt) { out.push(it); continue; }
      const k = TncExcel.normModel(it.model);
      if (!by.has(k)) { const m = { ...it, fees: {}, opts: [] }; delete m.opt; by.set(k, m); out.push(m); }
      by.get(k).opts.push({ opt: it.opt, fees: it.fees });
    }
    return out;
  }
  const rowsOf = (it) => it.opts
    ? it.opts.flatMap((o) => Object.keys(o.fees).map(Number).sort((a, b) => a - b).map((p) => ({ period: p, price: o.fees[p], opt: o.opt })))
    : Object.keys(it.fees).map(Number).sort((a, b) => a - b).map((p) => ({ period: p, price: it.fees[p] }));

  // ---------- 관리자 탭 ----------
  async function adminTab() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !/^https:\/\/devadmin\.tncrental\.co\.kr\/admin\/goods(_input)?\.php/.test(tab.url || '')) return null;
    return tab;
  }
  const sendTab = (tabId, msg) => new Promise((resolve, reject) => chrome.tabs.sendMessage(tabId, msg, (res) => {
    if (chrome.runtime.lastError) return reject(new Error('관리자 화면과 연결이 안 됩니다. 관리자 상품목록(goods.php) 화면을 새로고침(F5)한 뒤 다시 누르세요.'));
    resolve(res);
  }));

  // ---------- 상품명 정리 / 브랜드 / 분류 ----------
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // 렌탈사 엑셀의 짧은 브랜드 이름 → 사이트 승인 브랜드 이름 (2026-12-02 v0.11.5, 스마트렌탈 "[LG]" · "[삼성]")
  //  브랜드 찾기와 상품명 둘 다 이 이름으로 바꾼다 ("[LG] 트롬 세탁기" → 브랜드 LG전자, 상품명 "LG전자 트롬 세탁기")
  const BRAND_ALIAS = { 'LG': 'LG전자', '엘지': 'LG전자', 'LG전자': 'LG전자', '삼성': '삼성전자', 'SAMSUNG': '삼성전자', '삼성전자': '삼성전자' };
  const aliasBrand = (b) => BRAND_ALIAS[String(b).replace(/\s+/g, '').toUpperCase()] || BRAND_ALIAS[String(b).replace(/\s+/g, '')] || String(b).trim();
  const aliasName = (name) => String(name).replace(/^\s*\[([^\]]+)\]/, (m, b) => `[${aliasBrand(b)}]`);
  function cleanName(name, model) {
    let s = aliasName(String(name).replace(/\s+/g, ' ').trim());
    if ($('bulkClean').checked) {
      s = s.replace(/^\[([^\]]+)\]\s*/, '$1 ');                                  // [현대큐밍] → 현대큐밍
      s = s.replace(new RegExp('\\s*\\(\\s*' + esc(model) + '\\s*\\)\\s*$', 'i'), ''); // 끝의 (모델명) 빼기
      s = s.replace(/\s+/g, ' ').trim();
    }
    return s;
  }
  const brandOf = (name) => { const m = String(name).match(/^\s*\[([^\]]+)\]/); return aliasBrand((m ? m[1] : String(name).trim().split(/\s+/)[0] || '').trim()); };
  const normC = (s) => String(s).replace(/\s|&|\/|\+/g, '');
  // 상품명에 구분2 이름이 그대로 없을 때 쓰는 낱말 (예: "상냉장하냉동 2도어" → 냉장고)
  //  [낱말, 구분2 이름, (구분1 이름 — 같은 구분2 이름이 여러 구분1에 있을 때 고름)]
  const CATE_HINT = [[/자전거|킥보드|전동\s*스쿠터|전동\s*휠/, '레저/차량용품', '생활가전'], [/그램|노트북|갤럭시\s*북|Galaxy\s*Book|Elitebook|Probook/i, '노트북/아이패드'], [/모니터|무빙스타일|오디세이/i, '모니터'],
    [/밥솥/, '전기밥솥'], [/키친핏|\d\s*도어/, '냉장고'], [/로봇\s*청소|옴니|에코백스|로보락|드리미/i, '청소기'], [/덤벨/, '헬스기기'],
    [/체성분|체지방|혈압/, '의료기기'], [/환풍기/, '환기가전'], [/도어캠/, '도어락'], [/스탠드\s*믹서|믹서|블렌드|블렌더|푸드\s*프로세서|착즙|주스/, '고속블랜더'],
    [/리터로봇|고양이|애견|반려|유모차/, '펫케어'], [/에어\s*블레이드|핸드\s*드라이어/, '핸드드라이어'],
    [/스탠바이미|\bTV\b|올레드|OLED|QNED|나노셀/i, 'TV'], [/스타일러|에어드레서|의류\s*관리/, '의류관리기'], [/워시타워|워시콤보/, '세탁기+건조기'],
    [/식기세척/, '식기세척기'], [/인덕션|전기레인지|가스레인지/, '전기레인지'], [/로봇\s*청소|청소기|윈봇/, '청소기'], [/안마의자/, '안마의자'],
    [/런닝머신|트레드밀/, '런닝머신'], [/음식물/, '음식물처리기'], [/김치/, '김치냉장고'], [/냉난방/, '냉난방기'], [/냉동고/, '냉동고'], [/냉장|냉동|도어\s*\d+L|양문형/, '냉장고'], [/건조기/, '건조기'],
    [/세탁|통돌이|드럼/, '세탁기'], [/에어컨|벽걸이|스탠드형/, '에어컨'], [/제습/, '제습기'], [/가습/, '가습기'], [/공기청정/, '공기청정기'], [/정수기/, '냉온정수기']];
  // 상품명 안 구분2 이름보다 먼저 보는 낱말 (2026-11-30)
  //  · "세탁건조기"는 그냥 두면 구분2 "건조기"가 먼저 걸림 → 세탁가전 > 세탁기+건조기
  //  · 피아노 세트 상품명의 "의자"가 가구 > 의자로 걸림 → TV&디지털 > 디지털악기
  //  · 업소용 주방 (2026-11-30 v0.10.4, 현대유버스 대량등록):
  //    냉동 쇼케이스 → 주방가전 > 냉동고 / 쇼케이스·숙성고 → 주방가전 > 냉장고 (사이트 G042608 · G039678 기준)
  //    그리들·튀김기·부침기·구이기·그릴·기름정제기·진공포장기·식기소독장 → 주방가전 > 기타 ("스탠드형 그리들"이 에어컨으로 가던 것도 막음)
  //  · 가구: 소파 → 가구/인테리어 > 소파/의자/책상 (안마·마사지 소파는 빼고, 장수돌침대 소파가 침대로 가던 것 막음)
  //    식탁 → 가구/인테리어 > 식탁 (식탁 세트의 "(의자4)"가 의자로 가던 것 막음)
  const CATE_FIRST = [[/세탁\s*건조기|올인원\s*세탁|세탁기\s*건조기|워시\s*콤보/, '세탁기+건조기', '세탁가전'], [/피아노|디지털\s*악기|신디사이저/, '디지털악기', 'TV&디지털'],
    [/냉동\s*쇼케이스|쇼케이스\s*\(?\s*냉동/, '냉동고', '주방가전'], [/쇼케이스|숙성고/, '냉장고', '주방가전'],
    [/그리들|튀김기|부침기|구이기|가스\s*그릴|기름\s*정제기|진공\s*포장기|식기\s*소독/, '기타', '주방가전'],
    [/^(?!.*(안마|마사지)).*소파/, '소파/의자/책상', '가구/인테리어'], [/식탁/, '식탁', '가구/인테리어']];
  function cateOf(name, cats) {
    for (const [re, c2n, c1n] of CATE_FIRST) {
      if (!re.test(name)) continue;
      const same = cats.filter((c) => normC(c.c2n) === normC(c2n));
      const hit = same.find((c) => normC(c.c1n) === normC(c1n)) || same[0];
      if (hit) return hit;
    }
    const n = normC(name);
    let best = null;
    for (const c of cats) {
      const k = normC(c.c2n);
      if (k.length < 2 || /기타/.test(k) || !n.includes(k)) continue;
      if (!best || k.length > normC(best.c2n).length) best = c;
    }
    if (best) return best;
    const hint = CATE_HINT.find(([re]) => re.test(name));
    const same = hint ? cats.filter((c) => normC(c.c2n) === normC(hint[1])) : [];
    const byHint = (hint && hint[2] && same.find((c) => normC(c.c1n) === normC(hint[2]))) || same[0] || null;
    if (byHint) return byHint;
    // 그래도 못 찾으면 최상위 "기타" 아래 2차 "기타"(CA0374, 2026-11-25 추가)에 넣음 — 주방가전 > 기타 와 헷갈리지 않게 1차 이름까지 확인
    return cats.find((c) => normC(c.c1n) === '기타' && normC(c.c2n) === '기타') || null;
  }

  // ---------- 폴더에서 모델 파일 찾기 ----------
  const nm = (s) => TncExcel.normModel(s);
  async function filesOf(root, model) {
    // 폴더 이름 = 모델명, 또는 "모델명_상품명" (예: HQMA50K40F_네스트라 매트리스 노바 (K))
    const keys = [...root.folders.keys()];
    // 폴더 이름이 모델명과 글자 그대로 같으면 그 폴더 먼저 (2026-11-30 v0.10.3)
    //  nm()은 영문·숫자만 남겨서 "제니 5인용 코너형 소파" · "몬스터 5인용 코너형 소파"(→ 5), "CWSM-630F_내부스텐" · "CWSM-630F_올스텐"(→ CWSM630F)이 같아짐
    const sp = (s) => String(s).replace(/\s+/g, ' ').trim();
    const key = keys.find((k) => sp(k) === sp(model)) || keys.find((k) => sp(k).toUpperCase() === sp(model).toUpperCase())
      || keys.find((k) => nm(k) === nm(model)) || keys.find((k) => nm(k.split(/[_\s]/)[0]) === nm(model));
    if (!key) return null;
    const files = [...root.folders.get(key)].sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true }));
    const byName = new Map(files.map((f) => [f.name, f]));
    const names = files.map((f) => f.name);
    const thumbs = names.filter((f) => /^대표썸네일_/.test(f));
    // 600 썸네일 우선 (…_600.png / …_600x600.png), 없으면 원본이 아닌 것 → 첫 번째
    const is600 = (f) => /_600(x600)?\.(png|jpe?g)$/i.test(f);
    const thumb = thumbs.find(is600) || thumbs.find((f) => !/원본/.test(f)) || thumbs[0] || '';
    // 상세이미지 #1~#4 = 대표썸네일 다음 2·3·4·5번째 (대표가 600이면 600끼리, 원본 제외). 없는 칸은 빈칸, #5는 항상 빈칸 (2026-11-30)
    const pool = thumb && is600(thumb) ? thumbs.filter(is600) : thumbs.filter((f) => !/원본/.test(f));
    const extras = pool.filter((f) => f !== thumb).slice(0, 4);
    const details = names.filter((f) => /^상세(페이지)?_/.test(f) && /\.(jpe?g|png|gif|webp|bmp)$/i.test(f));
    return { byName, dirName: key, thumb, extras, details };
  }

  // ---------- 색상 스와치 (TNC 상품등록 도우미 ⑤ [썸네일 기준 추출]을 일괄 등록용으로, 2026-11-30) ----------
  //  색 이름 = 상품명 안의 색 낱말(예: "… 15A 크림베이지 전기자전거" → 크림베이지)
  //  색 코드 = 대표썸네일에서 배경(흰색·투명)을 뺀 픽셀 중, 그 색 이름 계열(검정/흰색/밝은색/회색/유채색)에 맞는 가장 많은 색
  //   · 도우미의 "좌우 가장자리 몸체 색"은 가전용이라 자전거(양 끝 = 검은 타이어)에서 크림베이지가 검정으로 나와서 이름 계열로 고름
  //   · 이름 계열을 모르거나 맞는 픽셀이 없으면 도우미와 같은 좌우 가장자리 몸체 색
  const COLOR_WORD = /블랙|검정|차콜|화이트|흰색|베이지|크림|아이보리|샴페인|그레이|그라파이트|실버|메탈|네이비|블루|하늘|그린|민트|카키|레드|와인|버건디|핑크|로즈|브라운|우드|골드|옐로우|오렌지|퍼플|라벤더|플럼/;
  const FAMS = [[/블랙|검정|차콜/, 'black'], [/베이지|크림|아이보리|샴페인/, 'light'], [/화이트|흰색/, 'white'], [/그레이|그라파이트|실버|메탈/, 'gray'], [COLOR_WORD, 'color']];
  function colorNameOf(name) {
    const toks = String(name).replace(/[()[\]]/g, ' ').split(/\s+/).filter((t) => COLOR_WORD.test(t) && !/전기자전거/.test(t));
    return toks.length ? toks[toks.length - 1].replace(/[,:]/g, '/') : '';
  }
  function inFam(fam, r, g, b) {
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), lum = 0.299 * r + 0.587 * g + 0.114 * b, sat = mx - mn;
    if (fam === 'black') return lum < 80 && sat < 40;
    if (fam === 'white') return lum >= 205 && sat < 30;
    if (fam === 'light') return lum >= 150 && sat < 60;
    if (fam === 'gray') return lum >= 80 && lum < 215 && sat < 25;
    if (fam === 'color') return sat >= 40;
    return true;
  }
  async function swatchOf(file, colorName) {
    const bmp = await createImageBitmap(file);
    const W = 200, H = Math.max(1, Math.round(bmp.height * W / bmp.width));
    const c = new OffscreenCanvas(W, H);
    const ctx = c.getContext('2d');
    ctx.drawImage(bmp, 0, 0, W, H);
    const d = ctx.getImageData(0, 0, W, H).data;
    const isBg = (k) => d[k + 3] < 128 || (d[k] > 245 && d[k + 1] > 245 && d[k + 2] > 245);
    const pick = (test) => {
      const buckets = new Map();
      for (let k = 0; k < d.length; k += 4) {
        if (d[k + 3] < 200 || isBg(k) || !test(k)) continue;
        const key = (d[k] >> 4) + ',' + (d[k + 1] >> 4) + ',' + (d[k + 2] >> 4);
        const b = buckets.get(key) || { n: 0, r: 0, g: 0, b: 0 };
        b.n++; b.r += d[k]; b.g += d[k + 1]; b.b += d[k + 2];
        buckets.set(key, b);
      }
      const best = [...buckets.values()].sort((a, b) => b.n - a.n)[0];
      if (!best) return '';
      const hx = (v) => Math.round(v / best.n).toString(16).padStart(2, '0');
      return '#' + hx(best.r) + hx(best.g) + hx(best.b);
    };
    const fam = (FAMS.find(([re]) => re.test(colorName)) || [])[1];
    if (fam) { const hex = pick((k) => inFam(fam, d[k], d[k + 1], d[k + 2])); if (hex) return { hex, how: '색 이름 계열' }; }
    // 도우미와 같은 좌우 가장자리 몸체 색 (폭 4~18%, 높이 30~90%)
    let minX = W, minY = H, maxX = -1, maxY = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (isBg((y * W + x) * 4)) continue;
      if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
    if (maxX < 0) return { hex: '', how: '' };
    const bw = maxX - minX, bh = maxY - minY;
    const inEdge = (k) => { const i = k / 4, x = i % W, y = (i / W) | 0;
      return y >= minY + bh * 0.3 && y <= maxY - bh * 0.1 && ((x >= minX + bw * 0.04 && x <= minX + bw * 0.18) || (x >= maxX - bw * 0.18 && x <= maxX - bw * 0.04)); };
    return { hex: pick(inEdge), how: '좌우 몸체' };
  }

  // ---------- 1. 미리보기 ----------
  let plan = null, stop = false, busy = false;
  const ST = { ok: '등록 대상', addrow: '이미 있음 → 렌탈료만 넣기', same: '이미 같은 렌탈료 (그대로 둠)', added: '✓ 렌탈료 넣음', addfail: '✗ 렌탈료 넣기 실패', dup: '이미 있음(건너뜀)', nofolder: '폴더 없음', nothumb: '대표썸네일 없음', nocate: '분류 못 찾음', nobrand: '브랜드 없음', nofee: '렌탈료 없음',
    done: '✓ 등록 완료', fail: '✗ 실패', skip: '건너뜀', work: '… 등록 중' };
  async function preview() {
    if (!items.length) return alert('먼저 등록 리스트 엑셀을 고르세요.');
    const root = await dirReady();
    if (!root) return alert('이미지 폴더를 고르지 않았습니다.\n[이미지 폴더] → D:\\11월\\이미지 로 가서 20261118 폴더를 한 번만 클릭 → [업로드] → 확인창에서 [업로드] 를 누르세요.\n(내 컴퓨터에서 읽기만 하고 어디에도 보내지 않습니다)');
    const tab = await adminTab();
    if (!tab) return alert('관리자 상품목록(goods.php) 또는 상품등록 화면을 띄운 탭에서 눌러 주세요.');
    // (0.12.2) 렌탈사 칸에 이름을 넣어도 됨 (예: LG헬로) → 사이트 렌탈사 목록에서 코드로 바꿈
    if (!/^\d+$/.test($('bulkRental').value.trim())) {
      const nm = $('bulkRental').value.trim();
      const f = await sendTab(tab.id, { type: 'tnc-bulk-rental-find', name: nm });
      const list = (f && f.list) || [];
      if (list.length !== 1) return alert(list.length ? `"${nm}" 이름의 렌탈사가 여러 개입니다:\n${list.map((x) => x.code + ' ' + x.name).join('\n')}\n렌탈사 코드 칸에 숫자 코드를 넣어 주세요.` : `"${nm}" 렌탈사를 사이트 렌탈사 목록에서 찾지 못했습니다.`);
      $('bulkRental').value = list[0].code;
      log(`렌탈사 "${nm}" → ${list[0].name} (${list[0].code})`);
      if (/헬로/.test(list[0].name)) { try { localStorage.setItem('tncHelloCode', list[0].code); } catch (e) { /* 무시 */ } }
      if (/나비엔/.test(list[0].name)) { try { localStorage.setItem('tncNavienCode', list[0].code); } catch (e) { /* 무시 */ } }
      autoCard();
    }
    const rentalCode = $('bulkRental').value.trim();
    log(`미리보기: ${items.length}개 모델 확인 중… (사이트에서 중복·브랜드·분류 읽기)`);
    const brands = [...new Set(items.map((x) => brandOf(x.name)).filter(Boolean))];
    // 제휴카드: 0 = 없음 / site = 등록할 렌탈사 기본값 / 숫자 = 그 렌탈사(예: 1010 현대큐밍)의 제휴카드 금액
    //          fix:금액 = 정한 금액 그대로 (예: 이니렌탈은 관리자 제휴카드 목록(card.php)에 없어서 25,000원 고정, 2026-11-25)
    const cardSel = $('bulkCard').value;
    const fixCard = /^fix:(\d+)$/.test(cardSel) ? Number(cardSel.slice(4)) : null;
    // name:렌탈사이름 = 코드를 몰라도 사이트 렌탈사 목록에서 이름으로 찾아 그 렌탈사 제휴카드 금액을 받음 (0.12.2, 예: LG헬로비젼)
    const cardName = /^name:/.test(cardSel) ? cardSel.slice(5) : '';
    const cardBrand = fixCard != null || cardName ? '' : cardSel === 'site' ? rentalCode : /^\d+$/.test(cardSel) && cardSel !== '0' ? cardSel : '';
    const cardLabel = $('bulkCard').selectedOptions[0].text.replace(/\s*\(.*$/, '');
    const info = await sendTab(tab.id, { type: 'tnc-bulk-prepare', req: { rentalCode, cardBrand, cardName, brands, models: items.map((x) => x.model) } });
    if (!info || !info.ok) throw new Error(info ? info.error : '응답 없음');
    if (cardName && info.cardCode && /헬로/.test(cardName)) { try { localStorage.setItem('tncHelloCode', info.cardCode); } catch (e) { /* 무시 */ } }
    if (cardName && info.cardCode && /나비엔/.test(cardName)) { try { localStorage.setItem('tncNavienCode', info.cardCode); } catch (e) { /* 무시 */ } }
    if (cardName && !info.cardCode) return alert(`제휴카드: "${cardName.split('|')[0]}" 렌탈사를 사이트 렌탈사 목록에서 찾지 못했습니다.`);
    if (!/스마트렌탈|이니렌탈|유버스|UBUS|청호|LG전자|헬로|나비엔/i.test(info.rentalName)) {
      if (!confirm(`렌탈사 코드 ${rentalCode} 의 이름이 "${info.rentalName || '없음'}" 입니다. 스마트렌탈·이니렌탈·현대유버스·청호나이스·LG전자구독·LG헬로비젼·경동나비엔이 아닙니다.\n그래도 계속할까요?`)) return;
    }
    const card = fixCard != null ? fixCard : cardBrand || cardName ? info.card : 0;
    if ((cardBrand || cardName) && !card && !confirm(`${cardLabel} 금액을 사이트에서 받지 못했습니다 (0원).\n제휴카드 0원으로 계속할까요?`)) return;
    // 승인 브랜드가 없으면 상품명 맨 앞 [브랜드]를 사이트 rental.php 에 신규 등록(승인)한 뒤 계속 (0.12.4)
    //  · 상품명에 [ ] 가 있는 브랜드만 (모델명이 첫 낱말로 잡힌 경우 등은 만들지 않음) · 등록 전에 이름 목록을 확인받음
    const missB = [...new Set(items.filter((it) => /^\s*\[[^\]]+\]/.test(String(it.name)) && !info.brands[brandOf(it.name)]).map((it) => brandOf(it.name)))];
    if (missB.length && confirm(`승인 브랜드가 없는 ${missB.length}곳을 관리자 > 브랜드(rental.php)에 새로 등록(승인)합니다.\n\n${missB.join(', ')}\n\n등록할까요? (취소하면 "브랜드 없음"으로 표시만 합니다)`)) {
      const br = await sendTab(tab.id, { type: 'tnc-bulk-brand-add', names: missB });
      if (!br || !br.ok) alert('브랜드 등록 실패: ' + (br ? br.error : '응답 없음'));
      else {
        const bad = [];
        for (const b of missB) { const x = br.result[b]; if (x && x.ok) info.brands[b] = { name: b }; else bad.push(`${b}: ${x ? x.error : '응답 없음'}`); }
        if (bad.length) alert('브랜드 등록이 안 된 곳:\n' + bad.join('\n'));
        else { const again = await sendTab(tab.id, { type: 'tnc-bulk-prepare', req: { rentalCode, cardBrand, cardName, brands, models: items.map((x) => x.model) } }); if (again && again.ok) info.brands = again.brands; }
      }
    }
    const rows = [];
    for (const it of items) {
      const r = { ...it, name2: cleanName(it.name, it.model), brandName: brandOf(it.name), status: 'ok', note: '', check: true };
      r.brand = info.brands[r.brandName] || null;
      r.cate = cateOf(r.name2 || it.name, info.cats);
      r.rows = rowsOf(it);
      r.files = await filesOf(root, it.model);
      const dup = info.dup[it.model] || [];
      // 이미 같은 모델 상품이 있으면 새로 만들지 않고 그 상품에 렌탈사 줄(렌탈료)만 넣는다 (매칭하지 않는 렌탈사 상품은 실행 때 건너뜀)
      if (dup.length) { r.status = r.rows.length ? 'addrow' : 'nofee'; r.dupCodes = dup.map((x) => x.code); r.note = '같은 모델 상품 ' + dup.map((x) => x.code).join(', ') + ' 에 렌탈사 줄 넣기'; }
      else if (!r.files) r.status = 'nofolder';
      else if (!r.files.thumb) r.status = 'nothumb';
      else if (!r.brand) { r.status = 'nobrand'; r.note = `"${r.brandName}" 승인 브랜드 없음`; }
      else if (!r.cate) r.status = 'nocate';
      else if (!r.rows.length) r.status = 'nofee';
      r.check = r.status === 'ok' || r.status === 'addrow';
      // 색상 스와치: 새로 등록할 상품만, 대표썸네일 기준
      r.swatch = null;
      if ($('bulkSwatch').checked && r.status === 'ok') {
        const cn = colorNameOf(r.name2 || it.name);
        if (!cn) r.swatchNote = '색 이름 없음 → 스와치 안 넣음';
        else {
          try { const s = await swatchOf(r.files.byName.get(r.files.thumb), cn); if (s.hex) r.swatch = { name: cn, hex: s.hex, how: s.how }; else r.swatchNote = '색을 읽지 못함'; }
          catch (e) { r.swatchNote = '썸네일을 열지 못함'; }
        }
      }
      rows.push(r);
    }
    // 이미 있는 상품: 렌탈사 줄이 넣을 값과 이미 같으면 "이미 같은 렌탈료 (그대로 둠)" · 체크 뺌 (저장할 필요 없음)
    const addrows = rows.filter((r) => r.status === 'addrow');
    if (addrows.length) log(`이미 있는 상품 ${addrows.length}개: 지금 렌탈료와 비교 중…`);
    for (const r of addrows) {
      try {
        const sc = await sendTab(tab.id, { type: 'tnc-bulk-samecheck', job: { model: r.model, codes: r.dupCodes, rental: { code: rentalCode, card, rows: r.rows } } });
        if (sc && sc.ok && sc.same) { r.status = 'same'; r.check = false; r.note = `${r.dupCodes.join(', ')} 렌탈사 줄이 이미 같은 값`; }
        else if (sc && sc.ok && sc.items.some((x) => x.has)) r.note = r.note.replace('렌탈사 줄 넣기', '렌탈사 줄 렌탈료 고치기');
      } catch (e) { /* 비교 실패 → 그대로 렌탈료 넣기 대상 (실행 때 같으면 저장 안 함) */ }
    }
    plan = { rows, rentalCode, rentalName: info.rentalName, card, cardLabel: cardBrand || cardName || fixCard != null ? cardLabel : '' };
    renderPlan();
    const n = rows.filter((r) => r.status === 'ok').length, na = rows.filter((r) => r.status === 'addrow').length, ns = rows.filter((r) => r.status === 'same').length;
    log(`미리보기 끝: 새로 등록 ${n}개 · 이미 있음 → 렌탈료만 넣기 ${na}개 · 이미 같은 렌탈료(그대로) ${ns}개 / 전체 ${rows.length}개 · 렌탈사 ${info.rentalName}(${rentalCode}) · 제휴카드 ${fmt(card)}원`, 'ok');
  }

  function renderPlan() {
    const box = $('bulkPlan');
    box.textContent = '';
    if (!plan) return;
    box.append(el('div', { class: 'grp' }, `렌탈사 `, el('b', {}, `${plan.rentalName} (${plan.rentalCode})`), ` · 제휴카드 ${plan.cardLabel ? plan.cardLabel + ' ' : ''}${fmt(plan.card)}원 · 진열상태 `, el('b', {}, '숨김')));
    const all = el('input', { type: 'checkbox' });
    const canChk = (r) => ['ok', 'fail', 'addrow', 'addfail'].includes(r.status);
    all.checked = plan.rows.every((r) => r.check || !canChk(r));
    all.onchange = () => { plan.rows.forEach((r) => { if (canChk(r)) r.check = all.checked; }); renderPlan(); };
    const t = el('table', {}, el('tr', {}, el('th', {}, all), el('th', {}, '모델 / 상품명'), el('th', {}, '분류 · 브랜드'), el('th', {}, '렌탈료'), el('th', {}, '이미지'), el('th', {}, '상태')));
    plan.rows.forEach((r) => {
      const c = el('input', { type: 'checkbox' });
      c.checked = r.check; c.disabled = !canChk(r);
      c.onchange = () => { r.check = c.checked; };
      const cls = r.status === 'done' || r.status === 'added' ? 'ok' : /fail|nofolder|nothumb|nocate|nobrand|nofee/.test(r.status) ? 'warn' : '';
      r.tr = el('tr', {},
        el('td', {}, c),
        el('td', {}, el('b', {}, r.model), el('br'), r.name2),
        el('td', {}, r.cate ? `${r.cate.c1n} > ${r.cate.c2n}` : '—', el('br'), r.brand ? `${r.brand.name}` : r.brandName),
        el('td', {}, r.rows.map((x) => `${x.period}개월${x.opt ? '_' + x.opt : ''} ${fmt(x.price)}`).join('\n')),
        el('td', {}, r.files ? `${r.files.thumb || '썸네일 없음'}\n상세이미지 #1~#4: ${r.files.extras.length}장\n상세페이지 ${r.files.details.length}장` : '폴더 없음',
          r.swatch ? el('div', {}, el('span', { style: `display:inline-block;width:14px;height:14px;border-radius:50%;border:1px solid #999;vertical-align:middle;background:${r.swatch.hex}` }), ` ${r.swatch.name}:${r.swatch.hex}`)
            : r.swatchNote ? el('div', { class: 'muted' }, '스와치: ' + r.swatchNote) : ''),
        el('td', { class: cls }, (ST[r.status] || r.status) + (r.code ? ` ${r.code}` : '') + (r.note ? `\n${r.note}` : '')));
      r.tr.querySelectorAll('td').forEach((td) => { td.style.whiteSpace = 'pre-line'; });
      t.append(r.tr);
    });
    box.append(t);
  }

  // ---------- 이미지 → dataURL (10MB 넘는 상세는 JPG로 줄임) ----------
  const toDataUrl = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
  async function shrink(file) {
    if (/\.(jpe?g|png|gif|bmp)$/i.test(file.name) && file.size <= MAX_BYTES) return file;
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
  async function buildJob(r) {
    const thumbFile = r.files.byName.get(r.files.thumb);
    const details = [];   // 상세페이지는 run()에서 한 장씩 따로 올림 (detailUrls)
    // 상세이미지 #1~#4 (대표썸네일 2~5번째)
    const images = [];
    for (const n of r.files.extras || []) { const f = r.files.byName.get(n); images.push({ name: f.name, dataUrl: await toDataUrl(f) }); }
    return {
      model: r.model, name: r.name2, brand: r.brand, cate: r.cate,
      keyword: $('bulkKeyword').checked ? r.model : null,
      thumb: { name: thumbFile.name, dataUrl: await toDataUrl(thumbFile) }, details, images,
      colors: r.swatch ? `${r.swatch.name}:${r.swatch.hex}` : null,
      rental: { code: plan.rentalCode, card: plan.card, rows: r.rows },
    };
  }

  // ---------- 2. 시험 등록 / 3. 전체 등록 ----------
  const lock = (on) => { busy = on; ['bulkPrev', 'bulkTest', 'bulkAll'].forEach((id) => { $(id).disabled = on; }); $('bulkStop').disabled = !on; };
  async function run(mode) {
    if (busy) return;
    if (!plan) return alert('먼저 [1. 미리보기]를 누르세요.');
    const todo = plan.rows.filter((r) => r.check && ['ok', 'fail', 'addrow', 'addfail'].includes(r.status));
    if (!todo.length) return alert('체크된 등록 대상이 없습니다.');
    const list = mode === 'test' ? todo.slice(0, 1) : todo;
    const tab = await adminTab();
    if (!tab) return alert('관리자 상품목록(goods.php) 화면을 띄운 탭에서 눌러 주세요.');
    const head = `렌탈사 ${plan.rentalName}(${plan.rentalCode}) · 제휴카드 ${fmt(plan.card)}원 · 진열상태 [숨김]`;
    const msg = mode === 'test'
      ? `1건만 시험합니다.\n\n${list[0].model}  ${list[0].name2}\n${list[0].dupCodes ? `이미 있는 상품(${list[0].dupCodes.join(', ')})에 렌탈사 줄(렌탈료)만 넣습니다.` : '새 상품을 만듭니다.'}\n${head}\n\n진행할까요?`
      : `체크한 ${list.length}건을 처리합니다.\n· 새 상품 등록 ${list.filter((r) => !r.dupCodes).length}건\n· 이미 있는 상품에 렌탈료만 넣기 ${list.filter((r) => r.dupCodes).length}건\n${head}\n\n실제 사이트 데이터가 바뀝니다. 진행할까요?`;
    if (!confirm(msg)) return;
    stop = false; lock(true);
    let ok = 0, fail = 0, skip = 0;
    try {
      for (const r of list) {
        if (stop) { log('중지했습니다.', 'err'); break; }
        const isAdd = !!r.dupCodes;
        r.status = 'work'; r.note = ''; renderPlan();
        if (isAdd) {   // 이미 있는 상품 → 렌탈사 줄(렌탈료)만 넣기
          try {
            log(`${r.model} 이미 있는 상품(${r.dupCodes.join(', ')})에 렌탈료 넣는 중…`);
            const res = await sendTab(tab.id, { type: 'tnc-bulk-addrow', job: { model: r.model, codes: r.dupCodes, rental: { code: plan.rentalCode, card: plan.card, rows: r.rows } } });
            if (res && res.ok && res.same) { r.status = 'same'; r.code = ''; r.note = res.code; r.check = false; skip++; log(`· ${r.model} 이미 같은 렌탈료 → 저장 안 함 (${res.code})`); }
            else if (res && res.ok) { r.status = 'added'; r.code = res.code; r.check = false; ok++; log(`✓ ${r.model} → ${res.code} (${(res.steps || []).join(' · ')})`, 'ok'); }
            else if (res && res.skip) { r.status = 'skip'; r.note = res.error; r.check = false; skip++; log(`· ${r.model} 건너뜀: ${res.error}`); }
            else { r.status = 'addfail'; r.note = res ? res.error : '응답 없음'; fail++; log(`✗ ${r.model} ${r.note}`, 'err'); }
          } catch (e) { r.status = 'addfail'; r.note = e.message; fail++; log(`✗ ${r.model} ${e.message}`, 'err'); }
          renderPlan();
          continue;
        }
        try {
          log(`${r.model} 이미지 읽는 중…`);
          const job = await buildJob(r);
          // 상세페이지: 한 장씩 줄여서(10MB 이하) 관리자 탭으로 보내 에디터에 업로드 → 주소만 모음
          //  (전에는 한 번에 보내서 큰 GIF 가 많은 LG 상세(모델당 수백 MB)는 크롬 메시지 64MB 한도를 넘었음)
          job.detailUrls = [];
          for (const [i, n] of r.files.details.entries()) {
            if (stop) throw new Error('중지 (상세 업로드 중)');
            const f = await shrink(r.files.byName.get(n));
            const up = await sendTab(tab.id, { type: 'tnc-bulk-upload', file: { name: f.name, dataUrl: await toDataUrl(f) } });
            if (!up || !up.ok) throw new Error(up ? up.error : `${n}: 업로드 응답 없음`);
            job.detailUrls.push({ url: up.url, name: f.name });
            if ((i + 1) % 10 === 0) log(`${r.model} 상세 ${i + 1}/${r.files.details.length}장 업로드`);
          }
          log(`${r.model} 등록 중… (썸네일 1 · 상세이미지 ${job.images.length}장 · 상세페이지 ${job.detailUrls.length}장)`);
          const res = await sendTab(tab.id, { type: 'tnc-bulk-register', job });
          if (res && res.ok) { r.status = 'done'; r.code = res.code; r.check = false; ok++; log(`✓ ${r.model} → ${res.code} (${(res.steps || []).join(' · ')})`, 'ok'); }
          else if (res && res.skip) { r.status = 'skip'; r.note = res.error; r.check = false; skip++; log(`· ${r.model} 건너뜀: ${res.error}`); }
          else { r.status = 'fail'; r.code = res && res.code; r.note = res ? res.error : '응답 없음'; fail++; log(`✗ ${r.model} ${r.code || ''} ${r.note}`, 'err'); }
        } catch (e) { r.status = 'fail'; r.note = e.message; fail++; log(`✗ ${r.model} ${e.message}`, 'err'); }
        renderPlan();
      }
    } finally { lock(false); }
    log(`${mode === 'test' ? '시험 등록' : '전체 등록'} 끝: 완료 ${ok} · 실패 ${fail} · 건너뜀 ${skip}` + (mode === 'test' && ok ? ' → 관리자에서 그 상품을 열어 확인한 뒤 [3. 체크한 것 전체 등록]' : ''), fail ? 'err' : 'ok');
  }

  $('bulkPrev').onclick = async () => { lock(true); try { await preview(); } catch (e) { log('미리보기 실패: ' + e.message, 'err'); } finally { lock(false); } };
  $('bulkTest').onclick = () => run('test');
  $('bulkAll').onclick = () => run('all');
  $('bulkStop').onclick = () => { stop = true; log('중지하는 중… (지금 등록 중인 건은 끝까지 처리합니다)'); };
  $('bulkStop').disabled = true;
  // 렌탈사 코드에 맞춰 제휴카드를 자동으로 바꿔 줌
  //  1029(이니렌탈) → "이니렌탈 25,000원 (고정)" (이니렌탈은 card.php 제휴카드 목록에 없음)
  //  1011(현대유버스·현대UBUS) → "현대유버스 제휴카드 (사이트에서 받음)" (2026-11-30)
  //  1012(청호나이스) → "청호나이스 제휴카드 (사이트에서 받음)" (2026-12-01)
  //  1002(LG전자구독) → "LG전자 제휴카드 (사이트에서 받음)" (2026-12-01)
  const AUTO_CARD = { 1029: 'fix:25000', 1011: '1011', 1012: '1012', 1002: '1002' };
  //  LG헬로(비젼) → "LG헬로비젼 제휴카드 (이름으로 찾음)" (2026-12-03) · 코드를 몰라도 렌탈사 칸에 'LG헬로'라고 써도 됨
  const autoCard = () => {
    const raw = $('bulkRental').value.trim();
    let v = AUTO_CARD[raw];
    if (!v && /헬로/.test(raw)) v = 'name:LG헬로비젼';
    if (!v && raw && raw === localStorage.getItem('tncHelloCode')) v = 'name:LG헬로비젼';
    //  경동나비엔 → "경동나비엔 제휴카드 (이름으로 찾음)" (2026-12-04) · 렌탈사 칸에 '나비엔'·'경동' 이라고 써도 됨
    if (!v && /나비엔|경동/.test(raw)) v = 'name:경동나비엔|나비엔';
    if (!v && raw && raw === localStorage.getItem('tncNavienCode')) v = 'name:경동나비엔|나비엔';
    if (v && $('bulkCard').value !== v) $('bulkCard').value = v;
  };
  $('bulkRental').addEventListener('input', autoCard);
  autoCard();
})();
