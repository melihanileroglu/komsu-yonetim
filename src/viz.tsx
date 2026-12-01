// Görselleştirmeler: yumuşak alan/çizgi grafik, halka grafik ve 3B bina görünümü. Bağımlılık yok.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';

/** Kategorik renkler: renk körlüğü denetiminden geçmiş sıra (dataviz doğrulayıcısı). 6. kategori "Diğer"e katlanır. */
export const SERIES = ['#5a4bd1', '#f47230', '#00a88a', '#e2a100', '#d0569a'];
export const OTHER = '#a19db8';
const tl = (n: number) => new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', maximumFractionDigits: 0 }).format(n);
const compact = (n: number) => n >= 1000 ? (n / 1000).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + ' bin' : n.toLocaleString('tr-TR', { maximumFractionDigits: 0 });

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null); const [w, setW] = useState(640);
  useEffect(() => { const el = ref.current; if (!el) return; const ro = new ResizeObserver(([e]) => setW(Math.max(260, e.contentRect.width))); ro.observe(el); return () => ro.disconnect(); }, []);
  return [ref, w] as const;
}
function niceMax(v: number) { if (v <= 0) return 1; const p = 10 ** Math.floor(Math.log10(v)); const m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; }
/** Monotone cubic curve through the points (no overshoot below zero). */
function smooth(pts: [number, number][]) {
  if (pts.length < 2) return pts.length ? `M${pts[0][0]},${pts[0][1]}` : '';
  const n = pts.length, d: number[] = [], m: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0]));
  m.push(d[0]); for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2); m.push(d[n - 2]);
  for (let i = 0; i < n - 1; i++) if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; } else { const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b; if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; } }
  let p = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < n - 1; i++) { const h = (pts[i + 1][0] - pts[i][0]) / 3; p += ` C${pts[i][0] + h},${pts[i][1] + m[i] * h} ${pts[i + 1][0] - h},${pts[i + 1][1] - m[i + 1] * h} ${pts[i + 1][0]},${pts[i + 1][1]}`; }
  return p;
}

export type Series = { name: string; color: string; values: number[]; kind?: 'area' | 'line'; dashed?: boolean };
/** Alan + çizgi grafik: tek eksen (TL), ızgara, imleç çizgisi ve tüm serileri gösteren ipucu. */
export function SmoothChart({ labels, series, height = 260, format = tl, extra }: { labels: string[]; series: Series[]; height?: number; format?: (n: number) => string; extra?: (i: number) => ReactNode }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const pad = { l: 46, r: 14, t: 14, b: 28 }, w = width - pad.l - pad.r, h = height - pad.t - pad.b;
  const max = niceMax(Math.max(1, ...series.flatMap(s => s.values)));
  const x = (i: number) => pad.l + (labels.length < 2 ? w / 2 : i * w / (labels.length - 1)), y = (v: number) => pad.t + h - v / max * h;
  const ticks = [0, .25, .5, .75, 1].map(t => t * max);
  const id = useMemo(() => 'g' + Math.random().toString(36).slice(2, 7), []);
  return <div className="viz-chart" ref={ref}>
    <div className="viz-legend">{series.map(s => <span key={s.name}><i style={{ background: s.color, borderRadius: s.kind === 'area' ? 3 : 8, height: s.kind === 'area' ? 10 : 3 }} />{s.name}</span>)}</div>
    <svg width={width} height={height} role="img" aria-label={series.map(s => s.name).join(', ')} onMouseLeave={() => setHover(null)}
      onMouseMove={e => { const r = (e.currentTarget as SVGElement).getBoundingClientRect(); const i = Math.round((e.clientX - r.left - pad.l) / (w / Math.max(1, labels.length - 1))); setHover(Math.max(0, Math.min(labels.length - 1, i))); }}>
      <defs>{series.map((s, k) => <linearGradient key={k} id={id + k} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={s.color} stopOpacity=".34" /><stop offset="1" stopColor={s.color} stopOpacity=".03" /></linearGradient>)}</defs>
      {ticks.map(t => <g key={t}><line x1={pad.l} x2={pad.l + w} y1={y(t)} y2={y(t)} className="viz-grid" /><text x={pad.l - 8} y={y(t) + 4} textAnchor="end" className="viz-axis">{compact(t)}</text></g>)}
      {labels.map((l, i) => (labels.length <= 12 || i % 2 === 0) && <text key={i} x={x(i)} y={height - 8} textAnchor="middle" className="viz-axis">{l}</text>)}
      {series.map((s, k) => { const pts = s.values.map((v, i) => [x(i), y(v)] as [number, number]); const line = smooth(pts);
        return <g key={s.name}>{s.kind === 'area' && <path d={`${line} L${x(s.values.length - 1)},${y(0)} L${x(0)},${y(0)} Z`} fill={`url(#${id + k})`} />}
          <path d={line} fill="none" stroke={s.color} strokeWidth={s.kind === 'area' ? 1.5 : 2.25} strokeDasharray={s.dashed ? '5 5' : undefined} strokeLinecap="round" />
          {s.kind !== 'area' && s.values.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r={hover === i ? 5 : 3.2} fill="#fff" stroke={s.color} strokeWidth="2" />)}</g>; })}
      {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + h} className="viz-cursor" />}
    </svg>
    {hover !== null && <div className="viz-tip" style={{ left: Math.min(width - 190, Math.max(0, x(hover) + 12)) }}>
      <b>{labels[hover]}</b>{series.map(s => <span key={s.name}><i style={{ background: s.color }} />{s.name}<em>{format(s.values[hover] || 0)}</em></span>)}{extra?.(hover)}</div>}
  </div>;
}

