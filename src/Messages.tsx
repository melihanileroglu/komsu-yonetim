// Mesajlar: WhatsApp benzeri. Solda sohbet listesi (bina sohbetleri + kişiler), sağda konuşma.
// Bina sohbeti: aynı binadaki sakinler ve binanın yöneticileri. Kişisel sohbet: yalnızca iki kişi arasında.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Send, MessageCirclePlus, ArrowLeft, Search, Building2, CheckCheck, Check } from 'lucide-react';
import { api } from './api';
import { useBack } from './native';

export type Contact = { id: number; name: string; role: string; unit: string; building: string; inactive?: boolean };
export type Message = { id: number; from: number; to: number; body: string; at: number; read: number };
export type Room = { code: string; name: string; last: number };
export type RoomMessage = { id: number; from: number; room: string; body: string; at: number; name: string; role: string; unit: string };
const ROLE: Record<string, string> = { admin: 'Genel yönetici', manager: 'Bina yöneticisi', resident: 'Sakin' };
const clock = (t: number) => new Date(t).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
const dayKey = (t: number) => new Date(t).toDateString();
const dayLabel = (t: number) => { const d = new Date(t), now = new Date(), y = new Date(Date.now() - 864e5); return d.toDateString() === now.toDateString() ? 'Bugün' : d.toDateString() === y.toDateString() ? 'Dün' : d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' }); };
const listTime = (t: number) => dayKey(t) === dayKey(Date.now()) ? clock(t) : dayLabel(t) === 'Dün' ? 'Dün' : new Date(t).toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit' });
const initials = (n: string) => n.split(' ').map(x => x[0]).slice(0, 2).join('');
// Grup sohbetinde her gönderenin adı kendi renginde (kişi kimliğine bağlı, sıraya değil).
const NAME_INKS = ['#5a4bd1', '#c2410c', '#047857', '#a16207', '#be185d', '#0369a1'];
const inkOf = (id: number) => NAME_INKS[Math.abs(id) % NAME_INKS.length];
export const unreadCount = (me: number, messages: Message[] = [], rooms: Room[] = [], roomMessages: RoomMessage[] = []) =>
  messages.filter(m => m.to === me && !m.read).length + rooms.reduce((n, r) => n + roomMessages.filter(m => m.room === r.code && m.id > r.last && m.from !== me).length, 0);

type Chat = { key: string; kind: 'room' | 'dm'; id: string | number; title: string; sub: string; last?: { at: number; text: string }; unread: number };

export default function Messages({ me, contacts = [], messages = [], rooms = [], roomMessages = [], refresh, notify, peer: initialPeer }: { me: number; contacts?: Contact[]; messages?: Message[]; rooms?: Room[]; roomMessages?: RoomMessage[]; refresh: () => Promise<void>; notify: (m: string) => void; peer?: number | null }) {
  const [open, setOpen] = useState<string | null>(initialPeer ? 'dm:' + initialPeer : null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const [filter, setFilter] = useState<'all' | 'room' | 'dm'>('all');
  const [q, setQ] = useState('');
  const end = useRef<HTMLDivElement>(null);
  useBack(!!open, () => setOpen(null)); useBack(picking, () => setPicking(false));
  useEffect(() => { if (initialPeer) setOpen('dm:' + initialPeer); }, [initialPeer]);
  useEffect(() => { const t = setInterval(() => { refresh().catch(() => {}); }, 15000); return () => clearInterval(t); }, []);
  const byId = useMemo(() => new Map(contacts.map(c => [c.id, c])), [contacts]);
  const label = (c?: Contact) => !c ? 'Kişi' : c.role === 'resident' ? (c.unit ? `Daire ${c.unit}` : 'Sakin') : ROLE[c.role];

  const chats = useMemo<Chat[]>(() => {
    const out: Chat[] = rooms.map(r => {
      const list = roomMessages.filter(m => m.room === r.code), last = list[list.length - 1];
      return { key: 'room:' + r.code, kind: 'room', id: r.code, title: r.name + ' sohbeti', sub: 'Bina sohbeti', last: last && { at: last.at, text: (last.from === me ? 'Siz' : last.name.split(' ')[0]) + ': ' + last.body }, unread: list.filter(m => m.id > r.last && m.from !== me).length };
    });
    const map = new Map<number, Message[]>();
    for (const m of messages) { const other = m.from === me ? m.to : m.from; map.set(other, [...(map.get(other) || []), m]); }
    for (const [id, list] of map) { const c = byId.get(id), last = list[list.length - 1]; out.push({ key: 'dm:' + id, kind: 'dm', id, title: c?.name || 'Kişi', sub: label(c), last: { at: last.at, text: (last.from === me ? 'Siz: ' : '') + last.body }, unread: list.filter(m => m.to === me && !m.read).length }); }
    return out.sort((a, b) => (b.last?.at || 0) - (a.last?.at || 0));
  }, [rooms, roomMessages, messages, me, byId]);

  const current = open?.startsWith('room:') ? rooms.find(r => 'room:' + r.code === open) : undefined;
  const peerId = open?.startsWith('dm:') ? Number(open.slice(3)) : null;
  const who = peerId ? byId.get(peerId) : undefined;
  type Line = { id: number; mine: boolean; body: string; at: number; read?: boolean; from: number; name?: string; unit?: string; role?: string };
  const lines: Line[] = current ? roomMessages.filter(m => m.room === current.code).map(m => ({ id: m.id, mine: m.from === me, body: m.body, at: m.at, from: m.from, name: m.name, unit: m.unit, role: m.role }))
    : peerId ? messages.filter(m => (m.from === me && m.to === peerId) || (m.to === me && m.from === peerId)).map(m => ({ id: m.id, mine: m.from === me, body: m.body, at: m.at, read: !!m.read, from: m.from })) : [];
  const unreadHere = current ? lines.some(l => l.id > current.last && !l.mine) : peerId ? messages.some(m => m.from === peerId && m.to === me && !m.read) : false;
  useEffect(() => {
    const box = end.current?.parentElement; if (box) box.scrollTop = box.scrollHeight; // sayfayı değil yalnızca konuşmayı kaydırır
    if (!unreadHere) return;
    api('messages/read', 'POST', current ? { room: current.code } : { peer: peerId }).then(refresh).catch(() => {});
  }, [open, lines.length]);

  const send = async () => {
    const body = text.trim(); if (!body || !open) return;
    setBusy(true);
    try { await api('messages', 'POST', current ? { room: current.code, body } : { to: peerId, body }); setText(''); await refresh(); } catch (e) { notify((e as Error).message); } finally { setBusy(false); }
  };
  const groups: [string, Contact[]][] = [['Yönetim', contacts.filter(c => c.role !== 'resident' && !c.inactive)], ['Komşular', contacts.filter(c => c.role === 'resident' && !c.inactive)]];
  const needle = q.toLocaleLowerCase('tr');
  const match = (c: Contact) => `${c.name} ${c.unit}`.toLocaleLowerCase('tr').includes(needle);
  const shown = chats.filter(c => (filter === 'all' || c.kind === filter) && (!needle || c.title.toLocaleLowerCase('tr').includes(needle)));
  const roomMembers = current ? contacts.filter(c => !c.inactive && (c.role !== 'resident' || c.building === current.code)).length + 1 : 0;

  return <div className={'messenger wa' + (open ? ' has-peer' : '')}>
    <aside className="messenger-list">
      <div className="messenger-head"><b>Sohbetler</b><button className="secondary" onClick={() => { setPicking(!picking); setQ(''); }}><MessageCirclePlus size={16} />{picking ? 'Kapat' : 'Yeni sohbet'}</button></div>
      <label className="messenger-search"><Search size={15} /><input value={q} onChange={e => setQ(e.target.value)} placeholder={picking ? 'İsim veya daire ara' : 'Sohbetlerde ara'} /></label>
      {picking ? <div className="messenger-pick">
        {groups.map(([g, list]) => list.filter(match).length > 0 && <div key={g}><small className="messenger-group">{g}</small>{list.filter(match).slice(0, 80).map(c => <button key={c.id} className="messenger-row" onClick={() => { setOpen('dm:' + c.id); setPicking(false); setQ(''); }}><span className="avatar">{initials(c.name)}</span><span><b>{c.name}</b><small>{label(c)}</small></span></button>)}</div>)}
        {!contacts.length && <p className="form-note">Mesaj gönderebileceğiniz kimse yok. Hesabınız bir daireye bağlandığında komşularınız ve bina yöneticiniz burada görünür.</p>}
      </div> : <>
        <div className="wa-filters" role="tablist">{([['all', 'Tümü'], ['room', 'Bina'], ['dm', 'Kişiler']] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={filter === k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{l}</button>)}</div>
        {shown.length ? shown.map(c => <button key={c.key} className={'messenger-row' + (open === c.key ? ' on' : '')} onClick={() => setOpen(c.key)}>
          <span className={'avatar' + (c.kind === 'room' ? ' room' : '')}>{c.kind === 'room' ? <Building2 size={18} /> : initials(c.title)}</span>
          <span><b>{c.title}</b><small>{c.last?.text || c.sub}</small></span>
          <span className="messenger-meta"><small className={c.unread ? 'fresh' : ''}>{c.last ? listTime(c.last.at) : ''}</small>{c.unread > 0 && <em>{c.unread}</em>}</span></button>)
          : <p className="form-note messenger-empty">{filter === 'dm' ? 'Henüz kişisel mesajınız yok. “Yeni sohbet” ile komşunuza veya yönetime yazın.' : 'Sohbet bulunamadı.'}</p>}
      </>}
    </aside>
    <section className="messenger-thread">
      {open ? <>
        <div className="messenger-thread-head"><button className="icon messenger-back" aria-label="Sohbetlere dön" onClick={() => setOpen(null)}><ArrowLeft size={18} /></button>
          <span className={'avatar' + (current ? ' room' : '')}>{current ? <Building2 size={18} /> : initials(who?.name || '?')}</span>
          <span><b>{current ? current.name + ' sohbeti' : who?.name || 'Kişi'}</b><small>{current ? `${roomMembers} kişi · binadaki sakinler ve yönetim` : label(who)}</small></span></div>
        <div className="messenger-bubbles" aria-live="polite">
          {current && <p className="wa-system">Bu sohbeti {current.name} sakinleri ve bina yönetimi görür. Adını gizleyen komşular “Komşu” olarak görünür. Borç ve ödeme bilgisi burada paylaşılmaz.</p>}
          {lines.map((l, i) => { const prev = lines[i - 1]; const newDay = !prev || dayKey(prev.at) !== dayKey(l.at); const firstOfRun = newDay || prev.from !== l.from;
            return <div key={l.id} className="wa-line">
              {newDay && <div className="wa-day"><span>{dayLabel(l.at)}</span></div>}
              <div className={'bubble ' + (l.mine ? 'out' : 'in') + (firstOfRun ? ' tail' : '')}>
                {current && !l.mine && firstOfRun && <b className="wa-name" style={{ color: inkOf(l.from) }}>{l.name}{l.role && l.role !== 'resident' ? ' · ' + ROLE[l.role] : l.unit ? ' · ' + l.unit : ''}</b>}
                <p>{l.body}</p><small>{clock(l.at)}{l.mine && !current && (l.read ? <CheckCheck size={15} className="seen" aria-label="okundu" /> : <Check size={15} aria-label="iletildi" />)}</small></div></div>; })}
          {!lines.length && <p className="wa-system">{current ? 'Bina sohbetine ilk mesajı siz yazın.' : 'İlk mesajınızı yazın. Mesajlar yalnızca ikinizin arasında kalır.'}</p>}
          <div ref={end} /></div>
        {who?.inactive && !current ? <p className="form-note wa-closed">Bu kişiye artık mesaj gönderilemiyor.</p> : <form className="messenger-input" onSubmit={e => { e.preventDefault(); send(); }}><textarea rows={1} maxLength={1000} value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} placeholder={current ? 'Binaya yazın…' : 'Mesaj yazın…'} aria-label="Mesaj" /><button className="primary wa-send" disabled={busy || !text.trim()} aria-label="Gönder"><Send size={18} /></button></form>}
      </> : <div className="messenger-placeholder"><MessageCirclePlus size={30} /><b>Bir sohbet seçin</b><p>Bina sohbetinde komşularınızla konuşun veya bir komşunuza, yöneticinize özelden yazın.</p></div>}
    </section>
  </div>;
}
