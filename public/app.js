
const $ = selector => document.querySelector(selector);
const esc = value => String(value ?? '-').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const rapi = value => esc(String(value ?? '-').replaceAll('_', ' '));
const tanggal = value => value ? new Date(String(value).replace(' ', 'T')).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '-';
const textInput = (label, name, value = '', type = 'text', extra = '') => `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
const selectInput = (label, name, items, value, empty = 'Pilih') => `<label>${label}<select name="${name}"><option value="">${empty}</option>${items.map(x => `<option value="${esc(x.value)}" ${String(x.value) === String(value ?? '') ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}</select></label>`;

let data = null;
let token = sessionStorage.getItem('token');
let peran = 'publik';
let tab = '';
let cari = '';
let editPenduduk = null;
let editKK = null;
let editWilayah = null;
let editLayanan = null;
let layananTerpilih = '';

function tema(mode) {
  document.documentElement.dataset.tema = mode;
  localStorage.setItem('tema', mode);
  $('#tema').textContent = mode === 'gelap' ? 'Mode terang' : 'Mode gelap';
}

tema(localStorage.getItem('tema') || 'terang');
$('#tema').onclick = () => tema(document.documentElement.dataset.tema === 'gelap' ? 'terang' : 'gelap');
$('#keluar').onclick = keluar;

async function api(body = {}) {
  const response = await fetch('/api', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token || ''}`
    },
    body: JSON.stringify(body)
  });

  const result = await response.json().catch(() => ({
    error: 'Server tidak mengirimkan jawaban yang dapat dibaca.'
  }));

  if (!response.ok) {
    if (response.status === 401 && token) keluar();
    throw new Error(result.error || 'Permintaan gagal.');
  }

  return result;
}

async function kirimForm(form) {
  const response = await fetch('/api', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: form
  });

  const result = await response.json().catch(() => ({
    error: 'Server tidak mengirimkan jawaban yang dapat dibaca.'
  }));

  if (!response.ok) throw new Error(result.error || 'Pengiriman formulir gagal.');
  return result;
}

async function unduhFile(aksi, field, id, fallback) {
  const response = await fetch('/api', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token}`
    },
    body: JSON.stringify({ aksi, [field]: id })
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.error || 'File tidak dapat diunduh.');
  }

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');

  anchor.href = url;
  anchor.download = response.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1] || fallback;

  document.body.append(anchor);
  anchor.click();
  anchor.remove();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const unduhBerkas = detailId => unduhFile('unduh-berkas', 'detail_id', detailId, `berkas-${detailId}`);
const unduhDokumen = dokumenId => unduhFile('unduh-dokumen', 'dokumen_id', dokumenId, `dokumen-${dokumenId}.pdf`);

function keluar() {
  token = null;
  data = null;
  sessionStorage.removeItem('token');
  tab = '';
  login();
}

function login(pesan = '') {
  $('#keluar').hidden = true;

  const publik = peran === 'publik';

  $('#isi').innerHTML = `
    <section class="login-layout">
      <div class="login-intro">
        <span class="eyebrow">PELAYANAN ADMINISTRASI KEPENDUDUKAN</span>
        <h1>Layanan Dispendukcapil</h1>
        <p>Pengajuan layanan, pemeriksaan persyaratan, verifikasi, dan penerbitan dokumen dalam satu sistem.</p>
        <div class="login-points">
          <span>01 · Data kependudukan</span>
          <span>02 · Pengajuan & berkas</span>
          <span>03 · Verifikasi</span>
          <span>04 · Dokumen terbit</span>
        </div>
      </div>

      <form id="loginForm" class="kartu login-card">
        <div class="switch-login">
          <button type="button" data-peran="publik" class="${publik ? 'aktif' : ''}">Penduduk</button>
          <button type="button" data-peran="admin" class="${!publik ? 'aktif' : ''}">Petugas</button>
        </div>

        <h2>${publik ? 'Masuk sebagai penduduk' : 'Masuk petugas'}</h2>

        ${publik
          ? `${textInput('Nama lengkap', 'nama', '', 'text', 'autocomplete="name" required')}
             ${textInput('NIK', 'nik', '', 'text', 'inputmode="numeric" maxlength="16" pattern="[0-9]{16}" autocomplete="off" required')}`
          : `${textInput('Email petugas', 'email', '', 'email', 'required')}
             ${textInput('Kata sandi', 'sandi', '', 'password', 'required')}`}

        <button class="utama lebar" type="submit">Masuk</button>
        <p class="pesan" role="alert">${esc(pesan || 'Gunakan data akun yang telah disediakan untuk proyek.')}</p>
      </form>
    </section>`;

  document.querySelectorAll('[data-peran]').forEach(button => {
    button.onclick = () => {
      peran = button.dataset.peran;
      login();
    };
  });

  $('#loginForm').onsubmit = async event => {
    event.preventDefault();

    const formData = Object.fromEntries(new FormData(event.currentTarget));

    try {
      const result = await api({
        aksi: `masuk-${peran}`,
        ...formData
      });

      token = result.token;
      sessionStorage.setItem('token', token);
      tab = '';

      await muat();
    } catch (error) {
      login(error.message);
    }
  };
}

async function muat(action = null) {
  data = await api(action || {});
  tab ||= data.peran === 'admin' ? 'Permohonan' : 'Ringkasan';

  $('#keluar').hidden = false;
  render();
}

async function jalankan(action) {
  try {
    await muat(action);
  } catch (error) {
    alert(error.message);
    if (data) render();
  }
}

function notif(message, type = 'info') {
  return `<p class="notice ${type}" role="status">${esc(message)}</p>`;
}

function tombol(label, action, attrs = '') {
  return `<button type="button" data-action="${action}" ${attrs}>${label}</button>`;
}

function table(headers, rows) {
  if (!rows.length) return notif('Belum ada data untuk ditampilkan.');

  return `
    <div class="table-wrap">
      <table>
        <thead>
          <tr>${headers.map(x => `<th>${x}</th>`).join('')}</tr>
        </thead>
        <tbody>${rows.join('')}</tbody>
      </table>
    </div>`;
}

