# SIMRT — Aturan Pengerjaan Repo

Sistem Manajemen Warga RT/RW: pencatatan warga, kas transparan, kegiatan dan pengumuman, dokumentasi, struktur pengurus, dan halaman publik. Semua teks UI berbahasa Indonesia.

Blok bawaan Next.js di file ini (`nextjs-agent-rules` dan `nextjs-agent-upgrade`) tetap berlaku dan tidak boleh diedit. Sebelum menulis kode Next.js, baca panduan yang relevan di `node_modules/next/dist/docs/`, dan perhatikan peringatan deprecation. Jangan mengandalkan ingatan tentang API Next.js.

Upgrade Next.js tidak dikerjakan di tengah tugas fitur. Jika CLI menampilkan pengingat upgrade, sebutkan di laporan akhir dan biarkan upgrade dikerjakan sebagai tugas tersendiri.

## Stack

- Next.js (App Router) + TypeScript strict
- Tailwind CSS
- Drizzle ORM + Neon Postgres
- Zod untuk semua validasi input dan env
- Package manager: **npm** (ada `package-lock.json`). Jangan membuat lockfile lain.

## Struktur

Buat folder hanya saat dibutuhkan, dan ikuti pola ini.

```
src/
  app/                  # rute tipis: ambil data, panggil komponen modul
    (publik)/           # halaman publik, server-rendered
    (auth)/             # masuk, daftar
    (app)/              # area pengurus, layout menjaga sesi
  modules/<nama>/       # warga, keuangan, kegiatan, dokumentasi, struktur, pengaturan, auth
    schema.ts           # tabel Drizzle
    validators.ts       # skema Zod (dipakai form dan action)
    queries.ts          # baca data, server-only
    actions.ts          # Server Actions, tulis data
    components/
  db/                   # index.ts (koneksi), schema.ts (re-export), seed.ts
  lib/                  # permissions, session, audit, format, env, errors
  components/ui/        # komponen generik (button, modal, toast, tabel)
  components/layout/    # sidebar, bottom nav, page header
  styles/ atau app/globals.css   # token desain

```

Aturan impor:

- `app/` boleh mengimpor dari `modules/`, `components/`, `lib/`.
- Antar-`modules` tidak saling impor langsung. Pakai fungsi yang diekspor dari `queries.ts`.
- File yang menyentuh database memakai `import 'server-only'`.

## Penamaan

- Identifier kode dalam bahasa Inggris. Istilah domain boleh Indonesia: `warga`, `kegiatan`, `struktur`, `iuran`, `kas`.
- Tabel dan kolom `snake_case`, tabel berbentuk tunggal atau jamak secara konsisten (ikuti yang sudah ada).
- Komponen `PascalCase`, file `kebab-case.tsx`.
- Teks UI, pesan error, dan label selalu Indonesia, singkat, sopan, tanpa istilah teknis.

## Data dan database

- Semua perubahan skema lewat migrasi Drizzle: `npx drizzle-kit generate`, lalu `npx drizzle-kit migrate`. Jangan edit file migrasi yang sudah ada. Jangan memakai `push` ke database yang berisi data nyata.
- Uang disimpan sebagai **integer rupiah**, tidak pernah float. Format tampilan lewat `formatRupiah` di `lib/format.ts`.
- Tanggal transaksi bertipe `date`. Waktu pencatatan bertipe `timestamp` dengan zona waktu.
- **Tidak ada hapus permanen** untuk data warga, transaksi, kegiatan, dan pengguna. Pakai `archived_at` + alasan, atau `cancelled_at` + `cancel_reason`. Perubahan penting dicatat ke audit log.
- Perhitungan saldo dan laporan selalu mengabaikan transaksi yang dibatalkan.
- Tipe transaksi: `kas_rutin` (wajib terkait warga), `income` (tanpa warga), `expense`. Kategori dikelola di tabel kategori.
- Operasi multi-langkah (misalnya membatalkan transaksi + audit log) harus dalam satu transaksi database. Aplikasi memakai satu driver `pg` (node-postgres) yang mendukung transaksi interaktif, jadi jalankan operasi tersebut di dalam `db.transaction`. Pindah antar-PostgreSQL cukup dengan mengganti URL di env.
- **Tenancy: satu RT per instalasi.** Satu instalasi aplikasi melayani satu organisasi RT/RW (`organizations`). Pertahankan cakupan organisasi dan kelompok pada data sebagai batas isolasi.
  - Semua tabel data bisnis (warga, transaksi, kategori, kegiatan, dokumentasi, jabatan, periode, peran, pengguna, audit log) punya kolom `org_id` (NOT NULL, foreign key, ber-indeks).
  - `org_id` selalu diambil dari sesi di server, tidak pernah dari input klien. Semua query lewat satu helper terscope (mis. `getOrgScopedDb(orgId)`); dilarang memfilter `org_id` manual di tiap query.
  - Keunikan data dibuat per organisasi (mis. unique `(org_id, nik)`), kecuali yang memang harus global: `username` pengguna dan `slug` halaman publik.
  - Pendaftaran RT baru membuat organisasi, peran bawaan (Super Admin, Sekretaris, Bendahara, Seksi Kegiatan), kategori bawaan, dan akun Super Admin dalam **satu transaksi database**.
  - Halaman publik diakses lewat `/` dan hanya membaca organisasi tunggal. Bila belum ada organisasi atau ada lebih dari satu, jangan tampilkan data organisasi mana pun.
  - Pembatasan registrasi satu kali sudah diterapkan: `registerOrganization` mengambil advisory lock transaksi PostgreSQL sebelum memeriksa `organizations`, menolak pendaftaran berikutnya dengan `REGISTRATION_CLOSED`, dan `/daftar` mengalihkan ke `/` setelah organisasi ada.
  - Setiap modul wajib punya test isolasi: pengguna organisasi A tidak dapat membaca atau mengubah data organisasi B.
