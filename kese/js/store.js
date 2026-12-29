// Şifreli yerel depolama: PIN → PBKDF2 → AES-GCM. Veri anahtarı rastgeledir, PIN değişince yalnızca o yeniden sarılır.
import { ym, todayISO } from './util.js';
export const VERSION = 4, ITER = 600000;
const te = new TextEncoder(), td = new TextDecoder();
export const b64 = b => { const u = new Uint8Array(b); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
export const ub = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const rnd = n => crypto.getRandomValues(new Uint8Array(n));
async function kek(pin, salt, iter) {
  const k = await crypto.subtle.importKey('raw', te.encode(pin.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
const enc = async (key, bytes) => { const iv = rnd(12); return { iv: b64(iv), ct: b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes)) }; };
const dec = (key, o) => crypto.subtle.decrypt({ name: 'AES-GCM', iv: ub(o.iv) }, key, ub(o.ct));
/** Yedek dosyası biçimi (parola ile). */
export async function seal(state, pass, iter = ITER) { const salt = rnd(16); return { app: 'kese', fmt: 1, at: new Date().toISOString(), iter, salt: b64(salt), ...(await enc(await kek(pass, salt, iter), te.encode(JSON.stringify(state)))) }; }
export async function open(o, pass) {
  if (o?.app !== 'kese' || o.fmt !== 1 || !(o.iter > 0 && o.iter <= 5e6)) throw new Error('Bu bir Kese dosyası değil.');
  let raw; try { raw = await dec(await kek(pass, ub(o.salt), o.iter), o); } catch { throw new Error('Parola yanlış veya dosya bozuk.'); }
  return migrate(JSON.parse(td.decode(raw)));
}

export const DEFAULT_CATS = [
  ['maas', 'Maaş', 'income', '#0aac23'], ['prim', 'Prim', 'income', '#6a4ce2'], ['kirag', 'Kira geliri', 'income', '#338ced'], ['ekgelir', 'Ek gelir', 'income', '#00a888'], ['digerg', 'Diğer', 'income', '#808a94'],
  ['kira', 'Kira', 'expense', '#257de0'], ['fatura', 'Faturalar', 'expense', '#f47230'], ['abonelik', 'Abonelikler', 'expense', '#6a4ce2'], ['market', 'Market', 'expense', '#008a17'], ['yemek', 'Yeme içme', 'expense', '#f2a600'], ['ulasim', 'Ulaşım', 'expense', '#00b894'], ['saglik', 'Sağlık', 'expense', '#ec4647'], ['spor', 'Spor', 'expense', '#ee7fac'], ['giyim', 'Giyim', 'expense', '#9887ef'], ['kredi', 'Kredi', 'expense', '#0f4a96'], ['diger', 'Diğer', 'expense', '#808a94'],
  ['faiz', 'Faiz ve vergi', 'system', '#dc3c3d'], ['detaysiz', 'Detaysız kart harcaması', 'system', '#9aa5ae'],
].map(([id, name, type, color]) => ({ id, name, type, color, limit: 0 }));
export const HOME = [['odeme', 'Ödemeler'], ['gelir', 'Gelirler'], ['uyari', 'Uyarılar'], ['serit', 'Gelecek aylar'], ['varlik', 'Varlık ve borç'], ['grafik', 'Grafik'], ['kartlar', 'Kartlar'], ['butce', 'Bütçe'], ['hedef', 'Hedefler']];
const homeDef = () => HOME.map(([id]) => ({ id, on: id === 'odeme' || id === 'gelir' }));
export const NAV = [['ozet', 'Özet'], ['plan', 'Ödeme planı'], ['harcama', 'Harcamalar'], ['kartlar', 'Kartlar'], ['islemler', 'Gelir / Gider'], ['kisiler', 'Alacak / Verecek'], ['varliklar', 'Hesap ve birikim'], ['butce', 'Bütçe'], ['simulasyon', 'Simülasyon'], ['raporlar', 'Raporlar']];
// TCMB azami oranları (aylık %). Ayarlar'dan düzenlenir; yeni ay için satır eklenir.
export const TIERS = [{ from: '2026-12', t1: 30000, t2: 180000, r: [3.08, 3.58, 4.08], late: [3.38, 3.88, 4.38] }, { from: '2027-01', t1: 40000, t2: 200000, r: [3.08, 3.58, 4.08], late: [3.38, 3.88, 4.38] }];
export const emptyState = (today = todayISO()) => ({
  v: VERSION, trackFrom: ym(today) + '-01',
  settings: { theme: 'auto', accent: '', horizon: 12, remindDays: 3, notify: false, autoLock: 2, hide: false, lastBackup: null, home: homeDef(), nav: NAV.map(x => x[0]), tiers: TIERS },
  cats: DEFAULT_CATS, accounts: [{ id: 'ana', name: 'Hesabım', type: 'bank', opening: 0, date: ym(today) + '-01' }], moves: [], flows: [], cards: [], spends: [], insts: [], people: [], debts: [], assets: [], goals: [], scenarios: [],
});
/** Eski sürüm verisini yeni şemaya taşır; bilinmeyen alanlara dokunmaz. */
export function migrate(s) {
  if (!s || typeof s !== 'object') throw new Error('Veri okunamadı.');
  if (s.v > VERSION) throw new Error('Bu veri daha yeni bir sürümle oluşturulmuş. Önce uygulamayı güncelleyin.');
  const e = JSON.parse(JSON.stringify(emptyState())), out = { ...e, ...s, settings: { ...e.settings, ...s.settings }, v: VERSION };
  if (!(s.v >= 2)) { out.settings.home = e.settings.home; out.settings.nav = e.settings.nav; }
  if (!(s.v >= 4)) out.settings.nav = e.settings.nav; // yeni Harcamalar ve Ödeme planı menüde görünsün
  if (!(s.v >= 3)) { // temel gelir türleri; kullanılan eski tür korunur
    if (!out.flows.some(f => f.cat === 'burs')) out.cats = out.cats.filter(c => c.id !== 'burs');
    for (const c of e.cats.filter(c => c.type === 'income')) if (!out.cats.some(x => x.id === c.id)) out.cats.push(c);
  }
  // Oran sabittir. Otomatik (yasal) oranda ya da hatalı yüksek oranda kalan kartlar %4,25 ile başlar.
  if (!s.rate425) { for (const c of out.cards) { if (c.rateMode === 'tcmb' || !(c.rate > 0) || c.rate > 5.1) Object.assign(c, { rate: 4.25, lateRate: 4.55 }); delete c.rateMode; delete c.rateAuto; } out.rate425 = true; }
  if (!s.totInst) { for (const c of out.cards) for (const t of Object.values(c.totals || {})) t.inst = true; out.totInst = true; } // yazılan toplam taksitleri de kapsar
  if (!out.accounts.length) out.accounts = e.accounts;
  for (const c of e.cats.filter(c => c.type === 'system')) if (!out.cats.some(x => x.id === c.id)) out.cats.push(c);
  for (const h of e.settings.home) if (!out.settings.home.some(x => x.id === h.id)) out.settings.home.push(h);
  out.settings.home = out.settings.home.filter(h => HOME.some(x => x[0] === h.id));
  return out;
}

/* ---------- Saklama yeri: Claude sayfasında hesap veritabanı, başka yerde IndexedDB ---------- */
export const remote = () => typeof window !== 'undefined' && !!window.claude?.use;
let dbp;
const idb = () => dbp ||= new Promise((ok, no) => { const q = indexedDB.open('kese', 1); q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onsuccess = () => ok(q.result); q.onerror = () => { dbp = null; no(q.error); }; });
const tx = async (mode, fn) => { const d = await idb(); return new Promise((ok, no) => { const t = d.transaction('kv', mode, mode === 'readwrite' ? { durability: 'strict' } : {}), s = t.objectStore('kv'); let r; fn(s, v => r = v); t.oncomplete = () => ok(r); t.onerror = t.onabort = () => no(t.error || new Error('Kaydedilemedi.')); }); };
const local = {
  get: k => tx('readonly', (s, ret) => { s.get(k).onsuccess = e => ret(e.target.result); }),
  put: (k, v) => tx('readwrite', s => { s.put(v, k); }),
  both: (v, auto) => tx('readwrite', s => { s.put(v, 'vault'); auto ? s.put(auto, 'auto') : s.delete('auto'); }),
  clear: () => tx('readwrite', s => s.clear()),
};
const OFF = 'Kayıtlara ulaşılamadı. İnternetini kontrol edip tekrar dene.', wait = ms => new Promise(r => setTimeout(r, ms));
const limit = (p, ms = 20000) => Promise.race([p, wait(ms).then(() => { throw Object.assign(new Error(OFF), { off: true }); })]);
const doc = async k => { const d = await limit(window.claude.use('db')); if (!d) throw Object.assign(new Error('Kayıtlarını açmak için Claude hesabınla giriş yap.'), { off: true }); return d.doc('kasa/' + k); };
const twice = async fn => { try { return await limit(fn()); } catch (e) { if (e.code !== 'unavailable') throw e; await wait(600 + Math.random() * 800); return limit(fn()); } };
const nice = e => e.code === 'quota_exceeded' || e.code === 'invalid_argument' ? new Error('Kaydedilemedi: kayıt alanı dolu veya yazma yetkin yok.') : e.code ? Object.assign(new Error(OFF), { off: true }) : e;
const cloud = {
  /** Yanıt kesin değilse asla "kayıt yok" demez; hata verir. */
  async get(k) { try { const d = await doc(k); for (let i = 0; i < 6; i++) { const s = await twice(() => d.get()); if (s.exists) return JSON.parse(JSON.stringify(s.data())); if (!s.metadata?.fromCache) return undefined; await wait(1000); } throw Object.assign(new Error(OFF), { off: true }); } catch (e) { throw nice(e); } },
  async put(k, v) { try { const d = await doc(k); await twice(() => d.set(v)); } catch (e) { throw nice(e); } },
  async del(k) { try { await twice(async () => (await doc(k)).delete()); } catch (e) { throw nice(e); } },
  async clear() { for (const k of ['ana', 'onceki']) await this.del(k); },
};
const lsGet = () => { try { return JSON.parse(localStorage.getItem('kese-lock')) || null; } catch { return null; } }, lsSet = v => { try { localStorage.setItem('kese-lock', JSON.stringify(v)); } catch { } };
const vGet = () => remote() ? cloud.get('ana') : local.get('vault'), vPut = v => remote() ? cloud.put('ana', v) : local.put('vault', v);
const prevGet = () => remote() ? cloud.get('onceki') : local.get('prev'), prevPut = v => remote() ? cloud.put('onceki', v) : local.put('prev', v);
export const kvGet = k => remote() ? Promise.resolve(null) : local.get(k);
export const kvSet = (k, v) => remote() ? Promise.resolve() : local.put(k, v);
/** Hazır bekleyen Excel yedeği (yalnız Claude sayfasında) */
export const pending = { get: async () => remote() ? cloud.get('excel') : null, done: async () => { if (remote()) await cloud.del('excel').catch(() => { }); } };

export const pipe = async (b, S) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new S('gzip'))).arrayBuffer());
const pack = async (k, state) => { const b = te.encode(JSON.stringify(state)), z = typeof CompressionStream !== 'undefined'; return { ...(await enc(k, z ? await pipe(b, CompressionStream) : b)), z }; };
const unpack = async (k, o) => { const b = await dec(k, o); return JSON.parse(td.decode(o.z ? await pipe(b, DecompressionStream) : b)); };

