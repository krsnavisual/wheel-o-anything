# Wheel-O-Anything

Project web app untuk admin + display undian interaktif.

## Struktur Utama

- `index.html` - Panel admin
- `display.html` - Panel display
- `super-admin.html` - Dashboard super admin untuk error monitor
- `styles.css` - Styling utama
- `js/` - Logic aplikasi (`admin.js`, `display.js`, `shared.js`, `super-admin-login.js`, `super-admin-dashboard.js`, `firebase-config.js`)
- `assets/` - Logo, favicon, og image
- `.recovery/` - Arsip hasil recovery (backup lokal)
- `functions/` - Cloud Functions baru (Node.js 22, termasuk error monitoring + super admin API)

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
- Panel admin (`/wheel-o-anything`) wajib login Google otomatis via redirect (tanpa tombol login/tap fallback; jika dibatalkan user perlu refresh halaman).
- Seluruh kontrol admin di-lock (disabled/read-only) sampai autentikasi Google valid.
- Akses `krsnavisual.com/wheel-o-anything` akan diarahkan otomatis ke `wheel-o-anything.web.app/wheel-o-anything` agar sesi auth konsisten.
- Super admin login: `https://wheel-o-anything.web.app/wheel-o-anything/super-admin/login`
- Super admin dashboard: `https://wheel-o-anything.web.app/wheel-o-anything/super-admin/dashboard`
- Super admin auth: Google Sign-In + PIN 4 digit (server-side verification di Cloud Functions)
- Pastikan domain `wheel-o-anything.web.app` dan `wheel-o-anything.firebaseapp.com` ada di Firebase Auth > Authorized domains.
- File static utama direferensikan ke host `wheel-o-anything.web.app` sesuai versi produksi saat ini.
