// Dependency-free slippy map (Web Mercator) on OpenStreetMap raster tiles (açık kaynak, anahtar gerektirmez).
// Supports drag to pan, wheel and buttons to zoom, markers with labels and click-to-pick.
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import { Minus, Plus, LocateFixed } from 'lucide-react';

export type Marker = { id: string; lat: number; lng: number; label: string; tone?: string; badge?: string };
const TILE = 256;
/** Varsayılan harita merkezi: Kayseri (Cumhuriyet Meydanı). */
export const KAYSERI = { lat: 38.7205, lng: 35.4826, z: 12 };
const MIN_Z = 3, MAX_Z = 18;
const clampLat = (lat: number) => Math.max(-85, Math.min(85, lat));
const project = (lat: number, lng: number, z: number) => {
  const s = TILE * 2 ** z, rad = clampLat(lat) * Math.PI / 180;
  return { x: (lng + 180) / 360 * s, y: (1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2 * s };
};
const unproject = (x: number, y: number, z: number) => {
  const s = TILE * 2 ** z, n = Math.PI - 2 * Math.PI * y / s;
  return { lat: 180 / Math.PI * Math.atan(Math.sinh(n)), lng: x / s * 360 - 180 };
};
/** Zoom level and center that fit every marker into a box of the given size. */
function fit(markers: Marker[], w: number, h: number) {
  if (!markers.length) return { ...KAYSERI }; // varsayılan: Kayseri merkez
  if (markers.length === 1) return { lat: markers[0].lat, lng: markers[0].lng, z: 15 };
  for (let z = 16; z >= MIN_Z; z--) {
    const pts = markers.map(m => project(m.lat, m.lng, z));
    const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
    if (Math.max(...xs) - Math.min(...xs) < w - 120 && Math.max(...ys) - Math.min(...ys) < h - 120) {
      const c = unproject((Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...ys) + Math.min(...ys)) / 2, z);
      return { ...c, z };
    }
  }
  return { lat: markers[0].lat, lng: markers[0].lng, z: MIN_Z };
}

