/* ============================================================
   Littera — para birimleri (döviz, altın, kripto)
   Hem ana süreç (main.js: kurları internetten çeker) hem arayüz (kenar çubuğu, notlar,
   birikimler, ayarlar) bu dosyayı kullanır. Yeni bir para birimi eklemek için kataloğa
   bir satır yeter; katalogda olmayanı kullanıcı Ayarlar'dan kendisi ekler.

   Ayar:  D.settings.kurlar = [{ kod:'USD', goster:true }, { kod:'JPY', goster:true, sembol:'¥', kelime:['yen'] }, …]
          (yoksa varsayılan liste)
   Kur:   D.rates = { usdTry, eurUsd, gbpUsd, goldUsdOz,      ← eski alanlar, aynen kalır
                      fiat:  { JPY: 152.3, … }   1 dolar kaç birim (open.er-api)
                      kripto:{ BTC: 68000, … }   1 birim kaç dolar (Binance; yedek CoinGecko)
                      gecmis:[{ t, usdTry, …, x:{ BTC: TL, JPY: TL } }] }
   ============================================================ */
(function (kok) {
  'use strict';
  const CEKIRDEK = ['USD', 'EUR', 'GBP', 'GOLD'];
  const KATALOG = {
    USD: { ad: 'Dolar', sembol: '$', kelime: ['dolar', 'usd'], tur: 'fiat' },
    EUR: { ad: 'Euro', sembol: '€', kelime: ['euro', 'avro', 'eur'], tur: 'fiat' },
    GBP: { ad: 'Sterlin', sembol: '£', kelime: ['sterlin', 'pound', 'gbp'], tur: 'fiat' },
    GOLD: { ad: 'Gram altın', sembol: '', kelime: ['altın', 'altin'], tur: 'maden' },
    BTC: { ad: 'Bitcoin', sembol: '₿', kelime: ['bitcoin', 'btc'], tur: 'kripto', gecko: 'bitcoin' },
    ETH: { ad: 'Ethereum', sembol: 'Ξ', kelime: ['ethereum', 'ether', 'eth'], tur: 'kripto', gecko: 'ethereum' },
    // döviz
    JPY: { ad: 'Japon yeni', sembol: '¥', kelime: ['yen', 'jpy'], tur: 'fiat' },
    CNY: { ad: 'Çin yuanı', sembol: '¥', kelime: ['yuan', 'renminbi', 'rmb', 'cny'], tur: 'fiat' },
    CHF: { ad: 'İsviçre frangı', sembol: '', kelime: ['frank', 'frang', 'chf'], tur: 'fiat' },
    CAD: { ad: 'Kanada doları', sembol: '', kelime: ['cad'], tur: 'fiat' },
    AUD: { ad: 'Avustralya doları', sembol: '', kelime: ['aud'], tur: 'fiat' },
    RUB: { ad: 'Rus rublesi', sembol: '₽', kelime: ['ruble', 'rub'], tur: 'fiat' },
    AZN: { ad: 'Azerbaycan manatı', sembol: '₼', kelime: ['manat', 'azn'], tur: 'fiat' },
    GEL: { ad: 'Gürcistan larisi', sembol: '₾', kelime: ['gel'], tur: 'fiat' },
    UAH: { ad: 'Ukrayna grivnası', sembol: '₴', kelime: ['grivna', 'uah'], tur: 'fiat' },
    SAR: { ad: 'Suudi riyali', sembol: '', kelime: ['riyal', 'sar'], tur: 'fiat' },
    AED: { ad: 'BAE dirhemi', sembol: '', kelime: ['dirhem', 'aed'], tur: 'fiat' },
    QAR: { ad: 'Katar riyali', sembol: '', kelime: ['qar'], tur: 'fiat' },
    KWD: { ad: 'Kuveyt dinarı', sembol: '', kelime: ['dinar', 'kwd'], tur: 'fiat' },
    SEK: { ad: 'İsveç kronu', sembol: '', kelime: ['sek'], tur: 'fiat' },
    NOK: { ad: 'Norveç kronu', sembol: '', kelime: ['nok'], tur: 'fiat' },
    DKK: { ad: 'Danimarka kronu', sembol: '', kelime: ['dkk'], tur: 'fiat' },
    PLN: { ad: 'Polonya zlotisi', sembol: '', kelime: ['zloti', 'pln'], tur: 'fiat' },
    INR: { ad: 'Hindistan rupisi', sembol: '₹', kelime: ['rupi', 'inr'], tur: 'fiat' },
    KRW: { ad: 'Güney Kore wonu', sembol: '₩', kelime: ['won', 'krw'], tur: 'fiat' },
    // kripto
    SOL: { ad: 'Solana', sembol: '', kelime: ['solana', 'sol'], tur: 'kripto', gecko: 'solana' },
    XRP: { ad: 'XRP', sembol: '', kelime: ['ripple', 'xrp'], tur: 'kripto', gecko: 'ripple' },
    BNB: { ad: 'BNB', sembol: '', kelime: ['bnb'], tur: 'kripto', gecko: 'binancecoin' },
    DOGE: { ad: 'Dogecoin', sembol: '', kelime: ['dogecoin', 'doge'], tur: 'kripto', gecko: 'dogecoin' },
    ADA: { ad: 'Cardano', sembol: '', kelime: ['cardano', 'ada'], tur: 'kripto', gecko: 'cardano' },
    AVAX: { ad: 'Avalanche', sembol: '', kelime: ['avalanche', 'avax'], tur: 'kripto', gecko: 'avalanche-2' },
    TON: { ad: 'Toncoin', sembol: '', kelime: ['toncoin', 'ton'], tur: 'kripto', gecko: 'the-open-network' },
    USDT: { ad: 'Tether (USDT)', sembol: '', kelime: ['tether', 'usdt'], tur: 'kripto', sabit: 1 },
    USDC: { ad: 'USD Coin', sembol: '', kelime: ['usdc'], tur: 'kripto', sabit: 1 }
  };
  const VARSAYILAN = ['USD', 'EUR', 'GBP', 'GOLD', 'BTC', 'ETH'];
  const ONS = 31.1034768;
  const kodNormal = (k) => String(k || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');

  /* ayarlardaki liste — yoksa varsayılan; tekrarlar ve bozuk kayıtlar ayıklanır */
  function liste(settings) {
    const ham = settings && Array.isArray(settings.kurlar) ? settings.kurlar : VARSAYILAN.map(kod => ({ kod, goster: true }));
    const gorulen = new Set(), out = [];
    for (const e of ham) {
      const kod = kodNormal(e && e.kod);
      if (!kod || gorulen.has(kod)) continue;
      gorulen.add(kod);
      out.push({ ...e, kod, goster: e.goster !== false });
    }
    for (const k of CEKIRDEK) if (!gorulen.has(k)) out.push({ kod: k, goster: false });   // çekirdek her zaman tanınır
    return out;
  }
  /* bir girdinin tam tanımı: katalog + kullanıcının yazdıkları */
  function tanim(e) {
    const kod = kodNormal(e && e.kod), k = KATALOG[kod] || {};
    const kelime = [...new Set([...(k.kelime || []), ...((e && e.kelime) || []).map(w => String(w).trim()).filter(Boolean), kod.toLowerCase()])];
    return { kod, ad: (e && e.ad) || k.ad || kod, sembol: (e && e.sembol != null && e.sembol !== '') ? e.sembol : (k.sembol || ''),
      kelime, tur: k.tur || (e && e.tur) || null, gecko: k.gecko || null, sabit: k.sabit || null, cekirdek: CEKIRDEK.includes(kod), katalogda: !!KATALOG[kod] };
  }
  const kriptoMu = (kod, r) => { const k = KATALOG[kod]; if (k) return k.tur === 'kripto'; return !!(r && r.kripto && r.kripto[kod] != null && !(r.fiat && r.fiat[kod])); };

  /* 1 birimin TL karşılığı. anahtar: 'usd' | 'eur' | 'gbp' | 'gold' (eski) ya da kod ('JPY', 'BTC', …) */
  function kurTL(r, anahtar) {
    if (!r) return null;
    const a = String(anahtar || ''), k = a.toUpperCase();
    if (k === 'TRY') return 1;
    if (k === 'USD') return r.usdTry || null;
    if (k === 'EUR') return (r.usdTry && r.eurUsd) ? r.usdTry / r.eurUsd : null;
    if (k === 'GBP') return (r.usdTry && r.gbpUsd) ? r.usdTry / r.gbpUsd : null;
    if (k === 'GOLD' || k === 'XAU') return (r.goldUsdOz && r.usdTry) ? (r.goldUsdOz / ONS) * r.usdTry : null;
    if (r.x && r.x[k] != null) return r.x[k];                       // geçmiş kaydı
    if (!r.usdTry) return null;
    const kat = KATALOG[k];
    if (kat && kat.tur === 'kripto') return r.kripto && r.kripto[k] ? r.kripto[k] * r.usdTry : null;
    if (r.fiat && r.fiat[k]) return r.usdTry / r.fiat[k];
    if (r.kripto && r.kripto[k]) return r.kripto[k] * r.usdTry;
    return null;
  }
  /* kenar çubuğu / liste için ondalık sayısı */
  const ondalik = (v) => v == null ? 2 : v >= 1000 ? 0 : v >= 100 ? 2 : v >= 1 ? 3 : 5;

  /* ---- internetten çek (ana süreç) ----
     f: fetch · kodlar: izlenecek kodlar · onceki: eski D.rates. İnternet yoksa eski değerler kalır. */
  async function kurlariCek(f, kodlar, onceki, ua) {
    const out = { ...(onceki || {}) };
    delete out.gecmis;
    const H = { headers: { 'User-Agent': ua || 'Littera' } };
    const al = async (url) => { try { const r = await f(url, H); if (!r || !r.ok) return null; return await r.json(); } catch (_) { return null; } };
    let any = false;
    const fr = await al('https://api.frankfurter.dev/v1/latest?base=USD&symbols=TRY,EUR,GBP');
    const frOk = !!(fr && fr.rates && fr.rates.TRY);
    if (frOk) { out.usdTry = fr.rates.TRY; out.eurUsd = fr.rates.EUR; out.gbpUsd = fr.rates.GBP; any = true; }
    const er = await al('https://open.er-api.com/v6/latest/USD');
    if (er && er.rates && er.rates.TRY) {
      out.fiat = er.rates; any = true;
      if (!frOk) { out.usdTry = er.rates.TRY; out.eurUsd = er.rates.EUR; out.gbpUsd = er.rates.GBP; }
    }
    const g = await al('https://api.gold-api.com/price/XAU');
    if (g && g.price) { out.goldUsdOz = g.price; any = true; }
    /* kripto: katalogda kripto olanlar + dövizlerde bulunmayan bilinmeyen kodlar (ör. kullanıcının eklediği SHIB) */
    const fiat = out.fiat || {};
    const istenen = [...new Set((kodlar || []).map(kodNormal))].filter(k => k && k !== 'TRY' && !CEKIRDEK.includes(k)
      && (KATALOG[k] ? KATALOG[k].tur === 'kripto' : !(k in fiat)));
    if (istenen.length) {
      const yeni = { ...(out.kripto || {}) };
      const sor = [];
      for (const k of istenen) { if (KATALOG[k] && KATALOG[k].sabit) yeni[k] = KATALOG[k].sabit; else sor.push(k); }
      const HOST = ['https://data-api.binance.vision', 'https://api.binance.com'];
      const sembol = (k) => k + 'USDT';
      let toplu = null;
      if (sor.length) for (const h of HOST) { toplu = await al(`${h}/api/v3/ticker/price?symbols=${encodeURIComponent(JSON.stringify(sor.map(sembol)))}`); if (Array.isArray(toplu)) break; }
      const bulunan = {};
      if (Array.isArray(toplu)) for (const t of toplu) bulunan[t.symbol] = Number(t.price);
      for (const k of sor) {
        let p = bulunan[sembol(k)];
        /* toplu sorgu tek bir geçersiz sembol yüzünden düşer → teker teker */
        if (!(p > 0) && !Array.isArray(toplu)) for (const h of HOST) { const j = await al(`${h}/api/v3/ticker/price?symbol=${sembol(k)}`); if (j && Number(j.price) > 0) { p = Number(j.price); break; } }
        if (!(p > 0) && KATALOG[k] && KATALOG[k].gecko) {
          const id = KATALOG[k].gecko, cg = await al(`https://api.coingecko.com/api/v3/simple/price?ids=${id}&vs_currencies=usd`);
          if (cg && cg[id] && cg[id].usd > 0) p = cg[id].usd;
        }
        if (p > 0) { yeni[k] = p; any = true; }
      }
      out.kripto = yeni;
    }
    return { out, any };
  }
  /* geçmişe ekle (yalnız değiştiyse); çekirdek dışı kurlar x içinde TL olarak saklanır */
  function gecmisEkle(gecmis, out, kodlar) {
    const g = Array.isArray(gecmis) ? gecmis.slice() : [];
    const x = {};
    for (const k of [...new Set((kodlar || []).map(kodNormal))]) {
      if (!k || k === 'TRY' || CEKIRDEK.includes(k)) continue;
      const v = kurTL(out, k); if (v != null) x[k] = v;
    }
    const kayit = { t: Date.now(), usdTry: out.usdTry, eurUsd: out.eurUsd, gbpUsd: out.gbpUsd, goldUsdOz: out.goldUsdOz, x };
    const son = g[g.length - 1];
    const degisti = !son || ['usdTry', 'eurUsd', 'gbpUsd', 'goldUsdOz'].some(k => son[k] !== kayit[k]) || JSON.stringify(son.x || {}) !== JSON.stringify(x);
    if (degisti) { g.push(kayit); if (g.length > 240) g.splice(0, g.length - 240); }
    return g;
  }
  /* izlenecek kodlar: ayardaki liste + kayıtlarda kullanılan para birimleri (listeden çıkarılsa da güncel kalsın) */
  function izlenecekler(data) {
    const s = new Set(liste(data && data.settings).map(e => e.kod));
    for (const alan of ['savings', 'incomes', 'subs', 'borclar', 'depozitolar', 'assets']) for (const z of ((data && data[alan]) || [])) if (z && z.currency) s.add(kodNormal(z.currency));
    s.delete('TRY');
    return [...s];
  }

  const API = { KATALOG, CEKIRDEK, VARSAYILAN, liste, tanim, kurTL, kriptoMu, ondalik, kurlariCek, gecmisEkle, izlenecekler, kodNormal };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else kok.KurKaynak = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
