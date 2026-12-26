/* ============================================================
   Littera — para birimleri (döviz, altın, kripto) testleri
   Kurallar:
     • varsayılan liste: Dolar, Euro, Sterlin, Gram altın, Bitcoin, Ethereum
     • 1 birimin TL'si: döviz = (USD/TRY) ÷ (1 dolar kaç birim) · kripto = dolar fiyatı × USD/TRY
     • kripto Binance'ten toplu; bir sembol geçersizse teker teker; yoksa CoinGecko; internet yoksa eski kur kalır
     • listeye eklenen birim notlarda sembolü, kodu ve kelimeleriyle tanınır, TL'ye çevrilir
     • birikimler eklenen birimle tutulabilir, TL karşılığı aynı kurla
   Çalıştır:  node test/kur-test.js
   ============================================================ */
'use strict';
const path = require('path');
const K = require(path.join(__dirname, '..', 'src', 'kur-kaynak.js'));
const { ortamKur, testci } = require('./ortam.js');
const T = testci('para birimleri');

/* ---------- 1. liste ve TL hesabı ---------- */
T.esit('varsayılan liste', K.liste({}).map(e => e.kod).join(','), 'USD,EUR,GBP,GOLD,BTC,ETH');
T.esit('çekirdek silinmiş olsa da tanınır (gizli)', K.liste({ kurlar: [{ kod: 'btc' }] }).map(e => e.kod + (e.goster ? '' : '-')).join(','), 'BTC,USD-,EUR-,GBP-,GOLD-');
T.esit('tekrar eden kod ayıklanır', K.liste({ kurlar: [{ kod: 'JPY' }, { kod: 'jpy' }] }).filter(e => e.kod === 'JPY').length, 1);
const R = { usdTry: 40, eurUsd: 0.8, gbpUsd: 0.75, goldUsdOz: 3110.34768, fiat: { JPY: 160, CHF: 0.8 }, kripto: { BTC: 70000, SHIB: 0.00002 } };
T.esit('dolar', K.kurTL(R, 'USD'), 40);
T.esit('euro (eski anahtar)', K.kurTL(R, 'eur'), 50);
T.esit('gram altın', K.kurTL(R, 'gold'), 4000);
T.esit('yen = 40 / 160', K.kurTL(R, 'JPY'), 0.25);
T.esit('bitcoin = 70.000 × 40', K.kurTL(R, 'BTC'), 2800000);
T.esit('katalogda olmayan kripto (SHIB)', K.kurTL(R, 'SHIB'), 0.0008);
T.esit('bilinmeyen kod → kur yok', K.kurTL(R, 'XYZ'), null);
T.esit('katalogda kripto olan dövizde aranmaz (ETH)', K.kurTL({ ...R, fiat: { ...R.fiat, ETH: 1 } }, 'ETH'), null);

