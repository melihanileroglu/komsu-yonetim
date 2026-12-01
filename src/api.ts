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
const token = () => (isNativeApp() ? store.get('komsu.token') : '');

export async function api(url: string, method = 'GET', body?: unknown) {
  if (__KOMSU_DEMO__) { const { demoApi } = await import('./demo/backend'); return demoApi(url, method, body); }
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

export async function login(email: string, password: string, role: 'admin' | 'resident') {
  const d = await api('login', 'POST', { email, password, role, ...(isNativeApp() ? { client: 'mobile' } : {}) });
  if (d.token) store.set('komsu.token', d.token);
  return d;
}
export async function logout() {
  try { await api('logout', 'POST'); } finally { store.set('komsu.token', ''); }
}
