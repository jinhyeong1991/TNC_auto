// LG전자(www.lge.co.kr) 제품 페이지 읽기
// 예) https://www.lge.co.kr/product/refrigerators/b245ds22?modelId=MD10680829&...
//  - 모델명: <title> "LG 일반냉장고 | B245DS22 | 냉장고 | 주방가전 | …" 의 두 번째 칸
//  - 대표썸네일: /kr/images/<분류>/<md번호>/gallery/medium01~NN.jpg (같은 번호 large01 = 2000px, large-m01 = 1500px)
window.TncLg = (() => {
  const isLg = (url) => /^https:\/\/(www\.)?lge\.co\.kr\/product\//i.test(url);

  const decode = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'");

  async function readProduct(url) {
    const res = await fetch(url, { credentials: 'include' });
    if (!res.ok) throw new Error(`LG 제품 페이지를 열지 못했습니다 (HTTP ${res.status})`);
    const html = await res.text();
    const title = decode((html.match(/<title>([^<]*)<\/title>/i) || [])[1] || '').trim();
    const parts = title.split('|').map((s) => s.trim());
    const path = new URL(url).pathname.split('/'); // ['', 'product', 'refrigerators', 'b245ds22']
    const model = (parts[1] || path[3] || '').toUpperCase();
    const category = path[2] || '';
    const name = parts[0] || '';
    const categoryKo = parts.slice(2, 4).filter(Boolean);

    // 갤러리 번호 목록 (medium01, medium02, …). interior·small·_mo 는 제외
    const re = /\/kr\/images\/[a-z0-9\-]+\/md\d+\/gallery\/medium(\d{2})\.(jpg|png)/gi;
    const nums = new Map();
    let m;
    while ((m = re.exec(html))) {
      const base = m[0].replace(/medium\d{2}\.(jpg|png)$/i, '');
      if (!nums.has(m[1])) nums.set(m[1], { no: m[1], base, ext: m[2].toLowerCase() });
    }
    const gallery = [...nums.values()].sort((a, b) => a.no.localeCompare(b.no)).map((g) => ({
      no: g.no,
      // 큰 것부터 시도
      urls: [`large${g.no}`, `large-m${g.no}`, `medium${g.no}`].map((n) => `https://www.lge.co.kr${g.base}${n}.${g.ext}`),
    }));
    if (!model) throw new Error('모델명을 찾지 못했습니다.');
    return { url, model, name, category, categoryKo, title, gallery, specs: readSpecs(html), html };
  }

  // "제품 상세 스펙" 영역: <li><strong>그룹</strong><dl><div><dt>항목</dt><dd>값</dd></div>…</dl></li>
  function readSpecs(html) {
    const d = new DOMParser().parseFromString(html, 'text/html');
    const out = [];
    d.querySelectorAll('li').forEach((li) => {
      const st = li.querySelector(':scope > strong'), dl = li.querySelector(':scope > dl');
      if (!st || !dl) return;
      dl.querySelectorAll(':scope > div').forEach((dv) => {
        const dt = dv.querySelector('dt'), dd = dv.querySelector('dd');
        if (dt && dd) out.push({ group: st.textContent.trim(), key: dt.textContent.replace(/\s+/g, ' ').trim(), value: dd.textContent.replace(/\s+/g, ' ').trim() });
      });
    });
    return out;
  }

  // 스펙 → 관리자 스펙칸(spec_NN). 칸 번호는 TNC 상품등록 도우미 SPEC_MAP 과 같다.
  //  03 품목 04 색상 05 크기 08 스탠드 제외 크기 09 화면크기 10 무게 12 면적 15 용량 16 소비전력 17 에너지효율등급
  //  18 출시년월 19 기능 20 타입 22 필터구성 23 도어수 27 재질 32 해상도
  function specFields(specs, categoryKo) {
    const find = (re, group) => specs.find((s) => re.test(s.key) && (!group || group.test(s.group)));
    const val = (re) => { const s = find(re); return s && s.value && s.value !== 'X' ? s.value : ''; };
    const f = {};
    if (categoryKo && categoryKo[0]) f.spec_03 = categoryKo[0];
    f.spec_04 = val(/^색상/);
    const size = find(/^제품\s*크기/);
    if (size && size.value) {
      const order = (size.key.match(/\(([WHD]x[WHD]x[WHD])/i) || [])[1] || 'WxHxD';
      f.spec_05 = size.value.replace(/\s*[x×]\s*/g, 'x') + `mm (${order.replace(/[whd]/gi, (c) => c.toUpperCase()).replace(/X/g, 'x')})`;
    }
    const w = find(/^(제품\s*)?무게/);
    if (w && w.value) f.spec_10 = /kg/i.test(w.value) ? w.value : w.value + 'kg';
    const total = find(/^전체\s*용량/), fr = find(/^냉장\s*용량/), fz = find(/^냉동\s*용량/);
    if (total && total.value) {
      f.spec_15 = `${total.value}L` + (fr && fz ? ` (냉장:${fr.value}L / 냉동 ${fz.value}L)` : '');
    } else {
      const cap = find(/용량/);
      if (cap && cap.value) f.spec_15 = cap.value + ((cap.key.match(/\(([^)]+)\)/) || [])[1] && !/[a-zA-Z]/.test(cap.value) ? (cap.key.match(/\(([^)]+)\)/) || [])[1] : '');
    }
    const pw = find(/^소비전력/);
    if (pw && pw.value) { const u = (pw.key.match(/\(([^)]+)\)/) || [])[1]; f.spec_16 = u && !/[a-zA-Z]/.test(pw.value) ? `${pw.value} ${u}` : pw.value; }
    f.spec_17 = val(/에너지\s*소비효율\s*등급/);
    const ym = val(/출시년월/).match(/(\d{4})\D+(\d{1,2})/);
    if (ym) f.spec_18 = `${ym[1]}년 ${ym[2].padStart(2, '0')}월`;
    const feats = specs.filter((s) => /^O\b/.test(s.value) && !/고지정보/.test(s.group)).map((s) => s.key.replace(/[⁺+]$/, '+'));
    if (feats.length) f.spec_19 = feats.slice(0, 10).join(', ');
    f.spec_20 = val(/설치\s*(타입|형태)/) || val(/^(제품\s*)?타입$/);
    f.spec_23 = val(/도어\s*(개수|수)/);
    f.spec_12 = val(/(사용|적용)?\s*면적/);
    f.spec_09 = val(/화면\s*크기/);
    f.spec_32 = val(/해상도/);
    f.spec_22 = val(/필터/);
    f.spec_27 = val(/재질/);
    Object.keys(f).forEach((k) => { if (!f[k]) delete f[k]; });
    return f;
  }

  // 가장 큰 원본을 받는다 (없으면 다음 크기)
  // 주소는 .jpg 여도 LG 서버가 webp/avif 로 바꿔 보내므로 확장자는 받은 형식으로 정한다
  const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif', 'image/gif': 'gif' };
  async function fetchBest(urls) {
    for (const u of urls) {
      try {
        const r = await fetch(u);
        const ct = (r.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
        if (r.ok && /^image\//.test(ct)) return { url: u, blob: await r.blob(), ext: EXT[ct] || 'jpg' };
      } catch (e) { /* 다음 크기 */ }
    }
    throw new Error('이미지를 받지 못했습니다: ' + urls[urls.length - 1]);
  }

  return { isLg, readProduct, readSpecs, specFields, fetchBest };
})();
