Tolong pindahkan project Evenscan Familycamp saya di Cloudflare.

PERTEGAS ARAH PINDAH — INI PALING PENTING:
- ASAL: Default Account (901c37)
- TUJUAN: Muslim Scene
- Arahnya HANYA: Default Account (901c37) -> Muslim Scene
- JANGAN TERBALIK. Jangan pindah dari Muslim Scene ke Default Account.
- Jangan buat project baru di Default Account.

Folder yang sedang saya buka di Antigravity ini adalah: ms_evenscan_familycamp
Di dalam folder ini ada 3 project:
- ms-evenscan-familycamp-api (Worker / backend)
- ms-evenscan-familycamp-admin (Pages / frontend)
- ms-evenscan-familycamp-peserta (Pages / frontend)

ATURAN KEAMANAN — WAJIB, JANGAN DILANGGAR:
1. INI HANYA PINDAH / SALIN. Dilarang menghapus, merusak, atau menimpa data di akun asal.
2. DILARANG menjalankan perintah hapus di akun Default (akun A):
   - wrangler delete
   - wrangler d1 delete
   - wrangler r2 bucket delete
   - wrangler pages delete
   - Hapus lewat dashboard Cloudflare di akun A
3. DILARANG menghapus database, tabel, atau file R2 di akun A, dalam kondisi apapun.
4. Backup dulu sebelum import. Pastikan file backup ada dan tidak 0 byte.
5. Setelah import, bandingkan jumlah data. Kalau jumlahnya TIDAK SAMA, BERHENTI. Jangan lanjut ke tahap berikutnya.
6. Simpan wrangler.toml lama sebagai wrangler.toml.akun-A.bak sebelum mengubah database_id / bucket / binding apapun.
7. Berhenti di setiap GATE dan tunggu saya ketik "Lanjut". Jangan lanjut sendiri ke tahap berikutnya.
8. Jangan tampilkan isi secret / API key / password di output. Tampilkan hanya NAMANYA saja.

KONTEKS AKUN:
- Akun Asal (A): Default Account, ID berakhiran 901c37, full ID: d36c92886485e286195dee9406901c37
- Akun Tujuan (B): Muslim Scene (akun baru)
  Account ID lengkap akun B: cf4e0081c41dd6bb1fb35bf8f13069c6
- Saya sudah login ke akun A di terminal ini. Untuk pindah ke akun B, minta saya logout/login dulu dengan:
  npx wrangler logout
  npx wrangler login
  Lalu cek dengan: npx wrangler whoami
  Jangan lanjut sebelum whoami menunjukkan akun Muslim Scene.

YANG DIPINDAHKAN DALAM TAHAP INI (hanya Familycamp, hanya dari folder ini):
Workers & Pages:
- ms-evenscan-familycamp-api (Worker / backend)
- ms-evenscan-familycamp-admin (Pages / frontend)
- ms-evenscan-familycamp-peserta (Pages / frontend)

Storage & Database:
- D1: evenscan-familycamp-db
- R2: evenscan-familycamp-files

YANG DILARANG DIPINDAH / DILARANG DISENTUH DI TAHAP INI — TETAP DI AKUN A:
- ms-evenscan-api, ms-evenscan-admin, ms-evenscan-peserta (ini tahap berikutnya, bukan sekarang)
- distribusiapp-backend, distribusiapp, kazanahrasa
- D1: evenscan-db, distribusiapp-db
- R2: evenscan-files, konsinyasi
Jangan sentuh, jangan export, jangan hapus, jangan ubah project-project di atas.

HUBUNGAN ANTAR PROJECT (cek dulu di wrangler.toml masing-masing, kalau beda laporkan dulu):
- ms-evenscan-familycamp-api memakai D1 evenscan-familycamp-db dan R2 evenscan-familycamp-files
- ms-evenscan-familycamp-admin dan ms-evenscan-familycamp-peserta memanggil ms-evenscan-familycamp-api

TAHAP KERJA — kerjakan berurutan, GATE di setiap akhir tahap:

TAHAP 0 — Persiapan & Inventaris:
- Tampilkan hasil `npx wrangler whoami`, `npx wrangler d1 list`, dan isi wrangler.toml untuk api, admin, dan peserta di folder ini.
- Catat: nama Worker/Pages, database_id D1 lama, nama bucket R2, env var dan secret (nama saja), custom domain / route kalau ada.
- Pastikan folder backup ./backup-pindah-akun-B/ sudah dibuat.
GATE 0: Tampilkan inventaris itu dan tunggu saya ketik "Lanjut".

TAHAP 1 — Pindah D1 evenscan-familycamp-db:
1. Saat masih login akun A:
   npx wrangler d1 export evenscan-familycamp-db --remote --output=./backup-pindah-akun-B/evenscan-familycamp-db.sql
   Catat jumlah tabel dan jumlah baris per tabel di akun A.
