import crypto from 'node:crypto';
import { getStore } from '@netlify/blobs';
import awal from '../../data.mjs';
import {
  STATUS_PERMOHONAN, buatPermohonan, persyaratanUntuk, berkasLengkap,
  periksaBerkas, verifikasiFinal, terbitkan, ubahStatus
} from '../../mysql.mjs';

export const config = {
  path: '/api',
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ['ip', 'domain'] }
};

const json = (body, status = 200) => Response.json(body, {
  status,
  headers: { 'cache-control': 'no-store' }
});
const storeDb = () => getStore({ name: 'database', consistency: 'strong' });
const storeBerkas = () => getStore({ name: 'berkas', consistency: 'strong' });
const storeDokumen = () => getStore({ name: 'dokumen', consistency: 'strong' });
const by = (db, tabel, kolom, nilai) => db[tabel].filter(x => String(x[kolom]) === String(nilai));
const one = (db, tabel, kolom, nilai) => db[tabel].find(x => String(x[kolom]) === String(nilai));
const now = () => new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Jakarta' });
const clean = value => String(value ?? '').trim();
const fail = (condition, message) => { if (condition) throw new Error(message); };

function sign(value) {
  return crypto.createHmac('sha256', process.env.SESSION_SECRET).update(value).digest('base64url');
}
function same(a, b) {
  const hash = value => crypto.createHash('sha256').update(String(value ?? '')).digest();
  return crypto.timingSafeEqual(hash(a), hash(b));
}
function buatToken(data) {
  const part = Buffer.from(JSON.stringify({ ...data, exp: Date.now() + 60 * 60 * 1000 })).toString('base64url');
  return `${part}.${sign(part)}`;
}
function bacaSesi(req) {
  try {
    const header = req.headers.get('authorization') || '';
    const [part, signature] = header.replace(/^Bearer\s+/i, '').split('.');
    if (!part || !signature || !same(signature, sign(part))) return null;
    const payload = JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
    return payload.exp > Date.now() ? payload : null;
  } catch { return null; }
}
async function bacaInput(req) {
  const type = req.headers.get('content-type') || '';
  if (type.includes('multipart/form-data')) return { form: await req.formData(), q: null };
  return { form: null, q: await req.json().catch(() => ({})) };
}
function layananPublik(db) {
  return db.jenis_layanan.filter(x => Number(x.status_aktif) === 1).map(l => ({
    id: l.layanan_id,
    kode: l.kode_layanan,
    nama: l.nama_layanan,
    kategori: l.kategori_layanan,
    deskripsi: l.deskripsi,
    hari: l.estimasi_hari,
    syarat: persyaratanUntuk(db, l.layanan_id).map(s => ({
      id: s.berkas_id,
      nama: s.berkas.nama_berkas,
      wajib: Number(s.wajib) === 1,
      format: s.berkas.format_berkas || 'PDF/JPG/PNG'
    }))
  }));
}
function rincianPeristiwa(db, p) {
  return {
    kelahiran: by(db, 'pencatatan_kelahiran', 'permohonan_id', p.permohonan_id),
    kematian: by(db, 'pencatatan_kematian', 'permohonan_id', p.permohonan_id),
    perpindahan: by(db, 'perpindahan_penduduk', 'permohonan_id', p.permohonan_id)
  };
}
function daftarPermohonan(db, rows) {
  return rows.map(p => {
    const layanan = one(db, 'jenis_layanan', 'layanan_id', p.layanan_id);
    const penduduk = one(db, 'penduduk', 'penduduk_id', p.penduduk_id);
    const requirements = persyaratanUntuk(db, p.layanan_id);
    const berkas = by(db, 'detail_berkas_permohonan', 'permohonan_id', p.permohonan_id).map(b => {
      const master = one(db, 'berkas_syarat', 'berkas_id', b.berkas_id);
      const wajib = requirements.find(x => x.berkas_id === b.berkas_id)?.wajib;
      return {
        id: b.detail_berkas_id,
        berkas_id: b.berkas_id,
        nama: master?.nama_berkas || 'Berkas',
        nama_file: b.nama_file,
        versi: b.versi_ke,
        status: b.status_berkas,
        catatan: b.catatan,
        wajib: Number(wajib) === 1,
        ada_file: Boolean(b.lokasi_file && String(b.lokasi_file).startsWith(`permohonan/${p.permohonan_id}/berkas-`))
      };
    });
    const terbaru = new Map();
    for (const b of berkas) {
      const lama = terbaru.get(b.berkas_id);
      if (!lama || b.versi > lama.versi) terbaru.set(b.berkas_id, b);
    }
    for (const b of berkas) b.terbaru = terbaru.get(b.berkas_id)?.id === b.id;
    const syarat = requirements.map(s => ({
      id: s.berkas_id, nama: s.berkas.nama_berkas, wajib: Number(s.wajib) === 1,
      status: terbaru.get(s.berkas_id)?.status || 'BELUM DIUNGGAH',
      detail_id: terbaru.get(s.berkas_id)?.id || null,
      versi: terbaru.get(s.berkas_id)?.versi || null
    }));
    const verifikasi = by(db, 'verifikasi_permohonan', 'permohonan_id', p.permohonan_id)
      .map(v => ({ tahap: v.tahap_verifikasi, hasil: v.hasil_verifikasi, catatan: v.catatan_verifikasi, waktu: v.tanggal_selesai || v.tanggal_mulai }));
    return {
      id: p.permohonan_id,
      nomor: p.nomor_permohonan,
      layanan: layanan?.nama_layanan || 'Layanan tidak ditemukan',
      kategori: layanan?.kategori_layanan || '',
      layanan_id: p.layanan_id,
      pemohon: penduduk?.nama_lengkap || 'Penduduk',
      penduduk_id: p.penduduk_id,
      tanggal: p.tanggal_pengajuan,
      status: p.status_permohonan,
      keterangan: p.keterangan,
      riwayat: by(db, 'riwayat_status_permohonan', 'permohonan_id', p.permohonan_id)
        .sort((a, b) => String(a.waktu_perubahan).localeCompare(String(b.waktu_perubahan)))
        .map(r => ({ status: r.status_baru, waktu: r.waktu_perubahan, keterangan: r.keterangan })),
      dokumen: by(db, 'dokumen_terbit', 'permohonan_id', p.permohonan_id).map(d => ({
        ...d,
        ada_file: Boolean(d.lokasi_dokumen && String(d.lokasi_dokumen).startsWith(`permohonan/${p.permohonan_id}/dokumen/`))
      })),
      berkas,
      syarat,
      lengkap: berkasLengkap(db, p),
      verifikasi,
      peristiwa: rincianPeristiwa(db, p)
    };
  }).sort((a, b) => String(b.tanggal).localeCompare(String(a.tanggal)) || Number(b.id) - Number(a.id));
}
function ringkasan(db, sesi) {
  const petugas = sesi.peran === 'admin';
  const pendudukLogin = petugas ? null : one(db, 'penduduk', 'penduduk_id', sesi.id);
  if (!petugas && !pendudukLogin) throw new Error('Data penduduk untuk sesi ini tidak ditemukan.');
  const kk = pendudukLogin ? one(db, 'kartu_keluarga', 'kk_id', pendudukLogin.kk_id) : null;
  const rows = petugas ? db.permohonan_layanan : by(db, 'permohonan_layanan', 'penduduk_id', sesi.id);
  const result = {
    peran: sesi.peran,
    nama: petugas ? one(db, 'petugas_verifikator', 'petugas_id', sesi.id)?.nama_petugas : pendudukLogin.nama_lengkap,
    layanan: layananPublik(db),
    permohonan: daftarPermohonan(db, rows)
  };
  if (!petugas) {
    result.profil = {
      NIK: pendudukLogin.nik,
      'No. KK': kk?.no_kk || '-',
      Lahir: `${pendudukLogin.tempat_lahir || '-'}, ${pendudukLogin.tanggal_lahir || '-'}`,
      Alamat: `${kk?.alamat || '-'}, RT ${kk?.rt || '-'} / RW ${kk?.rw || '-'}`,
      Pekerjaan: pendudukLogin.pekerjaan || '-'
    };
    result.penduduk = pendudukLogin;
    result.keluarga = kk ? by(db, 'penduduk', 'kk_id', kk.kk_id).map(x => ({
      id: x.penduduk_id, nama: x.nama_lengkap, nik: x.nik,
      hubungan: x.status_hubungan, status: x.status_penduduk
    })) : [];
    result.wilayah = db.wilayah;
    return result;
  }
  result.pilihan = STATUS_PERMOHONAN;
  result.penduduk = db.penduduk.map(x => {
    const keluarga = one(db, 'kartu_keluarga', 'kk_id', x.kk_id);
    return { ...x, no_kk: keluarga?.no_kk || '-', alamat: keluarga?.alamat || '-' };
  });
  result.kartu_keluarga = db.kartu_keluarga;
  result.wilayah = db.wilayah;
  result.master_berkas = db.berkas_syarat;
  result.semua_layanan = db.jenis_layanan.map(l => ({
    ...l,
    syarat: persyaratanUntuk(db, l.layanan_id).map(s => ({
      berkas_id: s.berkas_id, nama: s.berkas.nama_berkas, wajib: Number(s.wajib) === 1
    }))
  }));
  result.petugas = db.petugas_verifikator.map(({ petugas_id, nama_petugas, jabatan, status_aktif }) => ({ petugas_id, nama_petugas, jabatan, status_aktif }));
  return result;
}

