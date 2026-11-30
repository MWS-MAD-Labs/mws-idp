# AI Handoff — MWS MyIDP

Dokumen ini merangkum kondisi project terakhir agar pengerjaan dapat dilanjutkan
oleh AI/developer lain tanpa mengulang investigasi dari awal.

## 1. Tujuan dan stack

Project adalah aplikasi CRUD Individual Development Program (IDP).

- Frontend: React, TypeScript, Vite, Tailwind CSS v4.
- Backend: Bun, Hono, TypeScript.
- Database: PostgreSQL, Prisma 7.
- Authentication/authorization: MWS Central melalui `mws-central-auth`.
- Object storage: Google Drive untuk upload baru, dengan kompatibilitas baca
  dan hapus untuk dokumen MinIO lama.
- Notifikasi frontend: `react-hot-toast`.
- Warna UI utama: putih dengan burgundy sebagai brand color.
- Layout harus memenuhi area aplikasi; jangan menambahkan pembatas
  `min-h-screen` atau `min-h-[calc(...)]`.

Identity pengguna tidak disimpan pada database lokal. `personId`,
`organizationId`, email, unit, URL foto profil, role, dan permissions berasal
dari session Central.

Avatar header memakai `data.avatar_url` dari `GET /api/auth/me` Central. Backend
hanya meneruskan cookie `access_token` untuk lookup tersebut; avatar tidak
diambil dari `photo_url` employee directory.

## 2. Menjalankan development environment

PostgreSQL dan MinIO dijalankan melalui Docker Compose:

```bash
cd ~/Downloads/MWS/mws-myidp
docker compose up -d
docker compose ps
```

Port development:

| Service | Address |
| --- | --- |
| PostgreSQL Docker | `localhost:55432` |
| MinIO API | `http://localhost:59000` |
| MinIO console | `http://localhost:59001` |
| Backend Hono | `http://localhost:48117` |
| Frontend Vite | `http://localhost:5179/idp/` |

PostgreSQL memakai port host `55432` karena PostgreSQL lama masih memakai
`5432`. Data PostgreSQL lama tidak dihapus, tetapi belum dipindahkan ke volume
Docker baru.

Backend memprioritaskan `DATABASE_URL_DOCKER`, lalu fallback ke `DATABASE_URL`.
Nilainya tersimpan di `server/src/.env`; jangan menyalin isi credential ke chat
atau source code.

Jalankan migration dan backend:

```bash
cd ~/Downloads/MWS/mws-myidp/server
bun run db:migrate:deploy
bun run dev
```

Jalankan frontend di terminal lain:

```bash
cd ~/Downloads/MWS/mws-myidp/client
bun run dev
```

Jika backend sudah hidup sebelum `DATABASE_URL_DOCKER` ditambahkan, backend
harus dihentikan dan dijalankan ulang. Hot reload tidak mengganti instance
Prisma global yang sudah terhubung ke database lama.

## 3. Docker dan MinIO

File Compose utama adalah `compose.yml`. File lama `compose.minio.yml` sudah
diganti.

MinIO upstream tidak lagi menyediakan image Community Edition publik seperti
sebelumnya. Compose memakai image yang dipin:

```text
pgsty/minio:RELEASE.2026-08-04T00-00-00Z
```

Kedua container terakhir diperiksa dalam keadaan `healthy`.

Bucket dokumen dibuat otomatis oleh backend pada penggunaan pertama dan tetap
private. Backend memakai client S3 Signature V4 internal di
`server/src/lib/minio.ts`, bukan package npm `minio`.

Supporting documents:

- Maksimal 5 file per IDP.
- Maksimal 5 MB per file.
- Format yang diterima: JPG, PNG, dan PDF.
- Backend memeriksa MIME type dan magic/file signature.
- Nama file/object key dibuat server dan tidak mengekspos nama file pengguna.
- Google Drive file ID maupun storage key tidak dikirim dalam response API.
- Download selalu melewati backend dan permission check.
- Supporting document hanya dapat dibuka oleh pemilik IDP. Admin/super admin
  dapat melihat isi aktivitas staff, tetapi metadata, URL, foto, dan dokumen
  pendukung tidak dikirim oleh API admin.
