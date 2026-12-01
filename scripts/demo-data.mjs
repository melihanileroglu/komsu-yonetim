// Kurgusal demo verisi: 3 bina, 108 daire ve farklı ödeme alışkanlıkları.
// Tüm kişiler, telefonlar ve tutarlar uydurmadır. Aynı tarihte her çalıştırmada aynı veri üretilir.
import { randomBytes, scryptSync } from 'node:crypto';

export const DEMO_PASSWORD = 'Demo-komsu-2026';

const FIRST = ['Ayşe', 'Mehmet', 'Fatma', 'Ahmet', 'Zeynep', 'Mustafa', 'Elif', 'Ali', 'Emine', 'Hüseyin', 'Merve', 'Hasan', 'Esra', 'İbrahim', 'Büşra', 'Murat', 'Selin', 'Burak', 'Derya', 'Emre', 'Gizem', 'Kemal', 'Hande', 'Serkan', 'Nur', 'Oğuz', 'Ceren', 'Tolga', 'Pınar', 'Volkan', 'Ebru', 'Cem', 'Sevgi', 'Kaan', 'Damla', 'Onur', 'Melis', 'Barış', 'İrem', 'Gökhan'];
const LAST = ['Yılmaz', 'Kaya', 'Demir', 'Şahin', 'Çelik', 'Yıldız', 'Yıldırım', 'Öztürk', 'Aydın', 'Özdemir', 'Arslan', 'Doğan', 'Kılıç', 'Aslan', 'Çetin', 'Kara', 'Koç', 'Kurt', 'Özkan', 'Şimşek', 'Polat', 'Erdoğan', 'Güneş', 'Aksoy', 'Tekin', 'Bulut', 'Korkmaz', 'Ateş', 'Karaca', 'Uçar'];

// Deterministic pseudo random numbers (mulberry32) so the demo is reproducible.
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

const BUILDINGS = [
  { name: 'A Blok', code: 'A', floors: 9, perFloor: 4, dues: 2000, toleranceDays: 15, enforcementDays: 90, interestRate: 5, interestPeriod: 'Aylık' },
  { name: 'B Blok', code: 'B', floors: 8, perFloor: 4, dues: 2500, toleranceDays: 10, enforcementDays: 60, interestRate: 0.15, interestPeriod: 'Günlük' },
  { name: 'C Blok', code: 'C', floors: 10, perFloor: 4, dues: 1750, toleranceDays: 30, enforcementDays: 120, interestRate: 48, interestPeriod: 'Yıllık' },
];

// Ödeme profilleri ve yaklaşık oranları.
//  duzenli  : her ay vaktinde öder
//  gec      : geç ama tolerans süresi içinde öder
//  avans    : aidattan fazla yatırmış (avans bakiyesi)
//  kismi    : son iki ay kısmi ödeme yapmış
//  tolerans : yalnızca Kasım'ı ödememiş (21 gün gecikme)
//  ihtar    : Eylül'den beri ödememiş (yaklaşık 80 gün)
//  icra     : Haziran'dan beri ödememiş (150+ gün)
const PROFILES = [['duzenli', 0.5], ['gec', 0.1], ['avans', 0.08], ['kismi', 0.07], ['tolerans', 0.09], ['ihtar', 0.09], ['icra', 0.07]];

const pad = n => String(n).padStart(2, '0');
const monthName = m => ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'][m - 1];

