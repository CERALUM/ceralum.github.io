(function (global) {
  "use strict";
  global.CERALUM = global.CERALUM || {};
  global.CERALUM.CONFIG = {
    brand: "CERALUM",
    domain: "ceralum.com",
    protocol: "CERALUM-V1",
    codePrefix: "CRL",
    capsulePrefix: "CRL1:",
    passPrefix: "CRLP1:",
    pbkdf2Iterations: 100000,
    maxMeaningBytes: 94,
    maxStampChars: 6,
    maxInscriptionChars: 28,
    storageKeys: {
      lang: "ceralum_lang",
      member: "ceralum_member_v1",
      customCrest: "ceralum_custom_crest_v1"
    },
    supportedLangs: [
      { code: "en",    label: "English",    short: "EN" },
      { code: "zh-CN", label: "简体中文",    short: "简" },
      { code: "zh-TW", label: "繁體中文",    short: "繁" },
      { code: "ja",    label: "日本語",      short: "JA" },
      { code: "ko",    label: "한국어",      short: "KO" },
      { code: "es",    label: "Español",    short: "ES" },
      { code: "fr",    label: "Français",   short: "FR" },
      { code: "de",    label: "Deutsch",    short: "DE" },
      { code: "ru",    label: "Русский",    short: "RU" }
    ]
  };
})(window);
