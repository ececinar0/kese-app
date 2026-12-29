// Hesaplama motoru: arayüzden bağımsız, saf fonksiyonlar.
// Kurallar: harcama (tüketim) ile nakit akışı ayrıdır. Kart harcaması nakit akışına yalnızca kart ödemesiyle girer.
import { r2, sum, ym, addM, diffM, dateIn, diffDays, addMonthsToDate, monthsBetween, clone } from './util.js';

/* ---------- Tekrarlayan işlemler ---------- */
/** Bir akışın (gelir/gider/kredi) `to` ayına kadarki tüm oluşumları. */
export function occurrences(f, to) {
  const s = f.sch, out = [];
  const amt = key => { let a = f.amount; for (const st of f.steps || []) if (st.from <= key) a = st.amount; return a; };
  const push = (key, date, amount, n) => {
    const o = f.occ?.[key] || {};
    if (o.skip) return;
    out.push({ key, n, date: o.done?.date || o.date || date, planned: r2(o.done?.planned ?? o.amount ?? amount), done: o.done || null });
  };
  if (s.type === 'custom') (s.items || []).forEach((i, n) => push(i.id, i.date, i.amount, n + 1));
  else if (s.type === 'once') push(s.start, s.start, amt(s.start), 1);
  else {
    const every = +s.every || 1, max = s.type === 'limited' ? +s.count || 1 : 1200;
    for (let n = 0; n < max; n++) {
      const d = s.day ? dateIn(addM(ym(s.start), n * every), s.day) : addMonthsToDate(s.start, n * every);
      if (ym(d) > to || (s.end && d > s.end)) break;
      push(d, d, amt(d), n + 1);
    }
  }
  // Plan değişse bile gerçekleşmiş kayıtlar kaybolmaz
  for (const [key, o] of Object.entries(f.occ || {})) if (o.done && !out.some(x => x.key === key)) out.push({ key, n: null, date: o.done.date, planned: r2(o.done.planned ?? o.done.amount), done: o.done });
  return out.filter(o => ym(o.date) <= to);
}
export const schCount = f => f.sch.type === 'limited' ? +f.sch.count : f.sch.type === 'custom' ? f.sch.items.length : f.sch.type === 'once' ? 1 : null;

/* ---------- Kredi ---------- */
/** Ana para, taksit ve sayıdan aylık etkin (vergiler dahil) oranı çözer. */
export function impliedRate(principal, payment, n) {
  if (!(principal > 0) || !(payment > 0) || payment * n <= principal) return 0;
  let lo = 0, hi = 1;
  for (let i = 0; i < 80; i++) { const r = (lo + hi) / 2; (payment * (1 - (1 + r) ** -n) / r > principal) ? lo = r : hi = r; }
  return (lo + hi) / 2;
}
const openOccs = f => occurrences(f, '9999-12').filter(o => !o.done && o.planned > 0 && o.date >= (f.trackFrom || ''));
export function loanInfo(f, today) {
  const all = occurrences(f, '9999-12').filter(o => o.planned > 0);
  const left = openOccs(f), rem = sum(left, o => o.planned);
  const n = all.length, P = +f.loan?.principal || 0, r = P ? impliedRate(P, f.amount, n) : 0;
  const pv = r ? r2(left.reduce((t, o, i) => t + o.planned / (1 + r) ** (i + (diffDays(today, o.date) > 0 ? Math.min(1, diffDays(today, left[0].date) / 30) : 0)), 0)) : rem;
  return { total: sum(all, o => o.planned), n, left: left.length, paid: n - left.length, rem, rate: r, payoff: pv, interestLeft: r2(rem - pv), end: all.at(-1)?.date };
}