function validasiNIK(nik) { return /^\d{16}$/.test(String(nik || '')); }
function validasiTanggal(tanggal) { return /^\d{4}-\d{2}-\d{2}$/.test(String(tanggal || '')) && !Number.isNaN(Date.parse(tanggal)); }
function validasiWilayah(db, id) { return Boolean(one(db, 'wilayah', 'wilayah_id', id)); }

async function simpanBerkas(form, db, permohonan, allowedIds) {
  const uploadStore = storeBerkas();
  const hasil = [];
  for (const id of allowedIds) {
    const file = form.get(`berkas:${id}`);
    if (!file || typeof file !== 'object' || typeof file.arrayBuffer !== 'function' || !Number(file.size)) continue;
    fail(file.size > 5 * 1024 * 1024, `Ukuran ${file.name} melebihi batas 5 MB.`);
    const contentType = file.type.toLowerCase();
    fail(!['application/pdf', 'image/jpeg', 'image/png'].includes(contentType), `Format ${file.name} tidak didukung. Gunakan PDF, JPG, atau PNG.`);
    const berkasId = Number(id);
    fail(!persyaratanUntuk(db, permohonan.layanan_id).some(x => x.berkas_id === berkasId), 'Jenis berkas tidak sesuai dengan layanan yang dipilih.');
    const versi = Math.max(0, ...by(db, 'detail_berkas_permohonan', 'permohonan_id', permohonan.permohonan_id)
      .filter(x => x.berkas_id === berkasId).map(x => Number(x.versi_ke) || 0)) + 1;
    const ext = contentType === 'application/pdf' ? 'pdf' : contentType === 'image/png' ? 'png' : 'jpg';
    const key = `permohonan/${permohonan.permohonan_id}/berkas-${berkasId}/v${versi}-${crypto.randomUUID()}.${ext}`;
    await uploadStore.set(key, file, { metadata: { fileName: file.name.slice(0, 180), contentType } });
    const detail = {
      detail_berkas_id: Math.max(0, ...db.detail_berkas_permohonan.map(x => Number(x.detail_berkas_id) || 0)) + 1,
      permohonan_id: permohonan.permohonan_id,
      berkas_id: berkasId,
      versi_ke: versi,
      nama_file: file.name.slice(0, 180),
      lokasi_file: key,
      tanggal_upload: now(),
      status_berkas: 'MENUNGGU PEMERIKSAAN',
      catatan: null
    };
    db.detail_berkas_permohonan.push(detail);
    hasil.push(detail);
  }
  return hasil;
}

