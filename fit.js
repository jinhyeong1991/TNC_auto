// 대표썸네일 그리드 맞춤 (TNC 썸네일 그리드 맞춤 0.7.0 의 tool.js 계산을 그대로 가져옴)
// 그리드 box = { l, t, r, b } 는 600×600 기준 좌표. 결과는 흰 배경 정사각형 canvas.
window.TncFit = (() => {
  const OUT = 600;

  // 배경 = 투명하거나 거의 흰색인 픽셀
  const isBg = (d, k) => d[k + 3] < 24 || (d[k] >= 245 && d[k + 1] >= 245 && d[k + 2] >= 245);

  async function blobToCanvas(blob) {
    const bmp = await createImageBitmap(blob);
    const c = document.createElement('canvas');
    c.width = bmp.width; c.height = bmp.height;
    c.getContext('2d').drawImage(bmp, 0, 0);
    bmp.close();
    return c;
  }

  // 제품 영역 찾기: 배경이 아닌 픽셀이 조금이라도(잡티 제외) 있는 행/열의 범위
  function detectBox(canvas) {
    const W = canvas.width, H = canvas.height;
    const d = canvas.getContext('2d').getImageData(0, 0, W, H).data;
    const cols = new Uint32Array(W), rows = new Uint32Array(H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (!isBg(d, (y * W + x) * 4)) { cols[x]++; rows[y]++; }
    }
    const minC = Math.max(1, Math.round(H * 0.002)), minR = Math.max(1, Math.round(W * 0.002));
    let l = 0, r = W - 1, t = 0, b = H - 1;
    while (l < W && cols[l] < minC) l++;
    while (r > l && cols[r] < minC) r--;
    while (t < H && rows[t] < minR) t++;
    while (b > t && rows[b] < minR) b--;
    if (l >= W || t >= H) return null; // 제품을 못 찾음 (전부 흰색/투명)
    return { l, t, r: r + 1, b: b + 1 };
  }

  // 기준 썸네일 → 600 기준 그리드
  function gridFromCanvas(c) {
    const b = detectBox(c);
    if (!b) return null;
    const s = OUT / c.width;
    return { l: Math.round(b.l * s), t: Math.round(b.t * s), r: Math.round(b.r * s), b: Math.round(b.b * s) };
  }

  // 큰 비율로 줄일 때 계단 현상이 덜하도록 절반씩 나눠 줄인다
  function drawScaled(ctx, src, sx, sy, sw, sh, dx, dy, dw, dh) {
    let cur = src, cx = sx, cy = sy, cw = sw, ch = sh;
    while (cw / 2 > dw && ch / 2 > dh) {
      const t = document.createElement('canvas');
      t.width = Math.max(1, Math.round(cw / 2)); t.height = Math.max(1, Math.round(ch / 2));
      const tc = t.getContext('2d');
      tc.imageSmoothingQuality = 'high';
      tc.drawImage(cur, cx, cy, cw, ch, 0, 0, t.width, t.height);
      cur = t; cx = 0; cy = 0; cw = t.width; ch = t.height;
    }
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(cur, cx, cy, cw, ch, dx, dy, dw, dh);
  }

  // mode: h 가로 기준(위·아래 선) / w 세로 기준(좌·우 선) / fit 가로·세로 모두 / fill 전체 채우기
  // valign: middle / bottom / top
  function fit(src, box, { size = OUT, mode = 'fit', valign = 'middle' } = {}) {
    const notes = [];
    const out = document.createElement('canvas');
    out.width = size; out.height = size;
    const ctx = out.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, size, size);
    const sb = mode === 'fill' ? null : detectBox(src);
    if (!sb) {
      // 전체 채우기 (또는 제품을 못 찾은 이미지): 원본 전체를 결과 크기에 꽉 채운다
      const W = src.width, H = src.height;
      const s = Math.max(size / W, size / H);
      drawScaled(ctx, src, (W - size / s) / 2, (H - size / s) / 2, size / s, size / s, 0, 0, size, size);
      notes.push(mode === 'fill' ? '전체 채우기' : '제품 영역을 못 찾아 전체 채우기');
      return { canvas: out, note: notes.join(' · ') };
    }
    const k = size / OUT;
    const sw = sb.r - sb.l, sh = sb.b - sb.t;
    const bx = { l: Math.round(box.l * k), t: Math.round(box.t * k), r: Math.round(box.r * k), b: Math.round(box.b * k) };
    const bw = bx.r - bx.l, bh = bx.b - bx.t;
    let s = mode === 'h' ? bh / sh : mode === 'w' ? bw / sw : Math.min(bw / sw, bh / sh);
    if (sw * s > size || sh * s > size) {
      s = Math.min(size / sw, size / sh);
      notes.push(`${size}px 안에 들어가게 줄임`);
    }
    const dw = Math.floor(sw * s), dh = Math.floor(sh * s);
    let dx = Math.round((bx.l + bx.r - dw) / 2);
    let dy = mode === 'h' ? bx.t
      : valign === 'bottom' ? bx.b - dh : valign === 'top' ? bx.t : Math.round((bx.t + bx.b - dh) / 2);
    dx = Math.min(Math.max(dx, 0), size - dw);
    dy = Math.min(Math.max(dy, 0), size - dh);
    notes.push(s > 1.001 ? `${s.toFixed(2)}배 키움` : s < 0.999 ? `${s.toFixed(2)}배 줄임` : '원본 크기');
    drawScaled(ctx, src, sb.l, sb.t, sw, sh, dx, dy, dw, dh);
    return { canvas: out, note: notes.join(' · ') };
  }

  // 흰 배경은 정확히 #FFFFFF, JPG 95%
  const toJpeg = (canvas) => new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.95));

  function drawGrid(ctx, bx, scale = 1) {
    ctx.save();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#40aafb';
    ctx.beginPath();
    [bx.l, bx.r].forEach((x) => { ctx.moveTo(x * scale + .5, 0); ctx.lineTo(x * scale + .5, OUT * scale); });
    [bx.t, bx.b].forEach((y) => { ctx.moveTo(0, y * scale + .5); ctx.lineTo(OUT * scale, y * scale + .5); });
    ctx.stroke();
    ctx.restore();
  }

  return { OUT, blobToCanvas, detectBox, gridFromCanvas, fit, toJpeg, drawGrid };
})();