function statusTag(status) {
  const key = String(status)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');

  return `<span class="status status-${key}">${rapi(status)}</span>`;
}

function nav() {
  const items = data.peran === 'admin'
    ? ['Permohonan', 'Penduduk & KK', 'Wilayah', 'Layanan & Syarat', 'Dokumen Terbit']
    : ['Ringkasan', 'Ajukan Permohonan', 'Riwayat', 'Keluarga', 'Layanan'];

  return `
    <nav class="main-nav" aria-label="Navigasi utama">
      ${items.map(x => `
        <button data-tab="${x}" class="${tab === x ? 'aktif' : ''}">${x}</button>
      `).join('')}
    </nav>`;
}

function render() {
  $('#isi').innerHTML = `
    <div class="page-head">
      <div>
        <span class="eyebrow">${data.peran === 'admin' ? 'AREA PETUGAS' : 'AREA PENDUDUK'}</span>
        <h1>Halo, ${esc(data.nama)}</h1>
        <p>${data.peran === 'admin'
          ? 'Kelola alur layanan sesuai proses DFD Dispendukcapil.'
          : 'Pantau data keluarga, persyaratan, dan status permohonan.'}</p>
      </div>
    </div>

    ${nav()}
    <section id="konten"></section>`;

  document.querySelectorAll('[data-tab]').forEach(button => {
    button.onclick = () => {
      tab = button.dataset.tab;
      cari = '';
      editPenduduk = editKK = editWilayah = editLayanan = null;
      render();
    };
  });

  const content = $('#konten');

  if (data.peran === 'admin') renderAdmin(content);
  else renderPenduduk(content);
}

function renderPenduduk(target) {
  if (tab === 'Ringkasan') {
    const total = data.permohonan.length;
    const selesai = data.permohonan.filter(x => x.status === 'SELESAI').length;
    const diperbaiki = data.permohonan.filter(x => x.status === 'PERLU_PERBAIKAN').length;

    target.innerHTML = `
      <div class="grid-stats">
        <article class="stat-card"><span>Total permohonan</span><strong>${total}</strong></article>
        <article class="stat-card"><span>Selesai</span><strong>${selesai}</strong></article>
        <article class="stat-card"><span>Perlu perbaikan</span><strong>${diperbaiki}</strong></article>
      </div>

      <article class="kartu">
        <h2>Data kependudukan</h2>
        <div class="profile-grid">
          ${Object.entries(data.profil).map(([key, value]) => `
            <div><small>${esc(key)}</small><strong>${esc(value)}</strong></div>
          `).join('')}
        </div>
      </article>

      <article class="kartu">
        <h2>Alur layanan</h2>
        <div class="step-flow">
          <span>1. Kelola data</span><b>›</b>
          <span>2. Ajukan & unggah</span><b>›</b>
          <span>3. Verifikasi</span><b>›</b>
          <span>4. Dokumen terbit</span>
        </div>
      </article>`;
  } else if (tab === 'Ajukan Permohonan') {
    renderFormPengajuan(target);
  } else if (tab === 'Riwayat') {
    target.innerHTML = data.permohonan.map(kartuPermohonanPenduduk).join('')
      || notif('Belum ada riwayat permohonan.');
  } else if (tab === 'Keluarga') {
    target.innerHTML = `
      <article class="kartu">
        <h2>Data Kartu Keluarga</h2>
        <div class="profile-grid">
          ${Object.entries(data.profil)
            .filter(([key]) => ['No. KK', 'Alamat'].includes(key))
            .map(([key, value]) => `
              <div><small>${esc(key)}</small><strong>${esc(value)}</strong></div>
            `).join('')}
        </div>
      </article>
    ` + table(
      ['Nama', 'NIK', 'Hubungan', 'Status'],
      data.keluarga.map(x => `
        <tr>
          <td>${esc(x.nama)}</td>
          <td>${esc(x.nik)}</td>
          <td>${rapi(x.hubungan)}</td>
          <td>${statusTag(x.status)}</td>
        </tr>`)
    );
  } else if (tab === 'Layanan') {
    target.innerHTML = data.layanan.map(kartuLayanan).join('');

    document.querySelectorAll('[data-pilih-layanan]').forEach(button => {
      button.onclick = () => {
        layananTerpilih = button.dataset.pilihLayanan;
        tab = 'Ajukan Permohonan';
        render();
      };
    });
  }

  bindActions();
}

function kartuLayanan(layanan) {
  return `
    <article class="kartu service-card">
      <div class="card-top">
        <span class="eyebrow">${esc(layanan.kode)}</span>
        <span class="meta">Estimasi ${esc(layanan.hari)} hari</span>
      </div>
      <h3>${esc(layanan.nama)}</h3>
      <p>${esc(layanan.deskripsi)}</p>
      <details>
        <summary>Lihat persyaratan</summary>
        <ul>
          ${layanan.syarat.map(x => `
            <li>${esc(x.nama)} ${x.wajib ? '<b>(Wajib)</b>' : '(Opsional)'} · ${esc(x.format)}</li>
          `).join('')}
        </ul>
      </details>
      <button class="utama kecil" type="button" data-pilih-layanan="${layanan.id}">
        Ajukan layanan ini
      </button>
    </article>`;
}