/** Halka grafik: dilimler arasında boşluk, ortada toplam, yanda değer ve yüzdeli açıklama. */
export function Donut({ items, center, format = tl }: { items: { name: string; value: number; color: string }[]; center: string; format?: (n: number) => string }) {
  const total = items.reduce((s, i) => s + i.value, 0) || 1, R = 70, r = 46, C = 2 * Math.PI;
  const [hover, setHover] = useState<string | null>(null);
  let a = -Math.PI / 2;
  const arc = (from: number, to: number) => { const g = Math.min(0.025, (to - from) / 4), p = (rad: number, ang: number) => `${90 + rad * Math.cos(ang)},${90 + rad * Math.sin(ang)}`, f = from + g, t = to - g, large = t - f > Math.PI ? 1 : 0; return `M${p(R, f)} A${R},${R} 0 ${large} 1 ${p(R, t)} L${p(r, t)} A${r},${r} 0 ${large} 0 ${p(r, f)} Z`; };
  return <div className="viz-donut">
    <svg viewBox="0 0 180 180" width="180" height="180" role="img" aria-label={center}>
      {items.map(it => { const from = a; a += it.value / total * C; return <path key={it.name} d={arc(from, a)} fill={it.color} opacity={hover && hover !== it.name ? .35 : 1} onMouseEnter={() => setHover(it.name)} onMouseLeave={() => setHover(null)} />; })}
      <text x="90" y="86" textAnchor="middle" className="viz-donut-total">{hover ? Math.round((items.find(i => i.name === hover)!.value / total) * 100) + '%' : format(total)}</text>
      <text x="90" y="104" textAnchor="middle" className="viz-axis">{hover || center}</text>
    </svg>
    <ul>{items.map(it => <li key={it.name} onMouseEnter={() => setHover(it.name)} onMouseLeave={() => setHover(null)}><i style={{ background: it.color }} /><span>{it.name}</span><b>{format(it.value)}</b><small>%{Math.round(it.value / total * 100)}</small></li>)}</ul>
  </div>;
}

