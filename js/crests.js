(function (global) {
  "use strict";
  global.CERALUM = global.CERALUM || {};

  function drawCircle(ctx, x, y, r, fill, stroke, lw) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1.5; ctx.stroke(); }
  }

  function poly(ctx, pts, close) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    if (close) ctx.closePath();
  }

  /**
   * 12 original Japanese Kamon-inspired geometric crests.
   * Each draws inside circle centered at (cx, cy) with radius r.
   */
  const CRESTS = [
    {
      id: "tomoe", code: 0, nameKey: "crest_tomoe",
      draw(ctx, cx, cy, r, fg, accent) {
        drawCircle(ctx, cx, cy, r * 0.92, null, fg, r * 0.085);
        for (let i = 0; i < 3; i++) {
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate((i * Math.PI * 2) / 3 - Math.PI / 2);
          ctx.fillStyle = i === 0 ? accent : fg;
          ctx.beginPath();
          ctx.arc(0, -r * 0.34, r * 0.25, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.62, -Math.PI * 0.42, Math.PI * 0.22, false);
          ctx.arc(r * 0.14, -r * 0.14, r * 0.35, Math.PI * 0.35, -Math.PI * 0.55, true);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        drawCircle(ctx, cx, cy, r * 0.12, fg);
      }
    },
    {
      id: "kikyo", code: 1, nameKey: "crest_kikyo",
      draw(ctx, cx, cy, r, fg, accent) {
        drawCircle(ctx, cx, cy, r * 0.92, null, fg, r * 0.075);
        for (let i = 0; i < 5; i++) {
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate((i * Math.PI * 2) / 5 - Math.PI / 2);
          ctx.beginPath();
          ctx.moveTo(0, -r * 0.12);
          ctx.quadraticCurveTo(r * 0.32, -r * 0.38, 0, -r * 0.78);
          ctx.quadraticCurveTo(-r * 0.32, -r * 0.38, 0, -r * 0.12);
          ctx.closePath();
          ctx.fillStyle = fg;
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(0, -r * 0.2);
          ctx.lineTo(0, -r * 0.56);
          ctx.strokeStyle = "#0A0E17";
          ctx.lineWidth = r * 0.055;
          ctx.stroke();
          ctx.restore();
        }
        drawCircle(ctx, cx, cy, r * 0.14, accent);
      }
    },
    {
      id: "hishi", code: 2, nameKey: "crest_hishi",
      draw(ctx, cx, cy, r, fg, accent) {
        drawCircle(ctx, cx, cy, r * 0.92, null, fg, r * 0.075);
        const offsets = [[0, -0.34], [0.34, 0], [0, 0.34], [-0.34, 0]];
        offsets.forEach(([ox, oy], idx) => {
          const px = cx + ox * r, py = cy + oy * r, d = r * 0.27;
          poly(ctx, [[px, py - d], [px + d * 0.85, py], [px, py + d], [px - d * 0.85, py]], true);
          ctx.fillStyle = idx % 2 === 0 ? fg : accent;
          ctx.fill();
          const id = r * 0.09;
          poly(ctx, [[px, py - id], [px + id * 0.85, py], [px, py + id], [px - id * 0.85, py]], true);
          ctx.fillStyle = "#0A0E17";
          ctx.fill();
        });
      }
    },
    {
      id: "kikko", code: 3, nameKey: "crest_kikko",
      draw(ctx, cx, cy, r, fg, accent) {
        const hex = (rad) => {
          const pts = [];
          for (let i = 0; i < 6; i++) {
            const a = (i * Math.PI) / 3 - Math.PI / 2;
            pts.push([cx + Math.cos(a) * rad, cy + Math.sin(a) * rad]);
          }
          return pts;
        };
        poly(ctx, hex(r * 0.9), true);
        ctx.strokeStyle = fg; ctx.lineWidth = r * 0.11; ctx.stroke();
        poly(ctx, hex(r * 0.62), true);
        ctx.strokeStyle = fg; ctx.lineWidth = r * 0.07; ctx.stroke();
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3 - Math.PI / 2;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(a) * r * 0.26, cy + Math.sin(a) * r * 0.26);
          ctx.lineTo(cx + Math.cos(a) * r * 0.62, cy + Math.sin(a) * r * 0.62);
          ctx.strokeStyle = accent; ctx.lineWidth = r * 0.06; ctx.stroke();
        }
        drawCircle(ctx, cx, cy, r * 0.16, fg);
      }
    },
    {
      id: "kuyo", code: 4, nameKey: "crest_kuyo",
      draw(ctx, cx, cy, r, fg, accent) {
        drawCircle(ctx, cx, cy, r * 0.92, null, fg, r * 0.065);
        drawCircle(ctx, cx, cy, r * 0.24, accent);
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI * 2) / 8 - Math.PI / 2;
          drawCircle(ctx, cx + Math.cos(a) * r * 0.57, cy + Math.sin(a) * r * 0.57, r * 0.16, fg);
        }
      }
    },
    {
      id: "wachigai", code: 5, nameKey: "crest_wachigai",
      draw(ctx, cx, cy, r, fg, accent) {
        ctx.lineWidth = r * 0.12;
        drawCircle(ctx, cx - r * 0.25, cy, r * 0.52, null, fg, r * 0.11);
        drawCircle(ctx, cx + r * 0.25, cy, r * 0.52, null, accent, r * 0.11);
        // Subtle weave highlight
        ctx.beginPath();
        ctx.arc(cx - r * 0.25, cy, r * 0.52, -0.5, 0.35);
        ctx.strokeStyle = fg; ctx.lineWidth = r * 0.12; ctx.stroke();
        drawCircle(ctx, cx, cy, r * 0.1, fg);
      }
    },
    {
      id: "tsuki", code: 6, nameKey: "crest_tsuki",
      draw(ctx, cx, cy, r, fg, accent) {
        drawCircle(ctx, cx, cy, r * 0.92, null, fg, r * 0.07);
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy - r * 0.04, r * 0.56, 0, Math.PI * 2);
        ctx.fillStyle = fg; ctx.fill();
        ctx.beginPath();
        ctx.arc(cx, cy - r * 0.24, r * 0.48, 0, Math.PI * 2);
        ctx.fillStyle = "#0A0E17"; ctx.fill();
        ctx.restore();
        // Two wave arcs
        ctx.strokeStyle = accent; ctx.lineWidth = r * 0.08; ctx.lineCap = "round";
        for (let row = 0; row < 2; row++) {
          const y = cy + r * (0.46 + row * 0.16);
          ctx.beginPath();
          ctx.arc(cx - r * 0.22, y, r * 0.22, Math.PI * 1.15, Math.PI * 1.85);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(cx + r * 0.22, y, r * 0.22, Math.PI * 1.15, Math.PI * 1.85);
          ctx.stroke();
        }
      }
    },
    {
      id: "nichirin", code: 7, nameKey: "crest_nichirin",
      draw(ctx, cx, cy, r, fg, accent) {
        drawCircle(ctx, cx, cy, r * 0.92, null, fg, r * 0.07);
        for (let i = 0; i < 12; i++) {
          const a = (i * Math.PI * 2) / 12;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(a) * r * 0.42, cy + Math.sin(a) * r * 0.42);
          ctx.lineTo(cx + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.8);
          ctx.strokeStyle = i % 2 === 0 ? fg : accent;
          ctx.lineWidth = i % 2 === 0 ? r * 0.095 : r * 0.06;
          ctx.lineCap = "round";
          ctx.stroke();
        }
        drawCircle(ctx, cx, cy, r * 0.3, fg);
        drawCircle(ctx, cx, cy, r * 0.14, "#0A0E17");
      }
    },
    {
      id: "yahane", code: 8, nameKey: "crest_yahane",
      draw(ctx, cx, cy, r, fg, accent) {
        drawCircle(ctx, cx, cy, r * 0.92, null, fg, r * 0.075);
        [-Math.PI / 4, Math.PI / 4].forEach((rot, idx) => {
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(rot);
          ctx.strokeStyle = idx === 0 ? fg : accent;
          ctx.lineWidth = r * 0.09;
          ctx.beginPath(); ctx.moveTo(0, -r * 0.72); ctx.lineTo(0, r * 0.72); ctx.stroke();
          // Feather notches
          ctx.fillStyle = idx === 0 ? fg : accent;
          poly(ctx, [[0, -r * 0.72], [r * 0.16, -r * 0.48], [0, -r * 0.56], [-r * 0.16, -r * 0.48]], true);
          ctx.fill();
          poly(ctx, [[0, r * 0.34], [r * 0.18, r * 0.54], [r * 0.18, r * 0.7], [0, r * 0.52], [-r * 0.18, r * 0.7], [-r * 0.18, r * 0.54]], true);
          ctx.fill();
          ctx.restore();
        });
        drawCircle(ctx, cx, cy, r * 0.12, "#0A0E17");
        drawCircle(ctx, cx, cy, r * 0.07, fg);
      }
    },
    {
      id: "igeta", code: 9, nameKey: "crest_igeta",
      draw(ctx, cx, cy, r, fg, accent) {
        drawCircle(ctx, cx, cy, r * 0.92, null, fg, r * 0.07);
        ctx.strokeStyle = fg; ctx.lineWidth = r * 0.13; ctx.lineCap = "square";
        const s = r * 0.25, len = r * 0.62;
        ctx.beginPath();
        ctx.moveTo(cx - len, cy - s); ctx.lineTo(cx + len, cy - s);
        ctx.moveTo(cx - len, cy + s); ctx.lineTo(cx + len, cy + s);
        ctx.moveTo(cx - s, cy - len); ctx.lineTo(cx - s, cy + len);
        ctx.moveTo(cx + s, cy - len); ctx.lineTo(cx + s, cy + len);
        ctx.stroke();
        poly(ctx, [[cx, cy - r * 0.14], [cx + r * 0.14, cy], [cx, cy + r * 0.14], [cx - r * 0.14, cy]], true);
        ctx.fillStyle = accent; ctx.fill();
      }
    },
    {
      id: "tsuru", code: 10, nameKey: "crest_tsuru",
      draw(ctx, cx, cy, r, fg, accent) {
        drawCircle(ctx, cx, cy, r * 0.92, null, fg, r * 0.075);
        // Symmetric geometric wings forming a circle
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.moveTo(cx, cy - r * 0.15);
        ctx.quadraticCurveTo(cx + r * 0.65, cy - r * 0.72, cx + r * 0.74, cy + r * 0.1);
        ctx.quadraticCurveTo(cx + r * 0.42, cy - r * 0.08, cx + r * 0.18, cy + r * 0.22);
        ctx.lineTo(cx, cy + r * 0.62);
        ctx.lineTo(cx - r * 0.18, cy + r * 0.22);
        ctx.quadraticCurveTo(cx - r * 0.42, cy - r * 0.08, cx - r * 0.74, cy + r * 0.1);
        ctx.quadraticCurveTo(cx - r * 0.65, cy - r * 0.72, cx, cy - r * 0.15);
        ctx.closePath();
        ctx.fill();
        // Head & crown
        ctx.beginPath();
        ctx.moveTo(cx, cy - r * 0.66);
        ctx.lineTo(cx + r * 0.1, cy - r * 0.12);
        ctx.lineTo(cx - r * 0.1, cy - r * 0.12);
        ctx.closePath();
        ctx.fillStyle = accent; ctx.fill();
        drawCircle(ctx, cx, cy - r * 0.62, r * 0.11, accent);
      }
    },
    {
      id: "seiki", code: 11, nameKey: "crest_seiki",
      draw(ctx, cx, cy, r, fg, accent) {
        drawCircle(ctx, cx, cy, r * 0.92, null, fg, r * 0.07);
        const tri = (offset) => {
          const pts = [];
          for (let i = 0; i < 3; i++) {
            const a = offset + (i * Math.PI * 2) / 3;
            pts.push([cx + Math.cos(a) * r * 0.72, cy + Math.sin(a) * r * 0.72]);
          }
          return pts;
        };
        poly(ctx, tri(-Math.PI / 2), true);
        ctx.strokeStyle = fg; ctx.lineWidth = r * 0.095; ctx.stroke();
        poly(ctx, tri(Math.PI / 2), true);
        ctx.strokeStyle = accent; ctx.lineWidth = r * 0.095; ctx.stroke();
        drawCircle(ctx, cx, cy, r * 0.17, fg);
        drawCircle(ctx, cx, cy, r * 0.08, "#0A0E17");
      }
    }
  ];

  function getById(id) {
    return CRESTS.find((c) => c.id === id) || CRESTS[0];
  }

  function getByCode(code) {
    const n = Number(code);
    return CRESTS.find((c) => c.code === n) || CRESTS[0];
  }

  function drawCrest(ctx, crestIdOrCode, cx, cy, r, fg, accent, customImg) {
    if (crestIdOrCode === "custom" && customImg && customImg.complete && customImg.naturalWidth > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.94, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
      const s = r * 1.88;
      ctx.drawImage(customImg, cx - s / 2, cy - s / 2, s, s);
      ctx.restore();
      drawCircle(ctx, cx, cy, r * 0.94, null, accent || fg, r * 0.07);
      return;
    }
    const c = typeof crestIdOrCode === "number" ? getByCode(crestIdOrCode) : getById(crestIdOrCode);
    c.draw(ctx, cx, cy, r, fg || "#F0F9FF", accent || "#38BDF8");
  }

  function renderPreviewCanvas(canvas, crestIdOrCode, customImg) {
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#0A0E17";
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, Math.min(w, h) * 0.48, 0, Math.PI * 2);
    ctx.fill();
    drawCrest(ctx, crestIdOrCode, w / 2, h / 2, Math.min(w, h) * 0.4, "#F0F9FF", "#38BDF8", customImg);
  }

  /**
   * Locally process user-uploaded PNG/SVG/JPG/WebP into a crisp 256x256 circular crest PNG.
   * When monochromeEtch is true, auto-detects foreground polarity and etches a silver-white Kamon stencil.
   */
  function processCustomCrestFile(file, monochromeEtch) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type.startsWith("image/")) {
        return reject(new Error("INVALID_IMAGE"));
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("READ_ERROR"));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("DECODE_ERROR"));
        img.onload = () => {
          const S = 256;
          const canvas = document.createElement("canvas");
          canvas.width = S; canvas.height = S;
          const ctx = canvas.getContext("2d");

          // Center square crop
          const minSide = Math.min(img.width, img.height);
          const sx = (img.width - minSide) / 2;
          const sy = (img.height - minSide) / 2;

          ctx.save();
          ctx.beginPath();
          ctx.arc(S / 2, S / 2, S * 0.46, 0, Math.PI * 2);
          ctx.clip();
          ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, S, S);
          ctx.restore();

          if (monochromeEtch) {
            const imgData = ctx.getImageData(0, 0, S, S);
            const d = imgData.data;
            let lumSum = 0, opaqueCount = 0;
            for (let i = 0; i < d.length; i += 4) {
              if (d[i + 3] > 60) {
                lumSum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
                opaqueCount++;
              }
            }
            const avgLum = opaqueCount > 0 ? lumSum / opaqueCount : 128;
            // If mostly bright background (e.g. black drawing on white paper), invert so ink becomes bright crest
            const invert = avgLum >= 128;
            const threshold = avgLum * 0.92;

            for (let i = 0; i < d.length; i += 4) {
              const a = d[i + 3];
              if (a < 40) { d[i + 3] = 0; continue; }
              const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
              const isInk = invert ? lum < threshold : lum > threshold;
              if (isInk) {
                d[i] = 240; d[i + 1] = 249; d[i + 2] = 255; d[i + 3] = Math.min(255, Math.round(a * 1.1));
              } else {
                d[i + 3] = 0;
              }
            }
            ctx.putImageData(imgData, 0, 0);
          }

          resolve(canvas.toDataURL("image/png"));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function loadImage(dataUrl) {
    return new Promise((resolve) => {
      if (!dataUrl) return resolve(null);
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    });
  }

  global.CERALUM.CRESTS = CRESTS;
  global.CERALUM.Crests = {
    getById,
    getByCode,
    drawCrest,
    renderPreviewCanvas,
    processCustomCrestFile,
    loadImage
  };
})(window);
