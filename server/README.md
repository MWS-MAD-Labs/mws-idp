# IDP server

Backend Bun + Hono untuk data IDP. Identity, role, permission, dan direktori
staff berasal dari MWS Central; database lokal tidak menyimpan akun pengguna.

## Setup

```bash
bun install
```

Environment minimum:

- `DATABASE_URL`
- `DATABASE_URL_DOCKER` (opsional; diprioritaskan untuk Compose lokal)
- `APP_BASE_PATH` (opsional, default `/idp`)
- `FRONTEND_URL` (origin frontend tanpa path, misalnya
  `https://app.millenniaws.sch.id`)
- `CENTRAL_API_BASE_URL`
- `CENTRAL_API_TOKEN` (API client token dengan scope `classes:read` agar lookup
  academic year dapat dibaca)
- `CENTRAL_ORGANIZATION_ID`
- `CENTRAL_APPLICATION_ID` (fallback: `HUB_SSO_APP_ID`, lalu `idp`)
- `HUB_BASE_URL`
- `GDRIVE_ID` untuk folder tujuan Google Drive
- `GOOGLE_SERVICE_ACCOUNT_JSON_BASE64` berisi credential service account JSON
  dalam Base64 satu baris. `GOOGLE_SERVICE_ACCOUNT_FILE` hanya menjadi fallback
  untuk development lokal.
- `DOCUMENT_STORAGE_PROVIDER` (opsional: `google-drive` atau `minio`; jika
  kosong, Google Drive dipakai ketika `GDRIVE_ID` tersedia)
- Konfigurasi `MINIO_*` hanya diperlukan sebagai fallback atau untuk membaca
  dokumen lama yang masih tersimpan di MinIO

Untuk development lokal, PostgreSQL dan MinIO dijalankan bersama melalui
Docker Compose:

```bash
cd ..
docker compose up -d
docker compose ps
cd server
bun run db:migrate:deploy
```

PostgreSQL Docker tersedia di `localhost:55432`, API MinIO di
`http://localhost:59000`, dan console MinIO di `http://localhost:59001`.
Konfigurasi Compose ini hanya untuk local development: PostgreSQL memakai
`trust` dan credential MinIO default harus diganti sebelum deployment.

Jalankan server:

```bash
  bun run dev
```

Validasi bahwa service account dapat menulis dan menghapus file uji pada folder
Google Drive yang dikonfigurasi:

```bash
bun run storage:check
```

## Migrasi respons Google Form

Ekspor respons Google Forms sebagai CSV atau XLSX. Bagikan folder upload Google
Form sebagai Viewer kepada service account Google Drive IDP agar bukti dapat diperiksa dan disalin.
Importer tidak mereferensikan file sumber secara langsung: setiap bukti disalin
ke folder Drive IDP agar penghapusan record tidak menghapus upload Google Form.

Alur utama tersedia pada halaman `/idp/data-transfer`. Role `ADMIN` dan
`SUPER_ADMIN` dapat mengekspor data sesuai scope aktivitasnya sebagai CSV atau
XLSX, tetapi preview dan eksekusi migrasi hanya dapat dilakukan oleh
`SUPER_ADMIN`. Upload memakai file respons asli CSV/XLSX dari Google Forms,
memblokir eksekusi selama masih ada baris invalid, lalu memproses data per batch
dan melewati respons yang sudah pernah berhasil diimport. Jalur migrasi menerima
semua MIME type dan ukuran evidence dari Google Drive. Pembatasan tipe dan ukuran
upload normal tetap berlaku di luar jalur migrasi. Durasi pada input normal,
migrasi UI, dan script import wajib berupa angka bulat antara 1 dan 525.600
menit (setara 365 hari).

Script berikut tetap tersedia sebagai jalur operasional dari server bila UI
tidak dapat digunakan. Untuk alur script, simpan CSV respons di folder `tmp/`
pada root repository. Folder ini diabaikan Git karena berisi data pribadi.

Jalankan dry-run terlebih dahulu. Dry-run mencocokkan email dengan direktori
Central, memvalidasi seluruh baris, memeriksa akses/tipe/ukuran file Drive, dan
mengecek duplikat tanpa menulis data:

```bash
bun run import:google-form -- --file "../tmp/Self Improvement Program Report (Responses) - Form Responses 3.csv"
```

Setelah laporan dry-run bersih, backup database lalu jalankan apply. Environment
guard wajib diaktifkan agar import tidak dapat dijalankan tanpa sengaja:

```bash
ALLOW_GOOGLE_FORM_IMPORT=1 bun run import:google-form -- \
  --file "../tmp/Self Improvement Program Report (Responses) - Form Responses 3.csv" \
  --apply
```

