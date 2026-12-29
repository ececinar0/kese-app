// Açılış, kilit, yönlendirme ve genel eylemler.
import * as store from './store.js'; import { app, commit, recalc, today, dropUndo } from './state.js'; import * as V from './views.js'; import { A, scOpen } from './forms.js';
import { icon, btn, toast, form, sheet, choose, confirmBox, closeAll, h, eye } from './ui.js'; import { bindCharts } from './charts.js'; import * as io from './io.js';
import * as cloud from './cloud.js'; import * as E from './engine.js'; import { esc, ym, addM, mName, clone, r2, num, dTxt, parseNum, iso } from './util.js';
const root = document.getElementById('app'), ls = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
let hiddenAt = 0, busy = false, day = today(), locked = true;

/* ---- Tema ---- */
const lum = c => { const v = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255).map(x => x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; }, cr = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
const mix = (c, t, p) => '#' + [1, 3, 5].map(i => Math.round(parseInt(c.slice(i, i + 2), 16) * (1 - p) + parseInt(t.slice(i, i + 2), 16) * p).toString(16).padStart(2, '0')).join('');
function theme(t = ls.get('kese-t') || 'auto', acc = ls.get('kese-a') || '') {
  const d = document.documentElement, r = t === 'auto' ? matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light' : t; d.dataset.theme = r; ls.set('kese-t', t); ls.set('kese-a', acc);
  for (const p of ['--ac', '--on', '--act', ...[1, 2, 3, 4, 5].map(i => '--c' + i)]) d.style.removeProperty(p); const g = n => getComputedStyle(d).getPropertyValue(n).trim();
  if (/^#[0-9a-f]{6}$/i.test(acc)) { const bg = g('--bg'), to = lum(bg) > .4 ? '#000000' : '#ffffff'; let x = acc; for (let i = 0; i < 20 && cr(x, bg) < 4.6; i++) x = mix(x, to, .1); d.style.setProperty('--ac', acc); d.style.setProperty('--act', x); d.style.setProperty('--on', cr(acc, '#ffffff') >= 4.5 || cr(acc, '#ffffff') > cr(acc, '#0b1a24') ? '#ffffff' : '#0b1a24'); }
  // Grafiklerin ilk rengi temanın rengidir; ona benzeyen öbür renk maviyle değişir
  const blue = g('--c1'), hu = h => { const [R, G, B] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), M = Math.max(R, G, B), D = M - Math.min(R, G, B); return !D ? 0 : 60 * (M === R ? ((G - B) / D + 6) % 6 : M === G ? (B - R) / D + 2 : (R - G) / D + 4); }, act = g('--act'), near = (a, b) => { const q = Math.abs(hu(a) - hu(b)); return Math.min(q, 360 - q) < 28; };
  const i = [2, 3, 4, 5].find(i => near(g('--c' + i), act)); if (i && !near(blue, act)) d.style.setProperty('--c' + i, blue); d.style.setProperty('--c1', act);
  document.querySelector('meta[name=theme-color]').content = g('--bg');
}
matchMedia('(prefers-color-scheme:dark)').addEventListener('change', () => theme());

/* ---- Çizim ---- */
const ROUTES = { ozet: V.ozet, plan: V.plan, ay: V.ay, harcama: V.harcama, kartlar: V.kartlar, kart: V.kart, islemler: V.islemler, kisiler: V.kisiler, kisi: V.kisi, varliklar: V.varliklar, simulasyon: V.simulasyon, senaryo: V.senaryo, raporlar: V.raporlar, butce: V.butce, ayarlar: V.ayarlar };
const PARENT = { ay: 'plan', kart: 'kartlar', kisi: 'kisiler', senaryo: 'simulasyon' }; let route = ['ozet'], lastR = '';
app.go = to => { const nx = to.split('/');
  if (route[0] === 'senaryo' && app.ui.sc?.dirty && nx[0] !== 'senaryo') { closeAll(); return A.scLeave(to); }
  if (nx[0] === 'senaryo') { if (app.ui.sc?.id !== nx[1]) scOpen(nx[1]); } else app.ui.sc = null;
  route = nx; document.querySelector('.toast')?.remove(); if (route[0] === 'ay') app.ui.aySet = false;
  // Kart, ödenmeyi bekleyen ekstresinin ayında açılır
  if (route[0] === 'kart') { const L = app.k.cards[route[1]], r = L && (L.last.missed > .5 ? L.last : L.rows.find(x => !x.past)); if (r) app.ui.month = r.due.slice(0, 7); } closeAll(); app.render(); };
