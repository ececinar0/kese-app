// Arayüz yapı taşları: pencere, form, bildirim. HTML dizeleri esc() ile kaçışlanır.
import { esc, parseNum, num, uid, r2, addMonthsToDate, addM, todayISO, ym, sum, tl } from './util.js';
export const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
export const act = (a, ...x) => `data-a="${a}" data-x="${esc(JSON.stringify(x))}"`;
export const btn = (label, a, x = [], cls = '') => `<button type="button" class="btn ${cls}" ${act(a, ...x)}>${label}</button>`;
const P = { ozet: 'M4 11 12 4l8 7v9h-5v-6H9v6H4z', plan: 'M5 5h14v15H5zM5 10h14M9 3v4M15 3v4', kartlar: 'M3 6h18v12H3zM3 10h18M7 15h4', harcama: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6', islemler: 'M7 4v16M7 4 4 7M7 4l3 3M17 20V4M17 20l-3-3M17 20l3-3', kisiler: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M3 20c0-4 3-6 6-6s6 2 6 6M16 5a3 3 0 0 1 0 6M18 14c2 1 3 3 3 6', varliklar: 'M4 9h16v11H4zM8 9V5h8v4M12 13v3', simulasyon: 'M4 19 10 12l4 3 6-9M15 6h5v5', raporlar: 'M5 20V10M12 20V4M19 20v-7', butce: 'M12 3a9 9 0 1 0 9 9h-9z M15 3.5A9 9 0 0 1 20.500 9H15z', ayarlar: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4', kisi: 'M12 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M5 20c0-4 3-6 7-6s7 2 7 6', menu: 'M4 7h16M4 12h16M4 17h16', plus: 'M12 5v14M5 12h14', back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', x: 'M6 6l12 12M18 6 6 18', dots: 'M5 12h.01M12 12h.01M19 12h.01', lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3', eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6', ok: 'M5 12l5 5 9-10', up: 'M6 15l6-6 6 6', down: 'M6 9l6 6 6-6' };
export const icon = n => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${P[n] || P.menu}"/></svg>`;
export const empty = (t, b = '') => `<div class="empty"><p>${t}</p>${b}</div>`;
export const tabs = (id, list, cur) => `<div class="tabs" role="tablist">${list.map(([k, l]) => `<button type="button" role="tab" aria-selected="${k === cur}" ${act('tab', id, k)}>${l}</button>`).join('')}</div>`;
export const table = (head, rows, foot) => `<div class="tw" tabindex="0"><table><thead><tr>${head.map((x, i) => `<th scope="col"${i ? ' class="n"' : ''}>${x}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr${r.cls ? ` class="${r.cls}"` : ''}>${(r.c || r).map((x, i) => i ? `<td class="n">${x}</td>` : `<th scope="row">${x}</th>`).join('')}</tr>`).join('')}</tbody>${foot ? `<tfoot><tr>${foot.map((x, i) => i ? `<td class="n">${x}</td>` : `<th scope="row">${x}</th>`).join('')}</tr></tfoot>` : ''}</table></div>`;
export const bar = (p, cls = '') => `<div class="bar ${cls}" role="img" aria-label="%${Math.round(p)}"><i style="width:${Math.max(0, Math.min(100, p))}%"></i></div>`;

