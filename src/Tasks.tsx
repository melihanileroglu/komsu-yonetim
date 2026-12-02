// Görevler: yönetici talebi veya yeni bir işi görevliye (bina, temizlik, teknik) atar; görevli kendi ekranından durumu günceller.
import { useMemo, useState } from 'react';
import { Plus, Clock, CheckCircle2, CircleDot, AlertTriangle, Trash2, LogOut, MessageCircle, ClipboardList, Building2, CalendarDays } from 'lucide-react';
import { api } from './api';
import { PhotoStrip } from './Photos';
import { NotificationBell, type Note } from './Notifications';
import Messages, { unreadCount } from './Messages';
import { useBack, useStatusBar } from './native';

type Row = { id: number; [k: string]: any };
const STATUS = ['Açık', 'Yapılıyor', 'Tamamlandı'] as const;
const ICON = { 'Açık': CircleDot, 'Yapılıyor': Clock, 'Tamamlandı': CheckCircle2 } as const;
const tone = (s: string) => s === 'Tamamlandı' ? 'done' : s === 'Yapılıyor' ? 'doing' : 'open';
const dueText = (d: string) => { if (!d) return ''; const days = Math.round((Date.parse(d + 'T12:00:00') - Date.now()) / 864e5); return days < 0 ? `${-days} gün gecikti` : days === 0 ? 'bugün' : days === 1 ? 'yarın' : new Date(d + 'T12:00:00').toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' }); };

export function TaskModal({ data, preset, onClose, onSaved, notify }: { data: any; preset?: Row | null; onClose: () => void; onSaved: () => void; notify: (m: string) => void }) {
  const staff: Row[] = (data.users || []).filter((u: Row) => u.role === 'staff');
  const reqBuilding = preset?.unit ? (data.units || []).find((u: Row) => u.unit === preset.unit)?.building : '';
  const [building, setBuilding] = useState<string>(reqBuilding || data.buildings?.[0]?.code || '');
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const here = staff.filter(s => (s.buildings || []).includes(building));
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)); setBusy(true); setError('');
    try { await api('tasks', 'POST', { ...f, building, request: preset?.id || null }); notify(`Görev ${staff.find(s => s.id === Number(f.assignee))?.name || 'görevliye'} atandı; bildirim gönderildi.`); onSaved(); onClose(); }
    catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  return <div className="overlay" onMouseDown={e => e.target === e.currentTarget && onClose()}><form className="modal task-modal" onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="task-title">
    <div className="modal-head"><div><h2 id="task-title">{preset ? 'Talebi göreve dönüştür' : 'Yeni görev'}</h2><p>Görevliye uygulamada ve SMS ile bildirim gider.</p></div></div>
    <div className="form-grid">
      {preset && <div className="task-from"><small>Talep #{String(preset.id).padStart(4, '0')} · Daire {preset.unit}</small><b>{preset.title}</b><span>{preset.description}</span></div>}
      <label>Görev başlığı<input name="title" required maxLength={120} defaultValue={preset?.title || ''} /></label>
      <label>Görevliye not<textarea name="description" rows={3} maxLength={1000} defaultValue={preset ? `Daire ${preset.unit}: ${preset.description || ''}`.slice(0, 1000) : ''} /></label>
      {!preset && <label>Bina<select value={building} onChange={e => setBuilding(e.target.value)}>{(data.buildings || []).map((b: Row) => <option key={b.code} value={b.code}>{b.name}</option>)}</select></label>}
      <label>Görevli<select name="assignee" required defaultValue="">{here.length ? <><option value="" disabled>Seçin</option>{here.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</> : <option value="" disabled>Bu binada görevli yok</option>}</select></label>
      {!here.length && <p className="form-note">Kullanıcılar sayfasından “Görevli” yetkisiyle hesap açın (bina, temizlik, teknik görevlisi).</p>}
      <div className="field-grid"><label>Son tarih<input type="date" name="due" min={new Date().toLocaleDateString('sv-SE')} /></label><label>Öncelik<select name="priority" defaultValue={preset?.priority === 'Yüksek' || preset?.priority === 'Acil' ? 'Acil' : 'Normal'}><option>Normal</option><option>Acil</option></select></label></div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
    <div className="form-actions"><button type="button" className="secondary" onClick={onClose}>Vazgeç</button><button className="primary" disabled={busy || !here.length}>{busy ? 'Atanıyor…' : 'Görevi ata'}</button></div>
  </form></div>;
}

function TaskCard({ t, data, canManage, staffView, refresh, notify }: { t: Row; data: any; canManage: boolean; staffView?: boolean; refresh: () => Promise<void>; notify: (m: string) => void }) {
  const [note, setNote] = useState(t.note || ''); const [busy, setBusy] = useState(false); const [ask, setAsk] = useState(false);
  const req: Row | undefined = t.request ? (data.requests || []).find((r: Row) => r.id === t.request) : undefined;
  const bName = (data.buildings || []).find((b: Row) => b.code === t.building)?.name || t.building;
  const set = async (status: string) => { setBusy(true); try { await api('tasks/' + t.id, 'PATCH', { status, note }); notify(status === 'Tamamlandı' ? 'Görev tamamlandı; yönetime bildirildi.' : `Durum: ${status}`); setAsk(false); await refresh(); } catch (e) { notify((e as Error).message); } finally { setBusy(false); } };
  const remove = async () => { if (!confirm('Görev silinsin mi?')) return; try { await api('tasks/' + t.id, 'DELETE'); await refresh(); } catch (e) { notify((e as Error).message); } };
  const Icon = ICON[t.status as keyof typeof ICON] || CircleDot; const late = t.due && t.status !== 'Tamamlandı' && Date.parse(t.due + 'T23:59:59') < Date.now();
  return <article className={'task-card ' + tone(t.status)}>
    <header><span className={'task-status ' + tone(t.status)}><Icon size={14} />{t.status}</span>{t.priority === 'Acil' && <span className="task-urgent"><AlertTriangle size={13} />Acil</span>}{canManage && <button className="icon task-del" aria-label="Görevi sil" onClick={remove}><Trash2 size={15} /></button>}</header>
    <h3>{t.title}</h3>
    {t.description && <p>{t.description}</p>}
    {req && <div className="task-req"><small>Sakin talebi · Daire {req.unit}</small><b>{req.title}</b><PhotoStrip ids={req.photos} /></div>}
    <div className="task-meta"><span><Building2 size={13} />{bName}</span>{t.due && <span className={late ? 'late' : ''}><CalendarDays size={13} />{dueText(t.due)}</span>}{!staffView && <span>{t.assigneeName}</span>}</div>
    {t.note && !ask && <p className="task-note">“{t.note}”</p>}
    {(staffView || canManage) && t.status !== 'Tamamlandı' && (ask ? <div className="task-done"><label>Ne yapıldı? <small>(yönetime ve sakine iletilir)</small><textarea rows={2} maxLength={500} value={note} onChange={e => setNote(e.target.value)} placeholder="Örn. ampul değiştirildi" /></label><div><button className="secondary" onClick={() => setAsk(false)}>Vazgeç</button><button className="primary" disabled={busy} onClick={() => set('Tamamlandı')}>Tamamlandı olarak işaretle</button></div></div>
      : <div className="task-actions">{t.status === 'Açık' && <button className="secondary" disabled={busy} onClick={() => set('Yapılıyor')}>İşe başladım</button>}<button className="primary" disabled={busy} onClick={() => setAsk(true)}>Tamamlandı</button></div>)}
    {t.status === 'Tamamlandı' && canManage && <button className="link task-reopen" onClick={() => set('Açık')}>Yeniden aç</button>}
  </article>;
}

export function TasksPage({ data, refresh, notify }: { data: any; refresh: () => Promise<void>; notify: (m: string) => void }) {
  const [filter, setFilter] = useState<'Aktif' | 'Tamamlandı' | 'Tümü'>('Aktif'); const [modal, setModal] = useState(false); const [who, setWho] = useState('');
  const tasks: Row[] = data.tasks || [];
  const staff: Row[] = (data.users || []).filter((u: Row) => u.role === 'staff');
  const shown = useMemo(() => tasks.filter(t => (filter === 'Tümü' || (filter === 'Aktif' ? t.status !== 'Tamamlandı' : t.status === 'Tamamlandı')) && (!who || String(t.assignee) === who)).sort((a, b) => (a.status === 'Tamamlandı' ? 1 : 0) - (b.status === 'Tamamlandı' ? 1 : 0) || (a.priority === 'Acil' ? -1 : 0) - (b.priority === 'Acil' ? -1 : 0) || String(a.due || '9').localeCompare(String(b.due || '9'))), [tasks, filter, who]);
  const count = (s: string) => tasks.filter(t => t.status === s).length;
  return <>
    <div className="task-summary">{STATUS.map(s => { const Icon = ICON[s]; return <div key={s} className={'task-sum ' + tone(s)}><Icon size={18} /><b>{count(s)}</b><span>{s}</span></div>; })}<div className="task-sum staff"><b>{staff.length}</b><span>görevli</span></div></div>
    <div className="toolbar task-toolbar"><div className="segmented" role="tablist">{(['Aktif', 'Tamamlandı', 'Tümü'] as const).map(f => <button key={f} role="tab" aria-selected={filter === f} className={filter === f ? 'active' : ''} onClick={() => setFilter(f)}>{f}</button>)}</div>
      <select value={who} onChange={e => setWho(e.target.value)} aria-label="Görevliye göre"><option value="">Tüm görevliler</option>{staff.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
      <button className="primary" onClick={() => setModal(true)}><Plus size={17} />Yeni görev</button></div>
    {shown.length ? <div className="task-grid">{shown.map(t => <TaskCard key={t.id} t={t} data={data} canManage refresh={refresh} notify={notify} />)}</div>
      : <div className="empty-state panel"><ClipboardList size={28} /><b>{filter === 'Aktif' ? 'Açık görev yok' : 'Görev bulunamadı'}</b><p>Talepler sayfasında bir talebi açıp “Görevliye ata” ile ya da buradan yeni görev oluşturun.</p></div>}
    {modal && <TaskModal data={data} onClose={() => setModal(false)} onSaved={refresh} notify={notify} />}
  </>;
}

/** Görevli ekranı: yalnızca kendi görevleri, bildirimler ve mesajlar. */
export function StaffPortal({ data, logout, refresh }: { data: any; logout: () => void; refresh: () => Promise<void> }) {
  const [tab, setTab] = useState<'tasks' | 'done' | 'messages'>('tasks'); const [toast, setToast] = useState('');
  useStatusBar(true); useBack(tab !== 'tasks', () => setTab('tasks'));
  const notify = (m: string) => { setToast(m); setTimeout(() => setToast(''), 3500); };
  const tasks: Row[] = data.tasks || [];
  const active = tasks.filter(t => t.status !== 'Tamamlandı').sort((a, b) => (a.priority === 'Acil' ? -1 : 0) - (b.priority === 'Acil' ? -1 : 0) || String(a.due || '9').localeCompare(String(b.due || '9')));
  const done = tasks.filter(t => t.status === 'Tamamlandı').sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
  const unread = unreadCount(data.user.id, data.messages, data.rooms, data.roomMessages);
  return <div className="staff-app">
    <header className="staff-top"><div><small>{(data.buildings || []).map((b: Row) => b.name).join(', ')}</small><b>Merhaba, {data.user.name.split(' ')[0]}</b></div><NotificationBell items={data.notifications as Note[]} refresh={refresh} onOpen={l => setTab(l.startsWith('tasks') ? 'tasks' : tab)} /><button className="icon" aria-label="Çıkış yap" onClick={logout}><LogOut size={19} /></button></header>
    <main className="staff-main">
      {tab === 'messages' ? <Messages me={data.user.id} contacts={data.contacts} messages={data.messages} rooms={data.rooms} roomMessages={data.roomMessages} refresh={refresh} notify={notify} />
        : <>{tab === 'tasks' && <p className="staff-lead">{active.length ? `${active.length} açık göreviniz var${active.some(t => t.priority === 'Acil') ? ', acil olanlar üstte' : ''}.` : 'Açık göreviniz yok. Yeni görev gelince bildirim alırsınız.'}</p>}
          <div className="task-grid">{(tab === 'tasks' ? active : done).map(t => <TaskCard key={t.id} t={t} data={data} canManage={false} staffView refresh={refresh} notify={notify} />)}</div>
          {tab === 'done' && !done.length && <p className="form-note">Tamamlanan görev yok.</p>}</>}
    </main>
    <nav className="staff-tabs">{([['tasks', 'Görevler', ClipboardList, active.length], ['done', 'Tamamlanan', CheckCircle2, 0], ['messages', 'Mesajlar', MessageCircle, unread]] as const).map(([k, l, Icon, n]) => <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}><Icon size={20} />{l}{n > 0 && <em>{n}</em>}</button>)}</nav>
    {toast && <div className="toast" role="status">{toast}</div>}
  </div>;
}
