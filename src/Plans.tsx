// Lisans paketi: yönetilen toplam daire sayısına göre kademeli yıllık ücret. Yalnızca genel yönetici görür.
import { useState } from 'react';
import { Check } from 'lucide-react';
import { api } from './api';

type Plan = { id: string; name: string; max: number | null; price: number | null; perUnit?: number; note: string };
export type License = { plan: string; units: number; plans: Plan[] };
const tl = (n: number) => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(n) + ' ₺';

export default function PlanCard({ license, refresh, notify }: { license: License; refresh: () => Promise<void>; notify: (m: string) => void }) {
  const [busy, setBusy] = useState('');
  const current = license.plan ? license.plans.find(p => p.id === license.plan) : undefined;
  const fits = license.plans.find(p => p.max == null || license.units <= p.max)!;
  const used = current?.max ? Math.min(100, Math.round(license.units / current.max * 100)) : 0;
  const choose = async (id: string) => { setBusy(id); try { await api('settings', 'POST', { plan: id }); await refresh(); notify('Paket güncellendi'); } catch (e) { notify((e as Error).message); } finally { setBusy(''); } };
  return <div className="panel plan-card">
    <div className="plan-head"><div><h3>Lisans paketi</h3><p className="form-note">Ücret, yönettiğiniz toplam daire (bağımsız bölüm) sayısına göre belirlenir. Sakin uygulaması tüm paketlerde ücretsizdir. Tutarlar yıllık, KDV hariçtir.</p></div>
      <div className="plan-usage"><b>{license.units}</b><span>kayıtlı daire</span></div></div>
    {current ? <div className="plan-meter" aria-label={`Kullanım: ${license.units} / ${current.max ?? 'sınırsız'} daire`}><div><span style={{ width: (current.max ? used : 100) + '%' }} className={used >= 90 ? 'warn' : ''} /></div><small>{current.name}: {current.max ? `${license.units} / ${current.max} daire` : 'Daire sınırı yok'}{used >= 90 && current.max ? ' · sınıra yaklaştınız' : ''}</small></div>
      : <p className="plan-trial">Deneme sürümündesiniz; daire sınırı uygulanmıyor. Sizin için uygun paket: <b>{fits.name}</b>.</p>}
    <div className="plan-grid">{license.plans.map(p => { const on = p.id === current?.id, tooSmall = p.max != null && license.units > p.max;
      return <article key={p.id} className={'plan' + (on ? ' on' : '') + (p.id === fits.id && !on ? ' fit' : '')}>
        <b>{p.name}</b><small>{p.max ? `${p.max} daireye kadar` : '500+ daire'}</small>
        <strong>{p.price != null ? tl(p.price) : `${tl(p.perUnit!)}`}<em>{p.price != null ? '/yıl' : '/daire·yıl'}</em></strong>
        <span>{p.price != null && p.max ? `Daire başı ayda ${(p.price / p.max / 12).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} ₺'den başlar` : 'Teklif ile, yönetim firmalarına'}</span>
        {on ? <span className="plan-current"><Check size={14} />Mevcut paket</span> : <button className="secondary" disabled={tooSmall || !!busy} title={tooSmall ? `Bu paket ${p.max} daire ile sınırlı` : ''} onClick={() => choose(p.id)}>{busy === p.id ? 'Kaydediliyor…' : tooSmall ? 'Daire sayınız fazla' : 'Bu paketi seç'}</button>}
      </article>; })}</div>
  </div>;
}
