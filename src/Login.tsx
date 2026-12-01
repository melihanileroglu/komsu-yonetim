// Giriş, hesap açma ve SMS doğrulama ekranı. Sol tarafta hareketli "Erciyes akşamı" sahnesi:
// pencereler tek tek yanar, yerleşkelerden canlı olaylar akar.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Building2, House, ArrowLeft, MessageSquareText, ShieldCheck, UserPlus, LogIn } from 'lucide-react';
import { login as apiLogin, register, verifyCode, resendCode, isNativeApp, getServer, setServer, type Challenge } from './api';

type Mode = 'login' | 'register';
export default function Login({ onDone }: { onDone: () => Promise<void> }) {
  const [mode, setMode] = useState<Mode>('login');
  const [role, setRole] = useState<'admin' | 'resident'>('admin');
  const [step, setStep] = useState<Challenge | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [code, setCode] = useState('');
  const [notice, setNotice] = useState<Challenge | null>(null);
  const [wait, setWait] = useState(0);
  const codeRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (wait > 0) { const t = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(t); } }, [wait]);
  const gotChallenge = (c: Challenge) => { setStep(c); setCode(''); setWait(30); setError(''); if (c.devCode) setNotice(c); setTimeout(() => codeRef.current?.focus(), 50); };
  const run = async (fn: () => Promise<void>) => { setBusy(true); setError(''); try { await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  const switchMode = (m: Mode) => { setMode(m); setStep(null); setError(''); };

  const submitLogin = (f: FormData) => run(async () => {
    if (isNativeApp() && !__KOMSU_DEMO__) setServer(String(f.get('server') || ''));
    const r = await apiLogin(String(f.get('email')).trim(), String(f.get('password')), role);
    if ('twoFactor' in r) gotChallenge(r); else await onDone();
  });
  const submitRegister = (f: FormData) => run(async () => {
    if (isNativeApp() && !__KOMSU_DEMO__) setServer(String(f.get('server') || ''));
    if (String(f.get('password')) !== String(f.get('repeat'))) throw Error('Şifreler eşleşmiyor');
    gotChallenge(await register({ firstName: String(f.get('firstName')), lastName: String(f.get('lastName')), phone: String(f.get('phone')), password: String(f.get('password')) }));
  });
  const submitCode = (value = code) => run(async () => { await verifyCode(step!.challenge, value); setNotice(null); await onDone(); });

  return <div className="gate">
    <Scene />
    <section className="gate-panel">
      <div className="gate-card">
        <div className="gate-brand"><span className="gate-logo"><Building2 size={20} /></span><b>komşu</b></div>
        {!step && <div className="gate-tabs" role="tablist">
          <button role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'on' : ''} onClick={() => switchMode('login')}><LogIn size={16} />Giriş yap</button>
          <button role="tab" aria-selected={mode === 'register'} className={mode === 'register' ? 'on' : ''} onClick={() => switchMode('register')}><UserPlus size={16} />Hesap aç</button>
        </div>}
        {step ? <form onSubmit={e => { e.preventDefault(); submitCode(); }} className="gate-form">
          <button type="button" className="gate-back" onClick={() => { setStep(null); setNotice(null); setError(''); }}><ArrowLeft size={16} />Geri</button>
          <span className="gate-icon"><MessageSquareText size={22} /></span>
          <h2>Telefonunuzu doğrulayın</h2>
          <p><b>{step.phone}</b> numarasına SMS ile 6 haneli bir kod gönderdik.</p>
          <label className="code-field">Doğrulama kodu
            <input ref={codeRef} name="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required value={code}
              onChange={e => { const v = e.target.value.replace(/\D/g, '').slice(0, 6); setCode(v); if (v.length === 6) submitCode(v); }} placeholder="••••••" />
          </label>
          {error && <p role="alert" className="error">{error}</p>}
          <button className="primary" disabled={busy || code.length !== 6}>{busy ? 'Doğrulanıyor…' : 'Doğrula ve devam et'}</button>
          <button type="button" className="text-button" disabled={wait > 0 || busy} onClick={() => run(async () => gotChallenge(await resendCode(step.challenge)))}>{wait > 0 ? `Yeni kod ${wait} sn sonra` : 'Kodu tekrar gönder'}</button>
        </form>
        : mode === 'login' ? <form key="login" className="gate-form" onSubmit={e => { e.preventDefault(); submitLogin(new FormData(e.currentTarget)); }}>
          <h2>Tekrar hoş geldiniz</h2>
          <div className="who" role="group" aria-label="Giriş türü">
            <button type="button" aria-pressed={role === 'admin'} className={role === 'admin' ? 'on' : ''} onClick={() => setRole('admin')}><Building2 size={18} /><span><b>Yönetim</b><small>Genel ve bina yöneticisi</small></span></button>
            <button type="button" aria-pressed={role === 'resident'} className={role === 'resident' ? 'on' : ''} onClick={() => setRole('resident')}><House size={18} /><span><b>Sakin</b><small>Aidat, makbuz, talepler</small></span></button>
          </div>
          <ServerField />
          <label>Cep telefonu veya e-posta<input name="email" required autoComplete="username" placeholder="05XX XXX XX XX" /></label>
          <label>Şifre<input name="password" type="password" required autoComplete="current-password" /></label>
          {error && <p role="alert" className="error">{error}</p>}
          <button className="primary" disabled={busy}>{busy ? 'Kontrol ediliyor…' : 'Giriş yap'}</button>
          <p className="gate-note"><ShieldCheck size={15} />Telefonu kayıtlı hesaplarda girişte SMS ile tek kullanımlık kod istenir.</p>
          {__KOMSU_DEMO__ && <DemoAccounts onPick={(a, r) => { setRole(r); setTimeout(() => { const f = document.querySelector('.gate-form') as HTMLFormElement | null; if (!f) return; (f.elements.namedItem('email') as HTMLInputElement).value = a; (f.elements.namedItem('password') as HTMLInputElement).value = 'Demo-komsu-2026'; f.requestSubmit(); }, 0); }} />}
        </form>
        : <form key="register" className="gate-form" onSubmit={e => { e.preventDefault(); submitRegister(new FormData(e.currentTarget)); }}>
          <h2>Komşu hesabı açın</h2>
          <p>Telefonunuz, yönetiminizin yüklediği sakin listesindeyse hesabınız dairenize otomatik bağlanır.</p>
          <ServerField />
          <div className="field-grid two"><label>Adınız<input name="firstName" required autoComplete="given-name" /></label><label>Soyadınız<input name="lastName" required autoComplete="family-name" /></label></div>
          <label>Cep telefonu<input name="phone" type="tel" required inputMode="tel" autoComplete="tel" placeholder="05XX XXX XX XX" /></label>
          <div className="field-grid two"><label>Şifre<input name="password" type="password" required minLength={8} autoComplete="new-password" /><small>En az 8 karakter</small></label><label>Şifre (tekrar)<input name="repeat" type="password" required minLength={8} autoComplete="new-password" /></label></div>
          <label className="check consent"><input type="checkbox" required />Kişisel verilerimin aidat ve site yönetimi amacıyla işlenmesini kabul ediyorum (KVKK aydınlatma metni).</label>
          {error && <p role="alert" className="error">{error}</p>}
          <button className="primary" disabled={busy}>{busy ? 'Kod gönderiliyor…' : 'SMS ile doğrulama kodu gönder'}</button>
        </form>}
      </div>
    </section>
    {notice?.devCode && <PhoneNotice code={notice.devCode} onUse={() => { setCode(notice.devCode!); submitCode(notice.devCode!); }} onClose={() => setNotice(null)} />}
  </div>;
}

