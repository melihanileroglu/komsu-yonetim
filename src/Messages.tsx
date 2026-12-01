// Mesajlar: sakin ↔ komşu, sakin ↔ bina yöneticisi, yönetici ↔ yönetici. Liste solda, konuşma sağda.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Send, MessageCirclePlus, ArrowLeft, Search } from 'lucide-react';
import { api } from './api';

export type Contact = { id: number; name: string; role: string; unit: string; building: string; inactive?: boolean };
export type Message = { id: number; from: number; to: number; body: string; at: number; read: number };
const ROLE: Record<string, string> = { admin: 'Genel yönetici', manager: 'Bina yöneticisi', resident: 'Sakin' };
const time = (t: number) => { const d = new Date(t), now = new Date(); return d.toDateString() === now.toDateString() ? d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' }); };
const initials = (n: string) => n.split(' ').map(x => x[0]).slice(0, 2).join('');
export const unreadCount = (me: number, messages: Message[] = []) => messages.filter(m => m.to === me && !m.read).length;

export default function Messages({ me, contacts = [], messages = [], refresh, notify, peer: initialPeer }: { me: number; contacts?: Contact[]; messages?: Message[]; refresh: () => Promise<void>; notify: (m: string) => void; peer?: number | null }) {
  const [peer, setPeer] = useState<number | null>(initialPeer ?? null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const [q, setQ] = useState('');
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { if (initialPeer) setPeer(initialPeer); }, [initialPeer]);
  // Yeni mesajlar için ara ara yenile.
  useEffect(() => { const t = setInterval(() => { refresh().catch(() => {}); }, 15000); return () => clearInterval(t); }, []);
  const byId = useMemo(() => new Map(contacts.map(c => [c.id, c])), [contacts]);
  const threads = useMemo(() => {
    const map = new Map<number, Message[]>();
    for (const m of messages) { const other = m.from === me ? m.to : m.from; map.set(other, [...(map.get(other) || []), m]); }
    return [...map.entries()].map(([id, list]) => ({ id, list, last: list[list.length - 1], unread: list.filter(m => m.to === me && !m.read).length })).sort((a, b) => b.last.at - a.last.at);
  }, [messages, me]);
  const thread = peer ? messages.filter(m => (m.from === me && m.to === peer) || (m.to === me && m.from === peer)) : [];
  const unreadHere = thread.some(m => m.to === me && !m.read);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); if (peer && unreadHere) api('messages/read', 'POST', { peer }).then(refresh).catch(() => {}); }, [peer, thread.length]);
  const who = peer ? byId.get(peer) : undefined;
  const label = (c?: Contact) => !c ? 'Kişi' : c.role === 'resident' ? (c.unit ? `${c.unit} · ${c.building} Blok` : 'Sakin').replace(' · Blok', '') : ROLE[c.role];
  const send = async () => {
    const body = text.trim(); if (!body || !peer) return;
    setBusy(true);
    try { await api('messages', 'POST', { to: peer, body }); setText(''); await refresh(); } catch (e) { notify((e as Error).message); } finally { setBusy(false); }
  };
  const groups: [string, Contact[]][] = [['Yönetim', contacts.filter(c => c.role !== 'resident' && !c.inactive)], ['Komşular ve sakinler', contacts.filter(c => c.role === 'resident' && !c.inactive)]];
  const match = (c: Contact) => `${c.name} ${c.unit}`.toLocaleLowerCase('tr').includes(q.toLocaleLowerCase('tr'));

  return <div className={'messenger' + (peer ? ' has-peer' : '')}>
    <aside className="messenger-list">
      <div className="messenger-head"><b>Mesajlar</b><button className="secondary" onClick={() => { setPicking(!picking); setQ(''); }}><MessageCirclePlus size={16} />Yeni</button></div>
      {picking ? <div className="messenger-pick">
        <label className="messenger-search"><Search size={15} /><input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="İsim veya daire ara" /></label>
        {groups.map(([g, list]) => list.filter(match).length > 0 && <div key={g}><small className="messenger-group">{g}</small>{list.filter(match).slice(0, 60).map(c => <button key={c.id} className="messenger-row" onClick={() => { setPeer(c.id); setPicking(false); }}><span className="avatar">{initials(c.name)}</span><span><b>{c.name}</b><small>{label(c)}</small></span></button>)}</div>)}
        {!contacts.length && <p className="form-note">Mesaj gönderebileceğiniz kimse yok. Hesabınız bir daireye bağlandığında komşularınız ve bina yöneticiniz burada görünür.</p>}
      </div>
      : threads.length ? threads.map(t => { const c = byId.get(t.id); return <button key={t.id} className={'messenger-row' + (peer === t.id ? ' on' : '')} onClick={() => setPeer(t.id)}>
          <span className="avatar">{initials(c?.name || '?')}</span><span><b>{c?.name || 'Kişi'}</b><small>{t.last.from === me ? 'Siz: ' : ''}{t.last.body}</small></span><span className="messenger-meta"><small>{time(t.last.at)}</small>{t.unread > 0 && <em>{t.unread}</em>}</span></button>; })
        : <p className="form-note messenger-empty">Henüz mesajınız yok. “Yeni” ile komşunuza veya yönetime yazın.</p>}
    </aside>
    <section className="messenger-thread">
      {who || peer ? <>
        <div className="messenger-thread-head"><button className="icon messenger-back" aria-label="Geri" onClick={() => setPeer(null)}><ArrowLeft size={18} /></button><span className="avatar">{initials(who?.name || '?')}</span><span><b>{who?.name || 'Kişi'}</b><small>{label(who)}</small></span></div>
        <div className="messenger-bubbles">{thread.map(m => <div key={m.id} className={'bubble ' + (m.from === me ? 'out' : 'in')}><p>{m.body}</p><small>{time(m.at)}{m.from === me && (m.read ? ' · okundu' : '')}</small></div>)}{!thread.length && <p className="form-note">İlk mesajınızı yazın. Mesajlar yalnızca ikinizin arasında kalır.</p>}<div ref={end} /></div>
        {who?.inactive ? <p className="form-note">Bu kişiye artık mesaj gönderilemiyor.</p> : <form className="messenger-input" onSubmit={e => { e.preventDefault(); send(); }}><textarea rows={1} maxLength={1000} value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} placeholder="Mesajınızı yazın…" /><button className="primary" disabled={busy || !text.trim()} aria-label="Gönder"><Send size={17} /></button></form>}
      </> : <div className="messenger-placeholder"><MessageCirclePlus size={30} /><b>Bir konuşma seçin</b><p>Komşunuza bir sorun için yazabilir veya bina yöneticinize ulaşabilirsiniz.</p></div>}
    </section>
  </div>;
}