/** Sayfa yenilenince aynı ekrana dönülür (yalnızca açık sekmede hatırlanır). */
const keepRoute = () => { try { sessionStorage.setItem('kese-yer', JSON.stringify({ r: route[0] === 'senaryo' ? ['simulasyon'] : route, m: app.ui.month, t: app.ui.tabs, d: today() })); } catch { } };
const lastPlace = () => { try { const p = JSON.parse(sessionStorage.getItem('kese-yer')); return p && p.d === today() && ROUTES[p.r?.[0]] && /^\d{4}-\d\d$/.test(p.m) ? p : null; } catch { return null; } };
const forget = () => { try { sessionStorage.removeItem('kese-yer'); } catch { } };
app.render = () => {
  if (locked) return; const [r, id] = route, key = r + '/' + (id || ''), same = key === lastR, y = same ? scrollY : 0;
  const sx = same ? [...document.querySelectorAll('.tw,.strip')].map(x => x.scrollLeft) : [], ae = document.activeElement, fx = same && ae?.dataset?.a ? [ae.dataset.a, ae.dataset.x] : null;
  let html; try { html = (ROUTES[r] || V.ozet)(id); } catch (e) { console.error(e); html = V.head('Bir sorun oldu', '', 'ozet') + `<p class="neg">${esc(e.message)}</p>`; }
  document.body.classList.toggle('hide', !!app.S.settings.hide);
  root.innerHTML = `<main id="main">${html}</main>`; scrollTo(0, y);
  document.querySelectorAll('.tw,.strip').forEach((x, i) => { if (sx[i]) x.scrollLeft = sx[i]; }); if (fx) [...root.querySelectorAll(`[data-a="${fx[0]}"]`)].find(b => b.dataset.x === fx[1])?.focus({ preventScroll: true });
  if (!same) { const p = root.querySelector('.strip [aria-pressed=true]'); if (p) p.parentElement.scrollLeft = p.offsetLeft - 60; }
  app.route = route; keepRoute(); const v = root.querySelector('[data-ver]'); if (v) v.textContent = self.KESE_VERSION; lastR = key;
};
A.menu = () => { const d = sheet('Kese', V.menu(PARENT[route[0]] || route[0])); d.classList.add('drawer'); d.addEventListener('click', e => { if (e.target === d) d.close(); }); };
app.onSaveError = async e => { if (locked) return; if (e.clash) { await confirmBox('Kayıtlar başka bir cihazda değişti', 'Son yaptığın değişiklik kaydedilmedi. Güncel kayıtları açmak için PIN\'ini tekrar gir.', 'Tamam', 'pri'); boot(); } else toast('Kaydedilemedi: ' + (e.name === 'QuotaExceededError' ? 'cihazda yer kalmadı.' : e.message)); };
addEventListener('unhandledrejection', e => { console.error(e.reason); toast(e.reason?.message || 'Beklenmeyen bir hata oluştu.'); });

