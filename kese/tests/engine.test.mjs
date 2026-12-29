// Sentetik (uydurma) verilerle hesaplama testleri: node --test tests/engine.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict';
import * as E from '../js/engine.js'; import * as U from '../js/util.js'; import { emptyState, seal, open, migrate } from '../js/store.js';
const T = '2027-01-10';
const st = o => ({ ...emptyState(T), trackFrom: '2027-01-01', ...o });
const card = o => ({ id: 'k', bank: 'B', name: 'K', limit: 100000, cutDay: 5, dueDay: 15, minRate: 20, rateMode: 'manual', rate: 4, lateRate: 5, kkdf: 0, bsmv: 0, dayCount: false, base: { m: '2027-01', date: '2027-01-06', stmt: 10000, cur: 10000 }, def: { mode: 'full' }, plan: {}, pays: [], totals: {}, real: {}, ...o });
const acc = { id: 'a', name: 'A', type: 'bank', opening: 50000, date: '2027-01-01' };

test('sayı ve tarih', () => { assert.equal(U.parseNum('1.234,56'), 1234.56); assert.equal(U.parseNum('1.234'), 1234); assert.equal(U.parseNum('12.5'), 12.5); assert.ok(Number.isNaN(U.parseNum('12a'))); assert.equal(U.addMonthsToDate('2027-01-31', 1), '2027-02-28'); assert.equal(U.addM('2027-01', -1), '2026-12'); assert.equal(U.diffDays('2027-02-28', '2027-03-01'), 1); });
test('kart: asgari ödeme devri, faiz ve vergi', () => {
  const L = E.cardLedger(st(), card({ def: { mode: 'min' }, kkdf: 15, bsmv: 15 }), '2027-03', T), f = L.by['2027-02'];
  assert.equal(L.by['2027-01'].min, 2000); assert.equal(f.carry, 8000); assert.equal(f.interest, 320); assert.equal(f.tax, 96); assert.equal(f.bal, 8416);
});
test('kart: günlük faiz kesimden kesime, asgari altı kısım gecikme faizi', () => {
  const c = card({ dayCount: true, plan: { '2027-01': 1000 } }), r = E.cardLedger(st(), c, '2027-02', T).by['2027-02'];
  // 5–15 Oca: 9000×%4/30×10; 15 Oca–5 Şub: (8000×%4+1000×%5)/30×21
  assert.equal(r.interest, U.r2(120 + 370 / 30 * 21));
});
test('kart: tam ödemede faiz yok; ödeme değişince sonraki aylar güncellenir', () => {
  const a = E.cardLedger(st(), card(), '2027-06', T), b = E.cardLedger(st(), card({ plan: { '2027-01': 5000 } }), '2027-06', T);
  assert.equal(a.by['2027-02'].bal, 0); assert.equal(b.by['2027-02'].bal, 5200); assert.equal(b.by['2027-02'].rest, 0);
});
test('harcama: toplamın içinde / toplama ekle çift saymaz', () => {
  const sp = [{ id: 1, cardId: 'k', date: '2027-01-08', amount: 300, desc: 'x', cat: 'market', mode: 'in' }, { id: 2, cardId: 'k', date: '2027-01-09', amount: 200, desc: 'y', cat: 'market', mode: 'add' }];
  const S = st({ spends: sp, cards: [card({ totals: { '2027-02': { amount: 1000, prev: true } } })] }), r = E.cardLedger(S, S.cards[0], '2027-02', T).by['2027-02'];
  assert.equal(r.spend, 1200); assert.equal(r.detailless, 1000);
  assert.equal(E.cardLedger(S, card(), '2027-02', T).by['2027-02'].spend, 500);
  const k = new E.Calc(S, T); assert.equal(U.sum([...k.spending('2027-01'), ...k.spending('2027-02')].filter(x => x.src === 'Kart'), x => x.amount), 1200);
});
test('başlangıçtaki dönem içi borç ve eski harcama iki kez sayılmaz', () => {
  const S = st({ spends: [{ id: 1, cardId: 'k', date: '2027-01-05', amount: 99, mode: 'add' }, { id: 3, cardId: 'k', date: '2027-01-07', amount: 50, mode: 'add' }] }), c = card({ base: { m: '2027-01', date: '2027-01-07', stmt: 10000, cur: 10400 } });
  const L = E.cardLedger(S, c, '2027-02', T); assert.equal(L.by['2027-02'].spend, 450); assert.equal(L.debt, 10450);
});
test('toplama dahil taksit toplam borçta iki kez sayılmaz', () => {
  const S = st({ insts: [{ id: 'i', cardId: 'k', desc: 'x', total: 300, count: 3, date: '2027-01-08' }] }), f = inst => E.cardLedger(S, card({ totals: { '2027-02': { amount: 1000, prev: true, inst } } }), '2027-06', T);
  assert.equal(f(true).all, 11200); assert.equal(f(false).all, 11300);
});
test('gerçek ekstre tahminin yerine geçer, tahmin saklanır', () => {
  const r = E.cardLedger(st(), card({ def: { mode: 'min' }, real: { '2027-02': { bal: 8500, min: 1700, interest: 350, tax: 105 } } }), '2027-03', T);
  assert.equal(r.by['2027-02'].est, 8320); assert.equal(r.by['2027-02'].bal, 8500); assert.equal(r.by['2027-02'].min, 1700); assert.equal(r.by['2027-03'].carry, 6800);
});
test('taksit dağıtımı kuruş kaybetmez', () => {
  const p = E.instPlan({ date: '2027-01-20', total: 1000, count: 3 }, card()); assert.deepEqual(p.map(x => x.m), ['2027-02', '2027-03', '2027-04']); assert.equal(U.sum(p, x => x.amount), 1000);
});
test('nakit akışı: kart harcaması değil kart ödemesi düşer; transfer nötr', () => {
  const S = st({ accounts: [acc, { ...acc, id: 'b', opening: 0 }], cards: [card({ accId: 'a' })], spends: [{ id: 1, cardId: 'k', date: '2027-01-08', amount: 700, mode: 'add' }], moves: [{ id: 'm', type: 'transfer', date: '2027-01-05', from: 'a', to: 'b', amount: 900 }] });
  const k = new E.Calc(S, T), j = k.month('2027-01'), f = k.month('2027-02');
  assert.equal(k.cash, 50000); assert.equal(k.accs.a, 49100); assert.equal(j.outPlan, 10000); assert.equal(j.close, -10000); assert.equal(f.outPlan, 700); assert.equal(f.close, -700);
});
test('planlanan/gerçekleşen ve tutar değişikliği geçmişi bozmaz', () => {
  const S = st({ accounts: [acc], flows: [{ id: 'f', kind: 'income', name: 'Maaş', amount: 1000, method: 'account', accId: 'a', sch: { type: 'monthly', start: '2027-01-05', every: 1 }, steps: [{ from: '2027-03-01', amount: 1500 }], occ: { '2027-01-05': { done: { date: '2027-01-06', amount: 1100, planned: 1000, acc: 'a' } } } }] });
  const k = new E.Calc(S, T); assert.equal(k.month('2027-01').income.orig, 1000); assert.equal(k.month('2027-01').income.done, 1100); assert.equal(k.cash, 51100); assert.equal(k.month('2027-03').close, 1500);
});
test('geciken ödeme cari aya taşınır', () => {
  const S = st({ trackFrom: '2026-12-01', accounts: [acc], flows: [{ id: 'f', kind: 'expense', name: 'x', amount: 100, method: 'account', sch: { type: 'once', start: '2026-12-20' }, occ: {} }] });
  assert.equal(new E.Calc(S, T).month('2027-01').close, -100);
});
test('kişi borcu: özel plan, kısmi ödeme, gecikme, faiz paylaşımı', () => {
  const d = { plan: [['a', '2027-01-01', 3000], ['b', '2027-02-01', 4000], ['c', '2027-03-01', 5000]].map(([id, date, amount]) => ({ id, date, amount })), pays: [{ amount: 1000 }] };
  const i = E.debtInfo(d, T); assert.deepEqual([i.total, i.paid, i.rem, i.late], [12000, 1000, 11000, 2000]);
  const s = E.spreadInterest(i.rows, 100, 'equal').plan; assert.equal(U.sum(s, x => x.amount), 12100); assert.equal(U.sum(s, x => x.interest), 100);
  assert.equal(E.carryInterest([1000], [500, 0], 10).rest, 550);
});
test('oran tahmini', () => {
const x = E.solveRates({ prev: 30000, paid: 10000, interest: 850, tax: 255, bal: 26000, min: 7800, d1: 10, d2: 20 }); assert.deepEqual([x.rate, x.lateRate, x.lateEst, x.taxRate, x.minRate], [4.25, 4.55, true, 30, 30]);
  // Asgarinin ödenmediği ay: motorun ürettiği faizden oranlar geri bulunur (15.000 borç, asgari 6.000, ödenen 2.000)
  const cut = '2027-01-05', due = '2027-01-15', next = '2027-02-05', d1 = 10, d2 = 21, B = 13000, sh = 4000, a = B * 4 / 3000 * d1 + (B - sh) * 4 / 3000 * d2, l = sh * 4.6 / 3000 * d2;
  assert.equal(E.accrue({ bal: 15000, min: 6000, pays: [{ date: due, amount: 2000 }], cut, due, next, r: 4, late: 4.6 }), U.r2(a + l));
  const y = E.solveRates({ prev: 15000, paid: 2000, prevMin: 6000, interest: a, late: l, d1, d2 }); assert.deepEqual([y.rate, y.lateRate, y.lateEst], [4, 4.6, false]);
  const r = E.impliedRate(1000, 100, 12); assert.ok(Math.abs(100 * (1 - (1 + r) ** -12) / r - 1000) < 1e-6);
});
test('TCMB dilimi ayın tarifesine göre seçilir', () => { const S = st(), c = card({ rateMode: 'tcmb' }); assert.equal(E.rateFor(S, c, '2026-12', 35000).r, 3.58); assert.equal(E.rateFor(S, c, '2027-01', 35000).r, 3.08); });
test('senaryo asıl veriyi değiştirmez; asgari ödeme daha çok faiz doğurur', () => {
  const S = st({ accounts: [acc], cards: [card()], flows: [{ id: 'l', kind: 'expense', name: 'Kredi', loan: { principal: 10000 }, amount: 1000, method: 'account', trackFrom: '2027-01-01', sch: { type: 'limited', start: '2027-01-20', count: 12, every: 1 }, occ: {} }] }), b4 = JSON.stringify(S);
  const run = sc => E.simulate(E.applyScenario(S, sc, T), T, 24), a = run({}), m = run({ cards: { k: { mode: 'min' } } }), c = run({ items: [{ type: 'loanClose', flowId: 'l', date: '2027-03-01' }] });
  assert.equal(JSON.stringify(S), b4); assert.ok(m.interest > a.interest); assert.equal(m.end === null || m.end > a.end, true); assert.ok(c.loanInt < a.loanInt && c.loanInt > 0); assert.equal(c.end, '2027-02'); assert.equal(a.end, '2027-12');
});
test('ayın 31i kısa aylarda son güne iner, sonra 31e döner', () => { assert.deepEqual(E.occurrences({ amount: 1, sch: { type: 'monthly', start: '2027-02-28', day: 31, every: 1 } }, '2027-04').map(o => o.date), ['2027-02-28', '2027-03-31', '2027-04-30']); });
test('gelir türleri: kullanılmayan burs kalkar, kullanılan korunur', () => {
  const old = [{ id: 'burs', name: 'Burs', type: 'income' }, { id: 'maas', name: 'Maaş', type: 'income' }], ids = f => migrate({ v: 2, cats: [...old], flows: f }).cats.filter(c => c.type === 'income').map(c => c.id);
  assert.deepEqual(ids([]), ['maas', 'prim', 'kirag', 'ekgelir', 'digerg']); assert.ok(ids([{ cat: 'burs' }]).includes('burs'));
});
test('şifreli kasa: doğru PIN açar, yanlış PIN açmaz, düz metin sızmaz', async () => {
  const S = st({ people: [{ id: 'p', name: 'GizliIsim' }] }), v = await seal(S, 'sifre-1234', 1000);
  assert.ok(!JSON.stringify(v).includes('GizliIsim')); assert.equal((await open(v, 'sifre-1234')).people[0].name, 'GizliIsim'); await assert.rejects(open(v, '0000'));
  assert.equal(migrate({ v: 1, cards: [] }).settings.theme, 'auto');
});
test('Yazılan toplam kesindir; kayıt toplama eklenir, çıkarılır', () => {
  const S = o => st({ spends: [{ id: 'a', cardId: 'k', date: '2027-01-10', amount: 100, desc: 'x', cat: 'diger', ...o }], insts: [{ id: 'i', cardId: 'k', desc: 't', total: 300, count: 3, date: '2027-01-08', out: { '2027-02': true } }], cards: [card({ totals: { '2027-02': { amount: 1000, prev: true, inst: false } } })] });
  const g = o => { const s = S(o), r = E.cardLedger(s, s.cards[0], '2027-04', T).by['2027-02'], k = new E.Calc(s, T); const v = r.spend + r.instAdded; assert.equal(U.sum(k.spending('2027-02').filter(x => x.src !== 'Faiz' && x.card), x => x.amount), v); return v; };
  assert.equal(g({ mode: 'in' }), 1000); assert.equal(g({ mode: 'add' }), 1100); assert.equal(g({ off: true }), 1000);
});
test('Diğer = güncellenirken yazılan toplam; dahil edip çıkarmak onu değiştirmez', () => {
  const run = (amount, out, T0 = true) => { const s = st({ insts: [1, 2, 3].map(n => ({ id: 'i' + n, cardId: 'k', desc: 't', total: 9990, count: 3, date: '2027-01-08', first: '2027-02', out: { '2027-02': out } })), cards: [card({ base: { m: '2027-01', date: '2027-01-06', stmt: 10000, cur: 70691.33 }, totals: T0 ? { '2027-02': { amount, prev: true, inst: true } } : {} })] }), k = new E.Calc(s, T), r = k.cards.k.by['2027-02'], L = k.spending('2027-02').filter(x => x.card && x.src !== 'Faiz');
    return [U.r2(r.spend + r.instAdded), U.r2(U.sum(L, x => x.amount)), L.filter(x => x.cat === 'detaysiz').map(x => x.amount)]; };
  assert.deepEqual(run(50701.33, false), [60691.33, 60691.33, [50701.33]]); assert.deepEqual(run(60691.33, true), [60691.33, 60691.33, [60691.33]]); assert.deepEqual(run(5000, true), [5000, 5000, [5000]]);
});
test('Ödeme tablosu: kalan = borç − ödeme, kart ve gider toplamları', () => {
  const s = st({ cards: [card({ base: { m: '2027-01', date: '2027-01-06', stmt: 10000, cur: 10000 }, plan: { '2027-01': 4000 } })] }), k = new E.Calc(s, T), m = k.cards.k.rows[0].due.slice(0, 7), p = k.planOf(m);
  assert.deepEqual([p.card.debt, p.card.pay, p.card.left], [10000, 4000, 6000]); assert.equal(p.all.debt, U.r2(p.card.debt + p.expense.debt));
});
test('Kalan para sonraki aya eklenmez; erken yapılan kart ödemesi son ödeme ayında düşer', () => {
  const s = st({ accounts: [acc], flows: [{ id: 'g', kind: 'income', name: 'Maaş', amount: 53200, method: 'account', accId: 'a', sch: { type: 'monthly', start: '2027-01-05', every: 1 }, steps: [], occ: {} }], cards: [card({ base: { m: '2027-01', date: '2027-01-06', stmt: 33000, cur: 33000 }, dueDay: 2, pays: [{ id: 'p', m: '2027-01', date: '2027-01-08', amount: 33000, acc: 'a' }] })] });
  const k = new E.Calc(s, T), d = k.cards.k.rows[0].due.slice(0, 7), f = k.forecast(6);
  for (const x of f) assert.equal(x.close, x.m === d ? 20200 : 53200); assert.equal(k.cash, 17000);
});
test('Yasal sınırı çok aşan kart oranı hesaba girmez', () => {
  const tiers = [{ from: '2026-12', t1: 40000, t2: 200000, r: [3.08, 3.58, 4.08], late: [3.38, 3.88, 4.38] }], f = rate => E.rateFor({ settings: { tiers } }, { rateMode: 'manual', rate, lateRate: rate + .3 }, '2027-01', 53000);
  assert.equal(f(4.25).r, 4.25); assert.deepEqual(f(7.5), { r: 3.58, late: 3.88, bad: 7.5 });
});