/* ---------- Kredi kartı ---------- */
export const minRateForLimit = l => l > 200000 ? 40 : l > 100000 ? 30 : 20;
export function rateFor(S, card, m, bal) {
  if (card.rateMode !== 'tcmb') return { r: +card.rate || 0, late: +card.lateRate || +card.rate || 0 };
  const T = [...(S.settings.tiers || [])].sort((a, b) => a.from < b.from ? -1 : 1);
  const t = T.filter(x => x.from <= m).at(-1) || T[0];
  if (!t) return { r: 0, late: 0 };
  const i = bal < t.t1 ? 0 : bal <= t.t2 ? 1 : 2;
  return { r: +t.r[i], late: +t.late[i] };
}
export const cutDate = (c, m) => c.real?.[m]?.cut || dateIn(m, c.cutDay);
export const dueDate = (c, m) => c.real?.[m]?.due || dateIn(+c.dueDay > +c.cutDay ? m : addM(m, 1), c.dueDay);
export function stmtMonth(c, d) { const m = ym(d); return d <= cutDate(c, m) ? m : addM(m, 1); }
/** Taksit planı: [{m, amount, n}] — özel plan varsa onu kullanır, kuruş farkı ilk taksite eklenir. */
export function instPlan(i, card) {
  if (i.plan?.length) return i.plan.map((p, k) => ({ m: p.m, amount: r2(p.amount), n: k + 1 }));
  const first = i.first || stmtMonth(card, i.date), a = Math.floor(i.total / i.count * 100) / 100;
  return Array.from({ length: +i.count }, (_, k) => ({ m: addM(first, k), amount: k ? a : r2(i.total - a * (i.count - 1)), n: k + 1 }));
}
const targetOf = (plan, def, bal, min) => {
  const b = Math.max(0, bal);
  if (plan === 'min') return Math.min(b, min);
  if (plan === 'full') return b;
  if (typeof plan === 'number') return Math.min(b, plan);
  if (def?.mode === 'min') return Math.min(b, min);
  if (def?.mode === 'fixed') return Math.min(b, Math.max(min, +def.value || 0));
  if (def?.mode === 'pct') return Math.min(b, Math.max(min, b * (+def.value || 0) / 100));
  return b;
};
/** Ekstre dönemi içinde ödenmeyen tutara işleyen faiz (vergisiz). */
export function accrue({ bal, min, pays, cut, due, next, r, late, flat }) {
  const by = sum(pays.filter(p => p.date <= due), p => p.amount), U = r2(bal - by);
  if (U <= 0.005) return 0;
  let short = Math.max(0, r2(min - by));
  const lp = pays.filter(p => p.date > due && p.date <= next).sort((a, b) => a.date < b.date ? -1 : 1);
  if (flat) { const rest = Math.max(0, r2(U - sum(lp, p => p.amount))), s = Math.min(rest, Math.max(0, short - sum(lp, p => p.amount))); return r2(((rest - s) * r + s * late) / 100); }
  let out = U, at = due, i = U * r / 3000 * Math.max(0, diffDays(cut, due));
  const seg = to => { i += ((out - short) * r + short * late) / 3000 * Math.max(0, diffDays(at, to)); at = to; };
  for (const p of lp) { seg(p.date); out = Math.max(0, out - p.amount); short = Math.max(0, Math.min(out, short - p.amount)); }
  seg(next);
  return r2(i);
}
/** Kaydın aylık toplamdaki yeri: 'add' eklenir, 'in' toplam yazılırken dışarıda bırakılmıştır, 'off' toplam yazılmamış ayda sayılmaz. */
export const place = (e, T, m, kind) => { const o = e.out?.[m], off = kind === 'spend' ? !!e.off : o === 'off'; if (!T) return off ? 'off' : 'add'; return off || (kind === 'spend' ? e.mode === 'in' : o ?? (kind === 'flow' ? T.prev : T.inst)) ? 'in' : 'add'; };
/** Kartın ekstre ekstre defteri. Gerçek ekstre girilen aylarda gerçek değer esas alınır, tahmin yanında saklanır. */
export function cardLedger(S, c, upto, today) {
  const b = c.base, rows = [], last = upto < addM(b.m, 1) ? addM(b.m, 1) : upto;
  const ents = S.spends.filter(e => e.cardId === c.id).map(e => ({ ...e, m: stmtMonth(c, e.date) }));
  const subs = S.flows.filter(f => f.method === 'card' && f.cardId === c.id && f.kind === 'expense')
    .flatMap(f => occurrences(f, last).filter(o => o.date >= (f.trackFrom || '')).map(o => ({ id: f.id, key: o.key, date: o.date, amount: o.planned, desc: f.name, cat: f.cat, out: f.out, m: stmtMonth(c, o.date), flow: true })));
  const insts = S.insts.filter(i => i.cardId === c.id).flatMap(i => instPlan(i, c).map(p => ({ ...p, id: i.id, desc: i.desc, cat: i.cat, out: i.out, of: i.plan?.length || +i.count })));
  let prev = null;
  for (let m = b.m; m <= last; m = addM(m, 1)) {
    const cut = cutDate(c, m), due = dueDate(c, m), next = cutDate(c, addM(m, 1)), real = c.real?.[m] || null;
    const row = { m, cut, due, next, real: !!real, carry: 0, interest: 0, tax: 0, entries: [], inst: [], spend: 0, instSum: 0, unbilled0: 0 };
    if (!prev) { row.est = row.bal = r2(real?.bal ?? b.stmt); row.isBase = true; row.instSum = 0; }
    else {
      const T = c.totals?.[m];
      row.entries = [...ents, ...subs].filter(e => e.m === m).sort((x, y) => x.date < y.date ? -1 : 1);
      row.inst = insts.filter(i => i.m === m); row.instSum = sum(row.inst, i => i.amount);
      const live = row.entries.filter(e => e.date >= b.date), u0 = m === addM(b.m, 1) ? r2(b.cur - b.stmt) : 0;
      for (const e of row.entries) e.at = place(e, T, m, e.flow ? 'flow' : 'spend'); for (const i of row.inst) i.at = place(i, T, m, 'inst');
            const add = sum(live.filter(e => e.at === 'add'), e => e.amount);
      row.unbilled0 = u0; row.total = T || null;
      row.spend = T ? r2(T.amount + add + (T.prev ? 0 : u0)) : r2(add + u0);
      // Diğer: yazılan toplamın kendisi. Listedekiler dahil edilince ya da çıkarılınca değişmez.
      row.detailless = T ? r2(T.amount) : 0;
      row.instAdded = sum(row.inst.filter(i => i.at === 'add'), i => i.amount);
      row.carry = prev.rest;
      const { r, late } = rateFor(S, c, prev.m, prev.bal);
      row.rate = r;
      // Ekstreden girilen dönem içi harcama (taksitler dahil) kayıtların yerine geçer
      if (real?.spend != null) { const known = r2(add + (T ? 0 : u0) + row.instAdded); row.spend = r2(real.spend); row.instAdded = 0; row.detailless = r2(Math.max(0, real.spend - known)); }
      row.interest = accrue({ bal: prev.bal, min: prev.min, pays: prev.flow, cut: prev.cut, due: prev.due, next: cut, r, late, flat: c.dayCount === false });
      row.tax = r2(row.interest * ((+c.kkdf || 0) + (+c.bsmv || 0)) / 100);
      row.estInterest = row.interest; row.estTax = row.tax;
      row.est = r2(row.carry + row.interest + row.tax + row.spend + row.instAdded);
      row.bal = real ? r2(real.bal) : row.est;
      if (real && real.interest != null) { row.interest = r2(real.interest); row.tax = r2(real.tax || 0); }
    }
    row.min = r2(real?.min ?? (row.isBase && b.min != null ? b.min : Math.max(0, row.bal) * (+c.minRate || 0) / 100));
    const acts = (c.pays || []).filter(p => p.m === m);
    row.pays = acts; row.actual = sum(acts, p => p.amount);
    row.planSet = c.plan?.[m];
    row.target = r2(targetOf(row.planSet, c.def, row.bal, row.min));
    row.past = due < today;
    row.pend = row.past ? 0 : r2(Math.max(0, row.target - row.actual));
    row.missed = row.past ? r2(Math.max(0, Math.min(row.target, row.bal) - row.actual)) : 0;
    row.minShort = row.past ? r2(Math.max(0, row.min - row.actual)) : 0;
    row.flow = [...acts.map(p => ({ date: p.date, amount: p.amount })), ...(row.pend ? [{ date: due, amount: row.pend }] : [])];
    row.paid = r2(row.actual + row.pend); row.rest = r2(row.bal - row.paid);
    row.over_limit = c.limit > 0 && row.bal > c.limit;
    rows.push(row); prev = row;
  }
  // bugünkü durum
  const li = Math.max(0, rows.findLastIndex(r => r.cut <= today)), L = rows[li], N = rows[li + 1];
  const upTo = N ? (N.total ? N.spend : r2(N.unbilled0 + sum(N.entries.filter(e => e.at !== 'off' && e.date <= today && e.date >= b.date), e => e.amount))) : 0;
  // Girilen toplama dahil taksitler dönem içi harcamada zaten var; ikinci kez sayılmaz
  const future = sum(insts.filter(i => i.m > L.m && !(N && i.m === N.m && i.at !== 'add')), i => i.amount);
  return { rows, by: Object.fromEntries(rows.map(r => [r.m, r])), last: L, next: N, stmtLeft: r2(L.bal - L.actual), unbilled: upTo, debt: r2(L.bal - L.actual + upTo), future, all: r2(L.bal - L.actual + upTo + future) };
}
/** Ekstredeki tutarlardan oranlar. d1: kesim→son ödeme, d2: son ödeme→yeni kesim gün sayısı (accrue() ile aynı kural).
 *  Gecikme oranı ancak ekstrede gecikme faizi varsa hesaplanır; yoksa alışveriş + 0,30 puan (TCMB üst oranları arasındaki fark) alınır. */
