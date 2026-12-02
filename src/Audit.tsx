// İşlem kayıtları: varsayılan son 7 gün; tarih, kişi, işlem türü ve metinle filtrelenir.
// Kayıtlar silinmez; liste sayfa sayfa (25'er) gösterilir.
import { useEffect, useState } from 'react';
import { Search, RotateCcw, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { api } from './api';

type Entry = { id: number; at: number; user_id: number; name: string; action: string; label: string; detail: string };
const ACTIONS: [string, string][] = [['', 'Tüm işlemler'], ['login', 'Girişler'], ['POST', 'Eklemeler'], ['PATCH', 'Düzenlemeler'], ['DELETE', 'Silmeler'], ['task', 'Görevler'], ['units/import', 'Excel yüklemeleri'], ['rating', 'Puanlamalar']];
const iso = (d: Date) => d.toLocaleDateString('sv-SE');

export function AuditPage({ users = [], notify }: { users?: { id: number; name: string; role: string }[]; notify: (m: string) => void }) {
  const weekAgo = iso(new Date(Date.now() - 6 * 864e5));
  const [f, setF] = useState({ from: weekAgo, to: '', user: '', action: '', q: '' });
  const [page, setPage] = useState(1);
  const [res, setRes] = useState<{ rows: Entry[]; page: number; pages: number; count: number; total: number; oldest: number } | null>(null);
  useEffect(() => { setPage(1); }, [f.from, f.to, f.user, f.action, f.q]);
  useEffect(() => {
    const t = setTimeout(async () => {
      const qs = new URLSearchParams([...Object.entries(f).filter(([, v]) => v), ['page', String(page)]] as [string, string][]);
      try { setRes(await api('audit?' + qs.toString())); } catch (e) { notify((e as Error).message); }
    }, 200);
    return () => clearTimeout(t);
  }, [f.from, f.to, f.user, f.action, f.q, page]);
  const filtered = f.from !== weekAgo || f.to || f.user || f.action || f.q;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const go = (p: number) => { if (res && p >= 1 && p <= res.pages) { setPage(p); document.querySelector('.panel.audit')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); } };
  let lastDay = '';
  return <div className="panel audit">
    <div className="audit-filters">
      <label>Başlangıç<input type="date" value={f.from} max={f.to || undefined} onChange={set('from')} /></label>
      <label>Bitiş<input type="date" value={f.to} min={f.from} onChange={set('to')} /></label>
      <label>Kişi<select value={f.user} onChange={set('user')}><option value="">Herkes</option>{users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
      <label>İşlem<select value={f.action} onChange={set('action')}>{ACTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      <label className="audit-q">Ara<span><Search size={15} /><input value={f.q} onChange={set('q')} placeholder="Örn. asansör, A-12" /></span></label>
      {filtered && <button className="link" onClick={() => setF({ from: weekAgo, to: '', user: '', action: '', q: '' })}><RotateCcw size={14} />Son 7 güne dön</button>}
    </div>
    <p className="form-note">{res ? `${res.count} kayıt bulundu` : 'Yükleniyor…'} · Toplam {res?.total ?? 0} kayıt{res?.oldest ? `, en eskisi ${new Date(res.oldest).toLocaleDateString('tr-TR')}` : ''}. Kayıtlar silinmez; daha eskileri için başlangıç tarihini değiştirin.</p>
    <div className="audit-list">{res?.rows.map(r => { const day = new Date(r.at).toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' }); const head = day !== lastDay; lastDay = day;
      return <div key={r.id}>{head && <h4 className="audit-day">{day}</h4>}<div className="audit-row"><time>{new Date(r.at).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}</time><b>{r.label}</b><span>{r.detail}</span><small>{r.name}</small></div></div>; })}
      {res && !res.rows.length && <p className="form-note">Bu filtreye uyan işlem yok.</p>}</div>
    {res && res.pages > 1 && <nav className="pager" aria-label="Sayfalar">
      <button className="icon" aria-label="İlk sayfa" disabled={res.page === 1} onClick={() => go(1)}><ChevronsLeft size={17} /></button>
      <button className="icon" aria-label="Önceki sayfa" disabled={res.page === 1} onClick={() => go(res.page - 1)}><ChevronLeft size={17} /></button>
      <span><b>{res.page}</b> / {res.pages}</span>
      <button className="icon" aria-label="Sonraki sayfa" disabled={res.page === res.pages} onClick={() => go(res.page + 1)}><ChevronRight size={17} /></button>
      <button className="icon" aria-label="Son sayfa" disabled={res.page === res.pages} onClick={() => go(res.pages)}><ChevronsRight size={17} /></button>
    </nav>}
  </div>;
}
