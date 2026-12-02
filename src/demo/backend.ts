// In-browser demo backend for the static (GitHub Pages) build. It answers the same API as the Node
// server, using the same rules (server/core.mjs, server/ledger.mjs) and the same fictional demo data
// (scripts/demo-build.mjs). Changes are kept only in this browser (localStorage).
import { parsePhoto, MAX_PHOTOS } from '../../server/media.mjs';
import { PLANS, planById, quotaError } from '../../server/plans.mjs';
import { validateOutage, activeOutages, affects, outageText } from '../../server/nearby.mjs';
import { TASK_STATUSES, validateTask, taskNotice, managersOf, residentsOf, validateRating, ratingSummary, isoWeek, lastWeeks, auditFilter, auditLabel } from '../../server/ops.mjs';
import { buildState, contactsFor, MESSAGE_MAX, roomsFor, senderFor, context, buildingCodeOf, SITE_TYPES, SUPPLIER_CATEGORIES, LEGAL_OVERRIDES, today } from '../../server/core.mjs';
import { normalizePolicy, INTEREST_PERIODS } from '../../server/ledger.mjs';
import { buildDemo, demoUsers, DEMO_PASSWORD } from '../../scripts/demo-build.mjs';
import { normalizePhone, maskPhone, validateImport, importedUnit, otpCode, OTP_TTL_MS, OTP_MAX_ATTEMPTS } from '../../server/people.mjs';

type Row = { id: number; [key: string]: any };
type User = { id: number; email: string; name: string; role: string; unit: string; buildings: string; password: string; phone?: string; listed?: boolean; label?: string; note?: string };
type Otp = { id: string; purpose: string; phone: string; code: string; payload: any; expires: number; attempts: number; created: number };
type Msg = { id: number; from: number; to: number; body: string; at: number; read: number; room?: string };
type Photo = { id: number; request: number; mime: string; data: string };
type Note = { id: number; user: number; title: string; body: string; link: string; at: number; read: number };
type Rating = { unit: string; building: string; week: string; scores: Record<string, number>; comment: string; created: number };
type Audit = { id: number; at: number; user_id: number; ip: string; action: string; detail: string };
type Db = { v: number; siteName: string; nextId: number; records: Record<string, Row[]>; users: User[]; otps?: Otp[]; messages?: Msg[]; photos?: Photo[]; reads?: Record<string, number>; plan?: string; notes?: Note[]; ratings?: Rating[]; audit?: Audit[] };
const KEY = 'komsu.demo.v5', SESSION = 'komsu.demo.session';
const KINDS = ['sites', 'buildings', 'units', 'requests', 'transactions', 'announcements', 'staff', 'assets', 'suppliers'];
let db: Db | null = null;