export function buildDemo(today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' })) {
  const rand = rng(20261201);
  const pick = list => list[Math.floor(rand() * list.length)];
  const year = +today.slice(0, 4), currentMonth = +today.slice(5, 7);
  // The last 12 periods up to and including the current month.
  const periods = Array.from({ length: 12 }, (_, i) => { const d = new Date(Date.UTC(year, currentMonth - 12 + i, 1)); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1 }; })
    .map(({ y, m }) => ({ period: `${y}-${pad(m)}`, label: `${monthName(m)} ${y}`, start: `${y}-${pad(m)}-01`, due: `${y}-${pad(m)}-10`, y, m }));
  const past = p => p.start <= today;
  const dayOf = (p, d) => `${p.y}-${pad(p.m)}-${pad(Math.min(d, 28))}`;
  const before = (a, b) => (a <= b ? a : b);

  const records = { buildings: [], units: [], transactions: [], requests: [], announcements: [], staff: [], assets: [] };
  const residents = [];
  const used = new Set();
  const personName = () => { let n; do { n = pick(FIRST) + ' ' + pick(LAST); } while (used.has(n)); used.add(n); return n; };
  const profileFor = () => { let r = rand(); for (const [p, w] of PROFILES) { if ((r -= w) < 0) return p; } return 'duzenli'; };

  for (const b of BUILDINGS) {
    const { floors, perFloor, dues, ...building } = b;
    records.buildings.push(building);
    for (let i = 1; i <= floors * perFloor; i++) {
      const unit = `${b.code}-${pad(i)}`;
      const big = i % perFloor === 0; // köşe daireler daha büyük, aidatı yüksek
      const amount = dues + (big ? 500 : 0);
      const name = personName();
      const profile = profileFor();
      records.units.push({ name, unit, building: b.code, type: rand() < 0.3 ? 'Kiracı' : 'Ev sahibi', phone: `0 5${30 + Math.floor(rand() * 20)} ${100 + Math.floor(rand() * 900)} ${pad(Math.floor(rand() * 100))} ${pad(Math.floor(rand() * 100))}`, dues: amount, legalStatus: 'Otomatik', profile });

      const unpaidFrom = profile === 'tolerans' ? 'last-past' : profile === 'ihtar' ? 'm-2' : profile === 'icra' ? 'm-5' : null;
      const dueList = periods.filter(past);
      const lastDue = dueList.filter(p => p.due < today);
      const missStart = unpaidFrom === 'last-past' ? lastDue.length - 1 : unpaidFrom === 'm-2' ? lastDue.length - 3 : unpaidFrom === 'm-5' ? lastDue.length - 6 : Infinity;

      dueList.forEach((p, idx) => {
        records.transactions.push({ title: `${p.label} aidatı`, unit, type: 'Borçlandırma', amount, date: p.start, period: p.period, dueDate: p.due, source: 'aidat' });
        const isCurrent = p.due >= today; // bu ayın vadesi henüz gelmedi
        const method = rand() < 0.75 ? 'Havale / EFT' : 'Nakit';
        if (idx >= missStart) {
          // icra profilinde bazıları arada bir kısmi ödeme yapmış
          if (profile === 'icra' && idx === missStart + 1 && rand() < 0.5) records.transactions.push({ title: `${p.label} kısmi ödeme`, unit, type: 'Tahsilat', amount: Math.round(amount * 0.3), date: dayOf(p, 20), period: p.period, method });
          return;
        }
        if (isCurrent) { if (profile === 'duzenli' && rand() < 0.35) records.transactions.push({ title: `${p.label} aidat ödemesi`, unit, type: 'Tahsilat', amount, date: before(dayOf(p, 1 + Math.floor(rand() * 5)), today), period: p.period, method }); return; }
        if (profile === 'avans') return; // avanslar aşağıda toplu yatırılır
        if (profile === 'kismi' && idx >= lastDue.length - 2) { records.transactions.push({ title: `${p.label} kısmi ödeme`, unit, type: 'Tahsilat', amount: Math.round(amount * (0.4 + rand() * 0.3) / 50) * 50, date: dayOf(p, 8), period: p.period, method }); return; }
        const late = profile === 'gec' ? 10 + Math.floor(rand() * Math.max(1, b.toleranceDays - 2)) : Math.floor(rand() * 9);
        const d = new Date(p.due + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - 8 + late);
        records.transactions.push({ title: `${p.label} aidat ödemesi`, unit, type: 'Tahsilat', amount, date: before(d.toISOString().slice(0, 10), today), period: p.period, method });
      });
      if (profile === 'avans') {
        // Yılın başında 6 aylık, yaz sonunda 7 aylık toplu ödeme: aidattan fazla yatırılmış, avans kalır.
        const first = dueList[0], mid = dueList[Math.min(6, dueList.length - 1)];
        records.transactions.push({ title: '6 aylık toplu aidat ödemesi', unit, type: 'Tahsilat', amount: amount * 6, date: dayOf(first, 5), method: 'Havale / EFT' });
        records.transactions.push({ title: 'Toplu aidat ödemesi (avans)', unit, type: 'Tahsilat', amount: amount * 7 + 500 * (1 + Math.floor(rand() * 4)), date: dayOf(mid, 5), method: 'Havale / EFT' });
      }
    }
  }

  // Elle belirlenen takip durumları: biri ödeme planına bağlandı (takip dışı), biri erken icraya verildi.
  const ihtarUnit = records.units.find(u => u.profile === 'ihtar' && u.building === 'C');
  if (ihtarUnit) ihtarUnit.legalStatus = 'İcra takibi';
  const icraUnit = records.units.find(u => u.profile === 'icra' && u.building === 'A');
  if (icraUnit) icraUnit.legalStatus = 'Takip dışı';
  const notes = { 'İcra takibi': 'Avukata devredildi', 'Takip dışı': 'Ödeme planı yapıldı' };
  // Demo sakin hesapları A Blok'tan seçilir (A Blok kurallarıyla profiller beklenen aşamaya düşer).
  for (const profile of ['duzenli', 'avans', 'ihtar', 'icra']) {
    for (const u of records.units.filter(u => u.building === 'A' && u.profile === profile && u.legalStatus === 'Otomatik').slice(0, 2)) residents.push({ name: u.name, unit: u.unit, profile });
  }
  for (const u of records.units) { if (notes[u.legalStatus]) u.note = notes[u.legalStatus]; delete u.profile; }

  // Ortak giderler
  // Site geneli giderler (building: '') ve her binanın kendi giderleri.
  const siteExpenses = [['Güvenlik hizmeti', 42000, 0], ['Bahçe bakımı', 4000, 2500], ['Temizlik personeli maaşı', 28000, 0]];
  const buildingExpenses = [['Ortak alan elektriği', 3000, 1200], ['Asansör bakımı', 2500, 0], ['Su (ortak alan)', 1200, 600]];
  for (const p of periods.filter(p => p.start <= today)) {
    for (const [title, base, spread] of siteExpenses) records.transactions.push({ title: `${title} · ${p.label}`, unit: 'Ortak alan', building: '', type: 'Gider', amount: base + Math.round(rand() * spread / 100) * 100, date: before(dayOf(p, 15), today) });
    for (const b of BUILDINGS) for (const [title, base, spread] of buildingExpenses) records.transactions.push({ title: `${b.name} ${title.toLocaleLowerCase('tr')} · ${p.label}`, unit: 'Ortak alan', building: b.code, type: 'Gider', amount: base + Math.round(rand() * spread / 100) * 100, date: before(dayOf(p, 16), today) });
  }
  records.transactions.push({ title: 'C Blok çatı izolasyon onarımı', unit: 'Ortak alan', building: 'C', type: 'Gider', amount: 85000, date: periods[7].start });
  records.transactions.push({ title: 'Jeneratör revizyonu', unit: 'Ortak alan', building: '', type: 'Gider', amount: 32000, date: periods[9].start });
  records.transactions.push({ title: 'B Blok hidrofor pompası değişimi', unit: 'Ortak alan', building: 'B', type: 'Gider', amount: 18500, date: periods[10].start });

  records.staff.push({ name: 'Ahmet Yıldız', title: 'Teknik personel', phone: '0 532 111 22 33', status: 'Aktif' }, { name: 'Fatma Şen', title: 'Temizlik görevlisi', phone: '0 533 222 33 44', status: 'Aktif' }, { name: 'Recep Kaya', title: 'Güvenlik görevlisi', phone: '0 534 333 44 55', status: 'Aktif' }, { name: 'Hülya Demir', title: 'Site sekreteri', phone: '0 535 444 55 66', status: 'Aktif' });
  records.assets.push({ name: 'A Blok asansörü', location: 'A Blok', building: 'A', date: dayOf(periods[11], 15), status: 'Bakım planlandı' }, { name: 'B Blok asansörü', location: 'B Blok', building: 'B', date: dayOf(periods[11], 18), status: 'Bakım planlandı' }, { name: 'C Blok asansörü', location: 'C Blok', building: 'C', date: dayOf(periods[11], 22), status: 'Bakım planlandı' }, { name: 'Jeneratör', location: 'Otopark', building: '', date: dayOf(periods[11], 28), status: 'Bakım planlandı' }, { name: 'Hidrofor', location: 'B Blok bodrum', building: 'B', date: dayOf(periods[11], 20), status: 'Bakım planlandı' });
  const last = periods[11], prev = periods[10];
  records.announcements.push({ title: `${last.label} aidat bilgilendirmesi`, description: `Değerli sakinlerimiz, ${last.label} aidatlarının son ödeme tarihi ${last.due.split('-').reverse().join('.')}’dur. Tolerans süresini aşan borçlara bina yönetim planındaki gecikme faizi uygulanır.`, date: last.start }, { title: 'Asansör bakımı', description: 'Tüm blokların asansör bakımı bu ay içinde yapılacaktır. Bakım saatlerinde asansörler kısa süreli kullanılamayacaktır.', date: prev.start }, { title: 'C Blok çatı onarımı tamamlandı', description: 'C Blok çatı izolasyon çalışması tamamlanmıştır. Anlayışınız için teşekkür ederiz.', date: dayOf(prev, 5), building: 'C' }, { title: 'B Blok su kesintisi', description: 'Hidrofor pompası değişimi nedeniyle B Blokta yarın 10.00–14.00 arasında su kesintisi olacaktır.', date: dayOf(last, 1), building: 'B' }, { title: 'Olağan genel kurul toplantısı', description: 'Yıllık olağan genel kurul toplantımız sosyal tesiste yapılacaktır. Katılımınızı rica ederiz.', date: dayOf(prev, 20) });
  const reqs = [['Asansör arızası', 'Asansör 5. katta takılıyor, kapı geç kapanıyor.', 'Teknik bakım', 'Yüksek', 'Yeni'], ['Otopark aydınlatması', 'Otoparkın giriş tarafındaki lambalar yanmıyor.', 'Elektrik', 'Normal', 'İşlemde'], ['Merdiven temizliği', 'Kat merdivenleri bu hafta silinmedi.', 'Temizlik', 'Düşük', 'Çözüldü'], ['Su kaçağı', 'Bodrumdaki depo odasında su sızıntısı var.', 'Teknik bakım', 'Yüksek', 'İşlemde'], ['Bahçe kapısı', 'Bahçe kapısının kilidi zor açılıyor.', 'Güvenlik', 'Normal', 'Yeni'], ['Çöp konteyneri', 'C Blok önündeki konteyner yetersiz kalıyor.', 'Temizlik', 'Normal', 'Yeni'], ['Kamera kaydı', 'Otopark kamerasının kayıt yapıp yapmadığı kontrol edilsin.', 'Güvenlik', 'Normal', 'Çözüldü'], ['Kalorifer sesi', 'Kalorifer borularından gece ses geliyor.', 'Teknik bakım', 'Düşük', 'Yeni']];
  reqs.forEach(([title, description, category, priority, status], i) => records.requests.push({ title, description, category, priority, status, unit: records.units[(i * 13) % records.units.length].unit, assignee: status === 'Yeni' ? 'Atanmadı' : pick(['Ahmet Yıldız', 'Fatma Şen', 'Recep Kaya']), date: dayOf(i < 5 ? last : prev, 1 + i * 3) }));

  return { records, residents };
}

