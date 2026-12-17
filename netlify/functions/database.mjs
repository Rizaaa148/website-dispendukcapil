import mysql from 'mysql2/promise';

const TABLES = [
  'berkas_syarat','detail_berkas_permohonan','dokumen_terbit','jenis_layanan',
  'kartu_keluarga','pencatatan_kelahiran','pencatatan_kematian','penduduk',
  'permohonan_layanan','perpindahan_penduduk','persyaratan_layanan',
  'petugas_verifikator','riwayat_status_permohonan','verifikasi_permohonan','wilayah'
];

let pool;
function getPool() {
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error('Environment Variable DATABASE_URL belum diatur di Netlify.');
  if (!pool) {
    let url;
    try { url = new URL(raw); }
    catch { throw new Error('DATABASE_URL tidak valid. Gunakan format mysql://USER:PASSWORD@HOST:PORT/DATABASE.'); }
    if (!['mysql:', 'mariadb:'].includes(url.protocol)) {
      throw new Error('DATABASE_URL harus menggunakan protokol mysql://.');
    }
    // mysql2 tidak mengenali opsi URL `ssl-mode`; ubah menjadi opsi TLS driver.
    const sslMode = (url.searchParams.get('ssl-mode') || url.searchParams.get('sslMode') || '').toUpperCase();
    url.searchParams.delete('ssl-mode');
    url.searchParams.delete('sslMode');
    const sslFlag = (url.searchParams.get('ssl') || '').toLowerCase();
    url.searchParams.delete('ssl');
    const sslRequired = ['REQUIRED', 'VERIFY_CA', 'VERIFY_IDENTITY'].includes(sslMode) || ['1','true','required'].includes(sslFlag);
    const sslDisabled = ['DISABLED','DISABLE','0','false','disabled'].includes(sslMode || sslFlag);
    const config = {
      host: url.hostname,
      port: Number(url.port || 3306),
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      database: decodeURIComponent(url.pathname.replace(/^\//, '')),
      waitForConnections: true,
      connectionLimit: 5,
      queueLimit: 0,
      enableKeepAlive: true,
      keepAliveInitialDelay: 0,
      dateStrings: true,
      supportBigNumbers: true,
      bigNumberStrings: false,
      ...(sslRequired ? { ssl: { rejectUnauthorized: true } } : {}),
      ...(sslDisabled ? { ssl: false } : {})
    };
    if (!config.host || !config.user || !config.database) {
      throw new Error('DATABASE_URL belum memuat host, username, dan nama database yang lengkap.');
    }
    pool = mysql.createPool(config);
  }
  return pool;
}

export async function loadDatabase() {
  const db = {};
  const conn = await getPool().getConnection();
  try {
    for (const table of TABLES) {
      const [rows] = await conn.query(`SELECT * FROM \`${table}\``);
      db[table] = rows;
    }
  } finally { conn.release(); }
  return db;
}

const stable = value => JSON.stringify(value, Object.keys(value || {}).sort());
const rowKey = (row, key) => String(row[key]);

export async function saveDatabase(before, after) {
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    for (const table of TABLES) {
      const [columns] = await conn.query(`SHOW COLUMNS FROM \`${table}\``);
      const names = columns.map(c => c.Field);
      const primary = columns.filter(c => c.Key === 'PRI').map(c => c.Field);
      if (!primary.length) throw new Error(`Tabel ${table} tidak memiliki primary key.`);
      const oldRows = before[table] || [];
      const newRows = after[table] || [];
      const oldMap = new Map(oldRows.map(r => [primary.map(k => rowKey(r,k)).join('|'), r]));
      for (const row of newRows) {
        const key = primary.map(k => rowKey(row,k)).join('|');
        const old = oldMap.get(key);
        if (old && JSON.stringify(old) === JSON.stringify(row)) continue;
        const fields = names.filter(n => Object.prototype.hasOwnProperty.call(row,n));
        if (!fields.length) continue;
        const quoted = fields.map(n => `\`${n}\``).join(',');
        const placeholders = fields.map(() => '?').join(',');
        const updates = fields.filter(n => !primary.includes(n)).map(n => `\`${n}\`=VALUES(\`${n}\`)`).join(',');
        const sql = `INSERT INTO \`${table}\` (${quoted}) VALUES (${placeholders})${updates ? ` ON DUPLICATE KEY UPDATE ${updates}` : ' ON DUPLICATE KEY UPDATE ' + primary.map(n=>`\`${n}\`=VALUES(\`${n}\`)`).join(',')}`;
        await conn.execute(sql, fields.map(n => row[n] === undefined ? null : row[n]));
      }
    }
    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally { conn.release(); }
}

export async function testDatabaseConnection() {
  const [rows] = await getPool().query('SELECT DATABASE() AS database_name, NOW() AS server_time');
  return rows[0];
}