function seed(): Db {
  const { records, residents } = buildDemo();
  let nextId = 1;
  const out: Record<string, Row[]> = Object.fromEntries(KINDS.map(k => [k, []]));
  const ids: Record<string, string> = {};
  for (const kind of ['sites', 'suppliers']) for (const { ref, ...row } of records[kind]) { const id = nextId++; ids[ref] = String(id); out[kind].push({ id, ...row }); }
  const resolve = (row: Row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, (k === 'site' || k === 'supplier') && ids[v as string] ? ids[v as string] : v]));
  for (const kind of KINDS) if (!['sites', 'suppliers'].includes(kind)) for (const row of records[kind] || []) out[kind].push({ id: nextId++, ...resolve(row) } as Row);
  const users: User[] = demoUsers(residents).map((u: Omit<User, 'id' | 'password'>) => ({ ...u, id: nextId++, password: DEMO_PASSWORD }));
  // Örnek konuşmalar: A Blok sakini, bina yöneticisi ve bir komşu arasında (kurgusal).
  const byEmail = (e: string) => users.find((u: User) => u.email === e);
  const me = byEmail('sakin.duzenli1@komsu.local'), mgr = byEmail('yonetici.a@komsu.local'), nb = byEmail('sakin.avans1@komsu.local');
  const messages: Msg[] = [];
  const at = (h: number) => Date.now() - h * 3600000;
  if (me && mgr && nb) for (const [f, t, body, h] of [[nb, me, 'Merhaba komşu, asansör sizde de sabahları takılıyor mu? Gündeme ekledim, destek verirseniz sevinirim.', 30], [me, nb, 'Evet, dün sabah 10 dakika bekledim. Hemen “ben de” dedim.', 29], [mgr, me, 'Merhaba, asansör firmasıyla perşembe günü bakım planlandı. Bilginize.', 5]] as [User, User, string, number][])
    messages.push({ id: nextId++, from: f.id, to: t.id, body, at: at(h), read: t === me && h < 10 ? 0 : 1 });
  // A Blok sohbet odası: yönetici duyurusu ve komşuların kısa konuşması (kurgusal).
  const aRes = users.filter((x: User) => x.role === 'resident' && String(x.unit).startsWith('A-')).slice(0, 4);
  if (mgr && aRes.length >= 3) for (const [f, body, h] of [[mgr, 'Herkese merhaba, A Blok sohbetine hoş geldiniz. Bina ile ilgili ortak konuları buradan konuşabiliriz; kişisel konular için bana özelden yazın.', 50], [aRes[0], 'Cumartesi sabahı otopark yıkanacakmış, araçları 9’a kadar çekelim.', 26], [aRes[1], 'Teşekkürler, haber verdiğiniz iyi oldu 👍', 25], [aRes[2], 'Asansör yine 3. katta takıldı. Gündeme fotoğrafını ekledim.', 3]] as [User, string, number][])
    messages.push({ id: nextId++, from: f.id, to: 0, room: 'A', body, at: at(h), read: 1 });
  // Kapıcıya atanmış örnek görevler, bildirimler, son 6 haftanın puanları ve işlem kayıtları (kurgusal).
  const kapici = byEmail('kapici.a@komsu.local');
  out.tasks = [];
  const notes: Note[] = [], ratings: Rating[] = [], audit: Audit[] = [];
  const unitBuilding = new Map(out.units.map(x => [x.unit, buildingCodeOf(x)]));
  if (kapici && mgr) {
    const reqA = out.requests.filter(r => unitBuilding.get(r.unit) === 'A');
    const mk = (title: string, description: string, status: string, h: number, req?: Row, priority = 'Normal', note = '') => {
      const t: Row = { id: nextId++, title, description, building: 'A', request: req?.id ?? null, assignee: kapici.id, assigneeName: kapici.name, due: new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10), priority, status, note, createdBy: mgr.id, createdByName: mgr.name, createdAt: at(h), ...(status === 'Tamamlandı' ? { doneAt: at(h - 5) } : {}) };
      out.tasks.push(t); return t;
    };
    const t1 = mk('Otopark kapısı kumandası', 'Kumanda bazen geç açıyor, pil ve alıcıya bakılacak.', 'Yapılıyor', 20, reqA[0]);
    mk('Merdiven boşluğu temizliği', 'Cuma günü 1-5. katlar.', 'Açık', 6, undefined, 'Normal');
    mk('Çatı oluğu kontrolü', 'Yağmurdan önce yapraklar temizlenecek.', 'Tamamlandı', 60, undefined, 'Acil', 'Oluk temizlendi, iki kelepçe sıkıldı.');
    notes.push({ id: nextId++, user: kapici.id, title: 'Yeni görev: ' + t1.title, body: t1.description, link: 'tasks/' + t1.id, at: at(20), read: 1 },
      { id: nextId++, user: kapici.id, title: 'Yeni görev: Merdiven boşluğu temizliği', body: 'Cuma günü 1-5. katlar.', link: 'tasks', at: at(6), read: 0 },
      { id: nextId++, user: mgr.id, title: 'Görev tamamlandı: Çatı oluğu kontrolü', body: 'Ahmet Yıldız: Oluk temizlendi, iki kelepçe sıkıldı.', link: 'tasks', at: at(55), read: 0 });
    if (me) notes.push({ id: nextId++, user: me.id, title: 'Planlı su kesintisi', body: 'Yarın 10:00-15:00 arası Bahçelievler Mah. genelinde (örnek bildirim).', link: 'nearby', at: at(2), read: 0 });
  }
  // Puanlar: A Blok sakinleri son 6 hafta, sessizlik ve temizlik dalgalı.
  const aUnits = out.units.filter(x => unitBuilding.get(x.unit) === 'A').map(x => x.unit);
  const weeks = lastWeeks(6);
  const comments = ['Merdivenler bu hafta çok temizdi, teşekkürler.', 'Gece 12’den sonra üst kattan gürültü geliyor.', 'Otopark kapısı yine geç açıldı.', 'Bahçe sulaması aksadı.', 'Kapıcımız çok ilgili.'];
  weeks.forEach((week: string, wi: number) => aUnits.slice(0, 9 + wi).forEach((unit, ui) => {
    const v = (base: number, k: number) => Math.max(1, Math.min(5, Math.round(base + Math.sin(ui * 1.7 + wi * k) * 1.2)));
    ratings.push({ unit, building: 'A', week, scores: { temizlik: v(3.6 + wi * 0.12, 1.1), guvenlik: v(4.2, 0.7), sessizlik: v(3.1 - (wi === 3 ? 0.8 : 0), 2.3), bakim: v(3.4 + wi * 0.08, 1.9), yonetim: v(4, 0.5) }, comment: (ui + wi) % 4 === 0 ? comments[(ui + wi) % comments.length] : '', created: Date.now() - (weeks.length - 1 - wi) * 7 * 864e5 - ui * 3600e3 });
  }));
  // Örnek planlı kesintiler: biri Güneş Evleri'nin mahallesini (Bahçelievler, Melikgazi) etkiler.
  const day = (d: number, h: number) => { const x = new Date(); x.setDate(x.getDate() + d); x.setHours(h, 0, 0, 0); return x.getTime(); };
  out.outages = [
    { id: nextId++, type: 'Su', district: 'Melikgazi', neighborhoods: ['Bahçelievler'], start: day(1, 10), end: day(1, 15), description: 'Ana hat bakım çalışması (örnek kayıt).', source: 'KASKİ duyurusu (örnek)', createdAt: at(3) },
    { id: nextId++, type: 'Elektrik', district: 'Melikgazi', neighborhoods: ['Bahçelievler', 'Gesi Fatih'], start: day(3, 9), end: day(3, 12), description: 'Trafo bakımı (örnek kayıt).', source: 'KCETAŞ planlı kesintiler (örnek)', createdAt: at(1) },
    { id: nextId++, type: 'Doğalgaz', district: 'Talas', neighborhoods: ['Mevlana'], start: day(2, 13), end: day(2, 17), description: 'Hat bağlantısı (örnek kayıt).', source: 'Kayserigaz (örnek)', createdAt: at(1) },
  ];
  const admin = users.find((x: User) => x.role === 'admin');
  for (let i = 0; i < 40; i++) { const who = [admin, mgr, kapici, me][i % 4]; if (!who) continue; audit.push({ id: nextId++, at: at(i * 9 + 1), user_id: who.id, ip: '', action: ['login', 'POST transactions', 'task/status', 'rating'][i % 4], detail: ['web', 'Aralık aidatı tahsilatı', 'Otopark kapısı kumandası: Yapılıyor', lastWeeks(1)[0]][i % 4] }); }
  return { v: 1, siteName: 'Komşu Yönetim', nextId, records: out, users, messages, plan: 'kampus', notes, ratings, audit };
}
function load(): Db {
  if (db) return db;
  try { const raw = localStorage.getItem(KEY); if (raw) { db = JSON.parse(raw); return db!; } } catch { /* start fresh */ }
  db = seed(); save(); return db;
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* storage full or blocked: keep in memory */ } }
export function resetDemo() { try { localStorage.removeItem(KEY); localStorage.removeItem(SESSION); } catch { /* ignore */ } db = null; }
export const demoAccounts = () => load().users.filter(u => ['admin@komsu.local', 'yonetici.a@komsu.local', 'kapici.a@komsu.local', 'yonetici.cinar@komsu.local', 'yonetici.lale@komsu.local', 'sakin.icra1@komsu.local', 'sakin.avans1@komsu.local', 'sakin.duzenli1@komsu.local'].includes(u.email)).map(u => ({ email: u.email, role: u.role, label: u.label, note: u.note, name: u.name }));

