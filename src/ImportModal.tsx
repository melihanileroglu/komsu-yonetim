// Excel ile toplu sakin yükleme: şablonu indir, doldur, yükle, önizle, onayla.
import { useMemo, useState } from 'react';
import { X, Download, FileSpreadsheet, UploadCloud, CircleAlert, CheckCircle2 } from 'lucide-react';
import { api } from './api';
import { readTable } from './xlsx';
import { tableToRows, validateImport, maskTc, formatPhone } from '../server/people.mjs';

type Row = { id: number; [k: string]: any };
type Data = { buildings: Row[]; units: Row[]; sites?: Row[] };
import { isNativeApp } from './api';
import { saveFile } from './native';
const TEMPLATE = 'sablon/sakin-listesi-sablonu.xlsx';

export default function ImportModal({ data, onClose, refresh, notify }: { data: Data; onClose: () => void; refresh: () => Promise<void>; notify: (m: string) => void }) {
  const [building, setBuilding] = useState(data.buildings[0]?.code || '');
  const [file, setFile] = useState('');
  const [rows, setRows] = useState<any[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const existingUnits = data.units.filter(u => (u.building || String(u.unit).split('-')[0]) === building);
  const check = useMemo(() => validateImport(rows, { building, existingUnits, defaultDues: existingUnits[0]?.dues || 0 }), [rows, building, data.units]);
  const bad = check.items.filter((i: any) => i.errors.length);
  const site = (code: string) => { const b = data.buildings.find(x => x.code === code); return (data.sites || []).find(x => String(x.id) === String(b?.site))?.name; };

  const load = async (f?: File | null) => {
    if (!f) return; setError(''); setRows([]); setFile(f.name);
    try {
      const { rows: r, missing } = tableToRows(await readTable(f));
      if (missing.length) throw Error('Şu sütunlar bulunamadı: ' + missing.join(', ') + '. Şablondaki başlıkları değiştirmeyin.');
      if (!r.length) throw Error('Dosyada sakin satırı bulunamadı.');
      setRows(r);
    } catch (e) { setError((e as Error).message); }
  };
  const save = async () => {
    setBusy(true); setError('');
    try {
      const r = await api('units/import', 'POST', { building, rows });
      await refresh();
      notify(`${r.created} daire eklendi, ${r.updated} daire güncellendi${r.errors.length ? `, ${r.errors.length} satır atlandı` : ''}`);
      onClose();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  return <div className="overlay" onClick={onClose}><section className="modal wide import-modal" role="dialog" aria-modal="true" aria-labelledby="import-title" onClick={e => e.stopPropagation()}>
    <div className="modal-head"><div><span className="eyebrow">Daireler</span><h2 id="import-title">Excel ile sakin listesi yükle</h2></div><button className="icon" aria-label="Kapat" onClick={onClose}><X /></button></div>
    <ol className="import-steps">
      <li><b>Şablonu indirin</b><span>Adı, soyadı, daire no, T.C. kimlik no, cep telefonu, e-posta, sakin türü ve aylık aidat sütunları hazır.</span><a className="secondary" href={TEMPLATE} download onClick={async e => { if (!isNativeApp()) return; e.preventDefault(); const r = await fetch(TEMPLATE); await saveFile("sakin-listesi-sablonu.xlsx", await r.blob()); }}><Download size={16} />Excel şablonu</a></li>
      <li><b>Binayı seçin</b><span>Daire numaraları bu binaya göre eşleşir (12 → {building}-12).</span>
        <select value={building} onChange={e => setBuilding(e.target.value)}>{data.buildings.map(b => <option key={b.code} value={b.code}>{site(b.code) && site(b.code) !== b.name ? site(b.code) + ' · ' : ''}{b.name}</option>)}</select></li>
      <li><b>Doldurduğunuz dosyayı yükleyin</b><span>.xlsx veya .csv. Mevcut daireler güncellenir, yeni daireler eklenir; hiçbir daire silinmez.</span>
        <label className={'drop' + (drag ? ' over' : '')} onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={e => { e.preventDefault(); setDrag(false); load(e.dataTransfer.files[0]); }}>
          <UploadCloud size={22} /><span>{file || 'Dosyayı buraya bırakın veya seçin'}</span>
          <input type="file" accept=".xlsx,.csv" onChange={e => load(e.target.files?.[0])} /></label></li>
    </ol>
    {error && <p role="alert" className="error">{error}</p>}
    {!!rows.length && <>
      <div className="import-summary">
        <span><FileSpreadsheet size={16} /><b>{rows.length}</b> satır</span>
        <span className="ok"><CheckCircle2 size={16} /><b>{check.items.filter((i: any) => !i.errors.length && i.action === 'create').length}</b> yeni daire</span>
        <span className="ok"><CheckCircle2 size={16} /><b>{check.items.filter((i: any) => !i.errors.length && i.action === 'update').length}</b> güncelleme</span>
        {!!bad.length && <span className="bad"><CircleAlert size={16} /><b>{bad.length}</b> hatalı satır atlanacak</span>}
      </div>
      <div className="table-wrap import-preview"><table><thead><tr><th>Satır</th><th>Daire</th><th>Ad soyad</th><th>T.C. kimlik</th><th>Telefon</th><th>Tür</th><th>Aidat</th><th>Durum</th></tr></thead>
        <tbody>{check.items.slice(0, 200).map((i: any) => <tr key={i.line} className={i.errors.length ? 'row-bad' : ''}><td>{i.line}</td><td>{i.unit ? <span className="plate small">{i.unit}</span> : '—'}</td><td><b>{i.name || '—'}</b></td><td>{maskTc(i.tc) || '—'}</td><td>{formatPhone(i.phone) || '—'}</td><td>{i.type}</td><td>{Number(i.dues).toLocaleString('tr-TR')} ₺</td>
          <td>{i.errors.length ? <span className="import-err">{i.errors.join(' · ')}</span> : <span className={'badge ' + (i.action === 'create' ? 'green' : 'blue')}><span />{i.action === 'create' ? 'Eklenecek' : 'Güncellenecek'}</span>}</td></tr>)}</tbody></table></div>
      <p className="form-note">T.C. kimlik numaraları listede maskeli gösterilir ve yalnızca yöneticiler görebilir. Sakinler bu telefonla “Hesap aç” dediğinde hesapları dairelerine otomatik bağlanır.</p>
    </>}
    <div className="form-actions"><span className="spacer" /><button type="button" className="secondary" onClick={onClose}>Vazgeç</button>
      <button className="primary" disabled={busy || !check.valid.length} onClick={save}>{busy ? 'Yükleniyor…' : check.valid.length ? `${check.valid.length} daireyi kaydet` : 'Daireleri kaydet'}</button></div>
  </section></div>;
}