Setiap baris memakai event key deterministik pada audit log. Menjalankan ulang
file yang sama akan melewati respons yang sudah berhasil diimport. Gunakan
`--skip-invalid` hanya setelah laporan exception ditinjau; nilai invalid tidak
pernah dipotong atau diperbaiki otomatis.

## Staff analytics

Halaman `/idp/analytics` tersedia khusus untuk `ADMIN` dan `SUPER_ADMIN`.
Dashboard menampilkan partisipasi staff, total aktivitas, durasi belajar,
distribusi kategori, tren per periode, peringkat unit, dan staff teratas. Admin
mengikuti scope aktivitas unit yang sudah berlaku; Super Admin dapat melihat
seluruh unit. Filter periode memakai kalender academic year dari Central.

## Permission Central

Publish manifest permission aplikasi:

```bash
bun run permissions:check
bun run permissions:sync
```

`permissions:sync` tidak mengubah role. Terapkan preset yang dicetak oleh script
ke role `USER`, `ADMIN`, dan `SUPER_ADMIN` di Central. Penghapusan permission
harus dikonfirmasi eksplisit dengan `--confirm-removals`.

## API

Semua endpoint `/idp/api/*` memerlukan Hub session dan entitlement Central
aktif. Prefix `/idp` berasal dari `APP_BASE_PATH` dan dapat diganti bila perlu.

- `GET /idp/auth/sso` (entry dari kartu Hub)
- `GET /idp/auth/hub`
- `GET /idp/auth/logout`
- `GET /idp/api/session`
- `GET /idp/api/dashboard/me?period=&value=`
- `GET /idp/api/admin/analytics?period=&value=` (`ADMIN`, `SUPER_ADMIN`)
- `GET /idp/api/admin/data-transfer/export?format=csv|xlsx`
- `POST /idp/api/admin/data-transfer/preview` (`SUPER_ADMIN`)
- `POST /idp/api/admin/data-transfer/import?offset=&limit=` (`SUPER_ADMIN`)
- `GET /idp/api/dashboard/periods?scope=me`
- `GET /idp/api/idp/dashboard`
- `GET /idp/api/idp`
- `POST /idp/api/idp`
- `GET /idp/api/idp/:id`
- `POST /idp/api/idp/:id/edit-request`
- `POST /idp/api/idp/:id/delete-request`
- `POST /idp/api/idp/:id/documents`
- `GET /idp/api/idp/:id/documents/:documentId/download`
- `GET /idp/api/admin/idp-requests?status=pending|approved|rejected`
- `PATCH /idp/api/admin/idp-requests/:requestId`
- `GET /idp/api/admin/staff`
- `GET /idp/api/admin/staff/:personId/activities`
- `GET /idp/api/admin/audit-logs`

Operasi personal selalu mengambil organization/person ID dari session. Client
tidak dapat memilih owner data. Record yang sudah dikirim tidak dapat diubah atau
dihapus langsung: user membuat request, lalu Head of Unit atau Unit Admin pada
unit yang sama melakukan review. Request pending otomatis ditolak setelah tiga
hari. Create, request, keputusan reviewer, dan expiry dicatat ke audit log.

Academic year bukan bagian dari form atau record IDP. Dashboard mengambil
academic year aktif beserta tanggal semester dari endpoint internal Central,
memilih periode aktif secara otomatis, lalu memfilter IDP berdasarkan tanggal
submission. Batas tanggal periode aktif mengikuti `start_date`/`end_date`
Central; periode historis tetap diturunkan dari tanggal submission agar dapat
dipakai oleh report personal maupun report Admin/Super Admin.

Semua endpoint mutation IDP mewajibkan header `Idempotency-Key` berupa UUID.
Hasil mutation disimpan bersama perubahan database dalam satu transaksi sehingga
retry dengan key yang sama mengembalikan hasil pertama tanpa menggandakan record,
upload, audit log, atau keputusan reviewer. Receipt disimpan selama tujuh hari.

Dokumen baru disimpan secara private pada folder Google Drive yang ditentukan
oleh `GDRIVE_ID`. Untuk upload dengan service account, gunakan Shared Drive dan
tambahkan email service account sebagai anggota dengan akses tulis. Format yang
diizinkan adalah JPG, PNG, dan PDF, maksimal 5 file per IDP dan 5 MB per file.
Nama file dibangkitkan server, isi file diperiksa menggunakan signature file,
dan Google Drive file ID tidak pernah dikirim ke client. Dokumen pada record
yang sudah dikirim bersifat read-only. Dokumen MinIO lama tetap dapat dibaca
berdasarkan format storage key yang sudah tersimpan.

Google Drive membuat folder unit secara otomatis di bawah `GDRIVE_ID`. Nama
file menggunakan format slug `unit_nama_category.ext`; nama asli tetap disimpan
di database untuk tampilan dan nama file saat pengguna mengunduh dokumen.

## Deployment Docker dan Komo