export function solveRates({ prev, paid, interest, tax, bal, min, prevMin, late, d1, d2 }) {
  const out = { rate: null, lateRate: null, lateEst: true, taxRate: null, minRate: null }, U = r2((prev || 0) - (paid || 0)), short = late > 0 ? Math.min(U, Math.max(0, r2((prevMin || 0) - (paid || 0)))) : 0;
  if (bal > 0 && min > 0 && min <= bal) { const p = min / bal * 100, k = [20, 30, 40].find(x => Math.abs(x - p) < .3); out.minRate = k ?? r2(p); }
  const base = U * d1 + (U - short) * d2;
  if (interest > 0 && U > 0 && base > 0) { out.rate = r2(interest * 3000 / base); out.lateRate = r2(out.rate + .3); if (short > 0 && d2 > 0) { out.lateRate = r2(late * 3000 / (short * d2)); out.lateEst = false; } if (tax > 0) out.taxRate = r2(tax / (interest + (late || 0)) * 100); }
  return out;
}

/** Ekstreye yansıyan faiz + vergiden aylık oranı bulur; ödeme günleri ve gecikme dahil. p: önceki ekstrenin satırı */
export function rateFromStatement(p, next, total, taxPct, flat) {
  const at = r => accrue({ bal: p.bal, min: p.min, pays: p.flow, cut: p.cut, due: p.due, next, r, late: r + .3, flat }), i = total / (1 + taxPct / 100), a = at(0), b = at(100);
  if (!(total > 0) || b - a < 1) return null; const r = (i - a) / (b - a) * 100; return r > 0 ? r2(r) : null;
}
export const snapMin = (min, bal) => { if (!(min > 0 && bal > 0 && min <= bal)) return null; const p = min / bal * 100; return [20, 30, 40].find(x => Math.abs(x - p) < .3) ?? r2(p); };
/* ---------- Kişisel alacak / verecek ---------- */
export function debtInfo(d, today) {
  let pool = sum(d.pays || [], p => p.amount); const paid = pool;
  const rows = [...d.plan].sort((a, b) => a.date < b.date ? -1 : 1).map(p => {
    const k = Math.min(pool, p.amount); pool = r2(pool - k); const rem = r2(p.amount - k);
    return { ...p, paid: r2(k), rem, status: rem <= 0 ? 'done' : p.date < today ? 'late' : 'pending' };
  });
  const total = sum(rows, r => r.amount);
  return { rows, total, paid, rem: r2(Math.max(0, total - paid)), over: r2(Math.max(0, paid - total)), late: sum(rows.filter(r => r.status === 'late'), r => r.rem), interest: sum(rows, r => r.interest || 0) };
}
/** Faizi kalan taksitlere paylaştırır. mode: equal | prop | last | new */
export function spreadInterest(rows, amount, mode, date) {
  const plan = rows.map(({ id, date, amount, interest }) => ({ id, date, amount, interest: interest || 0 }));
  const open = plan.filter((_, i) => rows[i].rem > 0);
  if (mode === 'new' || !open.length) return { add: { date, amount: r2(amount), interest: r2(amount) }, plan };
  const tot = sum(open, p => p.amount); let left = r2(amount);
  open.forEach((p, i) => { const s = i === open.length - 1 ? left : mode === 'last' ? 0 : r2(mode === 'prop' ? amount * p.amount / tot : amount / open.length); left = r2(left - s); p.amount = r2(p.amount + s); p.interest = r2(p.interest + s); });
  return { plan };
}
/** Her ay `owed[k]` borç doğar, `pays[k]` ödenir; ödenmeyen kısım sonraki aya aylık r% ile devreder. */
export function carryInterest(owed, pays, r) {
  let rest = 0, total = 0; const rows = [];
  for (let k = 0; k < Math.max(owed.length, pays.length); k++) {
    const i = r2(rest * r / 100); total = r2(total + i);
    const due = r2(rest + i + (owed[k] || 0)); rest = r2(due - (pays[k] || 0)); rows.push({ due, interest: i, rest });
  }
  return { rows, total, rest };
}