function ServerField() {
  if (!isNativeApp() || __KOMSU_DEMO__) return null;
  return <label>Sunucu adresi<input name="server" type="url" required inputMode="url" autoCapitalize="off" defaultValue={getServer()} placeholder="https://yonetim.siteniz.com" /><small>Yönetiminizin size verdiği adres.</small></label>;
}

/** Telefonun üstünden kayan bildirim: demoda ve test sunucusunda SMS yerine kod burada görünür. */
function PhoneNotice({ code, onUse, onClose }: { code: string; onUse: () => void; onClose: () => void }) {
  useEffect(() => { const t = setTimeout(onClose, 20000); return () => clearTimeout(t); }, [code]);
  return <div className="phone-notice" role="status">
    <button type="button" onClick={onUse}>
      <span className="phone-notice-icon"><Building2 size={16} /></span>
      <span className="phone-notice-body"><span className="phone-notice-top"><b>KOMŞU</b><small>şimdi</small></span>
        <span>Doğrulama kodunuz: <b className="otp">{code}</b>. Kimseyle paylaşmayın.</span>
        <small>{__KOMSU_DEMO__ ? 'Demo: SMS yerine burada gösterilir. Dokunun, kod otomatik girilsin.' : 'Test sunucusu: SMS sağlayıcısı ayarlı değil. Dokunarak doldurun.'}</small></span>
    </button>
  </div>;
}

