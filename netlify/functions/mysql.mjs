// Salinan aturan trigger dan prosedur dari database MySQL
const waktu = () => new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Jakarta' });
const baru = (t, k, row) => { const r = { [k]: Math.max(0, ...t.map(x => x[k])) + 1, ...row }; t.push(r); return r; };
const tolak = (syarat, pesan) => { if (syarat) throw new Error(pesan); };

export function berkasLengkap(db, p) {
  return db.persyaratan_layanan.filter(s => s.layanan_id === p.layanan_id && s.wajib).every(s =>
    db.detail_berkas_permohonan.filter(b => b.permohonan_id === p.permohonan_id && b.berkas_id === s.berkas_id)
      .sort((a, b) => b.versi_ke - a.versi_ke)[0]?.status_berkas === 'LENGKAP');
}
const finalOk = (db, id) => db.verifikasi_permohonan.some(v => v.permohonan_id === id && v.tahap_verifikasi === 'FINAL' && v.hasil_verifikasi === 'DISETUJUI');

export function setujuiFinal(db, p, petugas) {
  tolak(!berkasLengkap(db, p), 'Verifikasi final tidak dapat disetujui karena persyaratan wajib belum lengkap.');
  if (!finalOk(db, p.permohonan_id)) baru(db.verifikasi_permohonan, 'verifikasi_id', { permohonan_id: p.permohonan_id, petugas_id: petugas, detail_berkas_id: null,
    tahap_verifikasi: 'FINAL', tanggal_mulai: waktu(), tanggal_selesai: waktu(), hasil_verifikasi: 'DISETUJUI', catatan_verifikasi: 'Verifikasi final disetujui' });
}

export function terbitkan(db, p) {
  tolak(!finalOk(db, p.permohonan_id), 'Dokumen tidak dapat diterbitkan sebelum verifikasi final disetujui.');
  tolak(!berkasLengkap(db, p), 'Dokumen tidak dapat diterbitkan karena masih ada persyaratan wajib yang belum lengkap.');
  if (db.dokumen_terbit.some(d => d.permohonan_id === p.permohonan_id && d.status_dokumen !== 'DIBATALKAN')) return;
  const [kode, jenis] = { 4: ['KTP', 'KTP-el'], 5: ['KTP', 'KTP-el'], 6: ['KAK', 'Kutipan Akta Kelahiran'], 7: ['KAM', 'Kutipan Akta Kematian'],
    8: ['SKP', 'Surat Keterangan Pindah'], 9: ['SKD', 'Surat Keterangan Pindah Datang'], 10: ['SKDOM', 'Surat Keterangan Domisili'] }[p.layanan_id] || ['KK', 'Kartu Keluarga'];
  const d = baru(db.dokumen_terbit, 'dokumen_id', { permohonan_id: p.permohonan_id, jenis_dokumen: jenis, tanggal_terbit: waktu().slice(0, 10), lokasi_dokumen: null, status_dokumen: 'DITERBITKAN' });
  d.nomor_dokumen = `DOK-${kode}-${waktu().slice(0, 4)}-${String(d.dokumen_id).padStart(4, '0')}`;
}