/* ---------- Varlık ---------- */
export const assetInfo = a => { const v = r2(a.qty * a.price); return { value: v, pl: r2(v - a.cost), plPct: a.cost ? (v - a.cost) / a.cost * 100 : 0 }; };

/* ---------- Bütünleşik hesap ---------- */
export class Calc {
  constructor(S, today, upto) {
    this.S = S; this.today = today; this.cur = ym(today); this.upto = upto || addM(this.cur, 24);
    this.cards = Object.fromEntries(S.cards.map(c => [c.id, cardLedger(S, c, addM(this.upto, 1), today)]));
    this.events = this.build();
    this.accs = Object.fromEntries(S.accounts.map(a => [a.id, this.balance(a)]));
    this.cash = sum(S.accounts, a => this.accs[a.id]);
  }
  build() {
    const { S, today, cur, upto } = this, ev = [], track = S.trackFrom || cur + '-01';
    const add = (e, done) => { e.status = done ? 'done' : e.date < today ? 'late' : 'pending'; e.bm = !done && ym(e.date) < cur ? cur : ym(e.date); if (e.bm <= upto) ev.push(e); };
    for (const f of S.flows) {
      if (f.method === 'card') continue;
      const total = schCount(f);
      for (const o of occurrences(f, upto)) {
        if (!o.done && (o.date < track || (f.trackFrom && o.date < f.trackFrom))) continue;
        add({ src: 'flow', id: f.id, key: o.key, kind: f.loan ? 'loan' : f.kind, dir: f.kind === 'income' ? 1 : -1, name: f.name + (total > 1 && o.n && !f.closed && (f.loan || f.sch.type === 'limited') ? ` ${o.n}/${total}` : ''), cat: f.cat, date: o.date, planned: o.planned, actual: o.done ? o.done.amount : null, acc: o.done ? o.done.acc : f.accId }, !!o.done);
      }
    }
    for (const c of S.cards) for (const r of this.cards[c.id].rows) {
      const name = `${c.bank} ${c.name}`.trim() + ' ödemesi', base = { src: 'card', id: c.id, key: r.m, kind: 'card', dir: -1, name, cat: null };
      r.pays.forEach((p, i) => add({ ...base, pid: p.id, date: p.date, planned: c.planned?.[r.m] == null ? p.amount : i ? 0 : c.planned[r.m], actual: p.amount, acc: p.acc }, true));
      if (r.pend > 0) add({ ...base, date: r.due, planned: r.pend, actual: null, acc: c.accId, est: !r.real && !r.isBase }, false);
      // Vadesi geçmiş ve yapılmamış kart ödemesi nakit tahminine girmez; borç faiziyle sonraki ekstreye devreder.
    }
    for (const d of S.debts) {
      const p = S.people.find(x => x.id === d.personId), dir = d.dir === 'recv' ? 1 : -1, base = { src: 'debt', id: d.id, pid: d.personId, kind: d.dir, dir, name: `${p?.name || '?'}: ${d.desc}` };
      if (d.open?.acc) add({ ...base, key: 'open', kind: 'principal', dir: -dir, date: d.open.date, planned: d.open.amount, actual: d.open.amount, acc: d.open.acc, name: base.name + ' (ilk işlem)' }, true);
      for (const x of d.pays || []) add({ ...base, key: x.id, date: x.date, planned: x.amount, actual: x.amount, acc: x.acc }, true);
      for (const r of debtInfo(d, today).rows) if (r.rem > 0) add({ ...base, key: r.id, date: r.date, planned: r.rem, actual: null }, false);
    }
    for (const m of S.moves) {
      if (m.type === 'transfer') { add({ src: 'move', id: m.id, kind: 'transfer', dir: -1, name: m.note || 'Transfer', date: m.date, planned: m.amount, actual: m.amount, acc: m.from }, true); add({ src: 'move', id: m.id, kind: 'transfer', dir: 1, name: m.note || 'Transfer', date: m.date, planned: m.amount, actual: m.amount, acc: m.to }, true); }
      else add({ src: 'move', id: m.id, kind: m.type, dir: m.amount < 0 ? -1 : 1, name: m.note || 'Hareket', date: m.date, planned: Math.abs(m.amount), actual: Math.abs(m.amount), acc: m.acc }, true);
    }
    return ev.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  }
  /** Gerçekleşmiş hareketlerden hesap bakiyesi; before verilirse o tarihten önceki bakiye. */
  balance(a, before) {
    return r2(+a.opening + sum(this.events.filter(e => e.status === 'done' && e.acc === a.id && e.date >= a.date && (!before || e.date < before)), e => e.dir * e.actual));
  }
  affects(e) { const a = this.S.accounts.find(x => x.id === e.acc); return !!a && e.date >= a.date; }
  month(m) {
    const ev = this.events.filter(e => e.bm === m), g = ks => { const l = ev.filter(e => ks.includes(e.kind)); return { plan: sum(l, e => e.actual ?? e.planned), done: sum(l.filter(e => e.status === 'done'), e => e.actual), orig: sum(l, e => e.planned) }; };
    const income = g(['income']), expense = g(['expense']), loan = g(['loan']), card = g(['card']), recv = g(['recv']), pay = g(['pay']);
    const other = sum(ev.filter(e => ['asset', 'adjust', 'principal'].includes(e.kind) && this.affects(e)), e => e.dir * e.actual);
    const net = l => sum(l, e => e.dir * (e.actual ?? e.planned));
    const doneNet = net(ev.filter(e => e.status === 'done' && this.affects(e))), pendNet = net(ev.filter(e => e.status !== 'done'));
    let open;
    if (m <= this.cur) open = sum(this.S.accounts, a => this.balance(a, m + '-01'));
    else open = this.month(addM(m, -1)).close;
    const outPlan = r2(expense.plan + loan.plan + card.plan + pay.plan), inPlan = r2(income.plan + recv.plan);
    return { m, ev, income, expense, loan, card, recv, pay, other, open, inPlan, outPlan, inDone: r2(income.done + recv.done), outDone: r2(expense.done + loan.done + card.done + pay.done), close: r2(open + doneNet + pendNet), now: r2(open + doneNet) };
  }
  /** Ayın ödeme tablosu: kartlar son ödeme ayına göre, giderler tarihine göre. Ödeme = yapılan, yapılmadıysa planlanan; kalan = borç − ödeme. */
  planOf(m) {
    const row = (x, debt, pay, done) => ({ ...x, debt: r2(debt), pay: r2(pay), left: r2(Math.max(0, debt - pay)), done });
    const cards = this.S.cards.flatMap(c => { const r = this.cards[c.id].rows.find(r => ym(r.due) === m); if (!r || (r.bal <= 0 && !r.actual)) return [];
      return [row({ c, r }, r.bal, r.past ? r.paid : r.actual + r.pend, r.past || (r.actual > 0 && r.pend <= 0))]; });
    const exp = this.events.filter(e => e.bm === m && e.dir < 0 && ['expense', 'loan', 'pay'].includes(e.kind)).map(e => row({ e }, e.planned, e.actual ?? e.planned, e.status === 'done'));
    const tot = l => ({ debt: r2(sum(l, x => x.debt)), pay: r2(sum(l, x => x.pay)), left: r2(sum(l, x => x.left)) });
    return { cards, exp, card: tot(cards), expense: tot(exp), all: tot([...cards, ...exp]) };
  }
  forecast(n, from = this.cur) { this._f ||= {}; const out = []; const orig = this.month.bind(this); // zinciri tek geçişte hesapla
    const memo = {}; this.month = m => memo[m] ||= orig(m);
    for (let i = 0, m = from; i < n; i++, m = addM(m, 1)) out.push(this.month(m));
    delete this.month; return out; }
  /** Harcama analizi: kart harcamaları ait oldukları ekstre ayında sayılır. all: toplamdan çıkarılanlar da (off) gelir. */
  spending(m, all) {
    const { S } = this, out = [];
    for (const e of this.events) if ((e.kind === 'expense' || e.kind === 'loan') && e.bm === m) out.push({ cat: e.cat, amount: e.actual ?? e.planned, name: e.name, src: 'Nakit', date: e.date, plan: e.status !== 'done', ref: ['ev', e.src, e.id, e.key, e.status] });
    for (const c of S.cards) {
      const r = this.cards[c.id].by[m], T = r?.total, nm = `${c.bank} ${c.name}`.trim(), add = (kind, x, e) => { const at = place(e, T, m, kind); out.push({ card: c.id, off: at !== 'add', ref: ['item', kind, e.id, c.id, m], ...x }); };
      for (const e of S.spends) if (e.cardId === c.id && stmtMonth(c, e.date) === m) add('spend', { cat: e.cat, amount: e.amount, name: e.desc, src: 'Kart', date: e.date }, e);
      for (const f of S.flows) if (f.kind === 'expense' && f.method === 'card' && f.cardId === c.id) for (const o of occurrences(f, addM(m, 1))) if (o.date >= (f.trackFrom || '') && stmtMonth(c, o.date) === m) add('flow', { cat: f.cat, amount: o.planned, name: f.name, src: 'Kart', date: o.date }, f);
      for (const i of S.insts) if (i.cardId === c.id) for (const p of instPlan(i, c)) if (p.m === m) add('inst', { cat: i.cat, amount: p.amount, name: `${i.desc} ${p.n}/${i.plan?.length || i.count}`, src: 'Taksit', date: cutDate(c, m) }, i);
      if (!r) continue;
      const u0 = r.real && r.detailless ? 0 : r2((r.unbilled0 || 0) - sum(r.entries.filter(e => e.date < c.base.date), e => e.amount));
      if (u0 > 0 && !T?.prev) out.push({ cat: 'detaysiz', amount: u0, name: 'Diğer', note: 'Kart eklenirken yazdığın tutar', src: 'Kart', date: c.base.date, card: c.id, ref: ['total', c.id, m] });
      if (r.detailless > 0) out.push({ cat: 'detaysiz', amount: r.detailless, name: `${nm} diğer`, note: S.cards.find(x => x.id === c.id).real?.[m]?.spend != null ? 'Ekstrede olup listede yazmayanlar' : 'Toplamı güncellerken yazdığın tutar', src: 'Kart', date: r.cut, card: c.id, ref: ['item', 'rest', '', c.id, m] });
      if (r.interest + r.tax > 0) out.push({ cat: 'faiz', amount: r2(r.interest + r.tax), name: `${nm} faiz ve vergi`, src: 'Faiz', date: r.cut, card: c.id, ref: ['why', c.id, m], est: !r.real });
    }
    return all ? out : out.filter(x => !x.off);
  }
  byCat(m) { const t = {}; for (const x of this.spending(m)) t[x.cat || 'diger'] = r2((t[x.cat || 'diger'] || 0) + x.amount); return t; }
  budgets(m) { const t = this.byCat(m); return this.S.cats.filter(c => c.limit > 0).map(c => ({ c, used: t[c.id] || 0, limit: c.limit, pct: (t[c.id] || 0) / c.limit * 100 })); }
  totals() {
    const { S, today } = this, di = S.debts.map(d => ({ d, i: debtInfo(d, today) }));
    const recv = sum(di.filter(x => x.d.dir === 'recv'), x => x.i.rem), pay = sum(di.filter(x => x.d.dir === 'pay'), x => x.i.rem);
    const cardDebt = sum(S.cards, c => this.cards[c.id].debt), future = sum(S.cards, c => this.cards[c.id].future);
    const loans = sum(S.flows.filter(f => f.loan), f => loanInfo(f, today).rem), assets = sum(S.assets, a => assetInfo(a).value);
    const savings = r2(assets + sum(S.accounts.filter(a => a.savings), a => this.accs[a.id])), debt = r2(cardDebt + future + loans + pay);
    return { recv, pay, cardDebt, future, loans, assets, savings, debt, cash: this.cash, net: r2(this.cash + assets + recv - debt) };
  }
  alerts() {
    const { S, today } = this, out = [], days = S.settings.remindDays ?? 3, M = this.month(this.cur);
    for (const c of S.cards) { const L = this.cards[c.id], r = L.last, nm = `${c.bank} ${c.name}`.trim();
      if (r.missed > 0.5 && r.minShort > 0.5) out.push({ lv: 'bad', t: `${nm}: asgari ödeme gecikti`, amt: r.minShort, go: `kart/${c.id}`, a: ['payCard', c.id, r.m] });
      else if (r.missed > 0.5 && r.actual === 0) out.push({ lv: 'warn', t: `${nm}: planlanan ödeme kaydedilmedi`, amt: r.missed, go: `kart/${c.id}`, a: ['payCard', c.id, r.m] });
      if (!r.past && r.paid + 0.5 < r.min) out.push({ lv: 'warn', t: `${nm}: plan asgari tutarın altında`, amt: r.min, go: `kart/${c.id}` });
      if (c.limit > 0 && L.debt + L.future > c.limit) out.push({ lv: 'warn', t: `${nm}: limit aşılıyor`, amt: r2(L.debt + L.future - c.limit), go: `kart/${c.id}` });
    }
    for (const e of this.events) if (e.status !== 'done' && e.dir < 0) { const n = diffDays(today, e.date); if (n < 0) out.push({ lv: 'bad', t: `${e.name} gecikti`, amt: e.planned, date: e.date, e }); else if (n <= days) out.push({ lv: 'info', t: `${e.name}: ${n ? n + ' gün kaldı' : 'bugün'}`, amt: e.planned, date: e.date, e }); }
    for (const e of this.events) if (e.status === 'late' && e.dir > 0) out.push({ lv: 'warn', t: `${e.name} henüz gelmedi`, amt: e.planned, date: e.date, e });
    for (const b of this.budgets(this.cur)) if (b.pct >= 100) out.push({ lv: 'bad', t: `${b.c.name} bütçesi aşıldı`, amt: r2(b.used - b.limit), go: 'butce' }); else if (b.pct >= 85) out.push({ lv: 'warn', t: `${b.c.name} bütçesinin ${Math.round(b.pct)}%'i doldu`, amt: b.used, go: 'butce' });
    // ay içinde gün gün bakiye
    let bal = this.cash, low = null; for (const e of this.events.filter(e => e.status !== 'done' && e.bm === this.cur)) { bal = r2(bal + e.dir * e.planned); if (bal < 0 && !low) low = e; }
    if (low && S.accounts.length) out.push({ lv: 'bad', t: `Bakiye yetersiz kalabilir (${low.name})`, amt: M.close, date: low.date < today ? today : low.date, go: 'plan' });
    else if (S.accounts.length) { const neg = this.forecast(6).find(x => x.close < 0); if (neg) out.push({ lv: 'warn', t: `${neg.m} ayında bakiye eksiye düşüyor`, m: neg.m, amt: neg.close, go: `ay/${neg.m}` }); }
    return out;
  }
}

