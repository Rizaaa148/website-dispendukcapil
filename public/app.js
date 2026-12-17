const $ = s => document.querySelector(s);
const esc = v => String(v ?? '-').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const rapi = s => esc(String(s ?? '-').replaceAll('_', ' '));
let data, tab, peran = 'publik', token = sessionStorage.getItem('token'), cari = '';
let bahasa = localStorage.getItem('bahasa') || 'id';

const teks = {
  id: {
    lang:'Bahasa', themeDark:'Mode gelap', themeLight:'Mode terang', logout:'Keluar', title:'Layanan kependudukan dan pencatatan sipil',
    public:'Publik', admin:'Administrator', nik:'NIK', kk:'Nomor KK', email:'Email petugas', password:'Kata sandi', login:'Masuk',
    hello:'Halo', applications:'Permohonan', residents:'Penduduk', family:'Keluarga', services:'Layanan', search:'Cari permohonan',
    history:'Riwayat dan dokumen', noApps:'Belum ada permohonan yang cocok.', noFiles:'Belum ada berkas.', changeStatus:'Ubah status', processFiles:'Proses berkas',
    markComplete:'Tandai lengkap', finalApprove:'Setujui verifikasi final', issue:'Terbitkan dokumen', finished:'selesai', submitted:'baru diajukan', correction:'perlu perbaikan',
    how:'Panduan memulai layanan', step1:'Masuk menggunakan NIK dan nomor KK yang terdaftar.', step2:'Buka menu Layanan, lalu baca persyaratan layanan yang dibutuhkan.',
    step3:'Siapkan dokumen persyaratan sesuai daftar.', step4:'Ajukan permohonan melalui petugas/kanal layanan yang ditetapkan.', step5:'Pantau perkembangan permohonan pada menu Permohonan.',
    uploadHelp:'Jika berkas perlu diperbaiki', uploadText:'Periksa nama berkas dan statusnya pada detail permohonan. Jika petugas meminta perbaikan, siapkan dokumen pengganti yang benar dan ikuti kanal unggah resmi yang diberikan petugas. Setelah backend unggah tersedia, berkas pengganti dapat dikirim dari halaman ini.',
    missing:'Berkas yang perlu diperhatikan', clock:'Waktu WIB', weather:'Cuaca saat ini', chooseCity:'Pilih kota', refresh:'Perbarui cuaca', loading:'Memuat cuaca…',
    weatherErr:'Cuaca belum dapat dimuat. Periksa koneksi internet lalu coba lagi.', temp:'Suhu', feels:'Terasa seperti', humidity:'Kelembapan', wind:'Angin',
    profile:'Profil', relation:'Hubungan', status:'Status', name:'Nama', address:'Alamat', estimate:'Estimasi', requirements:'Persyaratan',
    empty:'Belum ada data.', loginError:'Server tidak merespons. Coba lagi sebentar.'
  },
  en: {
    lang:'Language', themeDark:'Dark mode', themeLight:'Light mode', logout:'Log out', title:'Population and civil registration services',
    public:'Resident', admin:'Administrator', nik:'National ID (NIK)', kk:'Family Card number', email:'Officer email', password:'Password', login:'Sign in',
    hello:'Hello', applications:'Applications', residents:'Residents', family:'Family', services:'Services', search:'Search applications',
    history:'History and documents', noApps:'No matching applications.', noFiles:'No files yet.', changeStatus:'Change status', processFiles:'Process files',
    markComplete:'Mark complete', finalApprove:'Approve final verification', issue:'Issue document', finished:'completed', submitted:'newly submitted', correction:'need correction',
    how:'Getting started guide', step1:'Sign in using your registered NIK and Family Card number.', step2:'Open Services and read the requirements for the service you need.',
    step3:'Prepare the required documents from the list.', step4:'Submit your application through the designated officer/service channel.', step5:'Track your application in the Applications menu.',
    uploadHelp:'If a document needs correction', uploadText:'Check the document name and status in your application details. If an officer requests a correction, prepare the correct replacement document and follow the official upload channel provided by the officer. Once upload support is available in the backend, you can send the replacement from this page.',
    missing:'Documents to review', clock:'WIB time', weather:'Current weather', chooseCity:'Choose a city', refresh:'Refresh weather', loading:'Loading weather…',
    weatherErr:'Weather could not be loaded. Check your internet connection and try again.', temp:'Temperature', feels:'Feels like', humidity:'Humidity', wind:'Wind',
    profile:'Profile', relation:'Relationship', status:'Status', name:'Name', address:'Address', estimate:'Estimated time', requirements:'Requirements',
    empty:'No data yet.', loginError:'The server did not respond. Please try again shortly.'
  }
};
const t = k => teks[bahasa][k] || k;
function setBahasa(v) { bahasa = v; localStorage.setItem('bahasa', v); $('#bahasa').textContent = v === 'id' ? 'English' : 'Bahasa Indonesia'; if (data) tampil(); else login(); }
$('#bahasa').onclick = () => setBahasa(bahasa === 'id' ? 'en' : 'id');

