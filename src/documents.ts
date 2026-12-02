// Printable documents: payment receipt ("ödendi belgesi") and debt follow-up statement.
// Documents are rendered as standalone HTML and sent to the browser's print dialog, where the
// user can print or choose "PDF olarak kaydet" as the destination. No external service is used.
import { Account, Charge, Payment, amountInWords, currency, formatDate, periodName, policyText, today } from './finance';
import { isNativeApp } from './api';

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

const styles = `
@page{size:A4;margin:16mm}
*{box-sizing:border-box}body{font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:#1f2d27;margin:0;font-size:12.5px;line-height:1.5}
.doc{max-width:760px;margin:0 auto;padding:8px}
header{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #245c46;padding-bottom:14px;margin-bottom:18px}
.brand b{font-size:18px;color:#245c46;display:block}.brand small{color:#66756c}
.meta{text-align:right;font-size:12px;color:#4b5a51}.meta b{display:block;font-size:17px;color:#1f2d27;letter-spacing:.3px}
h2{font-size:14px;margin:20px 0 8px;color:#245c46}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:6px 24px;background:#f4f7f5;border:1px solid #dfe7e2;border-radius:8px;padding:12px 14px}
.grid span{color:#66756c}.grid b{float:right;color:#1f2d27}
table{width:100%;border-collapse:collapse;margin-top:6px}th,td{border-bottom:1px solid #e3e9e5;padding:8px 6px;text-align:left}
th{font-size:10.5px;text-transform:uppercase;letter-spacing:.5px;color:#66756c;background:#f4f7f5}
td.n,th.n{text-align:right;white-space:nowrap}tfoot td{font-weight:700;border-top:2px solid #245c46;border-bottom:none}
.amount{font-size:26px;font-weight:700;color:#245c46;margin:6px 0 2px}.words{font-style:italic;color:#4b5a51}
.stamp{display:inline-block;border:2px solid #245c46;color:#245c46;border-radius:6px;padding:3px 12px;font-weight:700;letter-spacing:2px;transform:rotate(-4deg)}
.stamp.warn{border-color:#b7791f;color:#b7791f}.stamp.danger{border-color:#b42318;color:#b42318}
.notice{border-left:4px solid #b7791f;background:#fff8eb;padding:10px 14px;margin-top:16px;border-radius:4px}
.notice.danger{border-color:#b42318;background:#fff1f0}
.sign{display:flex;justify-content:space-between;margin-top:46px;gap:40px}.sign div{flex:1;border-top:1px solid #9aa8a0;padding-top:6px;text-align:center;color:#4b5a51}
section.sheet+section.sheet{break-before:page;page-break-before:always}
footer{margin-top:28px;font-size:10.5px;color:#7a877f;border-top:1px solid #e3e9e5;padding-top:8px}
`;