- Semua query tabel bisnis ber-`org_id` memakai helper `scoped(orgId)` dari `lib/scope.ts`; `orgId` selalu berasal dari sesi, bukan input klien.
  - `scoped(orgId).where(tabel, ...kondisi)` selalu menambahkan `org_id` sebelum kondisi tambahan.
  - `scoped(orgId).values(tabel, data)` menimpa `org_id` pada data sehingga nilai dari klien diabaikan.
  - Jangan menulis `eq(tabel.orgId, ...)` manual di query modul.
  - Tabel lintas organisasi seperti `organizations` dan `rate_limits` tidak memakai helper ini.

## Alur tulis data (wajib sama di semua modul)

Setiap Server Action mengikuti urutan ini, lewat helper bersama (mis. `secureAction`) agar tidak ada yang terlewat:

1. Validasi input dengan Zod.
2. Ambil sesi. Tolak jika tidak ada.
3. Cek izin `can(modul, aksi)` **di server**. Menyembunyikan tombol di UI tidak dianggap pengamanan.
4. Jalankan perubahan dalam transaksi database bila lebih dari satu langkah.
5. Catat audit log (siapa, apa, kapan).
6. `revalidatePath` / `revalidateTag` yang relevan.
7. Kembalikan hasil terstruktur `{ ok: true, data }` atau `{ ok: false, error }`. Jangan melempar error mentah ke UI.

Pengecualian: alur auth pra-sesi (login, logout, registrasi, serta pemuatan sesi dan izin di `src/lib/session.ts`, `src/lib/permissions.ts`, dan `src/modules/auth`) boleh memakai filter `org_id` manual dan tulisan langsung tanpa `secureAction`, karena sesi belum ada atau modul ini yang membangunnya. Pengecualian tidak berlaku untuk modul lain.

## Izin dan peran

- Modul: `warga`, `keuangan`, `kegiatan`, `dokumentasi`, `struktur`, `pengaturan`.
- Aksi: `lihat`, `tambah`, `ubah`, `arsip`, `publikasi`, `ekspor`. Modul `warga` punya tambahan `lihatSensitif`.
- Peran bawaan: Super Admin (akses penuh), Sekretaris, Bendahara, Seksi Kegiatan. Peran dapat dikustomisasi.
- Semua pengecekan lewat `lib/permissions.ts`. Jangan menulis logika izin di tempat lain.
- Aksi yang mengubah peran, status, atau mengarsipkan pengguna wajib memanggil `assertNotLastSuperAdmin` dan, saat menonaktifkan, mencabut sesi (`revokeUser`).
- Setiap modul baru wajib punya test lintas-organisasi lewat aksi nyata, bukan hanya helper.
- Tulisan data selalu lewat `secureAction` kind `'write'`.

## Keamanan dan privasi

