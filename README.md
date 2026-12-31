# CERALUM (`ceralum.com`)

**Zero-Upload Cryptographic Rune & Kamon QR Seal Protocol (`CERALUM-V1`)**

Seal words, names, or short statements inside mysterious geometric runes and scannable Level-H Japanese **Kamon** crest QR totems. Everything executes **100% client-side** in the browser using native Web Crypto (`PBKDF2-HMAC-SHA256` + `AES-256-GCM`), with zero servers, zero databases, zero tracking, and zero external CDN requests.

---

## Key Features

- **One-Click Zero-Server Membership & Kamon Crest**: Instantly mint a unique site code (`CRL-XXXX-XXXX`), personal identity rune, and downloadable **Member Pass Card PNG** with a scannable `CRLP1:` QR code. Choose from **12 original vector Kamon-inspired geometric crests** or **upload your own emblem** (with automatic local monochrome Kamon etching).
- **5-Key Local Sealing (`CERALUM-V1`)**:
  - Keys: `Site Code` + `Seal Date` + `Creator Identity (Alias/Email)` + `Unseal Passphrase` + `Event Mark (Optional)`.
  - Fixed-length padded plaintext (`48B` or `96B`) hides message length.
  - Per-seal random 12-byte salt guarantees identical inputs always produce brand-new runes and QR codes.
  - Surface geometric rune is bound into `AES-GCM` Additional Authenticated Data (`AAD`) and verified byte-for-byte after decryption.
- **QR Visual Imprinting (Level-H 30% Error Correction)**: Embed your **Kamon crest**, a **1–6 char short stamp**, or both inside the center of the QR code, plus a **public bottom inscription** (0–28 chars) that never reveals the sealed meaning.
- **Live Camera Scan, Photo Upload & Offline Decoding**: Scan with a live rear camera (`getUserMedia`), capture/upload a photo, or paste a `CRL1:` capsule code. Includes a native `BarcodeDetector` fast path plus a **full pure-JS offline QR decoder with GF(256) Reed-Solomon error correction** (Berlekamp-Massey + Chien Search + Forney) so Kamon-occluded QR posters decode reliably even offline.
- **9 Languages Built In**: `English` (canonical default), `简体中文`, `繁體中文`, `日本語`, `한국어`, `Español`, `Français`, `Deutsch`, `Русский`.
- **Drop-In Open Embed SDK (`sdk/ceralum-embed.js`)**: Third-party websites can embed CERALUM runes and scannable QR cards with a single zero-dependency `<ceralum-seal>` Web Component tag:

```html
<script src="https://ceralum.com/sdk/ceralum-embed.js"></script>
<ceralum-seal
  capsule="CRL1:..."
  inscription="Time reveals all truth"
  theme="dark">
</ceralum-seal>
```

---

## Project Structure

```
ceralum/
├── index.html              # Zero-build entry page (works via file:// and GitHub Pages)
├── css/style.css           # Dark obsidian & cerulean-ice cryptographic UI
├── js/
│   ├── config.js           # Single-source brand / protocol config
│   ├── crests.js           # 12 vector Kamon crests + local custom crest etcher
│   ├── crypto.js           # CERALUM-V1 Web Crypto engine & member pass tokens
│   ├── qr-encoder.js       # ISO/IEC 18004 Level-H QR encoder + poster & pass renderers
│   ├── qr-decoder.js       # BarcodeDetector + pure-JS RS-error-correcting QR decoder
│   ├── i18n.js             # 9-language dictionary (en default, zh-CN, zh-TW, ...)
│   └── app.js              # UI controller, camera scanner & E2E self-test
├── sdk/
│   └── ceralum-embed.js    # Standalone <ceralum-seal> Web Component for 3rd-party sites
├── .nojekyll               # Tells GitHub Pages to serve files as-is
├── CNAME.example           # Rename to CNAME to bind ceralum.com
└── LICENSE                 # MIT License
```

---

## Publish to GitHub Pages & Bind `ceralum.com`

1. Create a new public repository on GitHub (e.g. `ceralum`).
2. Upload/push all files inside this folder to the `main` branch.
3. In your GitHub repo, open **Settings → Pages**:
   - **Source**: Deploy from a branch
   - **Branch**: `main` / `/ (root)` → click **Save**.
4. To bind your custom domain **`ceralum.com`**:
   - Rename `CNAME.example` to `CNAME` (containing `ceralum.com`).
   - Add DNS records at your domain registrar pointing to GitHub Pages (`A` records `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`, and `CNAME` for `www` → `<your-username>.github.io`).
   - Check **Enforce HTTPS** in GitHub Pages settings (required for live camera scanning on mobile/desktop browsers).

---

## 中文说明（简体）

**CERALUM（`ceralum.com`）** 是一套**零服务器、零上传、纯浏览器本地运行**的神秘几何符文与日式家纹二维码密封协议：

- **一键注册 & 专属家纹**：无需手机号或邮箱，挑选 12 款原创矢量家纹或上传自定义家纹（自动转单色蚀刻风格），签发 `CRL-XXXX-XXXX` 网站代号与可下载的**会员通行证卡 PNG**。
- **5 钥匙加密 & 二维码植入短话**：使用 `网站代号 + 铸造日期 + 创作者身份 + 启封暗语 + 事件印记` 进行 10 万次 `PBKDF2` + `AES-256-GCM` 加密与定长填充，二维码内零明文，并支持在中央印家纹/短印章、底部印公开铭文。
- **拍照 / 镜头实时扫码启封**：内置纯 JS 里德-所罗门纠错解码器，无网络或双击打开本地 `index.html` 同样能完整运行与自检。
- **第三方开放接口**：其他网站只需引入 `sdk/ceralum-embed.js` 并使用 `<ceralum-seal>` 标签即可嵌入神秘符文与密封二维码。
- **全球多语言**：默认英文主版，内置**简体中文**、**繁體中文**、日文、韩文、西语、法语、德语、俄语共 9 种语言。

---

## License

MIT — Audit it, fork it, run it completely offline.
