'use strict';
/* ==================================================================
   LITTERA · KREDİLER — ödeme planı motoru

   Kredi kaydı (D.krediler[]):
     { id, ad, banka, tur, odemeTipi, anapara, faiz (aylık %), vade (ay),
       kkdf (%), bsmv (%), ilkTaksit 'YYYY-MM-DD', odemesizAy, balon,
       elleTablo: [{ tarih?, tutar, anapara? }]   (odemeTipi 'elle' ise)
       otomatik: true   → tarihi geçen taksit ödenmiş sayılır (hesaptan otomatik çekim)
       odenen: { '<no>': ms }           elle "ödendi" işaretlenen taksitler
       acilisOdenen: n                  uygulamaya girmeden önce ödenmiş ilk n taksit
       araOdemeler: [{ id, tarih, tutar, mod: 'vade'|'taksit', ucret }]
       masraf, not, kapandi }

   ÖDEME TİPLERİ
     esit    Eşit taksitli (annüite) — her ay aynı tutar; başta faiz, sonra anapara ağırlıklı.
     azalan  Eşit anaparalı — her ay aynı anapara + kalan anaparanın faizi → taksit aydan aya AZALIR.
     balon   Balon ödemeli — aylık taksit düşük, son taksitte "balon" tutar toplu ödenir.
     elle    Bankanın ödeme planını kendin girersin (artan taksit, değişken faiz… her şey).

   EK ALANLAR
     kullandirim 'YYYY-MM-DD'  kredinin hesaba geçtiği gün → ilk taksitin faizi gün sayısıyla (gün/30)
     isGunu      false değilse taksit günü hafta sonu / resmî tatile denk gelirse ilk iş gününe kayar
     eleGecen    kesintiler (dosya masrafı, sigorta…) düşüldükten sonra hesaba geçen tutar (100.000 → 96.000)
     bloke       bankanın teminat olarak hesapta tuttuğu, sonra geri verdiği kısım (eleGecen'in içindedir; masraf değildir)
     blokeTarih  çözüleceği gün; boşsa son taksit günü. İadesi bağlı depozito kaydında tutulur (10b-depozito.js)
     masraf      eleGecen girilmediyse cepten ödenen tek seferlik masraf
     aylikEk     her taksite eklenen sabit tutar (aylık hayat sigortası, hesap işletim ücreti…)
     paylar      KREDİ ORTAKLARI [{ id, kisi, verilen, oran, oranElle, bas, hedef, tahsilatlar: [{ id, at, tutar, hedef, bag, no? }] }]
                 krediden başkasına verilen kısım — o kişi her taksitin "oran" kadarını öder.
                 tahsilat.no varsa o ayın tikidir (o taksite yazılır); yoksa eski aydan başlayarak dağıtılır
     bankaAyar   bankanın rakamına eşitleme { anahtar, degis, toplam, taksit, kapsam, neden } — bkz. krediBankaCoz
     odemeHesabi 'birikim:<id>' taksit ödendikçe o birikimden düşülür (hesapBas tarihinden itibaren)

   HESAP (Türkiye uygulaması)
     faiz   = kalan anapara × aylık faiz
     vergi  = faiz × (KKDF + BSMV)       ihtiyaç/taşıt: %15 + %15 · konut: 0 + 0 · ticari: 0 + %5
     Eşit taksit brüt oranla bulunur: r' = r × (1 + KKDF + BSMV),  P = A·r' / (1 − (1+r')^−n)
     Ödemesiz dönemde yalnız faiz + vergi ödenir, anapara azalmaz.
     Ara ödeme, tarihinden önceki son taksitten hemen sonra anaparadan düşer;
       mod 'vade'  → taksit aynı kalır, vade kısalır
       mod 'taksit'→ vade aynı kalır, taksit küçülür
   ================================================================== */

const KREDI_TUR = {
  ihtiyac: { ad: 'İhtiyaç kredisi', ik: '◍', kkdf: 15, bsmv: 15 },
  konut:   { ad: 'Konut kredisi',   ik: '⌂', kkdf: 0,  bsmv: 0 },
  tasit:   { ad: 'Taşıt kredisi',   ik: '◆', kkdf: 15, bsmv: 15 },
  egitim:  { ad: 'Eğitim kredisi',  ik: '✎', kkdf: 15, bsmv: 15 },
  ticari:  { ad: 'Ticari / KOBİ',   ik: '▣', kkdf: 0,  bsmv: 5 },
  kmh:     { ad: 'Taksitli KMH / diğer', ik: '◇', kkdf: 15, bsmv: 15 }
};
const KREDI_ODEME = {
  esit:   ['Eşit taksitli', 'Her ay aynı tutar (en yaygın)'],
  azalan: ['Azalan taksitli', 'Eşit anapara — taksit her ay biraz azalır'],
  balon:  ['Balon ödemeli', 'Aylık düşük taksit, sonda toplu ödeme'],
  elle:   ['Bankanın planını gir', 'Artan / değişken taksit — tutarları elle yaz']
};

const krY = (n) => Math.round((Number(n) || 0) * 100) / 100;
const krS = (v) => { const n = Number(v); return isFinite(n) ? n : 0; };

