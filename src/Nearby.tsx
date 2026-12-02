// Çevre: binanın yakınındaki nöbetçi eczaneler, eczaneler, aile sağlığı merkezleri ve hastaneler; rota çizimi;
// planlı elektrik / su / doğalgaz kesintileri. Yer verisi OpenStreetMap (Overpass), rota OSRM üzerinden gelir.
import { useEffect, useMemo, useState } from 'react';
import { Navigation, Phone, Cross, Hospital, Stethoscope, Zap, Droplets, Flame, Plus, Trash2, X, ExternalLink, Car, Footprints } from 'lucide-react';
import { api, isNativeApp } from './api';
import { openExternal } from './native';
/** Telefonda dış bağlantılar sistem tarayıcısında / Haritalar uygulamasında açılır. */
const ext = (url: string) => (e: React.MouseEvent) => { e.stopPropagation(); if (isNativeApp()) { e.preventDefault(); openExternal(url); } };
import { MapView, type Marker } from './MapView';
import { overpassQuery, parsePlaces, fmtDistance, neighborhoodOf, outageText, OUTAGE_TYPES } from '../server/nearby.mjs';

type Place = { id: string; kind: string; name: string; lat?: number; lng?: number; address: string; phone: string; distance?: number | null; duty?: boolean; hours?: string; sample?: boolean };
type Site = { id: number; name: string; lat?: number | null; lng?: number | null; address?: string; district?: string; city?: string };
export type Outage = { id: number; type: string; district: string; neighborhoods: string[]; start: number; end: number; description: string; source: string; createdBy?: number };
const TYPE_ICON: Record<string, typeof Zap> = { Elektrik: Zap, Su: Droplets, Doğalgaz: Flame };
const FILTERS = [['eczane', 'Eczaneler', Cross], ['saglik', 'Sağlık ocağı / ASM', Stethoscope], ['hastane', 'Hastaneler', Hospital]] as const;
/** Google Haritalar yol tarifi (ücretsiz bağlantı; telefonda Haritalar uygulamasında açılır). */
export const googleDirections = (from: { lat: number; lng: number }, to: { lat: number; lng: number }) => `https://www.google.com/maps/dir/?api=1&origin=${from.lat},${from.lng}&destination=${to.lat},${to.lng}&travelmode=driving`;
const EDEVLET = 'https://www.turkiye.gov.tr/saglik-titck-nobetci-eczane-sorgulama';
const CACHE = 'komsu.nearby.';

