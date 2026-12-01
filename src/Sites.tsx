// Yerleşkeler: a "Site" (several blocks) or a single "Apartman". Site switcher for the sidebar,
// client-side filtering of the loaded data by yerleşke, the map page and the yerleşke form.
import { useEffect, useRef, useState } from 'react';
import { Building, Building2, Check, ChevronDown, House, MapPin, Pencil } from 'lucide-react';
import { MapView, type Marker } from './MapView';
import { Account, Row, currency } from './finance';
import { StageBadge } from './Collections';

type Data = { sites: Row[]; buildings: Row[]; units: Row[]; accounts: Record<string, Account>; [key: string]: any };

const codesOf = (data: Data, siteId: string) => new Set(data.buildings.filter(b => String(b.site) === siteId).map(b => b.code as string));

/** Returns the data narrowed to one yerleşke. Records meant for every yerleşke stay visible. */
export function filterBySite<T extends Data>(data: T, siteId: string): T {
  if (!siteId) return data;
  const codes = codesOf(data, siteId);
  const units = data.units.filter(u => codes.has(u.building || String(u.unit).split('-')[0]));
  const unitSet = new Set(units.map(u => u.unit));
  const scoped = (r: Row) => r.building ? codes.has(r.building) : (!r.site || String(r.site) === siteId);
  return {
    ...data,
    buildings: data.buildings.filter(b => codes.has(b.code)),
    units,
    accounts: Object.fromEntries(Object.entries(data.accounts || {}).filter(([u]) => unitSet.has(u))),
    transactions: (data.transactions || []).filter((t: Row) => t.type === 'Gider' ? scoped(t) : unitSet.has(t.unit)),
    requests: (data.requests || []).filter((r: Row) => unitSet.has(r.unit)),
    announcements: (data.announcements || []).filter(scoped),
    assets: (data.assets || []).filter(scoped),
    suppliers: (data.suppliers || []).filter((s: Row) => (s.buildings || []).some((c: string) => codes.has(c))),
    users: (data.users || []).filter((u: Row) => u.role === 'admin' || (u.role === 'manager' ? (u.buildings || []).some((c: string) => codes.has(c)) : unitSet.has(u.unit))),
  };
}

export function siteStats(data: Data, siteId: string) {
  const codes = codesOf(data, siteId);
  const acc = Object.values(data.accounts || {}).filter(a => codes.has(a.building));
  const late = acc.filter(a => a.outstanding > 0 && a.maxDaysLate > 0);
  return {
    buildings: codes.size, units: acc.length,
    debt: acc.reduce((t, a) => t + a.totalDue, 0),
    ihtar: late.filter(a => a.legalStatus === 'İhtar').length,
    icra: late.filter(a => a.legalStatus === 'İcra takibi').length,
    managers: (data.users || []).filter((u: Row) => u.role === 'manager' && (u.buildings || []).some((c: string) => codes.has(c))).map((u: Row) => u.name),
  };
}

const toneFor = (s: ReturnType<typeof siteStats>) => s.icra > 0 ? 'danger' : s.ihtar > 0 ? 'warning' : 'success';
const located = (s: Row) => s.lat !== null && s.lat !== undefined && s.lat !== '' && s.lng !== null && s.lng !== undefined && s.lng !== '';