- Upload, download, dan delete dokumen dicatat pada audit log.

## 4. Database dan migration

Schema berada di `server/prisma/schema.prisma`.

Model utama:

- `IdpEntry`
- `IdpDocument`
- `IdpAuditLog`

Satu IDP dapat memiliki banyak dokumen. Batas maksimal 5 dokumen ditegakkan
pada service layer.

Saat ini ada empat migration yang sudah diterapkan pada database Docker:

```text
20261127062230_init_idp
20261127071536_add_idp_documents
20261127160000_add_idp_documents
20261127190000_expand_system_audit
```

Dua migration terakhir terlihat mirip. Migration ketiga bersifat idempotent
(`IF EXISTS`/`IF NOT EXISTS`) dan sudah tercatat sebagai applied. Jangan
menghapus atau mengubah migration yang sudah applied tanpa strategi migration
yang benar.

Command Prisma:

```bash
bun run db:validate
bun run db:generate
bunx prisma migrate status
bun run db:migrate:deploy
```

## 5. Authentication, roles, dan permissions

Session berasal dari Hub/Central. Route API dilindungi middleware Central auth.

Role aplikasi:

- `USER`
- `ADMIN`
- `SUPER_ADMIN`

Permissions penting:

- `dashboard.read`
- `idp.read`
- `idp.create`
- `idp.update`
- `idp.delete`
- `staff.read`
- `audit.read`

Script permission:

```bash
cd server
bun run permissions:check
bun run permissions:sync
```

CRUD personal selalu mengambil owner dari session. Client tidak boleh mengirim
atau memilih owner data.

## 6. Route frontend

Route aktif pada `client/src/App.tsx`:

| Route | Fungsi |
| --- | --- |
| `/idp/` | Personal dashboard |
| `/idp/history` | Daftar aktivitas IDP |
| `/idp/history/input` | Membuat IDP |
| `/idp/history/input/:id` | Melihat IDP |
| `/idp/history/input/:id/edit` | Mengubah IDP |
| `/idp/staff` | Daftar staff untuk admin |
| `/idp/staff/activities` | Aktivitas staff |
| `/idp/staff/activities/:id` | Aktivitas staff tertentu |
| `/idp/logs` | Audit log untuk super admin |

Setelah create atau update IDP berhasil, frontend sekarang melakukan navigasi
ke dashboard `/idp/`, bukan ke daftar riwayat.

## 7. API yang sudah tersedia

### Session dan auth

- `GET /idp/auth/sso`
- `GET /idp/auth/hub`
- `GET /idp/auth/logout`
- `GET /idp/auth/session-config`
- `GET /idp/api/session`

Masa login mengikuti Hub selama 7 hari. Access cookie Hub tetap berumur pendek
dan frontend melakukan refresh otomatis melalui endpoint Hub sebelum kedaluwarsa.
Saat aplikasi dibuka dengan access cookie yang sudah habis tetapi refresh session
masih aktif, frontend mencoba refresh sekali lalu memuat ulang
`/idp/api/session`.
Login dicatat sekali per Hub session melalui event key unik agar refresh halaman
atau refresh access token tidak membuat duplikasi log login.
Penulisan audit login bersifat best-effort: kegagalan audit dilaporkan pada log
server tetapi tidak boleh menggagalkan response session/login.

### Personal dashboard

- `GET /idp/api/dashboard/me?period=&value=`
- `GET /idp/api/dashboard/periods?scope=me`
- `GET /idp/api/idp/dashboard` — endpoint lama, dipertahankan untuk kompatibilitas.

### CRUD IDP

- `GET /idp/api/idp`
- `POST /idp/api/idp`
- `GET /idp/api/idp/:id`
- `PATCH /idp/api/idp/:id`
- `DELETE /idp/api/idp/:id`

### Supporting documents

- `POST /idp/api/idp/:id/documents`
- `GET /idp/api/idp/:id/documents/:documentId/download`
- `DELETE /idp/api/idp/:id/documents/:documentId`