/* ---- Kilit ve kurulum ---- */
const PINF = [{ k: 'pin', l: 'PIN', t: 'pass', num: 1, req: 1, ph: '4 rakam yeterli' }, { k: 'pin2', l: 'PIN tekrar', t: 'pass', num: 1, req: 1 }];
const okPin = (v, n = 4) => { if (v.pin.length < n) throw new Error(n === 4 ? 'PIN en az 4 rakam olmalı.' : `En az ${n} karakter gir.`); if (v.pin !== v.pin2) throw new Error('İki giriş aynı değil.'); };
const numPin = p => ls.set('kese-num', /^\d+$/.test(p) ? '1' : '');
async function start(S) {
  app.S = S; locked = false; day = today(); app.ui.month = ym(day); const auto = realize(S); recalc(); if (!app.k.month(app.ui.month).ev.length && !S.cards.some(c => app.k.cards[c.id].last.missed > .5) && app.k.month(addM(app.ui.month, 1)).ev.length) app.ui.month = addM(app.ui.month, 1); theme(S.settings.theme, S.settings.accent); lastR = ''; route = ['ozet']; app.ui.sc = null; const p = lastPlace(); if (p) { route = p.r; app.ui.month = p.m; Object.assign(app.ui.tabs, p.t); app.ui.aySet = route[0] === 'ay'; } app.render();
  if (auto) await store.save(app.S).catch(app.onSaveError); cloud.sync(); io.syncReminders(app.k, app.S).catch(console.error);
}
/** "Günü gelince gerçekleşti say" işaretli kayıtlar */
function realize(S) { const t = today(); let n = 0; for (const f of S.flows) if (f.auto && f.method === 'account' && !f.closed) for (const o of E.occurrences(f, ym(t))) if (!o.done && o.date <= t && o.date >= (f.trackFrom || S.trackFrom)) { ((f.occ ||= {})[o.key] ||= {}).done = { date: o.date, amount: o.planned, planned: o.planned, acc: f.accId }; n++; } return n; }
const gate = (body, title = 'Kese') => { root.innerHTML = `<div class="gate"><img src="icons/icon-192.png" alt="" width="72" height="72"><h1>${title}</h1>${body}</div>`; };
function lockScreen() {
  locked = true; app.S = app.k = null; store.lock(); closeAll();
  gate(`<form><label for="p">PIN</label>${eye(`<input id="p" type="password" ${ls.get('kese-num') === '1' ? 'inputmode="numeric"' : ''} autocomplete="current-password" autocapitalize="off" autocorrect="off" required>`)}<p class="err" role="alert"></p><button class="btn pri">Aç</button></form>${cloud.enabled() ? btn('E-postayla giriş yap', 'login') : ''}<button type="button" class="btn ghost sm" data-a="forgot" data-x="[]">PIN'imi unuttum</button>`);
  const f = root.querySelector('form'), p = f.querySelector('input'), er = f.querySelector('.err'); p.focus();
  f.onsubmit = async e => { e.preventDefault(); const b = f.querySelector('.pri'); b.disabled = true; b.textContent = 'Açılıyor'; er.textContent = ''; try { await start(await store.unlock(p.value)); askOpen().catch(console.error); } catch (x) { er.textContent = x.message; p.value = ''; p.focus(); } finally { b.disabled = false; b.textContent = 'Aç'; } };
}
A.forgot = async () => { const r = await choose('PIN unutuldu', [...(cloud.enabled() ? [['login', 'E-postayla giriş yap', 'Kayıtların hesabından gelir, yeni PIN belirlersin.']] : []), ['restore', 'Kayıt dosyası aç'], ['wipe', 'Her şeyi sil ve baştan başla', '', 'bad']], 'PIN olmadan kayıtlar açılamaz.'); if (r === 'login') A.login(); if (r === 'restore') firstRestore(); if (r === 'wipe') A.wipe(); };
let seed = null;
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), installed = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
/** Gizli sekmede tarayıcı kayıtları kapanınca siler; Safari bunu depolama erişimini reddederek belli eder. */
const temporary = async () => { try { if (!navigator.storage?.getDirectory) return false; await navigator.storage.getDirectory(); return false; } catch { return true; } };
async function welcome() { locked = true; const warn = store.remote() ? '' : await temporary() ? '<p class="note bad">Gizli sekmedesin. Burada yazdıkların silinir. Bu adresi normal sekmede aç.</p>' : ios && !installed ? '<p class="note">Önce Paylaş düğmesinden <b>Ana Ekrana Ekle</b>\'ye dokun, sonra Kese\'yi ana ekrandan aç.</p>' : ''; gate(cloud.enabled() ? `${btn('E-postayla giriş yap', 'login', [], 'pri')}${btn('Yeni hesap aç', 'login', [true])}${btn('Kayıt dosyası aç', 'firstRestore', [], 'ghost')}${btn('Hesapsız kullan', 'noAccount', [], 'ghost')}` : `${warn}${seed ? btn('Excel kayıtlarımla başla', 'newVault', [true], 'pri') + btn('Boş başla', 'newVault') : btn('Başla', 'newVault', [], 'pri')}${btn('Kayıt dosyası aç', 'firstRestore', [], 'ghost')}`); }
A.noAccount = async () => { if (await choose('Hesapsız kullan', [['no', 'Hesap açacağım', '', 'pri'], ['yes', 'Yine de hesapsız başla']], `Kayıtların yalnızca burada durur. ${ios && !installed ? 'Ana ekrandaki Kese\'de görünmezler. ' : ''}Telefon değişirse veya simge silinirse geri gelmez.`) === 'yes') A.newVault(); };
/* ---- Hesap ---- */
/** Hesabı olana bir kez sorar: açılışta PIN istensin mi? */
const askOpen = async () => {
  if (locked || !cloud.user() || !store.hasPin() || await store.kvGet('pinAsked')) return;
  const r = await choose('Açılışta PIN sorulsun mu?', [['no', 'Sorma, açık kalsın', 'Çıkış yapana kadar doğrudan açılır.'], ['yes', 'Her açılışta sor']], 'Ayarlardan istediğin zaman değiştirebilirsin.'); if (!r || locked) return;
  await store.kvSet('pinAsked', true); if (r === 'no') { await store.createVault(null, app.S); app.render(); toast('Artık PIN sorulmayacak'); }
};
A.pinOff = async () => { if (!await confirmBox('PIN kaldırılsın mı?', 'Telefonunu açabilen herkes Kese\'yi de açabilir.', 'PIN\'i kaldır')) return; await store.createVault(null, app.S); await store.kvSet('pinAsked', true); app.render(); toast('PIN kaldırıldı'); };
A.pinOn = () => form({ title: 'PIN koy', fields: PINF, save: async v => { okPin(v); await store.createVault(v.pin, app.S); await store.kvSet('pinAsked', true); numPin(v.pin); app.render(); toast('Açılışta PIN sorulacak'); } });
/** Giriş ya da üyelik. Telefonda açık kayıt varsa hesapla nasıl birleşeceğini sorar. */
A.login = (isNew = false) => form({ title: isNew ? 'Yeni hesap' : 'Giriş yap', value: { email: cloud.user()?.email || '' }, fields: [{ k: 'email', l: 'E-posta', t: 'email', req: 1 }, { k: 'pw', l: 'Şifre', t: 'pass', ac: isNew ? 'new-password' : 'current-password', req: 1, ph: isNew ? 'En az 6 karakter' : '' }, ...(isNew ? [{ k: 'pw2', l: 'Şifre tekrar', t: 'pass', req: 1 }] : [])], saveLabel: isNew ? 'Hesap aç' : 'Giriş yap',
  extra: isNew ? null : { label: 'Şifremi unuttum', skip: true, fn: async v => { if (!v.email.trim()) throw new Error('Önce e-postanı yaz.'); await cloud.reset(v.email); await choose('E-postanı kontrol et', [['ok', 'Tamam']], `${esc(v.email.trim())} adresinde hesap varsa şifre yenileme bağlantısı gönderildi. Gelmezse Spam klasörüne bak.`); return false; } },
  save: async v => {
    if (isNew && v.pw !== v.pw2) throw new Error('İki şifre aynı değil.');
    const a = isNew ? await cloud.signUp(v.email, v.pw) : await cloud.signIn(v.email, v.pw), r = isNew ? null : await cloud.pull(a), mine = app.S;
    if (mine) { // telefonda açık kayıt var
      let use = 'here'; if (r) { use = await choose('Hangi kayıtlar kalsın?', [['cloud', 'Hesabımdaki kayıtlar', 'Bu telefondakiler silinir.'], ['here', 'Bu telefondaki kayıtlar', 'Hesaptakilerin yerine geçer.']], 'Emin değilsen Vazgeç\'e basıp önce kayıtları dosyaya kaydet.'); if (!use) return false; }
      if (use === 'cloud') { await swap(r.state); await cloud.adopt({ ...a, stamp: r.stamp }); toast('Hesabındaki kayıtlar açıldı'); }
      else { const stamp = await cloud.push(app.S, a, true); await cloud.adopt({ ...a, stamp }); toast('Kayıtların hesabına yüklendi'); } app.render(); setTimeout(askOpen, 60); return;
    }
    // Kilitli eski kayıtlar silinecekse önce söyler
    const u = cloud.user(); if (await store.hasVault() && (!u || u.uid !== a.uid || u.dirty) && !await confirmBox('Bu telefondaki kayıtlar silinsin mi?', 'Burada hesabına gönderilmemiş kayıtlar var. Devam edersen yerlerine hesabındakiler gelir.', 'Devam et')) return false;
    const S = r ? store.migrate(r.state) : store.emptyState(), stamp = r ? r.stamp : await cloud.push(S, a);
    await store.createVault(null, S); await cloud.adopt({ ...a, stamp }); await start(S); toast(r ? 'Kayıtların geldi' : 'Hesabın hazır');
  } });