2. Minta saya logout/login ke akun B. Cek whoami = Muslim Scene.
3. Di akun B, buat D1 baru dengan nama yang SAMA:
   npx wrangler d1 create evenscan-familycamp-db
   Catat database_id BARU dari outputnya.
4. Import file backup ke D1 baru:
   npx wrangler d1 execute evenscan-familycamp-db --remote --file=./backup-pindah-akun-B/evenscan-familycamp-db.sql
5. Verifikasi: hitung COUNT(*) per tabel di akun B, bandingkan dengan akun A. Tampilkan tabel perbandingan A vs B.
GATE 1: Tampilkan perbandingan itu. Kalau ada selisih, BERHENTI. Kalau sama, tunggu saya ketik "Lanjut".

TAHAP 2 — Pindah R2 evenscan-familycamp-files:
1. Saat masih login akun A, catat jumlah object dan total ukuran:
   npx wrangler r2 bucket list
   npx wrangler r2 object list evenscan-familycamp-files
2. Di akun B, buat bucket baru dengan nama yang SAMA: evenscan-familycamp-files
   Pastikan R2 sudah aktif di akun B (kalau diminta kartu pembayaran oleh Cloudflare, berhenti dan beri tahu saya).
3. Salin semua object dari bucket akun A ke bucket akun B (pakai wrangler r2 / rclone / script yang kamu buat, jangan hapus object di akun A).
4. Verifikasi: jumlah object dan total ukuran di akun B harus SAMA dengan akun A. Tampilkan perbandingan A vs B.
GATE 2: Tampilkan perbandingan itu. Kalau ada selisih, BERHENTI. Kalau sama, tunggu saya ketik "Lanjut".

TAHAP 3 — Deploy Backend ms-evenscan-familycamp-api ke akun B:
1. Pastikan sudah login akun B (whoami = Muslim Scene).
2. Update wrangler.toml di folder backend ini: ganti database_id D1 lama dengan database_id BARU dari Tahap 1, dan nama bucket R2 ke bucket baru di akun B. Simpan backup wrangler.toml lama dulu.
3. Salin daftar env var (nama saja) dari akun A. Untuk secret, JANGAN salin nilainya dari output lama — minta saya isi ulang secret itu di akun B.
4. Deploy:
   npx wrangler deploy
5. Catat URL baru di akun B, contoh: https://ms-evenscan-familycamp-api.<subdomain-akun-B>.workers.dev
   URL ini PASTI beda dengan URL di akun A, karena subdomain akun B beda. Jangan pakai URL akun A lagi.
6. Tes endpoint utama (health / list) di URL baru, pastikan bisa baca data dari D1 baru.
GATE 3: Tampilkan URL baru + hasil tes. Tunggu saya ketik "Lanjut".

TAHAP 4 — Deploy Frontend ms-evenscan-familycamp-admin dan ms-evenscan-familycamp-peserta ke akun B:
1. Pastikan sudah login akun B.
2. Update API base URL / env frontend (contoh: VITE_API_URL / NEXT_PUBLIC_API_URL) ke URL backend BARU dari Tahap 3 di akun B. Jangan pakai URL backend akun A lagi.
3. Kalau Pages di akun A masih terhubung ke Git yang sama, beri tahu saya dulu — jangan deploy Pages baru sebelum koneksi Git lama diputus, supaya tidak bentrok. Tunggu instruksi saya.
4. Buat Pages project baru di akun B dengan nama yang SAMA (ms-evenscan-familycamp-admin, lalu ms-evenscan-familycamp-peserta), lalu deploy dari folder ini satu per satu.
5. Tes buka URL pages.dev baru di akun B, cek halaman bisa load dan data dari API baru tampil.
GATE 4: Tampilkan URL baru + hasil tes. Tunggu saya ketik "Lanjut".

TAHAP 5 — Verifikasi Akhir (jangan hapus apapun dulu):
- Tampilkan tabel akhir: Project | URL Akun A | URL Akun B | D1 Akun B (jumlah baris) | R2 Akun B (jumlah object) | Status Tes
- Tampilkan juga daftar yang TETAP di akun A dan TIDAK BOLEH dihapus: distribusiapp-backend, distribusiapp, kazanahrasa, ms-evenscan-api, ms-evenscan-admin, ms-evenscan-peserta, D1 evenscan-db, D1 distribusiapp-db, R2 evenscan-files, R2 konsinyasi.
- Jangan hapus project, Worker, Pages, D1, atau R2 di akun A. Penghapusan di akun A HANYA dilakukan kalau saya ketik persis: "SETUJU HAPUS AKUN A".
GATE 5: Tunggu saya ketik "SETUJU HAPUS AKUN A" atau "SELESAI, JANGAN HAPUS".