/* ---------- Simülasyon ---------- */
/** Senaryoyu kopya üzerinde uygular; asıl veriye dokunmaz. */
export function applyScenario(S0, sc, today) {
  const S = clone(S0), cur = ym(today); S._loans = loanPVs(S0, today);
  for (const c of S.cards) {
    const st = sc.cards?.[c.id]; if (!st) continue;
    if (st.spend != null) for (const i of S.insts) if (i.cardId === c.id) delete i.out;
    if (st.spend != null) for (let m = cur, k = 0; k < 62; k++, m = addM(m, 1)) if (cutDate(c, m) > today && m > c.base.m) (c.totals ||= {})[m] = { amount: +st.spend, prev: true, inst: false };
    if (st.rate > 0) Object.assign(c, { rateMode: 'manual', rate: +st.rate, lateRate: r2(+st.rate + .3) });
    if (st.mode === 'plan') continue;
    const from = st.from && st.from > cur ? st.from : '0000-00';
    if (st.mode !== 'custom') for (const m of Object.keys(c.plan || {})) if (m >= from && dueDate(c, m) >= today) delete c.plan[m];
    if (st.mode === 'min' || st.mode === 'full') c.def = { mode: st.mode };
    if (st.mode === 'fixed') c.def = { mode: 'fixed', value: st.value };
    if (st.mode === 'custom') for (const i of st.items || []) (c.plan ||= {})[i.m] = +i.amount;
    if (st.mode === 'close') { c.def = { mode: 'min' }; c.plan ||= {}; for (let m = st.from || cur, k = 0; k < 130; k++, m = addM(m, 1)) c.plan[m] = 'full'; }
  }
  (sc.items || []).forEach((x, i) => {
    const id = 'sim' + i;
    if (x.type === 'spend') x.cardId ? S.spends.push({ id, cardId: x.cardId, date: x.date, amount: +x.amount, desc: x.desc, cat: 'diger', mode: 'add' })
      : S.flows.push({ id, kind: 'expense', name: x.desc, cat: 'diger', amount: +x.amount, sch: { type: 'once', start: x.date }, method: 'account', occ: {} });
    if (x.type === 'inst') S.insts.push({ id, cardId: x.cardId, date: x.date, desc: x.desc, cat: 'diger', total: +x.amount, count: +x.count });
    if (x.type === 'income' || x.type === 'expense') S.flows.push({ id, kind: x.type, name: x.desc, cat: 'diger', amount: +x.amount, sch: x.count > 0 ? { type: 'limited', start: x.date, count: +x.count, every: 1 } : { type: 'monthly', start: x.date, every: 1 }, method: 'account', occ: {} });
    if (x.type === 'pctIncome' || x.type === 'pctExpense') for (const f of S.flows) {
      if (f.loan || (f.kind === 'income') !== (x.type === 'pctIncome')) continue; const k = 1 + x.amount / 100;
      if (f.sch.type === 'custom') f.sch.items.forEach(it => { if (it.date >= x.date) it.amount = r2(it.amount * k); });
      else { let a = f.amount; for (const s of f.steps || []) if (s.from <= x.date) a = s.amount; f.steps = [...(f.steps || []).filter(s => s.from < x.date), { from: x.date, amount: r2(a * k) }, ...(f.steps || []).filter(s => s.from > x.date).map(s => ({ ...s, amount: r2(s.amount * k) }))]; }
    }
    if (x.type === 'stop') { const f = S.flows.find(f => f.id === x.flowId); if (f) f.sch.type === 'custom' ? f.sch.items = f.sch.items.filter(i => i.date < x.date) : skipFrom(f, x.date); }
    if (x.type === 'loanClose') { const f = S.flows.find(f => f.id === x.flowId); if (f) { const amt = x.amount > 0 ? +x.amount : payoffAt(f, x.date); skipFrom(f, x.date); S.flows.push({ id, kind: 'expense', name: f.name + ' erken kapama', cat: f.cat, amount: amt, sch: { type: 'once', start: x.date }, method: 'account', occ: {}, simClose: f.id }); } }
  });
  return S;
}
function skipFrom(f, date) { f.occ ||= {}; for (const o of occurrences(f, '2100-12')) if (!o.done && o.date >= date) (f.occ[o.key] ||= {}).skip = true; }
/** Belirli tarihte tahmini erken kapama tutarı: o tarihten sonraki taksitlerin bugünkü değeri. */
export function payoffAt(f, date) {
  const all = occurrences(f, '9999-12'), left = all.filter(o => !o.done && o.date >= date), r = f.loan?.principal ? impliedRate(+f.loan.principal, f.amount, all.length) : 0;
  return r2(left.reduce((t, o) => t + o.planned / (1 + r) ** (Math.max(0, diffDays(date, o.date)) / 30.4375), 0));
}
export function simulate(S, today, horizon = 24) {
  const cur = ym(today), k = new Calc(S, today, addM(cur, horizon)), F = k.forecast(horizon), months = F.map(x => x.m), end = months.at(-1);
  const cards = S.cards.map(c => ({ c, L: k.cards[c.id] }));
  const cardInt = sum(cards, x => sum(x.L.rows.filter(r => r.m > x.L.last.m && r.m <= end), r => r.interest + r.tax));
  // Kredi faizi, kredinin sonuna kadar: ödenecekler − bugünkü değer (bugünkü değer senaryodan önce hesaplanır)
  const loans = S.flows.filter(f => f.loan), pvs = S._loans || loanPVs(S, today); let loanInt = 0;
  for (const f of loans) { const o = pvs[f.id]; if (!o?.rate) continue; const cl = S.flows.find(x => x.simClose === f.id); loanInt += Math.max(0, sum(openOccs(f), x => x.planned) + (cl?.amount || 0) - o.pv); }
  const debtLeft = m => sum(cards, ({ c, L }) => { const r = L.rows.filter(r => ym(r.due) <= m && r.m > (L.rows[0].m) || r === L.last).at(-1); return Math.max(0, r.rest) + sum(S.insts.filter(i => i.cardId === c.id), i => sum(instPlan(i, c).filter(p => p.m > r.m), p => p.amount)); })
    + sum(k.events.filter(e => (e.kind === 'loan') && e.status !== 'done' && e.bm > m), e => e.planned) + sum(loans, f => sum(openOccs(f).filter(o => ym(o.date) > addM(cur, horizon)), o => o.planned))
    + sum(S.debts.filter(d => d.dir === 'pay'), d => sum(debtInfo(d, today).rows.filter(r => r.rem > 0 && ym(r.date) > m && ym(r.date) > cur), r => r.rem));
  const debt = months.map(m => r2(debtLeft(m)));
  let ei = -1; for (let i = debt.length - 1; i >= 0 && debt[i] <= 1; i--) ei = i;
  return { months, close: F.map(x => x.close), F, debt, interest: r2(cardInt + loanInt), cardInt, loanInt: r2(loanInt), paid: sum(F, x => x.card.plan + x.loan.plan + x.pay.plan) + sum(S.flows.filter(f => f.simClose), f => f.amount), end: ei < 0 ? null : months[ei], endDebt: debt.at(-1), min: Math.min(...F.map(x => x.close)), last: F.at(-1).close };
}
export const loanPVs = (S, today) => Object.fromEntries(S.flows.filter(f => f.loan).map(f => { const i = loanInfo(f, today); return [f.id, { pv: i.payoff, rate: i.rate }]; }));

/* ---------- Hatırlatma tarihleri ---------- */
export const upcoming = (k, n = 90) => k.events.filter(e => e.status !== 'done' && e.dir < 0 && diffDays(k.today, e.date) >= 0 && diffDays(k.today, e.date) <= n);