/** Static demo only: one-click sign-in with the fictional demo accounts. */
function DemoAccounts({ onPick }: { onPick: (email: string, role: 'admin' | 'resident') => void }) {
  const [list, setList] = useState<{ email: string; role: string; label?: string; note?: string; name: string }[]>([]);
  useEffect(() => { import('./demo/backend').then(m => setList(m.demoAccounts())); }, []);
  return <details className="demo-accounts" open><summary>Demo hesaplarıyla deneyin</summary>
    <p>Tüm kişiler ve tutarlar kurgusaldır. Şifre <code>Demo-komsu-2026</code>; SMS kodu ekranın üstünde bildirim olarak görünür.</p>
    {list.map(a => <button type="button" key={a.email} onClick={() => onPick(a.email, a.role === 'resident' ? 'resident' : 'admin')}><span className={'role-pill ' + a.role}>{a.label}</span><span><b>{a.name}</b><small>{a.note}</small></span></button>)}
  </details>;
}

// ——— Sahne ———
const EVENTS = [
  ['C-14', 'Aralık aidatı ödendi', 'paid'], ['Talas', 'Asansör bakımı tamamlandı', 'done'], ['Lale Apt.', 'Yeni duyuru: Pazartesi su kesintisi', 'news'],
  ['B-07', 'Tolerans süresi doldu, ihtar aşaması', 'warn'], ['Çınar 2', 'Bahçe kapısı talebi çözüldü', 'done'], ['A-22', 'Makbuz PDF olarak indirildi', 'paid'],
  ['CN1-09', '6 aylık avans ödemesi alındı', 'paid'], ['Güneş Evleri', '48 daireye Ocak aidatı borçlandırıldı', 'news'],
] as const;
function rng(seed: number) { return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }

