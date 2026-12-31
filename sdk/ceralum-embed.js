/**
 * CERALUM-V1 Drop-in Web Component SDK (Zero-Dependency, Shadow DOM)
 * Usage on any third-party website:
 *   <script src="https://ceralum.com/sdk/ceralum-embed.js"></script>
 *   <ceralum-seal capsule="CRL1:..." crest="tomoe" inscription="Time reveals all" theme="dark"></ceralum-seal>
 */
(function () {
  "use strict";
  if (typeof customElements === "undefined" || customElements.get("ceralum-seal")) return;

  const DIALECTS = [
    ["◈","⟐","⧖","⬡","⊞","⊗","◬","⍚","◉","⬢","⊡","⊕","△","▽","◇","⟁"],
    ["⌘","⌖","⍉","⍟","⌑","⌤","⌥","⌗","⍜","⍥","⍩","⊠","⊘","⊙","⊚","⊛"],
    ["⊹","⋇","⋈","⋉","⋊","⋮","⋯","⋰","⋱","╱","╲","╳","┼","┴","┬","┤"]
  ];

  // Minimal Level-H QR encoder (self-contained so third-party sites only need this 1 file)
  const QR = (function () {
    const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
    let x = 1;
    for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11D; }
    for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
    const mul = (a, b) => (a && b) ? EXP[LOG[a] + LOG[b]] : 0;
    const rsGen = (deg) => {
      let p = new Uint8Array([1]);
      for (let i = 0; i < deg; i++) {
        const n = new Uint8Array(p.length + 1), f = EXP[i];
        for (let j = 0; j < p.length; j++) { n[j] ^= p[j]; n[j + 1] ^= mul(p[j], f); }
        p = n;
      }
      return p;
    };
    const rs = (d, ec) => {
      const g = rsGen(ec), r = new Uint8Array(ec);
      for (let i = 0; i < d.length; i++) {
        const f = d[i] ^ r[0]; r.copyWithin(0, 1); r[ec - 1] = 0;
        if (f) for (let j = 0; j < ec; j++) r[j] ^= mul(g[j + 1], f);
      }
      return r;
    };
    const T = [
      null,
      [17,1,9,0,0],[28,1,16,0,0],[22,2,13,0,0],[16,4,9,0,0],[22,2,11,2,12],
      [28,4,15,0,0],[26,4,13,1,14],[26,4,14,2,15],[24,4,12,4,13],[28,6,15,2,16],
      [24,3,12,8,13],[28,7,14,4,15],[22,12,11,4,12],[24,11,12,5,13],[24,11,12,7,13]
    ];
    const AP = [
      null,[],[6,18],[6,22],[6,26],[6,30],[6,34],[6,22,38],[6,24,42],
      [6,26,46],[6,28,50],[6,30,54],[6,32,58],[6,34,62],[6,26,46,66],[6,26,48,70]
    ];
    const cap = (v) => T[v][1] * T[v][2] + T[v][3] * T[v][4];
    const maskFn = (m, r, c) => [
      (r+c)%2===0, r%2===0, c%3===0, (r+c)%3===0, (Math.floor(r/2)+Math.floor(c/3))%2===0,
      ((r*c)%2)+((r*c)%3)===0, (((r*c)%2)+((r*c)%3))%2===0, (((r+c)%2)+((r*c)%3))%2===0
    ][m];
    const fmt = (ec, m) => {
      const d = (ec << 3) | m; let r = d << 10;
      for (let i = 14; i >= 10; i--) if ((r >>> i) & 1) r ^= 0x537 << (i - 10);
      return ((d << 10) | r) ^ 0x5412;
    };
    const ver = (v) => {
      let r = v << 12;
      for (let i = 17; i >= 12; i--) if ((r >>> i) & 1) r ^= 0x1F25 << (i - 12);
      return (v << 12) | r;
    };
    return function encode(text) {
      const bytes = new TextEncoder().encode(text);
      let v = 1;
      while (v <= 15 && 4 + (v <= 9 ? 8 : 16) + bytes.length * 8 > cap(v) * 8) v++;
      if (v > 15) return null;
      const N = 17 + 4 * v, cLen = cap(v), bits = [];
      const push = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
      push(4, 4); push(bytes.length, v <= 9 ? 8 : 16);
      for (let i = 0; i < bytes.length; i++) push(bytes[i], 8);
      for (let i = 0; i < 4 && bits.length < cLen * 8; i++) bits.push(0);
      while (bits.length % 8) bits.push(0);
      const cw = new Uint8Array(cLen);
      for (let i = 0; i < bits.length / 8; i++) { let b = 0; for (let j = 0; j < 8; j++) b = (b << 1) | bits[i * 8 + j]; cw[i] = b; }
      for (let i = bits.length / 8, t = 1; i < cLen; i++, t ^= 1) cw[i] = t ? 0xEC : 0x11;
      const [ecN, g1C, g1L, g2C, g2L] = T[v], dB = [], eB = []; let o = 0;
      for (let i = 0; i < g1C; i++) { const b = cw.slice(o, o + g1L); o += g1L; dB.push(b); eB.push(rs(b, ecN)); }
      for (let i = 0; i < g2C; i++) { const b = cw.slice(o, o + g2L); o += g2L; dB.push(b); eB.push(rs(b, ecN)); }
      const out = [], ml = Math.max(g1L, g2L);
      for (let i = 0; i < ml; i++) for (const b of dB) if (i < b.length) out.push(b[i]);
      for (let i = 0; i < ecN; i++) for (const b of eB) out.push(b[i]);
      const base = Array.from({ length: N }, () => new Uint8Array(N));
      const fn = Array.from({ length: N }, () => new Uint8Array(N));
      const setF = (r, c, val) => { base[r][c] = val ? 1 : 0; fn[r][c] = 1; };
      const fnd = (tr, tc) => {
        for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
          const rr = tr + r, cc = tc + c; if (rr < 0 || rr >= N || cc < 0 || cc >= N) continue;
          setF(rr, cc, r>=0&&r<=6&&c>=0&&c<=6&&(r===0||r===6||c===0||c===6||(r>=2&&r<=4&&c>=2&&c<=4)));
        }
      };
      fnd(0,0); fnd(0,N-7); fnd(N-7,0);
      for (let i = 8; i < N - 8; i++) { setF(6,i,i%2===0); setF(i,6,i%2===0); }
      const ap = AP[v];
      for (let i = 0; i < ap.length; i++) for (let j = 0; j < ap.length; j++) {
        if ((i===0&&j===0)||(i===0&&j===ap.length-1)||(i===ap.length-1&&j===0)) continue;
        for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) setF(ap[i]+dr, ap[j]+dc, Math.max(Math.abs(dr),Math.abs(dc))!==1);
      }
      setF(4*v+9,8,1);
      for (let i = 0; i <= 8; i++) if (i!==6) { fn[8][i]=1; fn[i][8]=1; }
      for (let i = 0; i < 8; i++) { fn[8][N-1-i]=1; if (i<7) fn[N-1-i][8]=1; }
      if (v >= 7) for (let i = 0; i < 18; i++) { const a=Math.floor(i/3), b=i%3; fn[a][N-11+b]=1; fn[N-11+b][a]=1; }
      let bi = 0, tot = out.length * 8;
      for (let right = N - 1; right >= 1; right -= 2) {
        if (right === 6) right = 5;
        for (let s = 0; s < N; s++) for (let j = 0; j < 2; j++) {
          const c = right - j, up = ((right + 1) & 2) === 0, r = up ? N - 1 - s : s;
          if (!fn[r][c]) base[r][c] = bi < tot ? ((out[bi >>> 3] >>> (7 - (bi++ & 7))) & 1) : 0;
        }
      }
      const m = 0, mat = base.map((row) => new Uint8Array(row));
      for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (!fn[r][c] && maskFn(m, r, c)) mat[r][c] ^= 1;
      const fb = fmt(2, m), b = (i) => (fb >>> i) & 1;
      for (let i = 0; i <= 5; i++) mat[8][i] = b(14 - i);
      mat[8][7]=b(8); mat[8][8]=b(7); mat[7][8]=b(6);
      for (let i = 0; i <= 5; i++) mat[5 - i][8] = b(5 - i);
      for (let i = 0; i <= 6; i++) mat[N - 1 - i][8] = b(14 - i);
      for (let i = 0; i <= 7; i++) mat[8][N - 8 + i] = b(7 - i);
      if (v >= 7) {
        const vb = ver(v);
        for (let i = 0; i < 18; i++) { const bt=(vb>>>i)&1, a=Math.floor(i/3), c2=i%3; mat[a][N-11+c2]=bt; mat[N-11+c2][a]=bt; }
      }
      return { v, N, mat };
    };
  })();

  function parseRuneFromCapsule(capsule) {
    try {
      if (!capsule || !capsule.startsWith("CRL1:")) return "◈⟐⧖⬡-⊞⊗◬⍚-◉⬢⊡⊕-△▽◇⟁";
      const s = capsule.slice(5).replace(/-/g, "+").replace(/_/g, "/");
      const bin = atob(s + "=".repeat((4 - (s.length % 4)) % 4));
      if (bin.length < 21) return "◈⟐⧖⬡-⊞⊗◬⍚-◉⬢⊡⊕-△▽◇⟁";
      const dIdx = bin.charCodeAt(0) & 0x0f;
      const syms = DIALECTS[dIdx] || DIALECTS[0];
      const chars = [];
      for (let i = 13; i < 21; i++) {
        const byte = bin.charCodeAt(i);
        chars.push(syms[(byte >>> 4) & 0xf], syms[byte & 0xf]);
      }
      return [0,4,8,12].map((k) => chars.slice(k, k + 4).join("")).join("-");
    } catch {
      return "◈⟐⧖⬡-⊞⊗◬⍚-◉⬢⊡⊕-△▽◇⟁";
    }
  }

  class CeralumSealElement extends HTMLElement {
    static get observedAttributes() {
      return ["capsule", "crest", "inscription", "theme", "verify-url"];
    }
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
    }
    connectedCallback() { this.render(); }
    attributeChangedCallback() { this.render(); }
    render() {
      const capsule = (this.getAttribute("capsule") || "").trim();
      const inscription = (this.getAttribute("inscription") || "").trim().slice(0, 28);
      const theme = this.getAttribute("theme") === "light" ? "light" : "dark";
      const verifyBase = this.getAttribute("verify-url") || "https://ceralum.com/";
      const rune = parseRuneFromCapsule(capsule);
      const verifyHref = verifyBase + (capsule ? "#unseal=" + encodeURIComponent(capsule) : "");

      const bg = theme === "light" ? "#F8FAFC" : "#0B1120";
      const border = theme === "light" ? "#CBD5E1" : "rgba(56,189,248,0.32)";
      const fg = theme === "light" ? "#0F172A" : "#E0F2FE";
      const muted = theme === "light" ? "#475569" : "#94A3B8";
      const accent = "#0284C7";

      this.shadowRoot.innerHTML = `
        <style>
          :host { display: inline-block; max-width: 280px; width: 100%; font-family: system-ui, -apple-system, sans-serif; }
          .card { background: ${bg}; border: 1px solid ${border}; border-radius: 16px; padding: 14px; text-align: center; box-sizing: border-box; }
          .top { display: flex; justify-content: space-between; align-items: center; font-size: 11px; color: ${muted}; font-family: ui-monospace, monospace; letter-spacing: 0.06em; margin-bottom: 8px; }
          .rune { font-family: "Segoe UI Symbol","Apple Symbols","Noto Sans Symbols",ui-monospace,monospace; font-size: 14px; font-weight: 700; color: ${theme === "light" ? "#0369A1" : "#38BDF8"}; letter-spacing: 0.08em; margin-bottom: 10px; word-break: break-all; }
          .qrwrap { background: #FFFFFF; border-radius: 12px; padding: 8px; display: inline-block; line-height: 0; }
          canvas { width: 184px; height: 184px; display: block; image-rendering: pixelated; }
          .inscr { font-size: 12px; color: ${fg}; margin: 10px 0 8px; min-height: 16px; }
          .link { display: inline-block; font-size: 11px; font-family: ui-monospace, monospace; color: ${theme === "light" ? accent : "#38BDF8"}; text-decoration: none; border: 1px solid ${border}; border-radius: 8px; padding: 4px 10px; }
          .link:hover { opacity: 0.85; }
        </style>
        <div class="card">
          <div class="top"><span>CERALUM // V1</span><span>SEALED</span></div>
          <div class="rune">${rune}</div>
          <div class="qrwrap"><canvas width="220" height="220"></canvas></div>
          ${inscription ? `<div class="inscr">“ ${inscription.replace(/[<>]/g, "")} ”</div>` : ""}
          <a class="link" href="${verifyHref}" target="_blank" rel="noopener noreferrer">Scan or Verify →</a>
        </div>
      `;

      const canvas = this.shadowRoot.querySelector("canvas");
      const qr = capsule ? QR(capsule) : null;
      if (!canvas || !qr) return;
      const ctx = canvas.getContext("2d");
      const S = canvas.width, quiet = 4, cell = S / (qr.N + quiet * 2);
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, S, S);
      ctx.fillStyle = "#090D16";
      for (let r = 0; r < qr.N; r++) {
        for (let c = 0; c < qr.N; c++) {
          if (qr.mat[r][c]) {
            const mx = Math.floor((quiet + c) * cell);
            const my = Math.floor((quiet + r) * cell);
            ctx.fillRect(mx, my, Math.ceil((quiet + c + 1) * cell) - mx, Math.ceil((quiet + r + 1) * cell) - my);
          }
        }
      }
      // Subtle center wax-seal dot (minimal occlusion, Level-H safe)
      const cx = S / 2, cy = S / 2, cr = S * 0.075;
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath(); ctx.arc(cx, cy, cr + 3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#0A0E17";
      ctx.beginPath(); ctx.arc(cx, cy, cr, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#38BDF8"; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = "#F0F9FF";
      ctx.beginPath(); ctx.arc(cx, cy, cr * 0.35, 0, Math.PI * 2); ctx.fill();
    }
  }

  customElements.define("ceralum-seal", CeralumSealElement);
})();
