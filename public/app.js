/* Dispendukcapil — frontend final yang mengikuti DFD dan 15 tabel proyek */
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '-').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const human = v => esc(String(v ?? '-').replaceAll('_',' '));
let data = null, peran = 'publik', token = sessionStorage.getItem('token') || '', tab = 'Ringkasan', cari = '';

function tema(t) {
  document.documentElement.dataset.tema = t;
  localStorage.setItem('tema', t);
  const b = $('#tema'); if (b) b.textContent = t === 'gelap' ? 'Mode terang' : 'Mode gelap';
}
tema(localStorage.getItem('tema') || 'terang');
$('#tema').onclick = () => tema(document.documentElement.dataset.tema === 'gelap' ? 'terang' : 'gelap');
$('#keluar').onclick = keluar;

async function api(body = {}) {
  const r = await fetch('/api', { method:'POST', headers:{'Content-Type':'application/json', ...(token ? {authorization:'Bearer '+token} : {})}, body:JSON.stringify(body) });
  const j = await r.json().catch(() => ({error:'Server tidak merespons. Periksa koneksi atau konfigurasi Netlify.'}));
  if (!r.ok) throw new Error(j.error || 'Permintaan gagal.');
  return j;
}
function keluar() { token=''; data=null; sessionStorage.removeItem('token'); tab='Ringkasan'; peran='publik'; login(); }
function login(pesan='') {
  document.body.classList.add('halaman-login');
  $('#keluar').hidden = true; $('#tema').hidden = true;
  const publik = peran === 'publik';
  $('#isi').innerHTML = `
    <section class="login-layout">
      <div class="login-intro">
        <span class="eyebrow">PELAYANAN ADMINISTRASI KEPENDUDUKAN</span>
        <h1>Layanan<br>Dispendukcapil</h1>
        <p>Pengajuan layanan, pemeriksaan persyaratan, verifikasi, dan penerbitan dokumen dalam satu sistem.</p>
        <div class="login-points"><span>01 · Data kependudukan</span><span>02 · Pengajuan &amp; berkas</span><span>03 · Verifikasi</span><span>04 · Dokumen terbit</span></div>
      </div>
      <div class="kartu login-card">
        <div class="switch-login">
          <button type="button" data-peran="publik" class="${publik?'aktif':''}">Penduduk</button>
          <button type="button" data-peran="admin" class="${!publik?'aktif':''}">Petugas</button>
        </div>
        <h2>${publik?'Masuk sebagai penduduk':'Masuk petugas'}</h2>
        <form id="form-login">
          ${publik ? `<label>Nama lengkap<input name="nama" type="text" autocomplete="name" placeholder="Masukkan nama lengkap" required></label><label>NIK<input name="nik" inputmode="numeric" maxlength="16" minlength="16" pattern="[0-9]{16}" placeholder="Masukkan 16 digit NIK" required></label>` : `<label>Email petugas<input name="email" type="email" autocomplete="username" placeholder="nama@dispendukcapil.example" required></label><label>Kata sandi<input name="sandi" type="password" autocomplete="current-password" required></label>`}
          <button class="utama lebar" type="submit">Masuk</button>
          <p class="pesan" role="alert">${esc(pesan || (publik?'Gunakan nama dan NIK yang terdaftar pada data proyek.':'Gunakan akun petugas yang telah disediakan untuk proyek.'))}</p>
        </form>
      </div>
    </section>`;
  document.querySelectorAll('[data-peran]').forEach(b => b.onclick = () => { peran=b.dataset.peran; login(); });
  $('#form-login').onsubmit = async e => {
    e.preventDefault(); const tombol=e.submitter; tombol.disabled=true; tombol.textContent='Memeriksa…';
    try {
      const hasil=await api({aksi:'masuk-'+peran,...Object.fromEntries(new FormData(e.target))});
      token=hasil.token; sessionStorage.setItem('token',token); await muat();
    } catch(err) { login(err.message); }
  };
}
async function muat(aksi={}) { data=await api(aksi); document.body.classList.remove('halaman-login'); $('#keluar').hidden=false; $('#tema').hidden=false; tampil(); }
const badge = s => `<span class="status status-${String(s||'').toLowerCase()}">${human(s)}</span>`;
const tabel = (head, rows) => `<div class="table-wrap"><table><thead><tr>${head.map(x=>`<th>${x}</th>`).join('')}</tr></thead><tbody>${rows || `<tr><td colspan="${head.length}" class="muted">Belum ada data.</td></tr>`}</tbody></table></div>`;
const stat = (label,note,value) => `<article class="stat-card"><span>${label}</span><strong>${value}</strong><small>${note}</small></article>`;
function ringkasan() {
 const admin=data.peran==='admin', ps=data.permohonan||[], selesai=ps.filter(p=>p.status==='SELESAI').length, tunggu=ps.filter(p=>['DIAJUKAN','MENUNGGU_VERIFIKASI','DIPROSES'].includes(p.status)).length;
 return `<div class="page-head"><div><span class="eyebrow">DASHBOARD</span><h1>Selamat datang, ${esc(data.nama)}</h1><p>${admin?'Ringkasan pengelolaan layanan administrasi kependudukan.':'Pantau pengajuan dan informasi administrasi kependudukan Anda.'}</p></div></div>
 ${!admin?`<div class="kartu"><h2>Informasi pribadi penduduk</h2><div class="profile-grid">${Object.entries(data.profil||{}).map(([k,v])=>`<div><small>${esc(k)}</small><strong>${esc(v)}</strong></div>`).join('')}</div></div>`:''}
 <div class="grid-stats">${admin?stat('Total permohonan','Seluruh data',ps.length)+stat('Menunggu proses','Perlu ditindaklanjuti',tunggu)+stat('Selesai','Dokumen telah diproses',selesai)+stat('Data penduduk','Terdaftar',data.penduduk?.length||0):stat('Permohonan saya','Total pengajuan',ps.length)+stat('Dalam proses','Sedang ditangani',tunggu)+stat('Selesai','Telah selesai',selesai)+stat('Jenis layanan','Tersedia',data.layanan.length)}</div>
 <div class="kartu"><h2>Alur pelayanan</h2><div class="step-flow"><span>1. Pengajuan</span><b>→</b><span>2. Pemeriksaan berkas</span><b>→</b><span>3. Verifikasi</span><b>→</b><span>4. Dokumen terbit</span></div><p class="muted">Setiap perubahan status dicatat dalam riwayat permohonan. Dokumen hanya dapat diterbitkan setelah persyaratan lengkap dan verifikasi final disetujui.</p></div>
 ${admin?`<div class="kartu"><h2>Rata-rata penyelesaian per petugas</h2><p class="muted">Dihitung dari permohonan berstatus selesai yang memiliki tanggal mulai, tanggal selesai, dan petugas penanggung jawab.</p>${tabel(['Petugas verifikator','Permohonan selesai','Rata-rata durasi'],(data.statistik_petugas||[]).map(t=>`<tr><td>${esc(t.nama)}</td><td>${esc(t.jumlah)}</td><td>${t.rata_rata===null?'Belum ada data':esc(t.rata_rata)+' hari'}</td></tr>`).join(''))}</div>`:''}
 <div class="kartu"><div class="card-top"><h2>Permohonan terbaru</h2><button type="button" data-tab="Permohonan">Lihat semua</button></div>${permohonanCards(ps.slice(0,4),admin)}</div>`;
}
function permohonanCards(rows, admin) {
 if(!rows.length) return '<p class="muted">Belum ada permohonan.</p>';
 return rows.map(p=>`<article class="subsection"><div class="card-top"><div><h3>${esc(p.layanan)}</h3><small>${esc(p.nomor)} · ${esc(p.pemohon||'Anda')}</small></div>${badge(p.status)}</div><p class="meta">Tanggal pengajuan: ${esc((p.tanggal||'').slice(0,10))}</p>${admin?`<div class="meta"><strong>Wilayah asal:</strong> ${esc(p.wilayah_asal||'-')}<br><strong>Petugas penanggung jawab:</strong> ${esc(p.petugas||'Belum ditugaskan')}<br><strong>Mulai diproses:</strong> ${esc(p.tanggal_mulai||'Belum mulai')}<br><strong>Selesai diproses:</strong> ${esc(p.tanggal_selesai||'Belum selesai')}<br><strong>Durasi:</strong> ${p.durasi_hari===null||p.durasi_hari===undefined?'Belum tersedia':esc(p.durasi_hari)+' hari'}</div>`:''}${p.perpindahan?`<div class="notice"><strong>Informasi perpindahan</strong><br>Wilayah asal: ${esc(p.perpindahan.asal)}<br>Wilayah tujuan: ${esc(p.perpindahan.tujuan)}${p.perpindahan.alamat_tujuan?`<br>Alamat tujuan: ${esc(p.perpindahan.alamat_tujuan)}`:''}</div>`:''}<details><summary>Riwayat, berkas, dan dokumen</summary><h4>Riwayat status</h4>${(p.riwayat||[]).map(r=>`<div class="history-row">${badge(r.status)} <small>${esc(r.waktu||'')}</small><p>${esc(r.keterangan||'')}</p></div>`).join('')||'<p class="muted">Belum ada riwayat.</p>'}<h4>Berkas persyaratan</h4>${(p.berkas||[]).map(b=>`<div class="requirement-row"><span>${esc(b.nama)} ${b.catatan?`<small>${esc(b.catatan)}</small>`:''}</span>${badge(b.status)}</div>`).join('')||'<p class="muted">Belum ada berkas yang diunggah.</p>'}<h4>Dokumen terbit</h4>${(p.dokumen||[]).map(d=>`<div>${esc(d)}</div>`).join('')||'<p class="muted">Belum ada dokumen terbit.</p>'}</details>${!admin && p.status!=='SELESAI' && p.status!=='DITOLAK'?`<details><summary>Unggah / perbaiki berkas persyaratan</summary>${(p.persyaratan||[]).map(r=>`<div class="file-field"><strong>${esc(r.nama)} ${r.wajib?'<span class="wajib">WAJIB</span>':'<small>(opsional)</small>'}</strong><small>Format: ${esc(r.format)} · Status: ${r.unggahan?human(r.unggahan.status):'Belum diunggah'}</small>${r.unggahan?.catatan?`<small>Catatan petugas: ${esc(r.unggahan.catatan)}</small>`:''}<form data-upload-form data-id="${p.id}" data-berkas-id="${r.berkas_id}"><input type="file" name="file" accept=".pdf,.jpg,.jpeg,.png" required><button class="utama">${r.unggahan?'Unggah versi perbaikan':'Unggah berkas'}</button></form></div>`).join('')||'<p class="muted">Tidak ada persyaratan.</p>'}<small>Batas ukuran setiap file 2 MB. File disimpan pada penyimpanan berkas proyek.</small></details>`:''}${admin?`<div class="button-row"><label>Ubah status<select data-status-id="${p.id}">${data.pilihan.map(s=>`<option value="${s}" ${s===p.status?'selected':''}>${human(s)}</option>`).join('')}</select></label></div><details><summary>Tindakan petugas</summary>${(p.berkas||[]).map(b=>`<div class="requirement-row"><span>${esc(b.nama)} · ${human(b.status)}<small>${esc(b.nama_file||'')}</small></span><span>${b.dapat_diunduh?`<button data-download="${b.id}">Lihat file</button>`:'<small>File contoh tidak disertakan</small>'} <button data-action="periksa" data-id="${p.id}" data-berkas="${b.id}">Periksa berkas</button></span></div>`).join('')}<div class="button-row"><button data-action="verifikasi-final" data-id="${p.id}">Verifikasi final</button><button data-action="terbitkan" data-id="${p.id}">Terbitkan dokumen</button></div></details>`:''}</article>`).join('');
}
function layananView() { return `<div class="page-head"><div><span class="eyebrow">KATALOG PELAYANAN</span><h1>Jenis layanan</h1><p>Daftar layanan dan persyaratan sesuai basis data proyek.</p></div></div><div class="split-grid">${data.layanan.map(l=>`<article class="kartu service-card"><h3>${esc(l.nama)}</h3><p>${esc(l.deskripsi||'')}</p><small>Estimasi: ${esc(l.hari)} hari</small><details><summary>Lihat persyaratan</summary><ul>${(l.syarat||[]).map(s=>`<li>${esc(s)}</li>`).join('')||'<li>Belum ditentukan</li>'}</ul></details></article>`).join('')}</div>`; }
function pendudukView() { const rows=(data.penduduk||[]).filter(w=>`${w.nik} ${w.nama} ${w.kk} ${w.alamat} ${w.wilayah||''}`.toLowerCase().includes(cari)).map(w=>`<tr><td>${esc(w.nik)}</td><td>${esc(w.nama)}</td><td>${esc(w.kk)}</td><td>${esc(w.alamat)}</td><td>${esc(w.wilayah||'Wilayah belum tercatat')}</td><td>${badge(w.status)}</td></tr>`).join(''); return `<div class="page-head"><div><span class="eyebrow">DATA KEPENDUDUKAN</span><h1>Data penduduk</h1><p>Data penduduk, Kartu Keluarga, dan wilayah sesuai database proyek.</p></div></div><div class="kartu"><label>Cari penduduk<input id="cari" type="search" value="${esc(cari)}" placeholder="Cari NIK, nama, nomor KK, wilayah…"></label>${tabel(['NIK','Nama lengkap','No. KK','Alamat','Wilayah asal','Status'],rows)}</div>`; }
function keluargaView() { return `<div class="page-head"><div><span class="eyebrow">DATA KELUARGA</span><h1>Profil dan keluarga</h1><p>Informasi kependudukan yang terhubung dengan Kartu Keluarga Anda.</p></div></div><div class="kartu"><div class="profile-grid">${Object.entries(data.profil||{}).map(([k,v])=>`<div><small>${esc(k)}</small><strong>${esc(v)}</strong></div>`).join('')}</div></div><div class="kartu"><h2>Anggota keluarga</h2>${tabel(['Nama','Hubungan','Status'],(data.keluarga||[]).map(a=>`<tr><td>${esc(a.nama)}</td><td>${human(a.hubungan)}</td><td>${badge(a.status)}</td></tr>`).join(''))}</div>`; }
function ajukanView() { return `<div class="page-head"><div><span class="eyebrow">PENGAJUAN LAYANAN</span><h1>Ajukan permohonan</h1><p>Pilih layanan yang dibutuhkan. Petugas akan memeriksa persyaratan dan memproses pengajuan.</p></div></div><form id="form-ajukan" class="kartu"><h2>Formulir pengajuan</h2><label>Jenis layanan<select name="layanan_id" required><option value="">Pilih layanan</option>${data.layanan.map(l=>`<option value="${l.id}">${esc(l.nama)}</option>`).join('')}</select></label><label>Keterangan<textarea name="keterangan" placeholder="Tambahkan keterangan pendukung (opsional)"></textarea></label><div class="notice">Setelah permohonan dibuat, nomor registrasi akan ditampilkan pada menu Permohonan. Pengunggahan berkas dapat dilakukan pada tahap pengembangan berikutnya.</div><button class="utama lebar">Kirim permohonan</button><p class="pesan" id="ajukan-pesan"></p></form>`; }
function tampil() {
 const admin=data.peran==='admin'; const tabs=admin?['Ringkasan','Permohonan','Penduduk','Layanan']:['Ringkasan','Permohonan','Ajukan layanan','Keluarga','Layanan'];
 if(!tabs.includes(tab)) tab='Ringkasan';
 $('#isi').innerHTML=`<div class="page-head"><div><span class="eyebrow">SISTEM INFORMASI ADMINISTRASI KEPENDUDUKAN</span><h1>${esc(data.nama)}</h1><p>${admin?'Panel petugas Dispendukcapil':'Portal layanan penduduk'}</p></div><span class="status">${admin?'PETUGAS':'PENDUDUK'}</span></div><nav class="main-nav">${tabs.map(t=>`<button data-tab="${t}" class="${t===tab?'aktif':''}">${t}</button>`).join('')}</nav><section id="konten">${tab==='Ringkasan'?ringkasan():tab==='Layanan'?layananView():tab==='Penduduk'?pendudukView():tab==='Keluarga'?keluargaView():tab==='Ajukan layanan'?ajukanView():`<div class="page-head"><div><span class="eyebrow">PELACAKAN</span><h1>Daftar permohonan</h1><p>Pantau status, riwayat, kelengkapan berkas, dan dokumen.</p></div></div><div class="kartu"><label>Cari permohonan<input id="cari" type="search" value="${esc(cari)}" placeholder="Nomor registrasi, nama, layanan, status…"></label>${permohonanCards((data.permohonan||[]).filter(p=>`${p.nomor} ${p.pemohon} ${p.layanan} ${p.status}`.toLowerCase().includes(cari)),admin)}</div>`}</section>`;
 document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{tab=b.dataset.tab;cari='';tampil();});
 const c=$('#cari'); if(c)c.oninput=()=>{cari=c.value.toLowerCase(); if(tab==='Penduduk') $('#konten').innerHTML=pendudukView(); else $('#konten').innerHTML=`<div class="kartu">${permohonanCards((data.permohonan||[]).filter(p=>`${p.nomor} ${p.pemohon} ${p.layanan} ${p.status}`.toLowerCase().includes(cari)),admin)}</div>`; bindActions(); const again=$('#cari'); if(again){again.value=cari;again.focus();again.setSelectionRange(cari.length,cari.length);again.oninput=c.oninput;}};
 const form=$('#form-ajukan'); if(form) form.onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;b.textContent='Mengirim…';try{const hasil=await api({aksi:'buat-permohonan',...Object.fromEntries(new FormData(form))});await muat();tab='Permohonan';tampil();alert('Permohonan berhasil dibuat dengan nomor registrasi '+hasil.nomor);}catch(x){$('#ajukan-pesan').textContent=x.message;b.disabled=false;b.textContent='Kirim permohonan';}};
 bindActions();
}
function bindActions(){
 document.querySelectorAll('[data-status-id]').forEach(s=>s.onchange=async()=>{try{await muat({aksi:'ubah-status',id:s.dataset.statusId,status:s.value});}catch(e){alert(e.message);}});
 document.querySelectorAll('[data-upload-form]').forEach(f=>f.onsubmit=async e=>{e.preventDefault();const file=f.querySelector('input[type=file]').files[0];if(!file)return;if(file.size>2_000_000){alert('Ukuran file maksimal 2 MB.');return;}const b=f.querySelector('button');b.disabled=true;b.textContent='Mengunggah…';try{const dataUrl=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(new Error('File tidak dapat dibaca.'));reader.readAsDataURL(file);});await api({aksi:'unggah-berkas',id:f.dataset.id,berkas_id:f.dataset.berkasId,nama_file:file.name,tipe:file.type,data_base64:dataUrl});await muat();}catch(err){alert(err.message);b.disabled=false;b.textContent='Unggah berkas';}});
 document.querySelectorAll('[data-download]').forEach(b=>b.onclick=async()=>{try{const f=await api({aksi:'ambil-berkas',berkas:b.dataset.download});const bytes=Uint8Array.from(atob(f.data_base64),c=>c.charCodeAt(0));const url=URL.createObjectURL(new Blob([bytes],{type:f.tipe}));const a=document.createElement('a');a.href=url;a.download=f.nama_file;a.target='_blank';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}catch(e){alert(e.message);}});
 document.querySelectorAll('[data-action]').forEach(b=>b.onclick=async()=>{try{if(b.dataset.action==='periksa'){const catatan=prompt('Catatan pemeriksaan (kosongkan jika berkas lengkap):','');if(catatan===null)return;const hasil=catatan.trim()?'PERLU PERBAIKAN':'LENGKAP';await muat({aksi:'periksa-berkas',id:b.dataset.id,berkas:b.dataset.berkas,hasil,catatan});}else await muat({aksi:b.dataset.action,id:b.dataset.id});}catch(e){alert(e.message);}});
}
if(token) muat().catch(e=>{token='';sessionStorage.removeItem('token');login(e.message);}); else login();