const fail = (message: string): never => { throw Error(message); };
const list = (k: string) => [...(load().records[k] || [])].sort((a, b) => b.id - a.id);
const validDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const validPeriod = (v: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(v);

export async function demoApi(url: string, method = 'GET', body: any = {}): Promise<any> {
  await new Promise(r => setTimeout(r, 60)); // keeps loading states visible, like a real network
  const d = load();
  const [path, query] = url.split('?');
  if (query && method === 'GET') body = Object.fromEntries(new URLSearchParams(query));
  const [kind, idText] = path.split('/');
  const id = Number(idText);
  // Demo: SMS gönderilmez; kod yanıtta döner ve ekranda telefon bildirimi olarak gösterilir.
  const challenge = (purpose: string, phone: string, payload: any) => {
    const o: Otp = { id: Math.random().toString(36).slice(2) + Date.now().toString(36), purpose, phone, code: otpCode(Math.random), payload, expires: Date.now() + OTP_TTL_MS, attempts: 0, created: Date.now() };
    d.otps = [...(d.otps || []).filter(x => x.expires > Date.now()), o]; save();
    return { twoFactor: true, challenge: o.id, phone: maskPhone(phone), devCode: o.code };
  };
  const start = (x: User, extra = {}) => { localStorage.setItem(SESSION, String(x.id)); d.audit = [...(d.audit || []), { id: d.nextId++, at: Date.now(), user_id: x.id, ip: '', action: 'login', detail: 'web (demo)' }]; save(); return { ok: true, role: x.role, ...extra }; };
  if (kind === 'login') {
    const idText = String(body.email || '').trim(), phone = normalizePhone(idText);
    const u = idText.includes('@') ? d.users.find(x => x.email === idText.toLowerCase()) : phone ? d.users.find(x => x.phone === phone) : undefined;
    if (!u || u.password !== body.password) fail('Giriş bilgileri hatalı');
    if (body.role !== undefined && (body.role === 'admin' ? u!.role === 'resident' : body.role !== u!.role)) fail(u!.role === 'resident' ? 'Bu hesap bir sakin hesabıdır. Sakin girişini seçin.' : 'Bu hesap bir yönetici hesabıdır. Yönetici girişini seçin.');
    return u!.phone ? challenge('login', u!.phone, { userId: u!.id }) : start(u!);
  }
  if (kind === 'register') {
    const first = String(body.firstName || '').trim(), last = String(body.lastName || '').trim(), phone = normalizePhone(body.phone);
    if (!first || !last) fail('Adınızı ve soyadınızı girin');
    if (!phone) fail('Cep telefonunuzu 05XX XXX XX XX biçiminde girin');
    if (String(body.password || '').length < 8) fail('Şifre en az 8 karakter olmalı');
    if (d.users.some(x => x.phone === phone)) fail('Bu telefonla açılmış bir hesap var. Giriş yapın.');
    return challenge('register', phone, { name: first + ' ' + last, password: body.password });
  }
  if (kind === 'verify' || kind === 'resend') {
    const o = (d.otps || []).find(x => x.id === body.challenge && x.expires > Date.now());
    if (!o) fail('Kodun süresi doldu. Yeniden deneyin.');
    d.otps = (d.otps || []).filter(x => x.id !== o!.id);
    if (kind === 'resend') return challenge(o!.purpose, o!.phone, o!.payload);
    if (String(body.code) !== o!.code) {
      if (++o!.attempts >= OTP_MAX_ATTEMPTS) { save(); fail('Çok fazla hatalı kod. Baştan başlayın.'); }
      d.otps.push(o!); save(); fail(`Kod hatalı. ${OTP_MAX_ATTEMPTS - o!.attempts} deneme hakkınız kaldı.`);
    }
    if (o!.purpose === 'login') { const x = d.users.find(y => y.id === o!.payload.userId); if (!x) fail('Hesap bulunamadı'); save(); return start(x!); }
    if (d.users.some(x => x.phone === o!.phone)) fail('Bu telefonla açılmış bir hesap var. Giriş yapın.');
    const match = d.records.units.filter(x => normalizePhone(x.phone) === o!.phone);
    const unit = match.length === 1 && !d.users.some(x => x.role === 'resident' && x.unit === match[0].unit) ? match[0].unit : '';
    const nu: User = { id: d.nextId++, email: '', name: o!.payload.name, role: 'resident', unit, buildings: '', password: o!.payload.password, phone: o!.phone };
    d.users.push(nu); save(); return start(nu, { unit });
  }
  const user = d.users.find(x => String(x.id) === (localStorage.getItem(SESSION) || ''));
  if (kind === 'logout') { localStorage.removeItem(SESSION); return { ok: true }; }
  if (!user) fail('Oturum açmanız gerekiyor');
  const u = user!;
  const data = () => ({ siteName: d.siteName, users: d.users, ...Object.fromEntries(KINDS.map(k => [k, list(k)])), tasks: list('tasks') });
  const notify = (ids: number[], title: string, text = '', link = '') => { for (const i of new Set(ids)) d.notes = [...(d.notes || []), { id: d.nextId++, user: i, title, body: text, link, at: Date.now(), read: 0 }]; };
  const audit = (action: string, detail = '') => { d.audit = [...(d.audit || []), { id: d.nextId++, at: Date.now(), user_id: u.id, ip: '', action, detail: detail.slice(0, 300) }]; };
  if (kind === 'state') {
    const ctx0 = context(u, { sites: list('sites'), buildings: list('buildings'), units: list('units') });
    const contacts = contactsFor(u, d.users, ctx0);
    const messages = (d.messages || []).filter(m => !m.room && (m.from === u.id || m.to === u.id)).slice(-400);
    const rooms = roomsFor(u, ctx0, ctx0.buildings).map((r: any) => ({ ...r, last: d.reads?.[u.id + ':' + r.code] || 0 }));
    const byId = new Map(d.users.map(x => [x.id, x]));
    const roomMessages = rooms.flatMap((r: any) => (d.messages || []).filter(m => m.room === r.code).slice(-200).map(m => ({ id: m.id, from: m.from, room: m.room, body: m.body, at: m.at, ...senderFor(u, byId.get(m.from)) })));
    const license = u.role === 'admin' ? { plan: d.plan || '', units: d.records.units.length, plans: PLANS } : undefined;
    const notifications = (d.notes || []).filter(n => n.user === u.id).sort((a, b) => b.id - a.id).slice(0, 60).map(({ user: _u, ...n }) => n);
    const rows = d.ratings || [];
    let ratings: any;
    if (u.role === 'resident') { const code = ctx0.unitBuilding.get(u.unit); const mine = rows.find(r => r.unit === u.unit && r.week === isoWeek()); ratings = code ? { week: isoWeek(), mine: mine ? { scores: mine.scores, comment: mine.comment } : null, summary: ratingSummary(rows, [code]) } : null; }
    else if (u.role !== 'staff') ratings = { week: isoWeek(), summary: ratingSummary(rows, ctx0.buildings.filter((b: Row) => ctx0.inScope(b.code)).map((b: Row) => b.code)) };
    const allOutages = list('outages').filter(o => o.end > Date.now());
    let outages: Row[];
    if (u.role === 'resident') { const code = ctx0.unitBuilding.get(u.unit); const b = ctx0.buildings.find((x: Row) => x.code === code); const site = b && ctx0.sites.find((x: Row) => String(x.id) === String(b.site)); outages = activeOutages(allOutages, site); }
    else outages = allOutages.filter(o => u.role === 'admin' || ctx0.sites.some((x: Row) => ctx0.visible('sites', x) && affects(o, x))).sort((a, b) => a.start - b.start);
    return JSON.parse(JSON.stringify({ ...buildState(u, data()), contacts, messages, rooms, roomMessages, license, notifications, ratings, outages, profile: { listed: u.listed !== false } }));
  }
  if (kind === 'messages' && method === 'POST') {
    const ctx0 = context(u, { sites: list('sites'), buildings: list('buildings'), units: list('units') });
    const inRoom = (room: string) => roomsFor(u, ctx0, ctx0.buildings).some((r: any) => r.code === room);
    const markRoom = (room: string) => { d.reads = { ...(d.reads || {}), [u.id + ':' + room]: Math.max(0, ...(d.messages || []).filter(m => m.room === room).map(m => m.id)) }; };
    if (idText === 'read') {
      if (body.room !== undefined) { if (!inRoom(String(body.room))) fail('Bu bina sohbetine erişiminiz yok'); markRoom(String(body.room)); save(); return { ok: true }; }
      for (const m of d.messages || []) if (!m.room && m.to === u.id && m.from === Number(body.peer)) m.read = 1; save(); return { ok: true };
    }
    const text = String(body.body || '').trim(); if (!text || text.length > MESSAGE_MAX) fail('Mesaj 1-1000 karakter olmalı');
    if ((d.messages || []).filter(m => m.from === u.id && m.at > Date.now() - 60000).length >= 20) fail('Çok hızlı mesaj gönderiyorsunuz. Bir dakika sonra tekrar deneyin.');
    if (body.room !== undefined) {
      const room = String(body.room); if (!inRoom(room)) fail('Bu bina sohbetine yazamazsınız');
      const m: Msg = { id: d.nextId++, from: u.id, to: 0, room, body: text, at: Date.now(), read: 1 };
      d.messages = [...(d.messages || []), m]; markRoom(room); save(); return { ok: true, id: m.id };
    }
    if (!contactsFor(u, d.users, ctx0).some((c: any) => c.id === Number(body.to))) fail('Bu kişiye mesaj gönderemezsiniz');
    const m: Msg = { id: d.nextId++, from: u.id, to: Number(body.to), body: text, at: Date.now(), read: 0 };
    d.messages = [...(d.messages || []), m]; save(); return { ok: true, id: m.id };
  }
  if (kind === 'profile' && method === 'POST') { u.listed = !!body.listed; save(); return { ok: true }; }
  if (kind === 'password') {
    if (body.current !== u.password) fail('Mevcut şifre hatalı');
    if (String(body.next || '').length < 8) fail('Yeni şifre en az 8 karakter olmalı');
    u.password = body.next; save(); return { ok: true };
  }
  if (kind === 'requests' && url.endsWith('/vote') && method === 'POST') {
    const row = d.records.requests.find(r => r.id === id);
    const bOf = (unit: string) => d.records.units.find(x => x.unit === unit) && buildingCodeOf(d.records.units.find(x => x.unit === unit)!);
    const ok = row && row.shared && (u.role === 'resident' ? !!u.unit && bOf(row.unit) === bOf(u.unit) : u.role === 'admin' || String(u.buildings).split(',').includes(bOf(row.unit) || ''));
    if (!ok) fail('Gündem maddesi bulunamadı');
    const votes = new Set<number>(row!.votes || []); votes.has(u.id) ? votes.delete(u.id) : votes.add(u.id);
    row!.votes = [...votes]; save(); return { ok: true, votes: votes.size, voted: votes.has(u.id) };
  }
  if ((kind === 'requests' && url.endsWith('/photos')) || kind === 'photos') {
    const ph = kind === 'photos' ? (d.photos || []).find(p => p.id === id) : undefined;
    const reqId = kind === 'photos' ? ph?.request : id;
    const row = d.records.requests.find(r => r.id === reqId);
    const bOf = (unit: string) => { const x = d.records.units.find(y => y.unit === unit); return x ? buildingCodeOf(x) : ''; };
    const code = row ? bOf(row.unit) : '';
    const see = row && (u.role === 'resident' ? row.unit === u.unit || (row.shared && code && code === bOf(u.unit)) : u.role === 'admin' || String(u.buildings).split(',').includes(code));
    if (!see) fail('Fotoğraf bulunamadı');
    if (kind === 'photos') return { url: ph!.data };
    if (u.role === 'resident' && row!.unit !== u.unit) fail('Yalnızca kendi talebinize fotoğraf ekleyebilirsiniz');
    const ids: number[] = row!.photos || []; if (ids.length >= MAX_PHOTOS) fail(`Bir talebe en fazla ${MAX_PHOTOS} fotoğraf eklenebilir`);
    const p = parsePhoto(body.data);
    const photo: Photo = { id: d.nextId++, request: row!.id, mime: p.mime, data: `data:${p.mime};base64,${p.base64}` };
    d.photos = [...(d.photos || []), photo]; row!.photos = [...ids, photo.id];
    save(); return { ok: true, id: photo.id };
  }
  if (kind === 'notifications' && idText === 'read') { for (const n of d.notes || []) if (n.user === u.id && (!Array.isArray(body.ids) || body.ids.includes(n.id))) n.read = 1; save(); return { ok: true }; }
  const ctxR = context(u, { sites: list('sites'), buildings: list('buildings'), units: list('units') });
  if (kind === 'ratings' && method === 'POST') {
    if (u.role !== 'resident' || !u.unit) fail('Puanlamayı daireye bağlı sakinler yapabilir');
    const r = validateRating(body), week = isoWeek();
    d.ratings = [...(d.ratings || []).filter(x => !(x.unit === u.unit && x.week === week)), { unit: u.unit, building: ctxR.unitBuilding.get(u.unit) || '', week, scores: r.scores, comment: r.comment, created: Date.now() }];
    audit('rating', week); save(); return { ok: true };
  }
  if (kind === 'tasks') {
    const staff = d.users.filter(x => x.role === 'staff'); const all = d.users;
    d.records.tasks = d.records.tasks || [];
    if (method === 'POST' && !idText) {
      if (!['admin', 'manager'].includes(u.role)) fail('Bu işlem yalnızca genel yönetici tarafından yapılabilir');
      const t = validateTask(body, { ctx: ctxR, staff, requests: d.records.requests });
      const row: Row = { ...t, id: d.nextId++, status: 'Açık', createdBy: u.id, createdByName: u.name, createdAt: Date.now(), note: '' };
      d.records.tasks.push(row); const n = taskNotice(row); notify([t.assignee], n.title, n.body, 'tasks/' + row.id);
      if (t.request) { const rd = d.records.requests.find(r => r.id === t.request)!; rd.status = rd.status === 'Yeni' ? 'İşlemde' : rd.status; rd.assignee = t.assigneeName; notify(residentsOf(rd.unit, all).map((x: User) => x.id), 'Talebiniz işleme alındı', `${rd.title}: ${t.assigneeName} görevlendirildi.`, 'requests'); }
      audit('task', `#${row.id} ${t.title} → ${t.assigneeName}`); save(); return { ok: true, id: row.id };
    }
    const cur = d.records.tasks.find(x => x.id === id); if (!cur) fail('Görev bulunamadı');
    const mine = u.role === 'staff' && cur!.assignee === u.id, manages = ['admin', 'manager'].includes(u.role) && ctxR.inScope(cur!.building);
    if (!mine && !manages) fail('Görev bulunamadı');
    if (method === 'DELETE') { if (!manages) fail('Yetkiniz yok'); d.records.tasks = d.records.tasks.filter(x => x.id !== id); audit('DELETE tasks', cur!.title); save(); return { ok: true }; }
    const status = body.status === undefined ? cur!.status : String(body.status); if (!TASK_STATUSES.includes(status)) fail('Geçerli bir durum seçin');
    const note = body.note === undefined ? cur!.note : String(body.note).trim().slice(0, 500);
    const prev = cur!.status;
    if (manages && body.assignee !== undefined) Object.assign(cur!, validateTask({ ...cur, ...body, request: cur!.request }, { ctx: ctxR, staff, requests: d.records.requests }));
    Object.assign(cur!, { status, note }); if (status === 'Tamamlandı' && prev !== 'Tamamlandı') cur!.doneAt = Date.now(); if (status !== 'Tamamlandı') delete cur!.doneAt;
    if (status !== prev) {
      notify([...managersOf(cur!.building, all).map((x: User) => x.id), cur!.createdBy].filter(i => i !== u.id), `Görev ${status.toLocaleLowerCase('tr')}: ${cur!.title}`, `${u.role === 'staff' ? u.name : 'Yönetim'}${note ? ': ' + note : ''}`, 'tasks/' + cur!.id);
      if (u.role !== 'staff' && cur!.assignee !== u.id) notify([cur!.assignee], `Görev durumu: ${status}`, cur!.title, 'tasks/' + cur!.id);
      if (cur!.request && status === 'Tamamlandı') { const rd = d.records.requests.find(r => r.id === cur!.request); if (rd) { rd.status = 'Çözüldü'; notify(residentsOf(rd.unit, all).map((x: User) => x.id), 'Talebiniz çözüldü', rd.title + (note ? ' · ' + note : ''), 'requests'); } }
    }
    audit('task/status', `#${cur!.id} ${cur!.title}: ${status}`); save(); return { ok: true };
  }
  if (kind === 'duty-pharmacies') return { source: 'demo', items: [] };
  if (kind === 'outages') {
    if (!['admin', 'manager'].includes(u.role)) fail('Bu işlem yalnızca yönetim tarafından yapılabilir');
    d.records.outages = d.records.outages || [];
    if (method === 'DELETE') { const row = d.records.outages.find(x => x.id === id); if (!row) fail('Kayıt bulunamadı'); if (u.role !== 'admin' && row!.createdBy !== u.id) fail('Yalnızca kendi eklediğiniz kesintiyi silebilirsiniz'); d.records.outages = d.records.outages.filter(x => x.id !== id); audit('DELETE outages', row!.type); save(); return { ok: true }; }
    const o = validateOutage(body); const row: Row = { ...o, id: d.nextId++, createdBy: u.id, createdAt: Date.now() }; d.records.outages.push(row);
    const sites = list('sites').filter(x => affects(o, x)); const codes = new Set(list('buildings').filter(b => sites.some(x => String(x.id) === String(b.site)) && ctxR.inScope(b.code)).map(b => b.code));
    const ids = d.users.filter(x => (x.role === 'resident' && codes.has(ctxR.unitBuilding.get(x.unit))) || (['manager', 'staff'].includes(x.role) && x.buildings.split(',').some(c => codes.has(c)))).map(x => x.id);
    notify(ids, `Planlı ${o.type.toLocaleLowerCase('tr')} kesintisi`, outageText(o) + (o.description ? ' · ' + o.description : ''), 'nearby');
    audit('POST outages', `${o.type} · ${o.district}`); save(); return { ok: true, id: row.id, sites: sites.length, notified: ids.length };
  }
  if (kind === 'audit') {
    if (u.role !== 'admin') fail('Bu işlem yalnızca genel yönetici tarafından yapılabilir');
    if (idText === 'purge') { const days = Number(body.days); if (![7, 30, 90, 365].includes(days)) fail('Geçerli bir süre seçin'); const before = (d.audit || []).length; d.audit = (d.audit || []).filter(a => a.at >= Date.now() - days * 864e5); const removed = before - d.audit.length; audit('audit/purge', `${days} günden eski ${removed} kayıt`); save(); return { ok: true, removed }; }
    const names = new Map(d.users.map(x => [x.id, x.name]));
    const rows = (d.audit || []).map(a => ({ ...a, name: names.get(a.user_id) || 'Silinmiş kullanıcı', label: auditLabel(a.action) }));
    return { rows: auditFilter(rows, body || {}), total: rows.length, oldest: Math.min(...rows.map(r => r.at)) };
  }
  if (u.role === 'staff') fail('Bu işlem için yönetici yetkisi gerekiyor');
  if (u.role === 'resident' && !(kind === 'requests' && method === 'POST')) fail('Bu işlem için yönetici yetkisi gerekiyor');
  const ctx = context(u, { sites: list('sites'), buildings: list('buildings'), units: list('units') });
  const adminOnly = () => fail('Bu işlem yalnızca genel yönetici tarafından yapılabilir');
  const outOfScope = () => fail('Bu kayıt yönettiğiniz binalara ait değil');
  if (kind === 'settings') { if (u.role !== 'admin') adminOnly(); if (body.plan !== undefined) { const p = planById(String(body.plan)); if (!p) fail('Geçerli bir paket seçin'); if (p.max != null && d.records.units.length > p.max) fail(`${p.name} paketi en fazla ${p.max} daire içerir; kayıtlı ${d.records.units.length} daireniz var.`); d.plan = p.id; save(); return { ok: true }; } if (!String(body.siteName || '').trim()) fail('Geçerli bir site adı girin'); d.siteName = body.siteName.trim(); save(); return { ok: true }; }
  if (kind === 'dues') {
    if (!validPeriod(body.period || '')) fail('Geçerli bir aidat dönemi seçin');
    if (!validDate(body.dueDate || '')) fail('Geçerli bir son ödeme tarihi girin');
    const scope = String(body.building || 'Tümü');
    if (scope !== 'Tümü' && !ctx.inScope(scope)) outOfScope();
    const existing = d.records.transactions.filter(t => t.type === 'Borçlandırma' && t.source === 'aidat' && t.period === body.period);
    const label = new Intl.DateTimeFormat('tr-TR', { month: 'long', year: 'numeric' }).format(new Date(body.period + '-01T12:00:00'));
    let created = 0, skipped = 0;
    for (const unit of ctx.units) {
      const code = buildingCodeOf(unit);
      if (!ctx.inScope(code) || (scope !== 'Tümü' && code !== scope) || (body.site && ctx.siteOfBuilding.get(code) !== String(body.site))) continue;
      const amount = Math.round(Number(unit.dues) * 100) / 100;
      if (!(amount > 0) || existing.some(t => t.unit === unit.unit)) { skipped++; continue; }
      d.records.transactions.push({ id: d.nextId++, title: label.charAt(0).toLocaleUpperCase('tr') + label.slice(1) + ' aidatı', unit: unit.unit, type: 'Borçlandırma', amount, date: today(), period: body.period, dueDate: body.dueDate, source: 'aidat' }); created++;
    }
    save(); return { ok: true, created, skipped };
  }
  if (kind === 'units' && idText === 'import' && method === 'POST') {
    const code = String(body.building || '');
    if (!ctx.buildings.some((x: Row) => x.code === code)) fail('Bina seçin');
    if (!ctx.inScope(code)) outOfScope();
    if (!Array.isArray(body.rows) || !body.rows.length || body.rows.length > 2000) fail('Listede satır bulunamadı (en fazla 2000 satır)');
    const existingUnits = ctx.units.filter((x: Row) => buildingCodeOf(x) === code);
    const { items, valid } = validateImport(body.rows, { building: code, existingUnits, defaultDues: existingUnits[0]?.dues || 0 });
    for (const it of valid) if (ctx.units.some((x: Row) => buildingCodeOf(x) !== code && x.unit === it.unit)) it.errors.push(it.unit + ' başka bir binada kayıtlı');
    let created = 0, updated = 0;
    const quota = quotaError(d.plan || '', d.records.units.length, valid.filter((i: any) => !i.errors.length && !i.id).length); if (quota) fail(quota);
    for (const it of valid.filter((i: any) => !i.errors.length)) {
      const row = importedUnit(it, code);
      if (it.id) { d.records.units = d.records.units.map(r => (r.id === it.id ? { ...r, ...row } : r)); updated++; }
      else { d.records.units.push({ id: d.nextId++, ...row, legalStatus: 'Otomatik' }); created++; }
    }
    save(); return { ok: true, created, updated, errors: items.filter((i: any) => i.errors.length).map((i: any) => ({ line: i.line, unit: i.unit, errors: i.errors })) };
  }
  if (kind === 'users') {
    if (method === 'POST') {
      const email = String(body.email || '').trim().toLowerCase(), phone = normalizePhone(body.phone);
      body.name = String(body.name || [body.firstName, body.lastName].filter(Boolean).join(' ')).trim();
      if (!body.name) fail('Ad soyad girin');
      if (!email && !phone) fail('Cep telefonu veya e-posta girin');
      if (body.phone && !phone) fail('Cep telefonu 05XX XXX XX XX biçiminde olmalı');
      if (email && !/^\S+@\S+\.\S+$/.test(email)) fail('Geçerli bir e-posta girin');
      if (String(body.password || '').length < 8) fail('İlk şifre en az 8 karakter olmalı');
      if (phone && d.users.some(x => x.phone === phone)) fail('Bu telefon zaten kayıtlı');
      if (u.role !== 'admin' && !['resident', 'staff'].includes(body.role)) fail('Bina yöneticileri yalnızca sakin ve görevli hesabı açabilir');
      if (body.role === 'resident' && !ctx.units.some((x: Row) => x.unit === body.unit)) fail('Sakin için kayıtlı bir daire seçin');
      if (body.role === 'resident' && !ctx.inScope(ctx.unitBuilding.get(body.unit))) outOfScope();
      const managed = (Array.isArray(body.buildings) ? body.buildings : []).filter(Boolean);
      if (body.role === 'manager' && !managed.length) fail('Bina yöneticisi için en az bir bina seçin');
      if (body.role === 'staff' && !managed.length) fail('Görevlinin çalışacağı en az bir bina seçin');
      if (body.role === 'staff' && managed.some((c: string) => !ctx.inScope(c))) outOfScope();
      if (email && d.users.some(x => x.email === email)) fail('Bu e-posta zaten kayıtlı');
      d.users.push({ id: d.nextId++, email, phone, name: String(body.name).trim(), role: body.role, unit: body.role === 'resident' ? body.unit : '', buildings: ['manager', 'staff'].includes(body.role) ? managed.join(',') : '', password: body.password }); audit('POST users', `${body.name} (${body.role})`);
    } else if (method === 'PATCH') {
      const t = d.users.find(x => x.id === id); const managed = (body.buildings || []).filter(Boolean);
      if (t && t.role === 'resident') {
        if (!ctx.units.some((x: Row) => x.unit === body.unit)) fail('Kayıtlı bir daire seçin');
        if (!ctx.inScope(ctx.unitBuilding.get(body.unit)) || (t.unit && !ctx.inScope(ctx.unitBuilding.get(t.unit)))) outOfScope();
        t.unit = body.unit; save(); return { ok: true };
      }
      if (t && t.role === 'staff') { if (!managed.length) fail('Görevlinin çalışacağı en az bir bina seçin'); if (u.role !== 'admin' && [...managed, ...t.buildings.split(',').filter(Boolean)].some((c: string) => !ctx.inScope(c))) outOfScope(); t.buildings = managed.join(','); save(); return { ok: true }; }
      if (u.role !== 'admin') adminOnly();
      if (!t || t.role !== 'manager' || !managed.length) fail('Bina yöneticisi için en az bir bina seçin');
      t!.buildings = managed.join(',');
    } else if (method === 'DELETE') {
      if (id === u.id) fail('Kendi hesabınızı silemezsiniz');
      const t = d.users.find(x => x.id === id); if (!t) fail('Kullanıcı bulunamadı');
      if (u.role !== 'admin' && !(t!.role === 'resident' && ctx.inScope(ctx.unitBuilding.get(t!.unit))) && !(t!.role === 'staff' && t!.buildings.split(',').filter(Boolean).every((c: string) => ctx.inScope(c)))) outOfScope();
      audit('DELETE users', t!.name);
      d.users = d.users.filter(x => x.id !== id);
    }
    save(); return { ok: true };
  }
  if (!KINDS.includes(kind)) fail('Bulunamadı');
  if (u.role === 'manager' && (kind === 'staff' || (['buildings', 'sites'].includes(kind) && method !== 'PATCH'))) adminOnly();
  const rows = d.records[kind];
  const existing = ['PATCH', 'DELETE'].includes(method) ? rows.find(r => r.id === id) : null;
  if (['PATCH', 'DELETE'].includes(method) && !existing) fail('Kayıt bulunamadı');
  if (existing && u.role !== 'resident' && !ctx.writable(kind, existing)) outOfScope();
  if (method === 'DELETE') {
    const row = existing!;
    if (kind === 'sites' && ctx.siteBuildings(row.id).length) fail('Bu yerleşkede binalar var. Önce binaları silin veya başka yerleşkeye taşıyın.');
    if (kind === 'buildings' && ctx.units.some((x: Row) => buildingCodeOf(x) === row.code)) fail('Bu binaya bağlı daireler var.');
    if (kind === 'units' && d.records.transactions.some(t => t.unit === row.unit)) fail('Bu dairenin muhasebe kayıtları var. Daireyi silmeden önce kayıtlarını silin.');
    if (kind === 'suppliers' && d.records.transactions.some(t => String(t.supplier) === String(row.id))) fail('Bu tedarikçiye bağlı gider kayıtları var. Tedarikçiyi silmek yerine durumunu “Pasif” yapın.');
    d.records[kind] = rows.filter(r => r.id !== id); if (kind === 'requests') d.photos = (d.photos || []).filter(p => p.request !== id); audit('DELETE ' + kind, String(id)); save(); return { ok: true };
  }
  const { id: _ignored, buildingCount: _count, ...rest } = body || {}; const b: Record<string, any> = rest;
  if (u.role === 'resident') { if (!u.unit) fail('Hesabınız henüz bir daireye bağlanmadı'); b.unit = u.unit; b.status = 'Yeni'; b.assignee = 'Atanmadı'; b.shared = !!b.shared; b.votes = b.shared ? [u.id] : []; b.photos = []; }
  else if (kind === 'requests') { b.shared = !!b.shared; b.votes = existing?.votes || []; b.photos = existing?.photos || []; }
  const required: Record<string, string[]> = { sites: ['name', 'type'], suppliers: ['name', 'category'], buildings: ['name', 'code', 'site'], units: ['name', 'unit', 'building'], requests: ['title', 'description', 'status'], transactions: ['title', 'type', 'amount'], announcements: ['title', 'description'], staff: ['name', 'title'], assets: ['name', 'location'] };
  if (required[kind].some(k => b[k] === undefined || String(b[k]).trim() === '')) fail('Zorunlu alanları doldurun');
  if (['announcements', 'assets'].includes(kind) || (kind === 'transactions' && b.type === 'Gider')) { b.building = String(b.building || ''); b.site = b.building ? ctx.siteOfBuilding.get(b.building) || '' : String(b.site || ''); }
  if (kind === 'sites') { if (!SITE_TYPES.includes(b.type)) fail('Tür Site veya Apartman olmalı'); b.lat = b.lat === '' || b.lat == null ? null : Number(b.lat); b.lng = b.lng === '' || b.lng == null ? null : Number(b.lng); }
  if (kind === 'suppliers') {
    if (!SUPPLIER_CATEGORIES.includes(b.category)) fail('Geçerli bir hizmet kategorisi seçin');
    b.buildings = (Array.isArray(b.buildings) ? b.buildings : []).filter(Boolean); if (!b.buildings.length) fail('Tedarikçinin hizmet verdiği en az bir bina seçin');
    if (b.iban) { b.iban = String(b.iban).replace(/\s+/g, '').toUpperCase(); if (!/^TR\d{24}$/.test(b.iban)) fail('IBAN TR ile başlayan 26 karakter olmalı'); }
    b.status = b.status === 'Pasif' ? 'Pasif' : 'Aktif';
  }
  if (kind === 'buildings') {
    for (const [k, lo, hi] of [['floors', 1, 80], ['perFloor', 1, 20]] as const) { if (b[k] === '' || b[k] == null) { delete b[k]; continue; } const n = Number(b[k]); if (!Number.isInteger(n) || n < lo || n > hi) fail(k === 'floors' ? 'Kat sayısı 1-80 arasında olmalı' : 'Kattaki daire sayısı 1-20 arasında olmalı'); b[k] = n; }
    b.code = String(b.code).trim().toLocaleUpperCase('tr'); b.site = String(b.site);
    if (ctx.buildings.some((x: Row) => x.code === b.code && x.id !== id)) fail('Bu bina kodu zaten kullanılıyor');
    const t = Number(b.toleranceDays), e = Number(b.enforcementDays);
    if (!Number.isInteger(t) || t < 0 || !Number.isInteger(e) || e <= t) fail('İcra takibi süresi tolerans süresinden uzun olmalı');
    if (!INTEREST_PERIODS[b.interestPeriod]) fail('Faiz dönemi günlük, aylık veya yıllık olmalı');
    Object.assign(b, normalizePolicy({ toleranceDays: t, enforcementDays: e, interestRate: Number(b.interestRate), interestPeriod: b.interestPeriod }));
  }
  if (kind === 'units') {
    if (ctx.units.some((x: Row) => x.unit === b.unit && x.id !== id)) fail('Bu daire zaten kayıtlı');
    if (!LEGAL_OVERRIDES.includes(b.legalStatus)) b.legalStatus = 'Otomatik';
    if (method === 'POST') { const quota = quotaError(d.plan || '', d.records.units.length); if (quota) fail(quota); }
  }
  if (kind === 'transactions') {
    if (!['Borçlandırma', 'Tahsilat', 'Gider'].includes(b.type) || !(Number(b.amount) > 0)) fail('Geçerli işlem ve pozitif tutar girin');
    if (b.type === 'Gider') { b.unit = 'Ortak alan'; if (!b.supplier) delete b.supplier; } else { if (!ctx.units.some((x: Row) => x.unit === b.unit)) fail('Kayıtlı bir daire seçin'); delete b.building; delete b.site; delete b.supplier; }
    if (b.type !== 'Borçlandırma') delete b.dueDate; if (b.type !== 'Tahsilat') delete b.method;
    b.amount = Math.round(Number(b.amount) * 100) / 100;
  }
  if (u.role !== 'resident' && !ctx.writable(kind, kind === 'sites' ? { ...b, id } : b)) outOfScope();
  if (method === 'PATCH') d.records[kind] = rows.map(r => (r.id === id ? ({ ...b, id } as Row) : r));
  let newId = id;
  if (method !== 'PATCH') { newId = d.nextId++; rows.push({ ...b, id: newId } as Row); }
  audit(method + ' ' + kind, String(newId) + (b.title ? ' ' + String(b.title).slice(0, 60) : b.name ? ' ' + String(b.name).slice(0, 60) : ''));
  if (kind === 'requests') {
    const code = ctx.unitBuilding.get(b.unit) || '';
    if (method === 'POST' && u.role === 'resident') notify(managersOf(code, d.users).map((x: User) => x.id), 'Yeni talep: ' + b.title, `Daire ${b.unit}${b.shared ? ' · bina gündeminde' : ''}`, 'requests/' + newId);
    if (method === 'PATCH' && existing && existing.status !== b.status) notify(residentsOf(b.unit, d.users).map((x: User) => x.id), 'Talebinizin durumu: ' + b.status, b.title, 'requests');
  }
  save(); return { ok: true, id: newId };
}