/** Sidebar card: choose "Tüm yerleşkeler" or one site / apartment. */
export function SiteSwitcher({ data, value, onChange, isAdmin }: { data: Data; value: string; onChange: (id: string) => void; isAdmin: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); }; document.addEventListener('mousedown', close); return () => document.removeEventListener('mousedown', close); }, []);
  const current = data.sites.find(s => String(s.id) === value);
  const many = data.sites.length > 1;
  const subtitle = (s: Row) => { const n = data.buildings.filter(b => String(b.site) === String(s.id)).length; return s.type === 'Apartman' ? 'Apartman' : `Site · ${n} blok`; };
  return <div className="site-switcher" ref={ref}>
    <button type="button" className="site-card" aria-haspopup="listbox" aria-expanded={open} onClick={() => many && setOpen(!open)}>
      <div className="site-icon">{current?.type === 'Apartman' ? <House size={21} /> : <Building2 size={21} />}</div>
      <div><b>{current ? current.name : many ? (isAdmin ? 'Tüm yerleşkeler' : 'Yönettiğim yerler') : data.sites[0]?.name || 'Yerleşke yok'}</b>
        <small>{current ? subtitle(current) : many ? `${data.sites.length} yerleşke · ${data.buildings.length} bina` : data.sites[0] ? subtitle(data.sites[0]) : ''}</small></div>
      {many && <ChevronDown size={16} />}
    </button>
    {open && <div className="site-menu" role="listbox">
      <button type="button" role="option" aria-selected={!value} onClick={() => { onChange(''); setOpen(false); }}><Building size={16} /><span><b>{isAdmin ? 'Tüm yerleşkeler' : 'Tüm yönettiklerim'}</b><small>{data.sites.length} yerleşke</small></span>{!value && <Check size={16} />}</button>
      {data.sites.map(s => <button type="button" role="option" key={s.id} aria-selected={String(s.id) === value} onClick={() => { onChange(String(s.id)); setOpen(false); }}>{s.type === 'Apartman' ? <House size={16} /> : <Building2 size={16} />}<span><b>{s.name}</b><small>{subtitle(s)}{s.district ? ' · ' + s.district : ''}</small></span>{String(s.id) === value && <Check size={16} />}</button>)}
    </div>}
  </div>;
}

