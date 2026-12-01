// In-browser demo backend for the static (GitHub Pages) build. It answers the same API as the Node
// server, using the same rules (server/core.mjs, server/ledger.mjs) and the same fictional demo data
// (scripts/demo-build.mjs). Changes are kept only in this browser (localStorage).
import { buildState, context, buildingCodeOf, SITE_TYPES, SUPPLIER_CATEGORIES, LEGAL_OVERRIDES, today } from '../../server/core.mjs';
import { normalizePolicy, INTEREST_PERIODS } from '../../server/ledger.mjs';
import { buildDemo, demoUsers, DEMO_PASSWORD } from '../../scripts/demo-build.mjs';

type Row = { id: number; [key: string]: any };
type User = { id: number; email: string; name: string; role: string; unit: string; buildings: string; password: string; label?: string; note?: string };
type Db = { v: number; siteName: string; nextId: number; records: Record<string, Row[]>; users: User[] };
const KEY = 'komsu.demo.v1', SESSION = 'komsu.demo.session';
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
  const users = demoUsers(residents).map((u: Omit<User, 'id' | 'password'>) => ({ ...u, id: nextId++, password: DEMO_PASSWORD }));
  return { v: 1, siteName: 'Komşu Yönetim', nextId, records: out, users };
}
function load(): Db {
  if (db) return db;
  try { const raw = localStorage.getItem(KEY); if (raw) { db = JSON.parse(raw); return db!; } } catch { /* start fresh */ }
  db = seed(); save(); return db;
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* storage full or blocked: keep in memory */ } }
export function resetDemo() { try { localStorage.removeItem(KEY); localStorage.removeItem(SESSION); } catch { /* ignore */ } db = null; }
export const demoAccounts = () => load().users.filter(u => ['admin@komsu.local', 'yonetici.cinar@komsu.local', 'yonetici.lale@komsu.local', 'sakin.icra1@komsu.local', 'sakin.avans1@komsu.local', 'sakin.duzenli1@komsu.local'].includes(u.email)).map(u => ({ email: u.email, role: u.role, label: u.label, note: u.note, name: u.name }));

