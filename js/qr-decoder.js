(function (global) {
  "use strict";
  global.CERALUM = global.CERALUM || {};

  /* =========================================================================
   * GF(256) Arithmetic & Full Reed-Solomon Decoder (Berlekamp-Massey + Forney)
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

  const gfMul = (a, b) => (a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]);
  const gfInv = (a) => EXP[255 - LOG[a]];

  function polyEval(poly, xVal) {
    // poly[0] + poly[1]*x + poly[2]*x^2 + ...
    let y = 0;
    let xPow = 1;
    for (let i = 0; i < poly.length; i++) {
      y ^= gfMul(poly[i], xPow);
      xPow = gfMul(xPow, xVal);
    }
    return y;
  }

  /**
   * Correct up to floor(ecLen/2) byte errors in codeword array (MSB-first polynomial).
   * Returns corrected data Uint8Array of length (cw.length - ecLen), or null if uncorrectable.
   */
  function rsDecode(cw, ecLen) {
    const n = cw.length;
    const synd = new Uint8Array(ecLen);
    let hasErr = false;
    for (let i = 0; i < ecLen; i++) {
      // Evaluate codeword polynomial MSB-first at alpha^i
      let val = 0;
      const root = EXP[i];
      for (let j = 0; j < n; j++) {
        val = gfMul(val, root) ^ cw[j];
      }
      synd[i] = val;
      if (val !== 0) hasErr = true;
    }
    if (!hasErr) return cw.slice(0, n - ecLen);

    // Berlekamp-Massey algorithm -> error locator polynomial Lambda(x) = 1 + L1*x + ...
    let C = [1];
    let B = [1];
    let L = 0;
    let m = 1;
    let b = 1;
    for (let i = 0; i < ecLen; i++) {
      let d = synd[i];
      for (let j = 1; j <= L; j++) {
        d ^= gfMul(C[j] || 0, synd[i - j]);
      }
      if (d === 0) {
        m++;
      } else {
        const T = C.slice();
        const coef = gfMul(d, gfInv(b));
        while (C.length < B.length + m) C.push(0);
        for (let j = 0; j < B.length; j++) {
          C[j + m] ^= gfMul(coef, B[j]);
        }
        if (2 * L <= i) {
          L = i + 1 - L;
          B = T;
          b = d;
          m = 1;
        } else {
          m++;
        }
      }
    }
    if (L > Math.floor(ecLen / 2)) return null;

    // Chien search for roots X_k^-1 of Lambda(x)
    const errPos = []; // byte index from start of cw (0..n-1)
    const errInvX = []; // alpha^(-p)
    const errX = []; // alpha^p
    for (let p = 0; p < n; p++) {
      const invX = p === 0 ? 1 : EXP[255 - p];
      if (polyEval(C, invX) === 0) {
        errPos.push(n - 1 - p);
        errInvX.push(invX);
        errX.push(EXP[p]);
      }
    }
    if (errPos.length !== L) return null;

    // Error evaluator polynomial Omega(x) = (S(x) * Lambda(x)) mod x^ecLen
    const omega = new Uint8Array(ecLen);
    for (let i = 0; i < ecLen; i++) {
      for (let j = 0; j < C.length && i + j < ecLen; j++) {
        omega[i + j] ^= gfMul(synd[i], C[j]);
      }
    }

    // Formal derivative Lambda'(x) (odd terms shifted down by 1 in GF(2^m))
    const lambdaDeriv = [];
    for (let i = 1; i < C.length; i += 2) {
      lambdaDeriv[i - 1] = C[i];
      lambdaDeriv[i] = 0;
    }

    const out = new Uint8Array(cw);
    for (let k = 0; k < L; k++) {
      const xi = errInvX[k];
      const Xk = errX[k];
      const num = polyEval(omega, xi);
      const den = polyEval(lambdaDeriv, xi);
      if (den === 0) return null;
      const mag = gfMul(Xk, gfMul(num, gfInv(den)));
      out[errPos[k]] ^= mag;
    }

    // Verify zero syndromes after correction
    for (let i = 0; i < ecLen; i++) {
      let val = 0;
      const root = EXP[i];
      for (let j = 0; j < n; j++) val = gfMul(val, root) ^ out[j];
      if (val !== 0) return null;
    }
    return out.slice(0, n - ecLen);
  }

  /* =========================================================================
   * QR Spec Tables (V1–V15 across EC Levels L/M/Q/H)
   * ecBits: L=1(01), M=0(00), Q=3(11), H=2(10)
   * ========================================================================= */
  const EC_TABLES = {
    // [ecPerBlock, g1Count, g1Len, g2Count, g2Len]
    2: [ // Level H
      null,
      [17,1,9,0,0],[28,1,16,0,0],[22,2,13,0,0],[16,4,9,0,0],[22,2,11,2,12],
      [28,4,15,0,0],[26,4,13,1,14],[26,4,14,2,15],[24,4,12,4,13],[28,6,15,2,16],
      [24,3,12,8,13],[28,7,14,4,15],[22,12,11,4,12],[24,11,12,5,13],[24,11,12,7,13]
    ],
    3: [ // Level Q
      null,
      [13,1,13,0,0],[22,1,22,0,0],[18,2,17,0,0],[26,2,24,0,0],[18,2,15,2,16],
      [24,4,19,0,0],[18,2,14,4,15],[22,4,18,2,19],[20,4,16,4,17],[24,6,19,2,20],
      [28,4,22,4,23],[26,4,20,6,21],[24,8,20,4,21],[20,11,16,5,17],[30,5,24,7,25]
    ],
    0: [ // Level M
      null,
      [10,1,16,0,0],[16,1,28,0,0],[26,1,44,0,0],[18,2,32,0,0],[24,2,43,0,0],
      [16,4,27,0,0],[18,4,31,0,0],[22,2,38,2,39],[22,3,36,2,37],[26,4,43,1,44],
      [30,1,50,4,51],[22,6,36,2,37],[22,8,37,1,38],[24,4,40,5,41],[24,5,41,5,42]
    ],
    1: [ // Level L
      null,
      [7,1,19,0,0],[10,1,34,0,0],[15,1,55,0,0],[20,1,80,0,0],[26,1,108,0,0],
      [18,2,68,0,0],[20,2,78,0,0],[24,2,97,0,0],[30,2,116,0,0],[18,2,68,2,69],
      [20,4,81,0,0],[24,2,92,2,93],[26,4,107,0,0],[30,3,115,1,116],[22,5,87,1,88]
    ]
  };

  const ALIGN_POS = [
    null, [], [6,18], [6,22], [6,26], [6,30], [6,34], [6,22,38], [6,24,42],
    [6,26,46], [6,28,50], [6,30,54], [6,32,58], [6,34,62], [6,26,46,66], [6,26,48,70]
  ];

  const FORMAT_TABLE = [];
  for (let ec = 0; ec < 4; ec++) {
    for (let mask = 0; mask < 8; mask++) {
      const data = (ec << 3) | mask;
      let rem = data << 10;
      for (let i = 14; i >= 10; i--) if ((rem >>> i) & 1) rem ^= 0x537 << (i - 10);
      FORMAT_TABLE.push({ ec, mask, bits: ((data << 10) | rem) ^ 0x5412 });
    }
  }

  function hamming(a, b) {
    let v = a ^ b, c = 0;
    while (v) { c += v & 1; v >>>= 1; }
    return c;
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

  /* =========================================================================
   * Adaptive Thresholding & Finder Pattern Detection
   * ========================================================================= */
  function toBinary(imgData, w, h) {
    const gray = new Uint8Array(w * h);
    const d = imgData.data;
    for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
      gray[i] = Math.round(0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2]);
    }
    // Integral image for fast adaptive mean thresholding
    const stride = w + 1;
    const integral = new Uint32Array(stride * (h + 1));
    for (let y = 0; y < h; y++) {
      let rowSum = 0;
      for (let x = 0; x < w; x++) {
        rowSum += gray[y * w + x];
        integral[(y + 1) * stride + (x + 1)] = integral[y * stride + (x + 1)] + rowSum;
      }
    }
    const win = Math.max(15, Math.min(61, (Math.floor(Math.min(w, h) / 14) | 1)));
    const half = win >> 1;
    const bin = new Uint8Array(w * h); // 1 = dark, 0 = light
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - half);
      const y1 = Math.min(h - 1, y + half);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - half);
        const x1 = Math.min(w - 1, x + half);
        const count = (x1 - x0 + 1) * (y1 - y0 + 1);
        const sum =
          integral[(y1 + 1) * stride + (x1 + 1)] -
          integral[y0 * stride + (x1 + 1)] -
          integral[(y1 + 1) * stride + x0] +
          integral[y0 * stride + x0];
        const mean = sum / count;
        bin[y * w + x] = gray[y * w + x] < mean * 0.88 ? 1 : 0;
      }
    }
    return bin;
  }

  function checkRatio(counts) {
    let total = 0;
    for (let i = 0; i < 5; i++) {
      if (counts[i] === 0) return false;
      total += counts[i];
    }
    if (total < 7) return false;
    const mod = total / 7;
    const tol = mod * 0.6;
    return (
      Math.abs(mod - counts[0]) < tol &&
      Math.abs(mod - counts[1]) < tol &&
      Math.abs(3 * mod - counts[2]) < 3 * tol &&
      Math.abs(mod - counts[3]) < tol &&
      Math.abs(mod - counts[4]) < tol
    );
  }

  function crossCheckVertical(bin, w, h, cx, cy, maxTotal) {
    const startY = Math.round(cy);
    const x = Math.round(cx);
    if (x < 0 || x >= w || startY < 0 || startY >= h || !bin[startY * w + x]) return -1;

    const counts = [0, 0, 0, 0, 0];
    let y = startY;
    while (y >= 0 && bin[y * w + x]) { counts[2]++; y--; }
    if (y < 0) return -1;
    while (y >= 0 && !bin[y * w + x] && counts[1] <= maxTotal) { counts[1]++; y--; }
    if (y < 0 || counts[1] > maxTotal) return -1;
    while (y >= 0 && bin[y * w + x] && counts[0] <= maxTotal) { counts[0]++; y--; }
    if (counts[0] > maxTotal) return -1;

    y = startY + 1;
    while (y < h && bin[y * w + x]) { counts[2]++; y++; }
    if (y >= h) return -1;
    while (y < h && !bin[y * w + x] && counts[3] <= maxTotal) { counts[3]++; y++; }
    if (y >= h || counts[3] > maxTotal) return -1;
    while (y < h && bin[y * w + x] && counts[4] <= maxTotal) { counts[4]++; y++; }
    if (counts[4] > maxTotal) return -1;

    if (!checkRatio(counts)) return -1;
    const total = counts[0] + counts[1] + counts[2] + counts[3] + counts[4];
    if (Math.abs(total - maxTotal) * 3 >= maxTotal) return -1;
    return y - counts[4] - counts[3] - counts[2] / 2;
  }

  function crossCheckHorizontal(bin, w, h, cx, cy, maxTotal) {
    const y = Math.round(cy);
    const startX = Math.round(cx);
    if (startX < 0 || startX >= w || y < 0 || y >= h || !bin[y * w + startX]) return -1;

    const counts = [0, 0, 0, 0, 0];
    let x = startX;
    while (x >= 0 && bin[y * w + x]) { counts[2]++; x--; }
    if (x < 0) return -1;
    while (x >= 0 && !bin[y * w + x] && counts[1] <= maxTotal) { counts[1]++; x--; }
    if (x < 0 || counts[1] > maxTotal) return -1;
    while (x >= 0 && bin[y * w + x] && counts[0] <= maxTotal) { counts[0]++; x--; }
    if (counts[0] > maxTotal) return -1;

    x = startX + 1;
    while (x < w && bin[y * w + x]) { counts[2]++; x++; }
    if (x >= w) return -1;
    while (x < w && !bin[y * w + x] && counts[3] <= maxTotal) { counts[3]++; x++; }
    if (x >= w || counts[3] > maxTotal) return -1;
    while (x < w && bin[y * w + x] && counts[4] <= maxTotal) { counts[4]++; x++; }
    if (counts[4] > maxTotal) return -1;

    if (!checkRatio(counts)) return -1;
    const total = counts[0] + counts[1] + counts[2] + counts[3] + counts[4];
    if (Math.abs(total - maxTotal) * 3 >= maxTotal) return -1;
    return x - counts[4] - counts[3] - counts[2] / 2;
  }

  function findFinders(bin, w, h) {
    const candidates = [];
    const step = Math.max(1, Math.min(3, Math.floor(h / 240)));

    for (let y = 0; y < h; y += step) {
      const counts = [0, 0, 0, 0, 0];
      let state = 0;
      for (let x = 0; x < w; x++) {
        const dark = bin[y * w + x] === 1;
        if (dark) {
          if ((state & 1) === 1) state++;
          counts[state]++;
        } else {
          if ((state & 1) === 0) {
            if (state === 4) {
              if (checkRatio(counts)) {
                const total = counts[0] + counts[1] + counts[2] + counts[3] + counts[4];
                const estX = x - counts[4] - counts[3] - counts[2] / 2;
                const cy = crossCheckVertical(bin, w, h, estX, y, total);
                if (cy >= 0) {
                  const cx = crossCheckHorizontal(bin, w, h, estX, cy, total);
                  if (cx >= 0) {
                    const modSize = total / 7;
                    let merged = false;
                    for (let i = 0; i < candidates.length; i++) {
                      const k = candidates[i];
                      if (Math.abs(k.x - cx) < modSize * 2 && Math.abs(k.y - cy) < modSize * 2) {
                        const n = k.count + 1;
                        k.x = (k.x * k.count + cx) / n;
                        k.y = (k.y * k.count + cy) / n;
                        k.mod = (k.mod * k.count + modSize) / n;
                        k.count = n;
                        merged = true;
                        break;
                      }
                    }
                    if (!merged) candidates.push({ x: cx, y: cy, mod: modSize, count: 1 });
                  }
                }
              }
              counts[0] = counts[2]; counts[1] = counts[3]; counts[2] = counts[4];
              counts[3] = 1; counts[4] = 0;
              state = 3;
            } else {
              state++;
              counts[state]++;
            }
          } else {
            counts[state]++;
          }
        }
      }
    }

    candidates.sort((a, b) => b.count - a.count);
    const strong = candidates.filter((c) => c.count >= 2);
    const pool = strong.length >= 3 ? strong : candidates;
    if (pool.length < 3) return null;

    // Pick top 3 with compatible module sizes
    let bestTriplet = null;
    let bestScore = Infinity;
    const limit = Math.min(pool.length, 8);
    for (let i = 0; i < limit; i++) {
      for (let j = i + 1; j < limit; j++) {
        for (let k = j + 1; k < limit; k++) {
          const a = pool[i], b = pool[j], c = pool[k];
          const avgMod = (a.mod + b.mod + c.mod) / 3;
          const modDiff = Math.max(Math.abs(a.mod - avgMod), Math.abs(b.mod - avgMod), Math.abs(c.mod - avgMod)) / avgMod;
          if (modDiff > 0.35) continue;
          const score = modDiff - (a.count + b.count + c.count) * 0.001;
          if (score < bestScore) { bestScore = score; bestTriplet = [a, b, c]; }
        }
      }
    }
    if (!bestTriplet) return null;

    // Order into TL, TR, BL using longest side (hypotenuse = TR..BL) and cross product
    const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
    const d01 = dist(bestTriplet[0], bestTriplet[1]);
    const d02 = dist(bestTriplet[0], bestTriplet[2]);
    const d12 = dist(bestTriplet[1], bestTriplet[2]);

    let tl, p1, p2;
    if (d12 >= d01 && d12 >= d02) { tl = bestTriplet[0]; p1 = bestTriplet[1]; p2 = bestTriplet[2]; }
    else if (d02 >= d01 && d02 >= d12) { tl = bestTriplet[1]; p1 = bestTriplet[0]; p2 = bestTriplet[2]; }
    else { tl = bestTriplet[2]; p1 = bestTriplet[0]; p2 = bestTriplet[1]; }

    // Cross product (p1 - tl) x (p2 - tl): in screen coords (y down), TR->BL is positive when TL->TR is clockwise from TL->BL
    const cross = (p1.x - tl.x) * (p2.y - tl.y) - (p1.y - tl.y) * (p2.x - tl.x);
    const tr = cross > 0 ? p1 : p2;
    const bl = cross > 0 ? p2 : p1;
    return { tl, tr, bl };
  }

  function decodeMatrixFromFinders(bin, w, h, finders) {
    const { tl, tr, bl } = finders;
    const avgMod = (tl.mod + tr.mod + bl.mod) / 3;
    const dX = Math.hypot(tr.x - tl.x, tr.y - tl.y);
    const dY = Math.hypot(bl.x - tl.x, bl.y - tl.y);
    const estN = Math.round(((dX + dY) / 2) / avgMod) + 7;
    const estV = Math.max(1, Math.min(15, Math.round((estN - 17) / 4)));

    // Try estimated version first, then neighbors +-1
    const versionsToTry = [estV];
    if (estV > 1) versionsToTry.push(estV - 1);
    if (estV < 15) versionsToTry.push(estV + 1);

    for (const v of versionsToTry) {
      const N = 17 + 4 * v;
      const span = N - 7;
      const uxX = (tr.x - tl.x) / span, uxY = (tr.y - tl.y) / span;
      const uyX = (bl.x - tl.x) / span, uyY = (bl.y - tl.y) / span;
      const originX = tl.x - 3.5 * uxX - 3.5 * uyX;
      const originY = tl.y - 3.5 * uxY - 3.5 * uyY;

      const mat = Array.from({ length: N }, () => new Uint8Array(N));
      for (let r = 0; r < N; r++) {
        for (let c = 0; c < N; c++) {
          const sx = Math.round(originX + (c + 0.5) * uxX + (r + 0.5) * uyX);
          const sy = Math.round(originY + (c + 0.5) * uxY + (r + 0.5) * uyY);
          if (sx >= 0 && sx < w && sy >= 0 && sy < h) {
            mat[r][c] = bin[sy * w + sx];
          }
        }
      }

      // Read format info copy 1 and copy 2
      let fmt1 = 0;
      for (let i = 0; i <= 5; i++) fmt1 = (fmt1 << 1) | mat[8][i];
      fmt1 = (fmt1 << 1) | mat[8][7];
      fmt1 = (fmt1 << 1) | mat[8][8];
      fmt1 = (fmt1 << 1) | mat[7][8];
      for (let i = 5; i >= 0; i--) fmt1 = (fmt1 << 1) | mat[i][8];

      let fmt2 = 0;
      for (let i = 0; i <= 6; i++) fmt2 = (fmt2 << 1) | mat[N - 1 - i][8];
      for (let i = 0; i <= 7; i++) fmt2 = (fmt2 << 1) | mat[8][N - 8 + i];

      let bestFmt = null, bestDist = 99;
      for (const f of FORMAT_TABLE) {
        const d1 = hamming(fmt1, f.bits);
        const d2 = hamming(fmt2, f.bits);
        const d = Math.min(d1, d2);
        if (d < bestDist) { bestDist = d; bestFmt = f; }
      }
      if (!bestFmt || bestDist > 3) continue;

      const text = extractAndDecodeBits(mat, N, v, bestFmt.ec, bestFmt.mask);
      if (text !== null) return text;
    }
    return null;
  }

  function extractAndDecodeBits(mat, N, v, ecBits, mask) {
    const isFunc = Array.from({ length: N }, () => new Uint8Array(N));
    const markRect = (r0, c0, r1, c1) => {
      for (let r = Math.max(0, r0); r <= Math.min(N - 1, r1); r++) {
        for (let c = Math.max(0, c0); c <= Math.min(N - 1, c1); c++) isFunc[r][c] = 1;
      }
    };
    markRect(0, 0, 8, 8);
    markRect(0, N - 8, 8, N - 1);
    markRect(N - 8, 0, N - 1, 8);
    for (let i = 8; i < N - 8; i++) { isFunc[6][i] = 1; isFunc[i][6] = 1; }

    const pos = ALIGN_POS[v];
    for (let i = 0; i < pos.length; i++) for (let j = 0; j < pos.length; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === pos.length - 1) || (i === pos.length - 1 && j === 0)) continue;
      markRect(pos[i] - 2, pos[j] - 2, pos[i] + 2, pos[j] + 2);
    }
    if (v >= 7) {
      markRect(0, N - 11, 5, N - 9);
      markRect(N - 11, 0, N - 9, 5);
    }

    // Zigzag read raw codewords
    const bits = [];
    for (let right = N - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let step = 0; step < N; step++) {
        for (let j = 0; j < 2; j++) {
          const c = right - j;
          const upward = ((right + 1) & 2) === 0;
          const r = upward ? N - 1 - step : step;
          if (!isFunc[r][c]) {
            let bit = mat[r][c];
            if (maskFn(mask, r, c)) bit ^= 1;
            bits.push(bit);
          }
        }
      }
    }

    const totalCW = Math.floor(bits.length / 8);
    const rawCW = new Uint8Array(totalCW);
    for (let i = 0; i < totalCW; i++) {
      let b = 0;
      for (let j = 0; j < 8; j++) b = (b << 1) | bits[i * 8 + j];
      rawCW[i] = b;
    }

    const table = EC_TABLES[ecBits];
    if (!table || !table[v]) return null;
    const [ecPerBlock, g1Count, g1Len, g2Count, g2Len] = table[v];
    const numBlocks = g1Count + g2Count;
    const expectedTotal = g1Count * (g1Len + ecPerBlock) + g2Count * (g2Len + ecPerBlock);
    if (rawCW.length < expectedTotal) return null;

    // De-interleave data and EC codewords into blocks
    const blocks = [];
    for (let i = 0; i < g1Count; i++) blocks.push(new Uint8Array(g1Len + ecPerBlock));
    for (let i = 0; i < g2Count; i++) blocks.push(new Uint8Array(g2Len + ecPerBlock));

    let idx = 0;
    const maxDataLen = Math.max(g1Len, g2Len);
    for (let posI = 0; posI < maxDataLen; posI++) {
      for (let b = 0; b < numBlocks; b++) {
        const dLen = b < g1Count ? g1Len : g2Len;
        if (posI < dLen) blocks[b][posI] = rawCW[idx++];
      }
    }
    for (let posI = 0; posI < ecPerBlock; posI++) {
      for (let b = 0; b < numBlocks; b++) {
        const dLen = b < g1Count ? g1Len : g2Len;
        blocks[b][dLen + posI] = rawCW[idx++];
      }
    }

    // Run full Reed-Solomon error correction per block
    const dataBytes = [];
    for (let b = 0; b < numBlocks; b++) {
      const corrected = rsDecode(blocks[b], ecPerBlock);
      if (!corrected) return null;
      for (let k = 0; k < corrected.length; k++) dataBytes.push(corrected[k]);
    }

    return parseBitstream(dataBytes, v);
  }

  function parseBitstream(bytes, v) {
    let bitPos = 0;
    const read = (n) => {
      if (bitPos + n > bytes.length * 8) return -1;
      let val = 0;
      for (let i = 0; i < n; i++) {
        const b = bytes[bitPos >>> 3];
        val = (val << 1) | ((b >>> (7 - (bitPos & 7))) & 1);
        bitPos++;
      }
      return val;
    };

    const out = [];
    const dec = new TextDecoder("utf-8", { fatal: false });
    const ALPHANUM = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";

    while (bitPos + 4 <= bytes.length * 8) {
      const mode = read(4);
      if (mode === 0 || mode === -1) break;
      if (mode === 0b0100) { // Byte mode
        const count = read(v <= 9 ? 8 : 16);
        if (count < 0) return null;
        const arr = new Uint8Array(count);
        for (let i = 0; i < count; i++) {
          const val = read(8);
          if (val < 0) return null;
          arr[i] = val;
        }
        out.push(dec.decode(arr));
      } else if (mode === 0b0010) { // Alphanumeric mode
        const count = read(v <= 9 ? 9 : 11);
        if (count < 0) return null;
        for (let i = 0; i < Math.floor(count / 2); i++) {
          const pair = read(11);
          if (pair < 0) return null;
          out.push(ALPHANUM[Math.floor(pair / 45)] + ALPHANUM[pair % 45]);
        }
        if (count % 2 === 1) {
          const single = read(6);
          if (single < 0) return null;
          out.push(ALPHANUM[single]);
        }
      } else if (mode === 0b0001) { // Numeric mode
        const count = read(v <= 9 ? 10 : 12);
        if (count < 0) return null;
        for (let i = 0; i < Math.floor(count / 3); i++) {
          const t = read(10);
          if (t < 0) return null;
          out.push(String(t).padStart(3, "0"));
        }
        const rem = count % 3;
        if (rem === 2) out.push(String(read(7)).padStart(2, "0"));
        else if (rem === 1) out.push(String(read(4)));
      } else {
        // Unsupported mode for plain capsules
        break;
      }
    }
    return out.length ? out.join("") : null;
  }

  function decodeCanvasPureJS(canvas) {
    const w = canvas.width, h = canvas.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const imgData = ctx.getImageData(0, 0, w, h);
    const bin = toBinary(imgData, w, h);
    const finders = findFinders(bin, w, h);
    if (!finders) return null;
    return decodeMatrixFromFinders(bin, w, h, finders);
  }

  async function decodeFromImageSource(source) {
    // Path 1: Native hardware BarcodeDetector when supported
    if (typeof window !== "undefined" && "BarcodeDetector" in window) {
      try {
        const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
        const results = await detector.detect(source);
        if (results && results.length > 0 && results[0].rawValue) {
          return results[0].rawValue;
        }
      } catch {
        // Fall through to pure-JS offline decoder
      }
    }

    // Path 2: Pure-JS offline decoder with full RS error correction
    const srcW = source.videoWidth || source.naturalWidth || source.width;
    const srcH = source.videoHeight || source.naturalHeight || source.height;
    if (!srcW || !srcH) return null;

    const maxDim = 1100;
    const scale = Math.max(srcW, srcH) > maxDim ? maxDim / Math.max(srcW, srcH) : 1;
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(srcW * scale));
    c.height = Math.max(1, Math.round(srcH * scale));
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(source, 0, 0, c.width, c.height);

    const hit = decodeCanvasPureJS(c);
    if (hit) return hit;

    // Retry at tighter scale for very high-res photos
    if (c.width > 640) {
      const c2 = document.createElement("canvas");
      const s2 = 640 / Math.max(c.width, c.height);
      c2.width = Math.round(c.width * s2);
      c2.height = Math.round(c.height * s2);
      c2.getContext("2d", { willReadFrequently: true }).drawImage(c, 0, 0, c2.width, c2.height);
      return decodeCanvasPureJS(c2);
    }
    return null;
  }

  function decodeFromFile(file) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type.startsWith("image/")) return reject(new Error("INVALID_IMAGE"));
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = async () => {
        try {
          const text = await decodeFromImageSource(img);
          URL.revokeObjectURL(url);
          resolve(text);
        } catch (err) {
          URL.revokeObjectURL(url);
          reject(err);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("IMAGE_DECODE_ERROR"));
      };
      img.src = url;
    });
  }

  global.CERALUM.QRDecoder = {
    rsDecode,
    decodeCanvasPureJS,
    decodeFromImageSource,
    decodeFromFile
  };
})(window);
