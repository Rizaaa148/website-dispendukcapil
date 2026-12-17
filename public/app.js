
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '-').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const rapi = s => esc(String(s).replaceAll('_', ' '));

let data, tab, peran = 'publik', token = sessionStorage.getItem('token'), cari = '';

function tema(t) {
  document.documentElement.dataset.tema = t;
  localStorage.setItem('tema', t);
  $('#tema').textContent = t === 'gelap' ? 'Mode terang' : 'Mode gelap';
}

tema(localStorage.getItem('tema') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'gelap' : 'terang'));

$('#tema').onclick = () => tema(
  document.documentElement.dataset.tema === 'gelap' ? 'terang' : 'gelap'
);

async function api(body) {
  const r = await fetch('/api', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      authorization: 'Bearer ' + token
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

$('#keluar').onclick = keluar;

function login(pesan = '') {
  $('#keluar').hidden = true;
  const p = peran === 'publik';

  $('#isi').innerHTML = `
    <div style="max-width:420px;margin:auto">
      <h1>Layanan kependudukan dan pencatatan sipil</h1>

      <nav>
        <button data-p="publik" class="${p ? 'aktif' : ''}">Publik</button>
        <button data-p="admin" class="${p ? '' : 'aktif'}">Administrator</button>
      </nav>

      <form class="kartu">
        ${p
          ? `
            <label>
              Nama Lengkap
              <input name="nama" type="text"
                placeholder="Masukkan nama lengkap"
                autocomplete="name" required>
            </label>

            <label>
              NIK
              <input name="nik" inputmode="numeric"
                maxlength="16" minlength="16"
                pattern="[0-9]{16}"
                placeholder="Masukkan 16 digit NIK"
                autocomplete="off" required>
            </label>
          `
          : `
            <label>
              Email petugas
              <input name="email" type="email" required>
            </label>

            <label>
              Kata sandi
              <input name="sandi" type="password" required>
            </label>
          `
        }

        <button class="aktif">Masuk</button>
        <p role="alert">${esc(pesan || ' ')}</p>
      </form>
    </div>
  `;

  document.querySelectorAll('[data-p]').forEach(b => {
    b.onclick = () => {
      peran = b.dataset.p;
      login();
    };
  });

  $('form').onsubmit = async e => {
    e.preventDefault();

    try {
      token = null;

      const hasil = await api({
        aksi: 'masuk-' + peran,
        ...Object.fromEntries(new FormData(e.target))
      });

      token = hasil.token;
      sessionStorage.setItem('token', token);

      await muat();
    } catch (x) {
      login(x.message);
    }
  };
}

async function muat(body = {}) {
  data = await api(body);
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
        diajukan ${esc(p.tanggal.slice(0, 10))}
      </div>

      <details>
        <summary>Riwayat dan dokumen</summary>
        ${p.riwayat.map(r =>
          `<div>${esc(r.waktu.slice(0, 10))} ${rapi(r.status)}</div>`
        ).join('')}
        ${p.dokumen.map(d => `<div>${esc(d)}</div>`).join('')}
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
          ${p.berkas.map(b => `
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
          Syarat: ${esc(l.syarat.join(', ') || '-')}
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
      login(e.message);
    })
  : login();
