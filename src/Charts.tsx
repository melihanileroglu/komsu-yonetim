// Small dependency-free SVG charts for the resident portal.
// Palette validated with the dataviz validator (light surface): charged #c98420, paid #11744a.
import { useState } from 'react';
import { Monthly, currency, periodName, shortPeriod, today } from './finance';

const CHARGED = '#c98420';
const PAID = '#11744a';

function lastMonths(count: number) {
  const now = today();
  let y = +now.slice(0, 4), m = +now.slice(5, 7);
  const out: string[] = [];
  for (let i = 0; i < count; i++) { out.unshift(`${y}-${String(m).padStart(2, '0')}`); m--; if (m === 0) { m = 12; y--; } }
  return out;
}
function niceMax(v: number) {
  if (v <= 0) return 1000;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}
const compact = (n: number) => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(n) + ' ₺';

/** Grouped bars: amount charged vs paid for the last 12 months, with a per-month hover tooltip. */
export function MonthlyChart({ monthly }: { monthly: Monthly[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const periods = lastMonths(typeof window !== 'undefined' && window.innerWidth < 640 ? 6 : 12);
  const rows = periods.map(p => monthly.find(m => m.period === p) || { period: p, charged: 0, paid: 0, remaining: 0, interest: 0 } as Monthly);
  const max = niceMax(Math.max(...rows.map(r => Math.max(r.charged, r.paid))));
  const W = 640, H = 220, L = 64, R = 8, T = 10, B = 26;
  const plotW = W - L - R, plotH = H - T - B, slot = plotW / rows.length, bar = Math.min(16, (slot - 10) / 2);
  const y = (v: number) => T + plotH - (v / max) * plotH;
  const ticks = [0, 0.5, 1].map(t => t * max);
  const barPath = (x: number, v: number) => {
    const h = (v / max) * plotH; if (h <= 0) return '';
    const r = Math.min(4, h, bar / 2), top = T + plotH - h, bottom = T + plotH;
    return `M${x},${bottom}V${top + r}Q${x},${top} ${x + r},${top}H${x + bar - r}Q${x + bar},${top} ${x + bar},${top + r}V${bottom}Z`;
  };
  const active = hover === null ? null : rows[hover];
  return <div className="chart">
    <div className="chart-legend" aria-hidden="true"><span><i style={{ background: CHARGED }} />Borçlandırılan</span><span><i style={{ background: PAID }} />Ödenen</span></div>
    <div className="chart-plot" onMouseLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={'Son ayların borçlandırma ve ödeme grafiği. ' + rows.filter(r => r.charged || r.paid).map(r => `${periodName(r.period)}: borç ${currency(r.charged)}, ödenen ${currency(r.paid)}`).join('; ')}>
        {ticks.map(t => <g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#e8eee9" /><text x={L - 8} y={y(t) + 4} textAnchor="end" className="chart-axis">{compact(t)}</text></g>)}
        {rows.map((r, i) => {
          const x0 = L + i * slot, cx = x0 + slot / 2;
          return <g key={r.period}>
            {hover === i && <rect x={x0 + 2} y={T} width={slot - 4} height={plotH} rx={6} fill="#f1f5f2" />}
            <path d={barPath(cx - bar - 1, r.charged)} fill={CHARGED} />
            <path d={barPath(cx + 1, r.paid)} fill={PAID} />
            <text x={cx} y={H - 8} textAnchor="middle" className="chart-axis">{shortPeriod(r.period)}</text>
            <rect x={x0} y={T} width={slot} height={plotH + B} fill="transparent" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0} aria-label={`${periodName(r.period)}: borç ${currency(r.charged)}, ödenen ${currency(r.paid)}`} />
          </g>;
        })}
        <line x1={L} x2={W - R} y1={T + plotH} y2={T + plotH} stroke="#c9d3cc" />
      </svg>
      {active && hover !== null && <div className="chart-tooltip" style={{ left: `${((L + (hover + 0.5) * slot) / W) * 100}%` }}>
        <b>{periodName(active.period)}</b>
        <span><i style={{ background: CHARGED }} />Borçlandırılan<em>{currency(active.charged)}</em></span>
        <span><i style={{ background: PAID }} />Ödenen<em>{currency(active.paid)}</em></span>
        <span>Kalan<em>{currency(active.remaining)}</em></span>
      </div>}
    </div>
  </div>;
}

/** Single meter: share of all charges that has been paid. */
export function PaymentMeter({ charged, paid, outstanding }: { charged: number; paid: number; outstanding: number }) {
  const covered = Math.max(0, charged - outstanding);
  const pct = charged > 0 ? Math.round((covered / charged) * 100) : 100;
  return <div className="meter">
    <div className="meter-head"><strong>%{pct}</strong><span>borcunuzun ödendi</span></div>
    <div className="meter-track" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Ödenen borç oranı"><div style={{ width: pct + '%' }} /></div>
    <div className="meter-foot"><span>Ödenen <b>{currency(covered)}</b></span><span>Kalan <b>{currency(outstanding)}</b></span></div>
    {paid > covered && <small>Avans olarak kaydedilen {currency(paid - covered)} bu orana dahil değildir.</small>}
  </div>;
}