function fieldsPeristiwa(layanan) {
  const kategori = layanan?.kategori?.toUpperCase() || '';
  const anggota = data.keluarga
    .filter(x => x.status === 'AKTIF')
    .map(x => ({ value: x.id, label: `${x.nama} · ${x.hubungan}` }));

  if (kategori.includes('KELAHIRAN')) {
    return `
      <div class="subform">
        <h3>Data kelahiran</h3>
        ${textInput('Nama anak', 'nama_anak', '', 'text', 'required')}
        ${textInput('Tempat lahir', 'tempat_lahir', '', 'text', 'required')}
        ${textInput('Tanggal lahir', 'tanggal_lahir', '', 'date', 'required')}
        ${selectInput('Jenis kelamin', 'jenis_kelamin', [
          { value: 'L', label: 'Laki-laki' },
          { value: 'P', label: 'Perempuan' }
        ], '', 'Pilih jenis kelamin')}
        ${selectInput('Ayah (anggota keluarga)', 'ayah_penduduk_id', anggota, '')}
        ${selectInput('Ibu (anggota keluarga)', 'ibu_penduduk_id', anggota, '')}
        ${textInput('Tempat persalinan (opsional)', 'tempat_persalinan')}
        <p class="hint">NIK anak akan dilengkapi petugas sebelum proses penerbitan selesai.</p>
      </div>`;
  }

  if (kategori.includes('KEMATIAN')) {
    return `
      <div class="subform">
        <h3>Data pencatatan kematian</h3>
        ${selectInput('Penduduk yang dicatat', 'penduduk_id', anggota, '', 'Pilih anggota keluarga')}
        ${textInput('Tanggal kematian', 'tanggal_kematian', '', 'date', 'required')}
        ${textInput('Tempat kematian', 'tempat_kematian')}
        ${textInput('Penyebab / keterangan (opsional)', 'penyebab_kematian')}
      </div>`;
  }

  if (kategori.includes('PINDAH')) {
    const wilayah = data.wilayah.map(x => ({
      value: x.wilayah_id,
      label: `${x.nama_wilayah} · ${x.jenis_wilayah}`
    }));

    return `
      <div class="subform">
        <h3>Data perpindahan penduduk</h3>
        ${selectInput('Anggota keluarga yang pindah', 'penduduk_id', anggota, '', 'Pilih penduduk')}
        ${selectInput('Wilayah tujuan', 'wilayah_tujuan_id', wilayah, '', 'Pilih wilayah')}
        ${textInput('Alamat tujuan', 'alamat_tujuan', '', 'text', 'required')}
        ${textInput('RT tujuan', 'rt_tujuan')}
        ${textInput('RW tujuan', 'rw_tujuan')}
        ${textInput('Kode pos tujuan', 'kode_pos_tujuan')}
        ${selectInput('Pengaturan KK tujuan', 'mode_kk', [
          { value: 'baru', label: 'Membuat KK baru (nomor dilengkapi petugas)' },
          { value: 'lama', label: 'Menggunakan KK yang sudah aktif' }
        ], 'baru')}
        <div id="kkTujuan"></div>
        ${textInput('Alasan pindah', 'alasan_pindah')}
      </div>`;
  }

  return '';
}

function renderFormPengajuan(target) {
  target.innerHTML = `
    <article class="kartu">
      <span class="eyebrow">PROSES 2 · PENGAJUAN DAN PEMERIKSAAN PERSYARATAN</span>
      <h2>Ajukan layanan baru</h2>
      <p class="muted">Pilih layanan, isi rincian yang diminta, lalu unggah berkas persyaratan. Berkas yang belum lengkap akan ditampilkan pada status permohonan.</p>

      <form id="pengajuanForm">
        ${selectInput('Jenis layanan', 'layanan_id',
          data.layanan.map(x => ({ value: x.id, label: `${x.nama} · ${x.hari} hari` })),
          layananTerpilih, 'Pilih jenis layanan')}
        <div id="persyaratanForm"></div>
        ${textInput('Keterangan tambahan (opsional)', 'keterangan')}
        <button type="submit" class="utama">Kirim permohonan</button>
        <p id="pengajuanPesan" class="pesan" role="status"></p>
      </form>
    </article>`;

  const serviceSelect = $('#pengajuanForm select[name="layanan_id"]');

  const draw = () => {
    const service = data.layanan.find(x => String(x.id) === String(serviceSelect.value));
    layananTerpilih = serviceSelect.value;

    $('#persyaratanForm').innerHTML = service
      ? `
        <div class="subform">
          <h3>Persyaratan berkas</h3>
          ${service.syarat.map(x => `
            <label class="file-field">
              ${esc(x.nama)}
              ${x.wajib ? '<b class="wajib">Wajib</b>' : '<span class="muted">Opsional</span>'}
              <small>Format: ${esc(x.format)} · Maksimal 5 MB</small>
              <input type="file" name="berkas:${x.id}" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png">
            </label>
          `).join('')}
        </div>
        ${fieldsPeristiwa(service)}`
      : notif('Pilih layanan untuk melihat daftar persyaratannya.');

    const mode = $('#pengajuanForm [name="mode_kk"]');

    if (mode) {
      mode.onchange = () => {
        $('#kkTujuan').innerHTML = mode.value === 'lama'
          ? textInput('Nomor KK tujuan yang aktif', 'no_kk_tujuan', '', 'text', 'inputmode="numeric" maxlength="16" required')
          : '<p class="hint">Petugas akan melengkapi nomor KK baru saat verifikasi.</p>';
      };

      mode.dispatchEvent(new Event('change'));
    }
  };

  serviceSelect.onchange = draw;
  draw();

  $('#pengajuanForm').onsubmit = async event => {
    event.preventDefault();

    const form = new FormData(event.currentTarget);
    const all = Object.fromEntries(form.entries());
    const peristiwa = {};

    for (const [key, value] of Object.entries(all)) {
      if (!['layanan_id', 'keterangan', 'mode_kk'].includes(key) && !(value instanceof File)) {
        peristiwa[key] = value;
      }
    }

    if (all.mode_kk) {
      peristiwa.buat_kk_baru = all.mode_kk === 'baru' ? '1' : '0';
    }

    form.set('aksi', 'ajukan-permohonan');
    form.set('peristiwa', JSON.stringify(peristiwa));

    const button = event.currentTarget.querySelector('button[type="submit"]');
    button.disabled = true;

    try {
      await kirimForm(form);
      tab = 'Riwayat';
      layananTerpilih = '';
      await muat();

      alert('Permohonan berhasil dikirim. Pantau status dan kelengkapan berkas pada menu Riwayat.');
    } catch (error) {
      $('#pengajuanPesan').textContent = error.message;
    } finally {
      button.disabled = false;
    }
  };
}

