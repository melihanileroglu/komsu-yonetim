// Kurgusal demo verisi: 3 yerleşke (2 site + 1 apartman), 6 bina, 172 daire, tedarikçiler ve
// farklı ödeme alışkanlıkları.
// Tüm kişiler, telefonlar ve tutarlar uydurmadır. Aynı tarihte her çalıştırmada aynı veri üretilir.

export const DEMO_PASSWORD = 'Demo-komsu-2026';

const FIRST = ['Ayşe', 'Mehmet', 'Fatma', 'Ahmet', 'Zeynep', 'Mustafa', 'Elif', 'Ali', 'Emine', 'Hüseyin', 'Merve', 'Hasan', 'Esra', 'İbrahim', 'Büşra', 'Murat', 'Selin', 'Burak', 'Derya', 'Emre', 'Gizem', 'Kemal', 'Hande', 'Serkan', 'Nur', 'Oğuz', 'Ceren', 'Tolga', 'Pınar', 'Volkan', 'Ebru', 'Cem', 'Sevgi', 'Kaan', 'Damla', 'Onur', 'Melis', 'Barış', 'İrem', 'Gökhan'];
const LAST = ['Yılmaz', 'Kaya', 'Demir', 'Şahin', 'Çelik', 'Yıldız', 'Yıldırım', 'Öztürk', 'Aydın', 'Özdemir', 'Arslan', 'Doğan', 'Kılıç', 'Aslan', 'Çetin', 'Kara', 'Koç', 'Kurt', 'Özkan', 'Şimşek', 'Polat', 'Erdoğan', 'Güneş', 'Aksoy', 'Tekin', 'Bulut', 'Korkmaz', 'Ateş', 'Karaca', 'Uçar'];

