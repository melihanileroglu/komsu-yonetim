// Money is allocated as integer kuruş. Legacy payments without a period use FIFO.
export function accountStatement(records, today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' })) {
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
  const months = new Map();
  const month = p => {
    if (!months.has(p)) months.set(p, { period: p, charged: 0, paid: 0, remaining: 0, dueDate: '', overdue: false });
    return months.get(p);
  };
  for (const charge of charges) {
    const m = month(charge.period);
    m.charged += cents(charge.amount); m.remaining += charge.remainingCents;
    if (charge.dueDate && (!m.dueDate || charge.dueDate < m.dueDate)) m.dueDate = charge.dueDate;
    if (charge.remainingCents > 0 && charge.dueDate && charge.dueDate < today) m.overdue = true;
  }
  for (const payment of payments) {
    for (const allocation of payment.allocations) month(allocation.period).paid += cents(allocation.amount);
    if (payment.credit > 0) month(payment.period);
  }
  const monthly = [...months.values()].map(m => ({ ...m, charged: m.charged / 100, paid: m.paid / 100, remaining: m.remaining / 100, status: m.charged === 0 ? 'Avans' : m.remaining === 0 ? 'Ödendi' : m.overdue ? 'Gecikmiş' : m.paid > 0 ? 'Kısmi ödeme' : 'Ödeme bekliyor' })).sort((a, b) => b.period.localeCompare(a.period));
  const charged = charges.reduce((sum, c) => sum + cents(c.amount), 0);
  const paid = payments.reduce((sum, p) => sum + cents(p.amount), 0);
  return { monthly, payments: payments.reverse(), charged: charged / 100, paid: paid / 100, balance: (charged - paid) / 100, outstanding: charges.reduce((sum, c) => sum + c.remainingCents, 0) / 100, credit: payments.reduce((sum, p) => sum + cents(p.credit), 0) / 100, overdue: charges.filter(c => c.dueDate && c.dueDate < today).reduce((sum, c) => sum + c.remainingCents, 0) / 100 };
}
