// Logika bisnis aplikasi. Struktur data mengikuti 15 tabel pada database proyek.
const waktu = () => new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Jakarta' });
const hariIni = () => waktu().slice(0, 10);
const baru = (tabel, kolomId, data) => {
  const id = Math.max(0, ...tabel.map(x => Number(x[kolomId]) || 0)) + 1;
  const baris = { [kolomId]: id, ...data };
  tabel.push(baris);
  return baris;
};
const tolak = (syarat, pesan) => { if (syarat) throw new Error(pesan); };
const cari = (tabel, kolom, nilai) => tabel.find(x => String(x[kolom]) === String(nilai));
const milikPermohonan = (db, tabel, id) => db[tabel].filter(x => x.permohonan_id === id);

export const STATUS_PERMOHONAN = [
  'DIAJUKAN', 'DIPROSES', 'MENUNGGU_VERIFIKASI', 'DIVERIFIKASI',
  'PERLU_PERBAIKAN', 'DITOLAK', 'DIBATALKAN', 'SELESAI'
];

export function persyaratanUntuk(db, layananId) {
  return db.persyaratan_layanan
    .filter(x => x.layanan_id === Number(layananId))
    .map(x => ({ ...x, berkas: cari(db.berkas_syarat, 'berkas_id', x.berkas_id) }))
    .filter(x => x.berkas);
}

export function berkasLengkap(db, permohonan) {
  return persyaratanUntuk(db, permohonan.layanan_id).filter(x => Number(x.wajib) === 1).every(s => {
    const versi = milikPermohonan(db, 'detail_berkas_permohonan', permohonan.permohonan_id)
      .filter(b => b.berkas_id === s.berkas_id)
      .sort((a, b) => Number(b.versi_ke) - Number(a.versi_ke));
    return versi[0]?.status_berkas === 'LENGKAP';
  });
}

function verifikasiFinalTerakhir(db, id) {
  return milikPermohonan(db, 'verifikasi_permohonan', id)
    .filter(x => x.tahap_verifikasi === 'FINAL')
    .sort((a, b) => String(b.tanggal_mulai).localeCompare(String(a.tanggal_mulai)) || b.verifikasi_id - a.verifikasi_id)[0];
}
export const finalDisetujui = (db, id) => verifikasiFinalTerakhir(db, id)?.hasil_verifikasi === 'DISETUJUI';

export function catatRiwayat(db, permohonan, petugasId, statusBaru, keterangan = null) {
  const statusLama = permohonan.status_permohonan;
  if (statusLama === statusBaru) return;
  baru(db.riwayat_status_permohonan, 'riwayat_id', {
    permohonan_id: permohonan.permohonan_id,
    petugas_id: petugasId ?? null,
    status_sebelumnya: statusLama ?? null,
    status_baru: statusBaru,
    waktu_perubahan: waktu(),
    keterangan: keterangan || `Status diubah menjadi ${statusBaru}.`
  });
  permohonan.status_permohonan = statusBaru;
  if (statusBaru === 'DIPROSES' && !permohonan.tanggal_mulai_diproses) permohonan.tanggal_mulai_diproses = waktu();
  if (statusBaru === 'DIPROSES' && !permohonan.petugas_penanggung_jawab_id && petugasId) permohonan.petugas_penanggung_jawab_id = petugasId;
  if (statusBaru === 'SELESAI') permohonan.tanggal_selesai = waktu();
}