/** Map of all yerleşkeler with a summary list. */
export function SitesPage({ data, isAdmin, onEdit, onOpen }: { data: Data; isAdmin: boolean; onEdit: (row: Row) => void; onOpen: (siteId: string) => void }) {
  const [selected, setSelected] = useState('');
  const rows = data.sites.map(s => ({ site: s, stats: siteStats(data, String(s.id)) }));
  const markers: Marker[] = rows.filter(r => located(r.site)).map(r => ({ id: String(r.site.id), lat: Number(r.site.lat), lng: Number(r.site.lng), label: r.site.name, tone: toneFor(r.stats), badge: r.stats.units + ' daire' }));
  const sel = rows.find(r => String(r.site.id) === selected);
  const missing = rows.filter(r => !located(r.site));
  return <>
    <section className="panel map-panel">
      <div className="map-layout"><MapView markers={markers} selected={selected} onSelect={setSelected} height={460} />
        {sel ? <aside className="map-card">
          <span className="eyebrow">{sel.site.type === 'Apartman' ? 'APARTMAN' : 'SİTE'}{sel.site.district ? ' · ' + sel.site.district.toLocaleUpperCase('tr') : ''}</span>
          <h3>{sel.site.name}</h3>
          <p>{[sel.site.address, sel.site.district, sel.site.city].filter(Boolean).join(', ') || 'Adres girilmedi'}</p>
          <div className="map-card-stats"><span>Bina<b>{sel.stats.buildings}</b></span><span>Daire<b>{sel.stats.units}</b></span><span>Alacak<b className="debt">{currency(sel.stats.debt)}</b></span></div>
          <div className="map-card-stages">{sel.stats.ihtar > 0 && <StageBadge value="İhtar" />}{sel.stats.ihtar > 0 && <small>{sel.stats.ihtar} daire</small>}{sel.stats.icra > 0 && <StageBadge value="İcra takibi" />}{sel.stats.icra > 0 && <small>{sel.stats.icra} daire</small>}</div>
          <small>Yönetici: {sel.stats.managers.join(', ') || 'atanmadı'}</small>
          <div className="map-card-actions"><button className="primary" onClick={() => onOpen(String(sel.site.id))}>Bu yerleşkeye geç</button>{isAdmin && <button className="secondary" onClick={() => onEdit(sel.site)}><Pencil size={14} />Düzenle</button>}</div>
        </aside> : <aside className="map-card empty"><MapPin size={26} /><h3>Bir yerleşke seçin</h3><p>Ayrıntıları görmek için haritadaki bir işarete veya aşağıdaki listeden bir yerleşkeye tıklayın.</p></aside>}
      </div>
      <div className="map-legend"><span><i className="tone-success" />Gecikme yok</span><span><i className="tone-warning" />İhtarda daire var</span><span><i className="tone-danger" />İcra takibinde daire var</span>{missing.length > 0 && <span className="muted">{missing.length} yerleşkenin konumu girilmedi</span>}</div>
    </section>
    <section className="panel records">
      <div className="list-heading"><h3>Siteler ve apartmanlar<span className="pill">{rows.length} yerleşke</span></h3></div>
      <div className="table-wrap"><table><thead><tr>{['YERLEŞKE', 'TÜR', 'KONUM', 'BİNA', 'DAİRE', 'ALACAK', 'İHTAR', 'İCRA', 'YÖNETİCİ', ''].map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
        <tbody>{rows.map(({ site, stats }) => <tr key={site.id} className={selected === String(site.id) ? 'row-selected' : ''}>
          <td><button className="record-title" onClick={() => setSelected(String(site.id))}>{site.name}</button><small>{site.address || 'Adres girilmedi'}</small></td>
          <td>{site.type}</td><td>{located(site) ? <span className="located"><MapPin size={13} />{[site.district, site.city].filter(Boolean).join(' / ') || 'Konum var'}</span> : <span className="muted">Konum yok</span>}</td>
          <td>{stats.buildings}</td><td>{stats.units}</td><td><b className={stats.debt > 0 ? 'debt' : ''}>{currency(stats.debt)}</b></td><td>{stats.ihtar}</td><td>{stats.icra}</td><td className="wrap-cell">{stats.managers.join(', ') || <span className="muted">Atanmadı</span>}</td>
          <td className="row-actions"><button className="secondary" onClick={() => onOpen(String(site.id))}>Geç</button>{isAdmin && <button className="icon row-edit" aria-label="Yerleşkeyi düzenle" onClick={() => onEdit(site)}><Pencil size={15} /></button>}</td></tr>)}</tbody></table></div>
    </section>
  </>;
}

/** Form fields for a yerleşke, with click-to-pick location on the map. */
export function SiteFields({ row }: { row: Row }) {
  const [type, setType] = useState<string>(row.type || 'Site');
  const [lat, setLat] = useState<string>(row.lat ?? '');
  const [lng, setLng] = useState<string>(row.lng ?? '');
  const has = lat !== '' && lng !== '' && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng));
  const markers: Marker[] = has ? [{ id: 'here', lat: Number(lat), lng: Number(lng), label: row.name || 'Seçilen konum' }] : [];
  return <div className="fields">
    <div className="field-grid"><label>Ad<input name="name" required maxLength={100} defaultValue={row.name || ''} placeholder="Güneş Evleri Sitesi" /></label>
      <div className="label-like"><span>Tür</span><input type="hidden" name="type" value={type} /><div className="segmented" role="group" aria-label="Yerleşke türü">{['Site', 'Apartman'].map(t => <button type="button" key={t} aria-pressed={type === t} className={type === t ? 'selected' : ''} onClick={() => setType(t)}>{t === 'Site' ? 'Site (çok bloklu)' : 'Apartman (tek bina)'}</button>)}</div></div></div>
    <label>Adres<input name="address" maxLength={200} defaultValue={row.address || ''} placeholder="Mahalle, cadde, no" /></label>
    <div className="field-grid"><label>İlçe<input name="district" maxLength={60} defaultValue={row.district || ''} /></label><label>İl<input name="city" maxLength={60} defaultValue={row.city || ''} /></label></div>
    <label>Yönetim telefonu<input name="phone" type="tel" maxLength={30} defaultValue={row.phone || ''} /></label>
    <div className="label-like"><span>Konum</span>
      <MapView markers={markers} height={240} onPick={(a, b) => { setLat(String(a)); setLng(String(b)); }} pickHint={has ? 'Konumu değiştirmek için haritaya tıklayın' : 'Konumu işaretlemek için haritaya tıklayın'} />
      <div className="field-grid coords"><label>Enlem<input name="lat" inputMode="decimal" value={lat} onChange={e => setLat(e.target.value)} placeholder="40.99" /></label><label>Boylam<input name="lng" inputMode="decimal" value={lng} onChange={e => setLng(e.target.value)} placeholder="29.12" /></label></div>
    </div>
    <p className="form-note">{type === 'Apartman' ? 'Apartman tek bir binadır; binayı Binalar ekranından bu apartmana bağlayın.' : 'Sitenin bloklarını Binalar ekranından bu siteye bağlayın.'}</p>
  </div>;
}