// sp_terapkan_peristiwa_kependudukan
function terapkan(db, p) {
  const jl = db.jenis_layanan.find(l => l.layanan_id === p.layanan_id);
  const jenis = `${jl.kategori_layanan} ${jl.nama_layanan}`.toUpperCase();
  const orang = id => db.penduduk.find(w => w.penduduk_id === id);
  const kartu = id => db.kartu_keluarga.find(k => k.kk_id === id);
  const milik = t => db[t].filter(r => r.permohonan_id === p.permohonan_id);
  const nonaktifkan = id => { if (!db.penduduk.some(w => w.kk_id === id && w.status_penduduk === 'AKTIF')) kartu(id).status_kk = 'TIDAK AKTIF'; };

  if (jenis.includes('KELAHIRAN')) {
    for (const kl of milik('pencatatan_kelahiran').filter(k => k.anak_penduduk_id === null)) {
      const kk = [orang(kl.ibu_penduduk_id), orang(kl.ayah_penduduk_id)].find(o => o?.status_penduduk === 'AKTIF' && kartu(o.kk_id)?.status_kk === 'AKTIF')?.kk_id;
      tolak(!kk, 'Kelahiran otomatis memerlukan data ayah/ibu dengan KK aktif.');
      tolak(!kl.nik_anak, 'NIK anak harus diisi sebelum data kelahiran disahkan.');
      tolak(db.penduduk.some(w => w.nik === kl.nik_anak), 'NIK anak sudah terdaftar.');
      kl.anak_penduduk_id = baru(db.penduduk, 'penduduk_id', { nik: kl.nik_anak, nama_lengkap: kl.nama_anak, tempat_lahir: kl.tempat_lahir, tanggal_lahir: kl.tanggal_lahir,
        jenis_kelamin: kl.jenis_kelamin, agama: null, status_perkawinan: null, pekerjaan: null, kk_id: kk, status_hubungan: 'ANAK', status_penduduk: 'AKTIF' }).penduduk_id;
    }
  } else if (jenis.includes('KEMATIAN')) {
    const mati = milik('pencatatan_kematian').map(k => orang(k.penduduk_id));
    mati.forEach(w => { w.status_penduduk = 'MENINGGAL'; });
    mati.forEach(w => nonaktifkan(w.kk_id));
  } else if (jenis.includes('PINDAH')) {
    const pindah = milik('perpindahan_penduduk');
    for (const pp of pindah) {
      tolak(orang(pp.penduduk_id).status_penduduk !== 'AKTIF', 'Hanya penduduk berstatus AKTIF yang dapat diproses perpindahannya.');
      tolak(!pp.buat_kk_baru && kartu(pp.kk_tujuan_id)?.status_kk !== 'AKTIF', 'Perpindahan ditolak: KK tujuan tidak aktif atau tidak ditemukan.');
      tolak(pp.buat_kk_baru && db.kartu_keluarga.some(k => k.no_kk === pp.no_kk_baru), 'Nomor KK baru sudah terdaftar; periksa nomor yang ditetapkan petugas.');
    }
    for (const pp of pindah) {
      if (pp.buat_kk_baru) pp.kk_tujuan_id = (db.kartu_keluarga.find(k => k.no_kk === pp.no_kk_baru) || baru(db.kartu_keluarga, 'kk_id', {
        no_kk: pp.no_kk_baru, alamat: pp.alamat_tujuan, rt: pp.rt_tujuan, rw: pp.rw_tujuan, kode_pos: pp.kode_pos_tujuan,
        wilayah_id: pp.wilayah_tujuan_id, tanggal_dibuat: waktu().slice(0, 10), status_kk: 'AKTIF' })).kk_id;
      orang(pp.penduduk_id).kk_id = pp.kk_tujuan_id;
      pp.tanggal_pindah ||= waktu().slice(0, 10);
    }
    pindah.forEach(pp => nonaktifkan(pp.kk_asal_id));
  }
}

export function ubahStatus(db, p, status) {
  const lama = p.status_permohonan;
  if (lama === status) return;
  if (status === 'SELESAI') tolak(!finalOk(db, p.permohonan_id) || !berkasLengkap(db, p) || !db.dokumen_terbit.some(d => d.permohonan_id === p.permohonan_id && d.status_dokumen !== 'DIBATALKAN'),
    'Permohonan belum dapat diselesaikan: periksa persyaratan, verifikasi final, dan dokumen terbit.');
  p.status_permohonan = status;
  if (status === 'SELESAI') terapkan(db, p);
  const v = db.verifikasi_permohonan.filter(x => x.permohonan_id === p.permohonan_id)
    .sort((a, b) => b.tanggal_mulai.localeCompare(a.tanggal_mulai) || b.verifikasi_id - a.verifikasi_id)[0];
  baru(db.riwayat_status_permohonan, 'riwayat_id', { permohonan_id: p.permohonan_id, petugas_id: v?.petugas_id ?? null, status_sebelumnya: lama,
    status_baru: status, waktu_perubahan: waktu(), keterangan: 'Perubahan status tercatat otomatis oleh trigger.' });
}