function kartuPermohonanPenduduk(p) {
  const repair = ['PERLU_PERBAIKAN', 'DIAJUKAN', 'MENUNGGU_VERIFIKASI'].includes(p.status);

  return `
    <article class="kartu request-card">
      <div class="card-top">
        <div>
          <span class="eyebrow">${esc(p.nomor)}</span>
          <h3>${esc(p.layanan)}</h3>
        </div>
        ${statusTag(p.status)}
      </div>

      <p class="muted">Diajukan ${esc(tanggal(p.tanggal))}</p>
      ${p.keterangan ? `<p>${esc(p.keterangan)}</p>` : ''}

      <div class="subsection">
        <h4>Persyaratan</h4>
        ${p.syarat.map(x => `
          <div class="requirement-row">
            <span>${esc(x.nama)} ${x.wajib ? '<b class="wajib">Wajib</b>' : ''}</span>
            ${statusTag(x.status)}
          </div>
        `).join('')}
      </div>

      ${p.dokumen.length ? `
        <div class="subsection">
          <h4>Dokumen terbit</h4>
          ${p.dokumen.map(d => `
            <p>
              <b>${esc(d.jenis_dokumen)}</b> · ${esc(d.nomor_dokumen)} · ${esc(d.tanggal_terbit)}
              ${d.ada_file
                ? tombol('Unduh PDF', 'unduh-dokumen', `data-doc-id="${d.dokumen_id}"`)
                : '<span class="muted">File dokumen belum tersedia</span>'}
            </p>
          `).join('')}
        </div>` : ''}

      <details>
        <summary>Riwayat proses</summary>
        ${p.riwayat.map(x => `
          <div class="history-row">
            <b>${rapi(x.status)}</b>
            <small>${esc(tanggal(x.waktu))}</small>
            <p>${esc(x.keterangan)}</p>
          </div>
        `).join('')}
      </details>

      ${repair ? `
        <details>
          <summary>Unggah berkas / perbaikan</summary>
          <form class="fix-form" data-fix-form="${p.id}">
            <p class="hint">Pilih berkas yang akan dikirim ulang. Versi baru akan disimpan sebagai riwayat unggahan.</p>
            ${p.syarat.map(x => `
              <label class="file-field">
                ${esc(x.nama)} ${x.wajib ? '<b class="wajib">Wajib</b>' : ''}
                <small>Status saat ini: ${esc(x.status)}</small>
                <input type="file" name="berkas:${x.id}" data-file accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png">
              </label>
            `).join('')}
            <button class="utama" type="submit">Kirim berkas perbaikan</button>
          </form>
        </details>` : ''}
    </article>`;
}

function renderAdmin(target) {
  const total = data.permohonan.length;

  if (tab === 'Permohonan') {
    const selesai = data.permohonan.filter(x => x.status === 'SELESAI').length;
    const perlu = data.permohonan.filter(x => x.status === 'PERLU_PERBAIKAN').length;
    const baru = data.permohonan.filter(x => ['DIAJUKAN', 'MENUNGGU_VERIFIKASI'].includes(x.status)).length;

    target.innerHTML = `
      <div class="grid-stats">
        <article class="stat-card"><span>Total permohonan</span><strong>${total}</strong></article>
        <article class="stat-card"><span>Menunggu pemeriksaan</span><strong>${baru}</strong></article>
        <article class="stat-card"><span>Perlu perbaikan</span><strong>${perlu}</strong></article>
        <article class="stat-card"><span>Selesai</span><strong>${selesai}</strong></article>
      </div>

      <article class="kartu">
        <div class="card-top">
          <div>
            <h2>Pengajuan dan verifikasi</h2>
            <p class="muted">Periksa berkas, catat hasil verifikasi, ubah status, dan terbitkan dokumen.</p>
          </div>
          ${textInput('', 'cari', cari, 'search', 'id="cariPermohonan" placeholder="Cari nomor, pemohon, layanan..."')}
        </div>
      </article>

      <div id="daftarPermohonan">
        ${data.permohonan.filter(p => `${p.nomor} ${p.pemohon} ${p.layanan} ${p.status}`.toLowerCase().includes(cari))
          .map(kartuPermohonanAdmin).join('') || notif('Tidak ada permohonan yang cocok.')}
      </div>`;

    $('#cariPermohonan').oninput = e => {
      cari = e.target.value.toLowerCase();

      $('#daftarPermohonan').innerHTML = data.permohonan
        .filter(p => `${p.nomor} ${p.pemohon} ${p.layanan} ${p.status}`.toLowerCase().includes(cari))
        .map(kartuPermohonanAdmin).join('') || notif('Tidak ada permohonan yang cocok.');

      bindActions();
    };

    bindActions();
    bindFixForms();

  } else if (tab === 'Penduduk & KK') {
    renderDataPenduduk(target);

  } else if (tab === 'Wilayah') {
    renderWilayah(target);

  } else if (tab === 'Layanan & Syarat') {
    renderDataLayanan(target);

  } else if (tab === 'Dokumen Terbit') {
    const dokumen = data.permohonan.flatMap(p =>
      p.dokumen.map(d => ({
        ...d,
        nomor_permohonan: p.nomor,
        pemohon: p.pemohon,
        layanan: p.layanan
      }))
    );

    target.innerHTML = `
      <article class="kartu">
        <h2>Penerbitan dokumen kependudukan</h2>
        <p class="muted">Petugas mengunggah file PDF hasil penerbitan agar dapat diunduh pemohon.</p>
        ${table(
          ['Nomor dokumen', 'Jenis', 'Pemohon', 'Permohonan', 'Tanggal', 'Status', 'File'],
          dokumen.map(d => `
            <tr>
              <td>${esc(d.nomor_dokumen)}</td>
              <td>${esc(d.jenis_dokumen)}</td>
              <td>${esc(d.pemohon)}</td>
              <td>${esc(d.nomor_permohonan)}</td>
              <td>${esc(d.tanggal_terbit)}</td>
              <td>${statusTag(d.status_dokumen)}</td>
              <td>${d.ada_file ? tombol('Unduh PDF', 'unduh-dokumen', `data-doc-id="${d.dokumen_id}"`) : 'Tidak tersedia'}</td>
            </tr>
          `)
        )}
      </article>`;

    bindActions();
  }
}

