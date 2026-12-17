import crypto from 'node:crypto';
import { getStore } from '@netlify/blobs';
import awal from '../data.mjs';
import { ubahStatus, setujuiFinal, terbitkan } from '../mysql.mjs';

let db;

export const config = { path: '/api', rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ['ip', 'domain'] } };

const STATUS = ['DIAJUKAN','DIPROSES','MENUNGGU_VERIFIKASI','DIVERIFIKASI','PERLU_PERBAIKAN','SELESAI','DITOLAK','DIBATALKAN'];
const json = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const by = (t, k, v) => db[t].filter(r => r[k] === v);
const one = (t, k, v) => db[t].find(r => r[k] === v);
const sign = s => crypto.createHmac('sha256', process.env.SESSION_SECRET).update(s).digest('base64url');
const same = (a, b) => { const h = x => crypto.createHash('sha256').update(String(x)).digest(); return crypto.timingSafeEqual(h(a), h(b)); };
const token = p => { const b = Buffer.from(JSON.stringify({ ...p, exp: Date.now() + 36e5 })).toString('base64url'); return b + '.' + sign(b); };
function session(req) {
  const [b, s] = (req.headers.get('authorization') || '').replace('Bearer ', '').split('.');
  if (!b || !s || !same(s, sign(b))) return null;
  const p = JSON.parse(Buffer.from(b, 'base64url'));
  return p.exp > Date.now() ? p : null;
}
const store = () => getStore({ name: 'database', consistency: 'strong' });

function permohonan(rows) {
  return rows.map(p => ({
    id: p.permohonan_id, nomor: p.nomor_permohonan, layanan: one('jenis_layanan', 'layanan_id', p.layanan_id).nama_layanan,
    pemohon: one('penduduk', 'penduduk_id', p.penduduk_id).nama_lengkap, tanggal: p.tanggal_pengajuan, status: p.status_permohonan,
    riwayat: by('riwayat_status_permohonan', 'permohonan_id', p.permohonan_id).map(r => ({ status: r.status_baru, waktu: r.waktu_perubahan })),
    dokumen: by('dokumen_terbit', 'permohonan_id', p.permohonan_id).map(d => `${d.jenis_dokumen} ${d.nomor_dokumen} (${d.status_dokumen})`),
    berkas: by('detail_berkas_permohonan', 'permohonan_id', p.permohonan_id).map(b => ({ id: b.detail_berkas_id, status: b.status_berkas,
      nama: `${one('berkas_syarat', 'berkas_id', b.berkas_id).nama_berkas} v${b.versi_ke}` }))
  }));
}

export default async req => {
  const { SESSION_SECRET, ADMIN_PASSWORD } = process.env;
  if (!SESSION_SECRET || !ADMIN_PASSWORD) return json({ error: 'Isi ADMIN_PASSWORD dan SESSION_SECRET di Netlify, lalu deploy ulang.' }, 500);
  const q = req.method === 'POST' ? await req.json().catch(() => ({})) : {};

  const tersimpan = await store().getWithMetadata('db', { type: 'json' });
  db = tersimpan?.data || structuredClone(awal);

  if (q.aksi === 'masuk-publik') {
    const nik = String(q.nik || '').trim();
    const nama = String(q.nama || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('id-ID');
    const w = one('penduduk', 'nik', nik);
    const namaTersimpan = String(w?.nama_lengkap || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('id-ID');
    if (!w || !nama || namaTersimpan !== nama || w.status_penduduk !== 'AKTIF')
      return json({ error: 'Nama lengkap dan NIK tidak cocok, atau status penduduk tidak aktif.' }, 401);
    return json({ token: token({ peran: 'publik', id: w.penduduk_id }) });
  }
  if (q.aksi === 'masuk-admin') {
    const a = one('petugas_verifikator', 'email', String(q.email).trim().toLowerCase());
    if (!a || !a.status_aktif || !same(q.sandi, ADMIN_PASSWORD)) return json({ error: 'Email atau kata sandi salah.' }, 401);
    return json({ token: token({ peran: 'admin', id: a.petugas_id }) });
  }

  const u = session(req);
  if (!u) return json({ error: 'Sesi berakhir. Silakan masuk lagi.' }, 401);
  const layanan = db.jenis_layanan.map(l => ({ nama: l.nama_layanan, deskripsi: l.deskripsi, hari: l.estimasi_hari,
    syarat: by('persyaratan_layanan', 'layanan_id', l.layanan_id).map(s => one('berkas_syarat', 'berkas_id', s.berkas_id).nama_berkas + (s.wajib ? '' : ' (opsional)')) }));

  if (u.peran === 'publik') {
    const w = one('penduduk', 'penduduk_id', u.id);
    const kk = one('kartu_keluarga', 'kk_id', w.kk_id);
    return json({ peran: 'publik', nama: w.nama_lengkap, layanan,
      profil: { NIK: w.nik, 'No. KK': kk.no_kk, Lahir: `${w.tempat_lahir}, ${w.tanggal_lahir}`, Alamat: `${kk.alamat}, RT ${kk.rt}/RW ${kk.rw}`, Pekerjaan: w.pekerjaan || '-' },
      keluarga: by('penduduk', 'kk_id', w.kk_id).map(a => ({ nama: a.nama_lengkap, hubungan: a.status_hubungan, status: a.status_penduduk })),
      permohonan: permohonan(by('permohonan_layanan', 'penduduk_id', u.id)) });
  }

  if (q.aksi) {
    const p = one('permohonan_layanan', 'permohonan_id', Number(q.id));
    if (!p) return json({ error: 'Permohonan tidak ditemukan.' }, 400);
    try {
      if (q.aksi === 'ubah-status' && STATUS.includes(q.status)) ubahStatus(db, p, q.status);
      else if (q.aksi === 'berkas-lengkap') {
        const b = by('detail_berkas_permohonan', 'permohonan_id', p.permohonan_id).find(x => x.detail_berkas_id === Number(q.berkas));
        if (!b || !by('persyaratan_layanan', 'layanan_id', p.layanan_id).some(x => x.berkas_id === b.berkas_id))
          throw new Error('Berkas tidak sesuai dengan persyaratan jenis layanan permohonan.');
        b.status_berkas = 'LENGKAP';
      } else if (q.aksi === 'verifikasi-final') setujuiFinal(db, p, u.id);
      else if (q.aksi === 'terbitkan') terbitkan(db, p);
      else throw new Error('Aksi tidak dikenal.');
    } catch (e) { return json({ error: e.message }, 400); }
    const hasil = await store().setJSON('db', db, tersimpan ? { onlyIfMatch: tersimpan.etag } : { onlyIfNew: true });
    if (!hasil.modified) return json({ error: 'Data baru saja diubah petugas lain. Muat ulang halaman.' }, 409);
  }
  return json({ peran: 'admin', nama: one('petugas_verifikator', 'petugas_id', u.id).nama_petugas, layanan, pilihan: STATUS,
    permohonan: permohonan(db.permohonan_layanan),
    penduduk: db.penduduk.map(w => ({ nik: w.nik, nama: w.nama_lengkap, status: w.status_penduduk, kk: one('kartu_keluarga', 'kk_id', w.kk_id).no_kk, alamat: one('kartu_keluarga', 'kk_id', w.kk_id).alamat })) });
};
