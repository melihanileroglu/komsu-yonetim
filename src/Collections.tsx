// Admin: overdue debt follow-up (tolerance → ihtar → icra takibi), unit account details,
// receipts/follow-up printouts, bulk monthly dues and per-building late-payment settings.
import { useMemo, useState, type ChangeEvent } from 'react';
import { CalendarPlus, Check, FileDown, Gavel, Printer, Receipt, Search, TriangleAlert, Clock, Inbox, X, Percent } from 'lucide-react';
import { Account, Charge, INTEREST_PERIODS, LEGAL_STAGES, Payment, Policy, Row, api, currency, formatDate, monthlyEquivalent, periodName, policyText, sampleInterest, stageTone, today } from './finance';
import { followUpHtml, printDocument, receiptHtml, receiptNumber } from './documents';

type AdminData = { siteName: string; accounts: Record<string, Account>; buildings: Row[]; units: Row[]; [key: string]: any };
type Notify = (message: string) => void;

export function StageBadge({ value }: { value: string }) {
  return <span className={'stage-badge ' + stageTone(value)}><span />{value}</span>;
}

const PDF_HINT = 'Yazdırma penceresinde hedef olarak “PDF olarak kaydet”i seçin.';
/** Print + "save as PDF" buttons. Both open the browser print dialog. */
export function PrintActions({ build, fileName, notify, disabled, compact }: { build: () => string; fileName: string; notify: Notify; disabled?: boolean; compact?: boolean }) {
  return <span className="print-actions">
    <button type="button" className="secondary" disabled={disabled} onClick={() => printDocument(build(), fileName)}><Printer size={15} />{compact ? '' : 'Yazdır'}</button>
    <button type="button" className="secondary" disabled={disabled} onClick={() => { notify(PDF_HINT); printDocument(build(), fileName); }}><FileDown size={15} />{compact ? 'PDF' : 'PDF kaydet'}</button>
  </span>;
}

export function printReceipt(siteName: string, account: Pick<Account, 'unit' | 'name' | 'buildingName'> & { siteName?: string }, payment: Payment) {
  printDocument(receiptHtml(siteName, account, payment), receiptNumber(payment));
}

const unpaid = (a: Account) => a.charges.filter(c => c.remaining > 0);
const followUpCharges = (a: Account) => unpaid(a).filter(c => c.daysLate > 0);

