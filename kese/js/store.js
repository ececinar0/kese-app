// Şifreli yerel depolama: PIN → PBKDF2 → AES-GCM. Veri anahtarı rastgeledir, PIN değişince yalnızca o yeniden sarılır.
import { ym, todayISO } from './util.js';
export const VERSION = 1, ITER = 600000;
const te = new TextEncoder(), td = new TextDecoder();
const b64 = b => { const u = new Uint8Array(b); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
const ub = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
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
  if (o?.app !== 'kese' || o.fmt !== 1 || !(o.iter > 0 && o.iter <= 5e6)) throw new Error('Bu dosya bir Kese yedeği değil.');
  let raw; try { raw = await dec(await kek(pass, ub(o.salt), o.iter), o); } catch { throw new Error('Parola yanlış veya dosya bozuk.'); }
  return migrate(JSON.parse(td.decode(raw)));
}

export const DEFAULT_CATS = [
  ['maas', 'Maaş', 'income', '#0aac23'], ['burs', 'Burs', 'income', '#338ced'], ['ekgelir', 'Ek gelir', 'income', '#00a888'],
  ['kira', 'Kira', 'expense', '#257de0'], ['fatura', 'Faturalar', 'expense', '#f47230'], ['abonelik', 'Abonelikler', 'expense', '#6a4ce2'], ['market', 'Market', 'expense', '#008a17'], ['yemek', 'Yeme içme', 'expense', '#f2a600'], ['ulasim', 'Ulaşım', 'expense', '#00b894'], ['saglik', 'Sağlık', 'expense', '#ec4647'], ['spor', 'Spor', 'expense', '#ee7fac'], ['giyim', 'Giyim', 'expense', '#9887ef'], ['kredi', 'Kredi', 'expense', '#0f4a96'], ['diger', 'Diğer', 'expense', '#808a94'],
  ['faiz', 'Faiz ve vergi', 'system', '#dc3c3d'], ['detaysiz', 'Detaysız kart harcaması', 'system', '#9aa5ae'],
].map(([id, name, type, color]) => ({ id, name, type, color, limit: 0 }));
export const HOME = [['serit', 'Ay şeridi'], ['ozet', 'Ay özeti'], ['uyari', 'Uyarılar'], ['yaklasan', 'Yaklaşan ödemeler'], ['varlik', 'Varlık ve borç'], ['grafik', 'Gelir ve ödeme grafiği'], ['kartlar', 'Kartlar'], ['butce', 'Bütçe'], ['hedef', 'Hedefler']];
export const NAV = [['ozet', 'Özet'], ['plan', 'Plan'], ['kartlar', 'Kartlar'], ['islemler', 'İşlemler'], ['kisiler', 'Kişiler'], ['varliklar', 'Varlıklar'], ['simulasyon', 'Simülasyon'], ['raporlar', 'Raporlar'], ['butce', 'Bütçe']];
// TCMB azami oranları (aylık %). Ayarlar'dan düzenlenir; yeni ay için satır eklenir.
export const TIERS = [{ from: '2026-12', t1: 30000, t2: 180000, r: [3.08, 3.58, 4.08], late: [3.38, 3.88, 4.38] }, { from: '2027-01', t1: 40000, t2: 200000, r: [3.08, 3.58, 4.08], late: [3.38, 3.88, 4.38] }];
export const emptyState = (today = todayISO()) => ({
  v: VERSION, trackFrom: ym(today) + '-01',
  settings: { theme: 'auto', accent: '', horizon: 12, remindDays: 3, notify: false, autoLock: 2, hide: false, lastBackup: null, home: HOME.map(([id]) => ({ id, on: true })), nav: ['ozet', 'plan', 'kartlar', 'kisiler'], tiers: TIERS },
  cats: DEFAULT_CATS, accounts: [], moves: [], flows: [], cards: [], spends: [], insts: [], people: [], debts: [], assets: [], goals: [], scenarios: [],
});
/** Eski sürüm verisini yeni şemaya taşır; bilinmeyen alanlara dokunmaz. */
export function migrate(s) {
  if (!s || typeof s !== 'object') throw new Error('Veri okunamadı.');
  if (s.v > VERSION) throw new Error('Bu veri daha yeni bir sürümle oluşturulmuş. Önce uygulamayı güncelleyin.');
  const e = JSON.parse(JSON.stringify(emptyState())), out = { ...e, ...s, settings: { ...e.settings, ...s.settings }, v: VERSION };
  for (const c of e.cats.filter(c => c.type === 'system')) if (!out.cats.some(x => x.id === c.id)) out.cats.push(c);
  for (const h of e.settings.home) if (!out.settings.home.some(x => x.id === h.id)) out.settings.home.push(h);
  return out;
}

