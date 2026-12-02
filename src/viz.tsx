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
function niceStep(v: number) { if (v <= 0) return 1; const p = 10 ** Math.floor(Math.log10(v)); const m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; }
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
  const pad = { l: 52, r: 26, t: 16, b: 28 }, w = width - pad.l - pad.r, h = height - pad.t - pad.b;
  const top = Math.max(1, ...series.flatMap(s => s.values)) * 1.08;
  const step = niceStep(top / 4), max = step * Math.ceil(top / step);
  const x = (i: number) => pad.l + (labels.length < 2 ? w / 2 : i * w / (labels.length - 1)), y = (v: number) => pad.t + h - v / max * h;
  const ticks = Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step);
  const id = useMemo(() => 'g' + Math.random().toString(36).slice(2, 7), []);
  return <div className="viz-chart" ref={ref}>
    <div className="viz-legend">{series.map(s => <span key={s.name}><i style={{ background: s.color, borderRadius: s.kind === 'area' ? 3 : 8, height: s.kind === 'area' ? 10 : 3 }} />{s.name}</span>)}</div>
    <svg width={width} height={height} role="img" aria-label={series.map(s => s.name).join(', ')} onMouseLeave={() => setHover(null)}
      onMouseMove={e => { const r = (e.currentTarget as SVGElement).getBoundingClientRect(); const i = Math.round((e.clientX - r.left - pad.l) / (w / Math.max(1, labels.length - 1))); setHover(Math.max(0, Math.min(labels.length - 1, i))); }}>
      <defs>{series.map((s, k) => <linearGradient key={k} id={id + k} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={s.color} stopOpacity=".34" /><stop offset="1" stopColor={s.color} stopOpacity=".03" /></linearGradient>)}</defs>
      {ticks.map(t => <g key={t}><line x1={pad.l} x2={pad.l + w} y1={y(t)} y2={y(t)} className="viz-grid" /><text x={pad.l - 8} y={y(t) + 4} textAnchor="end" className="viz-axis">{compact(t)}</text></g>)}
      {labels.map((l, i) => (w / labels.length > 34 || i % 2 === 0) && <text key={i} x={x(i)} y={height - 8} textAnchor={i === labels.length - 1 && labels.length > 1 ? "end" : "middle"} dx={i === labels.length - 1 && labels.length > 1 ? 10 : 0} className="viz-axis">{l}</text>)}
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

// ——— 3B bina (gerçekçi cephe) ———
export type Tower = { code: string; name: string; floors: number; perFloor: number; units: { unit: string; no: number; floor: number }[] };
export type UnitLook = { tone: string; title?: string; lines?: string[]; mine?: boolean; action?: ReactNode };
const W = 66, D = 58, H = 40, SLAB = 3;
type Faces = { f?: boolean; b?: boolean; l?: boolean; r?: boolean; t?: boolean; bottom?: boolean };
/** Generic 3D box: x,y,z = centre (y up is negative), faces rendered only where asked. */
function Box({ w, h, d, x, y, z, cls, faces = { f: true, b: true, l: true, r: true, t: true }, children }: { w: number; h: number; d: number; x: number; y: number; z: number; cls: string; faces?: Faces; children?: Partial<Record<keyof Faces, ReactNode>> }) {
  const face = (k: keyof Faces, fw: number, fh: number, t: string) => faces[k] && <div key={k} className={'face ' + k} style={{ width: fw, height: fh, marginLeft: -fw / 2, marginTop: -fh / 2, transform: t }}>{children?.[k]}</div>;
  return <div className={'box ' + cls} style={{ transform: `translate3d(${x}px,${y}px,${z}px)` }}>
    {face('f', w, h, `translateZ(${d / 2}px)`)}{face('b', w, h, `rotateY(180deg) translateZ(${d / 2}px)`)}
    {face('r', d, h, `rotateY(90deg) translateZ(${w / 2}px)`)}{face('l', d, h, `rotateY(-90deg) translateZ(${w / 2}px)`)}
    {face('t', w, d, `rotateX(90deg) translateZ(${h / 2}px)`)}{face('bottom', w, d, `rotateX(-90deg) translateZ(${h / 2}px)`)}
  </div>;
}
/** Ağaç: gövde + iki çapraz düzlemde taç (her açıdan dolu görünür). */
const Tree = ({ x, z, h }: { x: number; z: number; h: number }) => <div className="tree" style={{ transform: `translate3d(${x}px,0,${z}px)` }}>
  {[0, 90].map(r => <div key={r} className="tree-plane" style={{ height: h, marginTop: -h, transform: `rotateY(${r}deg)` }}><i /><b /></div>)}