export function CollectionsPage({ data, openAccount, notify }: { data: AdminData; openAccount: (unit: string) => void; notify: Notify }) {
  const [tab, setTab] = useState('Tümü');
  const [building, setBuilding] = useState('Tümü');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const late = useMemo(() => Object.values(data.accounts).filter(a => a.outstanding > 0 && (a.maxDaysLate > 0 || a.legalOverride !== 'Otomatik')).sort((a, b) => b.maxDaysLate - a.maxDaysLate), [data.accounts]);
  const rows = late.filter(a => (tab === 'Tümü' || a.legalStatus === tab) && (building === 'Tümü' || a.building === building) && `${a.unit} ${a.name}`.toLocaleLowerCase('tr').includes(query.toLocaleLowerCase('tr')));
  const sum = (list: Account[]) => list.reduce((s, a) => s + a.totalDue, 0);
  const icons: Record<string, any> = { 'Tolerans süresinde': Clock, 'İhtar': TriangleAlert, 'İcra takibi': Gavel, 'Takip dışı': Inbox };
  const chosen = rows.filter(a => selected.includes(a.unit));
  const toggleAll = () => setSelected(chosen.length === rows.length ? [] : rows.map(a => a.unit));
  return <>
    <div className="stats stage-stats">{LEGAL_STAGES.map(stage => { const list = late.filter(a => a.legalStatus === stage); const Icon = icons[stage]; return <button type="button" className={'stat ' + (tab === stage ? 'selected' : '')} key={stage} onClick={() => setTab(tab === stage ? 'Tümü' : stage)}><div className="stat-top"><span>{stage}</span><span className={'stat-icon tone-' + stageTone(stage)}><Icon size={19} /></span></div><strong>{list.length}<span>daire</span></strong><small>{currency(sum(list))}</small></button>; })}</div>
    <div className="policy-strip">{data.buildings.map(b => <span key={b.id}><b>{b.name}</b>{policyText(b as unknown as Policy)}</span>)}</div>
    <section className="panel records">
      <div className="list-heading"><h3>Geciken borçlar<span className="pill">{rows.length} daire</span></h3>
        <PrintActions disabled={!chosen.length} notify={notify} fileName={'Borc-takip-' + today()} build={() => followUpHtml(data.siteName, chosen.map(a => ({ account: a, charges: followUpCharges(a).length ? followUpCharges(a) : unpaid(a) })))} />
      </div>
      <div className="tabs">{['Tümü', ...LEGAL_STAGES].map(f => <button key={f} onClick={() => setTab(f)} className={tab === f ? 'selected' : ''}>{f}<span>{f === 'Tümü' ? late.length : late.filter(a => a.legalStatus === f).length}</span></button>)}</div>
      <div className="toolbar"><div className="search"><Search size={18} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Daire veya sakin ara…" aria-label="Geciken borçlarda ara" /></div>
        <div className="filter-select"><select aria-label="Bina filtresi" value={building} onChange={e => setBuilding(e.target.value)}><option value="Tümü">Tüm binalar</option>{data.buildings.map(b => <option key={b.id} value={b.code}>{b.name}</option>)}</select></div>
        <span className="result-count">{chosen.length ? `${chosen.length} daire seçildi` : 'Takip çıktısı için daire seçin'}</span></div>
      <div className="table-wrap"><table><thead><tr><th><input type="checkbox" aria-label="Tümünü seç" checked={!!rows.length && chosen.length === rows.length} onChange={toggleAll} /></th>{['DAİRE / SAKİN', 'BİNA', 'GECİKME', 'ANAPARA', 'GECİKME FAİZİ', 'TOPLAM', 'DURUM', ''].map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
        <tbody>{rows.map(a => <tr key={a.unit}><td><input type="checkbox" aria-label={a.unit + ' seç'} checked={selected.includes(a.unit)} onChange={e => setSelected(e.target.checked ? [...selected, a.unit] : selected.filter(u => u !== a.unit))} /></td><td><button className="record-title unit-link" onClick={() => openAccount(a.unit)}><span className="plate small">{a.unit}</span>{a.name}</button></td><td>{a.buildingName || '—'}</td><td><b>{a.maxDaysLate} gün</b></td><td>{currency(a.outstanding)}</td><td>{currency(a.interest)}</td><td><b className="debt">{currency(a.totalDue)}</b></td><td><StageBadge value={a.legalStatus} />{a.legalOverride !== 'Otomatik' && <small>{a.note || 'Elle belirlendi'}</small>}</td><td><button className="secondary" onClick={() => openAccount(a.unit)}>Hesap</button></td></tr>)}</tbody></table>
        {!rows.length && <div className="empty"><Check size={32} /><h3>Geciken borç yok</h3><p>Seçili filtrede vadesi geçmiş borç bulunmuyor.</p></div>}
      </div>
      <div className="table-footer"><span>Durum, son ödeme tarihinden bu yana geçen güne ve dairenin bağlı olduğu binanın kurallarına göre otomatik belirlenir.</span><span>Toplam <b>{currency(sum(rows))}</b></span></div>
    </section>
  </>;
}

export function UnitAccountModal({ data, unit, onClose, refresh, notify }: { data: AdminData; unit: string; onClose: () => void; refresh: () => Promise<void>; notify: Notify }) {
  const account = data.accounts[unit];
  const unitRow = data.units.find(u => u.unit === unit);
  const open = account ? unpaid(account) : [];
  const [selected, setSelected] = useState<number[]>(() => (open.some(c => c.daysLate > 0) ? open.filter(c => c.daysLate > 0) : open).map(c => c.id));
  const [override, setOverride] = useState(account?.legalOverride || 'Otomatik');
  const [saving, setSaving] = useState(false);
  if (!account || !unitRow) return null;
  const chosen = open.filter(c => selected.includes(c.id));
  const saveOverride = async () => {
    setSaving(true);
    try { await api('units/' + unitRow.id, 'PATCH', { ...unitRow, legalStatus: override }); await refresh(); notify('Takip durumu kaydedildi'); }
    catch (e) { notify((e as Error).message); } finally { setSaving(false); }
  };
  return <div className="overlay" onClick={onClose}><section className="modal wide" role="dialog" aria-modal="true" aria-labelledby="account-title" onClick={e => e.stopPropagation()}>
    <div className="modal-head"><div><span className="eyebrow">Daire hesabı, {account.siteName && account.siteName !== account.buildingName ? account.siteName + ' ' : ''}{account.buildingName || 'bina atanmamış'}</span><h2 id="account-title" className="account-title"><span className="plate">{unit}</span>{account.name}</h2></div><button className="icon" aria-label="Kapat" onClick={onClose}><X /></button></div>
    <div className="account-summary"><div>Anapara<b>{currency(account.outstanding)}</b></div><div>Gecikme faizi<b>{currency(account.interest)}</b></div><div>Toplam borç<b className="debt">{currency(account.totalDue)}</b></div><div>En uzun gecikme<b>{account.maxDaysLate} gün</b></div></div>
    <div className="account-status"><div><StageBadge value={account.legalStatus} /><small>{policyText(account.policy)}</small></div>
      <label className="inline-label">Takip durumu<select value={override} onChange={e => setOverride(e.target.value as Account['legalOverride'])}>{['Otomatik', 'İhtar', 'İcra takibi', 'Takip dışı'].map(o => <option key={o} value={o}>{o === 'Otomatik' ? 'Otomatik (kurallara göre)' : o}</option>)}</select></label>
      <button className="secondary" disabled={saving || override === account.legalOverride} onClick={saveOverride}>Kaydet</button></div>
    <div className="section-head"><h3>Ödenmemiş borçlar</h3><PrintActions disabled={!chosen.length} notify={notify} fileName={`Borc-takip-${unit}-${today()}`} build={() => followUpHtml(data.siteName, [{ account, charges: chosen }])} /></div>
    {open.length ? <div className="table-wrap"><table className="compact"><thead><tr><th><input type="checkbox" aria-label="Tüm borçları seç" checked={chosen.length === open.length} onChange={() => setSelected(chosen.length === open.length ? [] : open.map(c => c.id))} /></th><th>DÖNEM</th><th>SON ÖDEME</th><th>GECİKME</th><th>KALAN</th><th>FAİZ</th><th>DURUM</th></tr></thead>
      <tbody>{open.map((c: Charge) => <tr key={c.id}><td><input type="checkbox" aria-label={periodName(c.period) + ' seç'} checked={selected.includes(c.id)} onChange={e => setSelected(e.target.checked ? [...selected, c.id] : selected.filter(id => id !== c.id))} /></td><td><b>{periodName(c.period)}</b><small>{c.title}</small></td><td>{formatDate(c.dueDate)}</td><td>{c.daysLate ? c.daysLate + ' gün' : '—'}</td><td>{currency(c.remaining)}</td><td>{currency(c.interest)}</td><td><StageBadge value={c.stage} /></td></tr>)}</tbody></table></div>
      : <p className="muted-note">Bu dairenin ödenmemiş borcu yok.</p>}
    <div className="section-head"><h3>Tahsilatlar ve makbuzlar</h3></div>
    {account.payments.length ? <div className="receipt-list">{account.payments.map(p => <div key={p.id}><span className="receipt-icon"><Receipt size={17} /></span><span><b>{p.title}</b><small>{formatDate(p.date)} · {p.method || 'Yöntem belirtilmedi'} · {receiptNumber(p)}</small></span><strong>{currency(p.amount)}</strong><PrintActions compact notify={notify} fileName={receiptNumber(p)} build={() => receiptHtml(data.siteName, account, p)} /></div>)}</div>
      : <p className="muted-note">Henüz tahsilat kaydı yok.</p>}
  </section></div>;
}

export function DuesModal({ data, onClose, refresh, notify }: { data: AdminData; onClose: () => void; refresh: () => Promise<void>; notify: Notify }) {
  const now = today();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  return <div className="overlay" onClick={onClose}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="dues-title" onClick={e => e.stopPropagation()}>
    <div className="modal-head"><div><span className="eyebrow">Muhasebe</span><h2 id="dues-title">Aylık aidat borçlandır</h2></div><button className="icon" aria-label="Kapat" onClick={onClose}><X /></button></div>
    <form onSubmit={async e => { e.preventDefault(); setSaving(true); setError(''); try { const r = await api('dues', 'POST', Object.fromEntries(new FormData(e.currentTarget))); await refresh(); notify(`${r.created} daireye aidat borcu eklendi${r.skipped ? `, ${r.skipped} daire atlandı` : ''}`); onClose(); } catch (err) { setError((err as Error).message); } finally { setSaving(false); } }}>
      <div className="fields"><div className="field-grid">
        <label>Aidat dönemi<input name="period" type="month" required defaultValue={now.slice(0, 7)} /></label>
        <label>Son ödeme tarihi<input name="dueDate" type="date" required defaultValue={now.slice(0, 8) + '10'} /></label>
        <label>Bina<select name="building" defaultValue="Tümü"><option value="Tümü">Tüm binalar</option>{data.buildings.map(b => <option key={b.id} value={b.code}>{b.name}</option>)}</select></label>
      </div><p className="form-note">Her daireye, Daireler ekranındaki aylık aidat tutarı kadar borç yazılır. Bu dönem için aidatı zaten yazılmış daireler ve aidatı 0 olan daireler atlanır.</p>
        {error && <p className="error" role="alert">{error}</p>}</div>
      <div className="form-actions"><button type="button" className="secondary" onClick={onClose}>Vazgeç</button><button className="primary" disabled={saving}><CalendarPlus size={16} />{saving ? 'Ekleniyor…' : 'Borçlandır'}</button></div>
    </form></section></div>;
}

/** Building form with a live interest preview. Field names match the server's building record. */
export function BuildingFields({ row }: { row: Row }) {
  const [policy, setPolicy] = useState<Policy>({ toleranceDays: Number(row.toleranceDays ?? 15), enforcementDays: Number(row.enforcementDays ?? 90), interestRate: Number(row.interestRate ?? 5), interestPeriod: row.interestPeriod || 'Aylık' });
  const set = (k: keyof Policy) => (e: ChangeEvent<HTMLInputElement>) => setPolicy({ ...policy, [k]: k === 'interestPeriod' ? e.target.value : Number(e.target.value) });
  const sampleDays = Math.max(policy.toleranceDays + 1, 45);
  const monthly = monthlyEquivalent(policy);
  return <div className="fields">
    <div className="field-grid"><label>Bina adı<input name="name" required maxLength={60} defaultValue={row.name || ''} placeholder="A Blok" /></label><label>Bina kodu<input name="code" required maxLength={10} pattern="[0-9A-Za-zÇĞİÖŞÜçğıöşü]{1,10}" defaultValue={row.code || ''} placeholder="A" /><small className="field-hint">Daire numarasının başındaki harf (A-01 → A)</small></label></div>
    <div className="field-grid"><label>Kat sayısı<input name="floors" type="number" min={1} max={80} step={1} defaultValue={row.floors ?? ''} placeholder="ör. 9" /></label><label>Kattaki daire sayısı<input name="perFloor" type="number" min={1} max={20} step={1} defaultValue={row.perFloor ?? 4} /><small className="field-hint">3B bina görünümünde dairelerin katlara yerleşimi buna göre yapılır (1-4 → 1. kat).</small></label></div>
    <h4 className="field-section"><Clock size={16} />Gecikme ve takip süreleri</h4>
    <div className="field-grid"><label>Tolerans süresi (gün)<input name="toleranceDays" type="number" min={0} max={365} step={1} required value={policy.toleranceDays} onChange={set('toleranceDays')} /><small className="field-hint">Bu süre içinde faiz işlemez; süre aşılınca borç “İhtar” durumuna düşer.</small></label>
      <label>İcra takibi (gecikme günü)<input name="enforcementDays" type="number" min={policy.toleranceDays + 1} max={3650} step={1} required value={policy.enforcementDays} onChange={set('enforcementDays')} /><small className="field-hint">Son ödeme tarihinden bu kadar gün sonra borç “İcra takibi” durumuna geçer.</small></label></div>
    <h4 className="field-section"><Percent size={16} />Gecikme faizi</h4>
    <div className="field-grid"><label>Faiz oranı (%)<input name="interestRate" type="number" min={0} max={100} step={0.01} required value={policy.interestRate} onChange={set('interestRate')} /></label>
      <div className="label-like"><span>Faiz dönemi</span><input type="hidden" name="interestPeriod" value={policy.interestPeriod} /><div className="segmented" role="group" aria-label="Faiz dönemi">{INTEREST_PERIODS.map(p => <button type="button" key={p} aria-pressed={policy.interestPeriod === p} className={policy.interestPeriod === p ? 'selected' : ''} onClick={() => setPolicy({ ...policy, interestPeriod: p })}>{p}</button>)}</div></div></div>
    <div className="interest-preview"><b>Örnek:</b> {currency(1000)} borç {sampleDays} gün gecikirse gecikme faizi <b>{currency(sampleInterest(1000, sampleDays, policy))}</b> olur. {policy.toleranceDays > 0 && `${policy.toleranceDays} gün içinde ödenirse faiz işlemez.`}
      {monthly > 5 && <p className="warn-text"><TriangleAlert size={15} />Bu oran aylık %{monthly.toLocaleString('tr-TR', { maximumFractionDigits: 2 })} ediyor. Kat Mülkiyeti Kanunu (m. 20) aidat gecikmesi için aylık %5 gecikme tazminatı öngörür; yönetim planınızı kontrol edin.</p>}</div>
  </div>;
}