function tema(t) {
  document.documentElement.dataset.tema = t;
  localStorage.setItem('tema', t);
  $('#tema').textContent = t === 'gelap' ? teks[bahasa].themeLight : teks[bahasa].themeDark;
}
tema(localStorage.getItem('tema') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'gelap' : 'terang'));
$('#tema').onclick = () => tema(document.documentElement.dataset.tema === 'gelap' ? 'terang' : 'gelap');

function jam() {
  const now = new Date();
  const locale = bahasa === 'id' ? 'id-ID' : 'en-GB';
  $('#jam').innerHTML = `<b>${now.toLocaleTimeString(locale,{timeZone:'Asia/Jakarta',hour:'2-digit',minute:'2-digit',second:'2-digit'})} WIB</b><div class="redup">${now.toLocaleDateString(locale,{timeZone:'Asia/Jakarta',weekday:'long',day:'numeric',month:'long',year:'numeric'})}</div>`;
}
setInterval(jam, 1000);

const kota = {
  'Surabaya':[-7.2575,112.7521], 'Sidoarjo':[-7.4478,112.7183], 'Gresik':[-7.1567,112.6555], 'Malang':[-7.9666,112.6326],
  'Jakarta':[-6.2088,106.8456], 'Bandung':[-6.9175,107.6191], 'Yogyakarta':[-7.7956,110.3695], 'Semarang':[-6.9667,110.4167],
  'Denpasar':[-8.65,115.2167], 'Medan':[3.5952,98.6722], 'Makassar':[-5.1477,119.4327], 'Balikpapan':[-1.2379,116.8529]
};
const cuacaKode = code => code === 0 ? (bahasa==='id'?'Cerah':'Clear') : [1,2,3].includes(code) ? (bahasa==='id'?'Berawan':'Cloudy') : [45,48].includes(code) ? (bahasa==='id'?'Kabut':'Fog') : [51,53,55,56,57].includes(code) ? (bahasa==='id'?'Gerimis':'Drizzle') : [61,63,65,66,67,80,81,82].includes(code) ? (bahasa==='id'?'Hujan':'Rain') : [71,73,75,77,85,86].includes(code) ? (bahasa==='id'?'Salju':'Snow') : [95,96,99].includes(code) ? (bahasa==='id'?'Badai petir':'Thunderstorm') : (bahasa==='id'?'Tidak diketahui':'Unknown');
async function muatCuaca() {
  const name = $('#kota')?.value || 'Surabaya';
  const coords = kota[name];
  if (!coords) return;
  $('#cuaca-data').textContent = t('loading');
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${coords[0]}&longitude=${coords[1]}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m&timezone=Asia%2FJakarta`;
    const res = await fetch(url); if (!res.ok) throw Error('weather');
    const j = await res.json(), c = j.current;
    $('#cuaca-data').innerHTML = `<b>${cuacaKode(c.weather_code)} · ${Math.round(c.temperature_2m)}°C</b><div class="cuaca-grid"><span>${t('feels')}: ${Math.round(c.apparent_temperature)}°C</span><span>${t('humidity')}: ${c.relative_humidity_2m}%</span><span>${t('wind')}: ${c.wind_speed_10m} km/jam</span></div>`;
  } catch { $('#cuaca-data').textContent = t('weatherErr'); }
}

async function api(body) {
  const r = await fetch('/api', { method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type':'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: t('loginError') }));
  if (!r.ok) { if (r.status === 401 && token) keluar(); throw Error(j.error || 'Request failed.'); }
  return j;
}
function keluar() { token = data = null; sessionStorage.clear(); login(); }
$('#keluar').onclick = keluar;
function panelWaktuCuaca() {
  return `<section class="panel-info kartu"><div class="info-waktu"><b>${t('clock')}</b><div id="jam"></div></div><div class="info-cuaca"><div class="judul-cuaca"><b>${t('weather')}</b><label>${t('chooseCity')}<select id="kota">${Object.keys(kota).map(n=>`<option ${n==='Surabaya'?'selected':''}>${n}</option>`).join('')}</select></label></div><div id="cuaca-data" class="redup">${t('loading')}</div><button type="button" id="refresh-cuaca">${t('refresh')}</button></div></section>`;
}
function aktifkanInfo() { jam(); $('#refresh-cuaca')?.addEventListener('click',muatCuaca); $('#kota')?.addEventListener('change',muatCuaca); muatCuaca(); }

function login(pesan = '') {
  $('#keluar').hidden = true;
  const p = peran === 'publik';
  $('#isi').innerHTML = `${panelWaktuCuaca()}<div style="max-width:420px;margin:auto"><h1>${t('title')}</h1>
  <nav><button data-p="publik" class="${p ? 'aktif' : ''}">${t('public')}</button><button data-p="admin" class="${p ? '' : 'aktif'}">${t('admin')}</button></nav>
  <form class="kartu">${p
    ? `<label>${t('nik')}<input name="nik" inputmode="numeric" maxlength="16" required></label><label>${t('kk')}<input name="kk" inputmode="numeric" maxlength="16" required></label>`
    : `<label>${t('email')}<input name="email" type="email" required></label><label>${t('password')}<input name="sandi" type="password" required></label>`}
  <button class="aktif">${t('login')}</button><p role="alert">${esc(pesan || ' ')}</p></form></div>`;
  aktifkanInfo();
  document.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { peran = b.dataset.p; login(); });
  $('form').onsubmit = async e => {
    e.preventDefault();
    try {
      token = null;
      token = (await api({ aksi: 'masuk-' + peran, ...Object.fromEntries(new FormData(e.target)) })).token;
      sessionStorage.setItem('token', token);
      await muat();
    } catch (x) { login(x.message); }
  };
}
async function muat(body = {}) { data = await api(body); tab ||= 'Permohonan'; $('#keluar').hidden = false; tampil(); }
const tabel = (kepala, baris) => `<div class="kartu gulir"><table><tr>${kepala.map(k => `<th>${k}</th>`).join('')}</tr>${baris.join('')}</table></div>`;

function daftar() {
  const admin = data.peran === 'admin';
  const rows = data.permohonan.filter(p => `${p.nomor} ${p.pemohon} ${p.layanan} ${p.status}`.toLowerCase().includes(cari));
  if (tab === 'Penduduk') return tabel([t('nik'),t('name'),t('kk'),t('address'),t('status')], data.penduduk
    .filter(w => `${w.nik} ${w.nama} ${w.alamat}`.toLowerCase().includes(cari))
    .map(w => `<tr><td>${esc(w.nik)}</td><td>${esc(w.nama)}</td><td>${esc(w.kk)}</td><td>${esc(w.alamat)}</td><td>${rapi(w.status)}</td></tr>`));
  return rows.map(p => `<div class="kartu"><b>${esc(p.layanan)}</b>: ${rapi(p.status)}
    <div class="redup">${esc(p.nomor)}, ${esc(p.pemohon)}, ${esc(p.tanggal?.slice(0,10))}</div>
    <details><summary>${t('history')}</summary>${(p.riwayat||[]).map(r => `<div>${esc(r.waktu?.slice(0,10))} ${rapi(r.status)}</div>`).join('')}${(p.dokumen||[]).map(d => `<div>${esc(d)}</div>`).join('')}
    ${(p.berkas||[]).length ? `<h4>${t('missing')}</h4>${p.berkas.map(b=>`<div>${esc(b.nama)} — ${rapi(b.status)}</div>`).join('')}` : ''}</details>
    ${admin ? `<label>${t('changeStatus')} <select data-id="${p.id}">${data.pilihan.map(s => `<option value="${s}" ${s === p.status ? 'selected' : ''}>${rapi(s)}</option>`).join('')}</select></label>
    <details><summary>${t('processFiles')}</summary>${p.berkas.map(b => `<div>${esc(b.nama)}: ${rapi(b.status)} ${b.status === 'LENGKAP' ? '' : `<button data-aksi="berkas-lengkap" data-id="${p.id}" data-berkas="${b.id}">${t('markComplete')}</button>`}</div>`).join('') || `<div>${t('noFiles')}</div>`}
    <button data-aksi="verifikasi-final" data-id="${p.id}">${t('finalApprove')}</button> <button data-aksi="terbitkan" data-id="${p.id}">${t('issue')}</button></details>` : ''}</div>`).join('') || `<p>${t('noApps')}</p>`;
}
function panduanPublik() {
  return `<section class="kartu"><h3>${t('how')}</h3><ol><li>${t('step1')}</li><li>${t('step2')}</li><li>${t('step3')}</li><li>${t('step4')}</li><li>${t('step5')}</li></ol>
  <details><summary><b>${t('uploadHelp')}</b></summary><p>${t('uploadText')}</p></details></section>`;
}
function tampil() {
  const admin = data.peran === 'admin';
  const tabs = admin ? ['Permohonan', 'Penduduk', 'Layanan'] : ['Permohonan', 'Keluarga', 'Layanan'];
  const hitung = s => data.permohonan.filter(p => p.status === s).length;
  $('#isi').innerHTML = `${panelWaktuCuaca()}<h1>${t('hello')}, ${esc(data.nama)}</h1>
  ${admin ? `<p>${data.permohonan.length} ${t('applications')}: ${hitung('SELESAI')} ${t('finished')}, ${hitung('DIAJUKAN')} ${t('submitted')}, ${hitung('PERLU_PERBAIKAN')} ${t('correction')}.</p>` : panduanPublik()}
  <nav>${tabs.map(x => `<button data-t="${x}" class="${x === tab ? 'aktif' : ''}">${x==='Permohonan'?t('applications'):x==='Penduduk'?t('residents'):x==='Keluarga'?t('family'):t('services')}</button>`).join('')}</nav><div id="konten"></div>`;
  aktifkanInfo();
  document.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { tab = b.dataset.t; cari = ''; tampil(); });
  const k = $('#konten');
  if (tab === 'Layanan') k.innerHTML = data.layanan.map(l => `<div class="kartu"><b>${esc(l.nama)}</b><div>${esc(l.deskripsi)}. ${t('estimate')}: ${esc(l.hari)} ${bahasa==='id'?'hari':'days'}.</div><div class="redup">${t('requirements')}: ${esc(l.syarat.join(', ') || '-')}</div></div>`).join('');
  else if (tab === 'Keluarga') k.innerHTML = `<div class="kartu">${Object.entries(data.profil).map(([a,b]) => `<div><span class="redup">${esc(a)}:</span> ${esc(b)}</div>`).join('')}</div>` + tabel([t('name'),t('relation'),t('status')], data.keluarga.map(a => `<tr><td>${esc(a.nama)}</td><td>${rapi(a.hubungan)}</td><td>${rapi(a.status)}</td></tr>`));
  else {
    k.innerHTML = `${admin ? `<label>${t('search')}<input id="cari" type="search"></label>` : ''}<div id="hasil">${daftar()}</div>`;
    const pasang = () => {
      document.querySelectorAll('[data-aksi]').forEach(b => b.onclick = async () => { try { await muat({ ...b.dataset }); } catch (x) { alert(x.message); } });
      document.querySelectorAll('select[data-id]').forEach(s => s.onchange = async () => { try { await muat({ aksi:'ubah-status', id:s.dataset.id, status:s.value }); } catch (x) { alert(x.message); if (data) tampil(); } });
    };
    if (admin) $('#cari').oninput = e => { cari = e.target.value.toLowerCase(); $('#hasil').innerHTML = daftar(); pasang(); };
    pasang();
  }
}
token ? muat().catch(e => { token = null; login(e.message); }) : login();