/* ---------- 2. internetten çekme (sahte fetch) ---------- */
function sahte(kurallar) {
  const istek = [];
  const f = async (url) => {
    istek.push(url);
    for (const [desen, cevap] of kurallar) if (url.includes(desen)) {
      const c = typeof cevap === 'function' ? cevap(url) : cevap;
      if (c === null) throw new Error('ağ yok');
      return { ok: c.ok !== false, json: async () => c.body };
    }
    return { ok: false, json: async () => ({}) };
  };
  f.istek = istek;
  return f;
}
(async () => {
  const net = sahte([
    ['frankfurter', { body: { rates: { TRY: 41, EUR: 0.9, GBP: 0.8 } } }],
    ['er-api', { body: { result: 'success', rates: { USD: 1, TRY: 41.2, EUR: 0.9, GBP: 0.8, JPY: 150, AZN: 1.7 } } }],
    ['gold-api', { body: { price: 3000 } }],
    ['symbols=', (u) => decodeURIComponent(u).includes('XYZUSDT') ? { ok: false, body: { code: -1121 } } : { body: [{ symbol: 'BTCUSDT', price: '68000.5' }, { symbol: 'ETHUSDT', price: '3500' }] }],
    ['symbol=BTCUSDT', { body: { symbol: 'BTCUSDT', price: '68001' } }],
    ['symbol=ETHUSDT', { body: { symbol: 'ETHUSDT', price: '3501' } }],
    ['coingecko', { body: {} }]
  ]);
  let r = await K.kurlariCek(net, ['USD', 'EUR', 'GBP', 'GOLD', 'BTC', 'ETH', 'JPY'], {}, 'test');
  T.dogru('kur alındı', r.any);
  T.esit('USD/TRY ECB\'den', r.out.usdTry, 41);
  T.esit('yen open.er-api\'den', K.kurTL(r.out, 'JPY'), 41 / 150);
  T.esit('BTC toplu Binance', r.out.kripto.BTC, 68000.5);
  T.esit('JPY kripto diye aranmaz', net.istek.filter(u => decodeURIComponent(u).includes('JPYUSDT')).length, 0);

  /* bir geçersiz sembol: toplu düşer → teker teker */
  r = await K.kurlariCek(net, ['BTC', 'ETH', 'XYZ'], {}, 'test');
  T.esit('toplu düştü, BTC tek sorguyla', r.out.kripto.BTC, 68001);
  T.esit('ETH tek sorguyla', r.out.kripto.ETH, 3501);
  T.dogru('XYZ bulunamadı', r.out.kripto.XYZ == null);
  T.esit('USDT sabit 1$', (await K.kurlariCek(net, ['USDT'], {}, 't')).out.kripto.USDT, 1);

  /* Binance yok → CoinGecko */
  const gecko = sahte([['binance', null], ['coingecko', { body: { bitcoin: { usd: 69000 } } }], ['frankfurter', { body: { rates: { TRY: 41, EUR: 0.9, GBP: 0.8 } } }]]);
  r = await K.kurlariCek(gecko, ['BTC'], {}, 't');
  T.esit('Binance yokken CoinGecko', r.out.kripto.BTC, 69000);

  /* internet yok → eski kurlar */
  const yok = sahte([['', null]]);
  const eski = { usdTry: 39, kripto: { BTC: 60000 }, fiat: { JPY: 155 }, gecmis: [{ t: 1 }] };
  r = await K.kurlariCek(yok, ['BTC', 'JPY'], eski, 't');
  T.dogru('internet yok: any=false', !r.any);
  T.esit('eski BTC kalır', r.out.kripto.BTC, 60000);
  T.esit('eski yen kalır', r.out.fiat.JPY, 155);

  /* geçmiş: çekirdek dışı kurlar x içinde TL */
  const g = K.gecmisEkle([], { usdTry: 40, fiat: { JPY: 160 }, kripto: { BTC: 70000 } }, ['BTC', 'JPY']);
  T.esit('geçmişte BTC TL', g[0].x.BTC, 2800000);
  T.esit('aynı kur tekrar yazılmaz', K.gecmisEkle(g, { usdTry: 40, fiat: { JPY: 160 }, kripto: { BTC: 70000 } }, ['BTC', 'JPY']).length, 1);
  T.esit('kayıtta kullanılan birim de izlenir', K.izlenecekler({ settings: {}, savings: [{ currency: 'SOL' }] }).includes('SOL'), true);

  /* ---------- 3. arayüz: notlar, birikim ---------- */
  const o = ortamKur();
  o.bugun('2026-11-18');
  const d = o.calistir('JSON.parse(JSON.stringify(DEFAULT_DATA))');
  d.settings.kurlar = [{ kod: 'USD' }, { kod: 'EUR' }, { kod: 'GBP' }, { kod: 'GOLD' }, { kod: 'BTC' }, { kod: 'ETH' }, { kod: 'JPY' }, { kod: 'AZN', kelime: ['manat'] }, { kod: 'SHIB', ad: 'Shiba', kelime: ['shiba'] }];
  d.rates = { usdTry: 40, eurUsd: 0.8, gbpUsd: 0.75, goldUsdOz: 3110.34768, fiat: { JPY: 160, AZN: 1.6 }, kripto: { BTC: 70000, ETH: 4000, SHIB: 0.00002 }, at: Date.now(), gecmis: [] };
  o.veri(d);
  const not = (s) => { o.ctx.__s = s; return o.calistir('notHesapla(__s)')[0]; };
  T.esit('100¥ → 25 TL', not('100¥ =').v, 25);
  T.esit('100 yen → 25 TL', not('100 yen =').v, 25);
  T.esit('0,5 btc → 1.400.000 TL', not('0,5 btc =').v, 1400000);
  T.esit('2 ETH + 100 dolar', not('2 ETH + 100 dolar').v, 2 * 160000 + 4000);
  T.esit('₿1', not('₿1 =').v, 2800000);
  T.esit('kullanıcı kelimesi: 10 manat', not('10 manat =').v, 250);
  T.esit('katalogda olmayan kod: 1.000.000 shiba', not('1.000.000 shiba =').v, 800);
  T.esit('1.000 TL kaç yen', not('1.000 TL kaç yen').v, 4000);
  T.esit('2.800.000 kaç btc', not('2.800.000 kaç btc').v, 1);
  T.esit('dolar hâlâ çalışır', not('50 dolar =').v, 2000);
  o.calistir("D.settings.kurlar = D.settings.kurlar.filter(e => e.kod !== 'JPY')");
  T.dogru('listeden çıkarılan yen artık tanınmaz', !not('100 yen =') || not('100 yen =').v !== 25);
  T.esit('birikim: 0,1 BTC → TL', o.calistir("toTRY(0.1, 'BTC')"), 280000);
  T.esit('birikim: 1.000 AZN → TL', o.calistir("toTRY(1000, 'AZN')"), 25000);
  T.dogru('kripto tutarı 8 haneyle', o.calistir("money(0.00123, 'BTC')") === '0,00123 BTC', o.calistir("money(0.00123, 'BTC')"));
  o.calistir('kurBirimleriniGuncelle()');
  T.dogru('birikim birim listesinde Bitcoin', o.calistir("CUR_NAME.BTC") === 'Bitcoin');
  T.dogru('listeden çıkan JPY birim listesinden de çıkar', o.calistir("CUR_NAME.JPY") === undefined);
  /* kur gösterimi: her birim ₺ ya da $ olarak gösterilebilir */
  T.esit('varsayılan gösterim TL', o.calistir("kurGosterim(KurKaynak.liste(D.settings).find(e => e.kod === 'BTC'))"), 'TRY');
  o.calistir("kurBirimDegistir('BTC', 'USD')");
  T.esit('Bitcoin dolar olarak seçildi, ayara yazıldı', o.calistir("D.settings.kurlar.find(e => e.kod === 'BTC').birim"), 'USD');
  T.esit('Bitcoin $ değeri = 70.000', o.calistir("kurDeger(D.rates, 'BTC', kurGosterim(KurKaynak.liste(D.settings).find(e => e.kod === 'BTC')))"), 70000);
  T.esit('Bitcoin $ yazımı', o.calistir("kurYaz(70000, 'USD')"), '$70.000');
  T.esit('euro $ değeri = 1,25', o.calistir("kurDeger(D.rates, 'EUR', 'USD')"), 1.25);
  T.esit('doların kendisi hep ₺', o.calistir("kurGosterim({ kod: 'USD', birim: 'USD' })"), 'TRY');
  o.calistir("kurBirimDegistir('BTC')");
  T.dogru('yeniden tıklayınca TL\'ye döner', o.calistir("D.settings.kurlar.find(e => e.kod === 'BTC').birim") === undefined);

  process.exit(T.bitir() ? 1 : 0);
})().catch(e => { console.log('✗ para birimleri: ' + e.stack); process.exit(1); });