let pinned = true; export const hasPin = () => pinned;
let dek = null, rev = 0, queue = Promise.resolve();
export const hasVault = async () => !!(await vGet());
export const lock = () => { dek = null; };
async function wrap(raw, pin) { const salt = rnd(16); return { salt: b64(salt), iter: ITER, key: await enc(await kek(pin, salt, ITER), raw) }; }
const importDek = raw => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
/** pin null ise cihaz kilitsiz açılır: çıkarılamaz anahtar bu tarayıcıda durur. */
export async function createVault(pin, state) {
  await queue; const raw = rnd(32), w = pin ? await wrap(raw, pin) : {}, k = await importDek(raw), r = Date.now(), v = { ...w, rev: r, data: await pack(k, state) };
  if (remote()) await vPut(v); else await local.both(v, pin ? null : k); const back = await vGet(); if (back?.rev !== r) throw new Error('Kayıt oluşturulamadı. Tekrar dene.');
  dek = k; rev = r; pinned = !!pin; lsSet({ n: 0, until: 0 }); if (!remote()) navigator.storage?.persist?.().catch(() => { });
}
/** PIN'siz kasayı açar; PIN varsa null döner. */
export async function openFree() {
  if (remote()) return null; const k = await local.get('auto'), v = await vGet(); if (!k || !v || v.key) return null; let plain;
  try { plain = await unpack(k, v.data); prevPut(v.data).catch(() => { }); } catch { const p = await prevGet(); if (!p) throw new Error('Kayıtlar okunamadı.'); plain = await unpack(k, p); }
  dek = k; rev = v.rev; pinned = false; return migrate(plain);
}
/** Yanlış denemelerde artan bekleme uygular. */
export async function unlock(pin) {
  const L = lsGet() || { n: 0, until: 0 }, w = L.until - Date.now();
  if (w > 0) throw new Error(`Çok fazla deneme. ${Math.ceil(w / 1000)} saniye bekle.`);
  const v = await vGet(); if (!v) throw new Error(OFF); let raw;
  try { raw = await dec(await kek(pin, ub(v.salt), v.iter), v.key); }
  catch { L.n++; L.until = L.n >= 5 ? Date.now() + Math.min(3600e3, 30e3 * 2 ** (L.n - 5)) : 0; lsSet(L); throw new Error('PIN yanlış.'); }
  const k = await importDek(raw); let plain;
  try { plain = await unpack(k, v.data); prevPut(v.data).catch(() => { }); } catch { const p = await prevGet(); if (!p) throw new Error('Kayıtlar okunamadı. Kayıt dosyasını aç.'); plain = await unpack(k, p); }
  const s = migrate(plain); dek = k; rev = v.rev; pinned = true; lsSet({ n: 0, until: 0 }); return s;
}
export async function changePin(oldPin, pin) {
  await queue; const v = await vGet(); let raw;
  try { raw = await dec(await kek(oldPin, ub(v.salt), v.iter), v.key); } catch { throw new Error('Mevcut PIN yanlış.'); }
  await vPut({ ...v, ...(await wrap(raw, pin)) });
}
/** Kayıtlar sıraya girer; başka cihazda daha yeni kayıt varsa üzerine yazmaz. */
export function save(state) {
  const k = dek, snap = JSON.parse(JSON.stringify(state));
  const job = queue.then(async () => {
    if (!k) throw new Error('Kilitli.'); const data = await pack(k, snap), v = await vGet();
    if (!v || v.rev !== rev) { const x = new Error('Kayıtlar başka bir cihazda değişti.'); x.clash = true; throw x; }
    if (remote() && data.ct.length > 235000) throw new Error('Kayıt alanı doldu.');
    const r = Math.max(Date.now(), rev + 1); await vPut({ ...v, rev: r, data }); rev = r;
  });
  queue = job.catch(() => { }); return job;
}
export const flush = () => queue;
export const wipe = async () => { dek = null; await (remote() ? cloud.clear() : local.clear()); };