/** Hesaptan gelen kayıtları telefondakinin yerine koyar; yeniden gönderilmez. */
const swap = async st => { const S = store.migrate(st); realize(S); await store.save(S); app.S = S; dropUndo(); recalc(); theme(S.settings.theme, S.settings.accent); if (!document.querySelector('dialog[open]')) app.render(); };
A.syncNow = async () => { await cloud.sync(); toast(syncTxt()); };
A.signOut = async () => { await cloud.sync(); if (cloud.user()?.dirty) return toast('Son değişiklikler hesabına gönderilemedi. İnternet varken tekrar dene.'); if (!await confirmBox('Çıkış yapılsın mı?', 'Bu telefondaki kayıtlar silinir. Hesabında durur, giriş yapınca geri gelir.', 'Çıkış yap')) return; await cloud.signOut(); await store.wipe(); forget(); closeAll(); boot(); };
A.delAccount = async () => { if (!await confirmBox('Hesap silinsin mi?', 'Hesabın ve hesabındaki kayıtlar kalıcı olarak silinir. Bu telefondaki kayıtlar kalır.', 'Hesabı sil')) return; await cloud.remove(); app.render(); toast('Hesap silindi'); };
let sy = { s: 'ok' }; const syncTxt = () => ({ ok: 'Kayıtların hesabında güncel', off: 'İnternet gelince gönderilecek', auth: 'Yeniden giriş yapman gerekiyor', ask: 'Hangi kayıtların kalacağını seçmedin', err: 'Eşitlenemedi: ' + (sy.m || '') })[sy.s]; app.syncTxt = syncTxt;
cloud.attach({ state: () => locked ? null : app.S, status: (s, m) => { const was = sy.s; sy = { s, m }; if (locked) return; if ((s === 'auth' || s === 'err') && was !== s) toast(syncTxt(), s === 'auth' ? 'Giriş yap' : '', () => A.login()); const el = document.querySelector('[data-sync]'); if (el) el.textContent = syncTxt(); },
  ask: () => choose('Kayıtlar başka bir cihazda da değişmiş', [['cloud', 'Diğer cihazdakini kullan', 'Buradaki son değişiklikler silinir.'], ['here', 'Buradakini kullan', 'Diğer cihazdaki son değişiklikler silinir.']]),
  replace: swap });