export function toast(msg, action, fn) {
  document.querySelector('.toast')?.remove();
  const t = h(`<div class="toast" role="status"><span>${esc(msg)}</span>${action ? `<button type="button">${esc(action)}</button>` : ''}</div>`);
  if (action) t.querySelector('button').onclick = () => { t.remove(); fn(); };
  const top = [...document.querySelectorAll('dialog[open]')].at(-1) || document.body; top.append(t); setTimeout(() => t.remove(), action ? 7000 : 3500);
}
export function sheet(title, body, { wide, onClose } = {}) {
  const d = h(`<dialog class="sheet${wide ? ' wide' : ''}" aria-label="${esc(title)}"><header><h2>${esc(title)}</h2><button type="button" class="icb" data-close aria-label="Kapat">${icon('x')}</button></header><div class="sb"></div></dialog>`);
  const sb = d.querySelector('.sb'); typeof body === 'string' ? sb.innerHTML = body : sb.append(body);
  d.addEventListener('click', e => { if (e.target.closest('[data-close]')) d.close(); });
  d.addEventListener('close', () => { const t = d.querySelector('.toast'); if (t) ([...document.querySelectorAll('dialog[open]')].at(-1) || document.body).append(t); d.remove(); onClose?.(); });
  document.body.append(d); d.showModal(); return d;
}
export const closeAll = () => document.querySelectorAll('dialog[open]').forEach(d => d.close());
/** Seçenek sorusu. options: [[değer, etiket, açıklama?, sınıf?]] → seçilen değer veya null */
export const choose = (title, options, note = '') => new Promise(ok => {
  let v = null; const d = sheet(title, `${note ? `<p class="mut">${note}</p>` : ''}<div class="opts">${options.map((o, i) => `<button type="button" class="opt ${o[3] || ''}" data-i="${i}"><b>${esc(o[1])}</b>${o[2] ? `<small>${esc(o[2])}</small>` : ''}</button>`).join('')}</div>`, { onClose: () => ok(v) });
  d.querySelector('.opts').onclick = e => { const b = e.target.closest('[data-i]'); if (b) { v = options[b.dataset.i][0]; d.close(); } };
});
export const confirmBox = (title, note, yes = 'Sil', cls = 'bad') => choose(title, [[true, yes, '', cls], [false, 'Vazgeç']], esc(note)).then(v => v === true);

