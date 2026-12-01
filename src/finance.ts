// Shared finance types and helpers used by the admin panel and the resident portal.
export type Row = { id: number; [key: string]: any };
export type Allocation = { chargeId: number; period: string; amount: number };
export type Payment = Row & { title: string; amount: number; date: string; period: string; method?: string; allocations: Allocation[]; credit: number };
export type Charge = Row & { title: string; amount: number; period: string; dueDate?: string; remaining: number; interest: number; daysLate: number; stage: Stage };
export type Monthly = { period: string; charged: number; paid: number; remaining: number; interest: number; daysLate: number; dueDate: string; status: string; overdue: boolean; stage: Stage };
export type Policy = { toleranceDays: number; enforcementDays: number; interestRate: number; interestPeriod: InterestPeriod };
export type Stage = 'Güncel' | 'Tolerans süresinde' | 'İhtar' | 'İcra takibi';
export type LegalStatus = Stage | 'Takip dışı';
export type InterestPeriod = 'Günlük' | 'Aylık' | 'Yıllık';
export type Account = {
  unit: string; name: string; note?: string; building: string; buildingName: string; site?: string; siteName?: string;
  monthly: Monthly[]; payments: Payment[]; charges: Charge[];
  charged: number; paid: number; balance: number; outstanding: number; credit: number; overdue: number;
  interest: number; totalDue: number; maxDaysLate: number; stage: Stage; policy: Policy;
  legalOverride: 'Otomatik' | LegalStatus; legalStatus: LegalStatus;
};

export const INTEREST_PERIODS: InterestPeriod[] = ['Günlük', 'Aylık', 'Yıllık'];
export const PERIOD_DAYS: Record<InterestPeriod, number> = { 'Günlük': 1, 'Aylık': 30, 'Yıllık': 365 };
export const LEGAL_STAGES: LegalStatus[] = ['Tolerans süresinde', 'İhtar', 'İcra takibi', 'Takip dışı'];

export const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
export const currency = (n: number) => new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' }).format(n || 0);
export const formatDate = (s?: string) => s ? new Intl.DateTimeFormat('tr-TR').format(new Date(s + 'T12:00:00')) : 'Belirtilmedi';
export const periodName = (s?: string) => s ? new Intl.DateTimeFormat('tr-TR', { month: 'long', year: 'numeric' }).format(new Date(s + '-01T12:00:00')) : 'Dönem belirtilmedi';
export const shortPeriod = (s: string) => new Intl.DateTimeFormat('tr-TR', { month: 'short' }).format(new Date(s + '-01T12:00:00'));

/** CSS modifier for a legal stage badge. */
export const stageTone = (stage: string) => stage === 'İcra takibi' ? 'danger' : stage === 'İhtar' ? 'warning' : stage === 'Tolerans süresinde' ? 'info' : stage === 'Takip dışı' ? 'muted' : 'success';

/** Same formula as server/ledger.mjs, used for the live preview in the building form. */
export function sampleInterest(principal: number, days: number, policy: Policy) {
  if (days <= policy.toleranceDays || policy.interestRate <= 0) return 0;
  return Math.round(principal * 100 * policy.interestRate / 100 * days / PERIOD_DAYS[policy.interestPeriod]) / 100;
}
/** Interest rate expressed per month, for comparing against the legal monthly limit. */
export const monthlyEquivalent = (p: Policy) => p.interestRate * 30 / PERIOD_DAYS[p.interestPeriod];
export const policyText = (p: Policy) => `Tolerans ${p.toleranceDays} gün · ${p.enforcementDays}. günden itibaren icra takibi · ${p.interestPeriod.toLocaleLowerCase('tr')} %${p.interestRate.toLocaleString('tr-TR')} gecikme faizi`;

const ones = ['', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz'];
const tens = ['', 'on', 'yirmi', 'otuz', 'kırk', 'elli', 'altmış', 'yetmiş', 'seksen', 'doksan'];
function threeDigits(n: number) {
  const h = Math.floor(n / 100), t = Math.floor((n % 100) / 10), o = n % 10;
  return (h ? (h === 1 ? '' : ones[h]) + 'yüz' : '') + tens[t] + ones[o];
}
function integerWords(n: number) {
  if (n === 0) return 'sıfır';
  const scales = ['', 'bin', 'milyon', 'milyar', 'trilyon'];
  let words = '', i = 0;
  while (n > 0) {
    const chunk = n % 1000;
    if (chunk) words = (i === 1 && chunk === 1 ? '' : threeDigits(chunk)) + scales[i] + words;
    n = Math.floor(n / 1000); i++;
  }
  return words;
}
/** "Yalnız ikibinyüzelli Türk lirası otuz kuruş" style amount text used on receipts. */
export function amountInWords(amount: number) {
  const totalCents = Math.round(Math.abs(amount) * 100);
  const lira = Math.floor(totalCents / 100), kurus = totalCents % 100;
  return 'Yalnız ' + integerWords(lira) + ' Türk lirası' + (kurus ? ' ' + integerWords(kurus) + ' kuruş' : '') + '.';
}

export async function api(url: string, method = 'GET', body?: unknown) {
  const r = await fetch('/api/' + url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const d = await r.json();
  if (!r.ok) throw Error(d.error || 'Bağlantı hatası');
  return d;
}