function simpanPeristiwaPemohon(db, penduduk, permohonan, kategori, payload) {
  const keluarga = by(db, 'penduduk', 'kk_id', penduduk.kk_id);
  const anggota = id => keluarga.find(x => x.penduduk_id === Number(id));
  if (kategori.includes('KELAHIRAN')) {
    fail(!clean(payload.nama_anak) || !clean(payload.tempat_lahir) || !validasiTanggal(payload.tanggal_lahir), 'Lengkapi nama, tempat, dan tanggal lahir anak.');
    fail(!['L', 'P'].includes(payload.jenis_kelamin), 'Pilih jenis kelamin anak.');
    const ayah = payload.ayah_penduduk_id ? anggota(payload.ayah_penduduk_id) : null;
    const ibu = payload.ibu_penduduk_id ? anggota(payload.ibu_penduduk_id) : null;
    fail(!ayah && !ibu, 'Pilih minimal salah satu data ayah atau ibu dari keluarga.');
    db.pencatatan_kelahiran.push({
      kelahiran_id: Math.max(0, ...db.pencatatan_kelahiran.map(x => x.kelahiran_id)) + 1,
      permohonan_id: permohonan.permohonan_id, anak_penduduk_id: null, nik_anak: null,
      ayah_penduduk_id: ayah?.penduduk_id || null, ibu_penduduk_id: ibu?.penduduk_id || null,
      nama_anak: clean(payload.nama_anak), tempat_lahir: clean(payload.tempat_lahir).toUpperCase(),
      tanggal_lahir: payload.tanggal_lahir, jenis_kelamin: payload.jenis_kelamin,
      tempat_persalinan: clean(payload.tempat_persalinan) || null
    });
  } else if (kategori.includes('KEMATIAN')) {
    const target = anggota(payload.penduduk_id);
    fail(!target || target.status_penduduk !== 'AKTIF', 'Pilih anggota keluarga yang masih berstatus aktif.');
    fail(!validasiTanggal(payload.tanggal_kematian), 'Tanggal kematian belum valid.');
    db.pencatatan_kematian.push({
      kematian_id: Math.max(0, ...db.pencatatan_kematian.map(x => x.kematian_id)) + 1,
      permohonan_id: permohonan.permohonan_id, penduduk_id: target.penduduk_id,
      pelapor_penduduk_id: penduduk.penduduk_id, tanggal_kematian: `${payload.tanggal_kematian} 00:00:00`,
      tempat_kematian: clean(payload.tempat_kematian) || null,
      penyebab_kematian: clean(payload.penyebab_kematian) || null,
      keterangan: clean(payload.keterangan) || null
    });
  } else if (kategori.includes('PINDAH')) {
    const target = anggota(payload.penduduk_id);
    fail(!target || target.status_penduduk !== 'AKTIF', 'Pilih anggota keluarga aktif yang akan pindah.');
    const tujuanWilayah = Number(payload.wilayah_tujuan_id);
    fail(!validasiWilayah(db, tujuanWilayah), 'Wilayah tujuan belum dipilih.');
    const buatBaru = payload.buat_kk_baru === '1';
    const kkTujuan = buatBaru ? null : db.kartu_keluarga.find(x => x.no_kk === clean(payload.no_kk_tujuan) && x.status_kk === 'AKTIF');
    fail(!buatBaru && !kkTujuan, 'Nomor KK tujuan tidak ditemukan atau KK tidak aktif.');
    fail(!clean(payload.alamat_tujuan), 'Alamat tujuan harus diisi.');
    db.perpindahan_penduduk.push({
      perpindahan_id: Math.max(0, ...db.perpindahan_penduduk.map(x => x.perpindahan_id)) + 1,
      permohonan_id: permohonan.permohonan_id, penduduk_id: target.penduduk_id,
      kk_asal_id: target.kk_id, wilayah_asal_id: one(db, 'kartu_keluarga', 'kk_id', target.kk_id)?.wilayah_id || null,
      wilayah_tujuan_id: tujuanWilayah, kk_tujuan_id: kkTujuan?.kk_id || null,
      buat_kk_baru: buatBaru ? 1 : 0, no_kk_baru: null,
      rt_tujuan: clean(payload.rt_tujuan) || null, rw_tujuan: clean(payload.rw_tujuan) || null,
      kode_pos_tujuan: clean(payload.kode_pos_tujuan) || null,
      alamat_asal: one(db, 'kartu_keluarga', 'kk_id', target.kk_id)?.alamat || '-',
      alamat_tujuan: clean(payload.alamat_tujuan), tanggal_pengajuan: now().slice(0, 10),
      tanggal_pindah: null, alasan_pindah: clean(payload.alasan_pindah) || null
    });
  }
}

