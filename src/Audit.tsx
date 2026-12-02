// İşlem kayıtları: varsayılan son 7 gün; tarih, kişi, işlem türü ve metinle filtrelenir; eski kayıtlar temizlenebilir.
import { useEffect, useState } from 'react';
import { Search, Trash2, RotateCcw } from 'lucide-react';
import { api } from './api';

type Entry = { id: number; at: number; user_id: number; name: string; action: string; label: string; detail: string };
const ACTIONS: [string, string][] = [['', 'Tüm işlemler'], ['login', 'Girişler'], ['POST', 'Eklemeler'], ['PATCH', 'Düzenlemeler'], ['DELETE', 'Silmeler'], ['task', 'Görevler'], ['units/import', 'Excel yüklemeleri'], ['rating', 'Puanlamalar']];
const iso = (d: Date) => d.toLocaleDateString('sv-SE');

export function AuditPage({ users = [], notify }: { users?: { id: number; name: string; role: string }[]; notify: (m: string) => void }) {
  const weekAgo = iso(new Date(Date.now() - 6 * 864e5));
  const [f, setF] = useState({ from: weekAgo, to: '', user: '', action: '', q: '' });
  const [rows, setRows] = useState<Entry[] | null>(null); const [meta, setMeta] = useState({ total: 0, oldest: 0 }); const [purge, setPurge] = useState('90');
  const load = async () => { const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]); try { const r = await api('audit?' + qs.toString()); setRows(r.rows); setMeta({ total: r.total, oldest: r.oldest }); } catch (e) { notify((e as Error).message); setRows([]); } };
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [f.from, f.to, f.user, f.action, f.q]);
  const filtered = f.from !== weekAgo || f.to || f.user || f.action || f.q;
  const doPurge = async () => { if (!confirm(`${purge} günden eski işlem kayıtları kalıcı olarak silinsin mi?`)) return; try { const r = await api('audit/purge', 'POST', { days: Number(purge) }); notify(`${r.removed} eski kayıt silindi`); load(); } catch (e) { notify((e as Error).message); } };
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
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
    <p className="form-note">{rows ? `${rows.length} kayıt gösteriliyor${rows.length >= 500 ? ' (ilk 500)' : ''}` : 'Yükleniyor…'} · Toplam {meta.total} kayıt{meta.oldest ? `, en eskisi ${new Date(meta.oldest).toLocaleDateString('tr-TR')}` : ''}. Daha eski kayıtlar için başlangıç tarihini değiştirin.</p>
    <div className="audit-list">{rows?.map(r => { const day = new Date(r.at).toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' }); const head = day !== lastDay; lastDay = day;
      return <div key={r.id}>{head && <h4 className="audit-day">{day}</h4>}<div className="audit-row"><time>{new Date(r.at).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}</time><b>{r.label}</b><span>{r.detail}</span><small>{r.name}</small></div></div>; })}
      {rows && !rows.length && <p className="form-note">Bu filtreye uyan işlem yok.</p>}</div>
    <div className="audit-purge"><span>Eski kayıtları temizle:</span><select value={purge} onChange={e => setPurge(e.target.value)} aria-label="Temizlenecek süre"><option value="7">7 günden eski</option><option value="30">30 günden eski</option><option value="90">90 günden eski</option><option value="365">1 yıldan eski</option></select><button className="secondary danger" onClick={doPurge}><Trash2 size={15} />Temizle</button></div>
  </div>;
}
