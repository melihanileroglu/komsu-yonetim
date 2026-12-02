// Bina gündemi fotoğrafları: seçme (en fazla 3, cihazda küçültülür), küçük resim ve büyük görünüm.
import { useEffect, useState } from 'react';
import { Camera, X, ImageOff } from 'lucide-react';
import { photoUrl } from './api';
import { useBack } from './native';

export const MAX_PHOTOS = 3;
/** Fotoğrafı en uzun kenarı 1280 px olacak şekilde küçültüp JPEG'e çevirir (konum gibi EXIF bilgileri de böylece silinir). */
export async function shrinkPhoto(file: File): Promise<string> {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type) && !/\.(jpe?g|png|webp|heic)$/i.test(file.name)) throw Error('Yalnızca fotoğraf (JPEG, PNG, WebP) seçin');
  if (file.size > 25_000_000) throw Error('Fotoğraf çok büyük (en fazla 25 MB)');
  const bitmap = await createImageBitmap(file).catch(() => { throw Error('Bu fotoğraf açılamadı. JPEG veya PNG deneyin.'); });
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height); bitmap.close?.();
  for (const q of [0.82, 0.7, 0.55]) { const url = canvas.toDataURL('image/jpeg', q); if (url.length * 0.75 < 1_400_000) return url; }
  throw Error('Fotoğraf küçültülemedi');
}

export function PhotoPicker({ value, onChange, onError }: { value: string[]; onChange: (v: string[]) => void; onError: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    const room = MAX_PHOTOS - value.length;
    if (files.length > room) onError(`En fazla ${MAX_PHOTOS} fotoğraf ekleyebilirsiniz; ilk ${room} tanesi alındı.`);
    setBusy(true);
    try { const out = [...value]; for (const f of [...files].slice(0, room)) out.push(await shrinkPhoto(f)); onChange(out); }
    catch (e) { onError((e as Error).message); } finally { setBusy(false); }
  };
  return <div className="photo-picker">
    {value.map((src, i) => <figure key={i}><img src={src} alt={`Seçilen fotoğraf ${i + 1}`} /><button type="button" className="icon" aria-label={`Fotoğraf ${i + 1}'i kaldır`} onClick={() => onChange(value.filter((_, j) => j !== i))}><X size={14} /></button></figure>)}
    {value.length < MAX_PHOTOS && <label className={'photo-add' + (busy ? ' busy' : '')}><Camera size={20} /><span>{busy ? 'Hazırlanıyor…' : value.length ? 'Fotoğraf ekle' : 'Fotoğraf ekle'}</span><small>{value.length}/{MAX_PHOTOS}</small><input type="file" accept="image/jpeg,image/png,image/webp,image/heic" multiple onChange={e => { add(e.target.files); e.target.value = ''; }} disabled={busy} /></label>}
  </div>;
}

function Thumb({ id, onOpen }: { id: number; onOpen: (src: string) => void }) {
  const [src, setSrc] = useState(''); const [err, setErr] = useState(false);
  useEffect(() => { let live = true; photoUrl(id).then(u => live && setSrc(u)).catch(() => live && setErr(true)); return () => { live = false; }; }, [id]);
  if (err) return <span className="photo-thumb missing" title="Fotoğraf yüklenemedi"><ImageOff size={16} /></span>;
  return <button type="button" className="photo-thumb" onClick={() => src && onOpen(src)} aria-label="Fotoğrafı büyüt">{src ? <img src={src} alt="Sorunun fotoğrafı" loading="lazy" /> : <span className="photo-loading" />}</button>;
}

export function PhotoStrip({ ids }: { ids?: number[] }) {
  const [big, setBig] = useState('');
  useBack(!!big, () => setBig(''));
  useEffect(() => { if (!big) return; const k = (e: KeyboardEvent) => e.key === 'Escape' && setBig(''); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [big]);
  if (!ids?.length) return null;
  return <><div className="photo-strip">{ids.map(id => <Thumb key={id} id={id} onOpen={setBig} />)}</div>
    {big && <div className="overlay photo-lightbox" role="dialog" aria-modal="true" aria-label="Fotoğraf" onClick={() => setBig('')}><img src={big} alt="Sorunun fotoğrafı (büyük)" /><button className="icon" aria-label="Kapat" onClick={() => setBig('')}><X /></button></div>}</>;
}
