// Tarih, para ve metin yardımcıları (bağımlılıksız)
export const r2 = n => Math.round((Number(n) || 0) * 100 + (n < 0 ? -1e-7 : 1e-7)) / 100;
export const sum = (a, f = x => x) => r2(a.reduce((t, x) => t + (f(x) || 0), 0));
export const uid = () => crypto.randomUUID().slice(0, 12);
export const clone = o => JSON.parse(JSON.stringify(o));
const p2 = n => String(n).padStart(2, '0');
export const iso = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const todayISO = () => iso(new Date());
export const ym = d => d.slice(0, 7);
export const addM = (m, n) => { const [y, a] = m.split('-').map(Number), t = y * 12 + a - 1 + n; return `${Math.floor(t / 12)}-${p2(t % 12 + 1)}`; };
export const diffM = (a, b) => { const f = m => +m.slice(0, 4) * 12 + +m.slice(5, 7); return f(b) - f(a); };
export const monthsBetween = (a, b) => { const o = []; for (let m = a; m <= b; m = addM(m, 1)) o.push(m); return o; };
export const dim = m => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).getUTCDate();
export const dateIn = (m, day) => `${m}-${p2(Math.min(Math.max(1, +day || 1), dim(m)))}`;
const ms = d => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
export const diffDays = (a, b) => Math.round((ms(b) - ms(a)) / 864e5);
export const addDays = (d, n) => new Date(ms(d) + n * 864e5).toISOString().slice(0, 10);
export const addMonthsToDate = (d, n) => dateIn(addM(ym(d), n), +d.slice(8, 10));

const nf2 = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf0 = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 });
const nfq = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 6 });
export const num = n => nf2.format(r2(n) || 0);
/** Kuruş yalnız varsa gösterilir: 11.000 / 6.013,37 */
export const nm = n => { n = r2(n) || 0; return Number.isInteger(n) ? nf0.format(n) : nf2.format(n); };
export const tl = n => nm(n) + ' TL';
export const tl0 = n => nf0.format(Math.round(n) || 0) + ' TL';
export const short = n => { const a = Math.abs(n), s = n < 0 ? '-' : ''; const f = x => x.toLocaleString('tr-TR', { maximumFractionDigits: x < 10 ? 1 : 0 }); return s + (a >= 1e6 ? f(a / 1e6) + ' Mn' : a >= 1e3 ? f(a / 1e3) + ' B' : f(a)); };
export const qty = n => nfq.format(n || 0);
export const pct = n => '%' + (Number(n) || 0).toLocaleString('tr-TR', { maximumFractionDigits: 2 });
/** "1.234,56", "1234,56", "1234.56", "1.234" biçimlerini anlar. Geçersizse NaN. */
export function parseNum(v) {
  if (typeof v === 'number') return v;
  let s = String(v ?? '').replace(/[₺%\s]|TL/gi, '');
  if (!s) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  return /^-?\d*\.?\d+$|^-?\d+\.$/.test(s) ? Number(s) : NaN;
}
export const MON = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
export const mName = m => `${MON[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`;
export const mShort = m => `${MON[+m.slice(5, 7) - 1].slice(0, 3)} ${m.slice(2, 4)}`;
export const dShort = d => d ? `${+d.slice(8, 10)} ${MON[+d.slice(5, 7) - 1]}` : '';
export const dTxt = d => d ? `${+d.slice(8, 10)} ${MON[+d.slice(5, 7) - 1].slice(0, 3)} ${d.slice(0, 4)}` : '—';
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
