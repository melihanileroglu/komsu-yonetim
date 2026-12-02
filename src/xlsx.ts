// Küçük, bağımlılıksız Excel (.xlsx) ve CSV okuyucu: yalnızca ilk sayfanın hücre metinlerini okur.
// .xlsx bir ZIP arşividir; içindeki XML dosyaları tarayıcının DecompressionStream'i ile açılır.

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Reads the entries of a ZIP archive (central directory) and returns name → bytes getter. */
function zipEntries(buf: ArrayBuffer) {
  const v = new DataView(buf), bytes = new Uint8Array(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw Error('Dosya bir Excel (.xlsx) dosyası değil');
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const out = new Map<string, () => Promise<Uint8Array>>();
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true), extraLen = v.getUint16(p + 30, true), commentLen = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    out.set(name, async () => {
      const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      const raw = bytes.subarray(start, start + size);
      if (method === 0) return raw;
      if (method === 8) return inflate(raw);
      throw Error('Desteklenmeyen sıkıştırma');
    });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

const colIndex = (ref: string) => { let n = 0; for (const ch of ref.replace(/\d+$/, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };

export async function readXlsx(buf: ArrayBuffer): Promise<string[][]> {
  const zip = zipEntries(buf), dec = new TextDecoder(), parse = (x: string) => new DOMParser().parseFromString(x, 'application/xml');
  const text = async (name: string) => { const f = zip.get(name); return f ? dec.decode(await f()) : ''; };
  const strings = [...parse(await text('xl/sharedStrings.xml') || '<sst/>').getElementsByTagName('si')].map(si => [...si.getElementsByTagName('t')].map(t => t.textContent || '').join(''));
  // İlk sayfanın dosya adı: workbook.xml → ilişkiler.
  const wb = parse(await text('xl/workbook.xml'));
  const rid = wb.getElementsByTagName('sheet')[0]?.getAttribute('r:id');
  const rels = parse(await text('xl/_rels/workbook.xml.rels'));
  const target = [...rels.getElementsByTagName('Relationship')].find(r => r.getAttribute('Id') === rid)?.getAttribute('Target') || 'worksheets/sheet1.xml';
  const sheetName = target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//, '');
  const sheet = parse(await text(sheetName));
  const rows: string[][] = [];
  for (const row of [...sheet.getElementsByTagName('row')]) {
    const r = Number(row.getAttribute('r')) - 1; const cells: string[] = [];
    for (const c of [...row.getElementsByTagName('c')]) {
      const t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0]?.textContent ?? '';
      let value = t === 's' ? strings[Number(v)] ?? '' : t === 'inlineStr' ? [...c.getElementsByTagName('t')].map(x => x.textContent || '').join('') : v;
      // Excel sayıları (ör. 10000000146) bilimsel gösterimle saklayabilir.
      if (!t && /e\+/i.test(value)) value = BigInt(Math.round(Number(value))).toString();
      cells[colIndex(c.getAttribute('r') || 'A')] = value;
    }
    rows[r] = Array.from(cells, x => x ?? '');
  }
  return Array.from(rows, x => x ?? []);
}

export function readCsv(text: string): string[][] {
  const t = text.replace(/^﻿/, '');
  const sep = (t.split('\n')[0].match(/;/g)?.length || 0) >= (t.split('\n')[0].match(/,/g)?.length || 0) ? ';' : ',';
  const rows: string[][] = []; let row: string[] = [], cur = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"' && t[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; continue; }
    if (ch === '"') q = true; else if (ch === sep) { row.push(cur); cur = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; } else cur += ch;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows;
}

export async function readTable(file: File): Promise<string[][]> {
  if (/\.csv$/i.test(file.name)) return readCsv(await file.text());
  if (/\.xls$/i.test(file.name)) throw Error('Eski .xls biçimi desteklenmiyor. Dosyayı Excel’de “.xlsx” olarak kaydedin.');
  return readXlsx(await file.arrayBuffer());
}
