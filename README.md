# Wheel-O-Anything

Project web app untuk admin + display undian interaktif.

## Struktur Utama

- `index.html` - Panel admin
- `display.html` - Panel display
- `styles.css` - Styling utama
- `js/` - Logic aplikasi (`admin.js`, `display.js`, `shared.js`, `firebase-config.js`)
- `assets/` - Logo, favicon, og image
- `.recovery/` - Arsip hasil recovery (backup lokal)
- `functions/` - Cloud Functions baru (Node.js 20, endpoint awal: `health`)

## Jalankan Lokal

1. Install Firebase CLI
2. Jalankan:

```bash
firebase emulators:start --only hosting
```

## Deploy

```bash
firebase deploy --only hosting
```

Untuk deploy functions:

```bash
cd functions
npm run deploy
```

## Catatan

- URL produksi saat ini: `https://krsnavisual.com/wheel-o-anything`
- File static utama direferensikan ke host `wheel-o-anything.web.app` sesuai versi produksi saat ini.
