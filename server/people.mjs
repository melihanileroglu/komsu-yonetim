// Kişi bilgileri: telefon, T.C. kimlik no ve Excel ile toplu sakin yükleme kuralları.
// Sunucu (server/index.mjs), tarayıcı demosu (src/demo/backend.ts) ve yükleme önizlemesi aynı kuralları kullanır.

/** Turkish mobile number as 10 digits (5XXXXXXXXX), or '' when it is not a valid mobile number. */
export function normalizePhone(value) {
  let d = String(value ?? '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('90')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^5\d{9}$/.test(d) ? d : '';
}
export const formatPhone = d => (d ? `0 ${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6, 8)} ${d.slice(8)}` : '');
export const maskPhone = d => (d ? `0 ${d.slice(0, 3)} *** ** ${d.slice(8)}` : '');

/** T.C. kimlik numarası: 11 hane, ilk hane 0 değil, 10. ve 11. haneler kontrol hanesi. */
export function validTc(value) {
  const s = String(value ?? '').replace(/\D/g, '');
  if (!/^[1-9]\d{10}$/.test(s)) return false;
  const n = [...s].map(Number);
  const d10 = (((n[0] + n[2] + n[4] + n[6] + n[8]) * 7 - (n[1] + n[3] + n[5] + n[7])) % 10 + 10) % 10;
  return d10 === n[9] && n.slice(0, 10).reduce((a, b) => a + b, 0) % 10 === n[10];
}
export const maskTc = s => (s ? String(s).slice(0, 3) + '•••••' + String(s).slice(8) : '');

/** Excel şablonunun sütunları. key: kayıt alanı, names: başlıkta kabul edilen yazımlar. */
export const IMPORT_COLUMNS = [
  { key: 'firstName', title: 'Adı', names: ['adı', 'ad', 'isim'], required: true },
  { key: 'lastName', title: 'Soyadı', names: ['soyadı', 'soyad'], required: true },
  { key: 'unitNo', title: 'Daire No', names: ['daire no', 'daire', 'daire numarası', 'kapı no'], required: true },
  { key: 'tc', title: 'T.C. Kimlik No', names: ['t.c. kimlik no', 'tc kimlik no', 'tc', 'tckn', 'kimlik no', 't.c. kimlik numarası'] },
  { key: 'phone', title: 'Cep Telefonu', names: ['cep telefonu', 'telefon', 'gsm', 'cep'] },
  { key: 'email', title: 'E-posta', names: ['e-posta', 'eposta', 'email', 'e-mail'] },
  { key: 'type', title: 'Sakin Türü', names: ['sakin türü', 'tür', 'durum', 'malik / kiracı'] },
  { key: 'dues', title: 'Aylık Aidat (TL)', names: ['aylık aidat (tl)', 'aylık aidat', 'aidat'] },
];
const norm = s => String(s ?? '').toLocaleLowerCase('tr').replace(/\s+/g, ' ').trim();

/** Maps a header row to column keys. Returns { map: index→key, missing: titles of required columns not found }. */
export function mapHeaders(header) {
  const map = {};
  header.forEach((h, i) => { const c = IMPORT_COLUMNS.find(col => col.names.includes(norm(h))); if (c && !Object.values(map).includes(c.key)) map[i] = c.key; });
  const found = new Set(Object.values(map));
  return { map, missing: IMPORT_COLUMNS.filter(c => c.required && !found.has(c.key)).map(c => c.title) };
}
/** Table (array of rows, first row = header) → objects keyed by column key. Empty rows are skipped. */
export function tableToRows(table) {
  const [header = [], ...body] = table;
  const { map, missing } = mapHeaders(header);
  const rows = body.map((cells, i) => ({ line: i + 2, ...Object.fromEntries(Object.entries(map).map(([idx, key]) => [key, String(cells[idx] ?? '').trim()])) }))
    .filter(r => IMPORT_COLUMNS.some(c => r[c.key]));
  return { rows, missing };
}

const pad = n => String(n).padStart(2, '0');
/** "12", "A-12", "a12" → "A-12" for building A. */
export function unitCode(buildingCode, value) {
  const v = String(value ?? '').trim().toLocaleUpperCase('tr').replace(/\s+/g, '');
  if (!v) return '';
  if (/^\d+$/.test(v)) return `${buildingCode}-${pad(Number(v))}`;
  const m = v.match(/^(.+?)-?(\d+)$/);
  if (m && m[1] === buildingCode) return `${buildingCode}-${pad(Number(m[2]))}`;
  return v.includes('-') ? v : '';
}
const TYPES = { 'ev sahibi': 'Ev sahibi', malik: 'Ev sahibi', sahibi: 'Ev sahibi', kiracı: 'Kiracı', kiraci: 'Kiracı' };

/**
 * Checks imported rows against one building. existingUnits: the building's current unit rows.
 * Returns items with action 'create' | 'update' and a list of errors (items with errors are not imported).
 */
export function validateImport(rows, { building, existingUnits = [], defaultDues = 0 }) {
  const seen = new Map();
  const items = rows.map(r => {
    const errors = [];
    const unit = unitCode(building, r.unitNo);
    if (!r.firstName || !r.lastName) errors.push('Ad ve soyad gerekli');
    if (!unit) errors.push(`Daire numarası “${r.unitNo || ''}” anlaşılamadı`);
    else if (!unit.startsWith(building + '-')) errors.push(`${unit} bu binaya ait değil`);
    const tc = String(r.tc || '').replace(/\D/g, '');
    if (r.tc && !validTc(tc)) errors.push('T.C. kimlik numarası geçersiz');
    const phone = normalizePhone(r.phone);
    if (r.phone && !phone) errors.push('Cep telefonu 05XX XXX XX XX biçiminde olmalı');
    if (r.email && !/^\S+@\S+\.\S+$/.test(r.email)) errors.push('E-posta geçersiz');
    const type = r.type ? TYPES[norm(r.type)] : 'Ev sahibi';
    if (!type) errors.push('Sakin türü “Ev sahibi” veya “Kiracı” olmalı');
    const duesText = String(r.dues || '').replace(/\s|₺|TL/gi, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
    const dues = duesText ? Number(duesText) : null;
    if (dues !== null && !(dues >= 0)) errors.push('Aylık aidat sayı olmalı');
    if (unit) { if (seen.has(unit)) errors.push(`${unit} listede ${seen.get(unit)}. satırda da var`); else seen.set(unit, r.line); }
    const existing = existingUnits.find(u => u.unit === unit);
    return { line: r.line, unit, name: `${r.firstName || ''} ${r.lastName || ''}`.trim(), tc, phone, email: r.email || '', type: type || 'Ev sahibi', dues: dues ?? existing?.dues ?? defaultDues, action: existing ? 'update' : 'create', id: existing?.id, errors };
  });
  return { items, valid: items.filter(i => !i.errors.length) };
}
/** Unit record fields written by an import (an update keeps the unit's other fields). */
export const importedUnit = (item, building) => ({ name: item.name, unit: item.unit, building, type: item.type, phone: formatPhone(item.phone), tc: item.tc, email: item.email, dues: Number(item.dues) || 0 });

/** Six-digit one-time code. */
export const otpCode = rand => String(Math.floor(rand() * 1e6)).padStart(6, '0');
export const OTP_TTL_MS = 5 * 60 * 1000, OTP_MAX_ATTEMPTS = 5;
export const otpMessage = (code, purpose) => `Komşu ${purpose === 'register' ? 'kayıt' : 'giriş'} doğrulama kodunuz: ${code}. Kodu kimseyle paylaşmayın.`;
