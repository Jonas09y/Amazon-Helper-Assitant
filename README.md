# SnapList — Amazon Listing Helper

**Photograph products → get Amazon-ready photos, listing text and SKU labels in minutes.**
No access to the seller's Amazon account is ever needed. Everything is stored on the device.

🔗 **Live app:** https://jonas09y.github.io/Amazon-Helper-Assitant/

---

## Features

| | Feature | Details |
|---|---|---|
| 📷 | **Phone camera capture** | Take photos or pick from the gallery (up to 9 per product). |
| ✂️ | **Automatic background removal** | Runs **on the device** with AI. No uploads, no fees. |
| 🖼️ | **Amazon-compliant images** | 2000×2000 px, pure white background, product fills ~85% of the frame. |
| ✨ | **AI listing writer** (optional) | Title, 5 bullet points, description, search terms, category and price hint using Google Gemini. |
| 🔎 | **"Is it already on Amazon?"** | One tap to search Amazon, plus a field to save the ASIN. |
| 🏷️ | **SKU + QR labels** | Every product gets a SKU. Print QR labels and stick them on items. |
| 📱 | **Label scanner** | Scan a label to open that product instantly. |
| 📦 | **Export for Amazon** | ZIP with `listings.xlsx` and photos named `SKU.MAIN.jpg`, `SKU.PT01.jpg`… for Amazon's bulk image upload. |
| 💾 | **Backup & transfer** | Move all data from one device to another with a single file. |
| 🔒 | **Private by design** | No server, no login, no Amazon account access. |

## Run locally

```bash
npm install
npm run dev
```

Open the URL shown in the terminal. To use it on your phone, open the **Network** URL (same Wi-Fi). The dev server uses a self-signed HTTPS certificate so the camera works. Accept the browser warning.

## Deploy (GitHub Pages)

Every push to `main` builds and publishes automatically via GitHub Actions (`.github/workflows/deploy.yml`).

One-time setup: **GitHub repo → Settings → Pages → Source: GitHub Actions**.

## AI setup (optional)

1. Get a free API key at [Google AI Studio](https://aistudio.google.com/apikey).
2. In SnapList open **Settings** and paste the key. It is stored only in that browser.

## Tech stack

- [Vite](https://vitejs.dev/) + vanilla JavaScript (no framework), installable PWA
- [`@imgly/background-removal`](https://github.com/imgly/background-removal-js) — in-browser background removal
- Google Gemini REST API — listing copywriting (optional)
- IndexedDB — local storage
- [`qrcode`](https://github.com/soldair/node-qrcode) / [`jsqr`](https://github.com/cozmo/jsQR) — labels and scanning
- [SheetJS](https://sheetjs.com/) + [JSZip](https://stuk.github.io/jszip/) — Excel/ZIP export

## Project structure

```
src/
  main.js      Router and all screens
  image.js     Photo pipeline (background removal, white 2000x2000 canvas)
  ai.js        Gemini listing writer
  export.js    ZIP / Excel export, backup & restore
  labels.js    QR label printing
  scan.js      QR label scanner
  db.js        IndexedDB storage
  settings.js  Preferences
  style.css    Design system
```
