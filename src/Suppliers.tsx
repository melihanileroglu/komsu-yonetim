// Tedarikçiler: companies that serve the buildings (lift maintenance, cleaning, security …).
// Expenses (Gider) can be linked to a supplier, so spending per supplier is visible here.
import { useState } from 'react';
import { CalendarClock, Star, Truck, Wallet } from 'lucide-react';
import { Row, currency, formatDate, today } from './finance';

export const SUPPLIER_CATEGORIES = ['Asansör', 'Temizlik', 'Güvenlik', 'Bahçe / Peyzaj', 'Elektrik', 'Sıhhi tesisat', 'Isıtma / Doğalgaz', 'Jeneratör', 'Hidrofor / Su', 'Havuz', 'İlaçlama', 'Sigorta', 'Hukuk / İcra', 'Muhasebe', 'Malzeme', 'Diğer'];

export function contractState(s: Row): { label: string; tone: string } {
  if (!s.contractEnd) return { label: 'Sözleşme yok', tone: 'muted' };
  const days = Math.round((Date.parse(s.contractEnd) - Date.parse(today())) / 86400000);
  if (days < 0) return { label: 'Süresi doldu', tone: 'danger' };
  if (days <= 30) return { label: `${days} gün kaldı`, tone: 'warning' };
  return { label: 'Geçerli', tone: 'success' };
}

/** Expenses linked to each supplier: this year's total and the last payment. */
export function supplierSpending(transactions: Row[]) {
  const year = today().slice(0, 4);
  const map = new Map<string, { year: number; total: number; last: string; count: number }>();
  for (const t of transactions) {
    if (t.type !== 'Gider' || !t.supplier) continue;
    const k = String(t.supplier);
    const m = map.get(k) || { year: 0, total: 0, last: '', count: 0 };
    m.total += Number(t.amount); m.count++;
    if (String(t.date).startsWith(year)) m.year += Number(t.amount);
    if (String(t.date) > m.last) m.last = String(t.date);
    map.set(k, m);
  }
  return map;
}

export function SuppliersSummary({ suppliers, transactions }: { suppliers: Row[]; transactions: Row[] }) {
  const spend = supplierSpending(transactions);
  const active = suppliers.filter(s => s.status !== 'Pasif');
  const ending = active.filter(s => ['warning', 'danger'].includes(contractState(s).tone));
  const monthly = active.reduce((t, s) => t + (Number(s.monthlyFee) || 0), 0);
  const yearTotal = [...spend.values()].reduce((t, m) => t + m.year, 0);
  const cats = new Set(active.map(s => s.category)).size;
  return <div className="stats supplier-stats">
    <div className="stat"><div className="stat-top"><span>Aktif tedarikçi</span><span className="stat-icon tone-info"><Truck size={19} /></span></div><strong>{active.length}<span>firma</span></strong><small>{cats} hizmet kategorisi</small></div>
    <div className="stat"><div className="stat-top"><span>Aylık sözleşme bedeli</span><span className="stat-icon tone-success"><Wallet size={19} /></span></div><strong className="money">{currency(monthly)}</strong><small>Aktif sözleşmelerin toplamı</small></div>
    <div className="stat"><div className="stat-top"><span>Bu yıl ödenen</span><span className="stat-icon tone-success"><Wallet size={19} /></span></div><strong className="money">{currency(yearTotal)}</strong><small>Tedarikçiye bağlı giderler</small></div>
    <div className="stat"><div className="stat-top"><span>Sözleşme uyarısı</span><span className="stat-icon tone-warning"><CalendarClock size={19} /></span></div><strong>{ending.length}<span>firma</span></strong><small>Süresi dolan veya 30 gün içinde bitecek</small></div>
  </div>;
}

export function Stars({ value }: { value: number }) {
  return <span className="stars" aria-label={`${value || 0} / 5 puan`}>{[1, 2, 3, 4, 5].map(i => <Star key={i} size={13} className={i <= value ? 'on' : ''} />)}</span>;
}

