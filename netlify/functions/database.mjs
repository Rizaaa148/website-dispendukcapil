import mysql from 'mysql2/promise';

const TABLES = [
  'berkas_syarat','detail_berkas_permohonan','dokumen_terbit','jenis_layanan',
  'kartu_keluarga','pencatatan_kelahiran','pencatatan_kematian','penduduk',
  'permohonan_layanan','perpindahan_penduduk','persyaratan_layanan',
  'petugas_verifikator','riwayat_status_permohonan','verifikasi_permohonan','wilayah'
];

let pool;
function getPool() {
  if (!process.env.DATABASE_URL) throw new Error('Environment Variable DATABASE_URL belum diatur di Netlify.');
  if (!pool) pool = mysql.createPool({
    uri: process.env.DATABASE_URL,
    ssl: {},
    waitForConnections: true,
    connectionLimit: 5,
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelay: 0,
    dateStrings: true,
    supportBigNumbers: true,
    bigNumberStrings: false
  });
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