/* ---------- IndexedDB ---------- */
let dbp;
const db = () => dbp ||= new Promise((ok, no) => { const q = indexedDB.open('kese', 1); q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onsuccess = () => ok(q.result); q.onerror = () => { dbp = null; no(q.error); }; });
const tx = async (mode, fn) => { const d = await db(); return new Promise((ok, no) => { const t = d.transaction('kv', mode, mode === 'readwrite' ? { durability: 'strict' } : {}), s = t.objectStore('kv'); let r; fn(s, v => r = v); t.oncomplete = () => ok(r); t.onerror = t.onabort = () => no(t.error || new Error('Yazma iptal edildi')); }); };
export const kvGet = k => tx('readonly', (s, ret) => { s.get(k).onsuccess = e => ret(e.target.result); });
export const kvSet = (k, v) => tx('readwrite', s => { s.put(v, k); });

let dek = null, rev = 0, queue = Promise.resolve();
export const hasVault = async () => !!(await kvGet('vault'));
export const isOpen = () => !!dek;
export const lock = () => { dek = null; };
async function wrap(raw, pin) { const salt = rnd(16); return { salt: b64(salt), iter: ITER, key: await enc(await kek(pin, salt, ITER), raw) }; }
const importDek = raw => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
export async function createVault(pin, state) {
  const raw = rnd(32), w = await wrap(raw, pin); dek = await importDek(raw); rev = 1;
  await kvSet('vault', { ...w, rev, data: await enc(dek, te.encode(JSON.stringify(state))) }); await kvSet('lock', { n: 0, until: 0 });
  navigator.storage?.persist?.().catch(() => { });
}
/** Yanlış denemelerde artan bekleme uygular. */
export async function unlock(pin) {
  const L = await kvGet('lock') || { n: 0, until: 0 }, wait = L.until - Date.now();
  if (wait > 0) throw new Error(`Çok fazla deneme. ${Math.ceil(wait / 1000)} sn sonra tekrar deneyin.`);
  const v = await kvGet('vault'); let raw;
  try { raw = await dec(await kek(pin, ub(v.salt), v.iter), v.key); }
  catch { L.n++; L.until = L.n >= 5 ? Date.now() + Math.min(3600e3, 30e3 * 2 ** (L.n - 5)) : 0; await kvSet('lock', L); throw new Error(L.n >= 5 ? 'PIN yanlış. Bir süre bekleyin.' : 'PIN yanlış.'); }
  const k = await importDek(raw); let plain;
  try { plain = await dec(k, v.data); } catch { const p = await kvGet('prev'); if (!p) throw new Error('Veri bozulmuş. Yedekten geri yükleyin.'); plain = await dec(k, p); }
  const s = migrate(JSON.parse(td.decode(plain)));
  dek = k; rev = v.rev; await kvSet('lock', { n: 0, until: 0 }); return s;
}
export async function changePin(oldPin, pin) {
  await queue; const v = await kvGet('vault'); let raw;
  try { raw = await dec(await kek(oldPin, ub(v.salt), v.iter), v.key); } catch { throw new Error('Mevcut PIN yanlış.'); }
  const w = await wrap(raw, pin); await kvSet('vault', { ...(await kvGet('vault')), ...w });
}
/** Kayıtlar sıraya girer; başka sekmede daha yeni kayıt varsa üzerine yazmaz. */
export function save(state) {
  const json = JSON.stringify(state), k = dek;
  const job = queue.then(async () => {
    if (!k) throw new Error('Kasa kilitli.'); const data = await enc(k, te.encode(json)); let clash = false;
    await tx('readwrite', s => { s.get('vault').onsuccess = e => { const v = e.target.result; if (!v || v.rev !== rev) { clash = true; return; } s.put(v.data, 'prev'); s.put({ ...v, rev: rev + 1, data }, 'vault'); }; });
    if (clash) { const x = new Error('Veri başka bir sekmede değişti.'); x.clash = true; throw x; } rev++;
  });
  queue = job.catch(() => { }); return job;
}
export const flush = () => queue;
export const wipe = async () => { dek = null; await tx('readwrite', s => s.clear()); };