app.saved = () => cloud.changed();
addEventListener('online', () => cloud.sync());
A.newVault = excel => form({ title: 'PIN belirle', fields: PINF, saveLabel: 'Başla', save: async v => { okPin(v); const S = excel ? await store.open(seed.backup, seed.key) : store.emptyState(); await store.createVault(v.pin, S); numPin(v.pin); await start(S); if (excel) store.pending.done(); } });
const readBackup = async () => { busy = true; const f = await io.pickFile(''); busy = false; if (!f) return null; if (f.size > 5e7) throw new Error('Dosya çok büyük.'); try { return JSON.parse(await f.text()); } catch { throw new Error('Bu bir Kese dosyası değil.'); } };
const firstRestore = A.firstRestore = async () => { const o = await readBackup(); if (!o) return; form({ title: 'Kayıt dosyası aç', fields: [{ k: 'pw', l: 'Dosya parolası', t: 'pass', ac: 'off', req: 1 }, ...PINF.map(f => ({ ...f, l: f.k === 'pin' ? 'Yeni PIN' : f.l }))], saveLabel: 'Aç', save: async v => { okPin(v); const S = await store.open(o, v.pw); if (await store.hasVault() && !await confirmBox('Mevcut kayıtlar değişsin mi?', 'Şu anki kayıtların yerine yedektekiler gelir.', 'Değiştir')) return false; await store.createVault(v.pin, S); numPin(v.pin); await start(S); toast('Kayıtlar açıldı'); } }); };