export function periksaBerkas(db, permohonan, detailId, petugasId, hasil, catatan = '') {
  const detail = cari(db.detail_berkas_permohonan, 'detail_berkas_id', detailId);
  tolak(!detail || detail.permohonan_id !== permohonan.permohonan_id, 'Berkas permohonan tidak ditemukan.');
  tolak(!['LENGKAP', 'PERLU PERBAIKAN', 'DITOLAK'].includes(hasil), 'Hasil pemeriksaan berkas tidak valid.');
  detail.status_berkas = hasil;
  detail.catatan = String(catatan || '').trim() || null;
  baru(db.verifikasi_permohonan, 'verifikasi_id', {
    permohonan_id: permohonan.permohonan_id,
    petugas_id: petugasId,
    detail_berkas_id: detail.detail_berkas_id,
    tahap_verifikasi: 'BERKAS',
    tanggal_mulai: waktu(),
    tanggal_selesai: waktu(),
    hasil_verifikasi: hasil === 'LENGKAP' ? 'DISETUJUI' : hasil === 'DITOLAK' ? 'DITOLAK' : 'PERLU_PERBAIKAN',
    catatan_verifikasi: detail.catatan
  });
  if (hasil === 'PERLU PERBAIKAN') {
    catatRiwayat(db, permohonan, petugasId, 'PERLU_PERBAIKAN', detail.catatan || 'Berkas perlu diperbaiki dan diunggah ulang.');
  } else if (hasil === 'DITOLAK') {
    catatRiwayat(db, permohonan, petugasId, 'DITOLAK', detail.catatan || 'Berkas dinyatakan tidak dapat digunakan.');
  } else if (berkasLengkap(db, permohonan) && ['DIAJUKAN', 'PERLU_PERBAIKAN'].includes(permohonan.status_permohonan)) {
    catatRiwayat(db, permohonan, petugasId, 'MENUNGGU_VERIFIKASI', 'Seluruh persyaratan wajib telah dinyatakan lengkap.');
  }
}

export function verifikasiFinal(db, permohonan, petugasId, hasil = 'DISETUJUI', catatan = '') {
  tolak(!['DISETUJUI', 'DITOLAK', 'PERLU_PERBAIKAN'].includes(hasil), 'Hasil verifikasi final tidak valid.');
  tolak(!berkasLengkap(db, permohonan), 'Verifikasi final belum dapat dilakukan karena persyaratan wajib belum lengkap.');
  baru(db.verifikasi_permohonan, 'verifikasi_id', {
    permohonan_id: permohonan.permohonan_id,
    petugas_id: petugasId,
    detail_berkas_id: null,
    tahap_verifikasi: 'FINAL',
    tanggal_mulai: waktu(),
    tanggal_selesai: waktu(),
    hasil_verifikasi: hasil,
    catatan_verifikasi: String(catatan || '').trim() || (hasil === 'DISETUJUI' ? 'Verifikasi final disetujui.' : 'Verifikasi final belum disetujui.')
  });
  if (hasil === 'DISETUJUI') {
    catatRiwayat(db, permohonan, petugasId, 'DIVERIFIKASI', catatan || 'Verifikasi final disetujui.');
  } else {
    catatRiwayat(db, permohonan, petugasId, hasil === 'DITOLAK' ? 'DITOLAK' : 'PERLU_PERBAIKAN', catatan || 'Hasil verifikasi final dicatat.');
  }
}

export function terbitkan(db, permohonan) {
  tolak(!berkasLengkap(db, permohonan), 'Dokumen belum dapat diterbitkan karena persyaratan wajib belum lengkap.');
  tolak(!finalDisetujui(db, permohonan.permohonan_id), 'Dokumen belum dapat diterbitkan sebelum verifikasi final disetujui.');
  const dokumenAktif = milikPermohonan(db, 'dokumen_terbit', permohonan.permohonan_id)
    .find(d => d.status_dokumen !== 'DIBATALKAN');
  if (dokumenAktif) return dokumenAktif;

  const kodeJenis = {
    1: ['KK', 'Kartu Keluarga'], 2: ['KK', 'Kartu Keluarga'], 3: ['KK', 'Kartu Keluarga'],
    4: ['KTP', 'KTP-el'], 5: ['KTP', 'KTP-el'], 6: ['KAK', 'Kutipan Akta Kelahiran'],
    7: ['KAM', 'Kutipan Akta Kematian'], 8: ['SKP', 'Surat Keterangan Pindah'],
    9: ['SKD', 'Surat Keterangan Pindah Datang'], 10: ['SKDOM', 'Surat Keterangan Domisili']
  }[permohonan.layanan_id] || ['DOK', 'Dokumen Kependudukan'];
  const nomor = Math.max(0, ...db.dokumen_terbit.map(x => Number(x.dokumen_id) || 0)) + 1;
  return baru(db.dokumen_terbit, 'dokumen_id', {
    permohonan_id: permohonan.permohonan_id,
    nomor_dokumen: `DOK-${kodeJenis[0]}-${hariIni().slice(0, 4)}-${String(nomor).padStart(4, '0')}`,
    jenis_dokumen: kodeJenis[1],
    tanggal_terbit: hariIni(),
    lokasi_dokumen: null,
    status_dokumen: 'DITERBITKAN'
  });
}

