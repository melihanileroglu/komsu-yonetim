// iOS / Android (Capacitor) yerel özellikleri. Eklentiler window.Capacitor.Plugins üzerinden kullanılır;
// web sürümünde hiçbiri yüklenmez ve her fonksiyon sessizce tarayıcı karşılığına döner.
import { useEffect, useRef } from 'react';
import { isNativeApp, platform } from './api';

type Plugins = Record<string, any>;
const P = (): Plugins => (window as any).Capacitor?.Plugins || {};

/** Uygulama açılışında bir kez: platform sınıfları, durum çubuğu, klavye, açılış ekranını kapatma, geri tuşu. */
export async function initNative() {
  if (!isNativeApp()) return;
  document.documentElement.classList.add('native', 'platform-' + platform());
  const { StatusBar, SplashScreen, App, Keyboard } = P();
  try { await StatusBar?.setOverlaysWebView?.({ overlay: false }); } catch { /* iOS'ta yok */ }
  setStatusBar(false);
  try { await Keyboard?.setAccessoryBarVisible?.({ isVisible: true }); } catch { /* Android'de yok */ }
  // Android geri tuşu: önce açık pencere / alt sayfa kapanır, en sonda uygulamadan çıkılır.
  App?.addListener?.('backButton', () => { const h = backStack[backStack.length - 1]; if (h) h.current(); else App.exitApp?.(); });
  // Uygulama öne gelince veriler tazelensin.
  App?.addListener?.('appStateChange', ({ isActive }: { isActive: boolean }) => { if (isActive) window.dispatchEvent(new Event('komsu:resume')); });
  setTimeout(() => SplashScreen?.hide?.({ fadeOutDuration: 250 }), 150);
}

/** Koyu ekranlarda (giriş, görevli üst çubuğu) açık yazılı durum çubuğu; diğerlerinde koyu yazılı. */
export function setStatusBar(dark: boolean) {
  document.documentElement.style.setProperty('--statusbar', dark ? '#1b1640' : '#ffffff');
  const { StatusBar } = P(); if (!StatusBar) return;
  StatusBar.setStyle?.({ style: dark ? 'DARK' : 'LIGHT' }).catch?.(() => {});
  if (platform() === 'android') StatusBar.setBackgroundColor?.({ color: dark ? '#1b1640' : '#ffffff' }).catch?.(() => {});
}
export function useStatusBar(dark: boolean) { useEffect(() => { setStatusBar(dark); return () => setStatusBar(!dark); }, [dark]); }

const backStack: { current: () => void }[] = [];
/** Android geri tuşu: active iken fn çalışır (en son açılan önce). */
export function useBack(active: boolean, fn: () => void) {
  const ref = useRef(fn); ref.current = fn;
  useEffect(() => { if (!active) return; backStack.push(ref); return () => { const i = backStack.lastIndexOf(ref); if (i >= 0) backStack.splice(i, 1); }; }, [active]);
}

const toBase64 = (blob: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(blob); });
/** Dosya indirme: tarayıcıda normal indirme; telefonda dosyayı kaydedip paylaşım menüsünü açar (WhatsApp, Drive, Dosyalar…). */
export async function saveFile(name: string, blob: Blob) {
  const { Filesystem, Share } = P();
  if (isNativeApp() && Filesystem && Share) {
    const w = await Filesystem.writeFile({ path: name, data: await toBase64(blob), directory: 'CACHE' });
    await Share.share({ title: name, url: w.uri, dialogTitle: name }).catch(() => {});
    return;
  }
  const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
/** Dış bağlantılar (Google Haritalar, e-Devlet): telefonda sistem tarayıcısında / ilgili uygulamada açılır. */
export function openExternal(url: string) {
  const { Browser } = P();
  if (isNativeApp() && Browser && /^https?:/.test(url) && !/google\.[a-z.]+\/maps/.test(url)) { Browser.open({ url }).catch(() => window.open(url, '_system')); return; }
  window.open(url, '_blank', 'noopener');
}
/** Hafif titreşim (destek veren cihazlarda). */
export const tap = () => { P().Haptics?.impact?.({ style: 'LIGHT' }).catch?.(() => {}); };
