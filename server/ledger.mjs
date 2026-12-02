// Money is allocated as integer kuruş. Legacy payments without a period use FIFO.
//
// Late payment policy (per building):
//   toleranceDays   – days after the due date during which no interest is charged and
//                     no legal stage is opened ("Tolerans süresinde").
//   enforcementDays – days after the due date from which the debt moves to "İcra takibi".
//                     Between toleranceDays and enforcementDays the debt is in "İhtar".
//   interestRate    – percentage per interestPeriod ('Günlük' | 'Aylık' | 'Yıllık').
// Interest is simple interest on the remaining principal of each overdue charge, counted
// from the due date once the tolerance period has been exceeded. It is calculated on the
// fly as of `today` and is not written to the ledger.

export const STAGES = ['Güncel', 'Tolerans süresinde', 'İhtar', 'İcra takibi'];
export const INTEREST_PERIODS = { 'Günlük': 1, 'Aylık': 30, 'Yıllık': 365 };
export const DEFAULT_POLICY = { toleranceDays: 0, enforcementDays: 90, interestRate: 0, interestPeriod: 'Aylık' };

const istanbulToday = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
const dayNumber = iso => Math.floor(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000);
export const daysBetween = (from, to) => dayNumber(to) - dayNumber(from);

export function normalizePolicy(policy = {}) {
  const num = (v, d) => (v === undefined || v === null || v === '' || !Number.isFinite(Number(v)) ? d : Number(v));
  const p = {
    toleranceDays: Math.max(0, Math.round(num(policy.toleranceDays, DEFAULT_POLICY.toleranceDays))),
    enforcementDays: Math.max(0, Math.round(num(policy.enforcementDays, DEFAULT_POLICY.enforcementDays))),
    interestRate: Math.max(0, num(policy.interestRate, DEFAULT_POLICY.interestRate)),
    interestPeriod: INTEREST_PERIODS[policy.interestPeriod] ? policy.interestPeriod : DEFAULT_POLICY.interestPeriod,
  };
  if (p.enforcementDays <= p.toleranceDays) p.enforcementDays = p.toleranceDays + 1;
  return p;
}

export function stageFor(daysLate, policy) {
  if (daysLate <= 0) return 'Güncel';
  if (daysLate <= policy.toleranceDays) return 'Tolerans süresinde';
  if (daysLate < policy.enforcementDays) return 'İhtar';
  return 'İcra takibi';
}

export function accountStatement(records, today = istanbulToday(), rawPolicy = DEFAULT_POLICY) {
  const policy = normalizePolicy(rawPolicy);
  const cents = value => Math.round(Number(value) * 100);
  const periodOf = row => row.period || String(row.date || '').slice(0, 7);
  const charges = records.filter(r => r.type === 'Borçlandırma').map(r => ({ ...r, period: periodOf(r), remainingCents: cents(r.amount) })).sort((a, b) => String(a.date).localeCompare(String(b.date)) || a.id - b.id);
  const payments = records.filter(r => r.type === 'Tahsilat').sort((a, b) => String(a.date).localeCompare(String(b.date)) || a.id - b.id).map(payment => {
    let left = cents(payment.amount);
    const allocations = [];
    for (const charge of charges) {
      if (payment.period && payment.period !== charge.period) continue;
      const applied = Math.min(left, charge.remainingCents);
      if (applied <= 0) continue;
      charge.remainingCents -= applied;
      left -= applied;
      allocations.push({ chargeId: charge.id, period: charge.period, amount: applied / 100 });
    }
    return { ...payment, period: periodOf(payment), allocations, credit: left / 100 };
  });

  // Delay, interest and legal stage per charge.
  for (const charge of charges) {
    const daysLate = charge.remainingCents > 0 && charge.dueDate ? Math.max(0, daysBetween(charge.dueDate, today)) : 0;
    const interestCents = daysLate > policy.toleranceDays && policy.interestRate > 0
      ? Math.round(charge.remainingCents * policy.interestRate / 100 * daysLate / INTEREST_PERIODS[policy.interestPeriod])
      : 0;
    Object.assign(charge, { daysLate, interestCents, stage: stageFor(daysLate, policy) });
  }

  const months = new Map();
  const month = p => {
    if (!months.has(p)) months.set(p, { period: p, charged: 0, paid: 0, remaining: 0, interest: 0, daysLate: 0, dueDate: '', overdue: false, stage: 'Güncel' });
    return months.get(p);
  };
  for (const charge of charges) {
    const m = month(charge.period);
    m.charged += cents(charge.amount); m.remaining += charge.remainingCents; m.interest += charge.interestCents;
    if (charge.dueDate && (!m.dueDate || charge.dueDate < m.dueDate)) m.dueDate = charge.dueDate;
    if (charge.remainingCents > 0 && charge.dueDate && charge.dueDate < today) m.overdue = true;
    if (charge.daysLate > m.daysLate) { m.daysLate = charge.daysLate; m.stage = charge.stage; }
  }
  for (const payment of payments) {
    for (const allocation of payment.allocations) month(allocation.period).paid += cents(allocation.amount);
    if (payment.credit > 0) month(payment.period);
  }
  const monthly = [...months.values()].map(m => ({ ...m, charged: m.charged / 100, paid: m.paid / 100, remaining: m.remaining / 100, interest: m.interest / 100, status: m.charged === 0 ? 'Avans' : m.remaining === 0 ? 'Ödendi' : m.overdue ? 'Gecikmiş' : m.paid > 0 ? 'Kısmi ödeme' : 'Ödeme bekliyor' })).sort((a, b) => b.period.localeCompare(a.period));
  const charged = charges.reduce((sum, c) => sum + cents(c.amount), 0);
  const paid = payments.reduce((sum, p) => sum + cents(p.amount), 0);
  const outstanding = charges.reduce((sum, c) => sum + c.remainingCents, 0);
  const interest = charges.reduce((sum, c) => sum + c.interestCents, 0);
  const maxDaysLate = charges.reduce((max, c) => Math.max(max, c.daysLate), 0);
  return {
    monthly,
    payments: payments.reverse(),
    charges: charges.map(({ remainingCents, interestCents, ...c }) => ({ ...c, remaining: remainingCents / 100, interest: interestCents / 100 })).reverse(),
    charged: charged / 100,
    paid: paid / 100,
    balance: (charged - paid) / 100,
    outstanding: outstanding / 100,
    credit: payments.reduce((sum, p) => sum + cents(p.credit), 0) / 100,
    overdue: charges.filter(c => c.dueDate && c.dueDate < today).reduce((sum, c) => sum + c.remainingCents, 0) / 100,
    interest: interest / 100,
    totalDue: (outstanding + interest) / 100,
    maxDaysLate,
    stage: stageFor(maxDaysLate, policy),
    policy,
  };
}