/** Writes the demo into an open database, replacing all existing records, users and sessions. */
export function writeDemo(db, adminEmail = 'admin@komsu.local') {
  const { records, residents } = buildDemo();
  db.exec('DELETE FROM records; DELETE FROM users; DELETE FROM sessions;');
  db.prepare("INSERT OR REPLACE INTO settings VALUES('siteName','Güneş Evleri Sitesi')").run();
  const insert = db.prepare('INSERT INTO records(kind,data) VALUES(?,?)');
  db.exec('BEGIN');
  for (const [kind, rows] of Object.entries(records)) for (const row of rows) insert.run(kind, JSON.stringify(row));
  const addUser = db.prepare('INSERT INTO users(email,hash,salt,name,role,unit,buildings) VALUES(?,?,?,?,?,?,?)');
  const user = (email, name, role, unit, buildings = '') => { const salt = randomBytes(16).toString('hex'); addUser.run(email, scryptSync(DEMO_PASSWORD, salt, 64).toString('hex'), salt, name, role, unit, buildings); };
  user(adminEmail, 'Melih Yılmaz', 'admin', '');
  const accounts = [{ email: adminEmail, role: 'Genel yönetici', unit: 'Tümü', profile: 'tüm site' }];
  for (const [email, name, code] of [['yonetici.a@komsu.local', 'Canan Aydın', 'A'], ['yonetici.b@komsu.local', 'Tarık Özkan', 'B'], ['yonetici.c@komsu.local', 'Sibel Korkmaz', 'C']]) {
    user(email, name, 'manager', '', code);
    accounts.push({ email, role: 'Bina yön.', unit: code + ' Blok', profile: 'yalnızca ' + code + ' Blok' });
  }
  const labels = { duzenli: 'düzenli ödüyor', ihtar: 'ihtar aşamasında', icra: 'icra takibinde', avans: 'avans ödemiş' };
  const counters = {};
  for (const r of residents) {
    counters[r.profile] = (counters[r.profile] || 0) + 1;
    const email = `sakin.${r.profile}${counters[r.profile]}@komsu.local`;
    user(email, r.name, 'resident', r.unit);
    accounts.push({ email, role: 'Sakin', unit: r.unit, profile: labels[r.profile] });
  }
  db.exec('COMMIT');
  return { accounts, counts: Object.fromEntries(Object.entries(records).map(([k, v]) => [k, v.length])) };
}