### Admin

- `GET /idp/api/admin/staff`
- `GET /idp/api/admin/staff/:personId/activities`
- `GET /idp/api/admin/audit-logs`

## 8. Dashboard dan rumus bisnis

Sumber aturan bisnis berada di `Dashboard.md`.

Dashboard personal sudah menggunakan aturan berikut:

| Category | Target tahunan |
| --- | ---: |
| Career | 200 jam |
| Physical Health | 25 jam |
| Spirituality | 25 jam |
| Mental Health | 25 jam |
| Community Involvement | 25 jam |

Divisor periode:

- Weekly: 52.
- Monthly: 12.
- Semester: 2.
- Yearly: 1.

Rumus:

```text
period_target = yearly_target / divisor
achieved = SUM(durationMinutes) / 60
rate = achieved / period_target * 100
```

Aturan lain:

- Tahun akademik berjalan Juli sampai Juni.
- Weekly berjalan Senin sampai Minggu.
- Semester 1: Juli–Desember.
- Semester 2: Januari–Juni.
- Semua 5 kategori selalu dikembalikan walaupun nilainya nol.
- Rate dan radar tidak di-clamp.
- Hanya lebar progress bar yang dibatasi maksimal 100%.
- Fresh/green jika update kurang dari 7 hari.
- Yellow jika kurang dari 14 hari.
- Red jika 14 hari atau lebih.
- `none`/N/A jika belum ada data.
- Perhitungan tanggal memakai timezone `Asia/Jakarta`.

Perbedaan dengan `Dashboard.md`: schema sekarang belum memiliki
`activity_date`, sehingga filter periode dan last update memakai `createdAt`.
Jangan mengubah aturan ini diam-diam; jika `activity_date` akan ditambahkan,
buat migration dan input UI yang jelas.

Pure helpers berada di `server/src/lib/dashboard.ts` dan sudah memiliki unit
test untuk week boundary, pergantian tahun, rollover Juli, semester, serta
status 7/14 hari.

Dashboard staff/agregat lengkap dari `Dashboard.md` belum diimplementasikan.
Yang sudah tersedia baru personal dashboard dan halaman admin lama. Pekerjaan
selanjutnya dapat menambahkan aggregate calculation, unit/staff filters,
stats participants/submissions/total hours, dan backend scope check di satu
tempat.

## 9. Frontend/UI yang sudah selesai

- `react-hot-toast` dipasang global melalui `App.tsx`.
- Form IDP sudah terhubung ke CRUD API.
- Daftar IDP sudah terhubung ke list/delete API.
- Supporting documents dapat dipilih, divalidasi, diunggah, ditampilkan,
  di-download, dan dihapus. File gambar memiliki preview sebelum upload dan
  pada halaman detail/edit IDP.
- Daftar staff sudah membaca direktori Central, menampilkan unit/jabatan/status
  dan ringkasan IDP, serta mendukung pencarian, filter status, dan pagination.
  Scope direktori dan scope aktivitas dipisahkan: MADLABS serta Director dapat
  melihat aktivitas semua unit; Head hanya melihat ringkasan/detail aktivitas
  staff dengan `unit_id` yang sama, walaupun role-nya dapat membuka daftar semua
  unit. Backend menegakkan aturan detail sehingga URL tidak dapat dibypass, dan
  API daftar mengembalikan `idp: null` untuk unit yang aktivitasnya dibatasi.
- Tombol `Lihat` pada daftar staff membuka `/idp/staff/activities/:id`. Halaman
  tersebut sudah aktif, memiliki pagination/loading/error/empty state, dan
  selalu menampilkan dokumentasi sebagai disembunyikan untuk privasi.
- Halaman `/idp/logs` sudah membaca audit log backend dan menampilkan login, CRUD
  IDP, akses dokumen, serta akses admin ke aktivitas staff. Audit database
  mendukung system event tanpa `idpEntryId`, category, atau duration.
