// E-posta ile giriş (Firebase Auth) ve kayıt eşitleme (Firestore) — REST ile, kütüphanesiz.
// Kayıtlar önce telefona yazılır, sonra hesaba gönderilir. Kesin yanıt gelmeden asla "hesapta kayıt yok" denmez.
import { FB } from './config.js'; import { kvGet, kvSet, pipe } from './store.js'; import { b64, ub } from './store.js';
export const enabled = () => !!(FB.apiKey && FB.projectId);
const ID = 'https://identitytoolkit.googleapis.com/v1/accounts:', TOK = 'https://securetoken.googleapis.com/v1/token', DOC = uid => `https://firestore.googleapis.com/v1/projects/${FB.projectId}/databases/(default)/documents/users/${uid}`;
const TXT = { EMAIL_EXISTS: 'Bu e-postayla hesap var. Giriş yap.', INVALID_LOGIN_CREDENTIALS: 'E-posta veya şifre yanlış.', INVALID_PASSWORD: 'E-posta veya şifre yanlış.', EMAIL_NOT_FOUND: 'E-posta veya şifre yanlış.', INVALID_EMAIL: 'E-posta adresi hatalı.', MISSING_EMAIL: 'E-postanı yaz.', WEAK_PASSWORD: 'Şifre en az 6 karakter olmalı.', PASSWORD_DOES_NOT_MEET_REQUIREMENTS: 'Şifre daha güçlü olmalı.', TOO_MANY_ATTEMPTS_TRY_LATER: 'Çok fazla deneme oldu. Biraz sonra tekrar dene.', USER_DISABLED: 'Bu hesap kapatılmış.', OPERATION_NOT_ALLOWED: 'E-posta ile giriş henüz açılmamış.', CREDENTIAL_TOO_OLD_LOGIN_AGAIN: 'Güvenlik için çıkış yapıp yeniden giriş yap.' };
const fail = (m, x = {}) => Object.assign(new Error(m), x), OFF = () => fail('İnternete ulaşılamadı.', { off: true });
async function call(url, body, opt = {}) {
  let r, j; try { r = await fetch(url, { method: opt.method || 'POST', headers: { ...(body && { 'Content-Type': opt.form ? 'application/x-www-form-urlencoded' : 'application/json' }), ...opt.headers }, body: body && (opt.form ? new URLSearchParams(body) : JSON.stringify(body)), signal: AbortSignal.timeout(20000), cache: 'no-store' }); j = await r.json().catch(() => ({})); } catch { throw OFF(); }
  if (r.ok) return j; const e = j.error || {}, code = String(e.message || '').split(/[ :]/)[0];
  if (r.status >= 500 || r.status === 429) throw fail('Sunucu şu an yanıt vermiyor.', { off: true });
  throw fail(TXT[code] || 'İşlem yapılamadı.', { status: r.status, code, gs: e.status, raw: String(e.message || '') });
}
let acc, tok = null; // acc: { uid, email, refresh, stamp: hesaptaki son bilinen sürüm, dirty }
export const load = async () => acc !== undefined ? acc : (acc = await kvGet('acct') || null);
const keep = async p => { acc = { ...acc, ...p }; await kvSet('acct', acc); return acc; };
export const user = () => acc || null;
const enter = async (kind, email, password) => { const r = await call(`${ID}${kind}?key=${FB.apiKey}`, { email: email.trim(), password, returnSecureToken: true }); tok = { t: r.idToken, end: Date.now() + (r.expiresIn - 120) * 1000 }; return { uid: r.localId, email: r.email || email.trim(), refresh: r.refreshToken, stamp: null, dirty: false }; };
/** Oturumu açar ama cihaz kaydını değiştirmez; adopt() ile kalıcı olur. */
export const signIn = (e, p) => enter('signInWithPassword', e, p), signUp = (e, p) => enter('signUp', e, p);
export const adopt = async a => { acc = a; await kvSet('acct', acc); };
export const reset = email => call(`${ID}sendOobCode?key=${FB.apiKey}`, { requestType: 'PASSWORD_RESET', email: email.trim() }, { headers: { 'X-Firebase-Locale': 'tr' } });
async function token(a) {
  if (tok && tok.end > Date.now()) return tok.t;
  try { const r = await call(`${TOK}?key=${FB.apiKey}`, { grant_type: 'refresh_token', refresh_token: a.refresh }, { form: true }); tok = { t: r.id_token, end: Date.now() + (r.expires_in - 120) * 1000 }; if (r.refresh_token !== a.refresh && acc?.uid === a.uid) await keep({ refresh: r.refresh_token }); return tok.t; }
  catch (e) { if (e.off) throw e; throw fail('Oturumun kapandı. Yeniden giriş yap.', { auth: true }); }
}
const req = async (a, method, q = '', body) => call(DOC(a.uid) + q, body, { method, headers: { Authorization: 'Bearer ' + await token(a) } });
/** → { state, stamp } ya da kesin olarak kayıt yoksa null */
export async function pull(a = acc) {
  let d; try { d = await req(a, 'GET'); } catch (e) { if (e.status === 404 && !/database/i.test(e.raw)) return null; if (e.status === 403 || e.status === 404) throw fail('Hesap deposu hazır değil. Firestore ayarlarını kontrol et.'); throw e; }
  const s = d.fields?.d?.stringValue; if (!s) throw fail('Hesaptaki kayıt okunamadı.');
  return { state: JSON.parse(new TextDecoder().decode(await pipe(ub(s), DecompressionStream))), stamp: d.updateTime };
}
/** Hesaba yazar. Başka cihaz arada yazmışsa { clash } hatası verir; force üzerine yazar. */
export async function push(state, a = acc, force) {
  const d = b64(await pipe(new TextEncoder().encode(JSON.stringify(state)), CompressionStream)); if (d.length > 9e5) throw fail('Hesaptaki alan doldu.');
  const q = force ? '' : a.stamp ? `?currentDocument.updateTime=${encodeURIComponent(a.stamp)}` : '?currentDocument.exists=false';
  try { return (await req(a, 'PATCH', q, { fields: { d: { stringValue: d } } })).updateTime; }
  catch (e) { if (e.gs === 'FAILED_PRECONDITION' || e.gs === 'ALREADY_EXISTS' || e.status === 409 || (e.status === 404 && a.stamp)) throw fail('Kayıtlar başka cihazda değişti.', { clash: true }); if (e.status === 403 || e.status === 404) throw fail('Hesap deposu hazır değil. Firestore ayarlarını kontrol et.'); throw e; }
}
export const mark = p => keep(p);
export const signOut = async () => { acc = null; tok = null; await kvSet('acct', null); };
export async function remove() { const a = acc, t = await token(a); await req(a, 'DELETE'); await call(`${ID}delete?key=${FB.apiKey}`, { idToken: t }); await signOut(); }

