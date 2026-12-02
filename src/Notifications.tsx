// Bildirim merkezi: zil düğmesi, liste ve telefona/masaüstüne sistem bildirimi.
// Mobil uygulamada Capacitor LocalNotifications eklentisi, tarayıcıda Notification API kullanılır.
// Uygulama kapalıyken gelen (uzaktan) bildirimler için Firebase/APNs anahtarı gerekir; README'ye bakın.
import { useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck, X } from 'lucide-react';
import { api } from './api';
import { useBack } from './native';

export type Note = { id: number; title: string; body: string; link: string; at: number; read: number };
const SEEN = 'komsu.notified';
const ago = (t: number) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'şimdi' : m < 60 ? `${m} dk önce` : m < 1440 ? `${Math.round(m / 60)} sa önce` : new Date(t).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' }); };
const native = () => (window as any).Capacitor?.Plugins?.LocalNotifications;

export async function enableSystemNotifications(): Promise<boolean> {
  const ln = native();
  if (ln) { const r = await ln.requestPermissions(); return r.display === 'granted'; }
  if (!('Notification' in window)) return false;
  return (await Notification.requestPermission()) === 'granted';
}
export const systemNotificationsOn = () => !!native() || ('Notification' in window && Notification.permission === 'granted');

/** Yeni okunmamış bildirimleri bir kez sistem bildirimi olarak gösterir. */
export function useSystemNotifications(items: Note[] = []) {
  useEffect(() => {
    let seen: number[] = []; try { seen = JSON.parse(localStorage.getItem(SEEN) || '[]'); } catch { /* ilk açılış */ }
    const first = !localStorage.getItem(SEEN);
    const fresh = items.filter(n => !n.read && !seen.includes(n.id) && Date.now() - n.at < 864e5);
    try { localStorage.setItem(SEEN, JSON.stringify([...new Set([...seen, ...items.map(n => n.id)])].slice(-300))); } catch { /* depolama kapalı */ }
    if (first || !fresh.length) return; // ilk açılışta eski bildirimleri tekrar göstermeyiz
    const ln = native();
    if (ln) { ln.schedule({ notifications: fresh.slice(0, 5).map(n => ({ id: n.id % 2147483647, title: n.title, body: n.body || 'Komşu', extra: { link: n.link } })) }).catch(() => {}); return; }
    if ('Notification' in window && Notification.permission === 'granted' && document.visibilityState !== 'visible') for (const n of fresh.slice(0, 3)) new Notification(n.title, { body: n.body, icon: 'icons/favicon-64.png', tag: 'komsu-' + n.id });
  }, [items.map(n => n.id + ':' + n.read).join(',')]);
}

export function NotificationBell({ items = [], refresh, onOpen }: { items?: Note[]; refresh: () => Promise<void>; onOpen?: (link: string) => void }) {
  const [open, setOpen] = useState(false);
  const [perm, setPerm] = useState(systemNotificationsOn());
  const box = useRef<HTMLDivElement>(null);
  const unread = items.filter(n => !n.read).length;
  useBack(open, () => setOpen(false));
  useSystemNotifications(items);
  useEffect(() => { if (!open) return; const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); }; const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false); document.addEventListener('mousedown', close); document.addEventListener('keydown', esc); return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); }; }, [open]);
  const readAll = async () => { await api('notifications/read', 'POST', {}).catch(() => {}); await refresh(); };
  const openNote = async (n: Note) => { if (!n.read) { await api('notifications/read', 'POST', { ids: [n.id] }).catch(() => {}); refresh(); } setOpen(false); onOpen?.(n.link); };
  return <div className="bell" ref={box}>
    <button className="icon bell-btn" aria-label={unread ? `Bildirimler, ${unread} okunmamış` : 'Bildirimler'} aria-expanded={open} onClick={() => setOpen(!open)}><Bell size={19} />{unread > 0 && <em>{unread > 9 ? '9+' : unread}</em>}</button>
    {open && <div className="bell-panel" role="dialog" aria-label="Bildirimler">
      <div className="bell-head"><b>Bildirimler</b>{unread > 0 && <button className="link" onClick={readAll}><CheckCheck size={15} />Tümünü okundu say</button>}<button className="icon bell-close" aria-label="Kapat" onClick={() => setOpen(false)}><X size={16} /></button></div>
      {!perm && <button className="bell-perm" onClick={async () => setPerm(await enableSystemNotifications())}>Telefon / tarayıcı bildirimlerini aç</button>}
      <div className="bell-list">{items.length ? items.map(n => <button key={n.id} className={'bell-item' + (n.read ? '' : ' unread')} onClick={() => openNote(n)}><span className="bell-dot" aria-hidden="true" /><span><b>{n.title}</b>{n.body && <small>{n.body}</small>}<time>{ago(n.at)}</time></span></button>) : <p className="form-note">Henüz bildirim yok. Görevler, talepler ve planlı kesintiler burada görünür.</p>}</div>
    </div>}
  </div>;
}
