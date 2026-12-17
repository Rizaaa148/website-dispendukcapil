import crypto from 'node:crypto';
import { getStore } from '@netlify/blobs';
import awal from './data.mjs';
import * as mysql from './mysql.mjs';

let db;

export const config = { path: '/api', rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ['ip', 'domain'] } };

const STATUS = ['DIAJUKAN','DIPROSES','MENUNGGU_VERIFIKASI','DIVERIFIKASI','PERLU_PERBAIKAN','SELESAI','DITOLAK','DIBATALKAN'];
const json = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const by = (t, k, v) => db[t].filter(r => r[k] === v);
const one = (t, k, v) => db[t].find(r => r[k] === v);
const wilayahNama = id => {
  const parts = []; let w = one('wilayah', 'wilayah_id', id); let guard = 0;
  while (w && guard++ < 10) { parts.unshift(w.nama_wilayah); w = w.parent_wilayah_id == null ? null : one('wilayah', 'wilayah_id', w.parent_wilayah_id); }
  return parts.join(' / ') || 'Wilayah belum tercatat';
};
const durasiHari = (mulai, selesai) => {
  if (!mulai || !selesai) return null;
  const a = new Date(String(mulai).replace(' ', 'T') + (String(mulai).includes('Z') ? '' : '+07:00'));
  const b = new Date(String(selesai).replace(' ', 'T') + (String(selesai).includes('Z') ? '' : '+07:00'));
  return Number.isNaN(a.getTime()) || Number.isNaN(b.getTime()) ? null : Math.max(0, Math.round((b-a)/86400000*100)/100);
};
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
const berkasStore = () => getStore({ name: 'berkas-dispendukcapil', consistency: 'strong' });