</div>;
const Win = ({ tall, lit }: { tall?: boolean; lit?: boolean }) => <i className={'win' + (tall ? ' tall' : '') + (lit ? ' lit' : '')}><b /></i>;
/** Kat kat daireler: beyaz cephe, pencereler, balkonlar ve çatı parapeti. Pencerenin rengi dairenin durumunu gösterir. */
export function Building3D({ tower, look, onPick, legend, side, selected }: { tower: Tower; look: (unit: string) => UnitLook; onPick?: (unit: string) => void; legend?: { tone: string; label: string; count?: number }[]; side?: ReactNode; selected?: string | null }) {
  const [angle, setAngle] = useState(-34);
  const [auto, setAuto] = useState(true);
  const [hover, setHover] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(selected ?? null);
  const drag = useRef<{ x: number; a: number; moved: boolean } | null>(null);
  useEffect(() => { if (!auto || matchMedia('(prefers-reduced-motion: reduce)').matches) return; let raf = 0, last = performance.now(); const step = (t: number) => { setAngle(a => a + (t - last) * 0.005); last = t; raf = requestAnimationFrame(step); }; raf = requestAnimationFrame(step); return () => cancelAnimationFrame(raf); }, [auto]);
  const cols = Math.max(1, Math.ceil(tower.perFloor / 2)), rows = tower.perFloor > 1 ? 2 : 1;
  const fw = cols * W, fd = rows * D, FH = H + SLAB, height = tower.floors * FH;
  const scale = Math.min(1.25, 430 / (height + 80), 340 / (Math.max(fw, fd) * 1.3));
  const unitAt = (no: number) => { const i = (no - 1) % tower.perFloor; const col = i % cols, row = Math.floor(i / cols); return { col, row, x: col * W - fw / 2 + W / 2, z: fd / 2 - row * D - D / 2 }; };
  const active = hover || pinned;
  const info = active ? look(active) : null;
  const mine = tower.units.find(u => look(u.unit).mine);
  const pick = (u: string) => { setPinned(u); setAuto(false); onPick?.(u); };
  return <div className="tower-wrap">
    <div className="tower-stage"
      onPointerDown={e => { drag.current = { x: e.clientX, a: angle, moved: false }; }}
      onPointerMove={e => { const d = drag.current; if (!d) return; if (Math.abs(e.clientX - d.x) > 4) { d.moved = true; setAuto(false); } if (d.moved) setAngle(d.a + (e.clientX - d.x) * 0.45); }}
      onPointerUp={() => { setTimeout(() => { drag.current = null; }, 0); }} onMouseLeave={() => { setHover(null); drag.current = null; }}>
      <div className="tower-sun" />
      <div className="tower-scene" style={{ transform: `scale(${scale}) rotateX(-18deg) rotateY(${angle}deg)` }}>
        {/* Çevre: çim, kaldırım, giriş yolu ve ağaçlar */}
        <div className="tower-lawn" style={{ width: fw * 3.2, height: fd * 3.2, marginLeft: -fw * 1.6, marginTop: -fd * 1.6 }} />
        <div className="tower-pave" style={{ width: fw + 56, height: fd + 56, marginLeft: -(fw + 56) / 2, marginTop: -(fd + 56) / 2 }} />
        <div className="tower-path" style={{ width: 40, height: fd * 1.6, marginLeft: -20, marginTop: 0 }} />
        <div className="tower-shadow" style={{ width: fw + 30, height: fd + 30, marginLeft: -(fw + 30) / 2, marginTop: -(fd + 30) / 2 }} />
        {[[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([sx, sz], i) => <Tree key={i} x={sx * (fw / 2 + 46)} z={sz * (fd / 2 + 40)} h={i % 2 ? 58 : 70} />)}
        <Box cls="plinth" w={fw + 6} h={8} d={fd + 6} x={0} y={-4} z={0} />
        {tower.units.map(u => {
          const p = unitAt(u.no), lk = look(u.unit), on = active === u.unit;
          const ext: Faces = { f: p.row === 0, b: p.row === rows - 1, l: p.col === 0, r: p.col === cols - 1, t: u.floor === tower.floors };
          const lit = lk.mine || on;
          const y = -8 - (u.floor - 0.5) * FH;
          return <div key={u.unit} className={`unit tone-${lk.tone}${lk.mine ? ' mine' : ''}${on ? ' active' : ''}`} onMouseEnter={() => setHover(u.unit)} onMouseLeave={() => setHover(null)} onClick={() => { if (!drag.current?.moved) pick(u.unit); }}>
            <Box cls="flat" w={W} h={FH} d={D} x={p.x} y={y} z={p.z} faces={ext} children={{
              f: <><Win tall lit={lit} /><Win lit={lit} /><span className="no">{u.no}</span></>, b: <><Win lit={lit} /><Win lit={lit} /><span className="no">{u.no}</span></>,
              l: <><Win lit={lit} /><Win lit={lit} /></>, r: <><Win lit={lit} /><Win lit={lit} /></>, t: null }} />
            {ext.f && <><Box cls="balcony-slab" w={34} h={3} d={17} x={p.x - W / 2 + 21} y={y + FH / 2 - 1.5} z={p.z + D / 2 + 8.5} faces={{ f: true, l: true, r: true, t: true, bottom: true }} />
              <Box cls="balcony" w={34} h={12} d={17} x={p.x - W / 2 + 21} y={y + FH / 2 - 9} z={p.z + D / 2 + 8.5} faces={{ f: true, l: true, r: true }} /></>}
          </div>;
        })}
        <Box cls="roof" w={fw + 16} h={9} d={fd + 16} x={0} y={-8 - height - 4.5} z={0} faces={{ f: true, b: true, l: true, r: true, t: true, bottom: true }} children={{ t: <span className="roof-name">{tower.name}</span> }} />
        <Box cls="roof-room" w={Math.min(46, fw * .4)} h={24} d={Math.min(40, fd * .4)} x={fw / 2 - 30} y={-8 - height - 9 - 12} z={-fd / 2 + 26} />
        <Box cls="canopy" w={44} h={4} d={22} x={0} y={-8 - FH + 8} z={fd / 2 + 11} faces={{ f: true, l: true, r: true, t: true, bottom: true }} />
        <Box cls="entry" w={30} h={FH - 10} d={2} x={0} y={-8 - (FH - 10) / 2} z={fd / 2 + 1.2} faces={{ f: true }} children={{ f: <><i /><i /></> }} />
        {/* Çatı: güneş panelleri ve klima üniteleri */}
        {Array.from({ length: Math.max(1, cols) }, (_, i) => <Box key={'pv' + i} cls="solar" w={Math.min(40, W - 18)} h={2} d={18} x={i * W - fw / 2 + W / 2 - (i === cols - 1 && cols > 1 ? 10 : 0)} y={-8 - height - 9 - 3} z={fd / 2 - 18} faces={{ t: true, f: true }} />)}
        <Box cls="ac" w={10} h={7} d={8} x={-fw / 2 + 14} y={-8 - height - 9 - 3.5} z={-fd / 2 + 14} />
      </div>
      <div className="tower-hint">{auto ? 'Döndürmek için sürükleyin' : 'Sürükleyerek döndürün · daireye dokunun'}</div>
    </div>
    <aside className="tower-side">
      {info && active ? <div className="tower-info"><span className={'tower-swatch tone-' + info.tone} /><div><b>{info.title || active}</b>{info.lines?.map((l, i) => <small key={i}>{l}</small>)}{info.action}</div></div>
        : <div className="tower-info muted"><div><b>{tower.name}</b><small>{tower.floors} kat · {tower.units.length} daire{mine ? ` · siz ${mine.floor}. kattasınız` : ''}</small><small>Bir daireye gelin veya dokunun.</small></div></div>}
      {legend && <ul className="tower-legend">{legend.map(l => <li key={l.tone}><span className={'tower-swatch tone-' + l.tone} />{l.label}{l.count !== undefined && <b>{l.count}</b>}</li>)}</ul>}
      {side}
    </aside>
  </div>;
}
