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
- `FRONTEND_URL`
- `CENTRAL_API_BASE_URL`
- `CENTRAL_API_TOKEN`
- `CENTRAL_ORGANIZATION_ID`
- `CENTRAL_APPLICATION_ID` (fallback: `HUB_SSO_APP_ID`, lalu `idp`)
- `HUB_BASE_URL`
- `MINIO_ENDPOINT`, `MINIO_PORT`, dan `MINIO_USE_SSL`
- `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY`, dan `MINIO_BUCKET`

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

Semua endpoint `/api/*` memerlukan Hub session dan entitlement Central aktif.

- `GET /auth/sso` (entry dari kartu Hub)
- `GET /auth/hub`
- `GET /auth/logout`
- `GET /api/session`
- `GET /api/dashboard/me?period=&value=`
- `GET /api/dashboard/periods?scope=me`
- `GET /api/idp/dashboard`
- `GET /api/idp`
- `POST /api/idp`
- `GET /api/idp/:id`
- `PATCH /api/idp/:id`
- `DELETE /api/idp/:id`
- `POST /api/idp/:id/documents`
- `GET /api/idp/:id/documents/:documentId/download`
- `DELETE /api/idp/:id/documents/:documentId`
- `GET /api/admin/staff`
- `GET /api/admin/staff/:personId/activities`
- `GET /api/admin/audit-logs`

CRUD personal selalu mengambil organization/person ID dari session. Client tidak
dapat memilih owner data. Create, update, dan delete dicatat ke audit log dalam
transaksi database yang sama.

Dokumen pendukung disimpan pada bucket MinIO private. Format yang diizinkan
adalah JPG, PNG, dan PDF, maksimal 5 file per IDP dan 5 MB per file. Nama object
dibangkitkan server, isi file diperiksa menggunakan signature file, dan key
storage tidak pernah dikirim ke client.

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