// Menjalankan perubahan data kependudukan setelah permohonan resmi selesai.
export function terapkanPeristiwa(db, permohonan) {
  const layanan = cari(db.jenis_layanan, 'layanan_id', permohonan.layanan_id);
  tolak(!layanan, 'Jenis layanan tidak ditemukan.');
  const jenis = `${layanan.kategori_layanan} ${layanan.nama_layanan}`.toUpperCase();
  const orang = id => cari(db.penduduk, 'penduduk_id', id);
  const kartu = id => cari(db.kartu_keluarga, 'kk_id', id);
  const milik = tabel => milikPermohonan(db, tabel, permohonan.permohonan_id);
  const nonaktifkanKKKosong = id => {
    const kk = kartu(id);
    if (kk && !db.penduduk.some(w => w.kk_id === id && w.status_penduduk === 'AKTIF')) kk.status_kk = 'TIDAK AKTIF';
  };

  if (jenis.includes('KELAHIRAN')) {
    for (const kl of milik('pencatatan_kelahiran').filter(x => !x.anak_penduduk_id)) {
      const orangTua = [orang(kl.ibu_penduduk_id), orang(kl.ayah_penduduk_id)];
      const kkId = orangTua.find(x => x?.status_penduduk === 'AKTIF' && kartu(x.kk_id)?.status_kk === 'AKTIF')?.kk_id;
      tolak(!kkId, 'Kelahiran memerlukan data ayah atau ibu dengan KK aktif.');
      tolak(!/^\d{16}$/.test(String(kl.nik_anak || '')), 'Petugas harus mengisi NIK anak 16 digit sebelum permohonan diselesaikan.');
      tolak(db.penduduk.some(x => x.nik === kl.nik_anak), 'NIK anak sudah terdaftar.');
      const anak = baru(db.penduduk, 'penduduk_id', {
        nik: kl.nik_anak, nama_lengkap: kl.nama_anak, tempat_lahir: kl.tempat_lahir,
        tanggal_lahir: kl.tanggal_lahir, jenis_kelamin: kl.jenis_kelamin, agama: null,
        status_perkawinan: null, pekerjaan: null, kk_id: kkId,
        status_hubungan: 'ANAK', status_penduduk: 'AKTIF'
      });
      kl.anak_penduduk_id = anak.penduduk_id;
    }
  } else if (jenis.includes('KEMATIAN')) {
    const dataMeninggal = milik('pencatatan_kematian');
    tolak(!dataMeninggal.length, 'Data pencatatan kematian belum tersedia.');
    for (const catatan of dataMeninggal) {
      const penduduk = orang(catatan.penduduk_id);
      tolak(!penduduk, 'Penduduk yang dicatat meninggal tidak ditemukan.');
      penduduk.status_penduduk = 'MENINGGAL';
      nonaktifkanKKKosong(penduduk.kk_id);
    }
  } else if (jenis.includes('PINDAH')) {
    const daftarPindah = milik('perpindahan_penduduk');
    tolak(!daftarPindah.length, 'Data perpindahan penduduk belum tersedia.');
    for (const item of daftarPindah) {
      const penduduk = orang(item.penduduk_id);
      tolak(!penduduk || penduduk.status_penduduk !== 'AKTIF', 'Hanya penduduk aktif yang dapat diproses perpindahannya.');
      if (Number(item.buat_kk_baru) === 1) {
        tolak(!/^\d{16}$/.test(String(item.no_kk_baru || '')), 'Petugas harus melengkapi nomor KK baru 16 digit.');
        tolak(db.kartu_keluarga.some(x => x.no_kk === item.no_kk_baru), 'Nomor KK baru sudah terdaftar.');
        const kkBaru = baru(db.kartu_keluarga, 'kk_id', {
          no_kk: item.no_kk_baru, alamat: item.alamat_tujuan, rt: item.rt_tujuan || null,
          rw: item.rw_tujuan || null, kode_pos: item.kode_pos_tujuan || null,
          wilayah_id: item.wilayah_tujuan_id, tanggal_dibuat: hariIni(), status_kk: 'AKTIF'
        });
        item.kk_tujuan_id = kkBaru.kk_id;
      }
      const tujuan = kartu(item.kk_tujuan_id);
      tolak(!tujuan || tujuan.status_kk !== 'AKTIF', 'KK tujuan tidak aktif atau tidak ditemukan.');
      tolak(tujuan.kk_id === item.kk_asal_id, 'KK tujuan harus berbeda dari KK asal.');
      penduduk.kk_id = tujuan.kk_id;
      item.tanggal_pindah ||= hariIni();
    }
    for (const item of daftarPindah) nonaktifkanKKKosong(item.kk_asal_id);
  }
}

