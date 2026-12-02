// Haftalık değerlendirme: sakinler her hafta temizlik, güvenlik, sessizlik, bakım ve yönetim iletişimini 1-5 puanlar.
// Yönetim yalnızca bina ortalamalarını ve adsız yorumları görür.
import { useState } from 'react';
import { Star, MessageSquareQuote } from 'lucide-react';
import { api } from './api';
import { SERIES } from './viz';
import { RATING_CATEGORIES as RC } from '../server/ops.mjs';
const RATING_CATEGORIES = RC as { key: string; label: string }[];

type Point = { week: string; label: string; count: number; avg: Record<string, number | null>; all: number | null };
type Summary = { building: string; series: Point[]; comments: { week: string; text: string; all: number }[] };
export type Ratings = { week: string; mine?: { scores: Record<string, number>; comment: string } | null; summary: Summary[] } | null;
const fmt = (n: number | null | undefined) => n == null ? '—' : n.toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const short = (label: string) => label.split(' – ')[0];

/** 1-5 ölçekli haftalık çizgi: ekseni sabit (1-5), boş haftalar boşluk olarak kalır. Üzerine gelince hafta ve daire sayısı görünür. */
function RatingLine({ points }: { points: Point[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 520, H = 180, L = 28, R = 12, T = 12, B = 26, n = points.length;
  const x = (i: number) => L + (n < 2 ? 0 : (i * (W - L - R)) / (n - 1)), y = (v: number) => T + ((5 - v) * (H - T - B)) / 4;
  const segs: string[] = []; let cur = '';
  points.forEach((p, i) => { if (p.all == null) { if (cur) segs.push(cur); cur = ''; return; } cur += (cur ? ' L' : 'M') + x(i) + ',' + y(p.all); });
  if (cur) segs.push(cur);
  const h = hover != null ? points[hover] : null;
  return <div className="rate-line"><svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Haftalık genel ortalama" onMouseLeave={() => setHover(null)}>
    {[1, 2, 3, 4, 5].map(v => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className={v === 3 ? 'mid' : ''} /><text x={L - 8} y={y(v) + 4} textAnchor="end">{v}</text></g>)}
    {points.map((p, i) => <text key={p.week} x={x(i)} y={H - 6} className="wk" textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}>{(i % 2 === (n - 1) % 2) ? short(p.label) : ''}</text>)}
    {segs.map((d, i) => <path key={i} d={d} stroke={SERIES[0]} />)}
    {points.map((p, i) => p.all != null && <circle key={p.week} cx={x(i)} cy={y(p.all)} r={hover === i ? 5 : 3.5} fill={SERIES[0]} />)}
    {points.map((p, i) => <rect key={'h' + i} x={x(i) - (W - L - R) / Math.max(1, n - 1) / 2} y={0} width={(W - L - R) / Math.max(1, n - 1)} height={H} fill="transparent" onMouseEnter={() => setHover(i)} />)}
    {h && hover != null && <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} className="cross" />}
  </svg>{h && <div className="rate-tip" style={{ left: `${(x(hover!) / W) * 100}%` }}><b>{fmt(h.all)}</b><span>{h.label}</span><small>{h.count} daire</small></div>}</div>;
}

function Bars({ p }: { p: Point }) {
  return <div className="rate-bars">{RATING_CATEGORIES.map(c => { const v = p.avg[c.key]; return <div key={c.key} className="rate-bar"><span>{c.label}</span><div><i style={{ width: v ? `${(v / 5) * 100}%` : 0 }} className={v != null && v < 3 ? 'low' : ''} /></div><b>{fmt(v)}</b></div>; })}</div>;
}