Workflow [GitHub Actions](../.github/workflows/ci-cd.yml) menjalankan validasi
backend dan frontend secara paralel pada push ke `main` atau `staging`, lalu
memvalidasi Compose dan membangun image Docker. Khusus branch `staging`, workflow
memanggil webhook Komodo setelah semua validasi berhasil. Deployment `main`
belum diaktifkan.

Simpan `KOMODO_WEBHOOK_URL_STAGING` dan `KOMODO_WEBHOOK_SECRET_STAGING` sebagai
secret pada GitHub Environment `staging`. Jangan pasang trigger deploy langsung
dari push ke stack yang sama karena deployment harus dimulai oleh job webhook
setelah seluruh job sebelumnya berhasil.

Untuk bootstrap pertama sebelum Central staging tersedia, ketiga environment
`CENTRAL_API_BASE_URL`, `CENTRAL_API_TOKEN`, dan `CENTRAL_ORGANIZATION_ID` boleh
dikosongkan. Healthcheck tetap tersedia, tetapi login dan API yang membutuhkan
Central belum dapat dipakai. Setelah Central staging aktif, isi konfigurasi
tersebut dan jalankan `bun run permissions:sync` dari terminal container Komodo
atau panggil endpoint Central secara manual.

`compose.yml` digunakan untuk dependency development lokal. Deployment Komo
harus memakai `docker-compose.yml`, yang menjalankan PostgreSQL, backend Bun,
dan frontend Nginx. Nginx melayani SPA pada `/idp`, meneruskan
`/idp/api/*` serta `/idp/auth/*` tanpa menghapus prefix, dan tetap healthy saat
backend sedang restart.

Proxy memakai connect timeout 5 detik dan bounded upstream retry untuk error
502/503/504. Browser memberi timeout 30 detik untuk request biasa dan 120 detik
untuk upload. Retry yang aman dibatasi dua kali dengan exponential backoff dan
jitter; mutation hanya di-retry ketika memiliki `Idempotency-Key`.

Salin `docker-compose.env.example` menjadi `.env`, lalu isi seluruh credential.
Simpan credential Google sebagai secret `GOOGLE_SERVICE_ACCOUNT_JSON_BASE64`
dalam Base64 satu baris. Credential diteruskan ke container sebagai environment
variable dan tidak pernah disalin ke image atau repository.

Gunakan `COMPOSE_PROJECT_NAME`, `GATEWAY_ALIAS`, dan host port yang berbeda
untuk stack staging dan production apabila keduanya berada pada Docker host
yang sama. Contoh env menggunakan nama serta port khusus staging.

Nilai environment publik:

| Environment | `FRONTEND_URL` | URL aplikasi |
| --- | --- | --- |
| Staging | `https://app-stg.mws.web.id` | `https://app-stg.mws.web.id/idp/` |
| Production | `https://app.millenniaws.sch.id` | `https://app.millenniaws.sch.id/idp/` |

Jika gateway network belum tersedia pada host, buat sekali:

```bash
docker network create mws-unified
```

Validasi dan jalankan stack:

```bash
docker compose -f docker-compose.yml config
docker compose -f docker-compose.yml up -d --build
docker compose -f docker-compose.yml ps
```

Migration dijalankan otomatis sebelum backend mulai. Healthcheck frontend ada
di `/health`, sedangkan healthcheck backend tersedia melalui `/idp/health`.
Daftarkan entry/callback Hub per environment:

- `https://app-stg.mws.web.id/idp/auth/sso`
- `https://app.millenniaws.sch.id/idp/auth/sso`

API dibatasi 120 request/menit per pengguna, mutation IDP 30 request/menit,
dan upload dokumen 10 request/15 menit. Counter saat ini berada di memory satu
proses; gunakan shared store seperti Redis apabila server dijalankan dalam
lebih dari satu instance.

## Dashboard

Dashboard selalu mengembalikan lima kategori. Target tahunan adalah Career
200 jam dan masing-masing 25 jam untuk Physical Health, Spirituality, Mental
Health, serta Community Involvement. Target periode dibagi dengan 52 untuk
weekly, 12 untuk monthly, 2 untuk semester, dan 1 untuk yearly.

Jam tercapai dihitung dari `SUM(duration_minutes) / 60`. Persentase adalah
`achieved / target * 100` dan tidak dibatasi; hanya lebar progress bar di UI
yang dibatasi 100%. Tahun akademik berjalan Juli sampai Juni. Karena schema
IDP saat ini belum memiliki `activity_date`, filter periode dan tanggal update
menggunakan `created_at` dalam timezone Asia/Jakarta.

## Database

Validasi dan generate client:

```bash
bun run db:validate
bun run db:generate
```

Untuk database Docker yang baru, terapkan migration yang sudah disimpan:

```bash
bun run db:migrate:deploy
```