function kartuPermohonanAdmin(p) {
  const statusItems = data.pilihan
    .filter(x => x !== 'SELESAI')
    .map(x => ({ value: x, label: x.replaceAll('_', ' ') }));

  const history = p.riwayat.map(x => `
    <div class="history-row">
      <b>${rapi(x.status)}</b>
      <small>${esc(tanggal(x.waktu))}</small>
      <p>${esc(x.keterangan)}</p>
    </div>
  `).join('');

  const event = p.peristiwa;

  const eventReady =
    (!event.kelahiran.length || Boolean(event.kelahiran[0].nik_anak)) &&
    (!event.perpindahan.length || Number(event.perpindahan[0].buat_kk_baru) !== 1 || Boolean(event.perpindahan[0].no_kk_baru));

  let eventBox = '';

  if (event.kelahiran[0]) {
    const birth = event.kelahiran[0];

    eventBox = `
      <div class="subsection">
        <h4>Data kelahiran</h4>
        <p>${esc(birth.nama_anak)} · ${esc(birth.tempat_lahir)} · ${esc(birth.tanggal_lahir)}</p>
        ${!birth.nik_anak
          ? `<form data-event-form="${p.id}" data-event-type="kelahiran">
              ${textInput('NIK anak (diisi petugas)', 'nik_anak', '', 'text', 'inputmode="numeric" maxlength="16" required')}
              <button>Simpan NIK anak</button>
            </form>`
          : `<p>NIK anak: ${esc(birth.nik_anak)}</p>`}
      </div>`;

  } else if (event.perpindahan[0]?.buat_kk_baru && !event.perpindahan[0].no_kk_baru) {
    eventBox = `
      <div class="subsection">
        <h4>Data perpindahan</h4>
        <form data-event-form="${p.id}" data-event-type="pindah">
          ${textInput('Nomor KK baru (diisi petugas)', 'no_kk_baru', '', 'text', 'inputmode="numeric" maxlength="16" required')}
          <button>Simpan nomor KK</button>
        </form>
      </div>`;

  } else if (event.kematian[0]) {
    eventBox = `
      <div class="subsection">
        <h4>Data kematian</h4>
        <p>${esc(event.kematian[0].tanggal_kematian)} · ${esc(event.kematian[0].tempat_kematian || '-')}</p>
      </div>`;

  } else if (event.perpindahan[0]) {
    eventBox = `
      <div class="subsection">
        <h4>Data perpindahan</h4>
        <p>${esc(event.perpindahan[0].alamat_asal)} → ${esc(event.perpindahan[0].alamat_tujuan)}</p>
      </div>`;
  }

  const finalButton =
    p.status !== 'SELESAI' &&
    p.status !== 'DITOLAK' &&
    p.status !== 'DIBATALKAN' &&
    p.lengkap
      ? `<div class="button-row">
          <button data-action="final" data-id="${p.id}">Setujui verifikasi final</button>
          <button class="sekunder" data-action="final-repair" data-id="${p.id}">Minta perbaikan final</button>
        </div>`
      : '';

  const issueButton =
    p.status !== 'SELESAI' &&
    p.status !== 'DITOLAK' &&
    p.status !== 'DIBATALKAN' &&
    p.lengkap &&
    eventReady &&
    p.verifikasi.some(v => v.tahap === 'FINAL' && v.hasil === 'DISETUJUI')
      ? `<form class="issue-form" data-issue-form="${p.id}">
          <p class="hint">Unggah PDF hasil penerbitan (maksimal 10 MB). File akan tersedia untuk diunduh oleh pemohon.</p>
          ${textInput('File dokumen terbit (PDF)', 'dokumen_terbit', '', 'file', 'accept=".pdf,application/pdf" required')}
          <button class="utama" type="submit">Unggah dokumen & selesaikan permohonan</button>
        </form>`
      : '';

  return `
    <article class="kartu request-card">
      <div class="card-top">
        <div>
          <span class="eyebrow">${esc(p.nomor)}</span>
          <h3>${esc(p.layanan)}</h3>
          <p class="muted">${esc(p.pemohon)} · ${esc(tanggal(p.tanggal))}</p>
        </div>
        ${statusTag(p.status)}
      </div>

      ${p.keterangan ? `<p>${esc(p.keterangan)}</p>` : ''}

      <div class="subsection">
        <h4>Alur status</h4>
        <div class="inline-form">
          ${selectInput('', 'status', statusItems, p.status, 'Pilih status')}
          ${textInput('', 'catatan', '', 'text', 'placeholder="Keterangan perubahan status"')}
          <button data-action="status" data-id="${p.id}">Simpan status</button>
        </div>
      </div>

      <div class="subsection">
        <h4>Pemeriksaan berkas</h4>
        ${p.syarat.map(x => `
          <div class="requirement-row">
            <span>${esc(x.nama)} ${x.wajib ? '<b class="wajib">Wajib</b>' : '<span class="muted">Opsional</span>'}</span>
            ${statusTag(x.status)}
          </div>
        `).join('')}
      </div>

      <div class="subsection">
        <h4>File yang diunggah dan hasil pemeriksaan</h4>
        ${p.berkas.map(b => `
          <div class="file-review">
            <div>
              <b>${esc(b.nama)}</b>
              <small>${esc(b.nama_file || 'Belum ada file')} · versi ${b.versi}</small>
              <div>${statusTag(b.status)}</div>
              ${b.catatan ? `<p class="hint">Catatan: ${esc(b.catatan)}</p>` : ''}
            </div>

            <div class="file-actions">
              ${b.ada_file ? tombol('Unduh', 'unduh', `data-detail="${b.id}"`) : ''}

              ${b.terbaru && b.status !== 'LENGKAP' && b.ada_file
                ? `<select data-review-result="${b.id}">
                    <option value="LENGKAP">Lengkap</option>
                    <option value="PERLU PERBAIKAN">Perlu perbaikan</option>
                    <option value="DITOLAK">Ditolak</option>
                  </select>
                  <input data-review-note="${b.id}" placeholder="Catatan pemeriksaan">
                  <button data-action="periksa" data-detail="${b.id}">Simpan hasil</button>`
                : ''}
            </div>
          </div>
        `).join('') || notif('Belum ada berkas yang diunggah.')}
      </div>

      ${eventBox}
      ${finalButton}
      ${issueButton}

      <details>
        <summary>Riwayat verifikasi dan status</summary>
        ${p.verifikasi.map(v => `
          <div class="history-row">
            <b>${esc(v.tahap)} · ${rapi(v.hasil)}</b>
            <small>${esc(tanggal(v.waktu))}</small>
            <p>${esc(v.catatan || '-')}</p>
          </div>
        `).join('')}
        ${history}
      </details>

      ${p.dokumen.length ? `
        <div class="subsection">
          <h4>Dokumen terbit</h4>
          ${p.dokumen.map(d => `
            <p>
              <b>${esc(d.jenis_dokumen)}</b> · ${esc(d.nomor_dokumen)} · ${esc(d.tanggal_terbit)}
              ${d.ada_file
                ? tombol('Unduh PDF', 'unduh-dokumen', `data-doc-id="${d.dokumen_id}"`)
                : '<span class="muted">File dokumen belum tersedia</span>'}
            </p>
          `).join('')}
        </div>` : ''}
    </article>`;
}