// Kurgusal ama kontrol hanesi geçerli T.C. kimlik numarası (gerçek bir kişiye ait değildir; daireden türetilir).
function demoTc(seedText) {
  let h = 2166136261; for (const ch of seedText) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const r = rng(h >>> 0); const n = [1 + Math.floor(r() * 9), ...Array.from({ length: 8 }, () => Math.floor(r() * 10))];
  const d10 = (((n[0] + n[2] + n[4] + n[6] + n[8]) * 7 - (n[1] + n[3] + n[5] + n[7])) % 10 + 10) % 10;
  const d11 = (n.reduce((a, b) => a + b, 0) + d10) % 10;
  return [...n, d10, d11].join('');
}
// Deterministic pseudo random numbers (mulberry32) so the demo is reproducible.
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// Yerleşkeler (kurgusal adlar, Kayseri'de temsili konumlar).
const SITES = [
  // Adres kullanıcının verdiği gerçek adrestir; konum mahalle düzeyinde yaklaşıktır (Ayarlar > Yerleşkeler'den haritada düzeltilebilir).
  // Dairelerdeki kişiler, borçlar ve icra kayıtları tamamen kurgusaldır.
  { name: 'Güneş Evleri Sitesi', type: 'Site', address: 'Bahçelievler Mah. Park 3. Sk. No: 1', district: 'Melikgazi', city: 'Kayseri', phone: '0 352 555 10 20', lat: 38.7081, lng: 35.5236 },
  { name: 'Lale Apartmanı', type: 'Apartman', address: 'Alpaslan Mah. Lale Sk. No: 48', district: 'Melikgazi', city: 'Kayseri', phone: '0 352 555 30 40', lat: 38.71471, lng: 35.51288 },
  { name: 'Çınar Konutları', type: 'Site', address: 'Erciyesevler Mah. Çınar Sk. No: 7', district: 'Kocasinan', city: 'Kayseri', phone: '0 352 555 50 60', lat: 38.74102, lng: 35.46431 },
];
// site: index in SITES. A/B/C come first so the original demo accounts stay the same.
const BUILDINGS = [
  { name: 'A Blok', code: 'A', site: 0, floors: 9, perFloor: 4, dues: 2000, toleranceDays: 15, enforcementDays: 90, interestRate: 5, interestPeriod: 'Aylık' },
  { name: 'B Blok', code: 'B', site: 0, floors: 8, perFloor: 4, dues: 2500, toleranceDays: 10, enforcementDays: 60, interestRate: 0.15, interestPeriod: 'Günlük' },
  { name: 'C Blok', code: 'C', site: 0, floors: 10, perFloor: 4, dues: 1750, toleranceDays: 30, enforcementDays: 120, interestRate: 48, interestPeriod: 'Yıllık' },
  { name: 'Lale Apartmanı', code: 'L', site: 1, floors: 4, perFloor: 4, dues: 1500, toleranceDays: 7, enforcementDays: 60, interestRate: 3, interestPeriod: 'Aylık' },
  { name: 'Çınar 1. Blok', code: 'CN1', site: 2, floors: 6, perFloor: 4, dues: 2250, toleranceDays: 20, enforcementDays: 90, interestRate: 40, interestPeriod: 'Yıllık' },
  { name: 'Çınar 2. Blok', code: 'CN2', site: 2, floors: 6, perFloor: 4, dues: 2250, toleranceDays: 20, enforcementDays: 90, interestRate: 40, interestPeriod: 'Yıllık' },
];
// Tedarikçiler (kurgusal firmalar). key: expenses refer to it, b: buildings served.
const SUPPLIERS = [
  { key: 'asansor', name: 'Yükseliş Asansör Bakım Ltd. Şti.', category: 'Asansör', contactName: 'Okan Yükselen', b: ['A', 'B', 'C', 'L', 'CN1', 'CN2'], monthlyFee: 11500, start: -11, end: 0, rating: 4 },
  { key: 'temizlik', name: 'Parıltı Temizlik Hizmetleri', category: 'Temizlik', contactName: 'Gülşen Parlak', b: ['A', 'B', 'C'], monthlyFee: 28000, start: -18, end: 18, rating: 4 },
  { key: 'guvenlik', name: 'Kalkan Güvenlik A.Ş.', category: 'Güvenlik', contactName: 'Levent Kalkan', b: ['A', 'B', 'C', 'CN1', 'CN2'], monthlyFee: 72000, start: -6, end: 18, rating: 5 },
  { key: 'peyzaj', name: 'Yeşilvadi Peyzaj', category: 'Bahçe / Peyzaj', contactName: 'Nermin Yeşil', b: ['A', 'B', 'C'], monthlyFee: 4500, start: -13, end: -1, rating: 3 },
  { key: 'elektrik', name: 'Akım Elektrik Teknik Servis', category: 'Elektrik', contactName: 'Sinan Akım', b: ['A', 'B', 'C', 'L', 'CN1', 'CN2'], monthlyFee: 0, rating: 4 },
  { key: 'hidrofor', name: 'Derin Su Hidrofor Sistemleri', category: 'Hidrofor / Su', contactName: 'Cengiz Derin', b: ['B', 'CN1', 'CN2'], monthlyFee: 1500, start: -2, end: 10, rating: 4 },
  { key: 'sigorta', name: 'Güvence Sigorta Aracılık', category: 'Sigorta', contactName: 'Aslı Güven', b: ['A', 'B', 'C', 'L', 'CN1', 'CN2'], monthlyFee: 0, start: -3, end: 9, rating: 5 },
  { key: 'hukuk', name: 'Av. Selin Erdem Hukuk Bürosu', category: 'Hukuk / İcra', contactName: 'Av. Selin Erdem', b: ['A', 'B', 'C', 'L', 'CN1', 'CN2'], monthlyFee: 6000, start: -10, end: 14, rating: 5 },
  { key: 'moda', name: 'Moda Bina Temizlik', category: 'Temizlik', contactName: 'Hakan Moda', b: ['L'], monthlyFee: 6500, start: -8, end: 4, rating: 4 },
  { key: 'cinarbahce', name: 'Çınaraltı Bahçe Bakım', category: 'Bahçe / Peyzaj', contactName: 'Ferhat Çınar', b: ['CN1', 'CN2'], monthlyFee: 3500, start: -12, end: -4, rating: 2, status: 'Pasif' },
  { key: 'ilaclama', name: 'Temiz Yuva İlaçlama', category: 'İlaçlama', contactName: 'Burcu Temiz', b: ['A', 'B', 'C', 'L'], monthlyFee: 0, rating: 3 },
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

  const records = { sites: SITES.map((s, i) => ({ ...s, ref: '#' + i })), buildings: [], units: [], transactions: [], requests: [], announcements: [], staff: [], assets: [], suppliers: [] };
  const site = i => '#' + i; // replaced by the real record id when written
  const residents = [];
  const used = new Set();
  const personName = () => { let n; do { n = pick(FIRST) + ' ' + pick(LAST); } while (used.has(n)); used.add(n); return n; };
  const profileFor = () => { let r = rand(); for (const [p, w] of PROFILES) { if ((r -= w) < 0) return p; } return 'duzenli'; };

  for (const b of BUILDINGS) {
    const { floors, perFloor, dues, site: siteIndex, ...building } = b;
    records.buildings.push({ ...building, site: site(siteIndex) });
    for (let i = 1; i <= floors * perFloor; i++) {
      const unit = `${b.code}-${pad(i)}`;
      const big = i % perFloor === 0; // köşe daireler daha büyük, aidatı yüksek
      const amount = dues + (big ? 500 : 0);
      const name = personName();
      const profile = profileFor();
      records.units.push({ name, unit, building: b.code, type: rand() < 0.3 ? 'Kiracı' : 'Ev sahibi', phone: `0 5${30 + Math.floor(rand() * 20)} ${100 + Math.floor(rand() * 900)} ${pad(Math.floor(rand() * 100))} ${pad(Math.floor(rand() * 100))}`, dues: amount, tc: demoTc(unit), legalStatus: 'Otomatik', profile });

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
    for (const u of records.units.filter(u => u.building === 'A' && u.profile === profile && u.legalStatus === 'Otomatik').slice(0, 2)) residents.push({ name: u.name, unit: u.unit, phone: u.phone, profile });
  }
  for (const u of records.units) { if (notes[u.legalStatus]) u.note = notes[u.legalStatus]; delete u.profile; }

  // Tedarikçiler: sözleşme tarihleri bugüne göre ay cinsinden (end: 0 → bu ay biter, negatif → bitti).
  const monthShift = n => { const d = new Date(Date.UTC(year, currentMonth - 1 + n, 1)); return d.toISOString().slice(0, 10); };
  const monthEnd = n => { const d = new Date(Date.UTC(year, currentMonth + n, 0)); return d.toISOString().slice(0, 10); };
  const digits = n => Array.from({ length: n }, () => Math.floor(rand() * 10)).join('');
  for (const [i, sp] of SUPPLIERS.entries()) {
    const slug = sp.name.toLocaleLowerCase('tr').replace(/[^a-zçğıöşü]+/g, '').slice(0, 14).replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ş/g, 's').replace(/ü/g, 'u');
    records.suppliers.push({
      ref: '@' + sp.key, name: sp.name, category: sp.category, contactName: sp.contactName,
      phone: `0 352 555 ${pad(10 + i * 3)} ${pad(20 + i * 7)}`, email: `info@${slug}.example`, website: `www.${slug}.example`,
      address: `${pick(['Organize Sanayi', 'Kocasinan', 'Cumhuriyet', 'Melikgazi'])} Mah. Sanayi Cd. No: ${10 + i}, Kayseri`,
      taxOffice: pick(['Kozyatağı', 'Kadıköy', 'Beylikdüzü', 'Şişli', 'Ümraniye']), taxNumber: digits(10), iban: 'TR' + digits(24),
      buildings: sp.b, monthlyFee: sp.monthlyFee, contractStart: sp.start !== undefined ? monthShift(sp.start) : '', contractEnd: sp.end !== undefined ? monthEnd(sp.end) : '',
      rating: sp.rating, status: sp.status || 'Aktif', notes: sp.status === 'Pasif' ? 'Hizmet kalitesi düşük olduğu için sözleşme yenilenmedi.' : '',
    });
  }
  const sup = key => '@' + key; // replaced by the supplier's record id when written
  const gider = (title, amount, date, scope, supplier) => records.transactions.push({ title, unit: 'Ortak alan', type: 'Gider', amount, date: before(date, today), ...scope, ...(supplier ? { supplier: sup(supplier) } : {}) });
  const vary = (base, spread) => base + Math.round(rand() * spread / 100) * 100;
  for (const p of periods.filter(p => p.start <= today)) {
    // Güneş Evleri: site geneli hizmetler + blok giderleri
    gider(`Güvenlik hizmeti · ${p.label}`, 42000, dayOf(p, 15), { site: site(0), building: '' }, 'guvenlik');
    gider(`Temizlik hizmeti · ${p.label}`, 28000, dayOf(p, 15), { site: site(0), building: '' }, 'temizlik');
    if (p.start <= monthEnd(-1)) gider(`Bahçe bakımı · ${p.label}`, vary(4000, 1500), dayOf(p, 18), { site: site(0), building: '' }, 'peyzaj');
    // Çınar Konutları
    gider(`Güvenlik hizmeti · ${p.label}`, 30000, dayOf(p, 15), { site: site(2), building: '' }, 'guvenlik');
    if (p.start <= monthEnd(-5)) gider(`Bahçe bakımı · ${p.label}`, 3500, dayOf(p, 18), { site: site(2), building: '' }, 'cinarbahce');
    // Lale Apartmanı
    gider(`Merdiven temizliği · ${p.label}`, 6500, dayOf(p, 12), { site: site(1), building: 'L' }, 'moda');
    for (const b of BUILDINGS) {
      gider(`${b.name} ortak alan elektriği · ${p.label}`, vary(b.site === 1 ? 900 : 3000, 1200), dayOf(p, 16), { building: b.code });
      gider(`${b.name} asansör bakımı · ${p.label}`, b.site === 1 ? 1500 : 2000, dayOf(p, 16), { building: b.code }, 'asansor');
      gider(`${b.name} su (ortak alan) · ${p.label}`, vary(b.site === 1 ? 400 : 1200, 600), dayOf(p, 17), { building: b.code });
    }
  }
  gider('C Blok çatı izolasyon onarımı', 85000, periods[7].start, { building: 'C' });
  gider('Jeneratör revizyonu', 32000, periods[9].start, { site: site(0), building: '' }, 'elektrik');
  gider('B Blok hidrofor pompası değişimi', 18500, periods[10].start, { building: 'B' }, 'hidrofor');
  gider('Çınar 2. Blok hidrofor bakımı', 4200, periods[10].start, { building: 'CN2' }, 'hidrofor');
  gider('Bina sigortası (yıllık) · Güneş Evleri', 64000, periods[9].start, { site: site(0), building: '' }, 'sigorta');
  gider('Bina sigortası (yıllık) · Lale Apartmanı', 14500, periods[9].start, { building: 'L' }, 'sigorta');
  gider('Bina sigortası (yıllık) · Çınar Konutları', 38000, periods[9].start, { site: site(2), building: '' }, 'sigorta');
  gider('İcra takip vekalet ücreti', 12000, periods[10].start, { site: site(0), building: '' }, 'hukuk');
  gider('Bodrum ilaçlaması', 3500, periods[8].start, { building: 'L' }, 'ilaclama');
  gider('Ortak alan ilaçlaması', 9000, periods[8].start, { site: site(0), building: '' }, 'ilaclama');
  gider('Lale Apt. pano yenileme', 7800, periods[11].start, { building: 'L' }, 'elektrik');

  records.staff.push({ name: 'Ahmet Yıldız', title: 'Teknik personel', phone: '0 532 111 22 33', status: 'Aktif' }, { name: 'Fatma Şen', title: 'Temizlik görevlisi', phone: '0 533 222 33 44', status: 'Aktif' }, { name: 'Recep Kaya', title: 'Güvenlik görevlisi', phone: '0 534 333 44 55', status: 'Aktif' }, { name: 'Hülya Demir', title: 'Site sekreteri', phone: '0 535 444 55 66', status: 'Aktif' }, { name: 'Yusuf Ateş', title: 'Bina görevlisi (Lale Apt.)', phone: '0 536 555 66 77', status: 'Aktif' });
  records.assets.push(
    { name: 'A Blok asansörü', location: 'A Blok', building: 'A', date: dayOf(periods[11], 15), status: 'Bakım planlandı' },
    { name: 'B Blok asansörü', location: 'B Blok', building: 'B', date: dayOf(periods[11], 18), status: 'Bakım planlandı' },
    { name: 'C Blok asansörü', location: 'C Blok', building: 'C', date: dayOf(periods[11], 22), status: 'Bakım planlandı' },
    { name: 'Jeneratör', location: 'Otopark', site: site(0), building: '', date: dayOf(periods[11], 28), status: 'Bakım planlandı' },
    { name: 'Hidrofor', location: 'B Blok bodrum', building: 'B', date: dayOf(periods[11], 20), status: 'Bakım planlandı' },
    { name: 'Asansör', location: 'Lale Apt. giriş', building: 'L', date: dayOf(periods[11], 12), status: 'Bakım planlandı' },
    { name: 'Çocuk oyun parkı', location: 'Çınar Konutları bahçe', site: site(2), building: '', date: dayOf(periods[11], 25), status: 'Bakım planlandı' },
    { name: 'Hidrofor', location: 'Çınar 2. Blok bodrum', building: 'CN2', date: dayOf(periods[11], 26), status: 'Bakım planlandı' });
  const last = periods[11], prev = periods[10];
  records.announcements.push(
    { title: `${last.label} aidat bilgilendirmesi`, description: `Değerli sakinlerimiz, ${last.label} aidatlarının son ödeme tarihi ${last.due.split('-').reverse().join('.')}’dur. Tolerans süresini aşan borçlara bina yönetim planındaki gecikme faizi uygulanır.`, date: last.start, site: '', building: '' },
    { title: 'Asansör bakımı', description: 'Tüm blokların asansör bakımı bu ay içinde yapılacaktır. Bakım saatlerinde asansörler kısa süreli kullanılamayacaktır.', date: prev.start, site: site(0), building: '' },
    { title: 'C Blok çatı onarımı tamamlandı', description: 'C Blok çatı izolasyon çalışması tamamlanmıştır. Anlayışınız için teşekkür ederiz.', date: dayOf(prev, 5), building: 'C' },
    { title: 'B Blok su kesintisi', description: 'Hidrofor pompası değişimi nedeniyle B Blokta yarın 10.00–14.00 arasında su kesintisi olacaktır.', date: dayOf(last, 1), building: 'B' },
    { title: 'Olağan genel kurul toplantısı', description: 'Yıllık olağan genel kurul toplantımız sosyal tesiste yapılacaktır. Katılımınızı rica ederiz.', date: dayOf(prev, 20), site: site(0), building: '' },
    { title: 'Elektrik panosu yenilendi', description: 'Apartmanımızın ortak alan elektrik panosu yenilenmiştir. Sayaç okumaları normale dönmüştür.', date: dayOf(last, 1), building: 'L' },
    { title: 'Bahçe bakım firması değişiyor', description: 'Çınar Konutları bahçe bakımı için yeni firma ile görüşmeler sürmektedir. Bu süreçte bakım site personelince yapılacaktır.', date: dayOf(prev, 10), site: site(2), building: '' });
  const reqs = [['Asansör arızası', 'Asansör 5. katta takılıyor, kapı geç kapanıyor.', 'Teknik bakım', 'Yüksek', 'Yeni'], ['Otopark aydınlatması', 'Otoparkın giriş tarafındaki lambalar yanmıyor.', 'Elektrik', 'Normal', 'İşlemde'], ['Merdiven temizliği', 'Kat merdivenleri bu hafta silinmedi.', 'Temizlik', 'Düşük', 'Çözüldü'], ['Su kaçağı', 'Bodrumdaki depo odasında su sızıntısı var.', 'Teknik bakım', 'Yüksek', 'İşlemde'], ['Bahçe kapısı', 'Bahçe kapısının kilidi zor açılıyor.', 'Güvenlik', 'Normal', 'Yeni'], ['Çöp konteyneri', 'Blok önündeki konteyner yetersiz kalıyor.', 'Temizlik', 'Normal', 'Yeni'], ['Kamera kaydı', 'Otopark kamerasının kayıt yapıp yapmadığı kontrol edilsin.', 'Güvenlik', 'Normal', 'Çözüldü'], ['Kalorifer sesi', 'Kalorifer borularından gece ses geliyor.', 'Teknik bakım', 'Düşük', 'Yeni'], ['Kapı otomatiği', 'Bina giriş kapısının otomatiği bozuk, kapı kapanmıyor.', 'Teknik bakım', 'Yüksek', 'Yeni'], ['Oyun parkı', 'Salıncaklardan birinin zinciri kopmak üzere.', 'Güvenlik', 'Yüksek', 'İşlemde'], ['Bodrum rutubeti', 'Bodrum katında rutubet ve koku var.', 'Diğer', 'Normal', 'Yeni']];
  reqs.forEach(([title, description, category, priority, status], i) => records.requests.push({ title, description, category, priority, status, unit: records.units[(i * 17) % records.units.length].unit, assignee: status === 'Yeni' ? 'Atanmadı' : pick(['Ahmet Yıldız', 'Fatma Şen', 'Recep Kaya']), date: dayOf(i < 6 ? last : prev, 1 + (i % 9) * 3) }));
  // Bina gündemi: A Blok sakinlerinin komşularıyla paylaştığı sorunlar ("ben de yaşıyorum" oylarıyla; oylar kurgusal kişilere ait).
  const fakeVotes = n => Array.from({ length: n }, (_, k) => -(k + 1));
  for (const [title, description, category, priority, status, unit, votes, day] of [
    ['Asansör haftada birkaç kez duruyor', 'Özellikle sabah 8-9 arası asansör katlar arasında duruyor. Yaşlı komşularımız merdiven kullanmak zorunda kalıyor.', 'Teknik bakım', 'Yüksek', 'İşlemde', 'A-14', 11, 3],
    ['Otopark girişinde su birikiyor', 'Yağmurdan sonra rampa önünde derin su birikintisi oluşuyor, araçlar zorlanıyor.', 'Teknik bakım', 'Normal', 'Yeni', 'A-27', 6, 6],
    ['Gece 23.00 sonrası tadilat gürültüsü', 'Son bir haftadır gece geç saatlerde matkap sesi geliyor. Yönetimden hatırlatma rica ediyoruz.', 'Diğer', 'Normal', 'Yeni', 'A-09', 4, 9],
    ['Çocuk parkına gölgelik yapılsın', 'Yazın oyun parkı güneşten kullanılamıyor. Gölgelik veya ağaç dikilmesini öneriyoruz.', 'Diğer', 'Düşük', 'Yeni', 'A-31', 14, 12],
    ['Giriş kapısı kartlı sistem arızası', 'Kartlı giriş birkaç gündür çalışmıyor, kapı açık kalıyor.', 'Güvenlik', 'Yüksek', 'Çözüldü', 'A-05', 8, 20],
  ]) records.requests.push({ title, description, category, priority, status, unit, shared: true, votes: fakeVotes(votes), assignee: status === 'Yeni' ? 'Atanmadı' : 'Ahmet Yıldız', date: before(dayOf(last, day), today) });

  return { records, residents };
}


