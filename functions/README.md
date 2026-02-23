# Functions

Folder ini sudah diinisialisasi ulang untuk Cloud Functions (Firebase, Node.js 22).

File utama:
- `functions/package.json`
- `functions/index.js`
- `functions/.gitignore`

Fungsi awal yang disediakan:
- `health` (HTTP function, region `asia-southeast2`)
- `cleanupInactiveWheelRooms` (scheduled harian, region `asia-southeast2`)

Contoh URL (setelah deploy):
- `https://asia-southeast2-<PROJECT_ID>.cloudfunctions.net/health`

Perintah:
- Install dependency: `npm install` (jalankan di folder `functions/`)
- Jalankan emulator functions: `npm run serve`
- Deploy functions: `npm run deploy`

Catatan:
- Source Cloud Functions lama belum tersedia, jadi behavior lama belum bisa dipulihkan 1:1.