function renderDataPenduduk(target) {
  const kkItems = data.kartu_keluarga.map(k => ({
    value: k.kk_id,
    label: `${k.no_kk} · ${k.alamat} · ${k.status_kk}`
  }));

  const p = editPenduduk
    ? data.penduduk.find(x => x.penduduk_id === editPenduduk)
    : null;

  const k = editKK
    ? data.kartu_keluarga.find(x => x.kk_id === editKK)
    : null;

  target.innerHTML = `
    <div class="split-grid">
      <article class="kartu">
        <div class="card-top">
          <h2>${p ? 'Ubah data penduduk' : 'Tambah penduduk'}</h2>
          ${p ? tombol('Batal', 'batal-edit') : ''}
        </div>

        <form id="pendudukForm">
          ${p ? `<input type="hidden" name="penduduk_id" value="${p.penduduk_id}">` : ''}
          ${textInput('NIK', 'nik', p?.nik || '', 'text', 'inputmode="numeric" maxlength="16" required')}
          ${textInput('Nama lengkap', 'nama_lengkap', p?.nama_lengkap || '', 'text', 'required')}
          ${textInput('Tempat lahir', 'tempat_lahir', p?.tempat_lahir || '')}
          ${textInput('Tanggal lahir', 'tanggal_lahir', p?.tanggal_lahir || '', 'date')}
          ${selectInput('Jenis kelamin', 'jenis_kelamin', [
            { value: 'L', label: 'Laki-laki' },
            { value: 'P', label: 'Perempuan' }
          ], p?.jenis_kelamin || 'L')}
          ${textInput('Agama', 'agama', p?.agama || '')}
          ${textInput('Status perkawinan', 'status_perkawinan', p?.status_perkawinan || '')}
          ${textInput('Pekerjaan', 'pekerjaan', p?.pekerjaan || '')}
          ${selectInput('Kartu Keluarga aktif', 'kk_id',
            kkItems.filter(x => data.kartu_keluarga.find(kx => kx.kk_id === x.value)?.status_kk === 'AKTIF'),
            p?.kk_id || '')}
          ${textInput('Hubungan keluarga', 'status_hubungan', p?.status_hubungan || 'ANGGOTA KELUARGA')}
          ${selectInput('Status penduduk', 'status_penduduk', [
            { value: 'AKTIF', label: 'AKTIF' },
            { value: 'MENINGGAL', label: 'MENINGGAL' }
          ], p?.status_penduduk || 'AKTIF')}
          <button class="utama">Simpan data penduduk</button>
        </form>
      </article>

      <article class="kartu">
        <div class="card-top">
          <h2>${k ? 'Ubah Kartu Keluarga' : 'Tambah Kartu Keluarga'}</h2>
          ${k ? tombol('Batal', 'batal-edit-kk') : ''}
        </div>

        <form id="kkForm">
          ${k ? `<input type="hidden" name="kk_id" value="${k.kk_id}">` : ''}
          ${textInput('Nomor KK', 'no_kk', k?.no_kk || '', 'text', 'inputmode="numeric" maxlength="16" required')}
          ${textInput('Alamat', 'alamat', k?.alamat || '', 'text', 'required')}
          ${textInput('RT', 'rt', k?.rt || '')}
          ${textInput('RW', 'rw', k?.rw || '')}
          ${textInput('Kode pos', 'kode_pos', k?.kode_pos || '')}
          ${selectInput('Wilayah', 'wilayah_id',
            data.wilayah.map(x => ({ value: x.wilayah_id, label: `${x.nama_wilayah} · ${x.jenis_wilayah}` })),
            k?.wilayah_id || '')}
          ${selectInput('Status KK', 'status_kk', [
            { value: 'AKTIF', label: 'AKTIF' },
            { value: 'TIDAK AKTIF', label: 'TIDAK AKTIF' }
          ], k?.status_kk || 'AKTIF')}
          <button class="utama">Simpan KK</button>
        </form>
      </article>
    </div>

    <article class="kartu">
      <h2>Data penduduk</h2>
      ${textInput('', 'cariPenduduk', cari, 'search', 'id="cariPenduduk" placeholder="Cari NIK atau nama"')}
      <div id="tabelPenduduk">
        ${table(['NIK', 'Nama', 'KK', 'Status', 'Aksi'], rowsPenduduk())}
      </div>
    </article>

    <article class="kartu">
      <h2>Data Kartu Keluarga</h2>
      ${table(
        ['Nomor KK', 'Alamat', 'Wilayah ID', 'Status', 'Aksi'],
        data.kartu_keluarga.map(x => `
          <tr>
            <td>${esc(x.no_kk)}</td>
            <td>${esc(x.alamat)}</td>
            <td>${esc(x.wilayah_id)}</td>
            <td>${statusTag(x.status_kk)}</td>
            <td>${tombol('Ubah', 'edit-kk', `data-id="${x.kk_id}"`)}</td>
          </tr>
        `)
      )}
    </article>`;

  $('#pendudukForm').onsubmit = e => submitJson(e, 'simpan-penduduk');
  $('#kkForm').onsubmit = e => submitJson(e, 'simpan-kk');

  $('#cariPenduduk').oninput = e => {
    cari = e.target.value.toLowerCase();
    $('#tabelPenduduk').innerHTML = table(
      ['NIK', 'Nama', 'KK', 'Status', 'Aksi'],
      rowsPenduduk()
    );
    bindActions();
  };

  bindActions();
}

