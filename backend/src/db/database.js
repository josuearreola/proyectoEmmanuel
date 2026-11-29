/**
 * Capa de persistencia SQLite usando sql.js (WebAssembly puro, sin dependencias nativas).
 * Cada operación SQL se traza con OpenTelemetry (withDbSpan).
 */

const fs = require('fs');
const path = require('path');
const initSqlJs = require('sql.js');
const bcrypt = require('bcryptjs');
const { withDbSpan } = require('../telemetry/otel');
const { getCdmxIso } = require('../utils/time');

let SQL = null;
let db = null;
let currentDbPath = null;

function persistDatabase() {
  if (!db || !currentDbPath || currentDbPath === ':memory:') {
    return;
  }
  const dir = path.dirname(currentDbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const binary = db.export();
  fs.writeFileSync(currentDbPath, Buffer.from(binary));
}

async function initDatabase(dbPathOverride) {
  if (!SQL) {
    SQL = await initSqlJs();
  }

  currentDbPath = dbPathOverride || process.env.DB_PATH || path.join(__dirname, '../../data/database.sqlite');

  if (currentDbPath !== ':memory:' && fs.existsSync(currentDbPath)) {
    const fileBuffer = fs.readFileSync(currentDbPath);
    db = new SQL.Database(fileBuffer);
  } else {
    db = new SQL.Database();
  }

  withDbSpan('CREATE_TABLE', 'CREATE TABLE IF NOT EXISTS users (...)', () => {
    db.run(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'user',
        status TEXT NOT NULL DEFAULT 'active',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
  });

  // Seed de usuarios por defecto para facilitar pruebas y evaluación
  const countRes = db.exec('SELECT COUNT(*) as total FROM users');
  const total = countRes.length > 0 ? countRes[0].values[0][0] : 0;

  if (total === 0) {
    const now = getCdmxIso();
    const adminEmail = (process.env.ADMIN_EMAIL || 'admin@uteq.edu.mx').toLowerCase();
    const adminPassword = process.env.ADMIN_PASSWORD || 'Admin123!';
    const demoEmail = (process.env.DEMO_EMAIL || 'usuario@uteq.edu.mx').toLowerCase();
    const demoPassword = process.env.DEMO_PASSWORD || 'User123!';

    const adminHash = bcrypt.hashSync(adminPassword, 10);
    const demoHash = bcrypt.hashSync(demoPassword, 10);

    db.run(
      `INSERT INTO users (name, email, password_hash, role, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ['Administrador UTEQ', adminEmail, adminHash, 'admin', 'active', now, now]
    );
    db.run(
      `INSERT INTO users (name, email, password_hash, role, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ['Usuario Demo IDGS-16', demoEmail, demoHash, 'user', 'active', now, now]
    );
    persistDatabase();
  }

  return db;
}

function mapRows(execResult) {
  if (!execResult || execResult.length === 0) return [];
  const { columns, values } = execResult[0];
  return values.map((row) => {
    const obj = {};
    columns.forEach((col, i) => {
      obj[col] = row[i];
    });
    return obj;
  });
}

function sanitizeUser(user) {
  if (!user) return null;
  const { password_hash, ...safe } = user;
  return safe;
}

function findUserByEmail(email) {
  const sql = 'SELECT * FROM users WHERE LOWER(email) = LOWER(?) LIMIT 1';
  return withDbSpan('SELECT', sql, () => {
    const stmt = db.prepare(sql);
    stmt.bind([email]);
    let row = null;
    if (stmt.step()) {
      row = stmt.getAsObject();
    }
    stmt.free();
    return row;
  });
}

function findUserById(id) {
  const sql = 'SELECT * FROM users WHERE id = ? LIMIT 1';
  return withDbSpan('SELECT', sql, () => {
    const stmt = db.prepare(sql);
    stmt.bind([Number(id)]);
    let row = null;
    if (stmt.step()) {
      row = stmt.getAsObject();
    }
    stmt.free();
    return row;
  });
}

function listUsers(search = '') {
  if (search && search.trim()) {
    const term = `%${search.trim().toLowerCase()}%`;
    const sql =
      'SELECT id, name, email, role, status, created_at, updated_at FROM users WHERE LOWER(name) LIKE ? OR LOWER(email) LIKE ? OR LOWER(role) LIKE ? ORDER BY id ASC';
    return withDbSpan('SELECT', sql, () => {
      const stmt = db.prepare(sql);
      stmt.bind([term, term, term]);
      const rows = [];
      while (stmt.step()) {
        rows.push(stmt.getAsObject());
      }
      stmt.free();
      return rows;
    });
  }

  const sql = 'SELECT id, name, email, role, status, created_at, updated_at FROM users ORDER BY id ASC';
  return withDbSpan('SELECT', sql, () => mapRows(db.exec(sql)));
}

function createUser({ name, email, password, role = 'user', status = 'active' }) {
  const now = getCdmxIso();
  const passwordHash = bcrypt.hashSync(password, 10);
  const sql =
    'INSERT INTO users (name, email, password_hash, role, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)';

  return withDbSpan('INSERT', sql, () => {
    db.run(sql, [name.trim(), email.trim().toLowerCase(), passwordHash, role, status, now, now]);
    const idRes = db.exec('SELECT last_insert_rowid() AS id');
    const newId = idRes[0].values[0][0];
    persistDatabase();
    return sanitizeUser(findUserById(newId));
  });
}

function updateUser(id, { name, email, password, role, status }) {
  const existing = findUserById(id);
  if (!existing) return null;

  const updatedName = name !== undefined ? name.trim() : existing.name;
  const updatedEmail = email !== undefined ? email.trim().toLowerCase() : existing.email;
  const updatedRole = role !== undefined ? role : existing.role;
  const updatedStatus = status !== undefined ? status : existing.status;
  const updatedPasswordHash =
    password && password.trim().length > 0 ? bcrypt.hashSync(password, 10) : existing.password_hash;
  const now = getCdmxIso();

  const sql =
    'UPDATE users SET name = ?, email = ?, password_hash = ?, role = ?, status = ?, updated_at = ? WHERE id = ?';

  return withDbSpan('UPDATE', sql, () => {
    db.run(sql, [updatedName, updatedEmail, updatedPasswordHash, updatedRole, updatedStatus, now, Number(id)]);
    persistDatabase();
    return sanitizeUser(findUserById(id));
  });
}

function deleteUser(id) {
  const existing = findUserById(id);
  if (!existing) return false;

  const sql = 'DELETE FROM users WHERE id = ?';
  return withDbSpan('DELETE', sql, () => {
    db.run(sql, [Number(id)]);
    persistDatabase();
    return true;
  });
}

function closeDatabase() {
  if (db) {
    persistDatabase();
    db.close();
    db = null;
  }
}

module.exports = {
  initDatabase,
  closeDatabase,
  findUserByEmail,
  findUserById,
  listUsers,
  createUser,
  updateUser,
  deleteUser,
  sanitizeUser,
};