- Dashboard personal memiliki:
  - filter Weekly/Monthly/Semester/Yearly;
  - daftar periode yang memiliki data dan periode saat ini;
  - radar chart SVG;
  - summary table;
  - target/progress/status;
  - loading, empty, dan error/retry state;
  - link ke activity log dan form input.
- Category dan status colors didefinisikan sebagai CSS variables di
  `client/src/index.css`.
- UI mengikuti warna putih dan burgundy.

File frontend penting:

- `client/src/pages/Dashboard.tsx`
- `client/src/pages/IdpForm.tsx`
- `client/src/pages/IdpTable.tsx`
- `client/src/components/dashboard/PeriodFilter.tsx`
- `client/src/components/dashboard/RadarChart.tsx`
- `client/src/components/dashboard/SummaryTable.tsx`
- `client/src/lib/dashboard.ts`
- `client/src/lib/api.ts`

## 10. Rate limit dan security

Rate limit aktif per organization/person:

- API umum: 120 request per menit.
- Mutation IDP: 30 request per menit.
- Upload dokumen: 10 request per 15 menit.

Rate limiter saat ini memakai memory satu proses. Jika backend dijalankan pada
lebih dari satu instance, pindahkan counter ke Redis/shared store.

Security lain yang aktif:

- Central session dan permission middleware.
- CSRF origin validation.
- CORS allowlist.
- Secure headers.
- Owner scoping berdasarkan session.
- File content signature validation.
- Private Google Drive/legacy MinIO storage dan download melalui backend.
- Audit log untuk mutation dan akses dokumen.
- Audit log untuk login (satu kali per Hub session) dan pembukaan aktivitas
  staff oleh admin/super admin.
- Endpoint download bukti dokumen bersifat owner-only; permission `staff.read`
  tidak lagi memberi akses file staff.

## 11. Verifikasi terakhir

Verifikasi terakhir berhasil:

```text
Backend TypeScript typecheck: pass
Backend tests: 19 pass, 0 fail
Prisma validate: pass
Prisma generate: pass
Migration audit baru: tervalidasi terhadap database PostgreSQL bersih dan
diterapkan pada database Docker lokal
Frontend ESLint: pass
Frontend TypeScript build: pass
Vite production build: pass
Docker Compose config: pass
PostgreSQL container health: healthy
MinIO container health: healthy
UI deterministic scan: 0 findings
```

Tidak ada detector ignore/suppression yang ditambahkan.

## 12. Known limitations dan pekerjaan berikutnya

Prioritas yang masih perlu dipertimbangkan:

1. Restart backend lama agar benar-benar memakai PostgreSQL Docker di `55432`.
2. Uji create IDP + upload dokumen melalui browser setelah restart backend.
3. Tentukan apakah data dari PostgreSQL lama di `5432` perlu dimigrasikan ke
   volume Docker baru.
4. Implementasikan staff/aggregate dashboard sesuai bagian staff pada
   `Dashboard.md`. Daftar staff dan aktivitas staff per user sudah selesai.
5. Tambahkan `activity_date` jika tanggal aktivitas harus berbeda dari waktu
   record dibuat.
6. Pindahkan rate-limit storage ke Redis sebelum horizontal scaling.
7. Ganti credential development MinIO dan PostgreSQL untuk deployment.
8. Verifikasi akses tulis service account ke Shared Drive pada environment yang
   memiliki koneksi keluar ke Google API. Dokumen baru memakai key berawalan
   `gdrive:`; dokumen lama tanpa prefix tetap diarahkan ke MinIO.

## 13. Aturan untuk AI berikutnya

- Jangan menghapus data atau volume Docker tanpa persetujuan pengguna.
- Jangan menampilkan isi secret dari `server/src/.env`.
- Jangan membuat tabel users/roles lokal; identity tetap berasal dari Central.
- Jangan mempercayai owner/email/unit dari request personal.
- Jangan mengubah rumus pada `Dashboard.md` tanpa konfirmasi pengguna.
- Gunakan `apply_patch` untuk edit file dan pertahankan perubahan pengguna yang
  tidak berkaitan.
- Jalankan typecheck, tests, Prisma validate, lint, dan production build setelah
  perubahan material.
