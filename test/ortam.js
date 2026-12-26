/* Littera — test ortamı: arayüz kodunu (src/) tarayıcı olmadan, sabit bir "bugün" ile yükler.
   Uygulamanın gerçek fonksiyonları test edilir; veri dosyana dokunulmaz. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const KOK = path.join(__dirname, '..');

function ortamKur() {
  const bos = new Proxy(function () {}, {
    get: (_t, k) => k === Symbol.iterator ? function* () {} : k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : bos,
    apply: () => bos, construct: () => bos, set: () => true
  });
  const ctx = {
    console, setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
    requestAnimationFrame: () => 0, structuredClone, TextEncoder, TextDecoder, crypto: globalThis.crypto,
    Intl, document: bos, navigator: { platform: 'MacIntel', userAgent: 'test' }, localStorage: bos, getComputedStyle: () => bos,
    MutationObserver: function () { return bos; }, Event: function () {}, KeyboardEvent: function () {}, MouseEvent: function () {}
  };
  ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx;
  ctx.addEventListener = () => {}; ctx.removeEventListener = () => {};
  ctx.api = new Proxy({ getData: () => new Promise(() => {}) }, { get: (t, k) => k in t ? t[k] : (() => new Promise(() => {})) });
  vm.createContext(ctx);
  // sabit "bugün"
  vm.runInContext(`
    var __GERCEK = Date, __SIMDI = __GERCEK.now();
    Date = class extends __GERCEK { constructor(...a) { if (!a.length) super(__SIMDI); else super(...a); } static now() { return __SIMDI; } };
    function __bugun(iso) { __SIMDI = new __GERCEK(iso + 'T12:00:00').getTime(); }`, ctx);
  // varsayılan veri (main.js'teki ile aynı)
  const main = fs.readFileSync(path.join(KOK, 'main.js'), 'utf8');
  const sema = main.match(/const SEMA_SURUM = (\d+)/)[1];
  const i = main.indexOf('const DEFAULT_DATA = {'), j = main.indexOf('\n};', i) + 3;
  vm.runInContext(`var SEMA_SURUM = ${sema};\n` + main.slice(i, j).replace('const DEFAULT_DATA', 'var DEFAULT_DATA'), ctx);
  // index.html'deki sırayla tüm betikler
  const html = fs.readFileSync(path.join(KOK, 'src', 'index.html'), 'utf8');
  for (const m of html.matchAll(/<script src="([^"]+)"><\/script>/g)) {
    const dosya = path.join(KOK, 'src', m[1]);
    vm.runInContext(fs.readFileSync(dosya, 'utf8'), ctx, { filename: dosya });
  }
  return {
    ctx,
    calistir: (kod) => vm.runInContext(kod, ctx),
    bugun: (iso) => vm.runInContext(`__bugun(${JSON.stringify(iso)})`, ctx),
    veri: (d) => { ctx.__yeniVeri = d; vm.runInContext('D = __yeniVeri; D_TABAN = null;', ctx); }
  };
}

/* küçük test yardımcıları */
function testci(ad) {
  let gecen = 0, kalan = 0;
  const yuv = (n) => Math.round(n * 100) / 100;
  return {
    esit(baslik, gercek, beklenen) {
      const ok = typeof beklenen === 'number' ? Math.abs(yuv(gercek) - yuv(beklenen)) < 0.011 : gercek === beklenen;
      if (ok) gecen++; else { kalan++; console.log(`  ✗ ${baslik}: beklenen ${beklenen}, çıkan ${gercek}`); }
    },
    dogru(baslik, kosul, ek) { if (kosul) gecen++; else { kalan++; console.log(`  ✗ ${baslik}${ek ? ' — ' + ek : ''}`); } },
    bitir() { console.log(`${kalan ? '✗' : '✓'} ${ad}: ${gecen}/${gecen + kalan} kontrol geçti`); return kalan; }
  };
}
module.exports = { ortamKur, testci };
