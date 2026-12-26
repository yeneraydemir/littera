/* Littera — senkron (yama) testleri: rastgele değişikliklerde fark+uygula = hedef,
   farklı yerlere yapılan iki değişiklik birleşince ikisi de korunur. */
'use strict';
const S = require('../src/senkron.js');
let hata = 0, sayi = 0;
const esit = (a, b) => JSON.stringify(sirala(a)) === JSON.stringify(sirala(b));
function sirala(x) { if (Array.isArray(x)) return x.map(sirala); if (x && typeof x === 'object') { const o = {}; Object.keys(x).sort().forEach(k => { if (x[k] !== undefined) o[k] = sirala(x[k]); }); return o; } return x; }
function kontrol(ad, kosul) { sayi++; if (!kosul) { hata++; console.log('✗', ad); } }

let tohum = 12345; const r = () => (tohum = (tohum * 1103515245 + 12345) % 2147483648) / 2147483648;
const sec = (a) => a[Math.floor(r() * a.length)];
let sayac = 0; const yeniId = () => 'x' + (++sayac);
function rastgeleDeger(d = 0) {
  const t = r();
  if (d > 2 || t < 0.35) return sec([1, 2.5, 'a', 'Türkçe ğüş', true, null, 0, -4, 105000]);
  if (t < 0.6) return Array.from({ length: Math.floor(r() * 4) }, () => ({ id: yeniId(), ad: sec(['a', 'b', 'c']), n: Math.floor(r() * 9), alt: rastgeleDeger(d + 1) }));
  if (t < 0.7) return Array.from({ length: Math.floor(r() * 4) }, () => ({ t: Math.floor(r() * 1e6), p: Math.floor(r() * 3e4) }));
  const o = {}; for (let i = 0; i < 1 + r() * 4; i++) o['k' + Math.floor(r() * 6)] = rastgeleDeger(d + 1); return o;
}
function degistir(x, d = 0) {
  if (Array.isArray(x)) {
    const idliMi = x.length && x.every(e => e && e.id);
    const t = r();
    if (idliMi && t < 0.2 && x.length) x.splice(Math.floor(r() * x.length), 1);
    else if (idliMi && t < 0.4) x.splice(Math.floor(r() * (x.length + 1)), 0, { id: yeniId(), ad: 'yeni', n: 1 });
    else if (idliMi && t < 0.5 && x.length > 1) x.reverse();
    else if (x.length && t < 0.8) degistir(x[Math.floor(r() * x.length)], d + 1);
    else x.push(idliMi ? { id: yeniId(), ad: 'son' } : { t: 1, p: 2 });
    return;
  }
  if (x && typeof x === 'object') {
    const k = Object.keys(x); const t = r();
    if (!k.length || t < 0.2) x['k' + Math.floor(r() * 8)] = rastgeleDeger(d + 1);
    else if (t < 0.3) delete x[sec(k)];
    else { const kk = sec(k); if (x[kk] && typeof x[kk] === 'object' && d < 4) degistir(x[kk], d + 1); else x[kk] = rastgeleDeger(d + 1); }
  }
}

// 1) fark + uygula = hedef
for (let i = 0; i < 3000; i++) {
  const a = { kok: rastgeleDeger(), liste: rastgeleDeger(), ayar: { x: 1 } };
  const b = S.kopya(a); for (let j = 0; j < 1 + r() * 5; j++) degistir(b);
  const c = S.kopya(a); S.uygula(c, S.fark(a, b));
  kontrol('fark+uygula #' + i, esit(c, b));
}
// 2) nesne kimliği korunur
{
  const D = { tasks: [{ id: 'a', t: 'x' }, { id: 'b', t: 'y' }], settings: { n: 1 } };
  const ref = D.tasks[1];
  const yeni = S.kopya(D); yeni.tasks[1].t = 'z'; yeni.settings.n = 2;
  S.uygula(D, S.fark(S.kopya(D), yeni));
  kontrol('kimlik korunur', D.tasks[1] === ref && ref.t === 'z' && D.settings.n === 2);
}
// 3) üç yollu birleşme: arayüz ve ana süreç farklı yerleri değiştirir → ikisi de kalır
{
  const taban = { watches: [{ id: 'w1', name: 'Kulaklık', currentPrice: 100, history: [{ t: 1, p: 100 }] }], tasks: [{ id: 't1', title: 'A' }], settings: { lastPriceSweep: 1 } };
  const ana = S.kopya(taban);                 // ana süreç: fiyat taraması
  ana.watches[0].currentPrice = 90; ana.watches[0].history.push({ t: 2, p: 90 }); ana.settings.lastPriceSweep = 2;
  const arayuz = S.kopya(taban);              // arayüz: ad değiştirildi, görev eklendi
  arayuz.watches[0].name = 'Sony'; arayuz.tasks.push({ id: 't2', title: 'B' });
  const yama = S.fark(taban, arayuz);
  S.uygula(ana, yama);
  kontrol('birleşme: tarama korunur', ana.watches[0].currentPrice === 90 && ana.watches[0].history.length === 2 && ana.settings.lastPriceSweep === 2);
  kontrol('birleşme: arayüz değişikliği korunur', ana.watches[0].name === 'Sony' && ana.tasks.length === 2 && ana.tasks[1].title === 'B');
}
// 4) açık penceredeki nesne referansı: ana süreçten gelen veri birleşince düzenleme kaybolmaz
{
  const D = { cards: [{ id: 'c1', name: 'Kart', limit: 1000 }], rates: { usd: 30 } };
  const TABAN = S.kopya(D);
  const duzenlenen = D.cards[0];                       // modal bu nesneyi tutuyor
  const gelen = S.kopya(TABAN); gelen.rates.usd = 31;  // kur güncellendi (ana süreç)
  S.uygula(D, S.fark(TABAN, gelen));
  duzenlenen.limit = 2000;                             // modal kapanınca düzenleme yazılır
  kontrol('modal referansı D içinde kalır', D.cards[0].limit === 2000 && D.rates.usd === 31);
  const yama = S.fark(gelen, D);
  kontrol('yama yalnızca düzenlemeyi içerir', yama.length === 1 && yama[0].p.join() === 'cards,[object Object],limit' && yama[0].v === 2000);
}
// 5) silinmiş kayda gelen alan yaması sessizce atlanır, eleman yeniden doğmaz
{
  const D = { tasks: [{ id: 'a', t: 1 }] };
  const n = S.uygula(D, [{ p: ['tasks', { id: 'yok' }, 't'], v: 5 }]);
  kontrol('silinmiş kayıt atlanır', n === 0 && D.tasks.length === 1);
}
// 6) sıra değişimi + ana süreçte eklenen eleman kaybolmaz
{
  const taban = { tasks: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] };
  const arayuz = { tasks: [{ id: 'c' }, { id: 'a' }, { id: 'b' }] };
  const ana = { tasks: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }] };
  S.uygula(ana, S.fark(taban, arayuz));
  kontrol('sıra uygulanır, yeni eleman korunur', ana.tasks.map(x => x.id).join('') === 'cabd');
}
// 7) Türkçe tutar / undefined alanlar
{
  const a = { x: 105000, y: undefined }, b = { x: 105000.5 };
  const c = S.kopya(a); S.uygula(c, S.fark(a, b));
  kontrol('ondalık tutar', c.x === 105000.5 && !('y' in c && c.y !== undefined));
}
console.log(`${hata ? '✗' : '✓'} senkron: ${sayi - hata}/${sayi} test geçti`);
process.exit(hata ? 1 : 0);