/** Şifre kutusuna Göster/Gizle düğmesi ekler */
export const eye = input => `<span class="pw">${input}<button type="button" data-eye aria-label="Yazdığımı göster">Göster</button></span>`;
document.addEventListener('click', e => { const b = e.target.closest?.('[data-eye]'); if (!b) return; const i = b.previousElementSibling, on = i.type === 'password'; i.type = on ? 'text' : 'password'; b.textContent = on ? 'Gizle' : 'Göster'; b.setAttribute('aria-label', on ? 'Yazdığımı gizle' : 'Yazdığımı göster'); });
/** Alan türleri: text, money, num, date, month, select, seg, check, color, pass, area, rows, info */
export function form({ title, fields, value = {}, save, del, delLabel = 'Sil', saveLabel = 'Kaydet', live, wide, extra }) {
  const v = { ...value }, id = uid();
  const get = x => typeof x === 'function' ? x(v) : x;
  for (const f of fields) if (f.k && v[f.k] === undefined) v[f.k] = f.d !== undefined ? get(f.d) : f.t === 'check' ? false : f.t === 'rows' || f.t === 'lines' ? [] : f.t === 'select' || f.t === 'seg' ? get(f.opt)[0]?.[0] : f.t === 'money' || f.t === 'num' ? null : '';
  const fmt = (f, x) => x == null || x === '' || Number.isNaN(x) ? '' : f.t === 'money' ? num(x) : String(x).replace('.', ',');
  const inp = f => {
    const a = `id="${id}${f.k}" name="${f.k}" ${f.req ? 'required' : ''}`, x = v[f.k];
    if (f.t === 'select') return `<select ${a}>${get(f.opt).map(o => `<option value="${esc(o[0])}"${String(o[0]) === String(x ?? '') ? ' selected' : ''}>${esc(o[1])}</option>`).join('')}</select>`;
    if (f.t === 'seg') return `<div class="seg" role="radiogroup">${get(f.opt).map(o => `<label><input type="radio" name="${f.k}" value="${esc(o[0])}"${o[0] === x ? ' checked' : ''}><span>${esc(o[1])}</span></label>`).join('')}</div>`;
    if (f.t === 'check') return `<label class="chk"><input type="checkbox" ${a}${x ? ' checked' : ''}><span>${esc(f.l)}</span></label>`;
    if (f.t === 'area') return `<textarea ${a} rows="3">${esc(x)}</textarea>`;
    if (f.t === 'rows' || f.t === 'lines') return `<div class="rows" data-rows="${f.k}"></div>`;
    if (f.t === 'money' || f.t === 'num') return `<input ${a} inputmode="decimal" autocomplete="off" value="${esc(fmt(f, x))}" placeholder="${esc(f.ph || (f.t === 'money' ? '0,00' : ''))}">`;
    const T = { date: 'date', month: 'month', color: 'color', pass: 'password', email: 'email' }[f.t] || 'text';
    const I = `<input ${a} type="${T}" value="${esc(x)}" placeholder="${esc(f.ph || '')}" ${f.t === 'pass' ? `autocomplete="${f.ac || 'new-password'}" autocapitalize="off" autocorrect="off"${f.num ? ' inputmode="numeric"' : ''}` : 'autocomplete="off"'} ${T === 'month' ? 'pattern="[0-9]{4}-[0-9]{2}"' : ''} maxlength="${f.t === 'pass' ? 128 : 120}">`; return f.t === 'pass' ? eye(I) : I;
  };
  const one = (f, i) => f.t === 'info' ? `<div class="fi" data-f="${i}"></div>` : `<div class="fd${f.half ? ' half' : ''}" data-f="${i}">${f.t === 'check' ? '' : f.t === 'seg' || f.t === 'rows' || f.t === 'lines' ? `<span class="lb">${esc(f.l)}</span>` : `<label for="${id}${f.k}">${esc(f.l)}</label>`}${inp(f)}${f.h ? `<small>${f.h}</small>` : ''}</div>`, adv = fields.some(f => f.adv);
  const el = h(`<form novalidate>${fields.map((f, i) => f.adv ? '' : one(f, i)).join('')}${adv ? `<details class="adv"><summary>Diğer ayarlar</summary><div class="ag">${fields.map((f, i) => f.adv ? one(f, i) : '').join('')}</div></details>` : ''}<div class="live"></div><p class="err" role="alert"></p><div class="acts">${del ? `<button type="button" class="btn ghost${delLabel === 'Geri' ? '' : ' bad'}" data-del>${delLabel}</button>` : ''}${extra ? `<button type="button" class="btn ghost" data-ex>${extra.label}</button>` : ''}<button class="btn pri">${saveLabel}</button></div></form>`);
  const drawLines = f => {
    const box = el.querySelector(`[data-rows="${f.k}"]`), L = v[f.k]; if (!L.length) L.push({ desc: '', amount: null }); const tot = () => tl(sum(L, r => r.amount || 0));
    box.innerHTML = L.map((r, i) => `<div class="rw ln" data-i="${i}"><input data-c="t" aria-label="${i + 1}. açıklama" placeholder="Ne aldın?" maxlength="80" value="${esc(r.desc)}"><input inputmode="decimal" data-c="a" aria-label="${i + 1}. tutar" value="${r.amount == null ? '' : num(r.amount)}" placeholder="Tutar"><button type="button" class="icb" data-rm aria-label="Satırı sil">${icon('x')}</button></div>`).join('') + `<div class="rf"><button type="button" class="btn sm" data-ad>+ Satır ekle</button><span>Toplam <b>${tot()}</b></span></div>`;
    box.oninput = e => { const w = e.target.closest('.rw'); if (!w) return; const r = L[w.dataset.i]; if (e.target.dataset.c === 't') r.desc = e.target.value; else { const n = parseNum(e.target.value); r.amount = Number.isNaN(n) ? null : r2(n); } box.querySelector('.rf b').textContent = tot(); sync(); };
    const add = () => { L.push({ desc: '', amount: null }); drawLines(f); box.querySelector('.rw:nth-last-child(2) input').focus(); };
    box.onkeydown = e => { if (e.key !== 'Enter') return; e.preventDefault(); if (e.target.dataset.c === 't') e.target.nextElementSibling.focus(); else if (e.target.dataset.c === 'a') add(); };
    box.onclick = e => { if (e.target.closest('[data-rm]')) { L.splice(e.target.closest('.rw').dataset.i, 1); drawLines(f); sync(); } if (e.target.closest('[data-ad]')) add(); };
  };
  const drawRows = f => {
    if (f.t === 'lines') return drawLines(f);
    const box = el.querySelector(`[data-rows="${f.k}"]`), L = v[f.k], mo = f.by === 'month';
    box.innerHTML = L.map((r, i) => `<div class="rw" data-i="${i}"><input type="${mo ? 'month' : 'date'}" data-c="d" aria-label="${i + 1}. tarih" value="${mo ? r.m : r.date}"><input inputmode="decimal" data-c="a" aria-label="${i + 1}. tutar" value="${r.amount == null ? '' : num(r.amount)}" placeholder="Tutar"><button type="button" class="icb" data-rm aria-label="Satırı sil">${icon('x')}</button></div>`).join('') + `<div class="rf"><button type="button" class="btn sm" data-ad>Satır ekle</button><span>Toplam <b>${tl(sum(L, r => r.amount || 0))}</b></span></div>`;
    box.oninput = e => { const w = e.target.closest('.rw'); if (!w) return; const r = L[w.dataset.i]; if (e.target.dataset.c === 'd') r[mo ? 'm' : 'date'] = e.target.value; else { const n = parseNum(e.target.value); r.amount = Number.isNaN(n) ? null : r2(n); } box.querySelector('.rf b').textContent = tl(sum(L, r => r.amount || 0)); sync(); };
    box.onclick = e => { if (e.target.closest('[data-rm]')) { L.splice(e.target.closest('.rw').dataset.i, 1); drawRows(f); sync(); } if (e.target.closest('[data-ad]')) { const z = L.at(-1); L.push(mo ? { m: z?.m ? addM(z.m, 1) : ym(todayISO()), amount: z?.amount ?? null } : { id: uid(), date: z?.date ? addMonthsToDate(z.date, 1) : todayISO(), amount: z?.amount ?? null }); drawRows(f); sync(); } };
  };
  const sync = () => { fields.forEach((f, i) => { const b = el.querySelector(`[data-f="${i}"]`); b.hidden = !!(f.show && !f.show(v)); if (f.t === 'info') b.innerHTML = get(f.html) || ''; }); if (live) el.querySelector('.live').innerHTML = live(v) || ''; };
  const set = o => { Object.assign(v, o); for (const k in o) { const f = fields.find(f => f.k === k); if (!f) continue; if (f.t === 'rows' || f.t === 'lines') drawRows(f); else if (f.t === 'seg') el.querySelectorAll(`[name="${k}"]`).forEach(r => r.checked = r.value === String(o[k])); else { const n = el.querySelector(`#${CSS.escape(id + k)}`); f.t === 'check' ? n.checked = !!o[k] : n.value = fmt(f, o[k]); } } sync(); };
  el.addEventListener('input', e => {
    const f = fields.find(f => f.k && f.k === e.target.name); if (!f) return; let x = e.target.value;
    if (f.t === 'check') x = e.target.checked; else if (f.t === 'money' || f.t === 'num') { x = x.trim() === '' ? null : parseNum(x); if (f.t === 'money' && x) x = r2(x); }
    v[f.k] = x; f.on?.(v, set); sync();
  });
  el.addEventListener('focusout', e => { const f = fields.find(f => f.k === e.target.name); if (f?.t === 'money' && Number.isFinite(v[f.k])) e.target.value = num(v[f.k]); });
  fields.filter(f => f.t === 'rows' || f.t === 'lines').forEach(drawRows); sync();
  const d = sheet(title, el, { wide }), err = m => { el.querySelector('.err').textContent = m || ''; };
  const run = async (fn, skip) => { err(''); if (!skip)
    for (const f of fields) {
      if (!f.k || (f.show && !f.show(v))) continue; const x = v[f.k], n = f.t === 'money' || f.t === 'num';
      const bad = n && Number.isNaN(x) ? 'geçerli bir sayı olmalı' : f.req && (x == null || String(x).trim() === '' || (f.t === 'rows' && !x.length)) ? 'gerekli' : n && x != null && f.min !== undefined && x < f.min ? `en az ${f.min} olmalı` : n && x != null && f.max !== undefined && x > f.max ? `en çok ${f.max} olabilir` : f.int && x != null && !Number.isInteger(x) ? 'tam sayı olmalı' : (f.t === 'month' && x && !/^\d{4}-(0[1-9]|1[0-2])$/.test(x)) ? 'YYYY-AA biçiminde olmalı' : f.t === 'rows' && x.some(r => !(r.date || r.m) || !(r.amount >= 0)) ? 'satırlarında tarih ve tutar eksik' : '';
      if (bad) { if (f.adv) el.querySelector('.adv').open = true; err(`${f.l} ${bad}.`); el.querySelector(`#${CSS.escape(id + f.k)}`)?.focus(); return; }
    }
    const b = el.querySelector('.pri'); b.disabled = true;
    try { if (await fn(v) !== false) d.close(); } catch (x) { err(x.message || 'Kaydedilemedi.'); } finally { b.disabled = false; }
  };
  el.onsubmit = e => { e.preventDefault(); run(save); };
  if (del) el.querySelector('[data-del]').onclick = async () => { if (await del(v) !== false) d.close(); };
  if (extra) el.querySelector('[data-ex]').onclick = () => run(extra.fn, extra.skip);
  return { d, v, set };
}
