// Hafif SVG grafikler. Her grafiğin yanında tablo görünümü ekranlarda ayrıca vardır.
import { esc, short, tl0 } from './util.js';
const W = 360, H = 190, L = 46, R = 8, T = 12, B = 24;
const nice = (lo, hi) => { const span = hi - lo || 1, raw = span / 4, p = 10 ** Math.floor(Math.log10(raw)), s = [1, 2, 2.5, 5, 10].find(x => x * p >= raw) * p; return { lo: Math.floor(lo / s) * s, hi: Math.ceil(hi / s) * s, s }; };
/** series: [{name,color,data}], type: line | bar */
export function chart({ labels, series, type = 'line', title }) {
  const all = series.flatMap(s => s.data), q = nice(Math.min(0, ...all), Math.max(0, ...all) || 1), n = labels.length;
  const y = v => T + (H - T - B) * (1 - (v - q.lo) / (q.hi - q.lo)), bw = (W - L - R) / n, x = i => type === 'bar' ? L + bw * (i + .5) : n === 1 ? (L + W) / 2 : L + 8 + (W - L - R - 16) * i / (n - 1);
  let g = ''; for (let v = q.lo; v <= q.hi + q.s / 2; v += q.s) g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="${Math.abs(v) < q.s / 9 ? 'ax' : 'gr'}"/><text x="${L - 6}" y="${y(v) + 3.5}" text-anchor="end">${short(v)}</text>`;
  const step = Math.ceil(n / 6); labels.forEach((l, i) => { if (i % step === 0) g += `<text x="${x(i)}" y="${H - 7}" text-anchor="middle">${esc(l)}</text>`; });
  if (type === 'bar') { const k = series.length, w = Math.min(14, (bw * .72 - 2 * (k - 1)) / k); series.forEach((s, j) => s.data.forEach((v, i) => { const X = x(i) - (k * w + 2 * (k - 1)) / 2 + j * (w + 2), a = y(Math.max(0, v)), b = y(Math.min(0, v)), hh = b - a, r = Math.min(4, w / 2, hh); if (hh > .3) g += `<path fill="${s.color}" d="M${X} ${b}V${a + r}q0-${r} ${r}-${r}h${w - 2 * r}q${r} 0 ${r} ${r}V${b}z"/>`; })); }
  else series.forEach(s => { g += `<polyline fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${s.data.map((v, i) => x(i) + ',' + y(v)).join(' ')}"/>`; if (n === 1) g += `<circle cx="${x(0)}" cy="${y(s.data[0])}" r="4" fill="${s.color}"/>`; });
  const D = esc(JSON.stringify({ labels, x: labels.map((_, i) => x(i)), s: series.map(s => ({ n: s.name, c: s.color, d: s.data, y: type === 'line' ? s.data.map(y) : null })) }));
  return `<figure class="ch" data-ch="${D}">${title ? `<figcaption>${esc(title)}</figcaption>` : ''}${series.length > 1 ? `<div class="lg">${series.map(s => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>` : ''}<div class="cw"><svg viewBox="0 0 ${W} ${H}" role="img" tabindex="0" aria-label="${esc(title || 'Grafik')}. Ok tuşlarıyla gezinin.">${g}<g class="hv"></g></svg><div class="tip" hidden></div></div></figure>`;
}
export const hbars = (rows, max) => { const M = max || Math.max(1, ...rows.map(r => r.v)); return `<div class="hb">${rows.map(r => `<div><span>${esc(r.l)}</span><b>${tl0(r.v)}</b><i><u style="width:${Math.max(1, r.v / M * 100)}%;background:${esc(r.c)}"></u></i></div>`).join('')}</div>`; };
function show(f, i) {
  const D = f._d ||= JSON.parse(f.dataset.ch), hv = f.querySelector('.hv'), tip = f.querySelector('.tip'); i = Math.max(0, Math.min(D.labels.length - 1, i)); f._i = i; const X = D.x[i];
  hv.innerHTML = `<line x1="${X}" x2="${X}" y1="${T}" y2="${H - B}" class="cr"/>` + D.s.map(s => s.y ? `<circle cx="${X}" cy="${s.y[i]}" r="4.500" fill="${esc(s.c)}" class="pt"/>` : '').join('');
  tip.hidden = false; tip.innerHTML = `<b>${esc(D.labels[i])}</b>` + D.s.map(s => `<span><i style="background:${esc(s.c)}"></i>${esc(s.n || '')} <b>${tl0(s.d[i])}</b></span>`).join(''); tip.style.left = X / W * 100 + '%'; tip.style.transform = `translateX(${X > W * .6 ? '-104%' : '4%'})`;
}
const hide = f => { f.querySelector('.hv').innerHTML = ''; f.querySelector('.tip').hidden = true; };
export function bindCharts(root) {
  const at = e => { const f = e.target.closest?.('.ch'); if (!f || !e.target.closest('svg')) return; const b = f.querySelector('svg').getBoundingClientRect(), D = f._d ||= JSON.parse(f.dataset.ch), X = (e.clientX - b.left) / b.width * W; let k = 0; D.x.forEach((x, i) => { if (Math.abs(x - X) < Math.abs(D.x[k] - X)) k = i; }); show(f, k); };
  root.addEventListener('pointermove', at); root.addEventListener('pointerdown', at);
  root.addEventListener('pointerout', e => { const f = e.target.closest?.('.ch'); if (f && !f.contains(e.relatedTarget)) hide(f); });
  root.addEventListener('keydown', e => { const f = e.target.closest?.('.ch'); if (f && /Arrow(Left|Right)/.test(e.key)) { e.preventDefault(); show(f, (f._i ?? -1) + (e.key === 'ArrowRight' ? 1 : -1)); } });
  root.addEventListener('focusout', e => { const f = e.target.closest?.('.ch'); if (f) hide(f); });
}