/* ---- Genel eylemler ---- */
A.lock = async () => { await store.flush(); lockScreen(); };
A.go = to => app.go(to);
A.tab = (id, k) => { app.ui.tabs[id] = k; app.render(); };
A.month = m => { app.ui.month = m; app.ui.all = false; app.render(); };
A.hide = () => commit(s => { s.settings.hide = !s.settings.hide; });
A.set = async (k, v) => { await commit(s => { s.settings[k] = v; }); if (k === 'theme' || k === 'accent') theme(app.S.settings.theme, app.S.settings.accent); };
A.move = (w, i, d) => commit(s => { const L = w === 'home' ? s.settings.home : V.navOrder(), [x] = L.splice(i, 1); L.splice(i + d, 0, x); if (w === 'nav') s.settings.nav = L.filter(x => x.on).map(x => x.id); });
A.tier = i => { const t = app.S.settings.tiers, x = t[i], z = x || t.at(-1); form({ title: x ? 'Faiz oranlarını düzenle' : 'Yeni oran ekle', value: { from: x?.from || addM(ym(today()), 1), t1: z.t1, t2: z.t2, a: z.r[0], b: z.r[1], c: z.r[2], d: z.late[0], e: z.late[1], f: z.late[2] }, fields: [{ k: 'from', l: 'Geçerli olduğu ilk ay', t: 'month', req: 1 }, { k: 't1', l: 'Alt sınır (TL)', t: 'money', req: 1, half: 1 }, { k: 't2', l: 'Üst sınır (TL)', t: 'money', req: 1, half: 1 }, ...[['a', 'Alt sınıra kadar alışveriş %'], ['d', 'Gecikme %'], ['b', 'Orta dilim alışveriş %'], ['e', 'Gecikme %'], ['c', 'Üst dilim alışveriş %'], ['f', 'Gecikme %']].map(([k, l]) => ({ k, l, t: 'num', req: 1, min: 0, max: 100, half: 1 }))], save: async v => { if (v.t2 <= v.t1) throw new Error('Üst sınır alt sınırdan büyük olmalı.'); await commit(s => { const n = { from: v.from, t1: v.t1, t2: v.t2, r: [v.a, v.b, v.c], late: [v.d, v.e, v.f] }; s.settings.tiers = [...s.settings.tiers.filter((q, j) => j !== i && q.from !== v.from), n].sort((p, q) => p.from < q.from ? -1 : 1); }); toast('Kaydedildi'); }, del: x && t.length > 1 && (async () => { await commit(s => { s.settings.tiers.splice(i, 1); }); }) }); };
A.pin = () => form({ title: 'PIN değiştir', fields: [{ k: 'old', l: 'Mevcut PIN', t: 'pass', num: ls.get('kese-num') === '1', ac: 'current-password', req: 1 }, ...PINF.map(f => f.k === 'pin' ? { ...f, l: 'Yeni PIN' } : f)], save: async v => { okPin(v); await store.changePin(v.old, v.pin); numPin(v.pin); toast('PIN değişti'); } });
A.backup = () => form({ title: 'Kayıtları dosyaya kaydet', fields: [{ k: 'pin', l: 'Dosya parolası', t: 'pass', req: 1, ph: 'En az 8 karakter' }, { ...PINF[1], l: 'Parola tekrar', num: 0 }], saveLabel: 'Dosyayı kaydet', save: async v => { okPin(v, 8); const o = await store.seal(app.S, v.pin); busy = true; const ok = await io.saveFile(`kese-kayitlar-${today()}.json`, JSON.stringify(o), 'application/json'); busy = false; if (!ok) return false; await commit(s => { s.settings.lastBackup = today(); }); toast('Dosya kaydedildi'); } });
A.restore = async () => { const o = await readBackup(); if (o) form({ title: 'Kayıt dosyası aç', fields: [{ t: 'info', html: `<p>${o.at ? dTxt(iso(new Date(o.at))) + ' tarihli dosya.' : ''} Şu anki kayıtların yerine geçer.</p>` }, { k: 'pw', l: 'Dosya parolası', t: 'pass', ac: 'off', req: 1 }], saveLabel: 'Aç', save: async v => { const S = await store.open(o, v.pw); if (!await confirmBox('Mevcut kayıtlar değiştirilsin mi?', 'Şu anki kayıtlar silinir, yedektekiler gelir.', 'Değiştir')) return false; await commit(() => { app.S = S; }); theme(S.settings.theme, S.settings.accent); toast('Kayıtlar açıldı'); } }); };
A.wipe = async () => { if (!await confirmBox('Tüm veriler silinsin mi?', 'Tüm kayıtların kalıcı olarak silinir. Geri alınamaz.', 'Kalıcı olarak sil')) return; await store.flush(); await cloud.signOut(); await store.wipe(); try { localStorage.clear(); } catch { } forget(); closeAll(); boot(); };
A.notify = async () => { if (app.S.settings.notify && Notification.permission === 'granted') await commit(s => { s.settings.notify = false; }); else { const p = await Notification.requestPermission(); if (p !== 'granted') { toast('Bildirim izni verilmedi.'); return app.render(); } await commit(s => { s.settings.notify = true; }); toast('Bildirimler açık'); } await io.syncReminders(app.k, app.S); };
A.ics = async () => { const r = await choose('Takvimde ne görünsün?', [[false, 'Yalnız "Ödeme günü"', 'Ad ve tutar yazılmaz.'], [true, 'Ödeme adı ve tutarı', '']]); if (r === null) return; busy = true; const ok = await io.saveFile('kese-odemeler.ics', io.ics(app.k, app.S.settings.remindDays, r), 'text/calendar'); busy = false; if (ok) toast('Dosyayı açıp takvimine ekle'); };
A.prices = async () => { if (!navigator.onLine) return toast('İnternet yok. Fiyatlar son hâliyle kaldı.'); const need = [...new Set(app.S.assets.map(a => a.sym).filter(Boolean))]; toast('Fiyatlar alınıyor'); let p; try { p = await io.fetchPrices(need); } catch { return toast('Fiyat kaynağına ulaşılamadı. Fiyatı elle yaz.'); } let n = 0; await commit(s => { for (const a of s.assets) if (p[a.sym] > 0) { a.price = Math.round(p[a.sym] * (a.mult || 1) * 1e4) / 1e4; a.date = today(); n++; } }); toast(`${n} varlığın fiyatı güncellendi`); };
A.update = async () => { const r = await navigator.serviceWorker?.getRegistration(); if (!r) return toast('Çevrimdışı kurulum etkin değil.'); try { await r.update(); } catch { return toast('Denetlemek için internet gerekir.'); } if (r.waiting || r.installing) offer(r); else toast('Güncel.'); };
A.export = async kind => {
  const per = app.ui.tabs.rapor || 'ay', m = app.ui.month, y = m.slice(0, 4), R = V.reportData(per, y, m), s = app.S, k = app.k, cn = id => s.cats.find(c => c.id === id)?.name || 'Diğer', acc = id => s.accounts.find(a => a.id === id)?.name || '', cd = id => { const c = s.cards.find(c => c.id === id); return c ? `${c.bank} ${c.name}`.trim() : ''; }, KIND = { income: 'Gelir', expense: 'Gider', loan: 'Kredi', card: 'Kart ödemesi', recv: 'Alacak tahsilatı', pay: 'Kişiye ödeme', transfer: 'Transfer', asset: 'Varlık al/sat', adjust: 'Bakiye düzeltme', principal: 'Borç ilk işlem' };
  const S1 = [['Ay', 'Devreden', 'Gelir', 'Tahsilat', 'Gider', 'Kart ödemesi', 'Kredi', 'Kişilere', 'Diğer', 'Kalan'], ...R.X.map(x => [mName(x.m), x.open, x.income.plan, x.recv.plan, x.expense.plan, x.card.plan, x.loan.plan, x.pay.plan, x.other, x.close])], S2 = [['Kategori', 'Tutar'], ...R.cats.map(([c, v]) => [cn(c), v])];
  const S3 = [['Tarih', 'Tür', 'Açıklama', 'Kategori', 'Hesap', 'Durum', 'Planlanan', 'Gerçekleşen'], ...R.X.flatMap(x => x.ev).map(e => [e.date, KIND[e.kind] || e.kind, e.name, e.cat ? cn(e.cat) : '', acc(e.acc), e.status === 'done' ? 'Gerçekleşti' : e.status === 'late' ? 'Gecikti' : 'Planlandı', r2(e.dir * e.planned), e.actual == null ? '' : r2(e.dir * e.actual)])];
  const S4 = [['Tarih', 'Harcama', 'Kategori', 'Kaynak', 'Tutar'], ...R.ms.flatMap(q => k.spending(q)).map(z => [z.date, z.name, cn(z.cat), z.src, z.amount])], S5 = [['Kart', 'Ekstre', 'Tür', 'Dönem borcu', 'Asgari', 'Ödeme', 'Devreden', 'Faiz ve vergi', 'Harcama', 'Taksit'], ...s.cards.flatMap(c => k.cards[c.id].rows.filter(r => R.ms.includes(r.m)).map(r => [cd(c.id), mName(r.m), r.real ? 'Gerçek' : r.isBase ? 'Başlangıç' : 'Tahmini', r.bal, r.min, r.paid, r.rest, r2(r.interest + r.tax), r.spend, r.instSum]))];
  const name = `kese-${per === 'yil' ? y : m}`; busy = true; let ok;
  if (kind === 'csv') ok = await io.saveFile(name + '-islemler.csv', io.csv([[...S3[0], 'Liste'], ...S3.slice(1).map(r => [...r, 'Nakit akışı']), ...S4.slice(1).map(r => [r[0], 'Harcama', r[1], r[2], r[3], '', '', -r[4], 'Harcama analizi'])]), 'text/csv');
  if (kind === 'xlsx') ok = await io.saveFile(name + '.xlsx', io.xlsx([{ name: 'Özet', rows: S1 }, { name: 'Kategoriler', rows: S2 }, { name: 'Nakit akışı', rows: S3 }, { name: 'Harcamalar', rows: S4 }, { name: 'Kart ekstreleri', rows: S5 }, { name: 'Taksitler', rows: [['Açıklama', 'Kart', 'Toplam', 'Taksit sayısı', 'Alışveriş tarihi'], ...s.insts.map(i => [i.desc, cd(i.cardId), i.total, i.plan?.length || i.count, i.date])] }, { name: 'Kişiler', rows: [['Kişi', 'Tür', 'Açıklama', 'Vade', 'Tutar', 'Ödenen', 'Kalan'], ...s.debts.flatMap(d => E.debtInfo(d, today()).rows.map(r => [s.people.find(p => p.id === d.personId)?.name || '', d.dir === 'recv' ? 'Alacak' : 'Verecek', d.desc, r.date, r.amount, r.paid, r.rem]))] }, { name: 'Varlıklar', rows: [['Varlık', 'Yer', 'Miktar', 'Birim', 'Maliyet', 'Birim fiyat', 'Değer', 'Kâr zarar'], ...s.assets.map(a => { const i = E.assetInfo(a); return [a.name, a.place || '', a.qty, a.unit || '', a.cost, a.price, i.value, i.pl]; })] }]), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  if (kind === 'pdf') ok = await io.saveFile(name + '.pdf', await io.pdf(R.title, [{ name: 'Nakit akışı özeti', rows: S1 }, { name: 'Harcama dağılımı', rows: S2 }, { name: 'Kart ekstreleri', rows: S5 }, { name: 'Hareketler', rows: S3.map(r => [r[2], r[0], r[1], r[5], r[7] === '' ? r[6] : r[7]]) }].filter(x => x.rows.length > 1)), 'application/pdf');
  busy = false; if (ok) toast('Dosya hazırlandı');
};

/** Kartın aylık toplam harcaması: önceden yazılmış harcamalar varsa içinde mi diye sorar */
/* ---- Olaylar ---- */
document.addEventListener('toggle', e => { const f = e.target.dataset?.fold; if (f) app.ui.tabs['f' + f] = e.target.open; const pm = e.target.dataset?.pm; if (pm && e.target.isConnected) app.ui.planO[pm] = e.target.open; }, true);
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('.big input, [data-pp]')) { e.preventDefault(); setTimeout(() => e.target.blur(), 60); } });
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b || b.disabled) return; const f = A[b.dataset.a]; if (f) Promise.resolve().then(() => f(...JSON.parse(b.dataset.x || '[]'))).catch(x => { console.error(x); toast(x.message || 'İşlem tamamlanamadı.'); }); });
document.addEventListener('change', e => { const t = e.target, d = t.dataset;
  if ('month' in d) { if (t.value === 'all') { app.ui.all = true; app.render(); } else A.month(t.value); }
  if (d.plan) { const n = parseNum(t.value); if (t.value.trim() && !(n >= 0)) { toast('Geçerli bir tutar yaz.'); return app.render(); } commit(s => { const p = s.cards.find(c => c.id === d.plan).plan; t.value.trim() ? p[d.m] = r2(n) : delete p[d.m]; }); }
  if (d.pp) { const [src, id, key] = JSON.parse(d.pp), n = parseNum(t.value), blank = !t.value.trim(); if (!blank && !(n >= 0)) { toast('Geçerli bir tutar yaz.'); return app.render(); }
    commit(s => { if (src === 'card') { const p = s.cards.find(c => c.id === id).plan; blank ? delete p[key] : p[key] = r2(n); } else if (blank) return; else if (src === 'flow') { const f = s.flows.find(f => f.id === id); ((f.occ ||= {})[key] ||= {}).amount = r2(n); } else { const x = s.debts.find(d => d.id === id), row = x.plan.find(p => p.id === key), rem = E.debtInfo(x, today()).rows.find(p => p.id === key).rem; row.amount = r2(row.amount - rem + n); } }); }
  if ('hide' in d) commit(s => { s.settings.hide = t.checked; });
  if ('hz' in d) commit(s => { s.settings.horizon = +t.value; });
  if (d.set) commit(s => { s.settings[d.set] = +t.value; });
  if ('accent' in d) A.set('accent', t.value);
  if (d.cmp) { const L = app.ui.cmp; if (t.checked && L.length >= 5) { t.checked = false; return toast('En fazla 5 senaryo karşılaştırılabilir.'); } app.ui.cmp = t.checked ? [...L, d.cmp] : L.filter(x => x !== d.cmp); app.render(); }
  if (d.ord === 'home') commit(s => { s.settings.home[d.i].on = t.checked; });
  if (d.ord === 'nav') { const L = V.navOrder(); L[d.i].on = t.checked; const n = L.filter(x => x.on); if (!n.length) { t.checked = true; return; } commit(s => { s.settings.nav = n.map(x => x.id); }); }
});
document.addEventListener('visibilitychange', () => { document.body.classList.toggle('away', document.hidden && !locked);
  if (document.hidden) { hiddenAt = Date.now(); if (!locked && cloud.user()?.dirty) cloud.sync(); return; } if (locked) return;
  if (!busy && store.hasPin() && Date.now() - hiddenAt > app.S.settings.autoLock * 6e4) return A.lock();
  if (day !== today()) store.flush().then(() => start(app.S)); else cloud.sync(); });
