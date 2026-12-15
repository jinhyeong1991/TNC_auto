// ★ 보람상조피플 전용 등록 (오른쪽 패널) — 2026-12-02 v0.12.0
//  A. 사이트에서 받기: https://borampp.ubus.co.kr 1·2·3구좌 상품을 읽어
//     구좌\모델명\대표썸네일_01_600.jpg (600×600 · 오른쪽 위 보람상조피플 로고 · TNC 썸네일 그리드)
//     구좌\모델명\원본\대표썸네일_원본.* · 구좌\모델명\상세페이지_NN 으로 저장 + 구좌별 등록리스트 엑셀 3개
//  B. 등록: 등록리스트 엑셀 + 이미지 폴더 → 구좌마다 다른 렌탈료로 새 상품 (관리자 탭의 boram_admin.js 가 저장)
//     상품명 "[보람상조피플] 상품명 (N구좌 / 올인원598)" · 네이버쇼핑 숨김 · 강조문구 N구좌(1 파랑/2 빨강/3 초록)
//     렌탈사 보람상조피플(1065) 의무 200회차 / 계약 S598 N형 · 제휴카드 25,000 · 추가안내정보 구좌별
(() => {
  const $ = (id) => document.getElementById(id);
  if (!$('bpSec')) return;
  const el = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else if (k.startsWith('on')) e[k] = v; else e.setAttribute(k, v); }
    kids.flat().forEach((c) => e.append(c instanceof Node ? c : document.createTextNode(String(c))));
    return e;
  };
  const fmt = (n) => Number(n || 0).toLocaleString();
  const log = (msg, cls) => { const t = new Date().toLocaleTimeString('ko-KR', { hour12: false }); $('log').prepend(el('div', cls ? { class: cls } : {}, `[${t}] ${msg}`)); };
  const SITE = 'https://borampp.ubus.co.kr';
  const LOGO = chrome.runtime.getURL('icons/boram_logo.png');
  const COLOR = { 1: ['blue', '파랑'], 2: ['red', '빨강'], 3: ['green', '초록'] };
  const CARD = 25000;
  const num = (s) => parseInt(String(s || '').replace(/[^\d]/g, ''), 10) || 0;
  const safe = (s) => String(s).replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 80) || '이름없음';

  // ---------- 원본 상품명 → 상품명 · 모델명 ----------
  //  "[보람피플] (1구좌) 삼성 김치플러스 뚜껑형 221L(그레이지) RP22C3111EG" → 삼성전자 김치플러스 뚜껑형 221L(그레이지) / RP22C3111EG
  //  "[레이윙] 디스커버리 F14E 전기자전거 18A (팬텀블랙) F14E18 / 팬텀블랙" → 레이윙 디스커버리 … / F14E18_팬텀블랙
  //  "[닥터커피] 닥터커피 F11 F11" → 닥터커피 F11 / F11 (끝에 같은 말이 한 번 더 붙은 것)
  const isModel = (t) => /^[A-Za-z0-9][A-Za-z0-9\-+_./]{2,}$/.test(t) && /\d/.test(t) && /[A-Za-z]/.test(t) && !/^\d+(\.\d+)?(kg|KG|L|W|A|V|cm|mm)$/.test(t);
  const OVERRIDE = [['토니 4인 세라믹 식탁 1400 벤치형 세트 (의자2+벤치)', '토니 1400 세라믹 식탁 SET'], ['마인 6인 포세린 벤치형 식탁 1800 세트 (의자3+벤치1)', '마인 6인 1800 식탁 벤치형 SET'],
    ['파우제 M6 싱글 (베이지)', 'M6싱글_베이지'], ['파우제 M6 싱글 (브라운)', 'M6싱글_브라운'], ['아토 세라믹 4인 세라믹 식탁 원형 세트 (의자4)', '아토식탁+의자4개'], ['아토 세라믹 2인 세라믹 식탁 원형 세트 (의자2)', '아토식탁+의자2개']];
  const WHOLE = [['리터로봇4 블랙', '리터로봇4 블랙'], ['리터로봇4 화이트', '리터로봇4 화이트'], ['S8 PRO plus+H60', 'S8 PRO plus+H60']];
  function brandify(s) {
    let b = s.replace(/^\[([^\]]+)\]\s*(.*)$/, (m, br, rest) => `${br} ${rest.replace(new RegExp('^' + br.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*'), '')}`);
    b = b.replace(/^삼성\s/, '삼성전자 ').replace(/^LG\s/, 'LG전자 ');
    return b.replace(/\s+/g, ' ').trim();
  }
  function splitName(name) {
    const n = String(name).replace(/^\[보람피플\]\s*\(\d구좌\)\s*/, '').replace(/\s+/g, ' ').trim();
    for (const [k, m] of OVERRIDE) if (n.includes(k)) return { clean: n, base: brandify(n.slice(0, n.indexOf(k) + k.length)), model: m };
    for (const [k, m] of WHOLE) if (n.includes(k)) return { clean: n, base: brandify(n), model: m };
    const toks = n.split(' ');
    let model = '', base = n;
    const sl = n.match(/\s(\S+)\s\/\s(\S+)$/);
    if (sl && isModel(sl[1])) { model = `${sl[1]}_${sl[2]}`; base = n.slice(0, sl.index); }
    else if (toks.length > 1 && isModel(toks[toks.length - 1])) { model = toks[toks.length - 1]; base = toks.slice(0, -1).join(' '); }
    else {
      for (let k = Math.min(4, toks.length - 1); k >= 1; k--) {
        const suf = toks.slice(-k).join(' '), head = toks.slice(0, -k).join(' ');
        if (suf.length >= 2 && (head.includes(suf) || head.split(' ').includes(suf.replace(/_/g, ' ').split(' ')[0]) || head.replace(/\s/g, '').includes(suf.replace(/\s/g, '')))) { model = suf; base = head; break; }
      }
    }
    if (!model) model = n.replace(/^\[[^\]]+\]\s*/, '');
    return { clean: n, base: brandify(base.trim()), model };
  }

  // ---------- A. 사이트 읽기 ----------
  let src = [];
  async function readSite(groups) {
    const out = [];
    for (const g of groups) {
      const r = await fetch(`${SITE}/mainProdListAjax.do?page=1&limit=500&teb=1&prod=&brand=&menu=${g}&searchText=`, { method: 'POST', headers: { 'Content-Type': 'text/html;charset=UTF-8' } });
      const j = await r.json();
      (j.prodList || []).forEach((p) => out.push({ g, src: p.PROD_CODE, srcName: p.PROD_DISP_NAME, srcBrand: p.BRND_NAME, thumbUrl: p.PROD_THUMBNAIL }));
      log(`보람상조피플 ${g}구좌: ${(j.prodList || []).length}개`);
    }
    let i = 0;
    await Promise.all(Array.from({ length: 6 }, async () => {
      while (i < out.length) {
        const p = out[i++];
        try {
          const h = await (await fetch(`${SITE}/prodView.do?o_key=0024&c_key=0001&prod_code=${p.src}`)).text();
          const d = new DOMParser().parseFromString(h, 'text/html');
          const th = d.querySelector('.thumb-big img, ul.thumb-sm img');
          if (th) p.thumbUrl = th.getAttribute('src');
          p.details = [...d.querySelectorAll('.detatil-box img')].map((im) => im.getAttribute('src')).filter(Boolean);
          const t = d.body.innerText.replace(/\s+/g, ' ');
          const m = t.match(/월납입금\(1~(\d+)회\) 월 ([\d,]+)원 월납입금\((\d+)~(\d+)회\) 월 ([\d,]+)원 총계 ([\d,]+)원/);
          if (m) { p.pay1 = num(m[2]); p.pay2 = num(m[5]); p.total = num(m[6]); }
          const m2 = t.match(/가전 ([\d,]+)원 ([\d,]+)원/); if (m2) p.ga = num(m2[1]);
        } catch (e) { p.err = String(e.message || e); }
      }
    }));
    out.forEach((p) => Object.assign(p, splitName(p.srcName)));
    // 같은 구좌 안 폴더 이름이 겹치면 원본 상품코드 앞부분을 붙임
    const seen = new Map();
    out.forEach((p) => { const k = `${p.g}/${safe(p.model)}`; seen.set(k, (seen.get(k) || 0) + 1); });
    out.forEach((p) => { p.folder = safe(p.model); if (seen.get(`${p.g}/${p.folder}`) > 1) p.folder += '_' + p.src.split('_')[0]; });
    return out;
  }

  // 저장 폴더 (File System Access) — 처음 한 번 고르면 기억
  const DBN = 'tncAuto', STN = 'handles', KEY = 'boramRoot';
  const idb = () => new Promise((res, rej) => { const q = indexedDB.open(DBN, 1); q.onupgradeneeded = () => q.result.createObjectStore(STN); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  const getH = async () => { const db = await idb(); return new Promise((r) => { const q = db.transaction(STN).objectStore(STN).get(KEY); q.onsuccess = () => r(q.result || null); q.onerror = () => r(null); }); };
  const setH = async (h) => { const db = await idb(); return new Promise((r) => { const tx = db.transaction(STN, 'readwrite'); tx.objectStore(STN).put(h, KEY); tx.oncomplete = r; }); };
  async function rootDir(ask) {
    let h = await getH();
    if (h && (await h.queryPermission({ mode: 'readwrite' })) !== 'granted' && (await h.requestPermission({ mode: 'readwrite' })) !== 'granted') h = null;
    if (!h && ask) { h = await window.showDirectoryPicker({ id: 'tnc-boram', mode: 'readwrite' }); await setH(h); }
    if (h) $('bpRootName').textContent = `📁 ${h.name}`;
    return h;
  }
  const sub = async (d, parts) => { for (const p of parts) d = await d.getDirectoryHandle(safe(p), { create: true }); return d; };
  const write = async (d, name, blob) => { const w = await (await d.getFileHandle(name, { create: true })).createWritable(); await w.write(blob); await w.close(); };
  const ext = (u) => ((u.match(/\.(\w+)(\?|$)/) || [])[1] || 'jpg').toLowerCase();

  // 등록리스트 엑셀 (구좌마다 1개)
  function sheetRows(list, g) {
    const head = ['NO', '구좌', '등록', '기존 등록(상품코드)', '상품명', '모델명', '원본 상품명', '원본 상품코드', '브랜드(원본)', '월 납입금(1~60회)', '월 납입금(61~200회)', '총 납입금', '가전 월 금액',
      '렌탈사 코드', '의무', '계약', '렌탈료', '제휴카드', '금액(제휴카드)', '강조문구', '강조문구 색상', '네이버쇼핑', '필터(가전종합 1·2차)', '검색키워드', '추가안내정보', '이미지 폴더', '상세페이지 수', '원본 URL'];
    const rows = list.map((p, i) => [i + 1, `${g}구좌`, p.exist ? 'X' : 'O', p.exist || '', `[보람상조피플] ${p.base} (${g}구좌 / 올인원598)`, p.model, p.clean, p.src, p.srcBrand, p.pay1, p.pay2, p.total, p.ga || '',
      '1065', '200회차', `S598 ${g}형`, p.pay1, CARD, Math.max(0, p.pay1 - CARD), `${g}구좌`, `${COLOR[g][1]} (${COLOR[g][0]})`, '숨김 (n)', ` *가전결합*, *${g}구좌*`,
      p.src + (/\d/.test(p.model) && /^[A-Za-z0-9][A-Za-z0-9\-+_./ ]*$/.test(p.model) ? ',' + p.model : ''),
      `보람피플 올인원 S598 ${g}형 [${g}구좌]\n총 납입금 ${fmt(p.total)}원 (1~60회차 ${fmt(p.pay1)}원 + 61~200회차 ${fmt(p.pay2)}원)`,
      `${g}구좌\\${p.folder}`, p.nDetail != null ? p.nDetail : (p.details || []).length, `${SITE}/prodView.do?o_key=0024&c_key=0001&prod_code=${p.src}`]);
    return [head, ...rows];
  }

  let busyA = false;
  async function readStep() {
    const groups = [1, 2, 3].filter((g) => $(`bpG${g}`).checked);
    if (!groups.length) return alert('구좌를 하나 이상 체크하세요.');
    log('보람상조피플 사이트 읽는 중…');
    src = await readSite(groups);
    // 관리자 탭이 열려 있으면 이미 등록된 상품 표시
    const tab = await adminTab();
    if (tab) {
      try {
        const info = await sendTab(tab.id, { type: 'tnc-boram-prepare', req: { items: src.map((p) => ({ key: p.g + '|' + p.src, g: p.g, src: p.src, model: p.model })) } });
        if (info && info.ok) src.forEach((p) => { p.exist = (info.dup[p.g + '|' + p.src] || []).join(','); });
      } catch (e) { log('기존 등록 확인 생략: ' + e.message); }
    }
    const nNew = src.filter((p) => !p.exist).length;
    $('bpReadInfo').textContent = `${src.length}개 (신규 ${nNew} · 기존 ${src.length - nNew})`;
    log(`읽기 끝: ${groups.map((g) => `${g}구좌 ${src.filter((p) => p.g === g).length}`).join(' · ')} · 상세 ${src.reduce((s, p) => s + (p.details || []).length, 0)}장`, 'ok');
  }
  async function saveStep() {
    if (!src.length) return alert('먼저 [1. 사이트 읽기]를 누르세요.');
    const root = await rootDir(true);
    if (!root) return;
    const onlyNew = $('bpOnlyNew').checked;
    const list = src.filter((p) => !onlyNew || !p.exist);
    let k = 0;
    for (const p of list) {
      k++;
      try {
        const d = await sub(root, [`${p.g}구좌`, p.folder]);
        const dt = d, dr = await sub(d, ['원본']), dd = d;   // 스마트렌탈 일괄 등록과 같은 모양: 모델 폴더 바로 안에 대표썸네일_01_600 · 상세페이지_NN, 원본\
        const tb = await (await fetch(SITE + p.thumbUrl)).blob();
        await write(dr, `대표썸네일_원본.${ext(p.thumbUrl)}`, tb);
        const t = await TNCBoramImg.makeThumb(tb, LOGO);
        await write(dt, '대표썸네일_01_600.jpg', t.blob);
        let n = 0;
        for (const [i, u] of (p.details || []).entries()) {
          const b = await (await fetch(SITE + u)).blob();
          for (const f of await TNCBoramImg.fitDetail(b, `상세페이지_${String(i + 1).padStart(2, '0')}.${ext(u)}`)) { await write(dd, f.name, f.blob); n++; }
        }
        p.nDetail = n;
        if (k % 5 === 0 || k === list.length) log(`이미지 ${k}/${list.length} 저장 (${p.g}구좌 ${p.folder})`);
      } catch (e) { log(`✗ ${p.g}구좌 ${p.folder}: ${e.message}`, 'err'); }
    }
    for (const g of [1, 2, 3]) {
      const gl = src.filter((p) => p.g === g);
      if (!gl.length) continue;
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sheetRows(gl, g)), `${g}구좌`);
      await write(root, `보람상조피플_${g}구좌_등록리스트.xlsx`, new Blob([XLSX.write(wb, { bookType: 'xlsx', type: 'array' })]));
    }
    log(`저장 끝: ${root.name} 에 구좌 폴더 + 등록리스트 엑셀`, 'ok');
  }

  // ---------- B. 등록 ----------
  async function adminTab() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab && /^https:\/\/devadmin\.tncrental\.co\.kr\/admin\/goods(_input)?\.php/.test(tab.url || '') ? tab : null;
  }
  const sendTab = (tabId, msg) => new Promise((resolve, reject) => chrome.tabs.sendMessage(tabId, msg, (res) => {
    if (chrome.runtime.lastError) return reject(new Error('관리자 화면과 연결이 안 됩니다. 관리자 상품목록(goods.php)을 새로고침(F5)한 뒤 다시 누르세요.'));
    resolve(res);
  }));

  let items = [], dir = null, plan = null, busy = false, stop = false;
  $('bpXlPick').onclick = () => $('bpXlFile').click();
  $('bpXlFile').onchange = async () => {
    items = [];
    for (const f of $('bpXlFile').files) {
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
      const h = rows[0].map((x) => String(x).replace(/\s+/g, ''));
      const col = (name) => h.findIndex((x) => x === name.replace(/\s+/g, ''));
      const c = { g: col('구좌'), reg: col('등록'), ex: col('기존등록(상품코드)'), name: col('상품명'), model: col('모델명'), src: col('원본상품코드'), price: col('렌탈료'), card: col('제휴카드'), kw: col('검색키워드'), brief: col('추가안내정보'), folder: col('이미지폴더') };
      if ([c.g, c.name, c.model, c.src, c.price, c.brief].some((x) => x < 0)) { log(`${f.name}: 보람상조피플 등록리스트 양식이 아닙니다 (구좌·상품명·모델명·원본 상품코드·렌탈료·추가안내정보 열 필요)`, 'err'); continue; }
      rows.slice(1).filter((r) => r[c.name]).forEach((r) => items.push({
        g: num(r[c.g]), want: String(r[c.reg] || 'O').trim().toUpperCase() !== 'X', exCol: String(r[c.ex] || ''), name: String(r[c.name]).trim(), model: String(r[c.model]).trim(), src: String(r[c.src]).trim(),
        price: num(r[c.price]), card: c.card >= 0 ? num(r[c.card]) : CARD, keyword: c.kw >= 0 ? String(r[c.kw]).trim() : String(r[c.src]).trim(), brief: String(r[c.brief]).replace(/\r\n/g, '\n').trim(),
        folder: c.folder >= 0 ? String(r[c.folder]).trim() : '',
      }));
    }
    $('bpXlName').textContent = `${[...$('bpXlFile').files].map((f) => f.name).join(', ')} · ${items.length}줄`;
    log(`등록리스트: ${items.length}줄 (${[1, 2, 3].map((g) => `${g}구좌 ${items.filter((x) => x.g === g).length}`).join(' · ')})`, items.length ? 'ok' : 'err');
    plan = null; render();
  };
  $('bpDirPick').onclick = () => $('bpDirFile').click();
  $('bpDirFile').onchange = () => {
    const files = [...$('bpDirFile').files];
    const map = new Map(); let root = '';
    for (const f of files) {
      const parts = (f.webkitRelativePath || f.name).split('/'); root = root || parts[0];
      const gi = parts.findIndex((x) => /^\d구좌$/.test(x));
      if (gi < 0 || parts.length < gi + 3) continue;
      const key = `${parts[gi]}\\${parts[gi + 1]}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push({ file: f, rel: parts.slice(gi + 2).join('/') });
    }
    dir = { root, map };
    $('bpDirName').textContent = `📁 ${root} · 모델 폴더 ${map.size}개`;
    log(`이미지 폴더: ${root} (모델 폴더 ${map.size}개)`, 'ok');
    plan = null; render();
  };
  function filesOf(it) {
    if (!dir) return null;
    const key = it.folder || `${it.g}구좌\\${safe(it.model)}`;
    const list = dir.map.get(key) || dir.map.get(`${it.g}구좌\\${safe(it.model)}`);
    if (!list) return null;
    const by = (re) => list.filter((x) => re.test(x.rel)).sort((a, b) => a.rel.localeCompare(b.rel, 'ko', { numeric: true }));
    const thumb = by(/(^|\/)대표썸네일_01_600\.(jpe?g|png)$/i)[0] || by(/(^|\/)대표썸네일_[^/]*_600\.(jpe?g|png)$/i)[0] || null;
    const details = by(/(^|\/)상세(페이지)?_[^/]*\.(jpe?g|jfif|png|gif|webp)$/i).filter((x) => !/원본\//.test(x.rel));
    return { thumb: thumb && thumb.file, details: details.map((x) => x.file) };
  }

  const ST = { ok: '등록 대상', dup: '이미 있음(건너뜀)', off: '엑셀 등록 X', nofolder: '폴더 없음', nothumb: '대표썸네일 없음', nofee: '렌탈료 없음', done: '✓ 등록 완료', fail: '✗ 실패', skip: '건너뜀', work: '… 등록 중' };
  async function preview() {
    if (!items.length) return alert('먼저 등록리스트 엑셀(1·2·3구좌, 여러 개 한 번에 골라도 됨)을 고르세요.');
    if (!dir) return alert('이미지 폴더를 고르세요. (예: D:\\12월\\이미지\\20261202\\보람상조 — 안에 1구좌·2구좌·3구좌 폴더)');
    const tab = await adminTab();
    if (!tab) return alert('관리자 상품목록(goods.php) 화면을 띄운 탭에서 눌러 주세요.');
    log(`미리보기: ${items.length}줄 — 사이트의 보람상조피플 상품과 비교 중… (1분 정도)`);
    const info = await sendTab(tab.id, { type: 'tnc-boram-prepare', req: { items: items.map((it, i) => ({ key: String(i), g: it.g, src: it.src, model: it.model })) } });
    if (!info || !info.ok) throw new Error(info ? info.error : '응답 없음');
    if (!/보람상조피플/.test(info.rentalName)) throw new Error(`렌탈사 1065 이름이 "${info.rentalName}" 입니다 (보람상조피플이어야 함)`);
    if (!info.brand) throw new Error('승인 브랜드 "보람상조"를 찾지 못했습니다');
    if (info.card && info.card !== CARD) log(`참고: 사이트 보람상조피플 제휴카드 기본값 ${fmt(info.card)}원 (엑셀 값 그대로 씀)`);
    const rows = items.map((it, i) => {
      const r = { ...it, dupCodes: info.dup[String(i)] || [], files: filesOf(it), status: 'ok', note: '' };
      if (!it.want) r.status = 'off';
      else if (r.dupCodes.length) { r.status = 'dup'; r.note = r.dupCodes.join(', '); }
      else if (!r.files) r.status = 'nofolder';
      else if (!r.files.thumb) r.status = 'nothumb';
      else if (!r.price) r.status = 'nofee';
      r.check = r.status === 'ok';
      return r;
    });
    plan = { rows, brand: info.brand, open: $('bpOpen').value };
    render();
    log(`미리보기 끝: 등록 대상 ${rows.filter((r) => r.status === 'ok').length} · 이미 있음 ${rows.filter((r) => r.status === 'dup').length} · 엑셀 X ${rows.filter((r) => r.status === 'off').length} · 폴더/썸네일 없음 ${rows.filter((r) => /nofolder|nothumb/.test(r.status)).length} (사이트 보람상조피플 상품 ${info.exCount}개 확인)`, 'ok');
  }
  function render() {
    const box = $('bpPlan'); box.textContent = '';
    if (!plan) return;
    box.append(el('div', { class: 'grp' }, '렌탈사 ', el('b', {}, '보람상조피플(1065)'), ` · 브랜드 ${plan.brand.name}(${plan.brand.code}) · 진열상태 `, el('b', {}, plan.open === 'y' ? '진열' : '숨김'), ' · 네이버쇼핑 ', el('b', {}, '숨김')));
    const canChk = (r) => ['ok', 'fail'].includes(r.status);
    const all = el('input', { type: 'checkbox' }); all.checked = plan.rows.every((r) => r.check || !canChk(r));
    all.onchange = () => { plan.rows.forEach((r) => { if (canChk(r)) r.check = all.checked; }); render(); };
    const t = el('table', {}, el('tr', {}, el('th', {}, all), el('th', {}, '구좌'), el('th', {}, '모델 / 상품명'), el('th', {}, '렌탈료'), el('th', {}, '이미지'), el('th', {}, '상태')));
    plan.rows.forEach((r) => {
      const c = el('input', { type: 'checkbox' }); c.checked = r.check; c.disabled = !canChk(r); c.onchange = () => { r.check = c.checked; };
      const tr = el('tr', {}, el('td', {}, c), el('td', { style: `color:${COLOR[r.g] ? COLOR[r.g][0] : '#333'};font-weight:700` }, `${r.g}구좌`),
        el('td', {}, el('b', {}, r.model), el('br'), r.name),
        el('td', {}, `${fmt(r.price)}\n제휴 ${fmt(r.price - r.card)}`),
        el('td', {}, r.files ? `${r.files.thumb ? '썸네일 ✓' : '썸네일 없음'}\n상세 ${r.files.details.length}장` : '폴더 없음'),
        el('td', { class: /done/.test(r.status) ? 'ok' : /fail|nofolder|nothumb|nofee/.test(r.status) ? 'warn' : '' }, (ST[r.status] || r.status) + (r.code ? ` ${r.code}` : '') + (r.note ? `\n${r.note}` : '')));
      tr.querySelectorAll('td').forEach((td) => { td.style.whiteSpace = 'pre-line'; });
      t.append(tr);
    });
    box.append(t);
  }
  const toDataUrl = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
  async function shrink(file) {
    if (file.size <= 10 * 1024 * 1024) return [file];
    return (await TNCBoramImg.fitDetail(file, file.name)).map((x) => new File([x.blob], x.name, { type: 'image/jpeg' }));
  }
  const lock = (on) => { busy = on; ['bpPrev', 'bpTest', 'bpAll'].forEach((id) => { $(id).disabled = on; }); $('bpStop').disabled = !on; };
  async function run(mode) {
    if (busy) return;
    if (!plan) return alert('먼저 [1. 미리보기]를 누르세요.');
    const todo = plan.rows.filter((r) => r.check && canRun(r));
    if (!todo.length) return alert('체크된 등록 대상이 없습니다.');
    const list = mode === 'test' ? todo.slice(0, 1) : todo;
    const tab = await adminTab();
    if (!tab) return alert('관리자 상품목록(goods.php) 화면을 띄운 탭에서 눌러 주세요.');
    const by = [1, 2, 3].map((g) => `${g}구좌 ${list.filter((r) => r.g === g).length}`).join(' · ');
    if (!confirm(`${mode === 'test' ? `1건만 시험합니다.\n${list[0].name}` : `체크한 ${list.length}건 (${by})을 새로 등록합니다.`}\n\n렌탈사 보람상조피플(1065) · 200회차 / S598 N형 · 제휴카드 25,000 · 네이버쇼핑 숨김 · 진열상태 ${plan.open === 'y' ? '진열' : '숨김'}\n실제 사이트 데이터가 바뀝니다. 진행할까요?`)) return;
    stop = false; lock(true);
    let ok = 0, fail = 0, skip = 0;
    try {
      for (const r of list) {
        if (stop) { log('중지했습니다.', 'err'); break; }
        r.status = 'work'; r.note = ''; render();
        try {
          const detailUrls = [];
          for (const f0 of r.files.details) {
            if (stop) throw new Error('중지 (상세 업로드 중)');
            for (const f of await shrink(f0)) {
              const up = await sendTab(tab.id, { type: 'tnc-boram-upload', file: { name: f.name, dataUrl: await toDataUrl(f) } });
              if (!up || !up.ok) throw new Error(up ? up.error : `${f.name}: 업로드 응답 없음`);
              detailUrls.push({ url: up.url, name: f.name });
            }
          }
          const job = { g: r.g, name: r.name, model: r.model, src: r.src, keyword: r.keyword || r.src, brief: r.brief, price: r.price, card: r.card,
            filter: ` *가전결합*, *${r.g}구좌*`, brand: plan.brand, open: plan.open, detailUrls, thumb: { name: r.files.thumb.name, dataUrl: await toDataUrl(r.files.thumb) } };
          const res = await sendTab(tab.id, { type: 'tnc-boram-register', job });
          if (res && res.ok) { r.status = 'done'; r.code = res.code; r.check = false; ok++; log(`✓ ${r.g}구좌 ${r.model} → ${res.code} (${(res.steps || []).join(' · ')})`, 'ok'); }
          else if (res && res.skip) { r.status = 'skip'; r.note = res.error; r.check = false; skip++; log(`· ${r.model} 건너뜀: ${res.error}`); }
          else { r.status = 'fail'; r.code = res && res.code; r.note = res ? res.error : '응답 없음'; fail++; log(`✗ ${r.model} ${r.code || ''} ${r.note}`, 'err'); }
        } catch (e) { r.status = 'fail'; r.note = e.message; fail++; log(`✗ ${r.model} ${e.message}`, 'err'); }
        render();
      }
    } finally { lock(false); }
    log(`${mode === 'test' ? '시험 등록' : '전체 등록'} 끝: 완료 ${ok} · 실패 ${fail} · 건너뜀 ${skip}`, fail ? 'err' : 'ok');
  }
  const canRun = (r) => ['ok', 'fail'].includes(r.status);

  $('bpRoot').onclick = () => rootDir(true).catch((e) => log('폴더 고르기 취소: ' + e.message));
  $('bpRead').onclick = async () => { if (busyA) return; busyA = true; try { await readStep(); } catch (e) { log('사이트 읽기 실패: ' + e.message, 'err'); } finally { busyA = false; } };
  $('bpSave').onclick = async () => { if (busyA) return; busyA = true; try { await saveStep(); } catch (e) { log('저장 실패: ' + e.message, 'err'); } finally { busyA = false; } };
  $('bpPrev').onclick = async () => { lock(true); try { await preview(); } catch (e) { log('미리보기 실패: ' + e.message, 'err'); } finally { lock(false); } };
  $('bpTest').onclick = () => run('test');
  $('bpAll').onclick = () => run('all');
  $('bpStop').onclick = () => { stop = true; log('중지하는 중… (지금 등록 중인 건은 끝까지 처리합니다)'); };
  $('bpStop').disabled = true;
  rootDir(false).catch(() => {});
})();