const fail = (message: string): never => { throw Error(message); };
const list = (k: string) => [...(load().records[k] || [])].sort((a, b) => b.id - a.id);
const validDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const validPeriod = (v: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(v);

export async function demoApi(url: string, method = 'GET', body: any = {}): Promise<any> {
  await new Promise(r => setTimeout(r, 60)); // keeps loading states visible, like a real network
  const d = load();
  const [kind, idText] = url.split('/');
  const id = Number(idText);
  if (kind === 'login') {
    const u = d.users.find(x => x.email === String(body.email || '').toLowerCase());
    if (!u || u.password !== body.password) fail('E-posta veya şifre hatalı');
    if (body.role !== undefined && (body.role === 'admin' ? u!.role === 'resident' : body.role !== u!.role)) fail(u!.role === 'resident' ? 'Bu hesap bir sakin hesabıdır. Sakin girişini seçin.' : 'Bu hesap bir yönetici hesabıdır. Yönetici girişini seçin.');
    localStorage.setItem(SESSION, String(u!.id)); return { ok: true };
  }
  const user = d.users.find(x => String(x.id) === (localStorage.getItem(SESSION) || ''));
  if (kind === 'logout') { localStorage.removeItem(SESSION); return { ok: true }; }
  if (!user) fail('Oturum açmanız gerekiyor');
  const u = user!;
  const data = () => ({ siteName: d.siteName, users: d.users, ...Object.fromEntries(KINDS.map(k => [k, list(k)])) });
  if (kind === 'state') return JSON.parse(JSON.stringify(buildState(u, data())));
  if (kind === 'password') {
    if (body.current !== u.password) fail('Mevcut şifre hatalı');
    if (String(body.next || '').length < 12) fail('Yeni şifre en az 12 karakter olmalı');
    u.password = body.next; save(); return { ok: true };
  }
  if (u.role === 'resident' && !(kind === 'requests' && method === 'POST')) fail('Bu işlem için yönetici yetkisi gerekiyor');
  const ctx = context(u, { sites: list('sites'), buildings: list('buildings'), units: list('units') });
  const adminOnly = () => fail('Bu işlem yalnızca genel yönetici tarafından yapılabilir');
  const outOfScope = () => fail('Bu kayıt yönettiğiniz binalara ait değil');
  if (kind === 'settings') { if (u.role !== 'admin') adminOnly(); if (!String(body.siteName || '').trim()) fail('Geçerli bir site adı girin'); d.siteName = body.siteName.trim(); save(); return { ok: true }; }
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
  if (kind === 'users') {
    if (method === 'POST') {
      if (!body.name || !/^\S+@\S+\.\S+$/.test(body.email || '') || String(body.password || '').length < 12) fail('Ad, geçerli e-posta ve en az 12 karakterli şifre girin');
      if (u.role !== 'admin' && body.role !== 'resident') fail('Bina yöneticileri yalnızca sakin hesabı açabilir');
      if (body.role === 'resident' && !ctx.units.some((x: Row) => x.unit === body.unit)) fail('Sakin için kayıtlı bir daire seçin');
      if (body.role === 'resident' && !ctx.inScope(ctx.unitBuilding.get(body.unit))) outOfScope();
      const managed = (Array.isArray(body.buildings) ? body.buildings : []).filter(Boolean);
      if (body.role === 'manager' && !managed.length) fail('Bina yöneticisi için en az bir bina seçin');
      if (d.users.some(x => x.email === body.email.toLowerCase())) fail('Bu e-posta zaten kayıtlı');
      d.users.push({ id: d.nextId++, email: body.email.toLowerCase(), name: body.name, role: body.role, unit: body.role === 'resident' ? body.unit : '', buildings: body.role === 'manager' ? managed.join(',') : '', password: body.password });
    } else if (method === 'PATCH') {
      if (u.role !== 'admin') adminOnly();
      const t = d.users.find(x => x.id === id); const managed = (body.buildings || []).filter(Boolean);
      if (!t || t.role !== 'manager' || !managed.length) fail('Bina yöneticisi için en az bir bina seçin');
      t!.buildings = managed.join(',');
    } else if (method === 'DELETE') {
      if (id === u.id) fail('Kendi hesabınızı silemezsiniz');
      const t = d.users.find(x => x.id === id); if (!t) fail('Kullanıcı bulunamadı');
      if (u.role !== 'admin' && !(t!.role === 'resident' && ctx.inScope(ctx.unitBuilding.get(t!.unit)))) outOfScope();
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
    d.records[kind] = rows.filter(r => r.id !== id); save(); return { ok: true };
  }
  const { id: _ignored, buildingCount: _count, ...rest } = body || {}; const b: Record<string, any> = rest;
  if (u.role === 'resident') { b.unit = u.unit; b.status = 'Yeni'; b.assignee = 'Atanmadı'; }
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
  }
  if (kind === 'transactions') {
    if (!['Borçlandırma', 'Tahsilat', 'Gider'].includes(b.type) || !(Number(b.amount) > 0)) fail('Geçerli işlem ve pozitif tutar girin');
    if (b.type === 'Gider') { b.unit = 'Ortak alan'; if (!b.supplier) delete b.supplier; } else { if (!ctx.units.some((x: Row) => x.unit === b.unit)) fail('Kayıtlı bir daire seçin'); delete b.building; delete b.site; delete b.supplier; }
    if (b.type !== 'Borçlandırma') delete b.dueDate; if (b.type !== 'Tahsilat') delete b.method;
    b.amount = Math.round(Number(b.amount) * 100) / 100;
  }
  if (u.role !== 'resident' && !ctx.writable(kind, kind === 'sites' ? { ...b, id } : b)) outOfScope();
  if (method === 'PATCH') d.records[kind] = rows.map(r => (r.id === id ? ({ ...b, id } as Row) : r));
  else rows.push({ ...b, id: d.nextId++ } as Row);
  save(); return { ok: true };
}
