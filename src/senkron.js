/* ============================================================
   Littera — veri senkronu (yama)
   Arayüz ile ana süreç artık bütün veriyi birbirinin üstüne yazmaz.
   Yalnızca DEĞİŞEN yerler "yama" olarak gönderilir ve karşı tarafta
   nesnelerin yerinde güncellenir. Böylece:
     • fiyat taraması sürerken yaptığın bir değişiklik taramayı silmez,
     • tarama bitince gelen veri, açık bir pencerede düzenlediğin kaydı ezmez.
   id'li nesne listeleri (görevler, kartlar, ürünler…) eleman eleman, id ile
   eşleştirilerek karşılaştırılır; sırayla değil.
   Hem arayüzde (window.Senkron) hem ana süreçte (require) kullanılır.
   ============================================================ */
(function (kok) {
  'use strict';

  const duzNesne = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
  const kopya = (x) => (x === undefined ? undefined : (typeof structuredClone === 'function' ? structuredClone(x) : JSON.parse(JSON.stringify(x))));

  function ayni(a, b) {
    if (Object.is(a, b)) return true;
    if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return false;
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    if (Array.isArray(a)) {
      if (a.length !== b.length) return false;
      for (let i = 0; i < a.length; i++) if (!ayni(a[i], b[i])) return false;
      return true;
    }
    const ka = Object.keys(a).filter(k => a[k] !== undefined), kb = Object.keys(b).filter(k => b[k] !== undefined);
    if (ka.length !== kb.length) return false;
    for (const k of ka) if (!ayni(a[k], b[k])) return false;
    return true;
  }

  /* Liste id'li nesnelerden mi oluşuyor (her eleman nesne, id'ler benzersiz)? */
  function idli(arr) {
    const gorulen = new Set();
    for (const x of arr) {
      if (!duzNesne(x) || (typeof x.id !== 'string' && typeof x.id !== 'number') || gorulen.has(x.id)) return false;
      gorulen.add(x.id);
    }
    return true;
  }

  /* a → b farkı. Her işlem: { p: yol, v: değer } | { p, sil: 1 } | { p, sira: [id…] }
     Yol adımı ya bir anahtar (metin) ya da { id } (listede id'si o olan eleman). */
  function fark(a, b, yol = [], out = []) {
    if (ayni(a, b)) return out;
    if (duzNesne(a) && duzNesne(b)) {
      for (const k of Object.keys(a)) {
        if (a[k] === undefined) continue;
        if (b[k] === undefined) out.push({ p: yol.concat(k), sil: 1 });
      }
      for (const k of Object.keys(b)) {
        if (b[k] === undefined) continue;
        if (a[k] === undefined) out.push({ p: yol.concat(k), v: kopya(b[k]) });
        else fark(a[k], b[k], yol.concat(k), out);
      }
      return out;
    }
    if (Array.isArray(a) && Array.isArray(b) && (a.length || b.length) && idli(a) && idli(b)) {
      const bMap = new Map(b.map(x => [x.id, x]));
      const aMap = new Map(a.map(x => [x.id, x]));
      for (const x of a) if (!bMap.has(x.id)) out.push({ p: yol.concat({ id: x.id }), sil: 1 });
      b.forEach((x, i) => {
        if (!aMap.has(x.id)) out.push({ p: yol.concat({ id: x.id }), v: kopya(x), i });
        else fark(aMap.get(x.id), x, yol.concat({ id: x.id }), out);
      });
      const ortakA = a.filter(x => bMap.has(x.id)).map(x => x.id);
      const ortakB = b.filter(x => aMap.has(x.id)).map(x => x.id);
      if (ortakA.some((id, i) => id !== ortakB[i])) out.push({ p: yol.slice(), sira: b.map(x => x.id) });
      return out;
    }
    out.push({ p: yol.slice(), v: kopya(b) });   // düz değer ya da id'siz liste: tümüyle
    return out;
  }

  function adim(o, s) {
    if (o === null || typeof o !== 'object') return undefined;
    if (s !== null && typeof s === 'object') return Array.isArray(o) ? o.find(x => x && x.id === s.id) : undefined;
    return o[s];
  }

  /* Yamayı hedefe YERİNDE uygular (nesne kimlikleri korunur). Uygulanamayan
     işlem (ör. karşı tarafta silinmiş bir kaydın alanı) sessizce atlanır. */
  function uygula(hedef, islemler) {
    let uygulanan = 0;
    for (const op of islemler || []) {
      const p = op && op.p;
      if (!Array.isArray(p)) continue;
      if (op.sira) {
        let arr = hedef;
        for (const s of p) arr = adim(arr, s);
        if (!Array.isArray(arr) || !idli(arr)) continue;
        const kalan = new Map(arr.map(x => [x.id, x]));
        const yeni = [];
        for (const id of op.sira) if (kalan.has(id)) { yeni.push(kalan.get(id)); kalan.delete(id); }
        for (const x of arr) if (kalan.has(x.id)) yeni.push(x);
        arr.splice(0, arr.length, ...yeni);
        uygulanan++; continue;
      }
      if (!p.length) continue;
      let ust = hedef;
      for (let i = 0; i < p.length - 1 && ust !== undefined; i++) ust = adim(ust, p[i]);
      if (ust === null || typeof ust !== 'object') continue;
      const son = p[p.length - 1];
      if (son !== null && typeof son === 'object') {
        if (!Array.isArray(ust)) continue;
        const i = ust.findIndex(x => x && x.id === son.id);
        if (op.sil) { if (i > -1) ust.splice(i, 1); }
        else if (i > -1) ust[i] = kopya(op.v);
        else ust.splice(Math.min(Number.isInteger(op.i) ? op.i : ust.length, ust.length), 0, kopya(op.v));
      } else if (op.sil) {
        if (Array.isArray(ust)) continue;
        delete ust[son];
      } else {
        ust[son] = kopya(op.v);
      }
      uygulanan++;
    }
    return uygulanan;
  }

  const api = { fark, uygula, kopya, ayni };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else kok.Senkron = api;
})(typeof window !== 'undefined' ? window : this);
