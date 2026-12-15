// 저장 폴더 (예: D:\11월\이미지) — 처음 한 번 골라 두면 IndexedDB 에 기억해 두고 다음부터 그대로 쓴다.
// 폴더 구조: <저장 폴더>\YYYYMMDD\<모델명>\대표\, \상세\
window.TncFolder = (() => {
  const DB = 'tncAuto', ST = 'handles', KEY = 'root';

  function idb() {
    return new Promise((resolve, reject) => {
      const rq = indexedDB.open(DB, 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore(ST);
      rq.onsuccess = () => resolve(rq.result);
      rq.onerror = () => reject(rq.error);
    });
  }
  async function getRoot() {
    const db = await idb();
    return new Promise((r) => {
      const q = db.transaction(ST).objectStore(ST).get(KEY);
      q.onsuccess = () => r(q.result || null);
      q.onerror = () => r(null);
    });
  }
  async function setRoot(h) {
    const db = await idb();
    return new Promise((r) => {
      const tx = db.transaction(ST, 'readwrite');
      tx.objectStore(ST).put(h, KEY);
      tx.oncomplete = r;
    });
  }

  // 버튼을 눌렀을 때만 부를 것 (크롬이 폴더 선택 창 / 권한 확인을 띄움)
  async function pickRoot() {
    const h = await window.showDirectoryPicker({ id: 'tnc-auto-root', mode: 'readwrite' });
    await setRoot(h);
    return h;
  }
  async function ensureRoot() {
    let h = await getRoot();
    if (!h) return null;
    const opt = { mode: 'readwrite' };
    if ((await h.queryPermission(opt)) === 'granted') return h;
    if ((await h.requestPermission(opt)) === 'granted') return h;
    return null;
  }

  const today = () => {
    const n = new Date(), p = (v) => String(v).padStart(2, '0');
    return `${n.getFullYear()}${p(n.getMonth() + 1)}${p(n.getDate())}`; // 내 컴퓨터 날짜
  };
  const safe = (s) => String(s).replace(/[\\/:*?"<>|]/g, '_').trim() || '이름없음';

  async function dirPath(root, parts) {
    let d = root;
    for (const p of parts) d = await d.getDirectoryHandle(safe(p), { create: true });
    return d;
  }
  async function writeFile(dir, name, blob) {
    const fh = await dir.getFileHandle(safe(name), { create: true });
    const w = await fh.createWritable();
    await w.write(blob);
    await w.close();
  }
  async function listFiles(dir) {
    const out = [];
    for await (const [name, h] of dir.entries()) if (h.kind === 'file') out.push(name);
    return out.sort((a, b) => a.localeCompare(b, 'ko', { numeric: true }));
  }
  async function listDirs(dir) {
    const out = [];
    for await (const [name, h] of dir.entries()) if (h.kind === 'directory') out.push(name);
    return out.sort((a, b) => a.localeCompare(b, 'ko', { numeric: true }));
  }
  // 폴더를 새로 만들지 않고 찾기만 (없으면 null)
  async function getDir(root, parts) {
    let d = root;
    try { for (const p of parts) d = await d.getDirectoryHandle(safe(p)); } catch (e) { return null; }
    return d;
  }
  async function readFile(dir, name) {
    return (await dir.getFileHandle(name)).getFile();
  }

  return { getRoot, pickRoot, ensureRoot, today, safe, dirPath, writeFile, listFiles, listDirs, getDir, readFile };
})();