function simpanPenduduk(db, q) {
  const id = Number(q.penduduk_id) || 0;
  const nik = clean(q.nik);
  const nama = clean(q.nama_lengkap);
  const kkId = Number(q.kk_id);
  const kk = one(db, 'kartu_keluarga', 'kk_id', kkId);
  fail(!validasiNIK(nik) || !nama || !kk, 'NIK, nama lengkap, dan KK wajib diisi dengan benar.');
  fail(!kk || kk.status_kk !== 'AKTIF', 'Penduduk hanya dapat ditautkan ke KK yang aktif.');
  fail(db.penduduk.some(x => x.nik === nik && x.penduduk_id !== id), 'NIK sudah digunakan penduduk lain.');
  const fields = {
    nik, nama_lengkap: nama, tempat_lahir: clean(q.tempat_lahir).toUpperCase(),
    tanggal_lahir: clean(q.tanggal_lahir), jenis_kelamin: q.jenis_kelamin === 'P' ? 'P' : 'L',
    agama: clean(q.agama) || null, status_perkawinan: clean(q.status_perkawinan) || null,
    pekerjaan: clean(q.pekerjaan) || null, kk_id: kkId,
    status_hubungan: clean(q.status_hubungan) || 'ANGGOTA KELUARGA',
    status_penduduk: clean(q.status_penduduk) || 'AKTIF'
  };
  let row = one(db, 'penduduk', 'penduduk_id', id);
  if (row) Object.assign(row, fields);
  else {
    row = { penduduk_id: Math.max(0, ...db.penduduk.map(x => x.penduduk_id)) + 1, ...fields };
    db.penduduk.push(row);
  }
}
function simpanKartuKeluarga(db, q) {
  const id = Number(q.kk_id) || 0;
  const no = clean(q.no_kk);
  const wilayahId = Number(q.wilayah_id);
  const wilayah = one(db, 'wilayah', 'wilayah_id', wilayahId);
  const status = clean(q.status_kk) || 'AKTIF';
  fail(!/^\d{16}$/.test(no) || !clean(q.alamat) || !wilayah, 'Nomor KK 16 digit, alamat, dan wilayah wajib diisi.');
  fail(!['AKTIF', 'TIDAK AKTIF'].includes(status), 'Status KK tidak valid.');
  fail(db.kartu_keluarga.some(x => x.no_kk === no && x.kk_id !== id), 'Nomor KK sudah digunakan.');
  fail(status === 'TIDAK AKTIF' && db.penduduk.some(x => x.kk_id === id && x.status_penduduk === 'AKTIF'), 'KK yang masih memiliki penduduk aktif tidak dapat dinonaktifkan.');
  const fields = {
    no_kk: no, alamat: clean(q.alamat), rt: clean(q.rt) || null, rw: clean(q.rw) || null,
    kode_pos: clean(q.kode_pos) || null, wilayah_id: wilayahId,
    tanggal_dibuat: clean(q.tanggal_dibuat) || now().slice(0, 10), status_kk: status
  };
  let row = one(db, 'kartu_keluarga', 'kk_id', id);
  if (row) Object.assign(row, fields);
  else db.kartu_keluarga.push({ kk_id: Math.max(0, ...db.kartu_keluarga.map(x => x.kk_id)) + 1, ...fields });
}