export function SupplierRow({ r, spending, buildingsLabel }: { r: Row; spending?: { year: number; last: string; count: number }; buildingsLabel: (codes: string[]) => string }) {
  const c = contractState(r);
  return <>
    <td><b>{r.name}</b><small>{r.contactName || 'Yetkili girilmedi'}{r.rating ? <> · <Stars value={Number(r.rating)} /></> : null}</small></td>
    <td><span className="category">{r.category}</span></td>
    <td className="wrap-cell">{buildingsLabel(r.buildings || [])}</td>
    <td>{r.phone || '—'}<small>{r.email || ''}</small></td>
    <td><span className={'stage-badge ' + c.tone}><span />{c.label}</span><small>{r.contractEnd ? 'Bitiş ' + formatDate(r.contractEnd) : ''}</small></td>
    <td>{Number(r.monthlyFee) ? currency(Number(r.monthlyFee)) : '—'}</td>
    <td><b>{currency(spending?.year || 0)}</b><small>{spending?.last ? 'Son ödeme ' + formatDate(spending.last) : 'Ödeme yok'}</small></td>
    <td><span className={'stage-badge ' + (r.status === 'Pasif' ? 'muted' : 'success')}><span />{r.status || 'Aktif'}</span></td>
  </>;
}

export function SupplierFields({ row, buildings, sites }: { row: Row; buildings: Row[]; sites: Row[] }) {
  const [rating, setRating] = useState<number>(Number(row.rating) || 0);
  const [status, setStatus] = useState<string>(row.status || 'Aktif');
  const chosen: string[] = row.buildings || [];
  return <div className="fields">
    <div className="field-grid"><label>Firma adı<input name="name" required maxLength={120} defaultValue={row.name || ''} /></label>
      <label>Hizmet kategorisi<select name="category" defaultValue={row.category || SUPPLIER_CATEGORIES[0]}>{SUPPLIER_CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></label></div>
    <div className="field-grid"><label>Yetkili kişi<input name="contactName" maxLength={80} defaultValue={row.contactName || ''} /></label><label>Telefon<input name="phone" type="tel" maxLength={30} defaultValue={row.phone || ''} /></label>
      <label>E-posta<input name="email" type="email" maxLength={120} defaultValue={row.email || ''} /></label><label>Web sitesi<input name="website" maxLength={120} defaultValue={row.website || ''} placeholder="www.ornek.com.tr" /></label></div>
    <label>Adres<input name="address" maxLength={200} defaultValue={row.address || ''} /></label>
    <h4 className="field-section">Fatura ve ödeme bilgileri</h4>
    <div className="field-grid"><label>Vergi dairesi<input name="taxOffice" maxLength={60} defaultValue={row.taxOffice || ''} /></label><label>Vergi / TC kimlik no<input name="taxNumber" inputMode="numeric" maxLength={11} pattern="\d{10,11}" defaultValue={row.taxNumber || ''} /></label></div>
    <label>IBAN<input name="iban" maxLength={34} defaultValue={row.iban || ''} placeholder="TR00 0000 0000 0000 0000 0000 00" /></label>
    <h4 className="field-section">Sözleşme</h4>
    <div className="field-grid"><label>Başlangıç<input name="contractStart" type="date" defaultValue={row.contractStart || ''} /></label><label>Bitiş<input name="contractEnd" type="date" defaultValue={row.contractEnd || ''} /></label>
      <label>Aylık ücret (₺)<input name="monthlyFee" type="number" min={0} step="0.01" defaultValue={row.monthlyFee ?? ''} /></label>
      <div className="label-like"><span>Durum</span><input type="hidden" name="status" value={status} /><div className="segmented">{['Aktif', 'Pasif'].map(s => <button type="button" key={s} aria-pressed={status === s} className={status === s ? 'selected' : ''} onClick={() => setStatus(s)}>{s}</button>)}</div></div></div>
    <fieldset className="building-checks"><legend>Hizmet verdiği binalar</legend>{sites.map(site => { const list = buildings.filter(b => String(b.site) === String(site.id)); return list.length ? <div className="check-group" key={site.id}><b>{site.name}</b>{list.map(b => <label key={b.id} className="check"><input type="checkbox" name="buildings" value={b.code} defaultChecked={chosen.includes(b.code)} />{b.name}</label>)}</div> : null; })}</fieldset>
    <div className="label-like"><span>Hizmet puanı</span><input type="hidden" name="rating" value={rating || ''} /><div className="star-input">{[1, 2, 3, 4, 5].map(i => <button type="button" key={i} aria-label={i + ' puan'} className={i <= rating ? 'on' : ''} onClick={() => setRating(i === rating ? 0 : i)}><Star size={20} /></button>)}</div></div>
    <label>Notlar<textarea name="notes" rows={3} maxLength={2000} defaultValue={row.notes || ''} /></label>
  </div>;
}