// ——— 3B bina ———
export type Tower = { code: string; name: string; floors: number; perFloor: number; units: { unit: string; no: number; floor: number }[] };
export type UnitLook = { tone: string; title?: string; lines?: string[]; mine?: boolean };
const W = 58, D = 58, H = 30;
function Cube({ x, y, z, look, label, active, onEnter, onClick }: { x: number; y: number; z: number; look: UnitLook; label: string; active: boolean; onEnter: () => void; onClick?: () => void }) {
  const face = (cls: string, w: number, h: number, t: string, children?: ReactNode) => <div className={'face ' + cls} style={{ width: w, height: h, marginLeft: -w / 2, marginTop: -h / 2, transform: t }}>{children}</div>;
  return <div className={`cube tone-${look.tone}${look.mine ? ' mine' : ''}${active ? ' active' : ''}`} style={{ transform: `translate3d(${x}px,${y}px,${z}px)` }} onMouseEnter={onEnter} onClick={onClick}>
    {face('f', W, H, `translateZ(${D / 2}px)`, <span>{label}</span>)}{face('b', W, H, `rotateY(180deg) translateZ(${D / 2}px)`, <span>{label}</span>)}
    {face('r', D, H, `rotateY(90deg) translateZ(${W / 2}px)`, <span>{label}</span>)}{face('l', D, H, `rotateY(-90deg) translateZ(${W / 2}px)`, <span>{label}</span>)}
    {face('t', W, D, `rotateX(90deg) translateZ(${H / 2}px)`)}
  </div>;
}
/** Kat kat daireler: sürükleyerek döndürülür, daireye gelince bilgisi yanda görünür. */
export function Building3D({ tower, look, onPick, legend, side }: { tower: Tower; look: (unit: string) => UnitLook; onPick?: (unit: string) => void; legend?: { tone: string; label: string; count?: number }[]; side?: ReactNode }) {
  const [angle, setAngle] = useState(-32);
  const [auto, setAuto] = useState(true);
  const [active, setActive] = useState<string | null>(null);
  const drag = useRef<{ x: number; a: number } | null>(null);
  useEffect(() => { if (!auto || matchMedia('(prefers-reduced-motion: reduce)').matches) return; let raf = 0, last = performance.now(); const step = (t: number) => { setAngle(a => a + (t - last) * 0.006); last = t; raf = requestAnimationFrame(step); }; raf = requestAnimationFrame(step); return () => cancelAnimationFrame(raf); }, [auto]);
  const cols = Math.ceil(tower.perFloor / 2), rows = Math.min(2, tower.perFloor);
  const gap = 4, fw = cols * (W + gap), fd = rows * (D + gap), height = tower.floors * (H + 3);
  const scale = Math.min(1, 420 / (height + 160));
  const pos = (no: number) => { const i = (no - 1) % tower.perFloor; return { cx: (i % cols) * (W + gap) - fw / 2 + W / 2, cz: Math.floor(i / cols) * (D + gap) - fd / 2 + D / 2 }; };
  const info = active ? look(active) : null;
  const mine = tower.units.find(u => look(u.unit).mine);
  return <div className="tower-wrap">
    <div className="tower-stage" style={{ '--s': scale } as CSSProperties}
      onPointerDown={e => { drag.current = { x: e.clientX, a: angle }; setAuto(false); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }}
      onPointerMove={e => { if (drag.current) setAngle(drag.current.a + (e.clientX - drag.current.x) * 0.5); }}
      onPointerUp={() => { drag.current = null; }} onMouseLeave={() => setActive(null)}>
      <div className="tower-scene" style={{ transform: `scale(${scale}) rotateX(-22deg) rotateY(${angle}deg)` }}>
        <div className="tower-ground" style={{ width: fw + 90, height: fd + 90, marginLeft: -(fw + 90) / 2, marginTop: -(fd + 90) / 2 }} />
        {tower.units.map(u => { const p = pos(u.no); return <Cube key={u.unit} x={p.cx} y={-(u.floor - 0.5) * (H + 3)} z={p.cz} look={look(u.unit)} label={String(u.no)} active={active === u.unit} onEnter={() => setActive(u.unit)} onClick={onPick ? () => onPick(u.unit) : undefined} />; })}
        <div className="tower-roof" style={{ width: fw + 8, height: fd + 8, marginLeft: -(fw + 8) / 2, marginTop: -(fd + 8) / 2, transform: `translateY(${-tower.floors * (H + 3) - 2}px) rotateX(90deg)` }}><span>{tower.name}</span></div>
      </div>
      <div className="tower-hint">{auto ? 'Döndürmek için sürükleyin' : 'Sürükleyerek döndürün · daireye gelin'}</div>
    </div>
    <aside className="tower-side">
      {info ? <div className="tower-info"><span className={'tower-swatch tone-' + info.tone} /><div><b>{info.title || active}</b>{info.lines?.map((l, i) => <small key={i}>{l}</small>)}</div></div>
        : <div className="tower-info muted"><div><b>{tower.name}</b><small>{tower.floors} kat · {tower.units.length} daire{mine ? ` · siz ${mine.floor}. kattasınız` : ''}</small><small>Bir daireye gelin veya dokunun.</small></div></div>}
      {legend && <ul className="tower-legend">{legend.map(l => <li key={l.tone}><span className={'tower-swatch tone-' + l.tone} />{l.label}{l.count !== undefined && <b>{l.count}</b>}</li>)}</ul>}
      {side}
    </aside>
  </div>;
}
