// 보람상조피플 대표썸네일 600×600 + 오른쪽 위 로고 / 상세페이지 받기 / ZIP(무압축) 만들기
// 브라우저(확장 패널·페이지) 어디서나 쓰는 순수 함수 모음. window.TNCBoramImg 로 노출.
(() => {
  const G = { size: 600, L: 60, T: 75, R: 540, B: 560 };          // 제품이 들어갈 그리드 (600 기준, 샘플.png 위치에 맞춤)
  const LOGO = { w: 272, right: 14, top: 16 };                       // 로고 크기·위치 (샘플.png: 500px에서 폭 219 → 600px 272)
  const WHITE = 242;                                                 // 이보다 밝으면 배경(흰색)으로 봄

  const loadBitmap = async (blob) => createImageBitmap(blob);
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

  // 제품 영역 찾기: 작은 칸(셀)으로 나눠 흰색이 아닌 덩어리를 찾고, 가장 큰 덩어리 기준으로 작은 배지(본사직영 등)는 뺌
  function analyse(bm) {
    const S = 200, sc = S / Math.max(bm.width, bm.height);
    const w = Math.max(1, Math.round(bm.width * sc)), h = Math.max(1, Math.round(bm.height * sc));
    const c = canvas(w, h), x = c.getContext('2d', { willReadFrequently: true });
    x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(bm, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data;
    const on = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) on[i] = Math.min(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) < WHITE ? 1 : 0;
    // 테두리가 대부분 색이면 배경 사진 → 전체 채우기
    let edge = 0, en = 0;
    for (let i = 0; i < w; i++) { edge += on[i] + on[(h - 1) * w + i]; en += 2; }
    for (let j = 0; j < h; j++) { edge += on[j * w] + on[j * w + w - 1]; en += 2; }
    if (edge / en > 0.35) return { cover: true };
    // 덩어리(8방향) 나누기
    const lab = new Int32Array(w * h).fill(-1), comps = [];
    for (let i = 0; i < w * h; i++) {
      if (!on[i] || lab[i] >= 0) continue;
      const k = comps.length, st = [i]; lab[i] = k;
      const cp = { n: 0, x0: w, y0: h, x1: 0, y1: 0 };
      while (st.length) {
        const p = st.pop(), px = p % w, py = (p - px) / w;
        cp.n++; if (px < cp.x0) cp.x0 = px; if (px > cp.x1) cp.x1 = px; if (py < cp.y0) cp.y0 = py; if (py > cp.y1) cp.y1 = py;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {           // 2칸 틈까지는 같은 덩어리 (TV 다리 등)
          const nx = px + dx, ny = py + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const q = ny * w + nx; if (on[q] && lab[q] < 0) { lab[q] = k; st.push(q); }
        }
      }
      comps.push(cp);
    }
    if (!comps.length) return { empty: true };
    const big = comps.reduce((a, b) => (a.n >= b.n ? a : b));
    const keep = [], drop = [];
    comps.forEach((c2) => {
      const badge = c2 !== big && c2.n < big.n * 0.25 && (c2.x0 > w * 0.55 || c2.x1 < w * 0.45) && c2.y1 < h * 0.32;   // 위쪽 구석 배지(본사직영 등)
      const dust = c2.n < 3;
      (badge || dust ? drop : keep).push(c2);
    });
    const bb = keep.reduce((a, c2) => ({ x0: Math.min(a.x0, c2.x0), y0: Math.min(a.y0, c2.y0), x1: Math.max(a.x1, c2.x1), y1: Math.max(a.y1, c2.y1) }), { x0: w, y0: h, x1: 0, y1: 0 });
    const k = 1 / sc;
    const box = (b) => ({ x: b.x0 * k, y: b.y0 * k, w: (b.x1 - b.x0 + 1) * k, h: (b.y1 - b.y0 + 1) * k });
    return { bbox: box(bb), erase: drop.filter((c2) => c2.n >= 3).map((c2) => box({ x0: c2.x0 - 1, y0: c2.y0 - 1, x1: c2.x1 + 1, y1: c2.y1 + 1 })) };
  }

  let logoBm = null;
  async function logo(src) {
    if (logoBm) return logoBm;
    const b = await (await fetch(src)).blob();
    logoBm = await loadBitmap(b);
    return logoBm;
  }

  // 대표썸네일 1장 → 600×600 JPG (흰 배경, 그리드 맞춤, 오른쪽 위 로고)
  async function makeThumb(blob, logoSrc, opt = {}) {
    const bm = await loadBitmap(blob);
    const a = analyse(bm);
    const S = G.size, c = canvas(S, S), x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, S, S);
    x.imageSmoothingQuality = 'high';
    let mode;
    if (a.cover || a.empty) {
      mode = 'cover';
      const s = Math.max(S / bm.width, S / bm.height);
      x.drawImage(bm, (S - bm.width * s) / 2, (S - bm.height * s) / 2, bm.width * s, bm.height * s);
    } else {
      mode = 'grid';
      // 배지 지운 원본
      const o = canvas(bm.width, bm.height), ox = o.getContext('2d');
      ox.drawImage(bm, 0, 0); ox.fillStyle = '#fff';
      a.erase.forEach((r) => ox.fillRect(r.x, r.y, r.w, r.h));
      const gw = G.R - G.L, gh = G.B - G.T, b = a.bbox;
      const s = Math.min(gw / b.w, gh / b.h, opt.maxUp || 4);
      const dx = G.L + (gw - b.w * s) / 2 - b.x * s, dy = G.T + (gh - b.h * s) / 2 - b.y * s;
      x.drawImage(o, dx, dy, bm.width * s, bm.height * s);
      // 그리드 밖으로 나간 원본 흰 여백이 있으면 다시 흰색으로 (테두리 정리)
    }
    // 로고 자리 배경이 흰색이 아니면 흰 판을 깔아 줌
    const L = await logo(logoSrc);
    const lw = LOGO.w, lh = Math.round(L.height * lw / L.width), lx = S - LOGO.right - lw, ly = LOGO.top;
    const under = x.getImageData(lx, ly, lw, lh).data;
    let dark = 0; for (let i = 0; i < under.length; i += 4) if (Math.min(under[i], under[i + 1], under[i + 2]) < 235) dark++;
    if (dark / (lw * lh) > 0.03) {
      x.fillStyle = 'rgba(255,255,255,0.92)';
      const p = 8, r = 10, X = lx - p, Y = ly - p, W = lw + p * 2, H = lh + p * 2;
      x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + W, Y, X + W, Y + H, r); x.arcTo(X + W, Y + H, X, Y + H, r); x.arcTo(X, Y + H, X, Y, r); x.arcTo(X, Y, X + W, Y, r); x.closePath(); x.fill();
    }
    x.drawImage(L, lx, ly, lw, lh);
    const out = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.95));
    return { blob: out, mode, badges: a.erase ? a.erase.length : 0 };
  }

  // 상세페이지: 10MB 이하(또는 GIF)는 그대로 1장.
  // 10MB 넘으면 세로 8000px 씩 잘라 JPG 여러 장으로 (보람상조피플 상세는 860×76000px PNG 20~42MB 가 있어
  // 한 장짜리 캔버스로는 브라우저가 못 만듦 — 2026-12-02 확인). 이름: 상세페이지_07_01.jpg, _02.jpg …
  async function fitDetail(blob, name) {
    if (blob.size <= 10 * 1024 * 1024 || /gif/i.test(blob.type) || /\.gif$/i.test(name)) return [{ blob, name }];
    const bm = await loadBitmap(blob);
    const H = 8000, base = name.replace(/\.\w+$/, ''), out = [];
    const n = Math.ceil(bm.height / H);
    for (let i = 0; i < n; i++) {
      const h = Math.min(H, bm.height - i * H);
      const c = canvas(bm.width, h), x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, h);
      x.drawImage(bm, 0, i * H, bm.width, h, 0, 0, bm.width, h);
      let q = 0.9, b = null;
      for (let t = 0; t < 4; t++) { b = await new Promise((r) => c.toBlob(r, 'image/jpeg', q)); if (b && b.size <= 10 * 1024 * 1024) break; q -= 0.1; }
      if (!b) throw new Error(`${name}: 이미지를 나누지 못함 (${bm.width}×${bm.height})`);
      out.push({ blob: b, name: n > 1 ? `${base}_${String(i + 1).padStart(2, '0')}.jpg` : `${base}.jpg` });
    }
    return out;
  }

  // ---------- ZIP (무압축, UTF-8 파일이름) ----------
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (u8) => { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  function Zip() {
    const parts = [], cen = []; let off = 0;
    const enc = new TextEncoder();
    const now = new Date();
    const dt = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)) & 0xffff;
    const dd = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xffff;
    return {
      get size() { return off; },
      async add(path, blob) {
        const data = new Uint8Array(await blob.arrayBuffer()), nm = enc.encode(path), crc = crc32(data);
        const h = new DataView(new ArrayBuffer(30));
        h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
        h.setUint16(10, dt, true); h.setUint16(12, dd, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true);
        h.setUint16(26, nm.length, true); h.setUint16(28, 0, true);
        parts.push(h.buffer, nm, data);
        const c = new DataView(new ArrayBuffer(46));
        c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
        c.setUint16(12, dt, true); c.setUint16(14, dd, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true);
        c.setUint16(28, nm.length, true); c.setUint32(42, off, true);
        cen.push(c.buffer, nm);
        off += 30 + nm.length + data.length;
      },
      blob() {
        const csz = cen.reduce((s, b) => s + (b.byteLength || b.length), 0);
        const e = new DataView(new ArrayBuffer(22));
        e.setUint32(0, 0x06054b50, true); e.setUint16(8, cen.length / 2, true); e.setUint16(10, cen.length / 2, true);
        e.setUint32(12, csz, true); e.setUint32(16, off, true);
        return new Blob([...parts, ...cen, e.buffer], { type: 'application/zip' });
      },
    };
  }

  const safe = (s) => String(s).replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 80);
  window.TNCBoramImg = { G, LOGO, analyse, makeThumb, fitDetail, Zip, safe };
})();