function krediAyEkle(iso, n) {
  const p = String(iso || '').split('-').map(Number);
  if (p.length < 3 || !p[0]) return null;
  const x = new Date(p[0], p[1] - 1 + n, 1);
  const son = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate();
  x.setDate(Math.min(p[2], son));
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}
function krediBugunISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
/* İŞ GÜNÜ — hafta sonu, sabit resmî tatiller ve (varsa) arayüzdeki tatil takvimi.
   Arife ve 28 Ekim öğleden sonra yarım gündür, bankalar açıktır → iş günü sayılır. */
const KREDI_SABIT_TATIL = ['01-01', '04-23', '05-01', '05-19', '07-15', '08-30', '10-29'];
function krediTatilMi(iso) {
  const d = new Date(iso + 'T12:00:00');
  if (d.getDay() === 0 || d.getDay() === 6) return true;
  if (KREDI_SABIT_TATIL.includes(iso.slice(5))) return true;
  if (typeof TATIL_TAKVIMI !== 'undefined') {
    for (const t of TATIL_TAKVIMI) {
      if ((t.tur !== 'resmi' && t.tur !== 'dini') || iso < t.bas || iso > t.bit) continue;
      if (iso === t.bas && /arife|öğleden sonra/i.test(t.not || '')) continue;
      return true;
    }
  }
  return false;
}
function krediIsGununeKaydir(iso) {
  let d = iso;
  for (let i = 0; i < 12 && krediTatilMi(d); i++) {
    const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + 1);
    d = `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  }
  return d;
}
function krediGunFarki(a, b) {
  const x = new Date(a + 'T12:00:00'), y = new Date(b + 'T12:00:00');
  return Math.round((y - x) / 86400000);
}
/* planın tarihleri: vade = sözleşmedeki gün, tarih = paranın çekileceği gün (iş gününe kaymış) */
function krediTarihleriKaydir(k, plan) {
  for (const s of plan) { s.vade = s.vade || s.tarih; s.kaydi = false; }
  if (k.isGunu === false) return plan;
  for (const s of plan) { const t = krediIsGununeKaydir(s.vade); if (t !== s.vade) { s.tarih = t; s.kaydi = true; } }
  return plan;
}

/* eşit taksit (annüite) */
function krediAnnuite(A, r, n) {
  if (n <= 0) return A;
  if (r <= 0) return A / n;
  return A * r / (1 - Math.pow(1 + r, -n));
}

/* --------------------------------------------------------------
   PLAN — taksit taksit ödeme tablosu
   döner: [{ no, tarih, taksit, anapara, faiz, kkdf, bsmv, kalan, odemesiz, balon, ara: [araOdeme] }]
   -------------------------------------------------------------- */
function krediPlan(k) {
  if (!k) return [];
  if (k.odemeTipi === 'elle') return krediElleTablo(k);
  const banka = krediBankaGecerli(k);
  if (banka) k = { ...k, ...banka.degis };             // bankanın rakamına eşitlenmiş hesap
  const A0 = Math.max(0, krS(k.anapara));
  const n0 = Math.max(1, Math.round(krS(k.vade) || 1));
  const r = Math.max(0, krS(k.faiz) / 100);
  const vKkdf = Math.max(0, krS(k.kkdf) / 100), vBsmv = Math.max(0, krS(k.bsmv) / 100);
  const rb = r * (1 + vKkdf + vBsmv);                  // vergili (brüt) aylık oran
  const g = Math.max(0, Math.min(n0 - 1, Math.round(krS(k.odemesizAy))));
  const balon = k.odemeTipi === 'balon' ? Math.max(0, Math.min(A0, krS(k.balon))) : 0;
  const ara = (k.araOdemeler || []).filter(a => krS(a.tutar) > 0.005 && a.tarih).slice().sort((a, b) => a.tarih.localeCompare(b.tarih));
  const ilk = k.ilkTaksit || krediBugunISO();
  const aylikEk = Math.max(0, krY(krS(k.aylikEk)));
  /* ilk dönem: kullandırımdan ilk taksite kadar geçen gün / 30 (yoksa tam bir ay) */
  const ilkGun = k.kullandirim && !k.ilkNormal ? Math.max(1, krediGunFarki(k.kullandirim, ilk)) : null;

  const plan = [];
  let kalan = A0;
  let n = n0;                       // toplam taksit sayısı (ara ödeme 'vade' modunda kısalabilir)
  let P = null;                     // eşit/balon: sabit taksit · azalan: sabit anapara payı
  const tazele = (i) => {           // i. taksitten itibaren kalan için taksiti yeniden hesapla
    const kalanAdet = Math.max(1, n - i);
    if (k.odemeTipi === 'azalan') P = kalan / kalanAdet;
    else if (k.odemeTipi === 'balon') P = krediAnnuite(kalan - balon / Math.pow(1 + rb, kalanAdet), rb, kalanAdet);
    else P = i === g && k.taksitSabit > 0 ? k.taksitSabit - aylikEk : krediAnnuite(kalan, rb, kalanAdet);
  };
  let ai = 0;
  for (let i = 0; i < 600 && kalan > 0.005; i++) {
    const tarih = krediAyEkle(ilk, i);
    if (i === g) tazele(i);
    /* taksitin anapara kısmı normal ay faiziyle bulunur; ilk ay uzun/kısaysa yalnız faiz farkı ilk taksite yansır */
    const faizAy = krY(kalan * r);
    let faiz = i === 0 && ilkGun ? krY(kalan * r * ilkGun / 30) : faizAy;
    const kkdf = krY(faiz * vKkdf), bsmv = krY(faiz * vBsmv);
    if (i === 0 && k.ilkFark) faiz = krY(faiz + k.ilkFark);
    let anapara;
    const odemesiz = i < g;
    if (odemesiz) anapara = 0;
    else if (k.odemeTipi === 'azalan') anapara = P;
    else anapara = P - faizAy - krY(faizAy * vKkdf) - krY(faizAy * vBsmv);
    anapara = krY(Math.max(0, anapara));
    const son = !odemesiz && (i >= n - 1 || anapara >= kalan - 0.005);
    if (son) {
      anapara = krY(kalan);                            // son taksit kuruş farkını ve balonu kapatır
      if (k.sonFark) faiz = krY(faiz + k.sonFark);
    }
    kalan = krY(kalan - anapara);
    const satir = { no: i + 1, tarih, taksit: krY(anapara + faiz + kkdf + bsmv + aylikEk), anapara, faiz, kkdf, bsmv, ek: aylikEk, kalan,
      odemesiz, balon: son && balon > 0.005, ara: [], taksitSonrasi: kalan, ilkGun: i === 0 ? ilkGun : null, ilkFark: i === 0 && !!k.ilkFark };
    plan.push(satir);
    if (son || kalan <= 0.005) break;
    /* bu taksitle bir sonraki arasında yapılan ara ödemeler */
    const sonraki = krediAyEkle(ilk, i + 1);
    let degisti = false;
    while (ai < ara.length && ara[ai].tarih < sonraki) {
      const a = ara[ai++];
      const dus = krY(Math.min(kalan, krS(a.tutar)));
      kalan = krY(kalan - dus);
      satir.ara.push({ ...a, dusen: dus });
      satir.kalan = kalan;
      degisti = true;
      if (a.mod === 'vade' && !(i + 1 < g)) {
        /* taksit aynı kalsın: bu taksitle kaç ayda biter? */
        if (k.odemeTipi === 'azalan') n = i + 1 + Math.max(1, Math.ceil(kalan / Math.max(0.01, P) - 1e-9));
        else {
          const hedefKalan = k.odemeTipi === 'balon' ? balon : 0;
          let say = 0, kk = kalan;
          while (kk > hedefKalan + 0.005 && say < 600) { kk = kk * (1 + rb) - P; say++; }
          n = i + 1 + Math.max(1, say);
        }
      }
    }
    /* 'taksit' modu: vade aynı, kalan anaparaya göre yeni (daha küçük) taksit */
    if (degisti && kalan > 0.005 && satir.ara.some(a => a.mod !== 'vade') && !(i + 1 < g)) tazele(i + 1);
  }
  return krediTarihleriKaydir(k, plan);
}

/* elle girilen banka planı: [{ tarih?, tutar, anapara? }] */
function krediElleTablo(k) {
  const satirlar = (k.elleTablo || []).filter(s => krS(s.tutar) > 0.005);
  const ilk = k.ilkTaksit || krediBugunISO();
  const anaparaVar = satirlar.some(s => krS(s.anapara) > 0.005);
  const A0 = krS(k.anapara) || (anaparaVar ? satirlar.reduce((a, s) => a + krS(s.anapara), 0) : 0);
  let kalan = A0;
  const plan = satirlar.map((s, i) => {
    const anapara = anaparaVar ? krY(krS(s.anapara)) : 0;
    const taksit = krY(s.tutar);
    if (anaparaVar) kalan = krY(Math.max(0, kalan - anapara));
    return { no: i + 1, tarih: s.tarih || krediAyEkle(ilk, i), taksit, anapara, faiz: anaparaVar ? krY(Math.max(0, taksit - anapara)) : 0,
      kkdf: 0, bsmv: 0, ek: 0, kalan: anaparaVar ? kalan : null, odemesiz: false, balon: false, ara: [] };
  });
  /* bankanın tablosunda tarih yazıyorsa zaten gerçek gündür; yalnız tarihsiz satırlar kaydırılır */
  if (satirlar.some(s => s.tarih)) { plan.forEach(s => { s.vade = s.tarih; s.kaydi = false; }); return plan; }
  return krediTarihleriKaydir(k, plan);
}

/* ------------------------------------------------------------------
   BANKAYLA EŞİTLEME — bilgiler doğru girildiği hâlde toplam tutmuyorsa
   Bankanın yazdığı toplam ve/veya aylık taksit verilir. Önce bilinen sebepler denenir (vergi faize dahil,
   ilk ay gün farkı, sigorta, yıllık oran); biri tutarsa söylenir. Sonra plan bankanın rakamına kuruşuna
   eşitlenir. Kullanıcının girdiği alanlar DEĞİŞMEZ; farklar k.bankaAyar.degis içinde durur ve "anahtar"
   (girilen bilgiler) değişirse kendiliğinden devre dışı kalır.
   ------------------------------------------------------------------ */
/* Faiz aylık ya da yıllık yazılabilir (k.faizTur: 'ay' | 'yil'); k.faiz her zaman AYLIK durur.
   Bankaların yazdığı yıllık akdi faiz = aylık × 12'dir (bileşik değil). */
function krediFaizAylik(oran, tur) {
  if (oran == null || oran === '') return null;
  return tur === 'yil' ? Math.round(krS(oran) / 12 * 1e8) / 1e8 : krS(oran);
}
function krediFaizYaz(aylik, tur) {
  if (aylik == null || aylik === '') return null;
  return tur === 'yil' ? Math.round(krS(aylik) * 12 * 1e4) / 1e4 : Math.round(krS(aylik) * 1e4) / 1e4;
}
function krediBankaAnahtar(k) {
  return ['anapara', 'vade', 'faiz', 'kkdf', 'bsmv', 'odemesizAy', 'balon', 'aylikEk'].map(a => krS(k[a]))
    .concat(k.odemeTipi || 'esit', k.kullandirim || '', k.ilkTaksit || '').join('|');
}
function krediBankaGecerli(k) {
  return k && k.bankaAyar && k.odemeTipi !== 'elle' && k.bankaAyar.anahtar === krediBankaAnahtar(k) ? k.bankaAyar : null;
}
/* eşit taksitten aylık net faiz (%) — yuvarlamadan; taksitler anaparayı karşılamıyorsa null */
function krediFaizCoz(A, n, P, vergi) {
  if (!(A > 0 && n > 0 && P > 0) || P * n < A - 0.005) return null;
  let lo = 0, hi = 5;
  for (let i = 0; i < 100; i++) { const m = (lo + hi) / 2; if (krediAnnuite(A, m * vergi, n) > P) hi = m; else lo = m; }
  return (lo + hi) / 2 * 100;
}
/* hedef: { toplam, taksit (yalnız eşit taksitli), kapsam: 'tum' | 'kalan' } → { ayar, once, sonra } ya da { hata } */
function krediBankaCoz(k, hedef, bugunIso) {
  const bugun = bugunIso || krediBugunISO();
  const esitMi = (k.odemeTipi || 'esit') === 'esit';
  const T = krY(hedef.toplam), P = esitMi ? krY(hedef.taksit) : 0, kalanMi = hedef.kapsam === 'kalan' && T > 0;
  const A = krS(k.anapara), n = Math.max(1, Math.round(krS(k.vade) || 1)), g = Math.max(0, Math.min(n - 1, Math.round(krS(k.odemesizAy))));
  if (k.odemeTipi === 'elle' || !(A > 0) || !(T > 0 || P > 0)) return { hata: 'Bankanın toplamını ya da aylık taksitini yaz.' };
  const tl = (x) => x.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ₺';
  const ham = { ...k, bankaAyar: null };
  const araT = kalanMi ? 0 : (k.araOdemeler || []).reduce((a, x) => a + krS(x.tutar) + krS(x.ucret), 0);
  const odendi = krediOdendiMi(ham, bugun);
  const olc = (z) => {
    const plan = krediPlan(kalanMi ? z : { ...z, isGunu: false });
    const duz = plan.filter(s => !s.odemesiz), tipik = duz.length > 1 && duz[0].no === 1 ? duz[1] : duz[0];
    return { plan, toplam: krY((kalanMi ? plan.filter(s => !odendi(s)) : plan).reduce((a, s) => a + s.taksit, 0) + araT), taksit: tipik ? tipik.taksit : 0 };
  };
  const once = olc(ham);
  if (kalanMi && !once.plan.some(s => !odendi(s))) return { hata: 'Ödenmemiş taksit görünmüyor — "başından sonuna toplam"ı seç.' };
  const tolT = Math.max(1, T * 0.0003), tolP = Math.max(0.05, P * 0.0003);
  const tutar = (m) => (!(T > 0) || Math.abs(m.toplam - T) <= tolT) && (!(P > 0) || Math.abs(m.taksit - P) <= tolP);

  /* 1) bilinen sebepler — en az değişiklikle tutan kazanır */
  const vergi = [
    [{ kkdf: 0, bsmv: 0 }, 'yazdığın faize vergiler (KKDF + BSMV) zaten dahil ya da bu kredide vergi yok; burada bir kez daha ekleniyordu'],
    [{ kkdf: 15, bsmv: 15 }, 'KKDF %15 + BSMV %15 eksik girilmiş'],
    [{ kkdf: 0, bsmv: 5 }, 'bu kredide yalnız %5 BSMV var, KKDF yok']
  ].filter(([z]) => z.kkdf !== krS(k.kkdf) || z.bsmv !== krS(k.bsmv));
  const ilk = k.kullandirim ? [[{ ilkNormal: true }, 'banka ilk ayı tam ay sayıyor; burada gün farkı için fazladan faiz ekleniyordu']] : [];
  const ek = krS(k.aylikEk) > 0 ? [[{ aylikEk: 0 }, 'bankanın rakamında aylık sigorta / ücret yok']] : [];
  const yil = krS(k.faiz) >= 12 ? [[{ faiz: krS(k.faiz) / 12 }, 'yazdığın faiz yıllık; aylığı bunun 12\'de biri (faiz türünü "Yıllık" seç)']] : [];
  const secenek = [];
  for (const a of [null, ...vergi]) for (const b of [null, ...ilk]) for (const c of [null, ...ek]) for (const e of [null, ...yil]) secenek.push([a, b, c, e].filter(Boolean));
  secenek.sort((a, b) => a.length - b.length);
  let secilen = secenek.find(l => tutar(olc(Object.assign({}, ham, ...l.map(z => z[0])))));
  let v = Object.assign({}, ham, ...(secilen || []).map(z => z[0])), neden = secilen ? secilen.map(z => z[1]).join('; ') : '', P1 = P;
  if (secilen && !secilen.length) neden = 'hesap zaten bankayla aynı, yalnız kuruş yuvarlaması farklıydı';
  /* ilk ayın gün farkını bütün taksitlere eşit yayan bankalar */
  if (!secilen && esitMi && k.kullandirim && k.ilkTaksit && !g && !(k.araOdemeler || []).length) {
    const gun = Math.max(1, krediGunFarki(k.kullandirim, k.ilkTaksit));
    for (const w of [null, ...vergi]) {
      const z = w ? w[0] : { kkdf: krS(k.kkdf), bsmv: krS(k.bsmv) }, rb = krS(k.faiz) / 100 * (1 + (z.kkdf + z.bsmv) / 100);
      const py = krY(krediAnnuite(A, rb, n) * (1 + rb * gun / 30) / (1 + rb) + krS(k.aylikEk));
      if (kalanMi || (T > 0 && Math.abs(py * n - T) > tolT + n * 0.01) || (P > 0 && Math.abs(py - P) > tolP)) continue;
      secilen = [w].filter(Boolean); v = { ...ham, ...z, ilkNormal: true }; P1 = P > 0 ? P : krY(T / n);
      neden = `banka ilk ayın ${gun} günlük faizini bütün taksitlere eşit yayıyor` + (w ? '; ' + w[1] : '');
      break;
    }
  }

  /* 2) kuruşuna eşitle */
  const vg = 1 + (krS(v.kkdf) + krS(v.bsmv)) / 100;
  if (P1 > 0) {
    const fz = krediFaizCoz(A, n - g, P1 - krS(v.aylikEk), vg);
    if (fz == null) return { hata: `${n - g} × ${tl(P1)} = ${tl(P1 * (n - g))}, çekilen ${tl(A)} tutarın altında kalıyor. Taksiti, vadeyi ya da çekilen tutarı kontrol et.` };
    v = { ...v, faiz: fz, taksitSabit: P1 };
    if (T > 0) {
      let fark = krY(T - olc(v).toplam);
      if (Math.abs(fark) > 1 && !v.ilkNormal) { v.ilkNormal = true; fark = krY(T - olc(v).toplam); }
      const m = olc(v);
      if (Math.abs(fark) >= P1 || (fark < 0 && -fark > m.plan[0].faiz)) {
        const adet = T / P1, tam = Math.round(adet);
        return { hata: `Taksit ile toplam birbirini tutmuyor: ${tl(P1)} taksitle toplam ${tl(m.toplam)} olur, sen ${tl(T)} yazdın.`
          + (!kalanMi && tam !== n && Math.abs(adet - tam) < 0.02 ? ` Bu toplam ${tam} taksit ediyor — vadeyi ${n} yazmışsın.` : ' Vadeyi ve çekilen tutarı kontrol et.') };
      }
      if (Math.abs(fark) <= 1 || (kalanMi && odendi(m.plan[0]))) v.sonFark = fark;
      else {                                           // asıl fark ilk taksitte, kuruş yuvarlaması sonda
        v.ilkFark = !g && !araT && !kalanMi ? krY(T - P1 * n) : fark;
        v.sonFark = krY(T - olc(v).toplam);
      }
    }
  } else {
    const f = (r) => olc({ ...v, faiz: r }).toplam;
    if (f(0) > T + 0.005) return { hata: `Bankanın toplamı (${tl(T)}) faizsiz ödemenin (${tl(f(0))}) bile altında. Çekilen tutarı${kalanMi ? ', ödenen taksit sayısını' : ''} ve vadeyi kontrol et${kalanMi ? '' : '; bu rakam kalan borçsa "Bankayla eşitle"de "Bugünden sonra kalan taksitler"i seç'}.` };
    let lo = 0, hi = 100;
    if (f(hi) < T) return { hata: 'Bu toplam çok yüksek; rakamı kontrol et.' };
    for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (f(m) > T) hi = m; else lo = m; }
    v = { ...v, faiz: lo };
    v.sonFark = krY(T - olc(v).toplam);
    if (Math.abs(v.sonFark) > 5) return { hata: 'Bu toplam ara ödemelerle tam eşitlenemiyor. Aylık taksiti de yaz ya da bankanın ödeme planını gir.' };
  }
  const sonra = olc(v);
  if (!secilen) neden = `yazdığın bilgiler bankanın rakamını vermiyor: banka aylık %${v.faiz.toLocaleString('tr-TR', { maximumFractionDigits: 3 })} faize denk geliyor, senin yazdığın faiz aylık %${krS(k.faiz).toLocaleString('tr-TR', { maximumFractionDigits: 3 })}. Faizi, çekilen tutarı ve vergileri sözleşmeden kontrol et`;
  const degis = {};
  for (const a of ['faiz', 'kkdf', 'bsmv', 'aylikEk', 'ilkNormal', 'taksitSabit', 'ilkFark', 'sonFark']) if (v[a] !== ham[a] && v[a] != null) degis[a] = v[a];
  return { once, sonra, ayar: { anahtar: krediBankaAnahtar(k), degis, toplam: T || null, taksit: P || null, kapsam: kalanMi ? 'kalan' : 'tum', neden, sebepBulundu: !!secilen } };
}

/* GERÇEK YILLIK MALİYET — hesaba geçen paraya göre (kesintiler, sigorta, vergi dahil) iç verim oranı.
   akis: [{ ay (kullandırımdan ay cinsinden), tutar }] · aylık oran bulunur, yıllığa bileşik çevrilir */
function krediYillikMaliyet(eleGecen, akis) {
  const top = akis.reduce((a, x) => a + x.tutar, 0);
  if (!(eleGecen > 0) || !(top > eleGecen)) return null;
  const f = (r) => akis.reduce((a, x) => a + x.tutar / Math.pow(1 + r, x.ay), 0) - eleGecen;
  let lo = 0, hi = 1;
  for (let i = 0; i < 100; i++) { const m = (lo + hi) / 2; if (f(m) > 0) lo = m; else hi = m; }
  const aylik = (lo + hi) / 2;
  return { aylik: aylik * 100, yillik: (Math.pow(1 + aylik, 12) - 1) * 100 };
}

/* KREDİ ORTAKLARI — krediden başkasına verilen kısım. Kişi her taksitin "oran" kadarını öder.
   Ay tikleri (tahsilat.no) o aya yazılır; diğer ödemeler eski aydan başlayarak dağıtılır.
   satirlar: SENİN ara ödemelerin olmadan plan — erken ödeme yapman ortağın borcunu azaltmaz. */
function krediPayDurum(k, pay, satirlar, bugun) {
  const oran = Math.max(0, Math.min(1, krS(pay.oran)));
  const bas = pay.bas || '0000-00-00';
  const sira = satirlar.filter(s => s.tarih >= bas).map(s => ({ no: s.no, tarih: s.tarih, beklenen: krY(s.taksit * oran), odenen: 0, tikli: false }));
  let kasa = 0, tahsil = 0;
  for (const t of (pay.tahsilatlar || [])) {
    let tut = krS(t.tutar); tahsil += tut;
    const s = t.no != null ? sira.find(z => z.no === t.no) : null;
    if (s) { const d = Math.max(0, Math.min(tut, krY(s.beklenen - s.odenen))); s.odenen = krY(s.odenen + d); s.tikli = true; tut -= d; }
    kasa += tut;
  }
  kasa = krY(kasa); tahsil = krY(tahsil);
  for (const s of sira) { const d = Math.max(0, Math.min(kasa, krY(s.beklenen - s.odenen))); s.odenen = krY(s.odenen + d); kasa = krY(kasa - d); }
  for (const s of sira) { s.kalan = krY(s.beklenen - s.odenen); s.odendi = s.kalan <= 0.005; s.gecikti = !s.odendi && s.tarih < bugun; }
  const toplam = krY(sira.reduce((a, s) => a + s.beklenen, 0));
  const gelen = sira.filter(s => s.tarih <= bugun);
  const siradaki = sira.find(s => !s.odendi) || null;
  return { pay, oran, sira, toplam, tahsil, fazla: kasa, vadesiGelen: krY(gelen.reduce((a, s) => a + s.beklenen, 0)),
    gecikmis: krY(gelen.reduce((a, s) => a + s.kalan, 0)),
    kalan: krY(sira.reduce((a, s) => a + s.kalan, 0)), odenenAy: sira.filter(s => s.odendi).length, siradaki, bitti: !siradaki };
}
/* Ortağın payı: baştan ortaksa verilen ÷ hesaba geçen para (kesintiyi de paylaşır);
   sonradan ortak olduysa o günkü kalan anaparaya oranı (yalnız kalan taksitleri öder, verdiğin para faiziyle tam döner). */
function krediPayOrani(x, verilen, bas) {
  const taban = x.eleGecen || x.anapara, v = krS(verilen);
  if (!(v > 0) || !(taban > 0)) return 0;
  const i = bas ? x.payPlan.findIndex(s => s.tarih >= bas) : 0;
  if (i <= 0) return v / taban;
  if (x.anaparaBilinir) { const kalan = krS(x.payPlan[i - 1].kalan); return kalan > 0.005 ? v / kalan : 0; }
  const tum = x.payPlan.reduce((a, s) => a + s.taksit, 0), son = x.payPlan.slice(i).reduce((a, s) => a + s.taksit, 0);
  return son > 0 ? v * (tum / taban) / son : 0;
}

/* --------------------------------------------------------------
   DURUM — bugün itibarıyla ne ödendi, ne kaldı
   -------------------------------------------------------------- */
/* taksit ödenmiş sayılır mı */
function krediOdendiMi(k, bugun) {
  const acilis = Math.max(0, Math.round(krS(k.acilisOdenen))), elle = k.odenen || {};
  return (s) => s.no <= acilis || elle[s.no] != null || (k.otomatik !== false && s.tarih <= bugun) || !!k.kapandi;
}
function krediDurum(k, bugunIso) {
  const bugun = bugunIso || krediBugunISO();
  const plan = krediPlan(k);
  const elle = k.odenen || {};
  const odendiMi = krediOdendiMi(k, bugun);
  const satirlar = plan.map(s => {
    const odendi = odendiMi(s);
    const gecikti = !odendi && s.tarih < bugun;
    return { ...s, odendi, gecikti, odenmeAt: elle[s.no] || null, bugun: s.tarih === bugun };
  });
  const odenenler = satirlar.filter(s => s.odendi), kalanlar = satirlar.filter(s => !s.odendi);
  const sum = (l, f) => krY(l.reduce((a, s) => a + (krS(s[f]) || 0), 0));
  const araToplam = krY((k.araOdemeler || []).reduce((a, x) => a + krS(x.tutar) + krS(x.ucret), 0));
  const elleMi = k.odemeTipi === 'elle';
  const anaparaBilinir = !elleMi || satirlar.some(s => s.anapara > 0.005);
  const A0 = krS(k.anapara) || sum(satirlar, 'anapara');
  /* kalan anapara: son ödenen taksitten sonraki bakiye (ara ödemeler dahil) */
  const sonOdenen = odenenler[odenenler.length - 1];
  const kalanAnapara = k.kapandi ? 0 : anaparaBilinir ? (sonOdenen ? krS(sonOdenen.kalan) : A0) : null;
  const siradaki = kalanlar[0] || null;
  const toplamOdeme = krY(sum(satirlar, 'taksit') + araToplam);
  /* kesinti: hesaba daha az geçtiyse fark; geçmediyse cepten ödenen masraf */
  const eleGecenGirildi = krS(k.eleGecen) > 0;
  const A00 = krS(k.anapara) || sum(satirlar, 'anapara');
  const kesinti = krY(eleGecenGirildi ? Math.max(0, A00 - krS(k.eleGecen)) : krS(k.masraf));
  const eleGecen = krY(eleGecenGirildi ? krS(k.eleGecen) : Math.max(0, A00 - krS(k.masraf)));
  const ekToplam = sum(satirlar, 'ek');
  const gercekMaliyet = eleGecen > 0 ? krY(toplamOdeme - eleGecen) : null;
  const t0 = k.kullandirim || null;
  const ayOf = (iso, i) => t0 ? Math.max(0.03, krediGunFarki(t0, iso) / (365 / 12)) : i + 1;
  const akis = satirlar.map((s, i) => ({ ay: ayOf(s.tarih, i), tutar: s.taksit }))
    .concat((k.araOdemeler || []).filter(a => a.tarih).map(a => {
      const sonra = satirlar.findIndex(s => s.tarih > a.tarih);
      return { ay: t0 ? ayOf(a.tarih) : Math.max(0.03, (sonra < 0 ? satirlar.length : sonra) + 0.5), tutar: krS(a.tutar) + krS(a.ucret) };
    }));
  /* bloke: başta kullanamazsın, çözülünce geri gelir → maliyeti artırmaz, yıllık oranı yükseltir */
  const bloke = krY(Math.max(0, Math.min(krS(k.bloke), eleGecen)));
  const blokeTarih = bloke > 0 ? (k.kapandi && k.kapandi.tarih && !k.blokeTarih ? k.kapandi.tarih : k.blokeTarih || (satirlar.length ? satirlar[satirlar.length - 1].tarih : null)) : null;
  if (bloke > 0 && blokeTarih) {
    const j = satirlar.findIndex(s => s.tarih >= blokeTarih);
    akis.push({ ay: ayOf(blokeTarih, j < 0 ? satirlar.length - 1 : j), tutar: -bloke });
  }
  const ymo = (k.odemeTipi === 'elle' && !anaparaBilinirMi(k, satirlar)) && !eleGecenGirildi ? null : krediYillikMaliyet(eleGecen - bloke, akis);
  const payPlan = (k.araOdemeler || []).length ? krediPlan({ ...k, araOdemeler: [] }) : satirlar;
  const paylar = (k.paylar || []).map(p => krediPayDurum(k, p, payPlan, bugun));
  const payOran = Math.min(1, paylar.reduce((a, p) => a + p.oran, 0));
  const toplamFaiz = krY(sum(satirlar, 'faiz') + sum(satirlar, 'kkdf') + sum(satirlar, 'bsmv'));
  const odenenTutar = krY(sum(odenenler, 'taksit') + araToplam);
  const kalanTutar = k.kapandi ? 0 : sum(kalanlar, 'taksit');
  const geciken = satirlar.filter(s => s.gecikti);
  const taksitler = satirlar.filter(s => !s.odemesiz).map(s => s.taksit);
  const tip = k.odemeTipi || 'esit';
  return {
    plan: satirlar, siradaki, geciken, gecikenTutar: sum(geciken, 'taksit'),
    adet: satirlar.length, odenenAdet: odenenler.length, kalanAdet: k.kapandi ? 0 : kalanlar.length,
    anapara: krY(A0), kalanAnapara: kalanAnapara == null ? null : krY(kalanAnapara), anaparaBilinir,
    toplamOdeme, toplamFaiz, odenenTutar, kalanTutar,
    kalanFaiz: k.kapandi ? 0 : krY(sum(kalanlar, 'faiz') + sum(kalanlar, 'kkdf') + sum(kalanlar, 'bsmv')),
    ilkTaksit: satirlar[0] ? satirlar[0].tarih : null, sonTaksit: satirlar.length ? satirlar[satirlar.length - 1].tarih : null,
    yuzde: k.kapandi ? 100 : krediOdenenYuzde(odenenler, satirlar),
    enYuksekTaksit: taksitler.length ? Math.max(...taksitler) : 0, enDusukTaksit: taksitler.length ? Math.min(...taksitler) : 0,
    azalan: tip === 'azalan' || (tip === 'elle' && taksitler.length > 1 && taksitler[0] > taksitler[taksitler.length - 1] + 0.5),
    araToplam, bitti: !!k.kapandi || !kalanlar.length, tip,
    kesinti, eleGecen, bloke, blokeTarih, ekToplam, gercekMaliyet, ymo, kaydi: satirlar.filter(s => s.kaydi).length,
    paylar, payOran, benimPayim: krY(1 - payOran),
    benimKalan: krY(Math.max(0, kalanTutar - paylar.reduce((a, p) => a + p.sira.filter(z => kalanlar.some(s => s.no === z.no)).reduce((b, z) => b + z.beklenen, 0), 0))),
    payPlan, banka: krediBankaGecerli(k),
    payAlacak: krY(paylar.reduce((a, p) => a + p.kalan, 0)), payGecikmis: krY(paylar.reduce((a, p) => a + p.gecikmis, 0))
  };
}
function anaparaBilinirMi(k, satirlar) { return k.odemeTipi !== 'elle' || satirlar.some(s => s.anapara > 0.005); }
function krediOdenenYuzde(odenenler, satirlar) {
  const tum = satirlar.reduce((a, s) => a + s.taksit, 0);
  return tum > 0 ? Math.min(100, odenenler.reduce((a, s) => a + s.taksit, 0) / tum * 100) : 0;
}

/* bir ayın (YYYY-MM) taksitleri — takvim, akış, ay özeti kullanır */
function krediAyTaksitleri(k, ay, durum) {
  const x = durum || krediDurum(k);
  return x.plan.filter(s => s.tarih && s.tarih.slice(0, 7) === ay);
}
/* tek bir güne düşen taksit */
function krediGunTaksiti(k, iso, durum) {
  const x = durum || krediDurum(k);
  return x.plan.find(s => s.tarih === iso) || null;
}

/* tür seçilince önerilen vergiler */
function krediVergiOner(tur) { const t = KREDI_TUR[tur] || KREDI_TUR.ihtiyac; return { kkdf: t.kkdf, bsmv: t.bsmv }; }

/* elle plan: yapıştırılan metni satırlara çevir — "15.12.2026  12.345,67" ya da yalnızca tutar */
function krediTabloOku(metin) {
  const out = [];
  for (const ham of String(metin || '').split(/\r?\n/)) {
    const satir = ham.trim();
    if (!satir) continue;
    let tarih = null;
    const t1 = satir.match(/(\d{1,2})[./-](\d{1,2})[./-](\d{4})/), t2 = satir.match(/(\d{4})-(\d{2})-(\d{2})/);
    let kalanMetin = satir;
    if (t2) { tarih = `${t2[1]}-${t2[2]}-${t2[3]}`; kalanMetin = satir.replace(t2[0], ' '); }
    else if (t1) { tarih = `${t1[3]}-${t1[2].padStart(2, '0')}-${t1[1].padStart(2, '0')}`; kalanMetin = satir.replace(t1[0], ' '); }
    const sayilar = (kalanMetin.match(/-?\d[\d.,]*/g) || []).map(krediSayiOku).filter(v => v != null && v > 0.005);
    if (!sayilar.length) continue;
    /* taksit no (küçük tam sayı) baştaysa atla */
    if (sayilar.length > 1 && Number.isInteger(sayilar[0]) && sayilar[0] <= 600 && !/[.,]/.test((kalanMetin.match(/\d[\d.,]*/) || [''])[0])) sayilar.shift();
    out.push({ tarih, tutar: krY(sayilar[0]), anapara: sayilar.length > 1 ? krY(sayilar[1]) : null });
  }
  return out;
}
/* "12.345,67" · "12,345.67" · "12345.67" · "1.234" */
function krediSayiOku(s) {
  let t = String(s || '').replace(/[^\d.,-]/g, '');
  if (!t) return null;
  const sonV = t.lastIndexOf(','), sonN = t.lastIndexOf('.');
  if (sonV > -1 && sonN > -1) {
    if (sonV > sonN) t = t.replace(/\./g, '').replace(',', '.');
    else t = t.replace(/,/g, '');
  } else if (sonV > -1) {
    t = (t.length - sonV - 1) === 3 && t.split(',').length > 2 ? t.replace(/,/g, '') : t.replace(/\./g, '').replace(',', '.');
  } else if (sonN > -1) {
    const parca = t.split('.');
    if (parca.length > 2 || (parca[1] && parca[1].length === 3)) t = t.replace(/\./g, '');
  }
  const n = parseFloat(t);
  return isFinite(n) ? n : null;
}

if (typeof module !== 'undefined' && module.exports) module.exports = { krediFaizAylik, krediFaizYaz, krediPlan, krediDurum, krediBankaCoz, krediPayOrani, krediSayiOku, krediTabloOku, KREDI_TUR };