function rowsPenduduk() {
  return data.penduduk
    .filter(x => `${x.nik} ${x.nama_lengkap}`.toLowerCase().includes(cari))
    .map(x => `
      <tr>
        <td>${esc(x.nik)}</td>
        <td>${esc(x.nama_lengkap)}</td>
        <td>${esc(x.no_kk)}</td>
        <td>${statusTag(x.status_penduduk)}</td>
        <td>${tombol('Ubah', 'edit-penduduk', `data-id="${x.penduduk_id}"`)}</td>
      </tr>
    `);
}

function renderWilayah(target) {
  const w = editWilayah
    ? data.wilayah.find(x => x.wilayah_id === editWilayah)
    : null;

  target.innerHTML = `
    <article class="kartu">
      <div class="card-top">
        <h2>${w ? 'Ubah wilayah' : 'Tambah wilayah'}</h2>
        ${w ? tombol('Batal', 'batal-edit-wilayah') : ''}
      </div>

      <form id="wilayahForm">
        ${w ? `<input type="hidden" name="wilayah_id" value="${w.wilayah_id}">` : ''}
        ${textInput('Kode wilayah', 'kode_wilayah', w?.kode_wilayah || '', 'text', 'required')}
        ${textInput('Nama wilayah', 'nama_wilayah', w?.nama_wilayah || '', 'text', 'required')}
        ${selectInput('Jenis wilayah', 'jenis_wilayah',
          ['PROVINSI', 'KOTA', 'KABUPATEN', 'KECAMATAN', 'KELURAHAN', 'DESA']
            .map(x => ({ value: x, label: x })),
          w?.jenis_wilayah || '')}
        ${selectInput('Wilayah induk', 'parent_wilayah_id',
          data.wilayah.filter(x => x.wilayah_id !== w?.wilayah_id)
            .map(x => ({ value: x.wilayah_id, label: `${x.nama_wilayah} · ${x.jenis_wilayah}` })),
          w?.parent_wilayah_id || '', 'Tanpa induk')}
        <button class="utama">Simpan wilayah</button>
      </form>
    </article>

    <article class="kartu">
      <h2>Data wilayah</h2>
      ${table(
        ['Kode', 'Nama wilayah', 'Jenis', 'Induk', 'Aksi'],
        data.wilayah.map(x => `
          <tr>
            <td>${esc(x.kode_wilayah)}</td>
            <td>${esc(x.nama_wilayah)}</td>
            <td>${esc(x.jenis_wilayah)}</td>
            <td>${esc(data.wilayah.find(y => y.wilayah_id === x.parent_wilayah_id)?.nama_wilayah || '-')}</td>
            <td>${tombol('Ubah', 'edit-wilayah', `data-id="${x.wilayah_id}"`)}</td>
          </tr>
        `)
      )}
    </article>`;

  $('#wilayahForm').onsubmit = e => submitJson(e, 'simpan-wilayah');
  bindActions();
}

function renderDataLayanan(target) {
  const l = editLayanan
    ? data.semua_layanan.find(x => x.layanan_id === editLayanan)
    : null;

  const selected = new Set(l?.syarat.map(x => x.berkas_id) || []);
  const required = new Set(l?.syarat.filter(x => x.wajib).map(x => x.berkas_id) || []);

  target.innerHTML = `
    <article class="kartu">
      <div class="card-top">
        <h2>${l ? 'Ubah jenis layanan dan persyaratan' : 'Tambah jenis layanan'}</h2>
        ${l ? tombol('Batal', 'batal-edit-layanan') : ''}
      </div>

      <form id="layananForm">
        ${l ? `<input type="hidden" name="layanan_id" value="${l.layanan_id}">` : ''}
        ${textInput('Kode layanan', 'kode_layanan', l?.kode_layanan || '', 'text', 'required')}
        ${textInput('Nama layanan', 'nama_layanan', l?.nama_layanan || '', 'text', 'required')}
        ${selectInput('Kategori layanan', 'kategori_layanan',
          ['KARTU KELUARGA', 'KTP-EL', 'PENCATATAN SIPIL KELAHIRAN', 'PENCATATAN SIPIL KEMATIAN', 'PERPINDAHAN PENDUDUK', 'ADMINISTRASI KEPENDUDUKAN']
            .map(x => ({ value: x, label: x })),
          l?.kategori_layanan || '')}
        ${textInput('Estimasi hari', 'estimasi_hari', l?.estimasi_hari || 7, 'number', 'min="1" required')}
        ${textInput('Deskripsi', 'deskripsi', l?.deskripsi || '')}
        ${selectInput('Status layanan', 'status_aktif', [
          { value: '1', label: 'Aktif' },
          { value: '0', label: 'Nonaktif' }
        ], l?.status_aktif ?? 1)}

        <div class="subform">
          <h3>Persyaratan berkas</h3>
          <p class="hint">Centang berkas yang digunakan. Tandai juga mana yang wajib.</p>

          ${data.master_berkas.map(b => `
            <div class="check-row">
              <label>
                <input type="checkbox" name="berkas_ids" value="${b.berkas_id}" ${selected.has(b.berkas_id) ? 'checked' : ''}>
                ${esc(b.nama_berkas)}
              </label>
              <label>
                <input type="checkbox" name="wajib_ids" value="${b.berkas_id}" ${required.has(b.berkas_id) ? 'checked' : ''}>
                Wajib
              </label>
            </div>
          `).join('')}
        </div>

        <button class="utama">Simpan layanan & persyaratan</button>
      </form>
    </article>

    <article class="kartu">
      <h2>Daftar jenis layanan</h2>
      ${table(
        ['Kode', 'Nama layanan', 'Kategori', 'Estimasi', 'Status', 'Aksi'],
        data.semua_layanan.map(x => `
          <tr>
            <td>${esc(x.kode_layanan)}</td>
            <td>${esc(x.nama_layanan)}</td>
            <td>${esc(x.kategori_layanan)}</td>
            <td>${esc(x.estimasi_hari)} hari</td>
            <td>${statusTag(x.status_aktif ? 'AKTIF' : 'NONAKTIF')}</td>
            <td>${tombol('Ubah', 'edit-layanan', `data-id="${x.layanan_id}"`)}</td>
          </tr>
        `)
      )}
    </article>`;

  $('#layananForm').onsubmit = async e => {
    e.preventDefault();

    const form = new FormData(e.currentTarget);

    const body = Object.fromEntries(
      [...form.entries()].filter(([key]) => !['berkas_ids', 'wajib_ids'].includes(key))
    );

    body.berkas_ids = form.getAll('berkas_ids');
    body.wajib_ids = form.getAll('wajib_ids');

    await jalankan({ aksi: 'simpan-layanan', ...body });
  };

  bindActions();
}