export function MapView({ markers, selected, onSelect, onPick, height = 420, children, pickHint, route }: {
  markers: Marker[]; selected?: string; onSelect?: (id: string) => void; onPick?: (lat: number, lng: number) => void;
  height?: number; children?: ReactNode; pickHint?: string; route?: [number, number][] | null;
}) {
  // Rota varsa harita, işaretlerle birlikte rotanın tamamını gösterecek şekilde ortalanır.
  const fitPts = route?.length ? [...markers, ...route.filter((_, i) => i % 5 === 0 || i === route.length - 1).map(([lat, lng], i) => ({ id: 'r' + i, lat, lng, label: '' }))] : markers;
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: height });
  const [view, setView] = useState<{ lat: number; lng: number; z: number } | null>(null);
  const drag = useRef<{ x: number; y: number; moved: boolean; cx: number; cy: number } | null>(null);
  const markerKey = markers.map(m => `${m.id}:${m.lat}:${m.lng}`).join('|') + '|' + (route?.length || 0) + ':' + (route?.[0]?.join(',') || '');

  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el); setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);
  const wheel = useRef<(e: WheelEvent) => void>(() => {});
  useEffect(() => {
    // A non-passive listener so the page does not scroll while zooming the map.
    const el = box.current; if (!el) return;
    const h = (e: WheelEvent) => { e.preventDefault(); wheel.current(e); };
    el.addEventListener('wheel', h, { passive: false });
    return () => el.removeEventListener('wheel', h);
  }, []);
  // Re-fit when the set of markers changes (e.g. another site was chosen).
  useEffect(() => { if (size.w > 0) setView(fit(fitPts, size.w, size.h)); }, [markerKey, size.w > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  const v = view || fit(fitPts, size.w, size.h);
  const c = project(v.lat, v.lng, v.z);
  const left = c.x - size.w / 2, top = c.y - size.h / 2;
  const tiles = useMemo(() => {
    const out: { key: string; x: number; y: number; url: string }[] = [];
    const n = 2 ** v.z;
    for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + size.w) / TILE); tx++) {
      for (let ty = Math.floor(top / TILE); ty <= Math.floor((top + size.h) / TILE); ty++) {
        if (ty < 0 || ty >= n) continue;
        const wx = ((tx % n) + n) % n;
        out.push({ key: `${v.z}/${tx}/${ty}`, x: tx * TILE - left, y: ty * TILE - top, url: `https://tile.openstreetmap.org/${v.z}/${wx}/${ty}.png` });
      }
    }
    return out;
  }, [v.z, left, top, size.w, size.h]);

  const zoomAt = (dz: number, px = size.w / 2, py = size.h / 2) => {
    const z = Math.max(MIN_Z, Math.min(MAX_Z, v.z + dz)); if (z === v.z) return;
    const anchor = unproject(left + px, top + py, v.z);
    const a = project(anchor.lat, anchor.lng, z);
    setView({ ...unproject(a.x - px + size.w / 2, a.y - py + size.h / 2, z), z });
  };
  wheel.current = e => { const r = box.current!.getBoundingClientRect(); zoomAt(e.deltaY < 0 ? 1 : -1, e.clientX - r.left, e.clientY - r.top); };
  const down = (e: RPointerEvent<HTMLDivElement>) => { if ((e.target as HTMLElement).closest('button')) return; drag.current = { x: e.clientX, y: e.clientY, moved: false, cx: c.x, cy: c.y }; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); };
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current; if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) d.moved = true;
    if (d.moved) setView({ ...unproject(d.cx - dx, d.cy - dy, v.z), z: v.z });
  };
  const up = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current; drag.current = null; if (!d || d.moved || !onPick) return;
    const r = box.current!.getBoundingClientRect();
    const p = unproject(left + e.clientX - r.left, top + e.clientY - r.top, v.z);
    onPick(Math.round(p.lat * 1e6) / 1e6, Math.round(p.lng * 1e6) / 1e6);
  };

  return <div className={'map' + (onPick ? ' picking' : '')} style={{ height }} ref={box} onPointerDown={down} onPointerMove={move} onPointerUp={up}
>
    <div className="map-tiles" aria-hidden="true">{tiles.map(t => <img key={t.key} src={t.url} alt="" draggable={false} referrerPolicy="strict-origin-when-cross-origin" style={{ left: t.x, top: t.y }} onError={e => { (e.target as HTMLImageElement).style.visibility = 'hidden'; }} />)}</div>
    {route && route.length > 1 && <svg className="map-route" width={size.w} height={size.h} aria-hidden="true"><polyline points={route.map(([lat, lng]) => { const p = project(lat, lng, v.z); return `${p.x - left},${p.y - top}`; }).join(' ')} /></svg>}
    {markers.map(m => { const p = project(m.lat, m.lng, v.z); return <button type="button" key={m.id} className={'map-marker tone-' + (m.tone || 'success') + (selected === m.id ? ' selected' : '')} style={{ left: p.x - left, top: p.y - top }} onClick={() => onSelect?.(m.id)} title={m.label}>
      <span className="pin" /><span className="map-label">{m.label}{m.badge && <em>{m.badge}</em>}</span></button>; })}
    <div className="map-controls"><button type="button" aria-label="Yakınlaştır" onClick={() => zoomAt(1)}><Plus size={16} /></button><button type="button" aria-label="Uzaklaştır" onClick={() => zoomAt(-1)}><Minus size={16} /></button><button type="button" aria-label="Tümünü göster" onClick={() => setView(fit(fitPts, size.w, size.h))}><LocateFixed size={16} /></button></div>
    {pickHint && <div className="map-hint">{pickHint}</div>}
    {children}
    <div className="map-attribution">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> katkıda bulunanlar</div>
  </div>;
}
