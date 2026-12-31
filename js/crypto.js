(function (global) {
  "use strict";
  global.CERALUM = global.CERALUM || {};
  const CFG = global.CERALUM.CONFIG;

  const DIALECTS = [
    { id: "matrix",  nameKey: "d0", symbols: ["◈","⟐","⧖","⬡","⊞","⊗","◬","⍚","◉","⬢","⊡","⊕","△","▽","◇","⟁"] },
    { id: "circuit", nameKey: "d1", symbols: ["⌘","⌖","⍉","⍟","⌑","⌤","⌥","⌗","⍜","⍥","⍩","⊠","⊘","⊙","⊚","⊛"] },
    { id: "notch",   nameKey: "d2", symbols: ["⊹","⋇","⋈","⋉","⋊","⋮","⋯","⋰","⋱","╱","╲","╳","┼","┴","┬","┤"] }
  ];

  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

  function norm(s) {
    return String(s == null ? "" : s).trim().normalize("NFC");
  }

  function concatBytes() {
    let len = 0;
    for (let i = 0; i < arguments.length; i++) len += arguments[i].length;
    const out = new Uint8Array(len);
    let off = 0;
    for (let i = 0; i < arguments.length; i++) {
      out.set(arguments[i], off);
      off += arguments[i].length;
    }
    return out;
  }

  function toBase64Url(bytes) {
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function fromBase64Url(str) {
    const b64 = str.replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    const bin = atob(padded);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function bytesToRunes(bytes, dialectIdx, groupSize) {
    const syms = (DIALECTS[dialectIdx] || DIALECTS[0]).symbols;
    const gs = groupSize || 4;
    const chars = [];
    for (let i = 0; i < bytes.length; i++) {
      chars.push(syms[(bytes[i] >>> 4) & 0x0f]);
      chars.push(syms[bytes[i] & 0x0f]);
    }
    const groups = [];
    for (let i = 0; i < chars.length; i += gs) {
      groups.push(chars.slice(i, i + gs).join(""));
    }
    return groups.join("-");
  }

  function randomSiteCode() {
    const r = new Uint8Array(8);
    crypto.getRandomValues(r);
    let chars = "";
    for (let i = 0; i < 8; i++) chars += CODE_ALPHABET[r[i] % CODE_ALPHABET.length];
    return CFG.codePrefix + "-" + chars.slice(0, 4) + "-" + chars.slice(4, 8);
  }

  async function deriveIdentityRune(siteCode, dialectIdx) {
    const hash = await crypto.subtle.digest(
      "SHA-256",
      enc.encode("CERALUM-ID-V1|" + norm(siteCode).toUpperCase())
    );
    return bytesToRunes(new Uint8Array(hash).slice(0, 4), dialectIdx || 0, 4);
  }

  /**
   * One-click zero-server member registration.
   * Generates a unique siteCode, random authSecret, identityRune, and portable pass token.
   */
  async function generateMember(crestCode, isCustomCrest) {
    const siteCode = randomSiteCode();
    const secretBytes = new Uint8Array(16);
    crypto.getRandomValues(secretBytes);
    const codeNum = Math.max(0, Math.min(11, Number(crestCode) || 0));
    const secretB64u = toBase64Url(secretBytes);
    const identityRune = await deriveIdentityRune(siteCode, 0);
    const passToken = CFG.passPrefix + siteCode + ":" + codeNum + ":" + secretB64u;
    return {
      siteCode,
      crestId: isCustomCrest ? "custom" : global.CERALUM.Crests.getByCode(codeNum).id,
      crestCode: codeNum,
      identityRune,
      secretB64u,
      passToken,
      createdAt: new Date().toISOString().slice(0, 10)
    };
  }

  /**
   * Parse a member login string: accepts full CRLP1:... pass token OR standalone CRL-XXXX-XXXX site code.
   */
  async function parseMemberPass(rawInput) {
    const s = norm(rawInput);
    if (!s) throw new Error("EMPTY_LOGIN");

    // Extract CRLP1 token if embedded inside text/URL
    const passMatch = s.match(/CRLP1:([A-Z]{2,4}-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}):(\d{1,2}):([A-Za-z0-9_-]{12,})/);
    if (passMatch) {
      const siteCode = passMatch[1];
      const crestCode = Math.max(0, Math.min(11, Number(passMatch[2]) || 0));
      const secretB64u = passMatch[3];
      const identityRune = await deriveIdentityRune(siteCode, 0);
      return {
        siteCode,
        crestId: global.CERALUM.Crests.getByCode(crestCode).id,
        crestCode,
        identityRune,
        secretB64u,
        passToken: CFG.passPrefix + siteCode + ":" + crestCode + ":" + secretB64u,
        createdAt: new Date().toISOString().slice(0, 10)
      };
    }

    // Fallback: standalone site code login
    const codeMatch = s.toUpperCase().match(/\b([A-Z]{2,4}-[A-Z0-9]{4}-[A-Z0-9]{4})\b/);
    if (codeMatch) {
      const siteCode = codeMatch[1];
      const identityRune = await deriveIdentityRune(siteCode, 0);
      return {
        siteCode,
        crestId: global.CERALUM.Crests.getByCode(0).id,
        crestCode: 0,
        identityRune,
        secretB64u: "",
        passToken: siteCode,
        createdAt: new Date().toISOString().slice(0, 10)
      };
    }

    throw new Error("INVALID_LOGIN_TOKEN");
  }

  function buildKeyInput(keys) {
    return [
      CFG.protocol,
      norm(keys.siteCode).toUpperCase(),
      norm(keys.date),
      norm(keys.creator),
      norm(keys.passphrase),
      norm(keys.eventMark)
    ].join("\u001f");
  }

  async function deriveAesKeyAndIv(keyInput, salt) {
    const baseKey = await crypto.subtle.importKey("raw", enc.encode(keyInput), "PBKDF2", false, ["deriveKey"]);
    const aesKey = await crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: salt, iterations: CFG.pbkdf2Iterations, hash: "SHA-256" },
      baseKey,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
    const ivHash = await crypto.subtle.digest("SHA-256", concatBytes(salt, new Uint8Array([0x49, 0x56])));
    return { aesKey, iv: new Uint8Array(ivHash).slice(0, 12) };
  }

  async function computeCommitBytes(salt, keyInput, meaningNorm) {
    const msg = concatBytes(
      enc.encode("CERALUM-COMMIT-V1|"),
      salt,
      enc.encode(keyInput),
      enc.encode("|"),
      enc.encode(meaningNorm)
    );
    const digest = await crypto.subtle.digest("SHA-256", msg);
    return new Uint8Array(digest).slice(0, 8);
  }

  async function sealCapsule(meaning, keys, dialectIdx) {
    const meaningNorm = norm(meaning);
    if (!meaningNorm) throw new Error("EMPTY_MEANING");
    const msgBytes = enc.encode(meaningNorm);
    if (msgBytes.length > CFG.maxMeaningBytes) throw new Error("MSG_TOO_LONG");

    // Fixed-length padded plaintext hides character count (48B or 96B)
    const blockLen = msgBytes.length <= 46 ? 48 : 96;
    const plain = new Uint8Array(blockLen);
    crypto.getRandomValues(plain);
    plain[0] = (msgBytes.length >>> 8) & 0xff;
    plain[1] = msgBytes.length & 0xff;
    plain.set(msgBytes, 2);

    const salt = new Uint8Array(12);
    crypto.getRandomValues(salt);

    const keyInput = buildKeyInput(keys);
    const glyphBytes = await computeCommitBytes(salt, keyInput, meaningNorm);

    const dIdx = Math.max(0, Math.min(DIALECTS.length - 1, Number(dialectIdx) || 0));
    const header = new Uint8Array([(1 << 4) | (dIdx & 0x0f)]);
    const aad = concatBytes(header, salt, glyphBytes); // 21 bytes authenticated

    const pair = await deriveAesKeyAndIv(keyInput, salt);
    const ctBuf = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: pair.iv, additionalData: aad },
      pair.aesKey,
      plain
    );
    const full = concatBytes(aad, new Uint8Array(ctBuf));
    const capsule = CFG.capsulePrefix + toBase64Url(full);
    const glyph = bytesToRunes(glyphBytes, dIdx, 4);

    return { capsule, glyph, glyphBytes, dialectIdx: dIdx, byteCount: full.length, msgByteLen: msgBytes.length, blockLen };
  }

  async function unsealCapsule(capsuleStr, keys) {
    const cleaned = extractCapsuleFromText(capsuleStr);
    if (!cleaned) throw new Error("INVALID_FORMAT");
    const full = fromBase64Url(cleaned.slice(CFG.capsulePrefix.length));
    if (full.length < 21 + 16 + 48) throw new Error("INVALID_LENGTH");

    const version = (full[0] >>> 4) & 0x0f;
    const dialectIdx = full[0] & 0x0f;
    if (version !== 1 || dialectIdx >= DIALECTS.length) throw new Error("INVALID_HEADER");

    const aad = full.slice(0, 21);
    const salt = full.slice(1, 13);
    const expectedGlyphBytes = full.slice(13, 21);
    const ct = full.slice(21);

    const keyInput = buildKeyInput(keys);
    const pair = await deriveAesKeyAndIv(keyInput, salt);

    const plainBuf = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: pair.iv, additionalData: aad },
      pair.aesKey,
      ct
    );
    const plain = new Uint8Array(plainBuf);
    const msgLen = (plain[0] << 8) | plain[1];
    if (msgLen > plain.length - 2) throw new Error("CORRUPT_LEN");

    const meaning = dec.decode(plain.slice(2, 2 + msgLen));
    const recomputed = await computeCommitBytes(salt, keyInput, meaning);
    for (let i = 0; i < 8; i++) {
      if (recomputed[i] !== expectedGlyphBytes[i]) throw new Error("COMMIT_MISMATCH");
    }
    return { meaning, glyph: bytesToRunes(expectedGlyphBytes, dialectIdx, 4), dialectIdx };
  }

  function peekCapsuleHeader(capsuleStr) {
    const cleaned = extractCapsuleFromText(capsuleStr);
    if (!cleaned) return null;
    try {
      const full = fromBase64Url(cleaned.slice(CFG.capsulePrefix.length));
      if (full.length < 21) return null;
      const version = (full[0] >>> 4) & 0x0f;
      const dialectIdx = full[0] & 0x0f;
      if (version !== 1 || dialectIdx >= DIALECTS.length) return null;
      const glyphBytes = full.slice(13, 21);
      return { capsule: cleaned, version, dialectIdx, glyph: bytesToRunes(glyphBytes, dialectIdx, 4) };
    } catch {
      return null;
    }
  }

  function extractCapsuleFromText(raw) {
    const s = norm(raw);
    if (!s) return "";
    const m = s.match(/CRL1:[A-Za-z0-9_-]{40,}/);
    return m ? m[0] : "";
  }

  function utf8ByteLength(str) {
    return enc.encode(norm(str)).length;
  }

  global.CERALUM.DIALECTS = DIALECTS;
  global.CERALUM.Crypto = {
    norm,
    utf8ByteLength,
    bytesToRunes,
    deriveIdentityRune,
    generateMember,
    parseMemberPass,
    sealCapsule,
    unsealCapsule,
    peekCapsuleHeader,
    extractCapsuleFromText,
    toBase64Url,
    fromBase64Url
  };
})(window);