async function submitJson(event, action) {
  event.preventDefault();

  const body = Object.fromEntries(new FormData(event.currentTarget));

  await jalankan({ aksi: action, ...body });
}

function bindActions() {
  document.querySelectorAll('[data-action]').forEach(button => {
    button.onclick = async () => {
      const id = button.dataset.id;
      const action = button.dataset.action;

      try {
        if (action === 'unduh') {
          return await unduhBerkas(button.dataset.detail);
        }

        if (action === 'unduh-dokumen') {
          return await unduhDokumen(button.dataset.docId);
        }

        if (action === 'periksa') {
          const form = button.closest('.file-review');
          const hasil = form.querySelector('[data-review-result]').value;
          const catatan = form.querySelector('[data-review-note]').value;

          if (hasil !== 'LENGKAP' && !catatan.trim()) {
            return alert('Isi catatan untuk berkas yang perlu diperbaiki atau ditolak.');
          }

          return await muat({
            aksi: 'periksa-berkas',
            id: button.closest('.request-card').querySelector('[data-action="status"]')?.dataset.id,
            berkas_id: button.dataset.detail,
            hasil,
            catatan
          });
        }

        if (action === 'final' || action === 'final-repair') {
          const hasil = action === 'final' ? 'DISETUJUI' : 'PERLU_PERBAIKAN';

          const catatan = prompt(
            hasil === 'DISETUJUI'
              ? 'Catatan verifikasi final (opsional):'
              : 'Alasan perlu perbaikan:'
          );

          if (catatan === null) return;

          if (hasil !== 'DISETUJUI' && !catatan.trim()) {
            return alert('Alasan harus diisi.');
          }

          return await muat({ aksi: 'verifikasi-final', id, hasil, catatan });
        }

        if (action === 'terbitkan') {
          if (!confirm('Terbitkan dokumen dan selesaikan permohonan ini?')) return;
          return await muat({ aksi: 'terbitkan', id });
        }

        if (action === 'status') {
          const card = button.closest('.request-card');
          const status = card.querySelector('select[name="status"]').value;
          const catatan = card.querySelector('input[name="catatan"]').value;

          return await muat({ aksi: 'ubah-status', id, status, catatan });
        }

        if (action === 'edit-penduduk') {
          editPenduduk = Number(id);
          editKK = null;
          return render();
        }

        if (action === 'edit-kk') {
          editKK = Number(id);
          editPenduduk = null;
          return render();
        }

        if (action === 'edit-wilayah') {
          editWilayah = Number(id);
          return render();
        }

        if (action === 'edit-layanan') {
          editLayanan = Number(id);
          return render();
        }

        if (action.startsWith('batal-edit')) {
          editPenduduk = null;
          editKK = null;
          editWilayah = null;
          editLayanan = null;
          return render();
        }

      } catch (error) {
        alert(error.message);
      }
    };
  });
}

function bindFixForms() {
  document.querySelectorAll('[data-issue-form]').forEach(formElement => {
    formElement.onsubmit = async event => {
      event.preventDefault();

      const form = new FormData(formElement);
      form.set('aksi', 'terbitkan');
      form.set('id', formElement.dataset.issueForm);

      const button = formElement.querySelector('button[type="submit"]');
      button.disabled = true;

      try {
        await kirimForm(form);
        await muat();
        alert('Dokumen berhasil diterbitkan dan kini tersedia bagi pemohon.');
      } catch (error) {
        alert(error.message);
      } finally {
        button.disabled = false;
      }
    };
  });

  document.querySelectorAll('[data-fix-form]').forEach(formElement => {
    formElement.onsubmit = async event => {
      event.preventDefault();

      const form = new FormData(formElement);
      form.set('aksi', 'unggah-perbaikan');
      form.set('permohonan_id', formElement.dataset.fixForm);

      try {
        await kirimForm(form);
        await muat();
        alert('Berkas perbaikan berhasil diunggah.');
      } catch (error) {
        alert(error.message);
      }
    };
  });

  document.querySelectorAll('[data-event-form]').forEach(formElement => {
    formElement.onsubmit = async event => {
      event.preventDefault();

      const values = Object.fromEntries(new FormData(formElement));

      try {
        await muat({
          aksi: 'simpan-peristiwa',
          id: formElement.dataset.eventForm,
          data: JSON.stringify(values)
        });
      } catch (error) {
        alert(error.message);
      }
    };
  });
}

token
  ? muat().catch(error => {
      token = null;
      sessionStorage.removeItem('token');
      login(error.message);
    })
  : login();
