(function () {
  "use strict";

  const C = window.CERALUM;
  const CFG = C.CONFIG;
  const Crests = C.Crests;
  const Crypto = C.Crypto;
  const QR = C.QR;
  const QRDecoder = C.QRDecoder;
  const I18N = C.I18N;
  const t = I18N.t;

  const $ = (id) => document.getElementById(id);

  const state = {
    member: null,
    selectedRegCrest: "tomoe",
    customCrestDataUrl: null,
    customCrestImg: null,
    dialectIdx: 0,
    centerMode: "crest",
    latestSeal: null,      // { capsule, glyph, keys, meaning, qrData, dateStr, inscription, stampText }
    loadedCapsule: "",
    loadedGlyph: "",
    loadedDialect: 0,
    camStream: null,
    camRaf: null,
    camScanning: false,
    runeTimer: null,
    morphTimer: null,
    unsealStatus: "idle",  // idle | verified | failed
    unsealPayload: null
  };

  function toast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove("show"), 2300);
  }

  function todayStr() {
    return new Date().toISOString().slice(0, 10);
  }

  /* =========================================================================
   * Storage Helpers (localStorage only — zero server!)
   * ========================================================================= */
  function saveMemberLocal() {
    try {
      if (state.member) localStorage.setItem(CFG.storageKeys.member, JSON.stringify(state.member));
      else localStorage.removeItem(CFG.storageKeys.member);
      if (state.customCrestDataUrl) localStorage.setItem(CFG.storageKeys.customCrest, state.customCrestDataUrl);
      else localStorage.removeItem(CFG.storageKeys.customCrest);
    } catch {}
  }

  async function restoreMemberLocal() {
    try {
      const customUrl = localStorage.getItem(CFG.storageKeys.customCrest);
      if (customUrl) {
        state.customCrestDataUrl = customUrl;
        state.customCrestImg = await Crests.loadImage(customUrl);
      }
      const raw = localStorage.getItem(CFG.storageKeys.member);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.siteCode) {
          parsed.identityRune = await Crypto.deriveIdentityRune(parsed.siteCode, 0);
          state.member = parsed;
        }
      }
    } catch {}
  }

  /* =========================================================================
   * i18n Rendering
   * ========================================================================= */
  function initLangSelect() {
    const sel = $("lang-select");
    sel.innerHTML = "";
    CFG.supportedLangs.forEach((l) => {
      const opt = document.createElement("option");
      opt.value = l.code;
      opt.textContent = l.label;
      sel.appendChild(opt);
    });
    sel.value = I18N.getLang();
    sel.addEventListener("change", () => {
      I18N.setLang(sel.value);
      applyI18n();
    });
  }

  function applyI18n() {
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      el.textContent = t(el.getAttribute("data-i18n"));
    });
    document.querySelectorAll("[data-i18n-ph]").forEach((el) => {
      el.setAttribute("placeholder", t(el.getAttribute("data-i18n-ph")));
    });
    $("lang-select").value = I18N.getLang();
    renderCrestGrid("reg-crest-grid", state.selectedRegCrest, onPickRegCrest);
    renderCrestGrid("modal-crest-grid", state.member ? state.member.crestId : "tomoe", onPickModalCrest);
    updateUnsealStatusUI();
    renderPoster();
    renderReceipt();
    updateSdkPreview();
  }

  /* =========================================================================
   * Kamon Crest Grids & Custom Upload
   * ========================================================================= */
  function renderCrestGrid(containerId, activeId, onPick) {
    const grid = $(containerId);
    if (!grid) return;
    grid.innerHTML = "";

    C.CRESTS.forEach((crest) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "crest-item" + (activeId === crest.id ? " selected" : "");
      const cv = document.createElement("canvas");
      cv.width = 84; cv.height = 84;
      Crests.renderPreviewCanvas(cv, crest.id, null);
      const label = document.createElement("span");
      label.textContent = t(crest.nameKey);
      btn.appendChild(cv);
      btn.appendChild(label);
      btn.addEventListener("click", () => onPick(crest.id, crest.code));
      grid.appendChild(btn);
    });

    if (state.customCrestDataUrl) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "crest-item" + (activeId === "custom" ? " selected" : "");
      const cv = document.createElement("canvas");
      cv.width = 84; cv.height = 84;
      Crests.renderPreviewCanvas(cv, "custom", state.customCrestImg);
      const label = document.createElement("span");
      label.textContent = "Custom";
      btn.appendChild(cv);
      btn.appendChild(label);
      btn.addEventListener("click", () => onPick("custom", 0));
      grid.appendChild(btn);
    }
  }

  function onPickRegCrest(id) {
    state.selectedRegCrest = id;
    renderCrestGrid("reg-crest-grid", id, onPickRegCrest);
  }

  function onPickModalCrest(id, code) {
    if (!state.member) return;
    state.member.crestId = id;
    state.member.crestCode = id === "custom" ? 0 : code;
    if (state.member.passToken && state.member.passToken.startsWith(CFG.passPrefix) && state.member.secretB64u) {
      state.member.passToken = CFG.passPrefix + state.member.siteCode + ":" + state.member.crestCode + ":" + state.member.secretB64u;
    }
    saveMemberLocal();
    updateMemberUI();
    renderPassModal();
    renderPoster();
  }

  async function handleCustomCrestUpload(file, etch, targetContext) {
    try {
      const dataUrl = await Crests.processCustomCrestFile(file, etch);
      state.customCrestDataUrl = dataUrl;
      state.customCrestImg = await Crests.loadImage(dataUrl);

      if (targetContext === "reg") {
        state.selectedRegCrest = "custom";
        const wrap = $("reg-custom-preview-wrap");
        wrap.classList.remove("hidden");
        Crests.renderPreviewCanvas($("reg-custom-preview"), "custom", state.customCrestImg);
        renderCrestGrid("reg-crest-grid", "custom", onPickRegCrest);
      } else if (state.member) {
        state.member.crestId = "custom";
        saveMemberLocal();
        updateMemberUI();
        renderPassModal();
        renderPoster();
      }
      toast("Custom Kamon crest loaded locally");
    } catch {
      toast(t("scanNotFound"));
    }
  }

  /* =========================================================================
   * Member Registration, Login, Logout & Pass Modal
   * ========================================================================= */
  function updateMemberUI() {
    const loggedIn = Boolean(state.member);
    $("btn-header-member").classList.toggle("hidden", loggedIn);
    $("header-member-pill").classList.toggle("hidden", !loggedIn);
    $("member-gate").classList.toggle("hidden", loggedIn);
    $("forge-workspace").classList.toggle("hidden", !loggedIn);

    if (loggedIn) {
      $("header-site-code").textContent = state.member.siteCode;
      $("bar-site-code").textContent = state.member.siteCode;
      $("bar-id-rune").textContent = state.member.identityRune;
      $("f-site").value = state.member.siteCode;
      if (!$("u-site").value) $("u-site").value = state.member.siteCode;
      Crests.renderPreviewCanvas($("header-crest-canvas"), state.member.crestId, state.customCrestImg);
      Crests.renderPreviewCanvas($("bar-crest-canvas"), state.member.crestId, state.customCrestImg);
    }
  }

  function renderPassModal() {
    if (!state.member) return;
    $("modal-pass-token").value = state.member.passToken || state.member.siteCode;
    QR.renderMemberPassCard($("modal-pass-canvas"), state.member, state.customCrestImg);
    renderCrestGrid("modal-crest-grid", state.member.crestId, onPickModalCrest);
  }

  function openPassModal() {
    if (!state.member) return;
    renderPassModal();
    $("pass-modal").classList.remove("hidden");
  }

  function closePassModal() {
    $("pass-modal").classList.add("hidden");
  }

  async function handleOneClickRegister() {
    const isCustom = state.selectedRegCrest === "custom" && Boolean(state.customCrestDataUrl);
    const code = isCustom ? 0 : Crests.getById(state.selectedRegCrest).code;
    state.member = await Crypto.generateMember(code, isCustom);
    saveMemberLocal();
    updateMemberUI();
    openPassModal();
    if (!$("f-date").value) $("f-date").value = todayStr();
    // Auto-create an initial sample seal so the workspace feels alive right away
    if (!state.latestSeal) {
      $("f-meaning").value = "";
      $("f-creator").value = "";
      $("f-pass").value = "";
      $("f-event").value = "";
    }
  }

  async function handleLoginText(raw) {
    try {
      const m = await Crypto.parseMemberPass(raw);
      if (state.customCrestDataUrl && !raw.startsWith(CFG.passPrefix)) {
        // leave default crest
      }
      state.member = m;
      saveMemberLocal();
      updateMemberUI();
      $("login-err").classList.add("hidden");
      $("login-input").value = "";
      toast(m.siteCode);
    } catch {
      $("login-err").textContent = t("loginErr");
      $("login-err").classList.remove("hidden");
    }
  }

  function handleLogout() {
    state.member = null;
    state.latestSeal = null;
    saveMemberLocal();
    updateMemberUI();
    clearSensitiveForgeFields();
    switchTab("forge");
  }

  /* =========================================================================
   * Tab Navigation
   * ========================================================================= */
  function switchTab(tabName) {
    if (tabName !== "scan") stopCamera();
    document.querySelectorAll(".tab-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === tabName);
    });
    document.querySelectorAll(".tab-panel").forEach((p) => {
      p.classList.toggle("active", p.id === "panel-" + tabName);
    });
    if (tabName === "sdk") updateSdkPreview();
  }

  /* =========================================================================
   * Forge Workspace (5-Key Local Sealing)
   * ========================================================================= */
  function updateByteCounter() {
    const n = Crypto.utf8ByteLength($("f-meaning").value);
    const el = $("f-bytes");
    el.textContent = n + " / " + CFG.maxMeaningBytes + " bytes";
    el.className = "mono text-xs " + (n > CFG.maxMeaningBytes ? "text-err" : "text-muted");
  }

  function animateRuneScramble(el, finalRune, dialectIdx) {
    clearInterval(state.runeTimer);
    const syms = C.DIALECTS[dialectIdx].symbols;
    let f = 0;
    state.runeTimer = setInterval(() => {
      f++;
      if (f >= 12) { clearInterval(state.runeTimer); el.textContent = finalRune; return; }
      const k = Math.floor((f / 12) * finalRune.length);
      let out = "";
      for (let i = 0; i < finalRune.length; i++) {
        out += (finalRune[i] === "-" || i < k) ? finalRune[i] : syms[Math.floor(Math.random() * syms.length)];
      }
      el.textContent = out;
    }, 26);
  }

  function renderPoster() {
    if (!state.latestSeal || !state.member) return;
    QR.renderTotemPoster($("f-poster-canvas"), {
      qrData: state.latestSeal.qrData,
      glyph: state.latestSeal.glyph,
      idRune: state.member.identityRune,
      crestId: state.member.crestId,
      customCrestImg: state.customCrestImg,
      centerMode: state.centerMode,
      stampText: $("f-stamp").value,
      inscription: $("f-inscr").value,
      dateStr: state.latestSeal.dateStr
    });
  }

  function renderReceipt() {
    if (!state.latestSeal) {
      $("f-receipt-text").textContent = "";
      return;
    }
    const s = state.latestSeal;
    const k = s.keys;
    $("f-receipt-text").textContent = [
      "=== CERALUM-V1 SAFEKEEPING RECEIPT (LOCAL · ZERO-SERVER) ===",
      "Surface Rune   : " + s.glyph,
      "Personal Rune  : " + (state.member ? state.member.identityRune : ""),
      "1. Site Code   : " + k.siteCode,
      "2. Seal Date   : " + k.date,
      "3. Creator ID  : " + (k.creator || "(empty)"),
      "4. Passphrase  : " + (k.passphrase || "(empty)"),
      "5. Event Mark  : " + (k.eventMark || "(empty)"),
      "QR Inscription : " + (s.inscription || "(none)"),
      "Sealed Capsule : " + s.capsule
    ].join("\n");
  }

  async function handleForge() {
    if (!state.member) return;
    const meaning = $("f-meaning").value;
    const errEl = $("f-error");
    errEl.classList.add("hidden");

    if (!Crypto.norm(meaning)) {
      errEl.textContent = t("toastNeedMeaning");
      errEl.classList.remove("hidden");
      return;
    }

    const keys = {
      siteCode: state.member.siteCode,
      date: $("f-date").value || todayStr(),
      creator: $("f-creator").value,
      passphrase: $("f-pass").value,
      eventMark: $("f-event").value
    };

    try {
      const sealed = await Crypto.sealCapsule(meaning, keys, state.dialectIdx);
      const qrData = QR.encode(sealed.capsule);
      state.latestSeal = {
        capsule: sealed.capsule,
        glyph: sealed.glyph,
        byteCount: sealed.byteCount,
        dialectIdx: sealed.dialectIdx,
        keys,
        meaning,
        qrData,
        dateStr: keys.date,
        inscription: Crypto.norm($("f-inscr").value).slice(0, CFG.maxInscriptionChars),
        stampText: Crypto.norm($("f-stamp").value).slice(0, CFG.maxStampChars)
      };

      $("f-qr-badge").textContent = "QR V" + qrData.version + "-H · " + sealed.byteCount + "B";
      $("f-payload-text").textContent = sealed.capsule;
      $("f-payload-len").textContent = sealed.capsule.length + " ASCII chars";
      const leakFree = !sealed.capsule.includes(Crypto.norm(meaning));
      $("f-leak-msg").textContent = leakFree ? t("leakOk") : "WARNING: plaintext detected";
      $("f-leak-msg").className = "text-xs " + (leakFree ? "text-ok" : "text-err");

      animateRuneScramble($("f-rune-out"), sealed.glyph, state.dialectIdx);
      renderPoster();
      renderReceipt();
      $("btn-fill-latest").classList.remove("hidden");
      toast(t("toastForged"));
      updateSdkPreview();
    } catch (err) {
      if (err && err.message === "MSG_TOO_LONG") errEl.textContent = t("toastTooLong");
      else errEl.textContent = String(err.message || err);
      errEl.classList.remove("hidden");
    }
  }

  function clearSensitiveForgeFields() {
    $("f-meaning").value = "";
    $("f-pass").value = "";
    $("f-event").value = "";
    $("f-receipt-text").textContent = "";
    updateByteCounter();
    toast(t("toastCleared"));
  }

  /* =========================================================================
   * Scan & 5-Key Unseal Console
   * ========================================================================= */
  function loadCapsule(rawText) {
    const cleaned = Crypto.extractCapsuleFromText(rawText);
    const info = Crypto.peekCapsuleHeader(cleaned);
    if (!info) {
      $("scan-feedback").textContent = t("scanNotFound");
      $("scan-feedback").className = "text-xs text-err mb-4";
      return false;
    }
    state.loadedCapsule = info.capsule;
    state.loadedGlyph = info.glyph;
    state.loadedDialect = info.dialectIdx;
    state.unsealStatus = "idle";
    state.unsealPayload = null;
    $("s-paste").value = info.capsule;
    $("s-target-rune").textContent = info.glyph;
    $("scan-feedback").textContent = t("scanLoaded");
    $("scan-feedback").className = "text-xs text-ok mb-4";
    if (state.member && !$("u-site").value) $("u-site").value = state.member.siteCode;
    updateUnsealStatusUI();
    return true;
  }

  function updateUnsealStatusUI() {
    const badge = $("s-status-badge");
    const box = $("unseal-result-box");
    const tag = $("u-res-tag");
    const main = $("u-res-main");
    const meta = $("u-res-meta");

    box.classList.remove("verified", "failed");
    if (state.unsealStatus === "verified" && state.unsealPayload) {
      badge.textContent = t("badgeVerified");
      badge.className = "badge badge-ok";
      box.classList.add("verified");
      tag.textContent = "VERIFIED · CERALUM-V1";
      tag.className = "mono text-xs text-ok";
      main.className = "unseal-main text-ok";
      const k = state.unsealPayload.keys;
      meta.textContent = k.siteCode + " · " + k.date + " · " + (k.creator || "—") + (k.eventMark ? " · " + k.eventMark : "") + " · " + t("unsealMetaPassHidden");
    } else if (state.unsealStatus === "failed") {
      badge.textContent = t("badgeFailed");
      badge.className = "badge badge-err";
      box.classList.add("failed");
      tag.textContent = "AUTHENTICATION REJECTED";
      tag.className = "mono text-xs text-err";
      main.textContent = "✕";
      main.className = "unseal-main text-err";
      meta.textContent = t("unsealFailMsg");
    } else {
      badge.textContent = t("badgeSealed");
      badge.className = "badge badge-warn";
      tag.textContent = "SEALED STATE";
      tag.className = "mono text-xs text-muted";
      main.textContent = state.loadedGlyph || "—";
      main.className = "unseal-main mono-rune text-muted";
      meta.textContent = t("unsealIdleMsg");
    }
  }

  function animateMorphText(el, finalText, dialectIdx) {
    clearInterval(state.morphTimer);
    const syms = (C.DIALECTS[dialectIdx] || C.DIALECTS[0]).symbols;
    let f = 0;
    const total = 18;
    state.morphTimer = setInterval(() => {
      f++;
      if (f >= total) { clearInterval(state.morphTimer); el.textContent = finalText; return; }
      const p = f / total;
      const done = Math.floor(p * finalText.length);
      let out = "";
      const len = Math.max(finalText.length, 6);
      for (let i = 0; i < Math.min(len, finalText.length + Math.ceil((1 - p) * 3)); i++) {
        out += i < done ? finalText[i] : syms[Math.floor(Math.random() * syms.length)];
      }
      el.textContent = out;
    }, 36);
  }

  async function handleUnseal() {
    if (!state.loadedCapsule) {
      $("scan-feedback").textContent = t("unsealIdleMsg");
      $("scan-feedback").className = "text-xs text-warn mb-4";
      return;
    }
    const keys = {
      siteCode: $("u-site").value,
      date: $("u-date").value,
      creator: $("u-creator").value,
      passphrase: $("u-pass").value,
      eventMark: $("u-event").value
    };
    try {
      const res = await Crypto.unsealCapsule(state.loadedCapsule, keys);
      state.unsealStatus = "verified";
      state.unsealPayload = { meaning: res.meaning, keys };
      updateUnsealStatusUI();
      animateMorphText($("u-res-main"), res.meaning, res.dialectIdx);
    } catch {
      state.unsealStatus = "failed";
      state.unsealPayload = null;
      updateUnsealStatusUI();
      const box = $("unseal-result-box");
      box.classList.remove("shake");
      void box.offsetWidth;
      box.classList.add("shake");
    }
  }

  async function startCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      $("scan-feedback").textContent = t("toastCamBlocked");
      $("scan-feedback").className = "text-xs text-warn mb-4";
      return;
    }
    try {
      state.camStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false
      });
      const video = $("scanner-video");
      video.srcObject = state.camStream;
      await video.play();
      $("scanner-view").classList.remove("hidden");
      $("btn-start-cam").classList.add("hidden");
      $("btn-stop-cam").classList.remove("hidden");
      $("scan-feedback").textContent = t("scanWaiting");
      $("scan-feedback").className = "text-xs text-muted mb-4";
      state.camScanning = true;
      scanCameraLoop();
    } catch {
      $("scan-feedback").textContent = t("scanUnsupportedCam");
      $("scan-feedback").className = "text-xs text-warn mb-4";
    }
  }

  function stopCamera() {
    state.camScanning = false;
    if (state.camRaf) { cancelAnimationFrame(state.camRaf); state.camRaf = null; }
    if (state.camStream) {
      state.camStream.getTracks().forEach((tr) => tr.stop());
      state.camStream = null;
    }
    $("scanner-video").srcObject = null;
    $("scanner-view").classList.add("hidden");
    $("btn-start-cam").classList.remove("hidden");
    $("btn-stop-cam").classList.add("hidden");
  }

  let lastScanAt = 0;
  async function scanCameraLoop() {
    if (!state.camScanning) return;
    const now = performance.now();
    const video = $("scanner-video");
    if (video.readyState >= 2 && now - lastScanAt > 260) {
      lastScanAt = now;
      try {
        const text = await QRDecoder.decodeFromImageSource(video);
        if (text && loadCapsule(text)) {
          stopCamera();
          toast(t("badgeSealed"));
          return;
        }
      } catch {}
    }
    state.camRaf = requestAnimationFrame(scanCameraLoop);
  }

  /* =========================================================================
   * Open SDK Preview
   * ========================================================================= */
  const DEMO_CAPSULE = "CRL1:EKEq5h-JYq8n9h-0h2f-R9J1g9wN9o0k8m7l6k5j4h3g2f1d0s9a8p7o6i5u4y3t2r1e0w9q8m7n6b5v4c3x2z1a0b9c8d7e6f5g4h3";
  function updateSdkPreview() {
    const capsule = state.latestSeal ? state.latestSeal.capsule : (state.loadedCapsule || DEMO_CAPSULE);
    const inscr = Crypto.norm($("sdk-inscr").value).slice(0, CFG.maxInscriptionChars);
    const theme = $("sdk-theme").value;
    const snippet = [
      '<script src="https://' + CFG.domain + '/sdk/ceralum-embed.js"></script>',
      '<ceralum-seal',
      '  capsule="' + capsule + '"',
      '  inscription="' + inscr.replace(/"/g, "&quot;") + '"',
      '  theme="' + theme + '">',
      '</ceralum-seal>'
    ].join("\n");
    $("sdk-snippet").textContent = snippet;

    const mount = $("sdk-live-mount");
    mount.innerHTML = "";
    const el = document.createElement("ceralum-seal");
    el.setAttribute("capsule", capsule);
    el.setAttribute("inscription", inscr);
    el.setAttribute("theme", theme);
    el.setAttribute("verify-url", "https://" + CFG.domain + "/");
    mount.appendChild(el);
  }

  /* =========================================================================
   * End-to-End Automated Self-Test (Sealing + Kamon QR Poster + RS Decoding)
   * ========================================================================= */
  async function runEndToEndSelfTest() {
    const log = [];
    const badge = $("footer-selftest-badge");
    const pre = $("selftest-log");
    try {
      const sampleKeys = {
        siteCode: "CRL-SELF-2026",
        date: "2026-12-31",
        creator: "audit-bot",
        passphrase: "ceralum-selftest-key",
        eventMark: "E2E"
      };
      const secret = "CERALUM 中文 日本語 Test ✓";
      const s = await Crypto.sealCapsule(secret, sampleKeys, 0);
      log.push("[1/5] Seal Capsule        : OK (" + s.byteCount + "B, " + s.capsule.length + " chars, rune=" + s.glyph + ")");

      const leakFree = !s.capsule.includes("中文") && !s.capsule.includes("日本語");
      log.push("[2/5] Zero-Plaintext Check: " + (leakFree ? "OK" : "FAIL"));
      if (!leakFree) throw new Error("Plaintext leaked");

      // Draw full poster WITH a center Kamon crest and decode raw pixels via pure-JS Reed-Solomon decoder
      const qr = QR.encode(s.capsule);
      const off = document.createElement("canvas");
      off.width = 720; off.height = 920;
      QR.renderTotemPoster(off, {
        qrData: qr,
        glyph: s.glyph,
        idRune: "◈⟐⧖⬡-⊞⊗◬⍚",
        crestId: "tomoe",
        centerMode: "crest",
        inscription: "Self-Test Seal",
        dateStr: sampleKeys.date
      });
      const decoded = QRDecoder.decodeCanvasPureJS(off);
      const qrRoundTrip = decoded === s.capsule;
      log.push("[3/5] Kamon QR RS Decode  : " + (qrRoundTrip ? "OK (QR V" + qr.version + "-H recovered with center Kamon crest!)" : "FAIL (decoded=" + decoded + ")"));
      if (!qrRoundTrip) throw new Error("QR RS round-trip mismatch");

      const u = await Crypto.unsealCapsule(decoded, sampleKeys);
      const unsealOk = u.meaning === secret && u.glyph === s.glyph;
      log.push("[4/5] 5-Key Unseal Verify : " + (unsealOk ? "OK" : "FAIL"));
      if (!unsealOk) throw new Error("Unseal mismatch");

      let rejected = false;
      try {
        await Crypto.unsealCapsule(decoded, Object.assign({}, sampleKeys, { passphrase: "ceralum-selftest-kex" }));
      } catch {
        rejected = true;
      }
      log.push("[5/5] 1-Char Tamper Reject: " + (rejected ? "OK" : "FAIL"));
      if (!rejected) throw new Error("Tamper check failed");

      log.push("----------------------------------------");
      log.push("RESULT: ALL 5 CHECKS PASSED (100% LOCAL)");
      pre.textContent = log.join("\n");
      badge.textContent = "Self-Test: OK (AES-256-GCM · QR V" + qr.version + "-H RS)";
      badge.className = "mono text-ok";
    } catch (err) {
      log.push("ERROR: " + (err && err.message ? err.message : err));
      pre.textContent = log.join("\n");
      badge.textContent = "Self-Test: FAILED";
      badge.className = "mono text-err";
    }
  }

  /* =========================================================================
   * Wire Events & Boot
   * ========================================================================= */
  function copyText(str) {
    if (!str) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(str).then(() => toast(t("toastCopied"))).catch(() => toast(t("toastCopied")));
    } else {
      const ta = document.createElement("textarea");
      ta.value = str;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); } catch {}
      document.body.removeChild(ta);
      toast(t("toastCopied"));
    }
  }

  function downloadDataUrl(url, filename) {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    toast(t("toastDownloaded"));
  }

  function bindEvents() {
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    $("btn-header-member").addEventListener("click", () => switchTab("forge"));
    $("btn-logout").addEventListener("click", handleLogout);
    $("btn-one-click-reg").addEventListener("click", handleOneClickRegister);
    $("btn-login").addEventListener("click", () => handleLoginText($("login-input").value));

    $("reg-custom-crest-file").addEventListener("change", (e) => {
      const f = e.target.files && e.target.files[0];
      if (f) handleCustomCrestUpload(f, $("reg-etch-toggle").checked, "reg");
      e.target.value = "";
    });
    $("modal-custom-crest-file").addEventListener("change", (e) => {
      const f = e.target.files && e.target.files[0];
      if (f) handleCustomCrestUpload(f, $("modal-etch-toggle").checked, "modal");
      e.target.value = "";
    });

    $("login-pass-file").addEventListener("change", async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      try {
        const decoded = await QRDecoder.decodeFromFile(f);
        if (decoded) await handleLoginText(decoded);
        else { $("login-err").textContent = t("scanNotFound"); $("login-err").classList.remove("hidden"); }
      } catch {
        $("login-err").textContent = t("scanNotFound");
        $("login-err").classList.remove("hidden");
      }
      e.target.value = "";
    });

    $("btn-view-pass").addEventListener("click", openPassModal);
    $("btn-close-modal").addEventListener("click", closePassModal);
    $("btn-enter-forge").addEventListener("click", () => { closePassModal(); switchTab("forge"); });
    $("btn-copy-pass").addEventListener("click", () => copyText($("modal-pass-token").value));
    $("btn-download-pass").addEventListener("click", () => {
      if (!state.member) return;
      downloadDataUrl($("modal-pass-canvas").toDataURL("image/png"), "ceralum-pass-" + state.member.siteCode.toLowerCase() + ".png");
    });

    $("pass-modal").addEventListener("click", (e) => {
      if (e.target === $("pass-modal")) closePassModal();
    });

    // Forge events
    $("f-meaning").addEventListener("input", updateByteCounter);
    document.querySelectorAll("#f-dialect-group .seg-btn").forEach((b) => {
      b.addEventListener("click", () => {
        state.dialectIdx = Number(b.dataset.dialect);
        document.querySelectorAll("#f-dialect-group .seg-btn").forEach((x) => x.classList.toggle("active", x === b));
      });
    });
    document.querySelectorAll("#f-center-group .seg-btn").forEach((b) => {
      b.addEventListener("click", () => {
        state.centerMode = b.dataset.cmode;
        document.querySelectorAll("#f-center-group .seg-btn").forEach((x) => x.classList.toggle("active", x === b));
        renderPoster();
      });
    });
    $("f-stamp").addEventListener("input", renderPoster);
    $("f-inscr").addEventListener("input", () => {
      if (state.latestSeal) {
        state.latestSeal.inscription = Crypto.norm($("f-inscr").value).slice(0, CFG.maxInscriptionChars);
        renderPoster();
        renderReceipt();
      }
    });
    $("btn-forge").addEventListener("click", handleForge);
    $("btn-copy-rune").addEventListener("click", () => state.latestSeal && copyText(state.latestSeal.glyph));
    $("btn-download-poster").addEventListener("click", () => {
      if (!state.latestSeal) return;
      downloadDataUrl($("f-poster-canvas").toDataURL("image/png"), "ceralum-seal-" + state.latestSeal.dateStr + ".png");
    });
    $("btn-toggle-payload").addEventListener("click", () => $("f-payload-drawer").classList.toggle("hidden"));
    $("btn-copy-receipt").addEventListener("click", () => copyText($("f-receipt-text").textContent));
    $("btn-download-txt").addEventListener("click", () => {
      if (!state.latestSeal) return;
      const blob = new Blob([$("f-receipt-text").textContent], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      downloadDataUrl(url, "ceralum-receipt-" + state.latestSeal.dateStr + ".txt");
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    $("btn-clear-screen").addEventListener("click", clearSensitiveForgeFields);
    $("btn-jump-unseal").addEventListener("click", () => {
      if (!state.latestSeal) return;
      loadCapsule(state.latestSeal.capsule);
      switchTab("scan");
    });

    // Scan & Unseal events
    $("btn-start-cam").addEventListener("click", startCamera);
    $("btn-stop-cam").addEventListener("click", stopCamera);
    $("scan-file-input").addEventListener("change", async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      try {
        const text = await QRDecoder.decodeFromFile(f);
        if (!text || !loadCapsule(text)) {
          $("scan-feedback").textContent = t("scanNotFound");
          $("scan-feedback").className = "text-xs text-err mb-4";
        }
      } catch {
        $("scan-feedback").textContent = t("scanNotFound");
        $("scan-feedback").className = "text-xs text-err mb-4";
      }
      e.target.value = "";
    });
    $("btn-load-capsule").addEventListener("click", () => loadCapsule($("s-paste").value));
    $("btn-fill-latest").addEventListener("click", () => {
      if (!state.latestSeal) return;
      const k = state.latestSeal.keys;
      $("u-site").value = k.siteCode;
      $("u-date").value = k.date;
      $("u-creator").value = k.creator;
      $("u-pass").value = k.passphrase;
      $("u-event").value = k.eventMark;
    });
    $("btn-unseal").addEventListener("click", handleUnseal);
    $("u-show-pass").addEventListener("change", (e) => {
      $("u-pass").type = e.target.checked ? "text" : "password";
    });

    // SDK events
    $("sdk-inscr").addEventListener("input", updateSdkPreview);
    $("sdk-theme").addEventListener("change", updateSdkPreview);
    $("btn-copy-snippet").addEventListener("click", () => copyText($("sdk-snippet").textContent));

    // Self-test
    $("btn-run-selftest").addEventListener("click", runEndToEndSelfTest);
  }

  async function boot() {
    $("f-date").value = todayStr();
    $("brand-domain").textContent = CFG.domain;
    initLangSelect();
    await restoreMemberLocal();
    updateMemberUI();
    bindEvents();
    applyI18n();
    updateByteCounter();

    // Auto-load capsule from URL hash (#unseal=CRL1:...) without sending anything to server
    if (location.hash && location.hash.includes("CRL1:")) {
      const raw = decodeURIComponent(location.hash.replace(/^#unseal=/, "").replace(/^#/, ""));
      if (loadCapsule(raw)) switchTab("scan");
    }

    // Run real E2E self-test (including pure-JS Kamon QR Reed-Solomon decoding)
    setTimeout(runEndToEndSelfTest, 80);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
