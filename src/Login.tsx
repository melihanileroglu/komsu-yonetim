// Giriş, hesap açma ve SMS doğrulama ekranı. Sol tarafta hareketli "Erciyes akşamı" sahnesi:
// pencereler tek tek yanar, yerleşkelerden canlı olaylar akar.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Building2, House, ArrowLeft, MessageSquareText, ShieldCheck, UserPlus, LogIn } from 'lucide-react';
import { login as apiLogin, register, verifyCode, resendCode, isNativeApp, isDemo, setMode, connectFirma, firmaInfo, TENANT_DOMAIN, type Challenge } from './api';
import { useStatusBar } from './native';

type Mode = 'login' | 'register';
export default function Login({ onDone }: { onDone: () => Promise<void> }) {
  useStatusBar(true);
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
    if (isNativeApp() && !isDemo()) await connectFirma(String(f.get('server') || ''));
    const r = await apiLogin(String(f.get('email')).trim(), String(f.get('password')), role);
    if ('twoFactor' in r) gotChallenge(r); else await onDone();
  });
  const submitRegister = (f: FormData) => run(async () => {
    if (isNativeApp() && !isDemo()) await connectFirma(String(f.get('server') || ''));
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
          {isDemo() && <DemoAccounts onPick={(a, r) => { setRole(r); setTimeout(() => { const f = document.querySelector('.gate-form') as HTMLFormElement | null; if (!f) return; (f.elements.namedItem('email') as HTMLInputElement).value = a; (f.elements.namedItem('password') as HTMLInputElement).value = 'Demo-komsu-2026'; f.requestSubmit(); }, 0); }} />}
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
  if (!isNativeApp() || isDemo()) return null;
  const f = firmaInfo();
  return <><label>Firma kodu<input name="server" required autoCapitalize="off" autoCorrect="off" spellCheck={false} defaultValue={f.code} placeholder={TENANT_DOMAIN ? 'örn. atlas' : 'örn. atlas.komsu.app'} /><small>{f.name ? `Bağlı firma: ${f.name}. Başka firmaya geçmek için kodu değiştirin.` : 'Yönetim firmanızın size verdiği kod.'}</small></label>
    <button type="button" className="gate-demo-link" onClick={() => { setMode('demo'); location.reload(); }}>Sunucu adresiniz yok mu? <b>Demo ile deneyin</b></button></>;
}

/** Telefonun üstünden kayan bildirim: demoda ve test sunucusunda SMS yerine kod burada görünür. */
function PhoneNotice({ code, onUse, onClose }: { code: string; onUse: () => void; onClose: () => void }) {
  useEffect(() => { const t = setTimeout(onClose, 20000); return () => clearTimeout(t); }, [code]);
  return <div className="phone-notice" role="status">
    <button type="button" onClick={onUse}>
      <span className="phone-notice-icon"><Building2 size={16} /></span>
      <span className="phone-notice-body"><span className="phone-notice-top"><b>KOMŞU</b><small>şimdi</small></span>
        <span>Doğrulama kodunuz: <b className="otp">{code}</b>. Kimseyle paylaşmayın.</span>
        <small>{isDemo() ? 'Demo: SMS yerine burada gösterilir. Dokunun, kod otomatik girilsin.' : 'Test sunucusu: SMS sağlayıcısı ayarlı değil. Dokunarak doldurun.'}</small></span>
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
  const VW = 1600;
  const { stars, back, front, lamps } = useMemo(() => {
    const r = rng(42);
    const stars = Array.from({ length: 90 }, () => ({ x: r() * VW, y: r() * 420, s: 0.5 + r() * 1.5, d: r() * 6 }));
    const back = Array.from({ length: 26 }, (_, i) => ({ x: i * 64 - 20 + r() * 20, w: 46 + r() * 30, h: 120 + r() * 120 }));
    const front: { x: number; w: number; h: number; win: { x: number; y: number; on: boolean; d: number }[] }[] = [];
    const block = (from: number, to: number) => { let x = from; while (x < to) {
      const w = 74 + Math.floor(r() * 4) * 18, floors = 5 + Math.floor(r() * 8), h = floors * 30 + 26, cols = Math.floor((w - 16) / 18);
      const win: { x: number; y: number; on: boolean; d: number }[] = [];
      for (let f = 0; f < floors; f++) for (let c = 0; c < cols; c++) win.push({ x: x + 10 + c * 18, y: 900 - h + 18 + f * 30, on: r() < 0.4, d: r() * 14 });
      front.push({ x, w, h, win }); x += w + 6 + r() * 14; } };
    block(-10, 280); block(1080, 1610);
    const lamps = Array.from({ length: 14 }, (_, i) => 250 + i * 62);
    return { stars, back, front, lamps };
  }, []);
  const [tick, setTick] = useState(0);
  const [m, setM] = useState({ x: 0, y: 0 });
  useEffect(() => { const t = setInterval(() => setTick(n => n + 1), 2600); return () => clearInterval(t); }, []);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const move = (e: PointerEvent) => setM({ x: e.clientX / innerWidth - 0.5, y: e.clientY / innerHeight - 0.5 });
    addEventListener('pointermove', move); return () => removeEventListener('pointermove', move);
  }, []);
  const layer = (k: number) => ({ transform: `translate(${-m.x * k}px, ${-m.y * k * 0.5}px)`, transition: 'transform .6s cubic-bezier(.2,.8,.2,1)' });
  const shown = [0, 1, 2].map(i => EVENTS[(tick + i) % EVENTS.length]);
  return <section className="gate-scene" aria-label="Komşu">
    <svg viewBox={`0 0 ${VW} 900`} preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0f0b28" /><stop offset=".42" stopColor="#2a1d5e" /><stop offset=".7" stopColor="#7a3f7c" /><stop offset=".86" stopColor="#e07a5f" /><stop offset="1" stopColor="#ffb86b" /></linearGradient>
        <linearGradient id="snow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" /><stop offset=".6" stopColor="#f3d9e6" /><stop offset="1" stopColor="#c9a7cf" /></linearGradient>
        <linearGradient id="mtn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#7a4f93" /><stop offset=".55" stopColor="#4a3278" /><stop offset="1" stopColor="#2c2058" /></linearGradient>
        <linearGradient id="glowline" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#ffb547" stopOpacity="0" /><stop offset=".5" stopColor="#ffb547" stopOpacity=".55" /><stop offset="1" stopColor="#ffb547" stopOpacity="0" /></linearGradient>
        <radialGradient id="moon"><stop offset="0" stopColor="#fff6dc" /><stop offset=".55" stopColor="#ffe7a8" stopOpacity=".45" /><stop offset="1" stopColor="#ffe7a8" stopOpacity="0" /></radialGradient>
        <radialGradient id="dusk" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#ff9a6a" stopOpacity=".9" /><stop offset=".45" stopColor="#d9647a" stopOpacity=".45" /><stop offset="1" stopColor="#7a3f7c" stopOpacity="0" /></radialGradient>
        <radialGradient id="lamp"><stop offset="0" stopColor="#ffd27a" /><stop offset="1" stopColor="#ffd27a" stopOpacity="0" /></radialGradient>
      </defs>
      <rect width={VW} height="900" fill="url(#sky)" />
      <g style={layer(6)}>{stars.map((s, i) => <circle key={i} className="star" cx={s.x} cy={s.y} r={s.s} style={{ animationDelay: s.d + 's' }} />)}
        <circle cx="1180" cy="150" r="120" fill="url(#moon)" /><circle cx="1180" cy="150" r="30" fill="#fff4d6" /></g>
      <g className="cloud" style={layer(10)}><ellipse cx="420" cy="330" rx="210" ry="11" /><ellipse cx="520" cy="318" rx="120" ry="8" /></g>
      <g className="cloud slow" style={layer(14)}><ellipse cx="1100" cy="400" rx="240" ry="10" /></g>
      {/* Erciyes: iki zirve, kar ve sırtlar */}
      <g style={layer(14)}>
        <ellipse cx="780" cy="560" rx="760" ry="260" fill="url(#dusk)" />
        <path d="M0 720 L300 600 L470 520 L600 430 L690 330 L735 268 L772 300 L810 262 L850 318 L930 420 L1060 520 L1250 610 L1600 700 L1600 900 L0 900Z" fill="url(#mtn)" stroke="#ffab84" strokeOpacity=".55" strokeWidth="1.5" />
        <path d="M690 330 L735 268 L772 300 L810 262 L850 318 L880 360 L858 352 L842 374 L822 350 L800 380 L780 352 L760 382 L742 356 L722 378 L706 352 L676 372Z" fill="url(#snow)" />
        <path d="M735 268 L716 330 M810 262 L828 330 M772 300 L770 350" stroke="#ffffff7a" strokeWidth="2" fill="none" />
        <path d="M0 780 L260 690 L420 720 L620 650 L820 700 L1000 640 L1220 700 L1600 660 L1600 900 L0 900Z" fill="#2a1f57" />
      </g>
      <g style={layer(22)}>{back.map((b, i) => <rect key={i} x={b.x} y={900 - b.h - 60} width={b.w} height={b.h + 60} fill="#3a2c72" opacity=".9" />)}</g>
      {/* Kayseri: kale surları, Hunat camii, saat kulesi */}
      <g style={layer(30)} className="landmarks">
        <path d="M300 900 V770 h18 v-14 h12 v14 h16 v-14 h12 v14 h16 v-14 h12 v14 h16 v-14 h12 v14 h18 v-34 h14 v-12 h10 v12 h10 v-12 h10 v12 h14 v34 h16 v-14 h12 v14 h16 v-14 h12 v14 h16 v-14 h12 v14 h18 V900Z" fill="#100b27" />
        <path d="M368 736 h24 v-40 h-24z M488 736 h24 v-40 h-24z" fill="#100b27" />
        <g fill="#100b27"><path d="M600 900 V770 h20 a80 70 0 0 1 160 0 h20 V900Z" /><path d="M690 700 h10 v-22 h-10z" /><circle cx="695" cy="674" r="5" />
          <path d="M586 900 V640 l7 -24 l7 24 V900Z" /><path d="M790 900 V620 l7 -26 l7 26 V900Z" /><rect x="582" y="700" width="22" height="5" rx="2" /><rect x="786" y="680" width="22" height="5" rx="2" /></g>
        <g fill="#100b27"><rect x="880" y="640" width="42" height="260" /><path d="M874 640 h54 l-27 -46Z" /><rect x="874" y="700" width="54" height="8" /></g>
        <circle cx="901" cy="666" r="11" fill="#ffd27a" className="clock" /><path d="M901 666 v-7 M901 666 h5" stroke="#1b1340" strokeWidth="2" />
        <rect x="270" y="868" width="820" height="32" fill="#15102f" />
        {lamps.map(x => <g key={x}><rect x={x} y="842" width="2.5" height="28" fill="#15102f" /><circle cx={x + 1} cy="840" r="14" fill="url(#lamp)" className="street" /><circle cx={x + 1} cy="840" r="2.5" fill="#ffe1a0" /></g>)}
        <rect x="270" y="866" width="820" height="3" fill="url(#glowline)" />
      </g>
      <g style={layer(40)}>{front.map((b, i) => <g key={i}><rect x={b.x} y={900 - b.h} width={b.w} height={b.h} rx="3" fill="#140e30" /><rect x={b.x + 4} y={900 - b.h - 8} width={b.w - 8} height="8" fill="#1d1540" />
        {b.win.map((w, j) => <rect key={j} className={w.on ? 'win on' : 'win'} x={w.x} y={w.y} width="9" height="13" rx="1.5" style={{ animationDelay: w.d + 's' }} />)}</g>)}</g>
    </svg>
    <div className="gate-copy">
      <span className="gate-kicker">Site ve apartman yönetimi</span>
      <h1>Her pencerenin ardında bir komşu.</h1>
      <p>Aidat, borç takibi, talepler, duyurular ve komşuluk; yöneticiler ve sakinler için tek uygulama.</p>
    </div>
    <ul className="gate-feed" aria-live="off">
      {shown.map(([who, what, tone], i) => <li key={(tick + i) % EVENTS.length} className={'feed-' + tone} style={{ '--i': i } as CSSProperties}><span className="plate small">{who}</span>{what}</li>)}
    </ul>
  </section>;
}