function permohonan(rows, includeProcessingDetails = false) {
  return rows.map(p => ({
    id: p.permohonan_id, nomor: p.nomor_permohonan, layanan: one('jenis_layanan', 'layanan_id', p.layanan_id).nama_layanan,
    pemohon: one('penduduk', 'penduduk_id', p.penduduk_id).nama_lengkap, tanggal: p.tanggal_pengajuan, status: p.status_permohonan,
    ...(includeProcessingDetails ? {
      tanggal_mulai: p.tanggal_mulai_diproses || null, tanggal_selesai: p.tanggal_selesai || null,
      durasi_hari: durasiHari(p.tanggal_mulai_diproses, p.tanggal_selesai),
      petugas: one('petugas_verifikator', 'petugas_id', p.petugas_penanggung_jawab_id)?.nama_petugas || 'Belum ditugaskan'
    } : {}),
    wilayah_asal: (() => { const w=one('penduduk','penduduk_id',p.penduduk_id); const kk=w&&one('kartu_keluarga','kk_id',w.kk_id); return kk ? wilayahNama(kk.wilayah_id) : 'Wilayah belum tercatat'; })(),
    perpindahan: (() => { const m=by('perpindahan_penduduk','permohonan_id',p.permohonan_id)[0]; return m ? { asal: wilayahNama(m.wilayah_asal_id), tujuan: wilayahNama(m.wilayah_tujuan_id), alamat_tujuan: m.alamat_tujuan || '' } : null; })(),
    riwayat: by('riwayat_status_permohonan', 'permohonan_id', p.permohonan_id).map(r => ({ status: r.status_baru, waktu: r.waktu_perubahan, keterangan: r.keterangan })),
    dokumen: by('dokumen_terbit', 'permohonan_id', p.permohonan_id).map(d => `${d.jenis_dokumen} ${d.nomor_dokumen} (${d.status_dokumen})`),
    berkas: by('detail_berkas_permohonan', 'permohonan_id', p.permohonan_id).map(b => ({ id: b.detail_berkas_id, status: b.status_berkas,
      nama: `${one('berkas_syarat', 'berkas_id', b.berkas_id).nama_berkas} v${b.versi_ke}`, nama_file: b.nama_file, catatan: b.catatan, dapat_diunduh: String(b.lokasi_file || '').startsWith('permohonan-') })),
    persyaratan: by('persyaratan_layanan', 'layanan_id', p.layanan_id).map(s => {
      const meta = one('berkas_syarat', 'berkas_id', s.berkas_id);
      const unggahan = by('detail_berkas_permohonan', 'permohonan_id', p.permohonan_id).filter(b => b.berkas_id === s.berkas_id).sort((a,b) => b.versi_ke-a.versi_ke)[0];
      return { berkas_id:s.berkas_id, nama:meta?.nama_berkas || 'Berkas', format:meta?.format_berkas || 'PDF', wajib:!!s.wajib, unggahan:unggahan ? {id:unggahan.detail_berkas_id,status:unggahan.status_berkas,nama_file:unggahan.nama_file,catatan:unggahan.catatan} : null };
    })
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
  const layanan = db.jenis_layanan.filter(l => l.status_aktif).map(l => ({ id: l.layanan_id, nama: l.nama_layanan, deskripsi: l.deskripsi, hari: l.estimasi_hari,
    syarat: by('persyaratan_layanan', 'layanan_id', l.layanan_id).map(s => one('berkas_syarat', 'berkas_id', s.berkas_id).nama_berkas + (s.wajib ? '' : ' (opsional)')) }));

  if (q.aksi === 'buat-permohonan') {
    if (u.peran !== 'publik') return json({ error: 'Hanya penduduk yang dapat mengajukan layanan.' }, 403);
    try {
      const penduduk = one('penduduk', 'penduduk_id', u.id);
      const dibuat = mysql.buatPermohonan(db, penduduk, Number(q.layanan_id), q.keterangan || '');
      const hasil = await store().setJSON('db', db, tersimpan ? { onlyIfMatch: tersimpan.etag } : { onlyIfNew: true });
      if (!hasil.modified) return json({ error: 'Data baru saja berubah. Muat ulang halaman.' }, 409);
      return json({ sukses: true, nomor: dibuat.nomor_permohonan });
    } catch (e) { return json({ error: e.message }, 400); }
  }

  if (q.aksi === 'unggah-berkas') {
    if (u.peran !== 'publik') return json({ error: 'Hanya penduduk yang dapat mengunggah berkas.' }, 403);
    try {
      const p = one('permohonan_layanan', 'permohonan_id', Number(q.id));
      if (!p || p.penduduk_id !== u.id) throw new Error('Permohonan tidak ditemukan.');
      const berkasId = Number(q.berkas_id);
      if (!by('persyaratan_layanan', 'layanan_id', p.layanan_id).some(x => x.berkas_id === berkasId)) throw new Error('Berkas bukan persyaratan layanan ini.');
      const nama = String(q.nama_file || '').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0,120);
      const tipe = String(q.tipe || '').toLowerCase();
      const base64 = String(q.data_base64 || '');
      if (!nama || !['application/pdf','image/jpeg','image/png'].includes(tipe)) throw new Error('Format berkas harus PDF, JPG, atau PNG.');
      if (!base64 || base64.length > 3_000_000) throw new Error('Ukuran berkas maksimal sekitar 2 MB.');
      const bytes = Buffer.from(base64, 'base64');
      if (!bytes.length || bytes.length > 2_000_000) throw new Error('Ukuran berkas maksimal 2 MB.');
      const versi = Math.max(0, ...by('detail_berkas_permohonan','permohonan_id',p.permohonan_id).filter(x=>x.berkas_id===berkasId).map(x=>Number(x.versi_ke)||0))+1;
      const id = Math.max(0, ...db.detail_berkas_permohonan.map(x=>Number(x.detail_berkas_id)||0))+1;
      const key = `permohonan-${p.permohonan_id}-berkas-${berkasId}-v${versi}`;
      await berkasStore().set(key, bytes, { metadata: { nama_file:nama, tipe, permohonan_id:p.permohonan_id } });
      db.detail_berkas_permohonan.push({ detail_berkas_id:id, permohonan_id:p.permohonan_id, berkas_id:berkasId, versi_ke:versi, nama_file:nama, lokasi_file:key, tanggal_upload:new Date().toISOString().slice(0,19).replace('T',' '), status_berkas:'MENUNGGU PEMERIKSAAN', catatan:null });
      const hasil = await store().setJSON('db', db, tersimpan ? { onlyIfMatch: tersimpan.etag } : { onlyIfNew:true });
      if (!hasil.modified) return json({ error:'Data baru saja berubah. Silakan muat ulang.' },409);
      return json({ sukses:true, nama_file:nama, versi });
    } catch(e) { return json({ error:e.message },400); }
  }

  if (q.aksi === 'ambil-berkas') {
    if (u.peran !== 'admin') return json({ error:'Hanya petugas yang dapat memeriksa berkas.' },403);
    const detail = one('detail_berkas_permohonan','detail_berkas_id',Number(q.berkas));
    if (!detail?.lokasi_file) return json({ error:'File tidak ditemukan.' },404);
    const isi = await berkasStore().get(detail.lokasi_file,{type:'arrayBuffer'});
    if (!isi) return json({ error:'File tidak tersedia pada penyimpanan.' },404);
    return json({ nama_file:detail.nama_file, tipe: detail.nama_file.toLowerCase().endsWith('.pdf')?'application/pdf':detail.nama_file.toLowerCase().endsWith('.png')?'image/png':'image/jpeg', data_base64:Buffer.from(isi).toString('base64') });
  }

  if (u.peran === 'publik') {
    const w = one('penduduk', 'penduduk_id', u.id);
    const kk = one('kartu_keluarga', 'kk_id', w.kk_id);
    return json({ peran: 'publik', nama: w.nama_lengkap, layanan,
      profil: { NIK: w.nik, 'No. KK': kk.no_kk, 'Status penduduk': w.status_penduduk || '-', 'Status KK': kk.status_kk || '-', Lahir: `${w.tempat_lahir}, ${w.tanggal_lahir}`, Alamat: `${kk.alamat}, RT ${kk.rt}/RW ${kk.rw}`, 'Wilayah asal': wilayahNama(kk.wilayah_id), Pekerjaan: w.pekerjaan || '-' },
      keluarga: by('penduduk', 'kk_id', w.kk_id).map(a => ({ nama: a.nama_lengkap, hubungan: a.status_hubungan, status: a.status_penduduk })),
      permohonan: permohonan(by('permohonan_layanan', 'penduduk_id', u.id), false) });
  }

  if (q.aksi) {
    const p = one('permohonan_layanan', 'permohonan_id', Number(q.id));
    if (!p) return json({ error: 'Permohonan tidak ditemukan.' }, 400);
    if (u.peran !== 'admin') return json({ error: 'Aksi ini hanya dapat dilakukan petugas.' }, 403);
    try {
      if (q.aksi === 'ubah-status' && STATUS.includes(q.status)) mysql.ubahStatus(db, p, q.status, u.id);
      else if (q.aksi === 'periksa-berkas') {
        const detail = by('detail_berkas_permohonan', 'permohonan_id', p.permohonan_id).find(x => x.detail_berkas_id === Number(q.berkas));
        if (!detail || !by('persyaratan_layanan', 'layanan_id', p.layanan_id).some(x => x.berkas_id === detail.berkas_id))
          throw new Error('Berkas tidak sesuai dengan persyaratan jenis layanan permohonan.');
        mysql.periksaBerkas(db, p, detail.detail_berkas_id, u.id, q.hasil, q.catatan || '');
      } else if (q.aksi === 'verifikasi-final') mysql.verifikasiFinal(db, p, u.id, 'DISETUJUI');
      else if (q.aksi === 'terbitkan') mysql.terbitkan(db, p);
      else throw new Error('Aksi tidak dikenal.');
    } catch (e) { return json({ error: e.message }, 400); }
    const hasil = await store().setJSON('db', db, tersimpan ? { onlyIfMatch: tersimpan.etag } : { onlyIfNew: true });
    if (!hasil.modified) return json({ error: 'Data baru saja diubah petugas lain. Muat ulang halaman.' }, 409);
  }
  return json({ peran: 'admin', nama: one('petugas_verifikator', 'petugas_id', u.id).nama_petugas, layanan, pilihan: STATUS,
    permohonan: permohonan(db.permohonan_layanan, true),
    penduduk: db.penduduk.map(w => { const kk=one('kartu_keluarga','kk_id',w.kk_id); return { nik:w.nik, nama:w.nama_lengkap, status:w.status_penduduk, kk:kk?.no_kk || '-', alamat:kk?.alamat || '-', wilayah:kk ? wilayahNama(kk.wilayah_id) : 'Wilayah belum tercatat' }; }),
    statistik_petugas: db.petugas_verifikator.filter(x=>x.status_aktif).map(t=>{ const selesai=db.permohonan_layanan.filter(p=>p.petugas_penanggung_jawab_id===t.petugas_id && p.status_permohonan==='SELESAI' && p.tanggal_mulai_diproses && p.tanggal_selesai); const total=selesai.reduce((n,p)=>n+(durasiHari(p.tanggal_mulai_diproses,p.tanggal_selesai) ?? 0),0); return {nama:t.nama_petugas, jumlah:selesai.length, rata_rata:selesai.length ? Math.round(total/selesai.length) : null}; }) });
};