/** Demo accounts: one general admin, a manager per yerleşke/blok and residents in different situations. */
export function demoUsers(residents, adminEmail = 'admin@komsu.local') {
  const users = [{ email: adminEmail, name: 'Melih Anıl Eroğlu', phone: '5320003838', role: 'admin', unit: '', buildings: '', label: 'Genel yönetici', note: 'tüm siteler ve apartmanlar' }];
  for (const [email, name, codes, label] of [['yonetici.a@komsu.local', 'Canan Aydın', 'A', 'A Blok'], ['yonetici.b@komsu.local', 'Tarık Özkan', 'B', 'B Blok'], ['yonetici.c@komsu.local', 'Sibel Korkmaz', 'C', 'C Blok'], ['yonetici.lale@komsu.local', 'Kerem Lale', 'L', 'Lale Apartmanı'], ['yonetici.cinar@komsu.local', 'Derya Çınar', 'CN1,CN2', 'Çınar Konutları (2 blok)']])
    users.push({ email, name, phone: '53300038' + String(users.length).padStart(2, '0'), role: 'manager', unit: '', buildings: codes, label: 'Bina yöneticisi', note: 'yalnızca ' + label });
  // Görevliler (bina, temizlik, teknik): yalnızca kendilerine atanan görevleri görür.
  users.push({ email: 'gorevli.a@komsu.local', name: 'Ahmet Yıldız', phone: '5321112233', role: 'staff', unit: '', buildings: 'A,B,C', label: 'Görevli', note: 'Güneş Evleri, görevleri görür' });
  users.push({ email: 'gorevli.lale@komsu.local', name: 'Fatma Şen', phone: '5332223344', role: 'staff', unit: '', buildings: 'L', label: 'Temizlik görevlisi', note: 'Lale Apartmanı' });
  const labels = { duzenli: 'düzenli ödüyor', ihtar: 'ihtar aşamasında', icra: 'icra takibinde', avans: 'avans ödemiş' };
  const counters = {};
  for (const r of residents) {
    counters[r.profile] = (counters[r.profile] || 0) + 1;
    users.push({ email: `sakin.${r.profile}${counters[r.profile]}@komsu.local`, name: r.name, phone: String(r.phone || '').replace(/\D/g, '').replace(/^0/, ''), role: 'resident', unit: r.unit, buildings: '', label: 'Sakin', note: labels[r.profile] });
  }
  return users;
}