function Scene() {
  const { stars, back, front } = useMemo(() => {
    const r = rng(42);
    const stars = Array.from({ length: 46 }, () => ({ x: r() * 800, y: r() * 380, s: 0.6 + r() * 1.4, d: r() * 6 }));
    const back = Array.from({ length: 11 }, (_, i) => ({ x: i * 78 - 20 + r() * 20, w: 52 + r() * 30, h: 150 + r() * 120 }));
    let x = -10; const front: { x: number; w: number; h: number; win: { x: number; y: number; on: boolean; d: number }[] }[] = [];
    while (x < 820) {
      const w = 74 + Math.floor(r() * 4) * 18, floors = 5 + Math.floor(r() * 7), h = floors * 30 + 26, cols = Math.floor((w - 16) / 18);
      const win = [] as { x: number; y: number; on: boolean; d: number }[];
      for (let f = 0; f < floors; f++) for (let c = 0; c < cols; c++) win.push({ x: x + 10 + c * 18, y: 900 - h + 18 + f * 30, on: r() < 0.38, d: r() * 14 });
      front.push({ x, w, h, win }); x += w + 6 + r() * 14;
    }
    return { stars, back, front };
  }, []);
  const [tick, setTick] = useState(0);
  useEffect(() => { const t = setInterval(() => setTick(n => n + 1), 2600); return () => clearInterval(t); }, []);
  const shown = [0, 1, 2].map(i => EVENTS[(tick + i) % EVENTS.length]);
  return <section className="gate-scene" aria-label="Komşu">
    <svg viewBox="0 0 800 900" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#120d2e" /><stop offset=".55" stopColor="#2b1f5c" /><stop offset=".82" stopColor="#6a3a78" /><stop offset="1" stopColor="#e0795f" /></linearGradient>
        <linearGradient id="snow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" /><stop offset="1" stopColor="#c9c3e6" /></linearGradient>
        <radialGradient id="moon"><stop offset="0" stopColor="#fff6dc" /><stop offset=".6" stopColor="#ffe7a8" stopOpacity=".5" /><stop offset="1" stopColor="#ffe7a8" stopOpacity="0" /></radialGradient>
      </defs>
      <rect width="800" height="900" fill="url(#sky)" />
      {stars.map((s, i) => <circle key={i} className="star" cx={s.x} cy={s.y} r={s.s} style={{ animationDelay: s.d + 's' }} />)}
      <circle cx="640" cy="150" r="90" fill="url(#moon)" /><circle cx="640" cy="150" r="26" fill="#fff4d6" />
      <g className="cloud"><ellipse cx="200" cy="300" rx="140" ry="10" /><ellipse cx="260" cy="290" rx="90" ry="8" /></g>
      <g className="cloud slow"><ellipse cx="560" cy="380" rx="170" ry="9" /></g>
      {/* Erciyes */}
      <path d="M40 700 L250 520 L330 470 L392 352 L420 330 L452 360 L520 455 L610 520 L800 650 L800 900 L0 900Z" fill="#3a2b6b" />
      <path d="M392 352 L420 330 L452 360 L480 402 L462 396 L446 410 L430 392 L414 412 L398 398 L376 410 L362 392Z" fill="url(#snow)" />
      <path d="M0 760 L180 650 L300 690 L420 620 L560 690 L700 640 L800 690 L800 900 L0 900Z" fill="#2c2058" />
      {back.map((b, i) => <rect key={i} x={b.x} y={900 - b.h - 40} width={b.w} height={b.h + 40} fill="#241a4c" />)}
      {front.map((b, i) => <g key={i}><rect x={b.x} y={900 - b.h} width={b.w} height={b.h} rx="3" fill="#160f33" /><rect x={b.x + 4} y={900 - b.h - 8} width={b.w - 8} height="8" fill="#1d1540" />
        {b.win.map((w, j) => <rect key={j} className={w.on ? 'win on' : 'win'} x={w.x} y={w.y} width="9" height="13" rx="1.5" style={{ animationDelay: w.d + 's' }} />)}</g>)}
    </svg>
    <div className="gate-copy">
      <h1>Her pencerenin ardında bir komşu.</h1>
      <p>Aidat, borç takibi, talepler ve duyurular; yöneticiler ve sakinler için tek uygulama.</p>
    </div>
    <ul className="gate-feed" aria-live="off">
      {shown.map(([who, what, tone], i) => <li key={(tick + i) % EVENTS.length} className={'feed-' + tone} style={{ '--i': i } as CSSProperties}><span className="plate small">{who}</span>{what}</li>)}
    </ul>
  </section>;
}