function page(title: string, body: string) {
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${styles}</style></head><body><div class="doc">${body}</div></body></html>`;
}

export const receiptNumber = (p: Payment) => `MKB-${(p.date || today()).slice(0, 4)}-${String(p.id).padStart(6, '0')}`;

export function receiptHtml(defaultName: string, account: Pick<Account, 'unit' | 'name' | 'buildingName'> & { siteName?: string }, payment: Payment) {
  const siteName = account.siteName || defaultName;
  const no = receiptNumber(payment);
  const rows = payment.allocations.map(a => `<tr><td>${esc(periodName(a.period))}</td><td class="n">${esc(currency(a.amount))}</td></tr>`).join('')
    + (payment.credit > 0 ? `<tr><td>Avans (dağıtılmamış)</td><td class="n">${esc(currency(payment.credit))}</td></tr>` : '');
  return page(`Makbuz ${no}`, `
<header><div class="brand"><b>${esc(siteName)}</b><small>Site yönetimi</small></div><div class="meta"><b>TAHSİLAT MAKBUZU</b>No: ${esc(no)}<br>Düzenlenme: ${esc(formatDate(today()))}</div></header>
<div style="display:flex;justify-content:space-between;align-items:center"><div><div class="amount">${esc(currency(payment.amount))}</div><div class="words">${esc(amountInWords(payment.amount))}</div></div><span class="stamp">ÖDENDİ</span></div>
<h2>Ödeme bilgileri</h2>
<div class="grid"><div><span>Ödeyen</span><b>${esc(account.name)}</b></div><div><span>Daire</span><b>${esc(account.unit)}${account.buildingName ? ' · ' + esc(account.buildingName) : ''}</b></div>
<div><span>Ödeme tarihi</span><b>${esc(formatDate(payment.date))}</b></div><div><span>Ödeme yöntemi</span><b>${esc(payment.method || 'Belirtilmedi')}</b></div>
<div><span>Açıklama</span><b>${esc(payment.title)}</b></div><div><span>Kayıt no</span><b>#${esc(payment.id)}</b></div></div>
<h2>Karşılanan dönemler</h2>
<table><thead><tr><th>Dönem</th><th class="n">Tutar</th></tr></thead><tbody>${rows || '<tr><td colspan="2">Dönem dağılımı yok</td></tr>'}</tbody><tfoot><tr><td>Toplam</td><td class="n">${esc(currency(payment.amount))}</td></tr></tfoot></table>
<div class="sign"><div>Teslim eden</div><div>Yönetim adına teslim alan</div></div>
<footer>Bu belge ${esc(siteName)} yönetiminin tahsilat kaydına dayanarak düzenlenmiştir. Banka dekontu yerine geçmez.</footer>`);
}

function followUpBody(defaultName: string, account: Account, charges: Charge[]) {
  const siteName = account.siteName || defaultName;
  const status = account.legalStatus;
  const totals = charges.reduce((t, c) => ({ remaining: t.remaining + c.remaining, interest: t.interest + c.interest }), { remaining: 0, interest: 0 });
  const tone = status === 'İcra takibi' ? 'danger' : status === 'İhtar' ? 'warn' : '';
  const docTitle = status === 'İcra takibi' ? 'İCRA TAKİBİ BORÇ DÖKÜMÜ' : status === 'İhtar' ? 'İHTARNAME / BORÇ BİLDİRİMİ' : 'BORÇ TAKİP DÖKÜMÜ';
  const deadline = new Date(today() + 'T12:00:00'); deadline.setDate(deadline.getDate() + 7);
  const deadlineText = formatDate(deadline.toLocaleDateString('sv-SE'));
  const rows = charges.map(c => `<tr><td>${esc(periodName(c.period))}<br><small>${esc(c.title)}</small></td><td>${esc(formatDate(c.dueDate))}</td><td class="n">${c.daysLate} gün</td><td class="n">${esc(currency(c.remaining))}</td><td class="n">${esc(currency(c.interest))}</td><td class="n">${esc(currency(c.remaining + c.interest))}</td></tr>`).join('');
  const notice = status === 'İcra takibi'
    ? `<div class="notice danger"><b>İcra takibi aşaması.</b> Aşağıda dökümü verilen borç, yönetim planında belirlenen ${account.policy.enforcementDays} günlük süreyi aştığı için yasal takip (icra) aşamasındadır. Takip masrafları ve işleyecek gecikme faizi ayrıca talep edilebilir.</div>`
    : status === 'İhtar'
      ? `<div class="notice"><b>İhtar.</b> ${esc(account.name)}, ${esc(account.unit)} numaralı daireye ait aşağıdaki borcun ${account.policy.toleranceDays} günlük tolerans süresi dolmuştur. Borcun <b>${esc(deadlineText)}</b> tarihine kadar ödenmesi rica olunur; aksi halde Kat Mülkiyeti Kanunu kapsamında yasal takip başlatılacaktır.</div>`
      : '';
  return `<section class="sheet">
<header><div class="brand"><b>${esc(siteName)}</b><small>Site yönetimi</small></div><div class="meta"><b>${docTitle}</b>Düzenlenme: ${esc(formatDate(today()))}</div></header>
<div class="grid"><div><span>Borçlu</span><b>${esc(account.name)}</b></div><div><span>Daire</span><b>${esc(account.unit)}${account.buildingName ? ' · ' + esc(account.buildingName) : ''}</b></div>
<div><span>Takip durumu</span><b>${esc(status)}</b></div><div><span>En uzun gecikme</span><b>${account.maxDaysLate} gün</b></div></div>
${tone ? `<p style="margin-top:14px"><span class="stamp ${tone}">${esc(status.toLocaleUpperCase('tr'))}</span></p>` : ''}
<h2>Borç dökümü</h2>
<table><thead><tr><th>Dönem</th><th>Son ödeme</th><th class="n">Gecikme</th><th class="n">Anapara</th><th class="n">Gecikme faizi</th><th class="n">Toplam</th></tr></thead><tbody>${rows}</tbody>
<tfoot><tr><td colspan="3">Genel toplam</td><td class="n">${esc(currency(totals.remaining))}</td><td class="n">${esc(currency(totals.interest))}</td><td class="n">${esc(currency(totals.remaining + totals.interest))}</td></tr></tfoot></table>
<p class="words">${esc(amountInWords(totals.remaining + totals.interest))}</p>
${notice}
<footer>Uygulanan kurallar: ${esc(policyText(account.policy))}. Gecikme faizi, kalan anapara üzerinden son ödeme tarihinden ${esc(formatDate(today()))} tarihine kadar basit faizle hesaplanmıştır.</footer>
<div class="sign"><div>Borçlu</div><div>Yönetim</div></div></section>`;
}

/** One follow-up statement per account; several accounts print on separate pages. */
export function followUpHtml(siteName: string, items: { account: Account; charges: Charge[] }[]) {
  const title = items.length === 1 ? `Borç takip dökümü ${items[0].account.unit} ${today()}` : `Borç takip dökümleri ${today()}`;
  return page(title, items.map(i => followUpBody(siteName, i.account, i.charges)).join(''));
}

/** In the iOS/Android app the document opens full screen first; printing / saving as PDF starts from there. */
function previewDocument(html: string, fileName: string) {
  const wrap = document.createElement('div');
  wrap.className = 'doc-preview';
  wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true'); wrap.setAttribute('aria-label', fileName);
  const bar = document.createElement('div'); bar.className = 'doc-preview-bar';
  const close = document.createElement('button'); close.type = 'button'; close.className = 'secondary'; close.textContent = 'Kapat';
  const print = document.createElement('button'); print.type = 'button'; print.className = 'primary'; print.textContent = 'Yazdır / PDF';
  const title = document.createElement('b'); title.textContent = fileName;
  // Telefonda belge dosya olarak paylaşılabilir (WhatsApp, e-posta, Dosyalar); açan kişi oradan yazdırabilir.
  const share = document.createElement('button'); share.type = 'button'; share.className = 'secondary'; share.textContent = 'Paylaş';
  share.onclick = () => { import('./native').then(m => m.saveFile(fileName.replace(/[\\/:*?"<>|]/g, '-') + '.html', new Blob([html], { type: 'text/html;charset=utf-8' }))); };
  bar.append(close, title, share, print);
  const frame = document.createElement('iframe'); frame.title = fileName; frame.srcdoc = html;
  wrap.append(bar, frame);
  close.onclick = () => wrap.remove();
  print.onclick = () => { const previous = document.title; document.title = fileName; frame.contentWindow?.focus(); frame.contentWindow?.print(); setTimeout(() => { document.title = previous; }, 1000); };
  document.body.appendChild(wrap);
}

/** Opens the print dialog for a document. In the dialog, "PDF olarak kaydet" saves it as a PDF. */
export function printDocument(html: string, fileName: string) {
  if (isNativeApp()) return previewDocument(html, fileName);
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' });
  const previousTitle = document.title;
  frame.onload = () => {
    const win = frame.contentWindow!;
    const cleanup = () => { document.title = previousTitle; setTimeout(() => frame.remove(), 500); };
    win.addEventListener('afterprint', cleanup, { once: true });
    document.title = fileName; // browsers suggest the page title as the PDF file name
    win.focus();
    win.print();
    setTimeout(cleanup, 60000);
  };
  frame.srcdoc = html;
  document.body.appendChild(frame);
}