export function ubahStatus(db, permohonan, status, petugasId, catatan = '') {
  tolak(!STATUS_PERMOHONAN.includes(status), 'Status permohonan tidak dikenal.');
  if (permohonan.status_permohonan === status) return;
  if (status === 'SELESAI') {
    tolak(!berkasLengkap(db, permohonan), 'Permohonan belum selesai karena masih ada persyaratan wajib yang belum lengkap.');
    tolak(!finalDisetujui(db, permohonan.permohonan_id), 'Permohonan belum selesai karena verifikasi final belum disetujui.');
    tolak(!milikPermohonan(db, 'dokumen_terbit', permohonan.permohonan_id).some(x => x.status_dokumen !== 'DIBATALKAN'), 'Dokumen kependudukan belum diterbitkan.');
    terapkanPeristiwa(db, permohonan);
  }
  catatRiwayat(db, permohonan, petugasId, status, catatan);
}

export function buatPermohonan(db, penduduk, layananId, keterangan = '') {
  const layanan = cari(db.jenis_layanan, 'layanan_id', layananId);
  tolak(!layanan || !layanan.status_aktif, 'Jenis layanan tidak tersedia.');
  const sekarang = waktu();
  const bulan = sekarang.slice(0, 7).replace('-', '/');
  const prefix = `PMH/${bulan}/`;
  const nomorUrut = Math.max(0, ...db.permohonan_layanan
    .filter(x => String(x.nomor_permohonan).startsWith(prefix))
    .map(x => Number(String(x.nomor_permohonan).split('/').at(-1)) || 0)) + 1;
  const permohonan = baru(db.permohonan_layanan, 'permohonan_id', {
    nomor_permohonan: `${prefix}${String(nomorUrut).padStart(4, '0')}`,
    penduduk_id: penduduk.penduduk_id,
    layanan_id: layanan.layanan_id,
    petugas_penanggung_jawab_id: null,
    tanggal_pengajuan: sekarang,
    tanggal_mulai_diproses: null,
    tanggal_selesai: null,
    status_permohonan: 'DIAJUKAN',
    keterangan: String(keterangan || '').trim() || null
  });
  baru(db.riwayat_status_permohonan, 'riwayat_id', {
    permohonan_id: permohonan.permohonan_id, petugas_id: null,
    status_sebelumnya: null, status_baru: 'DIAJUKAN',
    waktu_perubahan: sekarang, keterangan: 'Permohonan diajukan oleh penduduk.'
  });
  return permohonan;
}
