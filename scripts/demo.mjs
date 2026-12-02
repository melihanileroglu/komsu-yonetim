// Demo sunucusu: gerçek verilere dokunmadan, ayrı bir veritabanında (data-demo/) kurgusal site verisiyle açılır.
// Her çalıştırmada demo verisi baştan oluşturulur.  Kullanım: npm run demo  →  http://127.0.0.1:3003
import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { writeDemo, DEMO_PASSWORD } from './demo-data.mjs';
const root = path.resolve(import.meta.dirname, '..');
const dir = path.join(root, 'data-demo');
rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
process.env.DATA_DIR = dir; process.env.NODE_ENV = 'test'; process.env.ADMIN_PASSWORD = DEMO_PASSWORD;
const log = console.log; console.log = () => {}; // sunucunun ilk kurulum mesajı demo hesaplarıyla karışmasın
const { server } = await import('../server/index.mjs');
console.log = log;
const db = new DatabaseSync(path.join(dir, 'komsu.sqlite'));
const { accounts, counts } = writeDemo(db);
const port = Number(process.env.PORT || 3003);
const host = process.env.HOST || '127.0.0.1'; // HOST=0.0.0.0: telefondaki uygulamadan da erişilir
server.listen(port, host, () => {
  console.log(`\nKomşu DEMO: http://127.0.0.1:${port}${host === '0.0.0.0' ? ' (ağdaki telefonlardan: http://<bilgisayarın IP adresi>:' + port + ')' : ''}`);
  console.log(`${counts.sites} yerleşke · ${counts.buildings} bina · ${counts.suppliers} tedarikçi · ${counts.units} daire · ${counts.transactions} muhasebe kaydı (tüm veriler kurgusaldır)\n`);
  console.log('Tüm demo hesaplarının şifresi: ' + DEMO_PASSWORD);
  for (const a of accounts) console.log(`  ${a.role.padEnd(15)} ${a.email.padEnd(32)} ${a.unit.padEnd(7)} ${a.profile}`);
  console.log('\nDurdurmak için Ctrl+C.');
});
const stop = () => server.close(() => { db.close(); process.exit(0); });
process.on('SIGINT', stop); process.on('SIGTERM', stop);