function simpanWilayah(db, q) {
  const id = Number(q.wilayah_id) || 0;
  const kode = clean(q.kode_wilayah);
  const nama = clean(q.nama_wilayah).toUpperCase();
  const jenis = clean(q.jenis_wilayah).toUpperCase();
  const parent = clean(q.parent_wilayah_id) ? Number(q.parent_wilayah_id) : null;
  fail(!kode || !nama || !jenis, 'Kode, nama, dan jenis wilayah wajib diisi.');
  fail(db.wilayah.some(x => x.kode_wilayah === kode && x.wilayah_id !== id), 'Kode wilayah sudah digunakan.');
  fail(parent === id, 'Wilayah tidak boleh menjadi induk bagi dirinya sendiri.');
  fail(parent && !one(db, 'wilayah', 'wilayah_id', parent), 'Wilayah induk tidak ditemukan.');
  // Relasi rekursif wilayah harus tetap berbentuk hierarki tanpa siklus.
  let cursor = parent;
  const visited = new Set();
  while (cursor) {
    fail(cursor === id || visited.has(cursor), 'Susunan induk wilayah membentuk siklus. Periksa kembali wilayah induknya.');
    visited.add(cursor);
    cursor = one(db, 'wilayah', 'wilayah_id', cursor)?.parent_wilayah_id || null;
  }
  let row = one(db, 'wilayah', 'wilayah_id', id);
  if (row) Object.assign(row, { kode_wilayah: kode, nama_wilayah: nama, jenis_wilayah: jenis, parent_wilayah_id: parent });
  else db.wilayah.push({ wilayah_id: Math.max(0, ...db.wilayah.map(x => x.wilayah_id)) + 1, kode_wilayah: kode, nama_wilayah: nama, jenis_wilayah: jenis, parent_wilayah_id: parent });
}
function simpanLayanan(db, q) {
  const id = Number(q.layanan_id) || 0;
  const kode = clean(q.kode_layanan).toUpperCase();
  const nama = clean(q.nama_layanan);
  const kategori = clean(q.kategori_layanan).toUpperCase();
  const hari = Math.max(1, Number(q.estimasi_hari) || 1);
  fail(!kode || !nama || !kategori, 'Kode, nama, dan kategori layanan wajib diisi.');
  fail(db.jenis_layanan.some(x => x.kode_layanan === kode && x.layanan_id !== id), 'Kode layanan sudah digunakan.');
  let row = one(db, 'jenis_layanan', 'layanan_id', id);
  if (row) Object.assign(row, { kode_layanan: kode, nama_layanan: nama, kategori_layanan: kategori, deskripsi: clean(q.deskripsi), estimasi_hari: hari, status_aktif: q.status_aktif === '0' ? 0 : 1 });
  else {
    row = { layanan_id: Math.max(0, ...db.jenis_layanan.map(x => x.layanan_id)) + 1, kode_layanan: kode, nama_layanan: nama, kategori_layanan: kategori, deskripsi: clean(q.deskripsi), estimasi_hari: hari, status_aktif: 1 };
    db.jenis_layanan.push(row);
  }
  if (Array.isArray(q.berkas_ids)) {
    const selected = [...new Set(q.berkas_ids.map(Number).filter(n => one(db, 'berkas_syarat', 'berkas_id', n)))];
    const required = (q.wajib_ids || []).map(Number).filter(n => selected.includes(n));
    fail(!selected.length, 'Pilih minimal satu jenis berkas sebagai persyaratan layanan.');
    fail(!required.length, 'Tandai minimal satu persyaratan berkas sebagai wajib.');
    db.persyaratan_layanan = db.persyaratan_layanan.filter(x => x.layanan_id !== row.layanan_id || selected.includes(x.berkas_id));
    for (const berkasId of selected) {
      let req = db.persyaratan_layanan.find(x => x.layanan_id === row.layanan_id && x.berkas_id === berkasId);
      const wajib = required.includes(berkasId) ? 1 : 0;
      if (req) req.wajib = wajib;
      else db.persyaratan_layanan.push({ persyaratan_id: Math.max(0, ...db.persyaratan_layanan.map(x => x.persyaratan_id)) + 1, layanan_id: row.layanan_id, berkas_id: berkasId, wajib, keterangan: wajib ? 'Wajib dilampirkan' : 'Opsional' });
    }
  }
}