/* ---- Eşitleme: değişiklikten kısa süre sonra gönderir, çevrimdışıysa bekletir ---- */
let timer = null, running = null, H = null;
/** H: { state(), replace(state), ask() → 'cloud'|'here', status(text) } */
export const attach = h => { H = h; };
export async function changed() { if (!acc) return; if (!acc.dirty) await keep({ dirty: true }); clearTimeout(timer); timer = setTimeout(sync, 1200); }
export function sync() { return running ||= go().finally(() => { running = null; }); }
async function go() {
  if (!acc || !H?.state()) return; const a = acc;
  try {
    if (acc.dirty) { await send(); }
    else { const r = await pull(); if (acc !== a && acc?.uid !== a.uid) return; if (!r) { await send(true); } else if (r.stamp !== acc.stamp && !acc.dirty) { await H.replace(r.state); await keep({ stamp: r.stamp, dirty: false }); } }
    H.status('ok');
  } catch (e) {
    if (!e.clash) { H.status(e.auth ? 'auth' : e.off ? 'off' : 'err', e.message); return; }
    try { const r = await pull(); if (!r) { await send(true); return H.status('ok'); } const w = await H.ask(); if (w === 'cloud') { await H.replace(r.state); await keep({ stamp: r.stamp, dirty: false }); } else if (w === 'here') { await keep({ stamp: r.stamp }); await send(); } H.status(w ? 'ok' : 'ask'); } catch (x) { H.status(x.auth ? 'auth' : 'off', x.message); }
  }
}
async function send(first) { const s = H.state(), j = JSON.stringify(s); const stamp = await push(s, first ? { ...acc, stamp: null } : acc); const same = JSON.stringify(H.state()) === j; await keep({ stamp, dirty: !same }); if (!same) { clearTimeout(timer); timer = setTimeout(sync, 1200); } }
