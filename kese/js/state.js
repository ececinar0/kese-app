// Uygulama durumu: S (kalıcı veri), k (hesap), ui (geçici görünüm)
import { Calc } from './engine.js'; import { addM, todayISO, ym, clone } from './util.js'; import { save } from './store.js';
export const app = { S: null, k: null, ui: { month: ym(todayISO()), tabs: {} }, render: () => { }, saved: () => { }, go: () => { }, onSaveError: () => { } };
export const today = () => todayISO();
export function recalc() { app.k = new Calc(app.S, today(), addM(ym(today()), Math.max(24, app.S.settings.horizon || 12))); }
let undoSnap = null;
/** Tek değişiklik kapısı: değiştir → hesapla → çiz → şifreli kaydet. Hata olursa durum geri alınır. */
export async function commit(fn) {
  const snap = clone(app.S);
  try { fn(app.S); recalc(); } catch (e) { app.S = snap; recalc(); throw e; }
  undoSnap = snap; app.render();
  try { await save(app.S); app.saved(); } catch (e) { app.onSaveError(e); throw e; }
}
export const dropUndo = () => { undoSnap = null; };
export async function undo() { if (!undoSnap) return; const s = undoSnap; undoSnap = null; app.S = s; recalc(); app.render(); try { await save(app.S); app.saved(); } catch (e) { app.onSaveError(e); } }
export const by = (list, id) => app.S[list].find(x => x.id === id);
export const cat = id => app.S.cats.find(c => c.id === id) || { id: 'diger', name: 'Diğer', color: '#808a94' };
