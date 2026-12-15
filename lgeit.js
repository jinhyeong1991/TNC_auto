// LG전자 오픈마켓 콘텐츠 배포 게시판 (https://www.lge.co.kr/lgekor/lgeit/) 에서 상세페이지 받기
// 로그인은 사용자가 크롬에서 직접 한다 (확장은 로그인된 쿠키 / 로그인된 게시판 탭을 그대로 씀, 비밀번호를 저장하지 않음).
// 흐름: 제품군 게시판마다 모델명 검색 → "[USP] … B245DS22" 글 → 파일 목록에서 om_<모델>_all.jpg (오픈마켓 전체 상세)
// 페이지는 EUC-KR. 게시판은 모두 POST 폼(oListFrm / oDetailFrm / oFileDownFrm).
window.TncLgeit = (() => {
  const BASE = 'https://www.lge.co.kr/lgekor/lgeit';
  const MENUS = [
    ['LGEIT008', 'DIOS 냉장고'], ['LGEIT007', '김치냉장고'], ['LGEIT009', '세탁기'], ['LGEIT010', '에어컨'],
    ['LGEIT011', '가전 기타'], ['LGEIT014', '가전구독'], ['LGEIT006', 'TV'], ['LGEIT004', 'IT'],
    ['LGEIT012', 'AV'], ['LGEIT016', '프라엘'], ['LGEIT017', '케어십'],
  ];
  // LG 제품 페이지 분류 → 먼저 찾아볼 게시판
  const FIRST = { refrigerators: 'LGEIT008', 'kimchi-refrigerators': 'LGEIT007', washing: 'LGEIT009', dryers: 'LGEIT009',
    'air-conditioners': 'LGEIT010', tvs: 'LGEIT006' };

  const LOGIN_MSG = 'LG 게시판 로그인이 필요합니다. 이 크롬에서 https://www.lge.co.kr/lgekor/lgeit/main.do 에 로그인한 뒤(그 탭은 열어 두세요) 다시 누르세요.';
  // 로그인이 풀리면 로그인 화면(비밀번호 칸)이 온다
  const isLoginPage = (html) => /type=["']?password/i.test(html) || /아이디 저장하기/.test(html);

  // 요청은 두 가지 길로 보낸다.
  //  1) 확장에서 바로 fetch (로그인 쿠키가 같이 가면 이걸로 끝)
  //  2) 쿠키가 안 실려 로그인 화면이 오면, 열려 있는 LG 게시판 탭 안에서 대신 fetch (그 탭은 로그인된 상태)
  async function request(path, params) {
    const r = await fetch(BASE + path, { method: 'POST', body: new URLSearchParams(params), credentials: 'include' });
    const res = { status: r.status, ct: r.headers.get('content-type') || '', cd: r.headers.get('content-disposition') || '', buf: new Uint8Array(await r.arrayBuffer()) };
    if (!/text\/html/i.test(res.ct) || !isLoginPage(new TextDecoder('euc-kr').decode(res.buf))) return res;
    const viaTab = await requestInTab(path, params);
    if (!viaTab || (/text\/html/i.test(viaTab.ct) && isLoginPage(new TextDecoder('euc-kr').decode(viaTab.buf)))) throw new Error(LOGIN_MSG);
    return viaTab;
  }
  async function requestInTab(path, params) {
    if (!chrome.tabs || !chrome.scripting) return null;
    const tabs = await chrome.tabs.query({ url: 'https://www.lge.co.kr/lgekor/lgeit/*' });
    if (!tabs.length) return null;
    const [r] = await chrome.scripting.executeScript({
      target: { tabId: tabs[0].id },
      args: [BASE + path, params],
      func: async (url, body) => {
        const r = await fetch(url, { method: 'POST', body: new URLSearchParams(body), credentials: 'include' });
        const u8 = new Uint8Array(await r.arrayBuffer());
        let s = '';
        for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
        return { status: r.status, ct: r.headers.get('content-type') || '', cd: r.headers.get('content-disposition') || '', b64: btoa(s) };
      },
    });
    const v = r && r.result;
    if (!v) return null;
    const bin = atob(v.b64), buf = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    return { status: v.status, ct: v.ct, cd: v.cd, buf };
  }
  async function page(path, params) {
    const r = await request(path, params);
    if (r.status >= 400) throw new Error(`LG 게시판 응답 오류 (HTTP ${r.status})`);
    return new DOMParser().parseFromString(new TextDecoder('euc-kr').decode(r.buf), 'text/html');
  }

  const norm = (s) => String(s).toUpperCase().replace(/[^A-Z0-9]/g, '');

  // 모델명으로 글 찾기 → [{ menu, menuName, seq, type, title }]
  async function search(model, category) {
    const first = FIRST[category];
    const order = first ? [MENUS.find((m) => m[0] === first), ...MENUS.filter((m) => m[0] !== first)] : MENUS;
    for (const [menu, menuName] of order) {
      const d = await page(`/board/retrieveBoardList.do?menuId=${menu}`, {
        searchKeyword: model, oSearchKeyword: model, currentPage: '1', notiChk: 'Y', inputCheck: '0', menuId: menu,
      });
      const found = [];
      d.querySelectorAll('table tbody tr a[href*="fnGoBoardDetail"]').forEach((a) => {
        const m = a.getAttribute('href').match(/fnGoBoardDetail\('(\d+)',\s*'(\w+)'\)/);
        const title = a.textContent.replace(/\s+/g, ' ').trim();
        const row = a.closest('tr');
        if (m && !/^\s*공지/.test(row.cells[0] ? row.cells[0].textContent : '')) found.push({ menu, menuName, seq: m[1], type: m[2], title });
      });
      // 제목에 모델명이 그대로 들어간 글 우선
      const exact = found.filter((f) => norm(f.title).includes(norm(model)));
      if (exact.length || found.length) return exact.length ? exact : found;
    }
    return [];
  }

  // 글 내용: 첨부파일 목록 + HTML 본문 이미지
  async function readPost(c) {
    const d = await page(`/board/retrieveBoardDetail.do?menuId=${c.menu}`, {
      detailSeq: c.seq, detailType: c.type, currentPage: '1',
    });
    const files = [];
    d.querySelectorAll('a[href*="fnFileDownload("]').forEach((a) => {
      const m = a.getAttribute('href').match(/fnFileDownload\('(\d+)'\)/);
      const name = a.textContent.replace(/\s*\([\d,]+\s*Kbytes\)\s*$/i, '').trim();
      if (m && !files.some((f) => f.seq === m[1])) files.push({ seq: m[1], name });
    });
    const art = d.querySelector('article') || d.body;
    const htmlImgs = [...art.querySelectorAll('img')].map((i) => i.getAttribute('src') || '')
      .filter((s) => /^https?:\/\/open\.lge\.co\.kr\//i.test(s));
    return { ...c, files, htmlImgs: [...new Set(htmlImgs)] };
  }

  // 오픈마켓 전체 상세 이미지: om_<모델>_all.jpg (쿠팡용 coupang_… 은 제외)
  function pickDetail(post) {
    const imgs = post.files.filter((f) => /\.(jpe?g|png|gif)$/i.test(f.name));
    return imgs.find((f) => /^om_.*_all/i.test(f.name))
      || imgs.find((f) => /_all/i.test(f.name) && !/^coupang/i.test(f.name))
      || null;
  }

  async function downloadFile(menu, fileSeq) {
    const r = await request(`/common/fileDownload.do?menuId=${menu}`, { detailType: 'LGEITBBS', fileSeq });
    if (r.status >= 400) throw new Error(`파일 받기 실패 (HTTP ${r.status})`);
    if (/text\/html/i.test(r.ct)) throw new Error('파일 대신 웹페이지가 왔습니다 (로그인 확인).');
    const name = decodeURIComponent((r.cd.match(/filename\*?=(?:UTF-8'')?"?([^";]+)/i) || [])[1] || `file_${fileSeq}`);
    // 서버가 jpg 도 image/gif 로 보내므로 형식은 파일 이름으로 정한다
    const type = /\.png$/i.test(name) ? 'image/png' : /\.gif$/i.test(name) ? 'image/gif' : /\.zip$/i.test(name) ? 'application/zip' : 'image/jpeg';
    return { name, blob: new Blob([r.buf], { type }) };
  }

  async function fetchImage(url) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`HTTP ${r.status}: ${url}`);
    return r.blob();
  }

  return { search, readPost, pickDetail, downloadFile, fetchImage };
})();