export function BuildingRating({ s, name }: { s: Summary; name: string }) {
  const last = [...s.series].reverse().find(p => p.count) || s.series[s.series.length - 1];
  const prev = s.series[s.series.indexOf(last) - 1];
  const delta = last?.all != null && prev?.all != null ? Math.round((last.all - prev.all) * 10) / 10 : null;
  const has = s.series.some(p => p.count);
  return <section className="panel rate-panel">
    <div className="rate-head"><div><h3>{name}</h3><small>{last?.count ? `${last.label} · ${last.count} daire puanladı` : 'Henüz puan yok'}</small></div>
      <div className="rate-score"><b>{fmt(last?.all)}</b><span>/ 5</span>{delta != null && delta !== 0 && <em className={delta > 0 ? 'up' : 'down'}>{delta > 0 ? '+' : ''}{fmt(delta)} geçen haftaya göre</em>}</div></div>
    {has ? <div className="rate-body"><div className="rate-chart"><small>Genel ortalama, son {s.series.length} hafta</small><RatingLine points={s.series} /></div><Bars p={last} /></div>
      : <p className="form-note">Sakinler “Haftalık değerlendirme” kartından puan verdikçe burada haftalık ortalamalar görünür.</p>}
    {s.comments.length > 0 && <div className="rate-comments"><small><MessageSquareQuote size={14} />Sakin yorumları (adsız)</small>{s.comments.slice(0, 5).map((c, i) => <p key={i}><b>{fmt(c.all)}</b>{c.text}</p>)}</div>}
  </section>;
}

export function RatingsBoard({ ratings, buildings = [] }: { ratings: Ratings; buildings?: { code: string; name: string }[] }) {
  if (!ratings?.summary?.length) return <div className="panel empty-state"><Star size={26} /><b>Değerlendirme yok</b><p>Yönettiğiniz binalarda henüz puan verilmedi.</p></div>;
  const name = (c: string) => buildings.find(b => b.code === c)?.name || c;
  const ranked = [...ratings.summary].sort((a, b) => (b.series.some(p => p.count) ? 1 : 0) - (a.series.some(p => p.count) ? 1 : 0));
  return <><p className="rate-lead">Sakinler her hafta beş başlıkta 1-5 puan verir; yönetim daire veya kişi bilgisini görmez. Bir başlık 3'ün altına düşerse kırmızı görünür.</p>
    <div className="rate-grid">{ranked.map(s => <BuildingRating key={s.building} s={s} name={name(s.building)} />)}</div></>;
}

/** Sakin: bu haftanın puan formu. */
export function RatingForm({ ratings, refresh, notify }: { ratings: Ratings; refresh: () => Promise<void>; notify: (m: string) => void }) {
  const [scores, setScores] = useState<Record<string, number>>(ratings?.mine?.scores || {});
  const [comment, setComment] = useState(ratings?.mine?.comment || ''); const [busy, setBusy] = useState(false); const [open, setOpen] = useState(!ratings?.mine);
  if (!ratings) return null;
  const done = RATING_CATEGORIES.every(c => scores[c.key]);
  const save = async () => { setBusy(true); try { await api('ratings', 'POST', { scores, comment }); notify('Teşekkürler, puanınız kaydedildi. Bu hafta içinde değiştirebilirsiniz.'); setOpen(false); await refresh(); } catch (e) { notify((e as Error).message); } finally { setBusy(false); } };
  return <section className="panel rate-form">
    <div className="rate-form-head"><div><h3>Haftalık değerlendirme</h3><p>Binanızda bu hafta işler nasıldı? Puanınız adsız toplanır.</p></div>{ratings.mine && !open && <button className="secondary" onClick={() => setOpen(true)}>Puanımı değiştir</button>}</div>
    {open ? <>
      <div className="rate-rows">{RATING_CATEGORIES.map(c => <div key={c.key} className="rate-row" role="radiogroup" aria-label={c.label}><span>{c.label}</span><div className="stars">{[1, 2, 3, 4, 5].map(n => <button key={n} type="button" role="radio" aria-checked={scores[c.key] === n} aria-label={`${n} puan`} className={(scores[c.key] || 0) >= n ? 'on' : ''} onClick={() => setScores({ ...scores, [c.key]: n })}><Star size={22} /></button>)}</div></div>)}</div>
      <label className="rate-comment">Eklemek istediğiniz bir şey var mı? <small>(isteğe bağlı)</small><textarea rows={2} maxLength={300} value={comment} onChange={e => setComment(e.target.value)} placeholder="Örn. merdivenler bu hafta çok temizdi" /></label>
      <button className="primary" disabled={!done || busy} onClick={save}>{busy ? 'Kaydediliyor…' : done ? 'Puanı gönder' : 'Tüm başlıkları puanlayın'}</button>
    </> : <p className="rate-thanks">Bu haftaki puanınız alındı. Binanızın ortalaması aşağıda.</p>}
  </section>;
}