- Password di-hash (argon2 atau bcrypt). Sesi lewat cookie `httpOnly`, `secure`, `sameSite`. Jangan menyimpan password atau token di log.
- Rahasia hanya di environment variable. Validasi dengan Zod di `lib/env.ts`. Jangan commit `.env*`.
- NIK, nomor KK, dan kontak warga adalah data sensitif: hanya tampil utuh bila pengguna punya `lihatSensitif`, selain itu disamarkan. Jangan menulisnya ke log, URL, atau pesan error. Data seed hanya data fiktif.
- Halaman publik otomatis menampilkan identitas RT dan ringkasan agregat kas per kelompok untuk organisasi tunggal, tanpa menampilkan data pribadi warga atau rincian transaksi. Bagan pengurus yang diterbitkan boleh menampilkan nama warga sebagai pemegang jabatan; data pribadi warga lainnya tetap tidak boleh ditampilkan. Bagian publik lainnya hanya ditampilkan bila diaktifkan di pengaturan organisasi.
- Upload (foto, bukti bayar) divalidasi tipe dan ukurannya di server, disimpan di object storage, bukan di database.
- Semua data dari pengguna yang masuk ke tampilan tidak boleh memakai `dangerouslySetInnerHTML` tanpa sanitasi.

## UI dan aksesibilitas

- Mobile first. Cek 375px dan desktop. Bottom nav mobile memuat 4 menu utama + Menu. Sidebar tampil di layar lg ke atas.
- Gunakan token, jangan hardcode warna. Aksen hijau lewat `brand`, netral lewat `neutral`, status lewat `semantic`. Definisikan di konfigurasi tema Tailwind yang dipakai repo.
  
  | Token                              | Nilai                                                     |
  | ---------------------------------- | --------------------------------------------------------- |
  | brand 50 / 100 / 200 / 300 / 400   | `#F0FAF3` / `#DCF2E3` / `#BAE5C8` / `#8DD2A5` / `#5BB97C` |
  | brand 500 / 600 / 700 / 800 / 900  | `#34A05E` / `#258349` / `#1F683C` / `#1B5233` / `#16432B` |
  | neutral 50 / 100 / 200 / 300 / 400 | `#F7F8F7` / `#EEF0EE` / `#DDE1DE` / `#C3C9C5` / `#9AA39D` |
  | neutral 500 / 600 / 700 / 900      | `#6B756F` / `#4F5853` / `#384039` / `#151917`             |
  | success / bg                       | `#1F683C` / `#DCF2E3`                                     |
  | warning / bg                       | `#92400E` / `#FEF3C7`                                     |
  | danger / bg                        | `#B42318` / `#FEE4E2`                                     |
  | info / bg                          | `#1D5FA8` / `#E3EEFA`                                     |
  | income / bg                        | `#1F683C` / `#DCF2E3`                                     |
  | expense / bg                       | `#B7481A` / `#FCEBE0`                                     |
  
- Font: Plus Jakarta Sans (pakai `next/font`). Radius: 8px (sm), 12px (md), 16px (lg).
- Target sentuh minimal 44px. Fokus selalu terlihat. Angka uang memakai `tabular-nums`.
- Tabel punya caption yang dibaca screen reader. Status tidak hanya dibedakan lewat warna (tambahkan ikon atau teks).
- Ada state kosong, state memuat, dan state error di setiap daftar dan form. Aksi destruktif memakai dialog konfirmasi.
- Hormati `prefers-reduced-motion`. Elemen non-konten (sidebar, tombol) disembunyikan saat cetak.
- Gunakan Server Component secara default. `'use client'` hanya untuk bagian yang benar-benar interaktif, sekecil mungkin.

## Batasan

- Jangan menambah dependency baru tanpa menyebut alasannya di laporan akhir.
- Jangan mengubah skema database, izin, atau format data bersama tanpa menyebutnya di laporan.
- Jangan menyentuh modul di luar lingkup tugas.
- Jangan menulis ulang file besar sekaligus. Edit bagian yang relevan.
- Jangan menonaktifkan aturan lint atau TypeScript untuk meloloskan build.

## Verifikasi sebelum menyatakan selesai

1. `npm run lint`
2. `npx tsc --noEmit`
3. `npm run build`
4. Jalankan `npm run dev` dan uji alur yang diubah dengan peran yang sesuai. Uji juga satu peran tanpa izin untuk memastikan aksi ditolak di server, bukan hanya disembunyikan.
5. Periksa 375px dan desktop, dan pastikan tidak ada error di console.
6. Jika menyentuh skema: migrasi ter-generate, bisa dijalankan dari database kosong, dan seed tetap berjalan.
7. Test database wajib memakai `TEST_DATABASE_URL` dan tidak pernah `DATABASE_URL`.

Belum ada test runner. Jika tugas menambah logika uang, saldo, atau izin, tambahkan test dengan runner yang disepakati dan sebutkan di laporan.

## Laporan akhir

Maksimal 6 baris: apa yang berubah, file utama yang disentuh, cara mengujinya, dan hal yang belum dikerjakan atau diasumsikan.



<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

