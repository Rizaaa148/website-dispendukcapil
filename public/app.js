
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '-').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const rapi = s => esc(String(s).replaceAll('_', ' '));

let data, tab, peran = 'publik', token = sessionStorage.getItem('token'), cari = '';

function tema(t) {
  document.documentElement.dataset.tema = t;
  localStorage.setItem('tema', t);
  const tombol = $('#tema');
  if (tombol) tombol.textContent = t === 'gelap' ? 'Mode terang' : 'Mode gelap';
}

tema(localStorage.getItem('tema') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'gelap' : 'terang'));

if ($('#tema')) {
  $('#tema').onclick = () => tema(
    document.documentElement.dataset.tema === 'gelap' ? 'terang' : 'gelap'
  );
}

async function api(body) {
  const r = await fetch('/api', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      authorization: 'Bearer ' + (token || '')
    },
    body: JSON.stringify(body)
  });

  const j = await r.json().catch(() => ({
    error: 'Server tidak merespons. Coba lagi sebentar.'
  }));

  if (!r.ok) {
    if (r.status === 401 && token) keluar();
    throw Error(j.error || 'Gagal memuat.');
  }

  return j;
}

function keluar() {
  token = data = null;
  sessionStorage.clear();
  login();
}

if ($('#keluar')) $('#keluar').onclick = keluar;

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
          <span>02 · Pengajuan &amp; berkas</span>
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
             ${textInput('NIK', 'nik', '', 'text', 'inputmode="numeric" minlength="16" maxlength="16" pattern="[0-9]{16}" autocomplete="off" required')}`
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
    const tombol = event.currentTarget.querySelector('button[type="submit"]');
    tombol.disabled = true;

    try {
      token = null;

      const hasil = await api({
        aksi: `masuk-${peran}`,
        ...Object.fromEntries(new FormData(event.currentTarget))
      });

      if (!hasil || !hasil.token) {
        throw new Error('Token login tidak diterima dari server.');
      }

      token = hasil.token;
      sessionStorage.setItem('token', token);
      tab = '';
      await muat();

    } catch (error) {
      token = null;
      sessionStorage.removeItem('token');
      login(error.message || 'Login gagal. Periksa kembali data yang dimasukkan.');
    }
  };
}

async function muat(body = {}) {
  const hasil = await api(body);

  data = {
    ...hasil,
    permohonan: Array.isArray(hasil.permohonan) ? hasil.permohonan : [],
    layanan: Array.isArray(hasil.layanan) ? hasil.layanan : [],
    pilihan: Array.isArray(hasil.pilihan) ? hasil.pilihan : [],
    penduduk: Array.isArray(hasil.penduduk) ? hasil.penduduk : [],
    keluarga: Array.isArray(hasil.keluarga) ? hasil.keluarga : [],
    profil: hasil.profil && typeof hasil.profil === 'object' ? hasil.profil : {}
  };

  tab ||= 'Permohonan';
  $('#keluar').hidden = false;
  tampil();
}

const tabel = (kepala, baris) =>
  `<div class="kartu gulir">
    <table>
      <tr>${kepala.map(k => `<th>${k}</th>`).join('')}</tr>
      ${baris.join('')}
    </table>
  </div>`;

function daftar() {
  const admin = data.peran === 'admin';

  const rows = data.permohonan.filter(p =>
    `${p.nomor} ${p.pemohon} ${p.layanan} ${p.status}`
      .toLowerCase().includes(cari)
  );

  if (tab === 'Penduduk') {
    return tabel(
      ['NIK', 'Nama', 'No. KK', 'Alamat', 'Status'],
      data.penduduk
        .filter(w => `${w.nik} ${w.nama} ${w.alamat}`.toLowerCase().includes(cari))
        .map(w => `
          <tr>
            <td>${esc(w.nik)}</td>
            <td>${esc(w.nama)}</td>
            <td>${esc(w.kk)}</td>
            <td>${esc(w.alamat)}</td>
            <td>${rapi(w.status)}</td>
          </tr>
        `)
    );
  }

  return rows.map(p => `
    <div class="kartu">
      <b>${esc(p.layanan)}</b>: ${rapi(p.status)}

      <div class="redup">
        ${esc(p.nomor)}, ${esc(p.pemohon)},
        diajukan ${esc(String(p.tanggal || '-').slice(0, 10))}
      </div>

      <details>
        <summary>Riwayat dan dokumen</summary>
        ${(Array.isArray(p.riwayat) ? p.riwayat : []).map(r =>
          `<div>${esc(String(r.waktu || '-').slice(0, 10))} ${rapi(r.status)}</div>`
        ).join('')}
        ${(Array.isArray(p.dokumen) ? p.dokumen : []).map(d => `<div>${esc(d)}</div>`).join('')}
      </details>

      ${admin ? `
        <label>
          Ubah status
          <select data-id="${p.id}">
            ${data.pilihan.map(s => `
              <option value="${s}" ${s === p.status ? 'selected' : ''}>
                ${rapi(s)}
              </option>
            `).join('')}
          </select>
        </label>

        <details>
          <summary>Proses berkas</summary>
          ${(Array.isArray(p.berkas) ? p.berkas : []).map(b => `
            <div>
              ${esc(b.nama)}: ${rapi(b.status)}
              ${b.status === 'LENGKAP' ? '' : `
                <button data-aksi="berkas-lengkap"
                  data-id="${p.id}" data-berkas="${b.id}">
                  Tandai lengkap
                </button>
              `}
            </div>
          `).join('') || '<div>Belum ada berkas.</div>'}

          <button data-aksi="verifikasi-final" data-id="${p.id}">
            Setujui verifikasi final
          </button>

          <button data-aksi="terbitkan" data-id="${p.id}">
            Terbitkan dokumen
          </button>
        </details>
      ` : ''}
    </div>
  `).join('') || '<p>Belum ada permohonan yang cocok.</p>';
}

function tampil() {
  const admin = data.peran === 'admin';

  const tabs = admin
    ? ['Permohonan', 'Penduduk', 'Layanan']
    : ['Permohonan', 'Keluarga', 'Layanan'];

  const hitung = s =>
    data.permohonan.filter(p => p.status === s).length;

  $('#isi').innerHTML = `
    <h1>Halo, ${esc(data.nama)}</h1>

    ${admin ? `
      <p>
        ${data.permohonan.length} permohonan:
        ${hitung('SELESAI')} selesai,
        ${hitung('DIAJUKAN')} baru diajukan,
        ${hitung('PERLU_PERBAIKAN')} perlu perbaikan.
      </p>
    ` : ''}

    <nav>
      ${tabs.map(t => `
        <button data-t="${t}" class="${t === tab ? 'aktif' : ''}">
          ${t}
        </button>
      `).join('')}
    </nav>

    <div id="konten"></div>
  `;

  document.querySelectorAll('[data-t]').forEach(b => {
    b.onclick = () => {
      tab = b.dataset.t;
      cari = '';
      tampil();
    };
  });

  const k = $('#konten');

  if (tab === 'Layanan') {
    k.innerHTML = data.layanan.map(l => `
      <div class="kartu">
        <b>${esc(l.nama)}</b>
        <div>${esc(l.deskripsi)}. Estimasi ${esc(l.hari)} hari.</div>
        <div class="redup">
          Syarat: ${esc((Array.isArray(l.syarat) ? l.syarat : []).join(', ') || '-')}
        </div>
      </div>
    `).join('');

  } else if (tab === 'Keluarga') {
    k.innerHTML = `
      <div class="kartu">
        ${Object.entries(data.profil).map(([a, b]) => `
          <div>
            <span class="redup">${a}:</span> ${esc(b)}
          </div>
        `).join('')}
      </div>
    ` + tabel(
      ['Nama', 'Hubungan', 'Status'],
      data.keluarga.map(a => `
        <tr>
          <td>${esc(a.nama)}</td>
          <td>${rapi(a.hubungan)}</td>
          <td>${rapi(a.status)}</td>
        </tr>
      `)
    );

  } else {
    k.innerHTML = `
      ${admin ? '<label>Cari<input id="cari" type="search"></label>' : ''}
      <div id="hasil">${daftar()}</div>
    `;

    const pasang = () => {
      document.querySelectorAll('[data-aksi]').forEach(b => {
        b.onclick = async () => {
          try {
            await muat({ ...b.dataset });
          } catch (x) {
            alert(x.message);
          }
        };
      });

      document.querySelectorAll('select[data-id]').forEach(s => {
        s.onchange = async () => {
          try {
            await muat({
              aksi: 'ubah-status',
              id: s.dataset.id,
              status: s.value
            });
          } catch (x) {
            alert(x.message);
            if (data) tampil();
          }
        };
      });
    };

    if (admin) {
      $('#cari').oninput = e => {
        cari = e.target.value.toLowerCase();
        $('#hasil').innerHTML = daftar();
        pasang();
      };
    }

    pasang();
  }
}

token
  ? muat().catch(e => {
      token = null;
      sessionStorage.removeItem('token');
      login(e.message);
    })
  : login();