bindCharts(document);

/* ---- Servis çalışanı ---- */
function offer(r) { const go = () => { const w = r.waiting; if (w) store.flush().then(() => w.postMessage('skip')); }; const ask = () => { if (r.waiting && navigator.serviceWorker.controller) toast('Yeni sürüm hazır. ', 'Güncelle', go); }; if (r.waiting) ask(); else r.installing?.addEventListener('statechange', ask); }
if (!store.remote() && 'serviceWorker' in navigator) { let had = !!navigator.serviceWorker.controller; navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) location.reload(); had = true; }); navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => { if (!r) return; offer(r); r.addEventListener('updatefound', () => offer(r)); }).catch(console.error); }

theme();
async function boot() {
  locked = true; app.S = app.k = null; store.lock(); gate('<p class="mut">Yükleniyor</p>');
  if (!crypto?.subtle) return gate('<p>Bu tarayıcıda açılamıyor. Tarayıcını güncelle.</p>');
  try { await cloud.load(); const free = await store.openFree(); if (free) return await start(free); if (await store.hasVault()) return lockScreen(); seed = await store.pending.get().catch(() => null); welcome(); }
  catch (e) { gate(`<p>${esc(e.message)}</p>${btn('Tekrar dene', 'retry', [], 'pri')}`); }
}
A.retry = boot; boot();
