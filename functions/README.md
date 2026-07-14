# Functions

Folder ini sudah diinisialisasi ulang untuk Cloud Functions (Firebase, Node.js 22).

File utama:
- `functions/package.json`
- `functions/index.js`
- `functions/.gitignore`

Fungsi awal yang disediakan:
- `health` (HTTP function, region `asia-southeast2`)
- `reportError` (HTTP function untuk menerima error report dari client/server)
- `createSuperAdminSession` (HTTP POST, login super admin via Google ID token + PIN 4 digit)
- `revokeSuperAdminSession` (HTTP POST, logout/revoke session super admin)
- `getSuperAdminErrorMonitor` (HTTP GET, data dashboard error monitor untuk super admin)
- `updateSuperAdminErrorGroupStatus` (HTTP POST, update status group error)
- `cleanupInactiveWheelRooms` (scheduled harian, region `asia-southeast2`)

Contoh URL (setelah deploy):
- `https://asia-southeast2-<PROJECT_ID>.cloudfunctions.net/health`
- `https://asia-southeast2-<PROJECT_ID>.cloudfunctions.net/reportError`
- `https://asia-southeast2-<PROJECT_ID>.cloudfunctions.net/createSuperAdminSession`
- `https://asia-southeast2-<PROJECT_ID>.cloudfunctions.net/revokeSuperAdminSession`
- `https://asia-southeast2-<PROJECT_ID>.cloudfunctions.net/getSuperAdminErrorMonitor`
- `https://asia-southeast2-<PROJECT_ID>.cloudfunctions.net/updateSuperAdminErrorGroupStatus`

Autentikasi endpoint super admin:
- Header `X-Super-Admin-Session: <sessionToken>` (didapat dari endpoint `createSuperAdminSession`).
- Header `X-Super-Admin-Key: <key>` (set di env `SUPER_ADMIN_ACCESS_KEY` atau `SUPER_ADMIN_ACCESS_KEYS`).
- Atau `Authorization: Bearer <idToken>` dengan custom claim `superAdmin=true` / `super_admin=true` / role `super_admin`.

Setup env key cepat:
1. Copy `functions/.env.example` menjadi `functions/.env`
2. Isi `SUPER_ADMIN_ACCESS_KEY` dengan secret kuat (opsional fallback)
3. Isi `SUPER_ADMIN_ALLOWED_EMAILS` (contoh `admin@example.com`)
4. Isi `SUPER_ADMIN_PIN` dengan 4 digit rahasia
5. Pastikan `FIRESTORE_DATABASE_ID=default` (jika database kamu dibuat dengan ID `default`)
6. Deploy ulang functions (`firebase deploy --only functions`)

Contoh payload `reportError`:
```json
{
  "source": "frontend",
  "severity": "error",
  "message": "TypeError: Cannot read properties of null",
  "stack": "TypeError ...",
  "route": "/wheel-o-anything",
  "page": "https://wheel-o-anything.web.app/wheel-o-anything",
  "release": "2026.02.24",
  "platform": "win32",
  "tags": ["global_error", "admin"],
  "context": {
    "lineno": 128,
    "colno": 14
  },
  "occurredAt": 1761456873000
}
```

Data yang ditulis ke Firestore:
- `error_reports/{reportId}`: event error mentah per kejadian
- `error_groups/{fingerprint}`: grup dedup berbasis fingerprint
- `error_metrics/hourly_YYYYMMDDHH`: agregasi per jam
- `error_metrics/daily_YYYYMMDD`: agregasi per hari
- `error_metrics/summary`: ringkasan total lintas waktu

Jika Firestore belum aktif, function otomatis fallback ke Realtime Database:
- `errorMonitoring/reports/{reportId}`
- `errorMonitoring/groups/{fingerprint}`
- `errorMonitoring/metrics/hourly/{hourKey}`
- `errorMonitoring/metrics/daily/{dayKey}`
- `errorMonitoring/metrics/summary`

Perintah:
- Install dependency: `npm install` (jalankan di folder `functions/`)
- Jalankan emulator functions: `npm run serve`
- Deploy functions: `npm run deploy`

Catatan:
- Source Cloud Functions lama belum tersedia, jadi behavior lama belum bisa dipulihkan 1:1.