export default async function handler(req) {
  try {
    const { SESSION_SECRET, ADMIN_PASSWORD } = process.env;
    if (!SESSION_SECRET || !ADMIN_PASSWORD) return json({ error: 'Konfigurasi ADMIN_PASSWORD dan SESSION_SECRET di Netlify belum lengkap.' }, 500);
    if (req.method !== 'POST') return json({ error: 'Gunakan metode POST.' }, 405);
    const { form, q: input } = await bacaInput(req);
    const q = form ? Object.fromEntries([...form.entries()].filter(([key, value]) => !key.startsWith('berkas:') && typeof value === 'string')) : input;
    const tersimpan = await storeDb().getWithMetadata('db', { type: 'json' });
    const db = tersimpan?.data || structuredClone(awal);

    if (q.aksi === 'masuk-publik') {
      const penduduk = one(db, 'penduduk', 'nik', clean(q.nik));
      const kk = penduduk && one(db, 'kartu_keluarga', 'kk_id', penduduk.kk_id);
      if (!penduduk || penduduk.status_penduduk !== 'AKTIF' || kk?.status_kk !== 'AKTIF' || kk.no_kk !== clean(q.kk)) return json({ error: 'NIK atau nomor KK tidak cocok, atau data KK tidak aktif.' }, 401);
      return json({ token: buatToken({ peran: 'publik', id: penduduk.penduduk_id }) });
    }
    if (q.aksi === 'masuk-admin') {
      const petugas = one(db, 'petugas_verifikator', 'email', clean(q.email).toLowerCase());
      if (!petugas || Number(petugas.status_aktif) !== 1 || !same(q.sandi, ADMIN_PASSWORD)) return json({ error: 'Email atau kata sandi salah.' }, 401);
      return json({ token: buatToken({ peran: 'admin', id: petugas.petugas_id }) });
    }

    const sesi = bacaSesi(req);
    if (!sesi) return json({ error: 'Sesi berakhir. Silakan masuk kembali.' }, 401);
    const admin = sesi.peran === 'admin';

    // Unduhan berkas dilakukan melalui sesi terautentikasi, bukan URL publik.
    if (q.aksi === 'unduh-berkas') {
      const detail = one(db, 'detail_berkas_permohonan', 'detail_berkas_id', Number(q.detail_id));
      fail(!detail?.lokasi_file || !String(detail.lokasi_file).startsWith(`permohonan/${detail.permohonan_id}/berkas-`), 'File tidak tersedia pada penyimpanan online.');
      const permohonan = one(db, 'permohonan_layanan', 'permohonan_id', detail.permohonan_id);
      fail(!admin && (!permohonan || permohonan.penduduk_id !== sesi.id), 'Anda tidak memiliki akses ke berkas ini.');
      const file = await storeBerkas().getWithMetadata(detail.lokasi_file, { type: 'blob' });
      if (!file?.data) return json({ error: 'File tidak ditemukan pada penyimpanan.' }, 404);
      const meta = file.metadata || {};
      const filename = String(meta.fileName || detail.nama_file || 'berkas').replace(/[\r\n"\\]/g, '_');
      return new Response(file.data, { headers: {
        'content-type': meta.contentType || 'application/octet-stream',
        'content-disposition': `attachment; filename="${filename}"`,
        'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff'
      } });
    }
    if (q.aksi === 'unduh-dokumen') {
      const dokumen = one(db, 'dokumen_terbit', 'dokumen_id', Number(q.dokumen_id));
      fail(!dokumen?.lokasi_dokumen || !String(dokumen.lokasi_dokumen).startsWith(`permohonan/${dokumen.permohonan_id}/dokumen/`), 'File dokumen belum tersedia untuk diunduh.');
      const permohonan = one(db, 'permohonan_layanan', 'permohonan_id', dokumen.permohonan_id);
      fail(!admin && (!permohonan || permohonan.penduduk_id !== sesi.id), 'Anda tidak memiliki akses ke dokumen ini.');
      const file = await storeDokumen().getWithMetadata(dokumen.lokasi_dokumen, { type: 'blob' });
      if (!file?.data) return json({ error: 'File dokumen tidak ditemukan pada penyimpanan.' }, 404);
      const meta = file.metadata || {};
      const filename = String(meta.fileName || `${dokumen.nomor_dokumen}.pdf`).replace(/[\r\n"\\]/g, '_');
      return new Response(file.data, { headers: {
        'content-type': meta.contentType || 'application/pdf',
        'content-disposition': `attachment; filename="${filename}"`,
        'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff'
      } });
    }

    if (!admin) {
      const pemohon = one(db, 'penduduk', 'penduduk_id', sesi.id);
      fail(!pemohon || pemohon.status_penduduk !== 'AKTIF', 'Akun penduduk tidak aktif.');
      if (q.aksi === 'ajukan-permohonan') {
        fail(!form, 'Formulir pengajuan tidak terbaca.');
        const layanan = one(db, 'jenis_layanan', 'layanan_id', Number(q.layanan_id));
        fail(!layanan || Number(layanan.status_aktif) !== 1, 'Layanan tidak tersedia.');
        const permohonan = buatPermohonan(db, pemohon, layanan.layanan_id, q.keterangan);
        const peristiwa = JSON.parse(q.peristiwa || '{}');
        if (/KELAHIRAN|KEMATIAN|PINDAH/.test(String(layanan.kategori_layanan).toUpperCase())) {
          simpanPeristiwaPemohon(db, pemohon, permohonan, layanan.kategori_layanan.toUpperCase(), peristiwa);
        }
        const syarat = persyaratanUntuk(db, layanan.layanan_id);
        await simpanBerkas(form, db, permohonan, syarat.map(x => x.berkas_id));
      } else if (q.aksi === 'unggah-perbaikan') {
        fail(!form, 'Formulir unggah tidak terbaca.');
        const permohonan = one(db, 'permohonan_layanan', 'permohonan_id', Number(q.permohonan_id));
        fail(!permohonan || permohonan.penduduk_id !== sesi.id, 'Permohonan tidak ditemukan.');
        fail(!['PERLU_PERBAIKAN', 'DIAJUKAN', 'MENUNGGU_VERIFIKASI'].includes(permohonan.status_permohonan), 'Permohonan ini tidak sedang menunggu perbaikan berkas.');
        const ids = persyaratanUntuk(db, permohonan.layanan_id).map(x => x.berkas_id);
        await simpanBerkas(form, db, permohonan, ids);
      } else if (q.aksi) {
        return json({ error: 'Aksi ini hanya dapat dilakukan petugas.' }, 403);
      }
      if (q.aksi === 'ajukan-permohonan' || q.aksi === 'unggah-perbaikan') {
        const hasil = await storeDb().setJSON('db', db, tersimpan ? { onlyIfMatch: tersimpan.etag } : { onlyIfNew: true });
        if (!hasil.modified) return json({ error: 'Data berubah bersamaan. Muat ulang dan coba lagi.' }, 409);
      }
      return json(ringkasan(db, sesi));
    }

    // Seluruh tindakan administrasi di bawah hanya boleh dilakukan petugas.
    if (q.aksi) {
      const permohonan = q.id ? one(db, 'permohonan_layanan', 'permohonan_id', Number(q.id)) : null;
      switch (q.aksi) {
        case 'periksa-berkas':
          fail(!permohonan, 'Permohonan tidak ditemukan.');
          periksaBerkas(db, permohonan, Number(q.berkas_id), sesi.id, clean(q.hasil), q.catatan);
          break;
        case 'verifikasi-final':
          fail(!permohonan, 'Permohonan tidak ditemukan.');
          verifikasiFinal(db, permohonan, sesi.id, clean(q.hasil) || 'DISETUJUI', q.catatan);
          break;
        case 'terbitkan': {
          fail(!permohonan, 'Permohonan tidak ditemukan.');
          fail(!form, 'Unggah file PDF dokumen hasil penerbitan.');
          const file = form.get('dokumen_terbit');
          fail(!file || typeof file.arrayBuffer !== 'function' || !Number(file.size), 'File dokumen hasil penerbitan wajib dipilih.');
          fail(file.size > 10 * 1024 * 1024, 'Ukuran dokumen melebihi batas 10 MB.');
          fail(file.type.toLowerCase() !== 'application/pdf', 'Dokumen hasil penerbitan harus berformat PDF.');
          fail(!berkasLengkap(db, permohonan), 'Dokumen belum dapat diterbitkan karena persyaratan wajib belum lengkap.');
          fail(!db.verifikasi_permohonan.some(v => v.permohonan_id === permohonan.permohonan_id && v.tahap_verifikasi === 'FINAL' && v.hasil_verifikasi === 'DISETUJUI'), 'Verifikasi final belum disetujui.');
          const hasilDokumen = terbitkan(db, permohonan);
          fail(Boolean(hasilDokumen.lokasi_dokumen), 'Dokumen untuk permohonan ini sudah memiliki file.');
          const key = `permohonan/${permohonan.permohonan_id}/dokumen/${crypto.randomUUID()}.pdf`;
          await storeDokumen().set(key, file, { metadata: { fileName: file.name.slice(0, 180), contentType: 'application/pdf' } });
          hasilDokumen.lokasi_dokumen = key;
          ubahStatus(db, permohonan, 'SELESAI', sesi.id, 'Dokumen PDF diterbitkan dan tersedia untuk diunduh pemohon.');
          break;
        }
        case 'ubah-status':
          fail(!permohonan, 'Permohonan tidak ditemukan.');
          if (clean(q.status) === 'DIPROSES' && !permohonan.petugas_penanggung_jawab_id) permohonan.petugas_penanggung_jawab_id = sesi.id;
          ubahStatus(db, permohonan, clean(q.status), sesi.id, q.catatan);
          break;
        case 'simpan-peristiwa': {
          fail(!permohonan, 'Permohonan tidak ditemukan.');
          const data = JSON.parse(q.data || '{}');
          const lahir = by(db, 'pencatatan_kelahiran', 'permohonan_id', permohonan.permohonan_id)[0];
          const mati = by(db, 'pencatatan_kematian', 'permohonan_id', permohonan.permohonan_id)[0];
          const pindah = by(db, 'perpindahan_penduduk', 'permohonan_id', permohonan.permohonan_id)[0];
          if (lahir) {
            fail(!validasiNIK(data.nik_anak), 'NIK anak harus 16 digit.');
            fail(db.penduduk.some(x => x.nik === data.nik_anak && x.penduduk_id !== lahir.anak_penduduk_id), 'NIK anak sudah terdaftar.');
            lahir.nik_anak = data.nik_anak;
          } else if (mati) {
            fail(!validasiTanggal(data.tanggal_kematian), 'Tanggal kematian tidak valid.');
            Object.assign(mati, { tanggal_kematian: `${data.tanggal_kematian} 00:00:00`, tempat_kematian: clean(data.tempat_kematian) || null, penyebab_kematian: clean(data.penyebab_kematian) || null });
          } else if (pindah) {
            if (Number(pindah.buat_kk_baru) === 1) {
              fail(!validasiNIK(data.no_kk_baru), 'Nomor KK baru harus 16 digit.');
              fail(db.kartu_keluarga.some(x => x.no_kk === data.no_kk_baru), 'Nomor KK baru sudah terdaftar.');
              pindah.no_kk_baru = data.no_kk_baru;
            }
          } else throw new Error('Permohonan ini tidak memiliki rincian peristiwa kependudukan.');
          break;
        }
        case 'simpan-penduduk':
          simpanPenduduk(db, q);
          break;
        case 'simpan-kk':
          simpanKartuKeluarga(db, q);
          break;
        case 'simpan-wilayah':
          simpanWilayah(db, q);
          break;
        case 'simpan-layanan':
          simpanLayanan(db, q);
          break;
        default:
          return json({ error: 'Aksi tidak dikenal.' }, 400);
      }
      const hasil = await storeDb().setJSON('db', db, tersimpan ? { onlyIfMatch: tersimpan.etag } : { onlyIfNew: true });
      if (!hasil.modified) return json({ error: 'Data baru saja diubah petugas lain. Muat ulang halaman.' }, 409);
    }
    return json(ringkasan(db, sesi));
  } catch (error) {
    return json({ error: error?.message || 'Terjadi kesalahan pada server.' }, 400);
  }
}
