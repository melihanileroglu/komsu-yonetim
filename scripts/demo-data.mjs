// Node-only: writes the demo (built by demo-build.mjs, which also runs in the browser) into SQLite.
import { randomBytes, scryptSync } from 'node:crypto';
import { buildDemo, demoUsers, DEMO_PASSWORD } from './demo-build.mjs';
export { buildDemo, DEMO_PASSWORD } from './demo-build.mjs';

/** Writes the demo into an open database, replacing all existing records, users and sessions. */
export function writeDemo(db, adminEmail = 'admin@komsu.local') {
  const { records, residents } = buildDemo();
  db.exec('DELETE FROM records; DELETE FROM users; DELETE FROM sessions;');
  db.prepare("INSERT OR REPLACE INTO settings VALUES('siteName','Komşu Yönetim')").run();
  const insert = db.prepare('INSERT INTO records(kind,data) VALUES(?,?)');
  db.exec('BEGIN');
  // Sites and suppliers first: other records refer to them as '#index' / '@key' until their ids exist.
  const ids = {};
  for (const kind of ['sites', 'suppliers']) for (const { ref, ...row } of records[kind]) ids[ref] = String(insert.run(kind, JSON.stringify(row)).lastInsertRowid);
  const resolve = row => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, (k === 'site' || k === 'supplier') && ids[v] ? ids[v] : v]));
  for (const [kind, rows] of Object.entries(records)) if (!['sites', 'suppliers'].includes(kind)) for (const row of rows) insert.run(kind, JSON.stringify(resolve(row)));
  const addUser = db.prepare('INSERT INTO users(email,hash,salt,name,role,unit,buildings,phone) VALUES(?,?,?,?,?,?,?,?)');
  const accounts = [];
  for (const u of demoUsers(residents, adminEmail)) {
    const salt = randomBytes(16).toString('hex');
    addUser.run(u.email, scryptSync(DEMO_PASSWORD, salt, 64).toString('hex'), salt, u.name, u.role, u.unit, u.buildings, u.phone || null);
    accounts.push({ email: u.email, role: u.role === 'manager' ? 'Bina yön.' : u.label, unit: u.role === 'admin' ? 'Tümü' : u.unit || u.buildings.split(',')[0], profile: u.note });
  }
  db.exec('COMMIT');
  return { accounts, counts: Object.fromEntries(Object.entries(records).map(([k, v]) => [k, v.length])) };
}