async function loadPlaces(site: Site): Promise<Place[]> {
  const key = CACHE + site.id + ':' + site.lat + ',' + site.lng;
  try { const c = JSON.parse(sessionStorage.getItem(key) || 'null'); if (c && Date.now() - c.at < 6 * 3600e3) return c.places; } catch { /* yok */ }
  const r = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: 'data=' + encodeURIComponent(overpassQuery(Number(site.lat), Number(site.lng))), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
  if (!r.ok) throw Error('Yakındaki yerler şu an alınamadı');
  const places = parsePlaces(await r.json(), { lat: Number(site.lat), lng: Number(site.lng) }) as Place[];
  try { sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), places })); } catch { /* dolu */ }
  return places;
}
type Route = { points: [number, number][]; meters: number; seconds: number; to: Place };
async function loadRoute(from: { lat: number; lng: number }, to: Place): Promise<Route> {
  const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`);
  const j = await r.json(); const route = j.routes?.[0]; if (!route) throw Error('Rota bulunamadı');
  return { points: route.geometry.coordinates.map(([lng, lat]: [number, number]) => [lat, lng]), meters: route.distance, seconds: route.duration, to };
}
const mins = (s: number) => s < 60 ? '1 dk' : s < 3600 ? `${Math.round(s / 60)} dk` : `${Math.floor(s / 3600)} sa ${Math.round((s % 3600) / 60)} dk`;

export function OutageList({ outages, canManage, onDelete }: { outages: Outage[]; canManage?: boolean; onDelete?: (o: Outage) => void }) {
  if (!outages.length) return <p className="form-note">Önümüzdeki günlerde bu bölge için duyurulmuş planlı kesinti yok.</p>;
  return <div className="outage-list">{outages.map(o => { const Icon = TYPE_ICON[o.type] || Zap; const now = Date.now() >= o.start; return <article key={o.id} className={'outage ' + o.type.toLocaleLowerCase('tr').replace('ğ', 'g')}><span className="outage-icon"><Icon size={18} /></span><div><b>{now ? 'Şu an: ' : ''}{o.type} kesintisi</b><span>{outageText(o)}</span>{o.description && <small>{o.description}</small>}{o.source && <small className="outage-src">Kaynak: {o.source}</small>}</div>{canManage && onDelete && <button className="icon" aria-label="Kesintiyi sil" onClick={() => onDelete(o)}><Trash2 size={15} /></button>}</article>; })}</div>;
}

function OutageForm({ site, onClose, onSaved, notify }: { site: Site; onClose: () => void; onSaved: () => void; notify: (m: string) => void }) {
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const d = new Date(); d.setDate(d.getDate() + 1); const day = d.toLocaleDateString('sv-SE');
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; setBusy(true); setError('');
    try { const r = await api('outages', 'POST', { type: f.type, district: f.district, neighborhoods: f.neighborhoods, start: `${f.date}T${f.from}`, end: `${f.date}T${f.to}`, description: f.description, source: f.source }); notify(`Kesinti kaydedildi; ${r.notified} kişiye bildirim gitti.`); onSaved(); onClose(); }
    catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  return <div className="overlay" onMouseDown={e => e.target === e.currentTarget && onClose()}><form className="modal" onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="out-title">
    <div className="modal-head"><div><h2 id="out-title">Planlı kesinti ekle</h2><p>Dağıtım şirketinin duyurusundaki bilgileri girin. Etkilenen binalardaki sakinlere bildirim gider.</p></div><button type="button" className="icon" aria-label="Kapat" onClick={onClose}><X /></button></div>
    <div className="form-grid">
      <div className="field-grid"><label>Tür<select name="type">{OUTAGE_TYPES.map((t: string) => <option key={t}>{t}</option>)}</select></label><label>İlçe<input name="district" required defaultValue={site.district || ''} /></label></div>
      <label>Mahalleler <small>(virgülle; boş bırakılırsa tüm ilçe)</small><input name="neighborhoods" defaultValue={neighborhoodOf(site.address)} /></label>
      <div className="field-grid three"><label>Tarih<input type="date" name="date" required defaultValue={day} /></label><label>Başlangıç<input type="time" name="from" required defaultValue="09:00" /></label><label>Bitiş<input type="time" name="to" required defaultValue="17:00" /></label></div>
      <label>Açıklama<input name="description" maxLength={500} placeholder="Örn. trafo bakımı" /></label>
      <label>Kaynak<input name="source" maxLength={200} placeholder="Örn. KCETAŞ planlı kesintiler sayfası" /></label>
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
    <div className="form-actions"><button type="button" className="secondary" onClick={onClose}>Vazgeç</button><button className="primary" disabled={busy}>{busy ? 'Kaydediliyor…' : 'Kaydet ve bildir'}</button></div>
  </form></div>;
}

export function NearbyPage({ sites = [], site: fixed, outages = [], canManage, refresh, notify }: { sites?: Site[]; buildings?: unknown; site?: Site | null; outages?: Outage[]; canManage?: boolean; refresh?: () => Promise<void>; notify: (m: string) => void }) {
  const located = (fixed ? [fixed] : sites).filter(x => x && x.lat != null && x.lng != null) as Site[];
  const [siteId, setSiteId] = useState<number | undefined>(located[0]?.id);
  const site = located.find(x => x.id === siteId) || located[0];
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [error, setError] = useState(''); const [filter, setFilter] = useState<string>('eczane'); const [sel, setSel] = useState<string>(''); const [route, setRoute] = useState<Route | null>(null); const [routing, setRouting] = useState(''); const [form, setForm] = useState(false);
  useEffect(() => {
    if (!site) return; setPlaces(null); setError(''); setRoute(null); setSel('');
    loadPlaces(site).then(setPlaces).catch(e => { setError((e as Error).message); setPlaces([]); });
  }, [site?.id]);
  const origin = site ? { lat: Number(site.lat), lng: Number(site.lng) } : null;
  const list = useMemo(() => !places ? [] : filter === 'saglik' ? places.filter(p => p.kind === 'asm' || p.kind === 'klinik') : places.filter(p => p.kind === filter), [places, filter]);
  const markers: Marker[] = [...(origin ? [{ id: 'home', lat: origin.lat, lng: origin.lng, label: site!.name, tone: 'info' }] : []), ...list.filter(p => p.lat != null).slice(0, 25).map(p => ({ id: p.id, lat: p.lat!, lng: p.lng!, label: p.name, tone: p.duty ? 'danger' : p.kind === 'hastane' ? 'warning' : 'success', badge: p.distance != null ? fmtDistance(p.distance) : undefined }))];
  const go = async (p: Place) => { if (!origin || p.lat == null) return; setSel(p.id); setRouting(p.id); try { setRoute(await loadRoute(origin, p)); } catch (e) { notify((e as Error).message); } finally { setRouting(''); } };
  const removeOutage = async (o: Outage) => { if (!confirm('Kesinti kaydı silinsin mi?')) return; try { await api('outages/' + o.id, 'DELETE'); await refresh?.(); } catch (e) { notify((e as Error).message); } };
  const mine = site ? outages : [];
  if (!site) return <div className="panel empty-state"><Cross size={26} /><b>Konum yok</b><p>Yerleşkenin haritadaki konumu girildiğinde çevredeki eczane ve sağlık kuruluşları burada görünür.</p></div>;
  return <div className="nearby">
    <section className="panel nearby-outages"><div className="nearby-head"><div><h3>Planlı kesintiler</h3><small>{site.name} · {[neighborhoodOf(site.address), site.district].filter(Boolean).join(', ')}</small></div>{canManage && <button className="secondary" onClick={() => setForm(true)}><Plus size={16} />Kesinti ekle</button>}</div>
      <OutageList outages={mine} canManage={canManage} onDelete={removeOutage} /></section>
    <section className="panel nearby-map">
      <div className="nearby-head"><div><h3>Çevredeki sağlık hizmetleri</h3><small>Binaya uzaklık, kuş uçuşu. Kaynak: OpenStreetMap katkıda bulunanlar.</small></div>{!fixed && located.length > 1 && <select value={site.id} onChange={e => setSiteId(Number(e.target.value))} aria-label="Yerleşke">{located.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}</div>
      <div className="wa-filters nearby-filters" role="tablist">{FILTERS.map(([k, l]) => <button key={k} role="tab" aria-selected={filter === k} className={filter === k ? 'on' : ''} onClick={() => { setFilter(k); setRoute(null); setSel(''); }}>{l}</button>)}</div>
      <div className="nearby-body">
        <div className="nearby-list">
          {filter === 'eczane' && <div className="nearby-note"><p>Bugün hangi eczanenin <b>nöbetçi</b> olduğu, il sağlık müdürlüğünün onayladığı resmî listede (e-Devlet) yayımlanır.</p><a className="secondary button edevlet" href={EDEVLET} target="_blank" rel="noreferrer" onClick={ext(EDEVLET)}><ExternalLink size={14} />e-Devlet’te bugünün nöbetçi eczaneleri</a></div>}
          {!places && !error && <p className="form-note">Yakındaki yerler yükleniyor…</p>}
          {error && <p className="form-error">{error}</p>}
          {places && !list.length && <p className="form-note">2,5 km içinde kayıtlı yer bulunamadı.</p>}
          {list.slice(0, 25).map(p => <article key={p.id} className={'place' + (sel === p.id ? ' on' : '')} onClick={() => setSel(p.id)}>
            <div><b>{p.name}{p.duty && <em className="duty">{p.sample ? 'Nöbetçi (örnek)' : 'Nöbetçi'}</em>}</b><small>{[p.address, p.hours].filter(Boolean).join(' · ') || ({ eczane: 'Eczane', hastane: 'Hastane', asm: 'Aile sağlığı merkezi', klinik: 'Sağlık kuruluşu', dis: 'Diş' } as Record<string, string>)[p.kind]}</small></div>
            <span className="place-dist">{p.distance != null ? fmtDistance(p.distance) : ''}</span>
            <div className="place-actions">{p.lat != null && <button className="primary" disabled={routing === p.id} onClick={e => { e.stopPropagation(); go(p); }}><Navigation size={15} />{routing === p.id ? 'Rota çiziliyor…' : 'Rota göster'}</button>}{p.lat != null && origin && <a className="secondary button" href={googleDirections(origin, { lat: p.lat, lng: p.lng! })} target="_blank" rel="noreferrer" onClick={ext(googleDirections(origin, { lat: p.lat, lng: p.lng! }))}><ExternalLink size={14} />Google Haritalar</a>}{p.phone && <a className="secondary button" href={'tel:' + p.phone.replace(/[^\d+]/g, '')} onClick={e => e.stopPropagation()}><Phone size={15} />Ara</a>}</div>
          </article>)}
        </div>
        <div className="nearby-mapbox"><MapView markers={markers} selected={sel} onSelect={id => { const p = list.find(x => x.id === id); if (p) go(p); }} route={route?.points} height={460}>
          {route && <div className="route-card"><b>{route.to.name}</b><span><Car size={14} />{(route.meters / 1000).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} km · {mins(route.seconds)}</span><span><Footprints size={14} />Yürüyerek yaklaşık {mins(route.meters / 1.3)}</span><a href={googleDirections(origin!, { lat: route.to.lat!, lng: route.to.lng! })} target="_blank" rel="noreferrer" onClick={ext(googleDirections(origin!, { lat: route.to.lat!, lng: route.to.lng! }))}><ExternalLink size={13} />Google Haritalar’da yol tarifi</a><button className="icon" aria-label="Rotayı kapat" onClick={() => { setRoute(null); setSel(''); }}><X size={15} /></button></div>}
        </MapView></div>
      </div>
      <p className="form-note nearby-foot">Yer bilgisi OpenStreetMap’ten, rota OSRM’den gelir; ikisi de ücretsizdir. “Google Haritalar” bağlantısı yol tarifini Google Haritalar’da açar. Acil durumda 112’yi arayın.</p>
    </section>
    {form && <OutageForm site={site} onClose={() => setForm(false)} onSaved={() => refresh?.()} notify={notify} />}
  </div>;
}
