// Dışa aktarma (XLSX, CSV, PDF, ICS), dosya kaydetme, fiyat güncelleme, bildirim — kütüphanesiz.
import { esc, num, r2, ym, dTxt, mName, addDays, diffDays, uid, todayISO } from './util.js';
import { sheet, toast } from './ui.js'; import { kvSet } from './store.js'; import { upcoming } from './engine.js';
const te = new TextEncoder();
/* ---- Dosya ---- */
export async function saveFile(name, data, type) {
  if (window.claude?.use) { const d = await window.claude.use('downloads'); if (!d) throw new Error('Bu ekranda dosya indirilemiyor.'); try { await d.save({ filename: name, data: new Blob([data], { type }) }); return true; } catch (e) { if (/declin|cancel|denied/i.test(e?.code + e?.message)) return false; throw new Error('Dosya indirilemedi.'); } }
  const file = new File([data], name, { type }), mobile = matchMedia('(pointer:coarse)').matches;
  const dl = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
  const share = () => navigator.share({ files: [file] });
  if (!(mobile && navigator.canShare?.({ files: [file] }))) { dl(); return true; }
  try { await share(); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  return new Promise(ok => { let r = false; const d = sheet('Dosya hazır', `<p>${esc(name)}</p><div class="acts"><button type="button" class="btn" data-dl>İndir</button><button type="button" class="btn pri" data-sh>Paylaş veya kaydet</button></div>`, { onClose: () => ok(r) }); d.querySelector('[data-dl]').onclick = () => { dl(); r = true; d.close(); }; d.querySelector('[data-sh]').onclick = async () => { try { await share(); r = true; d.close(); } catch { } }; });
}
export const pickFile = accept => new Promise(ok => { const i = document.createElement('input'); i.type = 'file'; if (accept) i.accept = accept; i.onchange = () => ok(i.files[0] || null); i.oncancel = () => ok(null); i.click(); });
/* ---- CSV ---- */
const guard = s => /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
export const csv = rows => '\ufeff' + rows.map(r => r.map(c => typeof c === 'number' ? num(c).replace(/\./g, '') : `"${guard(String(c ?? '')).replace(/"/g, '""')}"`).join(';')).join('\r\n');
/* ---- XLSX (sıkıştırmasız zip) ---- */
const crcT = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ n >>> 1 : n >>> 1; return n >>> 0; });
const crc = b => { let c = ~0; for (const x of b) c = crcT[(c ^ x) & 255] ^ c >>> 8; return ~c >>> 0; };
function zip(files) {
  const parts = [], cen = []; let off = 0;
  for (const [n, s] of files) {
    const nb = te.encode(n), d = te.encode(s), c = crc(d), H = new DataView(new ArrayBuffer(30)); H.setUint32(0, 0x04034b50, true); H.setUint16(4, 20, true); H.setUint16(6, 0x800, true); H.setUint16(12, 33, true); H.setUint32(14, c, true); H.setUint32(18, d.length, true); H.setUint32(22, d.length, true); H.setUint16(26, nb.length, true);
    const C = new DataView(new ArrayBuffer(46)); C.setUint32(0, 0x02014b50, true); C.setUint16(4, 20, true); C.setUint16(6, 20, true); C.setUint16(8, 0x800, true); C.setUint16(14, 33, true); C.setUint32(16, c, true); C.setUint32(20, d.length, true); C.setUint32(24, d.length, true); C.setUint16(28, nb.length, true); C.setUint32(42, off, true);
    parts.push(H, nb, d); cen.push(C, nb); off += 30 + nb.length + d.length;
  }
  const cl = cen.reduce((t, x) => t + x.byteLength, 0), E = new DataView(new ArrayBuffer(22)); E.setUint32(0, 0x06054b50, true); E.setUint16(8, files.length, true); E.setUint16(10, files.length, true); E.setUint32(12, cl, true); E.setUint32(16, off, true);
  return new Blob([...parts, ...cen, E]);
}
const col = i => { let s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
const X = s => esc(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');
/** sheets: [{name, rows}] — ilk satır başlık; YYYY-AA-GG metinleri gerçek tarih hücresi olur. */
export function xlsx(sheets) {
  const used = new Set(), nm = sheets.map(s => { let n = s.name.replace(/[[\]*?:/\\]/g, ' ').slice(0, 28), k = n, i = 2; while (used.has(k)) k = n + i++; used.add(k); return k; });
  const cell = (v, r, c, hd) => { const ref = col(c) + (r + 1); if (v == null || v === '') return ''; if (typeof v === 'number') return `<c r="${ref}" s="1"><v>${v}</v></c>`; if (/^\d{4}-\d\d-\d\d$/.test(v)) return `<c r="${ref}" s="3"><v>${diffDays('1899-12-30', v)}</v></c>`; return `<c r="${ref}" t="inlineStr"${hd ? ' s="2"' : ''}><is><t xml:space="preserve">${X(v)}</t></is></c>`; };
  const ws = s => `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${(s.rows[0] || ['']).map((_, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.min(42, 4 + Math.max(8, ...s.rows.map(r => typeof r[i] === 'number' ? 13 : String(r[i] ?? '').length)))}" customWidth="1"/>`).join('')}</cols><sheetData>${s.rows.map((r, i) => `<row r="${i + 1}">${r.map((v, c) => cell(v, i, c, !i)).join('')}</row>`).join('')}</sheetData></worksheet>`;
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', D = '<?xml version="1.0" encoding="UTF-8"?>';
  return zip([['[Content_Types].xml', `${D}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
  ['_rels/.rels', `${D}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
  ['xl/workbook.xml', `${D}<workbook xmlns="${M}" xmlns:r="${R}"><sheets>${nm.map((n, i) => `<sheet name="${X(n)}" sheetId="${i + 1}" r:id="r${i + 1}"/>`).join('')}</sheets></workbook>`],
  ['xl/_rels/workbook.xml.rels', `${D}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${nm.map((_, i) => `<Relationship Id="r${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rs" Type="${R}/styles" Target="styles.xml"/></Relationships>`],
  ['xl/styles.xml', `${D}<styleSheet xmlns="${M}"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd\\.mm\\.yyyy"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="4"><xf/><xf numFmtId="4" applyNumberFormat="1"/><xf fontId="1" applyFont="1"/><xf numFmtId="164" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
  ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, ws(s)])]);
}
/* ---- PDF: sayfalar tuvale çizilir, böylece Türkçe karakterler her cihazda doğru görünür ---- */
export async function pdf(title, sections) {
  await document.fonts.ready; const PW = 1240, PH = 1754, M = 80, pages = []; let c, y;
  const F = (w, s) => `${w} ${s}px Hanken, system-ui, sans-serif`, page = () => { const cv = document.createElement('canvas'); cv.width = PW; cv.height = PH; c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, PW, PH); pages.push(cv); y = M; };
  const fit = (s, w) => { s = String(s); if (c.measureText(s).width <= w) return s; while (s && c.measureText(s + '…').width > w) s = s.slice(0, -1); return s + '…'; };
  page(); c.fillStyle = '#12324a'; c.font = F(700, 42); c.fillText(title, M, y + 30); c.font = F(400, 20); c.fillStyle = '#5a6b78'; c.fillText('Oluşturma: ' + dTxt(todayISO()) + ' (tahmini tutarlar dahildir)', M, y + 66); y += 110;
  for (const s of sections) {
    const n = s.rows[0].length, tw = PW - 2 * M, w0 = n > 1 ? tw * Math.max(.24, .5 - .05 * n) : tw, w = (tw - w0) / Math.max(1, n - 1);
    const row = (r, hd) => { c.font = F(hd ? 700 : 400, n > 6 ? 17 : 20); c.fillStyle = hd ? '#12324a' : '#1c2a35'; r.forEach((v, i) => { const t = fit(typeof v === 'number' ? num(v) : /^\d{4}-\d\d-\d\d$/.test(v) ? dTxt(v) : v ?? '', (i ? w : w0) - 10); c.textAlign = i ? 'right' : 'left'; c.fillText(t, i ? M + w0 + w * i : M, y + 22); }); c.textAlign = 'left'; c.fillStyle = hd ? '#12324a' : '#dfe6eb'; c.fillRect(M, y + 32, tw, hd ? 2 : 1); y += 36; };
    if (y > PH - 260) page(); c.font = F(700, 27); c.fillStyle = '#12324a'; c.fillText(s.name, M, y + 28); y += 48; row(s.rows[0], true);
    for (const r of s.rows.slice(1)) { if (y > PH - M - 40) { page(); row(s.rows[0], true); } row(r); } y += 34;
  }
  pages.forEach((p, i) => { const x = p.getContext('2d'); x.font = F(400, 17); x.fillStyle = '#5a6b78'; x.textAlign = 'right'; x.fillText(`${i + 1} / ${pages.length}`, PW - M, PH - 40); });
  const out = [], offs = []; let len = 0; const put = b => { b = typeof b === 'string' ? te.encode(b) : b; out.push(b); len += b.length; }, obj = (i, ...b) => { offs[i] = len; put(`${i} 0 obj\n`); b.forEach(put); put('\nendobj\n'); };
  put('%PDF-1.4\n'); obj(1, '<</Type/Catalog/Pages 2 0 R>>'); obj(2, `<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}]>>`);
  for (let i = 0; i < pages.length; i++) { const j = new Uint8Array(await (await new Promise(r => pages[i].toBlob(r, 'image/jpeg', .9))).arrayBuffer()), k = 3 + i * 3, s = 'q 595 0 0 842 0 0 cm /I Do Q'; obj(k, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</XObject<</I ${k + 2} 0 R>>>>/Contents ${k + 1} 0 R>>`); obj(k + 1, `<</Length ${s.length}>>stream\n${s}\nendstream`); obj(k + 2, `<</Type/XObject/Subtype/Image/Width ${PW}/Height ${PH}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${j.length}>>stream\n`, j, '\nendstream'); }
  const x = len; put(`xref\n0 ${offs.length}\n0000000000 65535 f \n${offs.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer<</Size ${offs.length}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`); return new Blob(out, { type: 'application/pdf' });
}
/* ---- Takvim (telefonun takvimi arka planda da hatırlatır) ---- */
export function ics(k, days, detail) {
  const T = s => s.replace(/[\\;,]/g, '\\$&').replace(/\n/g, ' '), fold = s => { const o = []; let l = '', n = 0; for (const ch of s) { const b = te.encode(ch).length; if (n + b > 73) { o.push(l); l = ' '; n = 1; } l += ch; n += b; } return [...o, l].join('\r\n'); };
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Kese//TR', 'CALSCALE:GREGORIAN'], st = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
  for (const e of upcoming(k, 750)) L.push('BEGIN:VEVENT', `UID:${e.src}-${e.id}-${e.key}@kese`, `DTSTAMP:${st}`, `DTSTART;VALUE=DATE:${e.date.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${addDays(e.date, 1).replace(/-/g, '')}`, `SUMMARY:${T(detail ? `${e.name} (${num(e.planned)} TL)` : 'Ödeme günü')}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Ödeme hatırlatması', `TRIGGER:${days > 0 ? `-P${days - 1}DT15H` : 'PT9H'}`, 'END:VALARM', 'END:VEVENT');
  return [...L, 'END:VCALENDAR', ''].map(fold).join('\r\n');
}
/* ---- Bildirim ---- */
export async function syncReminders(k, S) {
  if (window.claude?.use) return;
  const on = S.settings.notify && 'Notification' in window && Notification.permission === 'granted', al = k.alerts();
  const due = al.filter(a => a.lv !== 'info' || a.date).length; try { due ? await navigator.setAppBadge?.(due) : await navigator.clearAppBadge?.(); } catch { }
  // Servis çalışanı şifreli veriyi okuyamaz: yalnızca tarihler bırakılır, ad ve tutar yazılmaz.
  await kvSet('reminders', on ? { days: S.settings.remindDays, dates: upcoming(k, 60).map(e => e.date) } : null);
  if (!on) return; const reg = await navigator.serviceWorker?.getRegistration(); if (!reg) return;
  reg.periodicSync?.register('odeme', { minInterval: 12 * 36e5 }).catch(() => { });
  let last; try { last = localStorage.getItem('kese-n'); } catch { } if (last === todayISO() || !al.length) return;
  try { localStorage.setItem('kese-n', todayISO()); } catch { }
  reg.showNotification('Kese', { body: S.settings.hide ? `${al.length} hatırlatmanız var` : al.slice(0, 4).map(a => a.t).join('\n'), icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'kese' }).catch(() => { });
}
/* ---- Fiyatlar (anahtarsız herkese açık kaynaklar; yalnızca düğmeye basınca çağrılır) ---- */
export const SYMS = [['', 'Elle girilecek'], ['XAU', 'Gram altın (24 ayar)'], ['XAG', 'Gram gümüş'], ['USD', 'ABD doları'], ['EUR', 'Euro'], ['GBP', 'Sterlin'], ['CHF', 'İsviçre frangı']];
export async function fetchPrices(need) {
  const get = async u => { const r = await fetch(u, { signal: AbortSignal.timeout(12000), cache: 'no-store', referrerPolicy: 'no-referrer' }); if (!r.ok) throw new Error('Fiyat kaynağına ulaşılamadı.'); return r.json(); };
  const fx = await get('https://open.er-api.com/v6/latest/USD'), t = fx.rates?.TRY; if (!(t > 0)) throw new Error('Kur bilgisi alınamadı.');
  const out = {}; for (const s of need) { if (s === 'XAU' || s === 'XAG') { const g = await get('https://api.gold-api.com/price/' + s); if (g.price > 0) out[s] = r2(g.price * t / 31.1034768); } else if (fx.rates[s] > 0) out[s] = Math.round(t / fx.rates[s] * 1e4) / 1e4; } return out;
}
