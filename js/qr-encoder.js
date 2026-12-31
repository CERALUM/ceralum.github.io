(function (global) {
  "use strict";
  global.CERALUM = global.CERALUM || {};

  /* =========================================================================
   * ISO/IEC 18004 QR Code Encoder (Versions 1–15, Error Correction Level H)
   * ========================================================================= */
  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  let _x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = _x;
    LOG[_x] = i;
    _x <<= 1;
    if (_x & 0x100) _x ^= 0x11D;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];

  function gfMul(a, b) {
    return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]];
  }

  function rsGenPoly(deg) {
    let poly = new Uint8Array([1]);
    for (let i = 0; i < deg; i++) {
      const next = new Uint8Array(poly.length + 1);
      const factor = EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsCompute(data, ecCount) {
    const gen = rsGenPoly(ecCount);
    const rem = new Uint8Array(ecCount);
    for (let i = 0; i < data.length; i++) {
      const factor = data[i] ^ rem[0];
      rem.copyWithin(0, 1);
      rem[ecCount - 1] = 0;
      if (factor !== 0) {
        for (let j = 0; j < ecCount; j++) rem[j] ^= gfMul(gen[j + 1], factor);
      }
    }
    return rem;
  }

  // [ecPerBlock, g1Blocks, g1DataCW, g2Blocks, g2DataCW]
  const EC_TABLE_H = [
    null,
    [17,  1,  9, 0,  0], // V1
    [28,  1, 16, 0,  0], // V2
    [22,  2, 13, 0,  0], // V3
    [16,  4,  9, 0,  0], // V4
    [22,  2, 11, 2, 12], // V5
    [28,  4, 15, 0,  0], // V6
    [26,  4, 13, 1, 14], // V7
    [26,  4, 14, 2, 15], // V8
    [24,  4, 12, 4, 13], // V9
    [28,  6, 15, 2, 16], // V10
    [24,  3, 12, 8, 13], // V11
    [28,  7, 14, 4, 15], // V12
    [22, 12, 11, 4, 12], // V13
    [24, 11, 12, 5, 13], // V14
    [24, 11, 12, 7, 13]  // V15
  ];

  const ALIGN_POS = [
    null, [], [6,18], [6,22], [6,26], [6,30], [6,34], [6,22,38], [6,24,42],
    [6,26,46], [6,28,50], [6,30,54], [6,32,58], [6,34,62], [6,26,46,66], [6,26,48,70]
  ];

  function totalDataCW(v) {
    const t = EC_TABLE_H[v];
    return t[1] * t[2] + t[3] * t[4];
  }

  function chooseVersion(byteLen) {
    for (let v = 1; v <= 15; v++) {
      const countBits = v <= 9 ? 8 : 16;
      if (4 + countBits + byteLen * 8 <= totalDataCW(v) * 8) return v;
    }
    throw new Error("Payload exceeds QR V15 Level-H capacity");
  }

  function getFormatBits(ecBits, mask) {
    const data = (ecBits << 3) | mask;
    let rem = data << 10;
    for (let i = 14; i >= 10; i--) if ((rem >>> i) & 1) rem ^= 0x537 << (i - 10);
    return ((data << 10) | rem) ^ 0x5412;
  }

  function getVersionBits(v) {
    let rem = v << 12;
    for (let i = 17; i >= 12; i--) if ((rem >>> i) & 1) rem ^= 0x1F25 << (i - 12);
    return (v << 12) | rem;
  }

  function buildCodewords(bytes, v) {
    const dataCap = totalDataCW(v);
    const bits = [];
    const push = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    push(0b0100, 4);
    push(bytes.length, v <= 9 ? 8 : 16);
    for (let i = 0; i < bytes.length; i++) push(bytes[i], 8);
    const maxBits = dataCap * 8;
    for (let i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);

    const dataCW = new Uint8Array(dataCap);
    for (let i = 0; i < bits.length / 8; i++) {
      let b = 0;
      for (let j = 0; j < 8; j++) b = (b << 1) | bits[i * 8 + j];
      dataCW[i] = b;
    }
    let padToggle = true;
    for (let i = bits.length / 8; i < dataCap; i++) {
      dataCW[i] = padToggle ? 0xEC : 0x11;
      padToggle = !padToggle;
    }

    const [ecPerBlock, g1Count, g1Len, g2Count, g2Len] = EC_TABLE_H[v];
    const dataBlocks = [], ecBlocks = [];
    let offset = 0;
    for (let i = 0; i < g1Count; i++) {
      const blk = dataCW.slice(offset, offset + g1Len);
      offset += g1Len;
      dataBlocks.push(blk);
      ecBlocks.push(rsCompute(blk, ecPerBlock));
    }
    for (let i = 0; i < g2Count; i++) {
      const blk = dataCW.slice(offset, offset + g2Len);
      offset += g2Len;
      dataBlocks.push(blk);
      ecBlocks.push(rsCompute(blk, ecPerBlock));
    }
    const result = [];
    const maxDataLen = Math.max(g1Len, g2Len);
    for (let i = 0; i < maxDataLen; i++) {
      for (let b = 0; b < dataBlocks.length; b++) if (i < dataBlocks[b].length) result.push(dataBlocks[b][i]);
    }
    for (let i = 0; i < ecPerBlock; i++) {
      for (let b = 0; b < ecBlocks.length; b++) result.push(ecBlocks[b][i]);
    }
    return result;
  }

  function maskFn(mask, r, c) {
    switch (mask) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    }
    return false;
  }

  function computePenalty(mat, N) {
    let p = 0;
    for (let r = 0; r < N; r++) {
      let run = 1;
      for (let c = 1; c < N; c++) {
        if (mat[r][c] === mat[r][c - 1]) run++; else { if (run >= 5) p += run - 2; run = 1; }
      }
      if (run >= 5) p += run - 2;
    }
    for (let c = 0; c < N; c++) {
      let run = 1;
      for (let r = 1; r < N; r++) {
        if (mat[r][c] === mat[r - 1][c]) run++; else { if (run >= 5) p += run - 2; run = 1; }
      }
      if (run >= 5) p += run - 2;
    }
    for (let r = 0; r < N - 1; r++) for (let c = 0; c < N - 1; c++) {
      const v = mat[r][c];
      if (v === mat[r][c + 1] && v === mat[r + 1][c] && v === mat[r + 1][c + 1]) p += 3;
    }
    const p1 = [1,0,1,1,1,0,1,0,0,0,0], p2 = [0,0,0,0,1,0,1,1,1,0,1];
    for (let r = 0; r < N; r++) for (let c = 0; c <= N - 11; c++) {
      let m1 = true, m2 = true;
      for (let k = 0; k < 11; k++) { const v = mat[r][c + k]; if (v !== p1[k]) m1 = false; if (v !== p2[k]) m2 = false; }
      if (m1 || m2) p += 40;
    }
    for (let c = 0; c < N; c++) for (let r = 0; r <= N - 11; r++) {
      let m1 = true, m2 = true;
      for (let k = 0; k < 11; k++) { const v = mat[r + k][c]; if (v !== p1[k]) m1 = false; if (v !== p2[k]) m2 = false; }
      if (m1 || m2) p += 40;
    }
    let dark = 0;
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (mat[r][c]) dark++;
    p += Math.floor(Math.abs((dark * 100) / (N * N) - 50) / 5) * 10;
    return p;
  }

  function writeFormatBits(mat, N, ecBits, mask) {
    const bits = getFormatBits(ecBits, mask);
    const bitAt = (i) => (bits >>> i) & 1;
    for (let i = 0; i <= 5; i++) mat[8][i] = bitAt(14 - i);
    mat[8][7] = bitAt(8);
    mat[8][8] = bitAt(7);
    mat[7][8] = bitAt(6);
    for (let i = 0; i <= 5; i++) mat[5 - i][8] = bitAt(5 - i);
    for (let i = 0; i <= 6; i++) mat[N - 1 - i][8] = bitAt(14 - i);
    for (let i = 0; i <= 7; i++) mat[8][N - 8 + i] = bitAt(7 - i);
  }

  function writeVersionBits(mat, N, v) {
    if (v < 7) return;
    const bits = getVersionBits(v);
    for (let i = 0; i < 18; i++) {
      const bit = (bits >>> i) & 1;
      const a = Math.floor(i / 3), b = i % 3;
      mat[a][N - 11 + b] = bit;
      mat[N - 11 + b][a] = bit;
    }
  }

  function encode(text) {
    const bytes = new TextEncoder().encode(text);
    const v = chooseVersion(bytes.length);
    const N = 17 + 4 * v;
    const cw = buildCodewords(bytes, v);
    const base = Array.from({ length: N }, () => new Uint8Array(N));
    const isFunc = Array.from({ length: N }, () => new Uint8Array(N));
    const setFunc = (r, c, val) => { base[r][c] = val ? 1 : 0; isFunc[r][c] = 1; };

    const placeFinder = (tr, tc) => {
      for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
        const rr = tr + r, cc = tc + c;
        if (rr < 0 || rr >= N || cc < 0 || cc >= N) continue;
        const inO = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        setFunc(rr, cc, inO && (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4)));
      }
    };
    placeFinder(0, 0);
    placeFinder(0, N - 7);
    placeFinder(N - 7, 0);

    for (let i = 8; i < N - 8; i++) { setFunc(6, i, i % 2 === 0); setFunc(i, 6, i % 2 === 0); }

    const pos = ALIGN_POS[v];
    for (let i = 0; i < pos.length; i++) for (let j = 0; j < pos.length; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === pos.length - 1) || (i === pos.length - 1 && j === 0)) continue;
      for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) {
        const d = Math.max(Math.abs(dr), Math.abs(dc));
        setFunc(pos[i] + dr, pos[j] + dc, d === 0 || d === 2);
      }
    }

    setFunc(4 * v + 9, 8, 1);

    for (let i = 0; i <= 8; i++) if (i !== 6) { isFunc[8][i] = 1; isFunc[i][8] = 1; }
    for (let i = 0; i < 8; i++) { isFunc[8][N - 1 - i] = 1; if (i < 7) isFunc[N - 1 - i][8] = 1; }
    if (v >= 7) {
      for (let i = 0; i < 18; i++) {
        const a = Math.floor(i / 3), b = i % 3;
        isFunc[a][N - 11 + b] = 1;
        isFunc[N - 11 + b][a] = 1;
      }
    }

    let bitIdx = 0;
    const totalBits = cw.length * 8;
    for (let right = N - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let step = 0; step < N; step++) for (let j = 0; j < 2; j++) {
        const c = right - j;
        const upward = ((right + 1) & 2) === 0;
        const r = upward ? N - 1 - step : step;
        if (!isFunc[r][c]) {
          let bit = 0;
          if (bitIdx < totalBits) {
            bit = (cw[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
            bitIdx++;
          }
          base[r][c] = bit;
        }
      }
    }

    let bestMask = 0, bestPenalty = Infinity, bestMat = null;
    for (let mask = 0; mask < 8; mask++) {
      const mat = base.map((row) => new Uint8Array(row));
      for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (!isFunc[r][c] && maskFn(mask, r, c)) mat[r][c] ^= 1;
      writeFormatBits(mat, N, 2, mask);
      writeVersionBits(mat, N, v);
      const p = computePenalty(mat, N);
      if (p < bestPenalty) { bestPenalty = p; bestMask = mask; bestMat = mat; }
    }
    return { version: v, size: N, mask: bestMask, modules: bestMat };
  }

  /* =========================================================================
   * Canvas Helpers & High-DPI Poster / Member Pass Card Renderers
   * ========================================================================= */
  function rrect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawQrMatrix(ctx, qrData, plateX, plateY, plateSize) {
    const N = qrData.size, modules = qrData.modules;
    const quiet = 4;
    const cell = plateSize / (N + quiet * 2);
    const ox = plateX + quiet * cell;
    const oy = plateY + quiet * cell;

    ctx.fillStyle = "#FFFFFF";
    rrect(ctx, plateX, plateY, plateSize, plateSize, Math.round(plateSize * 0.04));
    ctx.fill();

    ctx.fillStyle = "#090D16";
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        if (modules[r][c]) {
          const mx = Math.floor(ox + c * cell);
          const my = Math.floor(oy + r * cell);
          ctx.fillRect(mx, my, Math.ceil(ox + (c + 1) * cell) - mx, Math.ceil(oy + (r + 1) * cell) - my);
        }
      }
    }
    return { ox, oy, innerPx: N * cell, cell };
  }

  /**
   * Render the 720x920 CERALUM Cyber Wax-Seal Totem QR Poster.
   * centerMode: "crest" | "stamp" | "both"
   */
  function renderTotemPoster(canvas, opts) {
    if (!canvas || !opts || !opts.qrData) return;
    const ctx = canvas.getContext("2d");
    const W = canvas.width, H = canvas.height; // 720 x 920

    // Backdrop
    const bgGrad = ctx.createLinearGradient(0, 0, W, H);
    bgGrad.addColorStop(0, "#070B13");
    bgGrad.addColorStop(0.5, "#0D1526");
    bgGrad.addColorStop(1, "#060911");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    const glow = ctx.createRadialGradient(W / 2, 430, 30, W / 2, 430, 360);
    glow.addColorStop(0, "rgba(56, 189, 248, 0.14)");
    glow.addColorStop(1, "rgba(56, 189, 248, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // Outer hairline frame + cyan corner ticks
    ctx.strokeStyle = "rgba(148, 163, 184, 0.24)";
    ctx.lineWidth = 2;
    rrect(ctx, 26, 26, W - 52, H - 52, 24);
    ctx.stroke();

    ctx.strokeStyle = "#38BDF8";
    ctx.lineWidth = 3.5;
    const m = 26, cs = 26;
    ctx.beginPath(); ctx.moveTo(m, m + cs); ctx.lineTo(m, m + 10); ctx.arcTo(m, m, m + 10, m, 10); ctx.lineTo(m + cs, m); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(W - m - cs, m); ctx.lineTo(W - m - 10, m); ctx.arcTo(W - m, m, W - m, m + 10, 10); ctx.lineTo(W - m, m + cs); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(m, H - m - cs); ctx.lineTo(m, H - m - 10); ctx.arcTo(m, H - m, m + 10, H - m, 10); ctx.lineTo(m + cs, H - m); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(W - m - cs, H - m); ctx.lineTo(W - m - 10, H - m); ctx.arcTo(W - m, H - m, W - m, H - m - 10, 10); ctx.lineTo(W - m, H - m - cs); ctx.stroke();

    // Top metadata bar with mini crest
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#94A3B8";
    ctx.textAlign = "left";
    ctx.font = "600 18px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
    ctx.fillText("CERALUM // V1", 56, 68);

    if (opts.crestId && global.CERALUM.Crests) {
      global.CERALUM.Crests.drawCrest(ctx, opts.crestId, W - 216, 68, 16, "#E0F2FE", "#38BDF8", opts.customCrestImg);
    }
    ctx.textAlign = "right";
    ctx.fillStyle = "#38BDF8";
    ctx.font = "600 17px 'Segoe UI Symbol', 'Apple Symbols', 'Noto Sans Symbols', ui-monospace, monospace";
    ctx.fillText(opts.idRune || "", W - 56, 68);

    ctx.strokeStyle = "rgba(148, 163, 184, 0.2)";
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(56, 98); ctx.lineTo(W - 56, 98); ctx.stroke();

    // Surface mysterious rune headline
    ctx.textAlign = "center";
    ctx.fillStyle = "#64748B";
    ctx.font = "500 14px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
    ctx.fillText("CRYPTOGRAPHIC RUNE SEAL", W / 2, 128);

    ctx.fillStyle = "#E0F2FE";
    ctx.font = "700 34px 'Segoe UI Symbol', 'Apple Symbols', 'Noto Sans Symbols', 'Noto Sans Symbols 2', ui-monospace, monospace";
    ctx.fillText(opts.glyph || "", W / 2, 174);

    // Pure-white QR plate (4-module quiet zone)
    const plateSize = 516;
    const plateX = Math.round((W - plateSize) / 2);
    const plateY = 218;
    const qInfo = drawQrMatrix(ctx, opts.qrData, plateX, plateY, plateSize);

    // Center Kamon Crest / Short Stamp (strictly safe inside Level-H 30% error correction budget)
    const mode = opts.centerMode || "crest";
    const cx = plateX + plateSize / 2;
    const cy = plateY + plateSize / 2;
    const stampText = String(opts.stampText || "").trim().slice(0, 6);

    if (mode === "crest" || (mode === "both" && !stampText)) {
      const cr = Math.round(qInfo.innerPx * 0.088); // circle diameter ~17.6% width -> ~2.4% area!
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath(); ctx.arc(cx, cy, cr + 7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#0A0E17";
      ctx.beginPath(); ctx.arc(cx, cy, cr, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#38BDF8"; ctx.lineWidth = 2.5; ctx.stroke();
      global.CERALUM.Crests.drawCrest(ctx, opts.crestId || "tomoe", cx, cy, cr * 0.78, "#F0F9FF", "#38BDF8", opts.customCrestImg);
    } else if (mode === "stamp") {
      const label = stampText || "C";
      const bh = Math.round(qInfo.innerPx * 0.13);
      ctx.font = `700 ${Math.round(bh * 0.56)}px 'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', 'Segoe UI Symbol', sans-serif`;
      const tw = ctx.measureText(label).width;
      const bw = Math.min(qInfo.innerPx * 0.34, Math.max(bh * 1.15, tw + 28));
      const bx = cx - bw / 2, by = cy - bh / 2;
      ctx.fillStyle = "#FFFFFF"; rrect(ctx, bx - 7, by - 7, bw + 14, bh + 14, 14); ctx.fill();
      ctx.fillStyle = "#0A0E17"; rrect(ctx, bx, by, bw, bh, 10); ctx.fill();
      ctx.strokeStyle = "#38BDF8"; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.fillStyle = "#F0F9FF"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(label, cx, cy + 1, bw - 14);
    } else {
      // both: mini crest + 1–3 chars
      const shortTxt = stampText.slice(0, 3);
      const bh = Math.round(qInfo.innerPx * 0.13);
      ctx.font = `700 ${Math.round(bh * 0.52)}px 'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', sans-serif`;
      const tw = ctx.measureText(shortTxt).width;
      const cr = Math.round(bh * 0.34);
      const bw = Math.min(qInfo.innerPx * 0.36, cr * 2 + 28 + tw + 12);
      const bx = cx - bw / 2, by = cy - bh / 2;
      ctx.fillStyle = "#FFFFFF"; rrect(ctx, bx - 7, by - 7, bw + 14, bh + 14, 16); ctx.fill();
      ctx.fillStyle = "#0A0E17"; rrect(ctx, bx, by, bw, bh, 12); ctx.fill();
      ctx.strokeStyle = "#38BDF8"; ctx.lineWidth = 2.5; ctx.stroke();
      global.CERALUM.Crests.drawCrest(ctx, opts.crestId || "tomoe", bx + 12 + cr, cy, cr, "#F0F9FF", "#38BDF8", opts.customCrestImg);
      ctx.fillStyle = "#F0F9FF"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.fillText(shortTxt, bx + 20 + cr * 2, cy + 1, bw - (28 + cr * 2));
    }

    // Bottom public short inscription
    const inscr = String(opts.inscription || "").trim().slice(0, 28);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (inscr) {
      ctx.fillStyle = "#F1F5F9";
      ctx.font = "500 24px 'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', sans-serif";
      ctx.fillText("“ " + inscr + " ”", W / 2, 782, W - 96);
    } else {
      ctx.fillStyle = "#64748B";
      ctx.font = "500 17px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillText("SEALED ZERO-KNOWLEDGE CAPSULE", W / 2, 782);
    }

    ctx.strokeStyle = "rgba(148, 163, 184, 0.18)";
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(56, 826); ctx.lineTo(W - 56, 826); ctx.stroke();

    ctx.fillStyle = "#64748B";
    ctx.font = "500 15px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
    ctx.textAlign = "left";
    ctx.fillText(opts.footerLeft || "SCAN TO UNSEAL · CERALUM.COM", 56, 860);
    ctx.textAlign = "right";
    ctx.fillStyle = "#94A3B8";
    ctx.fillText((opts.dateStr || "") + " · QR V" + opts.qrData.version + "-H", W - 56, 860);
  }

  /**
   * Render the 760x440 downloadable Member Pass Card PNG (with scannable passToken QR).
   */
  function renderMemberPassCard(canvas, member, customCrestImg) {
    if (!canvas || !member) return;
    const ctx = canvas.getContext("2d");
    const W = canvas.width, H = canvas.height; // 760 x 440

    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, "#080D18");
    g.addColorStop(1, "#0E1930");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = "rgba(56, 189, 248, 0.35)";
    ctx.lineWidth = 2;
    rrect(ctx, 18, 18, W - 36, H - 36, 22);
    ctx.stroke();

    // Left: Kamon crest + details
    ctx.fillStyle = "#060911";
    ctx.beginPath(); ctx.arc(110, 126, 62, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#38BDF8"; ctx.lineWidth = 2.5; ctx.stroke();
    global.CERALUM.Crests.drawCrest(ctx, member.crestId, 110, 126, 48, "#F0F9FF", "#38BDF8", customCrestImg);

    ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.fillStyle = "#38BDF8";
    ctx.font = "700 15px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText("CERALUM MEMBER PASS", 196, 86);

    ctx.fillStyle = "#F8FAFC";
    ctx.font = "700 30px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText(member.siteCode, 196, 126);

    ctx.fillStyle = "#94A3B8";
    ctx.font = "600 19px 'Segoe UI Symbol', 'Apple Symbols', 'Noto Sans Symbols', ui-monospace, monospace";
    ctx.fillText(member.identityRune, 196, 166);

    ctx.strokeStyle = "rgba(148,163,184,0.18)";
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(48, 226); ctx.lineTo(492, 226); ctx.stroke();

    ctx.fillStyle = "#64748B";
    ctx.font = "500 13px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText("PORTABLE PASS TOKEN (KEEP PRIVATE · ZERO-SERVER):", 48, 260);
    ctx.fillStyle = "#CBD5E1";
    ctx.font = "500 13px ui-monospace, SFMono-Regular, Menlo, monospace";
    const tok = String(member.passToken || "");
    ctx.fillText(tok.slice(0, 38), 48, 288);
    if (tok.length > 38) ctx.fillText(tok.slice(38, 76), 48, 310);

    ctx.fillStyle = "#34D399";
    ctx.font = "600 13px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText("● ZERO-UPLOAD LOCAL IDENTITY  ·  CERALUM.COM", 48, 372);

    // Right: Scannable Level-H QR of passToken
    const qrData = encode(tok);
    drawQrMatrix(ctx, qrData, 524, 114, 192);
    ctx.fillStyle = "#94A3B8";
    ctx.textAlign = "center";
    ctx.font = "500 12px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText("SCAN TO RESTORE LOGIN", 620, 332);
  }

  global.CERALUM.QR = {
    encode,
    drawQrMatrix,
    renderTotemPoster,
    renderMemberPassCard
  };
})(window);
