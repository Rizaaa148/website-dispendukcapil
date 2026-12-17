# Sistem Informasi Administrasi Kependudukan — Dispendukcapil

Paket website proyek Basis Data 2026. Halaman login dipertahankan mengikuti dua gambar acuan: layout dua kolom, judul dan empat poin layanan di kiri, serta kartu masuk Penduduk/Petugas di kanan. Fitur aplikasi tampil setelah pengguna berhasil masuk.

## Isi dan alur sistem

Website disusun mengikuti empat proses DFD Level 1 pada laporan:
1. Pengelolaan data penduduk dan Kartu Keluarga.
2. Pengajuan layanan dan pemeriksaan/unggah persyaratan.
3. Verifikasi berkas, verifikasi final, serta riwayat status.
4. Penerbitan dokumen kependudukan.

Model data awal `netlify/functions/data.mjs` memuat 15 kelompok tabel sesuai SQL proyek: `wilayah`, `kartu_keluarga`, `penduduk`, `jenis_layanan`, `berkas_syarat`, `persyaratan_layanan`, `petugas_verifikator`, `permohonan_layanan`, `detail_berkas_permohonan`, `verifikasi_permohonan`, `riwayat_status_permohonan`, `dokumen_terbit`, `pencatatan_kelahiran`, `pencatatan_kematian`, dan `perpindahan_penduduk`.

## Menjalankan di Netlify

1. Unggah seluruh isi folder proyek ini ke repository GitHub (jangan hanya folder `public`).
2. Hubungkan repository ke Netlify. Build command boleh dikosongkan; publish directory `public`; functions directory `netlify/functions` sudah diatur pada `netlify.toml`.
3. Di Netlify buka **Site configuration → Environment variables** lalu buat:
   - `ADMIN_PASSWORD`: kata sandi petugas untuk demo (buat sendiri, jangan taruh di source code).
   - `SESSION_SECRET`: string acak panjang, minimal 32 karakter.
4. Jalankan deploy ulang setelah environment variables disimpan.
5. Buka URL Netlify dan coba masuk sebagai Penduduk atau Petugas.

### Akun petugas demo

Email petugas aktif yang tersedia pada data awal adalah `ptg001@dispendukcapil.example` sampai `ptg009@dispendukcapil.example`. Akun `ptg010` berstatus tidak aktif. Kata sandi mengikuti nilai `ADMIN_PASSWORD` yang dibuat di Netlify.

### Login penduduk demo

Gunakan nama lengkap dan NIK yang memang tercantum pada data penduduk aktif di `netlify/functions/data.mjs` atau hasil impor SQL. Nama dan NIK harus cocok.

## Fitur yang tersedia

- Login Penduduk dengan nama lengkap + NIK dan login Petugas dengan email + kata sandi.
- Dashboard ringkasan, daftar permohonan, profil/keluarga, data penduduk, dan katalog layanan.
- Penduduk dapat membuat permohonan dan mengunggah berkas PDF/JPG/PNG maksimal 2 MB per file; unggahan versi berikutnya dicatat sebagai versi perbaikan.
- Petugas dapat mencari data, mengunduh/memeriksa berkas, mencatat hasil pemeriksaan, melakukan verifikasi final, mengubah status, dan menerbitkan dokumen.
- Riwayat status, persyaratan wajib, validasi sebelum status SELESAI, dan aturan peristiwa kelahiran/kematian/perpindahan ditangani pada modul backend.
- Mode terang/gelap tersedia setelah login.

## Catatan penting tentang database

Deployment Netlify pada paket ini memakai **Netlify Blobs** untuk menyimpan data demo dan berkas unggahan, dengan `data.mjs` sebagai seed awal. File SQL disertakan sebagai sumber struktur, relasi, trigger, prosedur, dan data contoh untuk pengujian MariaDB/XAMPP. Paket ini **belum membuat koneksi langsung dari Netlify ke server MariaDB/XAMPP lokal**. Karena itu, perubahan pada data demo Netlify tidak otomatis mengubah database XAMPP, dan sebaliknya. Untuk produksi dengan satu database SQL bersama, diperlukan layanan MariaDB/MySQL yang dapat diakses publik secara aman serta kredensial koneksi melalui environment variables.

## Referensi proyek

Folder `referensi-proyek/` berisi laporan PDF, dump SQL, dan dua gambar acuan login yang diberikan untuk menjaga kesesuaian implementasi.

## Revisi fitur tanggal proses dan wilayah

Paket revisi ini menambahkan:
- Informasi tanggal mulai diproses, tanggal selesai, durasi penyelesaian, dan petugas penanggung jawab pada detail permohonan petugas.
- Ringkasan rata-rata durasi penyelesaian per petugas verifikator pada dashboard petugas. Perhitungan hanya menggunakan permohonan berstatus `SELESAI` yang memiliki tanggal mulai, tanggal selesai, dan petugas penanggung jawab.
- Wilayah asal pada profil penduduk dan tabel data penduduk, serta wilayah asal/tujuan pada permohonan yang memiliki catatan di tabel `perpindahan_penduduk`.
- Penetapan petugas penanggung jawab saat permohonan pertama kali diubah ke status `DIPROSES`.

Hal yang perlu diketahui:
- Halaman login dan `public/index.html` tidak diubah.
- Penyimpanan aktif aplikasi tetap menggunakan Netlify Blobs; file SQL merupakan acuan struktur data, bukan koneksi MySQL langsung pada situs Netlify.
- Pilihan/nama wilayah ditampilkan dari tabel `wilayah` yang sudah ada. Data contoh saat ini mencakup Jawa Timur dan wilayah Surabaya; data Sidoarjo belum tersedia di seed saat ini. Jangan mengubah wilayah penduduk menjadi Sidoarjo tanpa data wilayah yang benar.
- Variabel lingkungan Netlify yang sudah ada (`ADMIN_PASSWORD` dan `SESSION_SECRET`) tetap diperlukan dan tidak perlu diganti.

## File yang diperbarui
- `public/app.js`
- `netlify/functions/api.mjs`
- `netlify/functions/mysql.mjs`
