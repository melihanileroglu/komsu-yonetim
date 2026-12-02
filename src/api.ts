// API access shared by the web app and the iOS/Android app (Capacitor).
// Web: same-origin requests with the HttpOnly session cookie.
// App: requests go to the configured server address with a Bearer token kept on the device.
type CapacitorGlobal = { isNativePlatform?: () => boolean; getPlatform?: () => string };
const cap = () => (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
export const isNativeApp = () => !!cap()?.isNativePlatform?.();
export const platform = () => cap()?.getPlatform?.() || 'web';

const store = {
  get: (k: string) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } },
  set: (k: string, v: string) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* storage unavailable */ } },
};
export const getServer = () => store.get('komsu.server') || __KOMSU_DEFAULT_SERVER__;
export const setServer = (url: string) => store.set('komsu.server', url.trim().replace(/\/+$/, ''));
/** Firmaların ortak alan adı (ör. komsu.app): "atlas" kodu https://atlas.komsu.app adresine bağlanır. Derlemede KOMSU_TENANT_DOMAIN ile verilir. */
export const TENANT_DOMAIN = __KOMSU_TENANT_DOMAIN__;
export const firmaInfo = () => ({ code: store.get('komsu.firma') || '', name: store.get('komsu.firmaName') || '' });
/** Firma kodunu (veya tam adresi) sunucu adresine çevirir, oradaki kurulumun Komşu olduğunu doğrular ve kaydeder. */
export async function connectFirma(input: string): Promise<string> {
  const v = input.trim().toLowerCase();
  if (!v) throw Error('Firma kodunu girin');
  let url: string;
  if (/^[a-z0-9-]{2,40}$/.test(v)) { if (!TENANT_DOMAIN) throw Error('Firma kodu yerine yönetiminizin verdiği tam adresi girin'); url = `https://${v}.${TENANT_DOMAIN}`; }
  else url = (/^https?:\/\//.test(v) ? v : 'https://' + v).replace(/\/+$/, '');
  let info: { app?: string; name?: string } = {};
  try { info = await (await fetch(url + '/api/info')).json(); } catch { throw Error('Firma bulunamadı. Kodu ve internet bağlantınızı kontrol edin.'); }
  if (info.app !== 'komsu') throw Error('Bu adreste Komşu kurulumu bulunamadı');
  if (url !== getServer()) store.set('komsu.token', '');
  store.set('komsu.server', url); store.set('komsu.firma', v); store.set('komsu.firmaName', info.name || '');
  return info.name || '';
}
const token = () => (isNativeApp() ? store.get('komsu.token') : '');
/** Demo modu: GitHub Pages demosunda her zaman; telefon uygulamasında kullanıcı "Demo ile dene" derse (veriler cihazda kalır). */
export const isDemo = () => __KOMSU_DEMO__ || (isNativeApp() && store.get('komsu.mode') === 'demo');
export const setMode = (mode: 'demo' | 'server') => { store.set('komsu.mode', mode === 'demo' ? 'demo' : ''); store.set('komsu.token', ''); };

export async function api(url: string, method = 'GET', body?: unknown) {
  if (isDemo()) { const { demoApi } = await import('./demo/backend'); return demoApi(url, method, body); }
  const base = isNativeApp() ? getServer() : '';
  if (isNativeApp() && !base) throw Error('Önce sunucu adresini girin');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const t = token(); if (t) headers.Authorization = 'Bearer ' + t;
  let r: Response;
  try { r = await fetch(base + '/api/' + url, { method, headers, body: body ? JSON.stringify(body) : undefined, credentials: isNativeApp() ? 'omit' : 'same-origin' }); }
  catch { throw Error(isNativeApp() ? 'Sunucuya bağlanılamadı. Sunucu adresini ve internet bağlantınızı kontrol edin.' : 'Bağlantı hatası'); }
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 && isNativeApp()) store.set('komsu.token', '');
  if (!r.ok) throw Error(d.error || 'Bağlantı hatası');
  return d;
}

/** Second step of sign-in / sign-up: the server sent a 6-digit code by SMS. devCode only in test/demo mode. */
export type Challenge = { twoFactor: true; challenge: string; phone: string; devCode?: string };
const client = () => (isNativeApp() ? { client: 'mobile' } : {});
const keep = (d: any) => { if (d.token) store.set('komsu.token', d.token); return d; };
export async function login(email: string, password: string, role: 'admin' | 'resident'): Promise<Challenge | { ok: true }> {
  return keep(await api('login', 'POST', { email, password, role, ...client() }));
}
export async function register(b: { firstName: string; lastName: string; phone: string; password: string }): Promise<Challenge> {
  return api('register', 'POST', { ...b, ...client() });
}
export async function verifyCode(challenge: string, code: string): Promise<{ ok: true; unit?: string }> {
  return keep(await api('verify', 'POST', { challenge, code, ...client() }));
}
export const resendCode = (challenge: string): Promise<Challenge> => api('resend', 'POST', { challenge });
export async function logout() {
  try { await api('logout', 'POST'); } finally { store.set('komsu.token', ''); }
}

/** Bina gündemi fotoğrafı: oturumla (çerez veya Bearer) alınır, tarayıcıda geçici bir adres olarak gösterilir. */
const photoCache = new Map<number, Promise<string>>();
export function photoUrl(id: number): Promise<string> {
  if (!photoCache.has(id)) photoCache.set(id, (async () => {
    if (isDemo()) return (await api('photos/' + id)).url as string;
    const headers: Record<string, string> = {}; const t = token(); if (t) headers.Authorization = 'Bearer ' + t;
    const r = await fetch((isNativeApp() ? getServer() : '') + '/api/photos/' + id, { headers, credentials: isNativeApp() ? 'omit' : 'same-origin' });
    if (!r.ok) throw Error('Fotoğraf yüklenemedi');
    return URL.createObjectURL(await r.blob());
  })().catch(e => { photoCache.delete(id); throw e; }));
  return photoCache.get(id)!;
}
