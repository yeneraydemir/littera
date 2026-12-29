/* ==================================================================
   LITTERA · KREDİ KARTI (v3) — DEFTER MODELİ

   Tek doğru kaynak: KAYITLAR. Kartın bütün rakamları senin girdiğin
   işlemlerden hesaplanır; bankadaki rakamlar yalnızca KARŞILAŞTIRMA
   içindir ("kayıtlarına göre 15.000, banka 20.000 → 5.000 eksik").

   c.defter = {
     v: 3,
     baslangicAy: 'YYYY-MM'   açılış ekstresi (geçişte son kesilen ekstre)
     acilis: { donemBorcu, asgari, kesimSonrasi, bakiye, nakitAvans }
               açılış ekstresinden kalan borç, kalan asgari, kesimden sonra
               yapılmış harcamalar, karttaki yüklü para
     islemler: [ ...kayıt ],
     asgariSabit: { 'YYYY-MM': tutar }   bankanın söylediği asgari (karşılaştırmadan)
     banka: { at, kalanDonem, kalanAsgari, guncel, toplam, kullanilabilir, ekstre }
     sonKesimBildirim: 'YYYY-MM'
   }

   KAYIT TÜRLERİ
     harcama   tutar = toplam · adet 1 = tek çekim, 2+ = taksit · ekstreAy = ilk ekstre
     iade      kart hesabına geri gelen para (ekstreden düşer)
     avans     nakit avans (nakit faizi işler)
     faiz      faiz / ücret / komisyon
     duzeltme  bankayla karşılaştırma farkı (+/−) · taksit:true ise gelecek taksit sayılır
     odeme     kart borcu ödemesi · cikis: 'bakiye' | 'b:<birikimId>' | ''
     yukleme   karta para yatırma (kart bakiyesi) — borca uygulamak için "Borç Öde"
               Yükleme kullanılabilir limiti ARTIRMAZ; limit yalnızca borç ödenince açılır.

   EKSTRE MANTIĞI (bankanın yaptığı gibi)
     • Kesim gününden önceki işlem o ayın, kesim günü ve sonrası sıradaki ayın ekstresine yazılır.
     • Taksitin her parçası art arda ekstrelere yazılır.
     • Ekstre (S) dönem borcu = önceki ekstreden kalan + S'ye yazılan işlemler.
     • Asgari = dönem borcu × %20 (limit ≤ 100.000) / %40 (üstü) — BDDK 1 Ekim 2026 kararı; banka farklı derse sabitlenir.
     • Kesim(S)'den sonraki her ödeme, S'nin kalan asgarisini VE kalan dönem borcunu
       aynı anda düşürür. Asgari bitince ödeme yalnızca dönem borcundan düşer;
       dönem borcu da bitince fazlası kesim sonrası harcamalardan düşer (güncel borç).
   ================================================================== */

const KART_TUR = {
  harcama:  ['🛍', 'Harcama'],
  iade:     ['↩', 'İade'],
  avans:    ['💵', 'Nakit avans'],
  faiz:     ['％', 'Faiz / ücret'],
  duzeltme: ['⚖', 'Banka farkı'],
  odeme:    ['✓', 'Ödeme'],
  yukleme:  ['＋', 'Karta yükleme'],
  cekim:    ['↗', 'Karttan para çekme']
};
const KART_TAKSITLER = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 15, 18, 24, 36];
const kAdet = (r) => Math.max(1, Math.round(Number(r && r.adet) || 1));
const kSay = (v) => { const n = Number(v); return isFinite(n) ? n : 0; };

/* ---------------- tarih: kesim ve son ödeme ---------------- */
function kesimGunu(c) {
  const d = (c && c.statementDate) ? parseD(c.statementDate) : null;
  return d ? d.getDate() : 5;
}
function ayGunu(ayKey, gun) {
  const [y, m] = String(ayKey).split('-').map(Number);
  return new Date(y, m - 1, Math.min(gun, new Date(y, m, 0).getDate()));
}
function kesimTarihiAy(c, ayKey) { return toISO(ayGunu(ayKey, kesimGunu(c))); }
/* Formlarda kesim ve son ödeme yalnızca "ayın günü" (1–31) olarak seçilir. Veride yine tarih olarak durur
   (motor yalnızca günü kullanır): o günün bugünden itibaren ilk geldiği tarih saklanır. */
function kartGunu(iso) { const d = parseD(iso); return d ? String(d.getDate()) : ''; }
function kartGunTarih(gun) {
  const g = parseInt(gun, 10);
  if (!(g >= 1 && g <= 31)) return '';
  const t = today0();
  for (let i = 0; i < 14; i++) {
    const d = new Date(t.getFullYear(), t.getMonth() + i, g);
    if (d.getDate() === g && d >= t) return toISO(d);
  }
  return '';
}
function kartGunSecenek(bos) { return [['', bos], ...Array.from({ length: 31 }, (_, i) => [String(i + 1), String(i + 1)])]; }
/* form değerlerindeki gün sayısını (ör. "15") tarihe çevirir; başka alanlara dokunmaz */
function kartGunCevir(v) {
  const o = { ...(v || {}) };
  for (const k of ['statementDate', 'dueDate']) if (k in o && /^\d{1,2}$/.test(String(o[k] == null ? '' : o[k]).trim())) o[k] = kartGunTarih(o[k]);
  return o;
}
/* bu tarihte en son kesilmiş ekstrenin ayı */
function kesimAyiTarih(c, tarih) {
  let d = tarih instanceof Date ? tarih : (typeof tarih === 'string' ? parseD(tarih) : new Date(tarih));
  if (!d || isNaN(d)) d = today0();
  const k = ayAnahtar(d);
  return d.getDate() >= ayGunu(k, kesimGunu(c)).getDate() ? k : ayKaydir(k, -1);
}
function kesimAyi(c) { return kesimAyiTarih(c, today0()); }
/* bu tarihte yapılan işlem hangi ekstreye yazılır */
function harcamaEkstreAyi(c, tarih) { return ayKaydir(kesimAyiTarih(c, tarih), 1); }
/* S ekstresinin son ödeme tarihi.
   Sözleşme (N.4): son ödeme günü hafta sonuna ya da resmî tatile denk gelirse
   kendiliğinden BİR ÖNCEKİ iş günü olur. */
function sonOdemeTarihi(c, ayKey) {
  const kd = ayGunu(ayKey, kesimGunu(c));
  const g = c && c.dueDate ? parseD(c.dueDate) : null;
  const ham = !g ? toISO(new Date(kd.getFullYear(), kd.getMonth(), kd.getDate() + (semaOf(c).sonOdemeGun || 10)))
    : toISO((() => { const ayni = ayGunu(ayKey, g.getDate()); return ayni > kd ? ayni : ayGunu(ayKaydir(ayKey, 1), g.getDate()); })());
  return kartOncekiIsGunu(ham);
}
function kartOncekiIsGunu(iso) {
  if (typeof krediTatilMi !== 'function') return iso;
  let d = iso;
  for (let i = 0; i < 12 && krediTatilMi(d); i++) {
    const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() - 1);
    d = toISO(x);
  }
  return d;
}
/* Kartın aylık faiz oranları (%) — elle girilen varsa o, yoksa faiz şemasından o tarihte geçerli olan.
   gecikme = akdi + şemanın gecikme eki (1 Aralık 2026'dan itibaren +%0,30); nakit avans kendi oranları. */
function kartFaizOranlari(c, donem, iso) {
  const sema = semaOf(c, iso);
  const elle = (k) => c && c[k] != null && c[k] !== '' ? kSay(c[k]) : null;
  const akdi = akdiOraniBul(c, Math.max(0, kSay(donem)), iso);
  const nakit = elle('cashRate') != null ? elle('cashRate') : (sema.nakit != null ? sema.nakit : akdi);
  const gecikme = elle('gecikmeRate') != null ? elle('gecikmeRate') : akdi + (sema.gecikmeEk || 0);
  const nakitGecikme = elle('cashRate') != null ? nakit + (sema.gecikmeEk || 0) : (sema.nakitGecikme != null ? sema.nakitGecikme : nakit + (sema.gecikmeEk || 0));
  return { akdi, nakit, gecikme, nakitGecikme };
}

/* ASGARİ ÖDEME ORANI — müşteri limitine göre (bankadaki tüm kartlarının toplam limiti;
   kartta ayrıca girilmediyse kart limiti). 21 Kasım 2026'dan itibaren üç kademe:
   ≤100.000 %20 · 100.000–200.000 %30 · >200.000 %40. Öncesinde ≤100.000 %20, üstü %40.
   ayKey verilirse o ekstrenin kesim tarihindeki kural kullanılır. */
const ASGARI_UC_KADEME = '2026-11-21';
function kartMusteriLimiti(c) {
  const m = kSay(c && c.musteriLimiti);
  return m > 0.005 ? m : Math.max(0, kSay(c && c.limit));
}
function asgariOrani(c, ayKey) {
  const sabit = semaOf(c).asgari;      // ticari kart: limitten bağımsız
  if (sabit) return sabit / 100;
  const s = D.settings || {}, L = kartMusteriLimiti(c);
  const t1 = Number(s.minRatioThreshold) || 100000, t2 = Number(s.minRatioThreshold2) || 200000;
  const dusuk = Number(s.minRatio) || 20, orta = Number(s.minRatioMid) || 30, yuksek = Number(s.minRatioHigh) || 40;
  const kesim = ayKey && c && c.statementDate ? kesimTarihiAy(c, ayKey) : null;
  if (kesim && kesim < ASGARI_UC_KADEME) return (L > t1 ? yuksek : dusuk) / 100;
  return (L <= t1 ? dusuk : L <= t2 ? orta : yuksek) / 100;
}

/* ---------------- defter ---------------- */
function kartDefter(c) {
  if (!c.defter || c.defter.v !== 3) kartGoc(c);
  const d = c.defter;
  d.islemler = d.islemler || [];
  d.acilis = d.acilis || {};
  d.asgariSabit = d.asgariSabit || {};
  return d;
}
function acilisVarMi(d) {
  const a = d.acilis || {};
  return ['donemBorcu', 'asgari', 'kesimSonrasi', 'nakitAvans', 'odenen'].some(k => Math.abs(kSay(a[k])) > 0.005);
}

/* ---------------- GİRİLMEMİŞ TAKSİT BORCU ----------------
   Banka "toplam borç" diyor ama taksitlerin hepsini henüz girmedin: aradaki fark
   d.taksitAcik = { tutar, ay, at, haric } olarak tutulur ve toplam borca sayılır.
   O tarihten önce alınmış (bankada zaten olan) taksitli alışverişleri girdikçe azalır. */
function kartMevcutTaksitMi(r, ta) {
  if (r.mevcutTaksit != null) return !!r.mevcutTaksit;
  return (r.at || 0) <= (ta.at || 0);
}
function kartGirilmemisTaksit(ta, islemler) {
  if (!ta || !(kSay(ta.tutar) > 0.005)) return { kalan: 0, girilen: 0 };
  const haric = new Set(ta.haric || []);
  let girilen = 0;
  for (const r of islemler) {
    if (r.tur !== 'harcama' || kAdet(r) < 2 || haric.has(r.id) || !kartMevcutTaksitMi(r, ta)) continue;
    const adet = kAdet(r), yazilan = Math.max(0, Math.min(adet, ayFarki(r.ekstreAy, ta.ay) + 1));
    const parca = yuvarla(kSay(r.tutar) / adet), son = yuvarla(kSay(r.tutar) - parca * (adet - 1));
    for (let j = Math.max(yazilan, Number(r.atla) || 0); j < adet; j++) girilen += j === adet - 1 ? son : parca;
  }
  return { kalan: Math.max(0, yuvarla(kSay(ta.tutar) - girilen)), girilen: yuvarla(girilen) };
}

/* ---------------- MOTOR ----------------
   opts.ek    : önizleme için eklenecek kayıtlar
   opts.haric : önizlemede hariç tutulacak kayıt id'si (düzenlenen)
   opts.asgariSabit : önizleme için geçici asgari sabitleri            */
function kartMotor(c, opts = {}) {
  const d = kartDefter(c);
  const bugun = today0();
  const cur = kesimAyiTarih(c, bugun);
  const sira = ayKaydir(cur, 1);
  let islemler = d.islemler;
  if (opts.haric) islemler = islemler.filter(r => r.id !== opts.haric);
  if (opts.ek) islemler = islemler.concat(opts.ek);
  const acilisli = acilisVarMi(d);
  const sabit = { ...d.asgariSabit, ...(opts.asgariSabit || {}) };
  const L = Math.max(0, kSay(c.limit));
  const oran = asgariOrani(c, cur);

  /* başlangıç ekstresi: açılış varsa o; yoksa en eski kayıt */
  let bas = d.baslangicAy || cur;
  if (!acilisli) {
    for (const r of islemler) {
      const a = r.tur === 'odeme' ? kesimAyiTarih(c, r.at) : r.ekstreAy;
      if (a && ayFarki(a, bas) > 0) bas = a;
    }
  }

  /* ---- ekstrelere yazılanlar ---- */
  const yazi = new Map();
  const yaz = (ay, p) => { if (!yazi.has(ay)) yazi.set(ay, []); yazi.get(ay).push(p); };
  const acilis = d.acilis || {};
  if (kSay(acilis.donemBorcu)) yaz(bas, { tur: 'devir', tutar: kSay(acilis.donemBorcu), ad: 'Açılış — ekstreden kalan borç' });
  if (kSay(acilis.kesimSonrasi)) yaz(ayKaydir(bas, 1), { tur: 'devir', tutar: kSay(acilis.kesimSonrasi), ad: 'Açılış — kesimden sonraki harcamalar' });
  const kayitDisi = new Set();           // açılışa dahil sayılan (yazılmayan) kayıt parçaları
  for (const r of islemler) {
    if (!KART_TUR[r.tur] || r.tur === 'odeme' || r.tur === 'yukleme' || r.tur === 'cekim') continue;
    const isaret = r.tur === 'iade' ? -1 : 1;
    const adet = (r.tur === 'harcama' || r.tur === 'duzeltme') ? kAdet(r) : 1;
    /* parçalar kuruşa yuvarlanır, kalan kuruş son taksite eklenir — toplam birebir korunur */
    const parca = yuvarla(kSay(r.tutar) / adet), sonParca = yuvarla(kSay(r.tutar) - parca * (adet - 1));
    for (let j = 0; j < adet; j++) {
      const ay = ayKaydir(r.ekstreAy, j);
      if (j < (Number(r.atla) || 0)) { kayitDisi.add(r.id + ':' + j); continue; }   /* önceden ödenmiş sayılan taksit */
      /* açılış ekstresi ve öncesi açılış bakiyesine dahildir — yalnızca harcama/avans için */
      if (acilisli && (r.tur === 'harcama' || r.tur === 'avans') && ayFarki(ay, bas) >= 0 && !r.acilistaYok) { kayitDisi.add(r.id + ':' + j); continue; }
      yaz(ay, { tur: r.tur, tutar: isaret * (j === adet - 1 ? sonParca : parca), kayit: r, j, adet, taksit: adet > 1 || !!r.taksit });
    }
  }

  /* ---- kartı eklemeden önce alınmış taksit: bankadaki borçta başka bir kalemde zaten sayılan kısmı
        (borctaVar) kaydın girildiği sıradaki ekstreden düşülür — toplam borç değişmez ---- */
  for (const r of islemler) {
    if (r.tur !== 'harcama' || !(kSay(r.borctaVar) > 0.005) || !r.borctaAy) continue;
    yaz(r.borctaAy, { tur: 'devir', tutar: -kSay(r.borctaVar), ad: `${kartKayitAd(r)} — bankadaki borcunda zaten vardı`, mukerrer: true, ref: r.id });
  }

  /* ---- bankadaki ay ay taksit tutarları: ayrıntısı girilmemiş taksitler aylara yerleşir ---- */
  const ta = opts.taksitAcik !== undefined ? opts.taksitAcik : d.taksitAcik;
  let aylikYerlesen = 0;
  if (ta && ta.aylar) {
    const haricSet = new Set(ta.haric || []), aAt = ta.aylarAt || ta.at || 0;
    for (const [ay, t0] of Object.entries(ta.aylar)) {
      if (ayFarki(ay, cur) >= 0 || !(kSay(t0) > 0.005)) continue;          /* yalnız gelecek ekstreler */
      let girilmis = 0;
      for (const r of islemler) {
        if (r.tur !== 'harcama' || kAdet(r) < 2) continue;
        if (!(haricSet.has(r.id) || kartMevcutTaksitMi(r, ta) || (r.eklendi || r.at || 0) <= aAt)) continue;
        const adet = kAdet(r), j = ayFarki(r.ekstreAy, ay);
        if (j < 0 || j >= adet || j < (Number(r.atla) || 0)) continue;
        const parca = yuvarla(kSay(r.tutar) / adet);
        girilmis += j === adet - 1 ? yuvarla(kSay(r.tutar) - parca * (adet - 1)) : parca;
      }
      const yer = yuvarla(Math.max(0, kSay(t0) - girilmis));
      if (yer > 0.005) { yaz(ay, { tur: 'devir', tutar: yer, ad: 'Bankadaki taksitler (hangi alışveriş olduğu girilmedi)', taksit: true, aylik: true }); aylikYerlesen += yer; }
    }
  }

  /* ---- ödemeler: hangi ekstrenin dönemine düşüyor ---- */
  const odemeAy = new Map();
  let bakiye = kSay(acilis.bakiye);
  const odemeler = [];
  for (const r of islemler) {
    if (r.tur === 'yukleme') bakiye += kSay(r.tutar);
    if (r.tur === 'cekim') bakiye -= kSay(r.tutar);          /* yüklü paranın çekilmesi */
    if (r.tur !== 'odeme') continue;
    let ay = kesimAyiTarih(c, r.at);
    if (ayFarki(ay, bas) > 0) ay = bas;
    odemeAy.set(ay, (odemeAy.get(ay) || 0) + kSay(r.tutar));
    if (r.cikis === 'bakiye') bakiye -= kSay(r.tutar);
    odemeler.push(r);
  }
  bakiye = Math.max(0, yuvarla(bakiye));
  /* açılışta: dönem borcunun (ekstre tutarı) açılıştan önce ödenmiş kısmı */
  if (acilisli && kSay(acilis.odenen) > 0.005) odemeAy.set(bas, (odemeAy.get(bas) || 0) + kSay(acilis.odenen));

  /* ---- ödenmeyen dönem borcuna işleyen faiz (bir sonraki kesimde ekstreye eklenir) ----
     kalan asgari kısmına gecikme, geri kalanına akdi faiz (nakit avans payına nakit faizi) · vergiler dahil */
  const vergiF = kartVergi(c).carpan;
  const devirFaizi = (e) => {
    if (!(e.kalan > 0.005)) return 0;
    const f = kartFaizOranlari(c, e.donem, e.sonOdeme);
    const av = Math.max(0, e.kalemler.filter(p => p.tur === 'avans').reduce((a, p) => a + p.tutar, 0));
    const naPay = Math.min(1, Math.min(e.kalan, av) / e.kalan);
    const karma = f.akdi / 100 * (1 - naPay) + f.nakit / 100 * naPay;
    const gecK = f.gecikme / 100 * (1 - naPay) + f.nakitGecikme / 100 * naPay;
    const eksik = Math.max(0, Math.min(e.kalanAsgari, e.kalan)), geri = e.kalan - eksik;
    return yuvarla((eksik * gecK + geri * karma) * vergiF);
  };

  /* ---- ekstreleri sırayla yürü ---- */
  let son = sira;
  for (const ay of yazi.keys()) if (ayFarki(son, ay) > 0) son = ay;
  const ekstreler = [];
  let devreden = 0, oncekiFaiz = null;
  for (let ay = bas, g = 0; ayFarki(ay, son) >= 0 && g < 240; ay = ayKaydir(ay, 1), g++) {
    const kesildi = ayFarki(ay, cur) >= 0;
    let kalemler = yazi.get(ay) || [];
    /* önceki ekstreden ödenmeyen borcun faizi bu kesimde eklenir — bankayla karşılaştırılmış
       ya da faiz kaydı elle girilmiş ekstrede eklenmez (iki kez sayılmasın) */
    let otoFaiz = 0;
    if (kesildi && oncekiFaiz && oncekiFaiz.tutar > 0.005 && !kalemler.some(p => p.kayit && (p.kayit.mutabakat || p.tur === 'faiz'))) {
      otoFaiz = oncekiFaiz.tutar;
      kalemler = kalemler.concat([{ tur: 'faiz', tutar: otoFaiz, otoFaiz: true,
        ad: `${ayEtiketi(oncekiFaiz.ay)} hesap özetinden ödenmeyen ${money(oncekiFaiz.kalan)} borca faiz (tahmini)` }]);
    }
    const yeni = yuvarla(kalemler.reduce((a, p) => a + p.tutar, 0));
    const donem = yuvarla(devreden + yeni);
    let asgari;
    const oran = asgariOrani(c, ay);          /* o ekstrenin kesim tarihindeki kural */
    if (sabit[ay] != null) asgari = kSay(sabit[ay]);
    else if (ay === bas && acilisli && acilis.asgari != null && acilis.asgari !== '') {
      /* açılış: kalan asgari bankadan; dönem içinde (açılıştan önce) ödenen kısım üstüne eklenir */
      const acOd = kSay(acilis.odenen), kalanA = kSay(acilis.asgari);
      asgari = (kalanA > 0.005 ? kalanA + acOd : Math.min(acOd, Math.max(0, kSay(acilis.donemBorcu)) * oran))
        + Math.max(0, yeni - kSay(acilis.donemBorcu)) * oran;
    }
    else asgari = Math.max(0, donem) * oran;
    asgari = yuvarla(Math.min(Math.max(0, asgari), Math.max(0, donem)));
    const odenen = yuvarla(odemeAy.get(ay) || 0);
    const kalan = yuvarla(donem - odenen);
    const kalanAsgari = kalan <= 0.005 ? 0 : yuvarla(Math.max(0, Math.min(asgari - odenen, kalan)));
    ekstreler.push({
      ay, kesim: kesimTarihiAy(c, ay), sonOdeme: sonOdemeTarihi(c, ay), kesildi, simdi: ay === cur, sira: ay === sira,
      devreden: yuvarla(devreden), otoFaiz, yeni, donem, asgari, odenen, kalan, kalanAsgari, kalemler,
      taksit: yuvarla(kalemler.filter(p => p.taksit).reduce((a, p) => a + p.tutar, 0)),
      tek: yuvarla(kalemler.filter(p => !p.taksit).reduce((a, p) => a + p.tutar, 0))
    });
    oncekiFaiz = kesildi && kalan > 0.005 ? { ay, kalan, tutar: devirFaizi({ donem, kalan, kalanAsgari, kalemler, sonOdeme: sonOdemeTarihi(c, ay) }) } : null;
    devreden = kesildi ? kalan : donem;
  }
  const E = ekstreler.find(e => e.ay === cur) || { ay: cur, donem: 0, asgari: 0, odenen: 0, kalan: 0, kalanAsgari: 0, yeni: 0, devreden: 0, kalemler: [],
    kesim: kesimTarihiAy(c, cur), sonOdeme: sonOdemeTarihi(c, cur), kesildi: true, simdi: true, taksit: 0, tek: 0 };
  const ileri = ekstreler.filter(e => ayFarki(e.ay, cur) < 0);
  const S1 = ekstreler.find(e => e.ay === sira) || { tek: 0, taksit: 0, yeni: 0, kalemler: [] };

  const kalanDonem = Math.max(0, E.kalan);
  const fazla = Math.max(0, -E.kalan);                       // dönem borcundan fazla ödenen
  const kalanAsgari = E.kalanAsgari;
  const kesimSonrasi = yuvarla(S1.tek);                        // tek çekim/avans/faiz… sıradaki ekstreye
  const guncelHam = yuvarla(kalanDonem - fazla + kesimSonrasi);
  const gelecekTaksit = yuvarla(ileri.reduce((a, e) => a + e.taksit, 0));
  const ileriTek = yuvarla(ileri.filter(e => e.ay !== sira).reduce((a, e) => a + e.tek, 0));
  const girilmemis = kartGirilmemisTaksit(ta, islemler);
  const girilmemisTaksit = Math.max(0, yuvarla(girilmemis.kalan - aylikYerlesen));
  const toplamHam = yuvarla(guncelHam + gelecekTaksit + ileriTek + girilmemisTaksit);
  const net = yuvarla(toplamHam - bakiye);
  const toplamBorc = Math.max(0, net), alacakBakiye = Math.max(0, -net);
  /* LİMİT: karta yüklenen para limiti ARTIRMAZ — yalnızca kart borcu ÖDEMESİ artırır.
     (Limit 50.000, karta 5.000 yüklendi → kullanılabilir 55.000 olmaz; yüklü para
     "Borç Öde / Borca uygula" ile borca işlenince limit açılır.) Bu yüzden limit,
     yüklü paradan düşülmemiş borçla (toplamHam) hesaplanır. */
  const limitBorc = Math.max(0, toplamHam);
  const kullanilabilir = Math.max(0, yuvarla(L - limitBorc));
  const doluluk = L ? Math.max(0, Math.min(100, (limitBorc / L) * 100)) : 0;
  const NA = Math.min(kalanDonem, Math.max(0, yuvarla(E.kalemler.filter(p => p.tur === 'avans').reduce((a, p) => a + p.tutar, 0)
    + (E.ay === bas ? kSay(acilis.nakitAvans) : 0))));

  /* ---- faiz (kalan dönem borcu son ödemeye kadar kapanmazsa) ---- */
  const sema = semaOf(c, E.sonOdeme);
  const KV = kartVergi(c), vergi = KV.carpan;
  const FO = kartFaizOranlari(c, E.donem, E.sonOdeme);
  const akdiPct = FO.akdi, nakitPct = FO.nakit;
  const akdi = akdiPct / 100, nakit = nakitPct / 100;
  const naPay = kalanDonem > 0 ? Math.min(1, NA / kalanDonem) : 0;
  const karma = akdi * (1 - naPay) + nakit * naPay;
  const gec = FO.gecikme / 100 * (1 - naPay) + FO.nakitGecikme / 100 * naPay;
  const gecPct = gec * 100;
  const faizHesapla = (pay) => {
    pay = Math.max(0, pay);
    if (kalanDonem <= 0.005) return { faiz: 0, kalan: 0, gecikmeVar: false, detay: 'Dönem borcu yok — faiz işlemez' };
    if (pay + 0.005 >= kalanDonem) return { faiz: 0, kalan: 0, gecikmeVar: false, detay: 'Dönem borcu tamamen kapanıyor — faiz işlemez' };
    if (pay + 0.005 >= kalanAsgari) {
      const R = kalanDonem - pay;
      return { faiz: R * karma * vergi, kalan: R, gecikmeVar: false, detay: `${money(R)} kalan borca aylık %${fmtNum(karma * 100, 2)} akdi faiz` };
    }
    const eksik = kalanAsgari - pay, geri = kalanDonem - kalanAsgari;
    return { faiz: (eksik * gec + geri * karma) * vergi, kalan: kalanDonem - pay, gecikmeVar: true,
      detay: `${money(eksik)} asgari eksiğine %${fmtNum(gecPct, 2)} gecikme + ${money(geri)} bakiyeye %${fmtNum(karma * 100, 2)}` };
  };
  const gercek = faizHesapla(0), tamSenaryo = faizHesapla(kalanDonem), asgariSenaryo = faizHesapla(kalanAsgari);
  const P = (c.plannedPayment == null || c.plannedPayment === '') ? kalanAsgari : Math.max(0, kSay(c.plannedPayment));
  const plan = faizHesapla(P);

  /* ---- sıradaki ekstre tahmini ---- */
  const siraTahmin = yuvarla(kalanDonem + kesimSonrasi + S1.taksit - fazla + (kalanDonem > 0.005 ? gercek.faiz : 0));

  /* ---- 12 aylık ödeme takvimi (son ödeme tarihine göre) — Aylık Akış ve Takvim kullanır ---- */
  const buAy = buAyKey();
  const taksitTakvimi = [];
  for (let i = 0; i < 12; i++) {
    const k = ayKaydir(buAy, i), [y, m] = k.split('-').map(Number);
    taksitTakvimi.push({ i, ay: AY_KISA[m - 1], yil: y, tutar: 0, taksit: 0, tek: 0, adet: 0, kalemler: [], ekstreler: [], odemeGunu: null, simdi: i === 0 });
  }
  for (const e of ileri) {
    const i = ayFarki(buAy, ayAnahtar(parseD(e.sonOdeme)));
    if (i < 0 || i > 11) continue;
    const t = taksitTakvimi[i];
    t.tutar += e.yeni; t.taksit += e.taksit; t.tek += e.tek; t.odemeGunu = e.sonOdeme; t.ekstreler.push(e.ay);
    for (const p of e.kalemler) if (p.taksit && p.kayit) {
      t.adet++;
      t.kalemler.push({ id: p.kayit.id, ad: kartKayitAd(p.kayit), say: 1, tutar: p.tutar, aylik: p.tutar, bas: p.j + 1, son: p.j + 1, adet: p.adet, gecikmis: false });
    }
  }
  taksitTakvimi.forEach(t => { t.tutar = yuvarla(t.tutar); t.taksit = yuvarla(t.taksit); t.tek = yuvarla(t.tek); });

  /* ---- taksitli alışverişler ---- */
  const taksitler = islemler.filter(r => (r.tur === 'harcama' && kAdet(r) > 1)).map(r => kartTaksitDurum(c, r, cur));
  const aktifTaksitler = taksitler.filter(t => !t.bitti);

  /* ---- tarih ---- */
  const dueIn = daysTo(E.sonOdeme);
  const sonrakiKesim = kesimTarihiAy(c, sira);
  const kesimeGun = daysTo(sonrakiKesim);

  /* ---- uyarılar ---- */
  const uyarilar = [];
  if (kalanAsgari > 0.005 && dueIn != null && dueIn < 0) uyarilar.push(`Son ödeme tarihi (${fmtShort(E.sonOdeme)}) geçti, asgariye ${money(kalanAsgari)} eksik — gecikme faizi işler.`);
  if (L > 0 && toplamBorc > L + 0.5) uyarilar.push(`Toplam borç limiti ${money(toplamBorc - L)} aşıyor.`);
  const onceki = ekstreler.filter(e => ayFarki(e.ay, cur) > 0 && e.kalan > 0.005);
  if (onceki.length && E.devreden > 0.005) uyarilar.push(`Önceki ekstreden ${money(E.devreden)} ödenmeden devretti${E.otoFaiz > 0.005 ? `, faizi (${money(E.otoFaiz)}, tahmini) ile birlikte` : ''} — bu ekstrenin dönem borcuna eklendi.`);

  return {
    /* temel */
    L, cur, sira, bas, ekstreler, E, S1, oran: oran * 100, acilisli, kayitDisi,
    donemBorcu: Math.max(0, E.donem), donemAsgari: E.asgari, buDonemOdenen: E.odenen,
    kalanDonem, kalanAsgari, fazla, kesimSonrasi, guncelBorc: guncelHam, toplamBanka: toplamHam,
    gelecekTaksit, taksitliBorc: yuvarla(gelecekTaksit + girilmemisTaksit), girilmemisTaksit, taksitAcik: ta || null, ileriTek, kartBakiye: bakiye, netBorc: net, toplamBorc, alacakBakiye,
    kullanilabilir, kullanilan: limitBorc, doluluk, NA, siraTahmin, siraTaksit: yuvarla(S1.taksit),
    asgariTamam: kalanAsgari <= 0.005, tamAsgariTahmin: E.asgari, P,
    akdiPct, nakitPct, gecPct, karmaPct: karma * 100, vergiCarpan: vergi, kkdf: KV.kkdf, bsmv: KV.bsmv, minPct: oran * 100, naPay,
    semaAd: sema.ad, kademeli: !!sema.kademe && sema.kademe.length > 1, otomatikOran: !(c.akdiRate != null && c.akdiRate !== ''),
    gercek, plan, tamSenaryo, asgariSenaryo,
    taksitler, aktifTaksitler, taksitTakvimi, buAyTaksit: yuvarla(E.taksit),
    sonTaksitAy: aktifTaksitler.length ? Math.max(...aktifTaksitler.map(t => Math.max(0, ayFarki(cur, t.sonAy)))) : 0,
    dueIn, sonOdeme: E.sonOdeme, sonrakiKesim, kesimeGun, kesimGun: kesimGunu(c), kesimAy: cur, otoTaksitAcik: true,
    uyarilar, odemeler,
    /* geriye dönük adlar — Panel, Takvim, Aylık Akış, Cüzdan, Borçlar kullanıyor */
    spend: kesimSonrasi, spendNet: kesimSonrasi, planTaksitBorc: gelecekTaksit, tureti: [], girilen: {},
    S: kalanDonem, M: kalanAsgari, asgariKalan: kalanAsgari, pesin: Math.max(0, kalanDonem - E.taksit),
    nakitBorc: guncelHam, borcVar: kalanDonem > 0.005, fazlaOdeme: alacakBakiye,
    donem: cur, donemEtiket: ayEtiketi(cur), netDonem: kalanDonem
  };
}
function cardCalc(c) { return kartMotor(c); }

/* ---------------- LİMİT SINIRI ----------------
   Kullanılabilir limitten fazla harcama girilemez: 1 ₺ limit kaldıysa 2 ₺'lik harcama olmaz.
   yeni: eklenecek kayıt(lar) · haricId: düzenlenen kaydın id'si (eski hali çıkarılır)
   Döner: null (sığıyor) ya da { kullanilabilir, artis, limit } */
function kartLimitAsimi(c, yeni, haricId) {
  const L = Math.max(0, kSay(c && c.limit));
  if (!(L > 0)) return null;                                   // limiti girilmemiş kart: sınır yok
  const ek = [].concat(yeni || []).filter(Boolean).map((r, i) => {
    const k = { id: '__limit' + i, at: Date.now(), ...r };
    if (!k.ekstreAy && !['odeme', 'yukleme', 'cekim'].includes(k.tur)) k.ekstreAy = harcamaEkstreAyi(c, k.at);
    return k;
  });
  const x0 = kartMotor(c);
  const xH = haricId ? kartMotor(c, { haric: haricId }) : x0;
  const x1 = kartMotor(c, { haric: haricId || undefined, ek });
  if (x1.kullanilan <= L + 0.005) return null;                 // limite sığıyor
  if (x1.kullanilan <= x0.kullanilan + 0.005) return null;     // kullanılan limiti artırmıyor (ör. tutarı düşürülen kayıt)
  return { kullanilabilir: Math.max(0, yuvarla(L - xH.kullanilan)), artis: yuvarla(x1.kullanilan - xH.kullanilan), limit: L };
}
function kartLimitMesaj(a) {
  return `Limit yetmiyor: kullanılabilir limitin ${money(a.kullanilabilir)}, bu işlem ${money(a.artis)}. Kart limitini aşan harcama girilemez.`;
}

/* ---------------- KARTI EKLEMEDEN ÖNCE ALINMIŞ TAKSİT ----------------
   Bankadaki borcun içinde zaten vardır: girmek toplam borcu DEĞİŞTİRMEZ, yalnızca aylara dağıtır.
   Kalanı "girilmemiş taksit"ten fazlaysa fazlası borçta başka bir kalemde (çoğunlukla kesimden sonraki
   harcamalarda ya da banka farkında) sayılmıştır: o kısım kaydın üstünde tutulur (borctaVar) ve
   sıradaki ekstreden düşülür — iki kez sayılmaz. Kayıt silinirse düşülen kısım da geri gelir. */
function kartMevcutTaksitHazirla(c, kayit, haricId) {
  delete kayit.borctaVar; delete kayit.borctaAy;
  if (!(kayit.tur === 'harcama' && kAdet(kayit) > 1 && kayit.mevcutTaksit)) return kayit;
  const o = haricId ? { haric: haricId } : {};
  const x0 = kartMotor(c, o);
  const x1 = kartMotor(c, { ...o, ek: [{ ...kayit, id: haricId || '__mevcut' }] });
  const fazla = yuvarla(x1.toplamBanka - x0.toplamBanka);
  if (fazla > 0.5) { kayit.borctaVar = fazla; kayit.borctaAy = x0.sira; }
  return kayit;
}

function kartKayitAd(r) {
  if (!r) return '';
  if (r.baslik) return r.baslik;
  if (r.tur === 'harcama') return katBilgi(r.kategori)[1];
  return (KART_TUR[r.tur] || ['', 'İşlem'])[1];
}
/* taksitli alışverişin bugünkü durumu */
function kartTaksitDurum(c, r, cur) {
  cur = cur || kesimAyi(c);
  const adet = kAdet(r), aylik = yuvarla(kSay(r.tutar) / adet);
  const yazilan = Math.max(0, Math.min(adet, ayFarki(r.ekstreAy, cur) + 1));
  const kalanAdet = adet - yazilan;
  return { id: r.id, r, ad: kartKayitAd(r), adet, aylik, toplam: kSay(r.tutar), yazilan, odenen: yazilan, kalanAdet,
    kalanTutar: kalanAdet ? yuvarla(kSay(r.tutar) - aylik * yazilan) : 0, bitti: kalanAdet === 0,
    sonrakiAy: kalanAdet ? ayKaydir(r.ekstreAy, yazilan) : null, ilkAy: r.ekstreAy, sonAy: ayKaydir(r.ekstreAy, adet - 1) };
}
/* ---------------- GEÇİŞ (v2 → v3) ----------------
   Eski sürümün rakam modeli yalnızca geçişte açılış bakiyesini çıkarmak için durur. */
function eskiKartHesap(c) {
  const s = D.settings;
  const L = Math.max(0, Number(c.limit) || 0);

  /* ---- taksit planları ---- */
  const ref = buAyKey();
  const taksitler = (c.installments || []).map(t => taksitNormal(t, ref));
  const aktifTaksitler = taksitler.filter(t => !t.bitti);
  const buAyTaksit = aktifTaksitler.reduce((x, t) => x + t.buAy, 0);
  const gelecekTaksit = aktifTaksitler.reduce((x, t) => x + (t.kalanTutar - t.buAy), 0);
  const planTaksitBorc = aktifTaksitler.reduce((x, t) => x + t.kalanTutar, 0);

  /* ---- kart bakiyesi: içine yüklediğin para ---- */
  const kartBakiye = Math.max(0, Number(c.kartBakiye) || 0);

  /* ---- kesim sonrası harcama (diğer bölümler buna ekliyor) ---- */
  const spend = Math.max(0, Number(c.currentSpend) || 0);

  /* ---- oranlar ---- */
  const NA = Math.max(0, Number(c.cashAdvance) || 0);
  const sema = semaOf(c);
  const vergi = kartVergi(c).carpan;
  const minPct = (sema.asgari || (L > (s.minRatioThreshold || 100000) ? (s.minRatioHigh || 40) : (s.minRatio || 20))) / 100;

  /* ---- BANKADAKİ 5 RAKAM (elle girilir; boşsa tutarlı şekilde türetilir) ---- */
  const girilen = {
    toplam: kartSayi(c.toplamBorc),
    guncel: kartSayi(c.guncelBorc),
    kalan: kartSayi(c.kalanDonem),
    asgari: kartSayi(c.kalanAsgari),
    taksitli: kartSayi(c.taksitliBorc),
    kullanilabilir: kartSayi(c.kullanilabilirLimit)
  };
  const tureti = [];     // hangi alanı biz doldurduk

  /* 1) Kalan hesap özeti borcu — faizin işlediği taban */
  let kalanDonem = girilen.kalan;
  if (kalanDonem == null) {
    if (girilen.guncel != null) { kalanDonem = Math.max(0, girilen.guncel - spend); tureti.push('kalan hesap özeti borcu'); }
    else if (girilen.toplam != null) { kalanDonem = Math.max(0, girilen.toplam - gelecekTaksit - spend); tureti.push('kalan hesap özeti borcu'); }
    else kalanDonem = 0;
  }
  kalanDonem = Math.max(0, kalanDonem);

  /* 2) Güncel borç — bugün kapatmak istesen ödeyeceğin */
  let guncelBorc = girilen.guncel;
  if (guncelBorc == null) { guncelBorc = kalanDonem + spend; if (kalanDonem || spend) tureti.push('güncel borç'); }
  guncelBorc = Math.max(kalanDonem, guncelBorc);     // hiyerarşi: güncel ≥ kalan özet

  /* 3) Taksitli borç — plan varsa plandan */
  let taksitliBorc = girilen.taksitli;
  if (taksitliBorc == null) { taksitliBorc = planTaksitBorc; if (planTaksitBorc) tureti.push('taksitli borç'); }
  taksitliBorc = Math.max(0, taksitliBorc);

  /* 4) Toplam borç — bankanın "her şey dahil" rakamı */
  let toplamBanka = girilen.toplam;
  if (toplamBanka == null) { toplamBanka = guncelBorc + gelecekTaksit; if (guncelBorc || gelecekTaksit) tureti.push('toplam borç'); }
  toplamBanka = Math.max(guncelBorc, toplamBanka);   // hiyerarşi: toplam ≥ güncel

  /* 5) KALAN asgari ödeme tutarı — "hâlâ ödemen gereken".
        0 ⇒ asgari ödenmiş. Boş bırakıldıysa hiç ödeme yapılmamış varsayılır. */
  let kalanAsgari = girilen.asgari;
  if (kalanAsgari == null) {
    kalanAsgari = Math.min(kalanDonem, Math.round(kalanDonem * minPct * 100) / 100);
    if (kalanDonem) tureti.push('kalan asgari ödeme');
  }
  kalanAsgari = Math.max(0, Math.min(kalanAsgari, kalanDonem));
  const asgariTamam = kalanAsgari <= 0.005;
  /* bankanın bu dönem için istediği tam asgari (bilgi amaçlı tahmin) */
  const tamAsgariTahmin = Math.round(kalanDonem * minPct * 100) / 100;

  /* ---- net borç: karta yüklediğin para toplam borçtan düşülür ---- */
  const netBorc = toplamBanka - kartBakiye;
  const toplamBorc = Math.max(0, netBorc);
  const alacakBakiye = Math.max(0, -netBorc);

  /* ---- kullanılabilir limit ---- */
  let kullanilabilir = girilen.kullanilabilir;
  if (kullanilabilir == null) { kullanilabilir = Math.max(0, L - toplamBorc); if (L) tureti.push('kullanılabilir limit'); }
  kullanilabilir = Math.max(0, kullanilabilir);
  const kullanilan = Math.max(0, L - kullanilabilir);
  const doluluk = L ? Math.max(0, Math.min(100, (kullanilan / L) * 100)) : 0;

  /* ---- faiz ----
     Taban: kalan hesap özeti borcu. Taksitler faizsizdir.
     Kalan asgariyi ödemezsen eksik kısma gecikme faizi, gerisine akdi faiz işler. */
  const akdiPct = akdiOraniBul(c, kalanDonem);
  const nakitPct = (c.cashRate != null && c.cashRate !== '') ? Number(c.cashRate)
                 : (sema.nakit != null ? sema.nakit : akdiPct);
  const gecPct = (c.gecikmeRate != null && c.gecikmeRate !== '') ? Number(c.gecikmeRate)
               : akdiPct + (sema.gecikmeEk || 0);
  const akdi = akdiPct / 100, nakit = nakitPct / 100, gec = gecPct / 100;
  const naPay = kalanDonem > 0 ? Math.min(1, NA / kalanDonem) : 0;
  const karma = akdi * (1 - naPay) + nakit * naPay;

  const faizHesapla = (pay) => {
    pay = Math.max(0, pay);
    if (kalanDonem <= 0.005) return { faiz: 0, kalan: 0, gecikmeVar: false, detay: 'Kalan hesap özeti borcu yok — faiz işlemez' };
    if (pay + 0.005 >= kalanDonem) return { faiz: 0, kalan: 0, gecikmeVar: false, detay: 'Kalan hesap özeti borcu tamamen kapanıyor — faiz işlemez' };
    if (pay + 0.005 >= kalanAsgari) {
      const R = kalanDonem - pay;
      return { faiz: R * karma * vergi, kalan: R, gecikmeVar: false,
        detay: `${money(R)} kalan borca aylık %${fmtNum(karma * 100, 2)} akdi faiz` };
    }
    const eksik = kalanAsgari - pay, geriKalan = kalanDonem - kalanAsgari;
    return { faiz: (eksik * gec + geriKalan * karma) * vergi, kalan: kalanDonem - pay, gecikmeVar: true,
      detay: `${money(eksik)} asgari eksiğine %${fmtNum(gecPct, 2)} gecikme + ${money(geriKalan)} bakiyeye %${fmtNum(karma * 100, 2)}` };
  };
  /* gercek = bundan sonra hiç ödeme yapmazsan işleyecek faiz */
  const gercek = faizHesapla(0);
  const tamSenaryo = faizHesapla(kalanDonem);
  const asgariSenaryo = faizHesapla(kalanAsgari);
  const P = (c.plannedPayment == null || c.plannedPayment === '') ? kalanAsgari : Math.max(0, Number(c.plannedPayment));
  const plan = faizHesapla(P);

  /* ---- 12 aylık taksit takvimi ---- */
  const taksitTakvimi = [];
  const bugun = today0();
  for (let i = 0; i < 12; i++) {
    const d = new Date(bugun.getFullYear(), bugun.getMonth() + i, 1);
    const tutar = aktifTaksitler.reduce((x, t) => x + t.aylik * t.dagilim[i], 0);
    const adet = aktifTaksitler.reduce((x, t) => x + t.dagilim[i], 0);
    const kalemler = [];
    for (const t of aktifTaksitler) {
      const say = t.dagilim[i];
      if (!say) continue;
      let onceki = 0;
      for (let j = 0; j < i; j++) onceki += t.dagilim[j];
      const bas = t.odenen + onceki + 1;
      kalemler.push({ id: t.id, ad: t.ad, say, tutar: t.aylik * say, aylik: t.aylik,
                      bas, son: bas + say - 1, adet: t.adet, gecikmis: i === 0 && t.gecikmis });
    }
    kalemler.sort((a, z) => z.tutar - a.tutar);
    taksitTakvimi.push({ i, ay: AY_KISA[d.getMonth()], yil: d.getFullYear(), tutar, adet, kalemler,
      odemeGunu: c.dueDate ? (() => { const g = parseD(c.dueDate); if (!g) return null;
        const sg = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
        return toISO(new Date(d.getFullYear(), d.getMonth(), Math.min(g.getDate(), sg))); })() : null,
      simdi: i === 0 });
  }
  const sonTaksitAy = aktifTaksitler.length
    ? Math.max(...aktifTaksitler.map(t => Math.max(0, t.ofset + t.kalanAdet))) : 0;

  /* ---- tarihler ---- */
  const dueIn = c.dueDate ? daysTo(c.dueDate) : null;
  const kGun = kesimGunu(c);
  const t0 = today0();
  let k = new Date(t0.getFullYear(), t0.getMonth(), Math.min(kGun,
    new Date(t0.getFullYear(), t0.getMonth() + 1, 0).getDate()));
  if (k < t0) {
    const n = new Date(t0.getFullYear(), t0.getMonth() + 1, 1);
    k = new Date(n.getFullYear(), n.getMonth(), Math.min(kGun,
      new Date(n.getFullYear(), n.getMonth() + 1, 0).getDate()));
  }
  const sonrakiKesim = toISO(k);
  const kesimeGun = daysTo(sonrakiKesim);
  const otoTaksitAcik = c.otoTaksit !== false;

  /* ---- tutarlılık uyarıları ---- */
  const uyarilar = [];
  if (girilen.asgari != null && girilen.kalan != null && girilen.asgari > girilen.kalan + 0.5)
    uyarilar.push(`Kalan asgari (${money(girilen.asgari)}) kalan hesap özeti borcundan (${money(girilen.kalan)}) büyük girilmiş — rakamları bir kontrol et.`);
  if (girilen.kalan != null && girilen.guncel != null && girilen.kalan > girilen.guncel + 0.5)
    uyarilar.push(`Kalan hesap özeti borcu (${money(girilen.kalan)}) güncel borçtan (${money(girilen.guncel)}) büyük girilmiş.`);
  if (girilen.guncel != null && girilen.toplam != null && girilen.guncel > girilen.toplam + 0.5)
    uyarilar.push(`Güncel borç (${money(girilen.guncel)}) toplam borçtan (${money(girilen.toplam)}) büyük girilmiş.`);
  if (L > 0 && toplamBorc > L + 0.5) uyarilar.push(`Toplam borç limiti ${money(toplamBorc - L)} aşıyor.`);
  if (!asgariTamam && dueIn != null && dueIn < 0)
    uyarilar.push(`Son ödeme tarihi geçti ve asgariye ${money(kalanAsgari)} var — gecikme faizi işler.`);
  if (alacakBakiye > 0.005) uyarilar.push(`Kartta ${money(alacakBakiye)} alacak bakiyen var — borcundan fazla yükleme yapmışsın.`);
  if (girilen.kullanilabilir != null && L > 0 && Math.abs((L - toplamBorc) - girilen.kullanilabilir) > 1)
    uyarilar.push(`Kullanılabilir limit bankadan ${money(girilen.kullanilabilir)} girildi; limit − net borç ${money(Math.max(0, L - toplamBorc))} veriyor. Aradaki fark bloke/henüz yansımamış işlem olabilir.`);

  return {
    /* beş ana rakam */
    L, toplamBanka, guncelBorc, kalanDonem, kalanAsgari,
    /* türevler */
    netBorc, toplamBorc, kartBakiye, alacakBakiye, taksitliBorc, planTaksitBorc, spend, NA,
    asgariTamam, tamAsgariTahmin, P, kullanilan, kullanilabilir, doluluk,
    taksitler, aktifTaksitler, buAyTaksit, gelecekTaksit, taksitTakvimi, sonTaksitAy,
    akdiPct, nakitPct, gecPct, karmaPct: karma * 100, vergiCarpan: vergi, minPct: minPct * 100, naPay,
    semaAd: sema.ad, otomatikOran: !(c.akdiRate != null && c.akdiRate !== ''),
    gercek, plan, tamSenaryo, asgariSenaryo,
    dueIn, sonrakiKesim, kesimeGun, kesimGun: kGun, kesimAy: kesimAyi(c), otoTaksitAcik,
    tureti, girilen, uyarilar,
    /* geriye dönük uyum — diğer bölümler bu adları kullanıyor */
    S: kalanDonem, M: kalanAsgari, asgariKalan: kalanAsgari, odenen: 0,
    pesin: Math.max(0, kalanDonem - buAyTaksit), spendNet: spend, nakitBorc: guncelBorc,
    borcVar: kalanDonem > 0.005, fazlaOdeme: alacakBakiye,
    donem: buAyKey(), donemEtiket: ayEtiketi(buAyKey()),
    donemKapanmali: false, devreden: 0, netDonem: kalanDonem
  };
}

/* eski sürümde açılmamış bir kesim varsa önce taksitleri ilerlet (eski davranış) */
function eskiTaksitIlerlet(c) {
  const cur = kesimAyi(c);
  if (!c.taksitOtoAy || c.otoTaksit === false) return;
  const adim = ayFarki(c.taksitOtoAy, cur);
  if (adim <= 0) return;
  for (const t of (c.installments || [])) {
    for (let i = 0; i < adim; i++) {
      const n = taksitNormal(t, cur);
      if (n.bitti || ayFarki(cur, n.sonrakiAy) > 0) break;
      t.odenen = (Number(t.odenen) || 0) + 1;
      t.sonrakiAy = ayKaydir(n.sonrakiAy, 1);
    }
  }
  c.taksitOtoAy = cur;
}

/* Eski kartı deftere taşır. Hiçbir eski alan silinmez (yedek olarak kalır).
   Açılış = geçiş anındaki kalan dönem borcu, kalan asgari, kesimden sonraki
   harcamalar ve karttaki yüklü para. Bankadan girilmiş son rakamlar
   "banka" karşılaştırması olarak saklanır — fark varsa kartta görünür. */
function kartGoc(c) {
  const cur = kesimAyi(c);
  const eskiVar = ['toplamBorc', 'guncelBorc', 'kalanDonem', 'kalanAsgari', 'kartBakiye', 'cashAdvance', 'currentSpend']
    .some(k => c[k] != null && c[k] !== '' && Number(c[k]) !== 0) || (c.installments || []).length || (c.harcamalar || []).length;
  const d = { v: 3, baslangicAy: cur, acilis: {}, islemler: [], asgariSabit: {}, banka: null, sonKesimBildirim: cur, olusturma: Date.now() };
  if (!eskiVar) { c.defter = d; return; }
  try { eskiTaksitIlerlet(c); } catch (_) {}
  let x;
  try { x = eskiKartHesap(c); } catch (_) { x = null; }

  /* harcama kayıtları (aynı id korunur — Cüzdan/Borç bağları kopmasın) */
  for (const h of (c.harcamalar || [])) {
    const adet = Math.max(1, Math.round(Number(h.adet) || 1));
    d.islemler.push({ id: h.id, tur: 'harcama', tutar: yuvarla(h.tutar), adet, at: h.at || Date.now(),
      ekstreAy: h.ekstreAy || harcamaEkstreAyi(c, h.at || Date.now()), baslik: h.baslik || '', kategori: h.kategori || 'diger',
      not: h.not || '', kaynak: h.kaynak || null, giris: h.giris, girilen: h.girilen, ekstreSecim: h.ekstreSecim || 'oto', gocOncesi: true });
  }
  /* elle girilmiş taksit planları */
  for (const t of (c.installments || [])) {
    if (t.harcamaId) continue;
    const n = taksitNormal(t, cur);
    if (n.bitti) continue;
    d.islemler.push({ id: t.id || uid(), tur: 'harcama', tutar: yuvarla(n.toplam), adet: n.adet, at: t.createdAt || Date.now(),
      ekstreAy: ayKaydir(n.sonrakiAy, -n.odenen), baslik: t.ad || 'Taksitli alışveriş', kategori: 'alisveris', not: '', gocOncesi: true, gocTaksit: true });
  }
  if (x) {
    /* açılış ekstresinden sonraki tek çekimler kayıtlardan geliyor; kalanı açılışa */
    const kayitliSonra = d.islemler.filter(r => r.adet === 1 && ayFarki(r.ekstreAy, cur) < 0).reduce((a, r) => a + r.tutar, 0);
    const kesimSonrasi = Math.max(0, yuvarla((x.guncelBorc - x.kalanDonem) - kayitliSonra));
    d.acilis = {
      donemBorcu: yuvarla(x.kalanDonem), asgari: yuvarla(x.kalanAsgari),
      kesimSonrasi, bakiye: yuvarla(x.kartBakiye), nakitAvans: yuvarla(Math.min(x.NA, x.kalanDonem))
    };
    /* son girilen banka rakamları karşılaştırma olarak */
    const g = x.girilen || {};
    if (['toplam', 'guncel', 'kalan', 'asgari', 'kullanilabilir'].some(k => g[k] != null)) {
      d.banka = { at: c.bilgiAt || Date.now(), ekstre: cur, gecis: true,
        kalanDonem: g.kalan, kalanAsgari: g.asgari, guncel: g.guncel, toplam: g.toplam, kullanilabilir: g.kullanilabilir };
    }
  }
  c.defter = d;
}
function kartGocHepsi() {
  let degisti = false;
  /* BDDK 1 Ekim 2026: asgari ödeme eşiği 50.000₺ → 100.000₺ (≤100.000 %20, üstü %40).
     Eşik eski varsayılandaysa bir kez güncellenir; elle başka bir değer girildiyse dokunulmaz. */
  const s = D.settings || (D.settings = {});
  if (!s.asgariEsik2026) {
    if (s.minRatioThreshold == null || Number(s.minRatioThreshold) === 50000) s.minRatioThreshold = 100000;
    s.asgariEsik2026 = true; degisti = true;
  }
  /* 21 Kasım 2026: asgari oran üç kademe (%20 / %30 / %40, eşikler 100.000 ve 200.000) */
  if (!s.asgariUcKademe2026) {
    if (s.minRatioMid == null) s.minRatioMid = 30;
    if (s.minRatioThreshold2 == null) s.minRatioThreshold2 = 200000;
    s.asgariUcKademe2026 = true; degisti = true;
  }
  for (const c of (D.cards || [])) if (!c.defter || c.defter.v !== 3) { kartGoc(c); degisti = true; }
  if (degisti && typeof save === 'function') save();
  return degisti;
}

/* ---------------- kayıt API'si (Cüzdan, Borç/Alacak da bunları kullanır) ---------------- */
function kartKayitEkle(c, r) {
  const d = kartDefter(c);
  const k = { id: r.id || uid(), at: r.at || Date.now(), ...r };
  if (k.tutar != null) k.tutar = yuvarla(k.tutar);
  if (!k.ekstreAy && k.tur !== 'odeme' && k.tur !== 'yukleme') k.ekstreAy = harcamaEkstreAyi(c, k.at);
  d.islemler.push(k);
  return k;
}
function kartKayitBul(c, id) { return (kartDefter(c).islemler || []).find(r => r.id === id) || null; }
/* kaydı ve dış etkisini (birikimden düşülen) geri alarak siler */
function kartKayitSil(c, id) {
  const d = kartDefter(c);
  const r = d.islemler.find(z => z.id === id);
  if (!r) return null;
  if (r.birikimId && r.dusulen && ['odeme', 'yukleme', 'cekim', 'avans'].includes(r.tur)) birikimOynat((D.savings || []).find(z => z.id === r.birikimId), r.dusulen);
  d.islemler = d.islemler.filter(z => z.id !== id);
  return r;
}
/* Cüzdan / Borç ödemesi → kart harcaması (tek çekim) */
function kartHarcamaEkle(c, h) {
  return kartKayitEkle(c, { tur: 'harcama', tutar: Math.max(0, kSay(h.tutar)), adet: 1, at: h.at || Date.now(),
    baslik: h.baslik || '', kategori: h.kategori || 'diger', not: h.not || '', kaynak: h.kaynak || null });
}
function kartHarcamaSil(c, id) {
  if (kartKayitBul(c, id)) { kartKayitSil(c, id); return; }
  /* geçişten önceki kayıt: açılışa dahildi → aynı tutarda iade gibi düş */
}
/* Cüzdan / alacak tahsilatı → karta para yükleme */
function kartYuklemeEkle(c, y) {
  return kartKayitEkle(c, { tur: 'yukleme', tutar: Math.max(0, kSay(y.tutar)), at: y.at || Date.now(), not: y.not || '', kaynak: y.kaynak || null });
}
/* geçişten önceki bir yüklemeyi geri almak: açılış bakiyesinden düş */
function kartEskiYuklemeGeriAl(c, tutar) {
  const d = kartDefter(c);
  d.acilis.bakiye = Math.max(0, yuvarla(kSay(d.acilis.bakiye) - kSay(tutar)));
}
/* Cüzdan: karttan nakit avans */
function kartAvansEkle(c, a) {
  return kartKayitEkle(c, { tur: 'avans', tutar: Math.max(0, kSay(a.tutar)), at: a.at || Date.now(), not: a.not || '', kaynak: a.kaynak || null, baslik: 'Nakit avans' });
}
function kartEskiAvansGeriAl(c, tutar) {
  const d = kartDefter(c);
  d.acilis.nakitAvans = Math.max(0, yuvarla(kSay(d.acilis.nakitAvans) - kSay(tutar)));
  d.acilis.donemBorcu = Math.max(0, yuvarla(kSay(d.acilis.donemBorcu) - kSay(tutar)));
}

/* ---------------- hesap kesimi bildirimi ---------------- */
function kartKesimBildirimleri() {
  const out = [];
  let degisti = false;
  for (const c of (D.cards || [])) {
    const d = kartDefter(c);
    const cur = kesimAyi(c);
    if (!d.sonKesimBildirim) { d.sonKesimBildirim = cur; degisti = true; continue; }
    if (ayFarki(d.sonKesimBildirim, cur) <= 0) continue;
    d.sonKesimBildirim = cur; degisti = true;
    const x = kartMotor(c);
    if (x.donemBorcu > 0.005) out.push(`${c.name || 'Kart'}: ${ayEtiketi(cur)} ekstresi kesildi — dönem borcu ${money(x.donemBorcu)}, asgari ${money(x.donemAsgari)}, son ödeme ${fmtShort(x.sonOdeme)}`);
  }
  if (degisti && typeof save === 'function') save();
  return out;
}
/* eski çağrılar için */
function taksitOtoIlerlet() { return { degisti: false, rapor: [], devir: [] }; }

/* ==================================================================
   ARAYÜZ — pencereler
   ================================================================== */
const kSat = (a, b, renk) => `<div class="ml-satir"><span>${a}</span><b class="num"${renk ? ` style="color:${renk}"` : ''}>${b}</b></div>`;
/* iki motor sonucu arasındaki değişen rakamlar */
function kartFarkSatirlari(x0, x1, alanlar) {
  const ad = {
    kalanAsgari: ['Kalan asgari', borcMoney], kalanDonem: ['Kalan dönem borcu', borcMoney], kesimSonrasi: ['Kesim sonrası harcama', borcMoney],
    guncelBorc: ['Güncel borç', borcMoney], gelecekTaksit: ['Gelecek taksitler', borcMoney], toplamBanka: ['Toplam borç', borcMoney],
    kartBakiye: ['Kart bakiyesi (yüklü para)', money], toplamBorc: ['Net borç', borcMoney], kullanilabilir: ['Kullanılabilir limit', money],
    siraTahmin: ['Sıradaki ekstre (tahmini)', borcMoney], faiz: ['İşleyecek faiz', money]
  };
  const deger = (x, k) => k === 'faiz' ? x.gercek.faiz : x[k];
  return alanlar.filter(k => Math.abs(deger(x1, k) - deger(x0, k)) > 0.005).map(k => {
    const [a, f] = ad[k], v0 = deger(x0, k), v1 = deger(x1, k);
    const iyi = (k === 'kullanilabilir' || k === 'kartBakiye') ? v1 > v0 : v1 < v0;
    return kSat(a, `${f(v0)} → ${f(v1)}`, iyi ? 'var(--green)' : 'var(--orange)');
  }).join('');
}

function kartEkstreSecenek(c) {
  const cur = kesimAyi(c), out = [['oto', 'Otomatik — tarihe ve kesim gününe göre']];
  for (let i = -6; i <= 12; i++) {
    const k = ayKaydir(cur, i);
    out.push([k, `${ayEtiketi(k)} ekstresi · kesim ${fmtShort(kesimTarihiAy(c, k))}` + (i === 0 ? ' · son kesilen' : i === 1 ? ' · sıradaki' : i < 0 ? ' · geçmiş' : '')]);
  }
  return out;
}

/* ---------------- kart ekle / ayarlar ----------------
   Üst kısım kartın sabit bilgileri; alt kısım "bankadaki şu anki durum" (açılış).
   Toplam borç girilirse: toplam − (dönem + kesim sonrası + kayıtlı taksitler) = girilmemiş taksit borcu. */
/* ---------------- açılış taslağı (Ayarlar ve Sihirbaz ortak) ----------------
   Bankanın ekranındaki adlarla:
     a_donem  Kalan Hesap Özeti Borcu        a_asgari  Kalan Asgari Ödeme Tutarı
     a_toplam Toplam Borç                    a_taksit  Gelecek Dönem Taksitleri
   Kesimden sonraki harcamalar = toplam − hesap özeti − gelecek taksitler.
   Gelecek taksitlerin henüz girilmemiş kısmı "girilmemiş taksit borcu" olur. */
function kartAcilisTaslak(c, v) {
  v = kartGunCevir(v);
  const sayi = (z) => z == null || z === '' || !isFinite(z) ? null : Number(z);
  const D0 = sayi(v.a_donem) != null ? sayi(v.a_donem) : (sayi(v.a_ekstre) || 0), T = sayi(v.a_toplam), G = sayi(v.a_taksit);
  const E0 = Math.max(D0, sayi(v.a_ekstre) != null ? sayi(v.a_ekstre) : D0);      // ekstre (dönem) tutarı ≥ kalan
  const temel = { ...(c || {}), limit: v.limit, musteriLimiti: v.musteriLimiti !== undefined ? v.musteriLimiti : c?.musteriLimiti, statementDate: v.statementDate, dueDate: v.dueDate, bank: v.bank || (c && c.bank) || 'isbank',
    akdiRate: v.akdiRate !== undefined ? v.akdiRate : c?.akdiRate, gecikmeRate: v.gecikmeRate !== undefined ? v.gecikmeRate : c?.gecikmeRate,
    cashRate: v.cashRate !== undefined ? v.cashRate : c?.cashRate, plannedPayment: v.plannedPayment !== undefined ? v.plannedPayment : c?.plannedPayment };
  const d0 = c ? kartDefter(c) : { v: 3, islemler: [], asgariSabit: {}, acilis: {} };
  const taksitIdler = d0.islemler.filter(r => r.tur === 'harcama' && kAdet(r) > 1).map(r => r.id);
  const acilis = { ...(d0.acilis || {}), donemBorcu: E0, odenen: yuvarla(E0 - D0), asgari: sayi(v.a_asgari), bakiye: v.a_bakiye !== undefined ? (sayi(v.a_bakiye) || 0) : kSay(d0.acilis && d0.acilis.bakiye),
    nakitAvans: v.a_avans !== undefined ? (sayi(v.a_avans) || 0) : kSay(d0.acilis && d0.acilis.nakitAvans) };
  const tmp = { ...temel, id: c ? c.id : 'yeni', defter: { ...d0, v: 3, baslangicAy: d0.baslangicAy || kesimAyi(temel), acilis, taksitAcik: null } };
  /* kayıtlı gelecek taksitler (varsa) */
  const kayitliTaksit = kartMotor(tmp, { taksitAcik: null }).gelecekTaksit;
  let ks = kSay(acilis.kesimSonrasi), U = 0, uyari = '';
  if (T != null && G != null) { ks = yuvarla(T - D0 - G); U = yuvarla(G - kayitliTaksit); }
  else if (T != null) { U = yuvarla(T - D0 - ks - kayitliTaksit); }
  else if (G != null) { U = yuvarla(G - kayitliTaksit); }
  if (ks < -0.5) uyari = `Toplam borç, hesap özeti borcu + gelecek dönem taksitlerinden ${money(-ks)} az — rakamları bir kontrol et.`;
  if (U < -0.5) uyari = uyari || `Girdiğin taksitler bankanın gelecek dönem taksitlerinden ${money(-U)} fazla.`;
  acilis.kesimSonrasi = Math.max(0, ks);
  const eskiAylar = d0.taksitAcik && d0.taksitAcik.aylar ? { aylar: d0.taksitAcik.aylar, aylarAt: d0.taksitAcik.aylarAt } : {};
  const ta = (T != null || G != null) ? (U > 0.5 || eskiAylar.aylar ? { tutar: Math.max(0, U), ay: kesimAyi(temel), at: Date.now(), haric: taksitIdler, ...eskiAylar } : null) : (d0.taksitAcik || null);
  tmp.defter.acilis = acilis; tmp.defter.taksitAcik = ta;
  return { acilis, ta, tmp, uyari, toplamGirildi: T != null || G != null };
}

/* ---------------- banka görünümlü özet (kart ekranı + sihirbazın son adımı) ---------------- */
function kartBankaPaneli(x, c) {
  const due = x.dueIn == null ? '' : (x.asgariTamam && x.dueIn < 0) ? ' · asgari ödendi ✓' : x.dueIn < 0 ? ` · ${-x.dueIn} gün geçti` : ` · ${relDays(x.dueIn)}`;
  const net = x.kartBakiye > 0.005;
  return `<div class="banka-panel">
    <div class="bp-grup">
      <div class="bp-satir buyuk"><span>Toplam Kart Limiti</span><b>${money(x.L)}</b></div>
      <div class="bp-satir buyuk"><span>Kullanılabilir Kart Limiti</span><b class="yesil">${money(x.kullanilabilir)}</b></div>
      ${x.L ? `<div class="bar" style="height:5px;margin:4px 0 2px"><i class="${x.doluluk > 85 ? 'red' : x.doluluk > 60 ? 'orange' : 'green'}" style="width:${x.doluluk}%"></i></div>
      <div class="bp-satir alt"><span>limitin %${fmtNum(x.doluluk, 0)}'i kullanılıyor</span><b></b></div>` : ''}
    </div>
    <div class="bp-grup">
      <div class="bp-baslik">Harcama ve Borç Bilgileri</div>
      <div class="bp-satir buyuk"><span>Toplam Borç</span><b>${borcMoney(net ? x.toplamBorc : x.toplamBanka)}</b></div>
      <div class="bp-satir alt"><span>Kesimden sonraki harcamalar</span><b>${money(x.kesimSonrasi)}</b></div>
      ${net ? `<div class="bp-satir alt"><span>Karta yüklü para (borçtan düşüldü)</span><b class="yesil">−${money(x.kartBakiye)}</b></div>` : ''}
    </div>
    <div class="bp-grup">
      <div class="bp-baslik">Gelecek Dönem Taksit Bilgileri${c ? `<button class="bp-link" data-ktaksit="${c.id}">+ Taksit ekle ›</button>` : ''}</div>
      <div class="bp-satir buyuk"><span>Gelecek Dönem Taksitleri</span><b>${borcMoney(x.taksitliBorc)}</b></div>
      ${x.aktifTaksitler.length ? `<div class="bp-satir alt"><span>${x.aktifTaksitler.length} taksitli alışveriş girildi</span><b>${money(x.gelecekTaksit)}</b></div>` : ''}
      ${x.girilmemisTaksit > 0.005 ? `<div class="bp-satir alt"><span>Henüz girilmemiş taksitler</span><b class="turuncu">${money(x.girilmemisTaksit)}</b></div>` : ''}
      ${x.siraTaksit > 0.005 ? `<div class="bp-satir alt"><span>${ayEtiketi(x.sira)} ekstresine yazılacak</span><b>${money(x.siraTaksit)}</b></div>` : ''}
    </div>
    <div class="bp-grup">
      <div class="bp-baslik">Gelecek Hesap Özeti <span class="muted">${ayEtiketi(x.cur)} ekstresi</span></div>
      ${x.donemBorcu > 0.005 && Math.abs(x.donemBorcu - x.kalanDonem) > 0.005 ? `<div class="bp-satir"><span>Dönem Borcu (ekstre tutarı)</span><b>${borcMoney(x.donemBorcu)}</b></div>
      <div class="bp-satir alt"><span>Bu dönem ödenen</span><b class="yesil">${money(x.buDonemOdenen)}</b></div>` : ''}
      <div class="bp-satir buyuk"><span>Kalan Hesap Özeti Borcu</span><b class="${x.kalanDonem > 0.005 ? 'kirmizi' : 'yesil'}">${x.kalanDonem > 0.005 ? borcMoney(x.kalanDonem) : (x.donemBorcu > 0.005 ? 'ödendi ✓' : money(0))}</b></div>
      <div class="bp-satir buyuk"><span>Kalan Asgari Ödeme Tutarı</span><b class="${x.kalanAsgari > 0.005 ? 'turuncu' : ''}">${money(x.kalanAsgari)}</b></div>
      <div class="bp-satir alt"><span>Hesap kesimi</span><b>${fmtDate(x.E.kesim, { day: 'numeric', month: 'long' })} · sıradaki ${fmtShort(x.sonrakiKesim)}</b></div>
      <div class="bp-satir alt"><span>Asgariyi son ödeme günü</span><b>${fmtDate(x.sonOdeme, { day: 'numeric', month: 'long' })}${due}</b></div>
    </div>
  </div>`;
}

/* ---------------- ADIM ADIM KART KURULUMU ----------------
   Yeni kart açınca (ya da "Adım adım" ile) bankanın ekranını sırayla sorar,
   her adımda ne olduğunu anlatır; en sonda bankadaki gibi özet tabloyu gösterir. */
async function kartSihirbaz(c) {
  const isNew = !c;
  const kayitli = c && kartDefter(c).islemler.some(r => !r.mutabakat);
  const x0 = c ? kartMotor(c) : null;
  const st = {
    name: c?.name || '', bank: c?.bank || 'isbank', limit: c?.limit ?? null, statementDate: c?.statementDate || '', dueDate: c?.dueDate || '',
    a_ekstre: x0 && x0.donemBorcu > 0.005 ? x0.donemBorcu : null,
    a_donem: x0 && x0.kalanDonem > 0.005 ? x0.kalanDonem : null, a_asgari: x0 && x0.donemBorcu > 0.005 ? x0.kalanAsgari : null,
    a_toplam: x0 && x0.toplamBanka > 0.005 ? x0.toplamBanka : null, a_taksit: x0 && x0.taksitliBorc > 0.005 ? x0.taksitliBorc : null,
    a_kul: null, a_bakiye: x0 && x0.kartBakiye > 0.005 ? x0.kartBakiye : null, taksitGir: true
  };
  const N = 5;
  const bilgi = (h) => `<div class="sb-bilgi">${h}</div>`;
  const esit = (a, b, cls = '') => `<div class="sb-esit ${cls}"><span>${a}</span><b>${b}</b></div>`;
  const adimlar = [
    /* 1 — kart */
    () => modal({ adim: [1, N], title: isNew ? 'Yeni kredi kartı' : 'Kartını adım adım güncelle', wide: true, submit: 'İleri →',
      desc: `${isNew ? 'Kartını birkaç adımda kuralım.' : 'Bankadaki rakamları sırayla girelim.'} Rakamları banka uygulamanda kartının <b class="hl">Harcama ve Borç Bilgileri</b> ekranından okuyabilirsin — burada aynı adlarla soracağım.`,
      fields: [
        { k: 'name', label: 'Kartının adı', v: st.name, ph: 'İş Bankası Maximum' },
        { type: 'group', cols: 2, items: [
          { k: 'bank', label: 'Banka / faiz şeması', type: 'select', v: st.bank, opts: BANKA_SECENEK },
          { k: 'limit', label: 'Toplam Kart Limiti', type: 'money', v: st.limit, ph: '99.990' }
        ] }
      ],
      live: (v) => bilgi(`<b>Toplam kart limiti</b>, bankanın sana tanıdığı üst sınır. Kullanılabilir limit = toplam limit − toplam borç; bunu ben hesaplayacağım.`),
      onSubmit: (v) => { if (!v.name) { toast('Kart adı gerekli', 'err'); return false; } } }),
    /* 2 — tarihler */
    () => modal({ adim: [2, N], title: 'Tarihler', wide: true, submit: 'İleri →', geri: '← Geri',
      desc: 'Ayın kaçında olduklarını seç — banka uygulamanda kartının detayında yazar.',
      fields: [{ type: 'group', cols: 2, items: [
        { k: 'statementDate', label: 'Hesap kesimi — ayın kaçı?', type: 'select', v: kartGunu(st.statementDate), opts: kartGunSecenek('— seç —') },
        { k: 'dueDate', label: 'Asgari son ödeme — ayın kaçı?', type: 'select', v: kartGunu(st.dueDate), opts: kartGunSecenek(`— kesimden ${semaOf(st).sonOdemeGun || 10} gün sonra`) }
      ] }],
      live: (v) => {
        if (!v.statementDate) return bilgi('Hesap kesimi, o aya kadarki harcamalarının ekstreye (hesap özetine) yazıldığı gündür.');
        const t = { ...kartGunCevir({ statementDate: v.statementDate, dueDate: v.dueDate }), bank: st.bank }, cur = kesimAyi(t), son = sonOdemeTarihi(t, cur);
        return bilgi(`Her ayın <b>${kesimGunu(t)}</b>'inde ekstren kesilir; o güne kadarki harcamaların o ayın ekstresine, sonrakiler bir sonrakine yazılır.<br>
          Son kesilen ekstre: <b>${ayEtiketi(cur)}</b> (${fmtShort(kesimTarihiAy(t, cur))}) · asgariyi son ödeme günü: <b>${fmtDate(son, { day: 'numeric', month: 'long' })}</b> (${relDays(daysTo(son))})<br>
          Sıradaki kesim: <b>${fmtShort(kesimTarihiAy(t, ayKaydir(cur, 1)))}</b>`)
          + (v.dueDate ? '' : `<div class="ml-not">Son ödeme günü boşsa kesimden ${semaOf(st).sonOdemeGun || 10} gün sonrası varsayılır.</div>`);
      },
      onSubmit: (v) => { if (!v.statementDate) { toast('Hesap kesim tarihi gerekli', 'err'); return false; } } }),
    /* 3 — bu ayki borç */
    () => modal({ adim: [3, N], title: 'Hesap Özeti — bu ayın borcu', wide: true, submit: 'İleri →', geri: '← Geri',
      desc: 'Son kesilen ekstrenin (hesap özetinin) rakamları. <b class="hl">Dönem borcu</b> ekstrenin ilk kesildiğindeki tutarı; <b class="hl">Kalan Hesap Özeti Borcu</b> o tutardan ödemelerinden sonra kalan. Faiz yalnızca kalana işler. Asgariyi ödediysen 0 yaz.',
      fields: [
        { type: 'group', cols: 2, items: [
          { k: 'a_ekstre', label: 'Dönem Borcu (hesap özeti tutarı)', type: 'money', v: st.a_ekstre, ph: '40.000,00 — bilmiyorsan boş' },
          { k: 'a_donem', label: 'Kalan Hesap Özeti Borcu', type: 'money', v: st.a_donem, ph: '25.000,00' }
        ] },
        { k: 'a_asgari', label: 'Kalan Asgari Ödeme Tutarı', type: 'money', v: st.a_asgari, ph: 'ödediysen 0 · bilmiyorsan boş' }
      ],
      live: (v) => {
        const ekstre0 = v.a_ekstre == null ? kSay(v.a_donem) : kSay(v.a_ekstre), kalan = v.a_donem == null ? ekstre0 : kSay(v.a_donem), ekstre = ekstre0, a = v.a_asgari;
        if (v.a_donem == null && v.a_ekstre != null) return bilgi('Kalan boşsa bu dönem hiç ödeme yapmadığını varsayarım: kalan = ' + money(ekstre) + '.') + esit('Dönem borcu', money(ekstre)) + esit('Kalan hesap özeti borcu', money(kalan), 'toplam');
        const oran = asgariOrani({ limit: st.limit, bank: st.bank }) * 100, tamAsg = ekstre * oran / 100;
        let h = '';
        if (ekstre > 0.005) {
          h += esit('Dönem borcu (ekstre tutarı)', money(ekstre));
          if (ekstre - kalan > 0.005) h += esit('− Bu dönem ödediğin', money(ekstre - kalan));
          h += esit('= Kalan hesap özeti borcu', money(kalan), 'toplam');
          h += esit(`Asgari (dönem borcunun %${fmtNum(oran, 0)}'i)`, money(tamAsg)) + esit('Kalan asgari', a != null ? money(a) : money(Math.max(0, tamAsg - (ekstre - kalan))) + ' (hesaplandı)');
        }
        if (v.a_ekstre != null && kalan > v.a_ekstre + 0.5) h += '<div class="ml-not neg">Kalan, dönem borcundan büyük olamaz.</div>';
        if (a != null && a > kalan + 0.5) h += '<div class="ml-not neg">Kalan asgari, kalan hesap özeti borcundan büyük olamaz.</div>';
        h += bilgi('<br>Kalanı son ödeme gününe kadar <b>tamamen</b> ödersen faiz işlemez. En az <b>asgariyi</b> ödersen gecikme olmaz ama kalanına faiz işler.');
        return h;
      },
      onSubmit: (v) => { if (v.a_ekstre != null && v.a_donem != null && v.a_donem > v.a_ekstre + 0.5) { toast('Kalan hesap özeti borcu, dönem borcundan büyük olamaz', 'err'); return false; } } }),
    /* 4 — toplam borç */
    () => modal({ adim: [4, N], title: 'Toplam Borç ve Gelecek Dönem Taksitleri', wide: true, submit: 'İleri →', geri: '← Geri',
      desc: 'Banka uygulamasında <b class="hl">Toplam Borç</b> ve <b class="hl">Gelecek Dönem Taksitleri</b>. Toplam borç, bu ayki hesap özetinden ayrı: içinde kesimden sonraki harcamaların ve gelecek aylara düşecek taksitler de var.',
      fields: [{ type: 'group', cols: 2, items: [
        { k: 'a_toplam', label: 'Toplam Borç', type: 'money', v: st.a_toplam, ph: '60.000,00' },
        { k: 'a_taksit', label: 'Gelecek Dönem Taksitleri', type: 'money', v: st.a_taksit, ph: '20.000,00' }
      ] }],
      live: (v) => {
        const d = kSay(st.a_donem), T = v.a_toplam, G = v.a_taksit;
        if (T == null) return bilgi('Toplam borcu yazınca nasıl bölündüğünü göstereceğim.');
        const ks = yuvarla(T - d - (G || 0));
        let h = esit('Kalan hesap özeti borcu (bu ayın kalanı)', money(d)) + esit('Kesimden sonraki harcamalar', money(Math.max(0, ks)))
          + esit('Gelecek dönem taksitleri', money(G || 0)) + esit('Toplam borç', money(T), 'toplam');
        if (ks < -0.5) h += `<div class="ml-not neg">Toplam borç, hesap özeti + taksitlerden ${money(-ks)} az — rakamları kontrol et.</div>`;
        else h += `<div class="ml-not">Kesimden sonraki harcamalar = toplam − hesap özeti − taksitler. Bunlar sıradaki ekstreye (${ayEtiketi(ayKaydir(kesimAyi({ statementDate: st.statementDate }), 1))}) yazılacak.</div>`;
        if (G > 0) h += `<div class="ml-not">${money(G)} taksit borcunun hangi alışverişlerden geldiğini sonra girersen, her ay ne ödeyeceğin ekstrelerde görünür.</div>`;
        return h;
      } }),
    /* 5 — özet (kullanılabilir limit otomatik: limit − toplam borç; istersen elle) */
    () => {
      const t = kartAcilisTaslak(c, { ...st, a_bakiye: kayitli ? undefined : 0 });
      let x = kartMotor(t.tmp);
      if (kayitli) {   /* kayıtlı kartta önizleme = karşılaştırma sonrası hali */
        const p = kartMutabakatPlani(c, { donemBorcu: st.a_ekstre, kalanDonem: st.a_donem, kalanAsgari: st.a_asgari, toplam: st.a_toplam, gelecekTaksit: st.a_taksit, kullanilabilir: st.a_kul }, 'harcama');
        x = kartMotor({ ...c, defter: { ...kartDefter(c), islemler: [...kartDefter(c).islemler, ...p.ek], asgariSabit: { ...kartDefter(c).asgariSabit, ...p.sabit },
          taksitAcik: p.taYeni !== undefined ? p.taYeni : kartDefter(c).taksitAcik } });
      }
      const L = kSay(st.limit), T = kSay(st.a_toplam), hes = yuvarla(L - T);
      return modal({ adim: [5, N], title: 'Kartın hazır — özet', wide: true, submit: isNew ? 'Kartı Oluştur' : 'Kaydet', geri: '← Geri',
        desc: kayitli ? 'Kartında kayıtlar olduğu için bu rakamlar <b class="hl">bankayla karşılaştırılıp</b> farklar kayıtlara işlenecek.' : 'Bankadaki ekranın aynısı. Kaydettikten sonra harcamalarını, ödemelerini ve taksitlerini kartın üstündeki butonlarla girersin — rakamlar kendiliğinden güncellenir.',
        fields: [
          ...(x.girilmemisTaksit > 0.005 ? [{ k: 'taksitGir', type: 'checkbox', label: 'Bitince taksitlerimi girmeye başlayayım', v: st.taksitGir }] : []),
          { k: 'kulElle', type: 'checkbox', label: `Kullanılabilir limit otomatik hesaplandı (${money(hes)}) — bankadaki farklıysa elle gireceğim`, v: st.a_kul != null },
          { k: 'a_kul', label: 'Bankadaki Kullanılabilir Kart Limiti', type: 'money', v: st.a_kul, ph: paraBicim(hes) }
        ],
        live: (v) => {
          kartAlanGoster('a_kul', !!v.kulElle);
          if (!v.kulElle || v.a_kul == null) return '';
          const f = yuvarla(v.a_kul - hes);
          return Math.abs(f) <= 1 ? '<div class="ml-not">✓ Bankayla birebir tutuyor.</div>'
            : `<div class="ml-not neg">Hesaplanan ${money(hes)}, banka ${money(v.a_kul)} diyor — fark ${money(Math.abs(f))}. Provizyondaki (henüz yansımamış) bir harcama ya da yanlış girilmiş bir rakam olabilir.</div>`;
        },
        extraHTML: `<div class="modal-live" style="display:block">${kartBankaPaneli(x, null)}${t.uyari ? `<div class="ml-not neg">${t.uyari}</div>` : ''}</div>` });
    }
  ];
  let i = 0;
  while (i < N) {
    const r = await adimlar[i]();
    if (!r) return;
    const geri = r.__geri; delete r.__geri;
    if ('kulElle' in r) { if (!r.kulElle) r.a_kul = null; delete r.kulElle; }
    Object.assign(st, kartGunCevir(r));
    if (i === 2 && st.a_donem == null && st.a_ekstre != null) st.a_donem = st.a_ekstre;   // kalan boş → hiç ödenmemiş
    if (i === 2 && st.a_ekstre == null && st.a_donem != null) st.a_ekstre = st.a_donem;   // dönem boş → ödeme yok varsay
    i = geri ? Math.max(0, i - 1) : i + 1;
  }

  /* uygula */
  const temel = { name: st.name, bank: st.bank, limit: st.limit, statementDate: st.statementDate, dueDate: st.dueDate };
  let k = c;
  const once = c ? JSON.parse(JSON.stringify(c)) : null;
  if (isNew) {
    k = { id: uid(), ...temel, createdAt: Date.now() };
    k.defter = { v: 3, baslangicAy: kesimAyi(k), acilis: {}, islemler: [], asgariSabit: {}, banka: null, sonKesimBildirim: kesimAyi(k), olusturma: Date.now() };
    D.cards = D.cards || []; D.cards.push(k);
  } else Object.assign(k, temel);
  const d = kartDefter(k);
  if (!kayitli) {
    const t = kartAcilisTaslak(k, { ...st, a_bakiye: 0 });
    d.baslangicAy = kesimAyi(k);
    d.acilis = t.acilis;
    if (t.toplamGirildi) d.taksitAcik = t.ta;
    if (st.a_asgari != null) d.asgariSabit = {};
  } else {
    const B = { donemBorcu: st.a_ekstre, kalanDonem: st.a_donem, kalanAsgari: st.a_asgari, toplam: st.a_toplam, gelecekTaksit: st.a_taksit, kullanilabilir: st.a_kul };
    const p = kartMutabakatPlani(k, B, 'harcama');
    for (const e of p.ek) d.islemler.push(e);
    Object.assign(d.asgariSabit, p.sabit);
    if (p.taYeni !== undefined) d.taksitAcik = p.taYeni;
  }
  d.banka = { at: Date.now(), ekstre: kesimAyi(k), donemBorcu: st.a_ekstre, kalanDonem: st.a_donem, kalanAsgari: st.a_asgari, toplam: st.a_toplam, gelecekTaksit: st.a_taksit, kullanilabilir: st.a_kul };
  touch();
  const x = kartMotor(k);
  const msj = `${k.name}: hesap özeti ${money(x.kalanDonem)} · toplam borç ${money(x.toplamBanka)} · kullanılabilir ${money(x.kullanilabilir)}`;
  if (isNew) toast(msj, 'ok');
  else toastGeriAl(msj, () => { for (const key of Object.keys(k)) delete k[key]; Object.assign(k, once); touch(); toast('Geri alındı', 'ok'); });
  if (st.taksitGir && x.girilmemisTaksit > 0.005) setTimeout(() => kartTaksitSihirbaz(k.id, { tur: 'mevcut' }), 350);
}

async function kartAyarlari(c) {
  const isNew = !c;
  const d = c ? kartDefter(c) : null;
  const a = d ? d.acilis : {};
  const x0 = c ? kartMotor(c) : null;
  const r = await modal({
    title: isNew ? 'Yeni Kredi Kartı' : 'Kart Ayarları',
    wide: true,
    desc: `Üstte kartın bilgileri, altta <b class="hl">kayıt tutmaya başladığın andaki</b> banka rakamları (açılış). Adım adım girmek için kartın üstündeki <b class="hl">Adım adım</b>'ı kullan. Bildiklerini yaz: dönem borcu ve toplam borcu yazarsan aradaki fark <b class="hl">girilmemiş taksit borcu</b> olarak görünür; taksitli alışverişlerini girdikçe azalır. Sonraki her harcamayı, taksiti ve ödemeyi kartın üstündeki butonlarla girersin.${!isNew ? ' Bankadaki rakamlar sonradan değiştiyse <b class="hl">Bankadaki Rakamlar</b>\'ı kullan.' : ''}`,
    fields: [
      { type: 'group', cols: 3, items: [
        { k: 'name', label: 'Kart adı', v: c?.name, ph: 'İş Bankası Maximum' },
        { k: 'bank', label: 'Banka / faiz şeması', type: 'select', v: c?.bank || 'isbank',
          opts: BANKA_SECENEK },
        { k: 'limit', label: 'Kart limiti', type: 'money', v: c?.limit, ph: '105.000' }
      ] },
      { type: 'group', cols: 1, items: [
        { k: 'musteriLimiti', label: 'Bu bankadaki müşteri limitin (tüm kartlarının toplamı) — asgari oranı buna göre: ≤100.000 %20 · 100.000–200.000 %30 · üstü %40 (Paraf Esnaf\'ta hep %20)', type: 'money', v: c?.musteriLimiti, ph: 'boş = kart limiti' }
      ] },
      { type: 'group', cols: 3, items: [
        { k: 'statementDate', label: 'Hesap kesimi — ayın kaçı?', type: 'select', v: kartGunu(c?.statementDate), opts: kartGunSecenek('— seç —') },
        { k: 'dueDate', label: 'Asgari son ödeme — ayın kaçı?', type: 'select', v: kartGunu(c?.dueDate), opts: kartGunSecenek('— kesimden 10 gün sonra (Paraf Esnaf: 5)') },
        { k: 'plannedPayment', label: 'Ödemeyi planladığın tutar', type: 'money', v: c?.plannedPayment, ph: 'boş = kalan asgari' }
      ] },
      { type: 'group', cols: 3, items: [
        { k: 'akdiRate', label: 'Akdi faiz % (boş = otomatik)', type: 'percent', v: c?.akdiRate, ph: 'oto' },
        { k: 'gecikmeRate', label: 'Gecikme faizi % (boş = oto)', type: 'percent', v: c?.gecikmeRate, ph: 'oto' },
        { k: 'cashRate', label: 'Nakit avans faizi % (boş = oto)', type: 'percent', v: c?.cashRate, ph: 'oto' }
      ] },
      { type: 'group', cols: 3, items: [
        { k: 'a_ekstre', label: 'Açılışta · Dönem Borcu (ekstre tutarı)', type: 'money', v: a.donemBorcu || null, ph: '40.000,00' },
        { k: 'a_donem', label: 'Açılışta · Kalan Hesap Özeti Borcu', type: 'money', v: (kSay(a.donemBorcu) - kSay(a.odenen)) || null, ph: '25.000,00' },
        { k: 'a_asgari', label: 'Açılışta · Kalan Asgari Ödeme', type: 'money', v: a.asgari, ph: 'boş = %20/%30/%40' }
      ] },
      { type: 'group', cols: 2, items: [
        { k: 'a_toplam', label: 'Açılışta · Toplam Borç', type: 'money', v: null, ph: x0 ? 'şu an ' + paraBicim(x0.toplamBanka) : '60.000,00' },
        { k: 'a_taksit', label: 'Açılışta · Gelecek Dönem Taksitleri', type: 'money', v: null, ph: x0 ? 'şu an ' + paraBicim(x0.taksitliBorc) : '20.000,00' }
      ] },
      { type: 'group', cols: 2, items: [
        { k: 'a_bakiye', label: 'Bankada borca işlenmemiş yüklü para', type: 'money', v: a.bakiye || null, ph: 'genelde 0' },
        { k: 'a_avans', label: 'Hesap özetinin nakit avans kısmı', type: 'money', v: a.nakitAvans || null, ph: '0' }
      ] }
    ],
    live: (v) => {
      const t = kartAcilisTaslak(c, v);
      const x = kartMotor(t.tmp);
      const sat = kSat;
      let h = '<div class="ml-baslik">Kartın şöyle görünecek</div>';
      h += sat('Kalan dönem borcu', money(x.kalanDonem)) + sat('Kalan asgari', money(x.kalanAsgari) + (t.acilis.asgari == null && x.kalanDonem ? ` · %${fmtNum(x.minPct, 0)} varsayıldı` : ''));
      h += sat('+ Kesimden sonraki harcamalar', money(x.kesimSonrasi)) + sat('= Güncel borç', money(x.guncelBorc));
      if (x.gelecekTaksit > 0.005) h += sat('+ Kayıtlı taksitler', money(x.gelecekTaksit));
      if (x.girilmemisTaksit > 0.005) h += sat('+ Girilmemiş taksit borcu', money(x.girilmemisTaksit), 'var(--orange)');
      h += sat('= Toplam borç', money(x.toplamBanka));
      if (x.kartBakiye > 0.005) h += sat('− Karta yüklü para', money(x.kartBakiye), 'var(--green)');
      if (x.L) h += sat('Kullanılabilir limit', money(x.kullanilabilir), 'var(--green)');
      if (x.girilmemisTaksit > 0.005) h += `<div class="ml-not">${money(x.girilmemisTaksit)} taksit borcun var ama hangi taksitler olduğu girilmedi. Kaydettikten sonra <b>+ Taksitli</b> ile taksitli alışverişlerini (alış tarihiyle) gir — girdikçe bu tutar azalır.</div>`;
      if (t.uyari) h += `<div class="ml-not neg">${t.uyari}</div>`;
      return h;
    },
    onSubmit: (v) => { if (!v.name) { toast('Kart adı gerekli', 'err'); return false; } if (!v.statementDate) { toast('Hesap kesim günü gerekli', 'err'); return false; } }
  });
  if (!r) return;
  Object.assign(r, kartGunCevir(r));
  const temel = { name: r.name, bank: r.bank, limit: r.limit, musteriLimiti: r.musteriLimiti, statementDate: r.statementDate, dueDate: r.dueDate,
    plannedPayment: r.plannedPayment, akdiRate: r.akdiRate, gecikmeRate: r.gecikmeRate, cashRate: r.cashRate };
  let k = c;
  const once = c ? JSON.parse(JSON.stringify(c)) : null;
  if (isNew) {
    k = { id: uid(), ...temel, createdAt: Date.now() };
    k.defter = { v: 3, baslangicAy: kesimAyi(k), acilis: {}, islemler: [], asgariSabit: {}, banka: null, sonKesimBildirim: kesimAyi(k), olusturma: Date.now() };
    D.cards = D.cards || []; D.cards.push(k);
  } else Object.assign(k, temel);
  const t = kartAcilisTaslak(k, r);
  const dd = kartDefter(k);
  /* henüz hiç kayıt yoksa açılış bugünün ekstresine taşınır */
  if (!dd.islemler.length) dd.baslangicAy = kesimAyi(k);
  dd.acilis = { ...dd.acilis, ...t.acilis };
  if (t.toplamGirildi) dd.taksitAcik = t.ta;
  touch();
  const x = kartMotor(k);
  const msj = `${k.name}: dönem borcu ${money(x.kalanDonem)} · toplam ${money(x.toplamBanka)}${x.girilmemisTaksit > 0.005 ? ` (${money(x.girilmemisTaksit)} girilmemiş taksit)` : ''} · kullanılabilir ${money(x.kullanilabilir)}`;
  if (isNew) toast(msj, 'ok');
  else toastGeriAl(msj, () => { for (const key of Object.keys(k)) delete k[key]; Object.assign(k, once); touch(); toast('Ayarlar geri alındı', 'ok'); });
}

/* ---------------- harcama / iade / avans / faiz ---------------- */
async function kartIslemDuzenle(kartId, r, hazir = {}) {
  const c = (D.cards || []).find(z => z.id === kartId);
  if (!c) return;
  const isNew = !r;
  const x0 = kartMotor(c, { haric: r && r.id });
  const tur0 = r ? r.tur : (hazir.tur || 'harcama');
  const adet0 = r ? kAdet(r) : (hazir.adet || 1);
  const girilen0 = r ? (kAdet(r) > 1 && r.giris === 'aylik' ? (r.girilen != null ? r.girilen : r.tutar / kAdet(r)) : Math.abs(r.tutar)) : null;
  /* taksit iki yoldan girilir: bankada zaten olan (girilmemiş taksitten düşer) ya da yeni alınan (borca eklenir) */
  const iki = x0.girilmemisTaksit > 0.005 || (r && r.mevcutTaksit != null) || hazir.taksitTuru === 'mevcut';
  const tur0Taksit = r ? (r.mevcutTaksit ? 'mevcut' : 'yeni') : (hazir.taksitTuru || (x0.girilmemisTaksit > 0.005 && (hazir.adet || 1) > 1 ? 'mevcut' : 'yeni'));

  const sahte = (v) => {
    const tur = v.tur || 'harcama';
    const adet = tur === 'harcama' ? Math.max(1, Math.round(Number(v.adet) || 1)) : 1;
    const g = Math.max(0, Number(v.tutar) || 0);
    const T = adet > 1 && v.giris === 'aylik' ? yuvarla(g * adet) : yuvarla(g);
    const at = zamanBirlestir(v.tarih, v.saat, r ? r.at : null);
    const mevcut = v.taksitTuru ? v.taksitTuru === 'mevcut' : (r ? r.mevcutTaksit : undefined);
    /* "kaçıncı taksitteyim" verildiyse ilk taksitin ekstresi ondan çıkar (3/9 → 3 taksit ekstreye yazılmış) */
    const kac = adet > 1 && v.kacinci != null && v.kacinci !== '' ? Math.max(0, Math.min(adet, Math.round(Number(v.kacinci) || 0))) : null;
    const ekstreAy = kac != null ? ayKaydir(kesimAyi(c), 1 - kac) : (v.ekstre && v.ekstre !== 'oto' ? v.ekstre : harcamaEkstreAyi(c, at));
    return { id: r ? r.id : 'onizleme', tur, tutar: T, adet, at, ekstreAy, kacinci: kac,
      baslik: v.baslik, kategori: v.kategori, gocOncesi: r ? r.gocOncesi : false, acilistaYok: r ? r.acilistaYok : false,
      mevcutTaksit: adet > 1 ? mevcut : undefined };
  };

  /* harcama / yeni taksit / nakit avans limiti aşamaz (kartı eklemeden önce alınmış taksit borcu artırmaz) */
  const kartIslemLimit = (k) => (k.tur === 'harcama' || k.tur === 'avans') && !(k.adet > 1 && k.mevcutTaksit) ? kartLimitAsimi(c, [k], r && r.id) : null;
  const onizleme = (v) => {
    const k = kartMevcutTaksitHazirla(c, sahte(v), r && r.id);
    if (!k.tutar) return '<div class="ml-bos">Tutarı gir; hangi ekstreye yazılacağını ve borcuna etkisini burada göstereyim.</div>';
    const x1 = kartMotor(c, { haric: r && r.id, ek: [k] });
    const asim = kartIslemLimit(k);
    const t = kartTaksitDurum(c, k, x1.cur);
    let h = `<div class="ml-baslik">${k.tur === 'harcama' ? (k.adet > 1 ? `${k.adet} taksit · aylık ${money(k.tutar / k.adet)}` : 'Tek çekim') : KART_TUR[k.tur][1]}</div>`;
    h += kSat('Tutar', (k.tur === 'iade' ? '−' : '') + money(k.tutar));
    if (k.adet > 1) {
      h += kSat('İlk taksit', `${ayEtiketi(k.ekstreAy)} ekstresi`) + kSat('Son taksit', `${ayEtiketi(t.sonAy)} ekstresi`);
      if (t.yazilan) h += kSat('Ekstreye yazılmış', `${t.yazilan}/${k.adet} taksit`, 'var(--txt-2)');
      h += kSat('Kalan taksit borcu', money(t.kalanTutar), t.kalanTutar ? 'var(--orange)' : 'var(--green)');
    } else {
      const kesildi = ayFarki(k.ekstreAy, x1.cur) >= 0;
      h += kSat('Ekstre', `${ayEtiketi(k.ekstreAy)} · kesim ${fmtShort(kesimTarihiAy(c, k.ekstreAy))}${kesildi ? ' · kesilmiş' : ''}`, kesildi ? 'var(--orange)' : '');
    }
    const dahil = x1.acilisli && (k.tur === 'harcama' || k.tur === 'avans') && ayFarki(k.ekstreAy, x1.bas) >= 0 && !k.acilistaYok;
    if (dahil) h += `<div class="ml-not">${ayEtiketi(x1.bas)} ve önceki ekstreler açılış bakiyesine dahil — ${k.adet > 1 ? 'bu taksitlerin o ekstrelere düşen kısmı' : 'bu harcama'} tekrar sayılmaz. Bankayla karşılaştırınca eksik çıkarsa orada eklenir.</div>`;
    if (k.adet > 1 && iki) {
      if (k.mevcutTaksit) {
        const t = kartTaksitDurum(c, k, x1.cur);
        h += `<div class="ml-not">Bankada zaten olan taksit: toplam borcun <b>değişmez</b>, taksit yalnızca aylara dağılır.${x0.girilmemisTaksit > 0.005 ? ` Girilmemiş taksit ${money(x0.girilmemisTaksit)} → <b>${money(x1.girilmemisTaksit)}</b>.` : ''}</div>`;
        if (k.borctaVar) h += `<div class="ml-not">${money(k.borctaVar)}'i borcunda başka bir kalemde (kesimden sonraki harcamalar / banka farkı) zaten sayılmış — ${ayEtiketi(k.borctaAy)} ekstresinden düşülür, iki kez sayılmaz.</div>`;
      } else h += `<div class="ml-not">Yeni taksit: toplam borca ${money(k.tutar)} eklenir, girilmemiş taksit (${money(x0.girilmemisTaksit)}) değişmez.</div>`;
    }
    const fark = kartFarkSatirlari(x0, x1, ['kalanDonem', 'kalanAsgari', 'kesimSonrasi', 'guncelBorc', 'gelecekTaksit', 'toplamBanka', 'kullanilabilir', 'siraTahmin']);
    h += '<div class="ml-ayirac"></div><div class="ml-baslik">Kartına etkisi</div>' + (fark || '<div class="ml-bos">Rakamlar değişmiyor.</div>');
    if (k.tur === 'avans') h += `<div class="ml-not neg">Nakit avansa çekildiği günden faiz işler (%${fmtNum(x1.nakitPct, 2)}).</div>`;
    if (asim) h += `<div class="ml-not neg">⛔ ${kartLimitMesaj(asim)}</div>`;
    return h;
  };

  const res = await modal({
    title: isNew ? (tur0 === 'harcama' ? (adet0 > 1 ? (tur0Taksit === 'mevcut' && iki ? 'Bankadaki Taksiti Gir' : 'Yeni Taksitli Alışveriş') : 'Harcama Ekle') : 'Kart İşlemi Ekle') : 'Kart İşlemini Düzenle',
    wide: true,
    desc: `Kesim günü her ayın <b class="hl">${kesimGunu(c)}</b>'i: o günden önceki işlem o ayın, sonrası sıradaki ayın ekstresine yazılır. <b class="hl">Taksitli</b> alışverişin her taksiti art arda ekstrelere düşer; eski bir taksitli alışverişi girerken alış tarihini yazman yeterli, kaçıncı taksitte olduğun kendiliğinden çıkar.`,
    fields: [
      { type: 'group', cols: 2, items: [
        { k: 'tur', label: 'İşlem', type: 'select', v: tur0, opts: [['harcama', 'Harcama / alışveriş'], ['iade', 'İade (karta geri gelen)'], ['avans', 'Nakit avans'], ['faiz', 'Faiz / ücret / komisyon']] },
        { k: 'baslik', label: 'Ne aldın / açıklama', v: r?.baslik, ph: 'Market, telefon, uçak bileti…' }
      ] },
      { type: 'group', cols: 3, items: [
        { k: 'kategori', label: 'Kategori', type: 'select', v: katCoz(r?.kategori || 'alisveris'), opts: katSecenek() },
        { k: 'tarih', label: 'Tarih', type: 'date', v: toISO(r ? new Date(r.at) : today0()) },
        { k: 'saat', label: 'Saat', type: 'time', v: saatISO(r ? r.at : Date.now()) }
      ] },
      { type: 'group', cols: 3, items: [
        { k: 'adet', label: 'Ödeme şekli (harcamada)', type: 'select', v: adet0, opts: KART_TAKSITLER.map(n => [n, n === 1 ? 'Tek çekim' : `${n} taksit`]) },
        { k: 'giris', label: 'Tutar türü (taksitliyse)', type: 'select', v: r?.giris || 'toplam', opts: [['toplam', 'Alışverişin toplamı'], ['aylik', 'Aylık taksit tutarı']] },
        { k: 'tutar', label: 'Tutar', type: 'money', v: girilen0, ph: '2.500' }
      ] },
      { k: 'ekstre', label: 'Hangi ekstreye yazılır (ertelemeli taksitte değiştir)', type: 'select', v: r && r.ekstreSecim && r.ekstreSecim !== 'oto' ? r.ekstreSecim : 'oto', opts: kartEkstreSecenek(c) },
      { k: 'not', label: 'Not', v: r?.not || '', ph: 'Mağaza, sipariş no…' },
      ...(iki && (tur0 === 'harcama') ? [{ type: 'group', cols: 21, items: [
        { k: 'taksitTuru', label: 'Bu taksit (taksitliyse)', type: 'select', v: tur0Taksit, opts: [
          ['mevcut', `Bankada zaten olan taksitim — girilmemiş taksitten (${money(x0.girilmemisTaksit)}) düşsün`],
          ['yeni', 'Yeni aldığım taksit — borcuma eklensin']] },
        { k: 'kacinci', label: 'Kaçıncı taksitte? (3/9 ise 3)', type: 'number', v: r && r.kacinci != null ? r.kacinci : null, ph: 'boş = tarihten' }
      ] }] : [])
    ],
    submit: isNew ? 'Kaydet' : 'Değişikliği Kaydet',
    live: onizleme,
    onSubmit: (v) => {
      if (!v.tutar || v.tutar <= 0) { toast('Tutar gerekli', 'err'); return false; }
      const a = kartIslemLimit(sahte(v));
      if (a) { toast(kartLimitMesaj(a), 'err'); return false; }
    }
  });
  if (!res) return;
  const k = sahte(res);
  const kayit = { tur: k.tur, tutar: k.tutar, adet: k.adet, at: k.at, ekstreAy: k.ekstreAy, ekstreSecim: res.ekstre || 'oto',
    giris: k.adet > 1 ? res.giris : 'toplam', girilen: res.tutar, baslik: res.baslik || '', kategori: katKoru(res.kategori, r && r.kategori), not: res.not || '' };
  if (k.mevcutTaksit !== undefined) kayit.mevcutTaksit = k.mevcutTaksit;
  if (k.kacinci != null) { kayit.kacinci = k.kacinci; kayit.ekstreSecim = 'oto'; }
  kartMevcutTaksitHazirla(c, kayit, r && r.id);
  let hedef, once = null;
  if (isNew) hedef = kartKayitEkle(c, { ...kayit, eklendi: Date.now() });
  else { once = JSON.parse(JSON.stringify(r)); delete r.borctaVar; delete r.borctaAy; Object.assign(r, kayit, { duzenlendi: Date.now() }); hedef = r; }
  touch();
  const x = kartMotor(c);
  const geri = isNew
    ? () => { kartKayitSil(c, hedef.id); touch(); toast('Geri alındı', 'ok'); }
    : () => { for (const key of Object.keys(hedef)) delete hedef[key]; Object.assign(hedef, once); touch(); toast('Değişiklik geri alındı', 'ok'); };
  toastGeriAl(`${kartKayitAd(hedef)} ${isNew ? 'eklendi' : 'güncellendi'} · güncel borç ${money(x.guncelBorc)} · kullanılabilir ${money(x.kullanilabilir)}`, geri);
}

/* ---------------- BORÇ ÖDE ---------------- */
async function kartBorcOde(kartId, hazir = {}) {
  const c = (D.cards || []).find(z => z.id === kartId);
  if (!c) return;
  const x0 = kartMotor(c);
  if (x0.guncelBorc <= 0.005) { toast('Ödenecek borç görünmüyor', 'warn'); return; }
  const opts = [];
  if (x0.kartBakiye > 0.005) opts.push(['bakiye', `Karta yüklediğim paradan · ${money(x0.kartBakiye)}`]);
  tlBirikimleri().forEach(z => opts.push(['b:' + z.id, `${z.name} birikiminden · ${money(Number(z.amount) || 0)}`]));
  opts.push(['', 'Başka yerden (banka hesabı vb.) — yalnızca borç düşsün']);
  const nakit = nakitBirikimi();
  const cikis0 = hazir.cikis != null ? hazir.cikis : (x0.kartBakiye > 0.005 ? 'bakiye' : (nakit ? 'b:' + nakit.id : ''));
  const hedef = x0.kalanDonem > 0.005 ? x0.kalanDonem : x0.guncelBorc;
  const tutar0 = hazir.tutar != null ? hazir.tutar : (cikis0 === 'bakiye' ? Math.min(x0.kartBakiye, hedef) : (x0.kalanAsgari > 0.005 ? x0.kalanAsgari : hedef));
  const oneri = [];
  if (x0.kalanAsgari > 0.005) oneri.push(['Kalan asgari', x0.kalanAsgari]);
  if (x0.kalanDonem > 0.005) oneri.push(['Dönem borcu', x0.kalanDonem]);
  if (x0.guncelBorc > x0.kalanDonem + 0.005) oneri.push(['Güncel borç', x0.guncelBorc]);
  if (x0.kartBakiye > 0.005) oneri.push(['Yüklü para', Math.min(x0.kartBakiye, x0.guncelBorc)]);

  const kayitYap = (v) => ({ id: 'onizleme', tur: 'odeme', tutar: yuvarla(Number(v.tutar) || 0), at: zamanBirlestir(v.tarih, null, Date.now()), cikis: v.cikis || '' });
  const onizleme = (v) => {
    const P = Math.max(0, Number(v.tutar) || 0);
    if (!P) return '<div class="ml-bos">Ödediğin tutarı gir.</div>';
    const k = kayitYap(v);
    const x1 = kartMotor(c, { ek: [k] });
    const donem = kesimAyiTarih(c, k.at);
    let h = '<div class="ml-baslik">Ödeme nereye gidiyor</div>';
    if (donem === x0.cur) {
      const asg = Math.min(P, x0.kalanAsgari), dnm = Math.min(P, x0.kalanDonem), art = Math.max(0, P - x0.kalanDonem);
      if (x0.kalanAsgari > 0.005) h += kSat('Kalan asgariden', `${money(asg)}${asg + 0.005 >= x0.kalanAsgari ? ' · asgari kapanıyor ✓' : ''}`, 'var(--green)');
      if (x0.kalanDonem > 0.005) h += kSat('Kalan dönem borcundan', `${money(dnm)}${dnm + 0.005 >= x0.kalanDonem ? ' · dönem borcu kapanıyor ✓' : ''}`, 'var(--green)');
      if (art > 0.005) h += kSat('Kesimden sonraki harcamalardan', money(art), 'var(--green)');
    } else h += `<div class="ml-not">Bu tarih ${ayEtiketi(donem)} ekstresinin dönemine düşüyor; o ekstreden düşülür.</div>`;
    h += '<div class="ml-ayirac"></div><div class="ml-baslik">Sonuç</div>' + kartFarkSatirlari(x0, x1, ['kalanAsgari', 'kalanDonem', 'guncelBorc', 'toplamBanka', 'kartBakiye', 'kullanilabilir', 'faiz']);
    if (v.cikis === 'bakiye' && P > x0.kartBakiye + 0.005) h += `<div class="ml-not neg">Kartta ${money(x0.kartBakiye)} yüklü para var — tutarı düşür ya da kaynağı değiştir.</div>`;
    if (String(v.cikis || '').startsWith('b:')) {
      const b = (D.savings || []).find(z => z.id === v.cikis.slice(2)), m = b ? Math.max(0, Number(b.amount) || 0) : 0;
      if (b) h += kSat(esc(b.name), `${money(m)} → ${money(Math.max(0, m - P))}`, 'var(--orange)');
      if (b && P > m + 0.005) h += `<div class="ml-not neg">${esc(b.name)} yetmiyor: yalnızca ${money(m)} düşülüp 0'a inecek.</div>`;
    }
    return h;
  };

  const r = await modal({
    title: 'Kart Borcunu Öde',
    wide: true,
    desc: `Kalan asgari <b class="hl">${money(x0.kalanAsgari)}</b> · kalan dönem borcu <b class="hl">${money(x0.kalanDonem)}</b> · güncel borç <b class="hl">${money(x0.guncelBorc)}</b>${x0.kartBakiye > 0.005 ? ` · karta yüklü para <b class="hl">${money(x0.kartBakiye)}</b>` : ''}.
      Ödeme kalan asgariyi ve dönem borcunu <b class="hl">birlikte</b> düşürür; asgari bitmişse yalnızca dönem borcundan, o da bitmişse kesimden sonraki harcamalardan düşer.`,
    fields: [
      { type: 'group', cols: 3, items: [
        { k: 'tutar', label: 'Ödediğin tutar', type: 'money', v: tutar0 ? yuvarla(tutar0) : null, ph: '5.000', oneriler: oneri.map(o => paraBicim(yuvarla(o[1]))), oneriAd: oneri.map(o => o[0]) },
        { k: 'cikis', label: 'Para nereden çıktı', type: 'select', v: cikis0, opts },
        { k: 'tarih', label: 'Tarih', type: 'date', v: toISO(today0()) }
      ] },
      { k: 'not', label: 'Not', v: '', ph: 'Asgari ödeme, dönem borcu…' }
    ],
    submit: 'Ödemeyi Kaydet',
    live: onizleme,
    onSubmit: (v) => {
      const P = Number(v.tutar) || 0;
      if (P <= 0) { toast('Tutar gerekli', 'err'); return false; }
      if (P > x0.guncelBorc + 0.5) { toast(`Güncel borcun ${money(x0.guncelBorc)} — fazlası ödenemez`, 'err'); return false; }
      if (v.cikis === 'bakiye' && P > x0.kartBakiye + 0.005) { toast(`Kartta ${money(x0.kartBakiye)} yüklü para var`, 'err'); return false; }
    }
  });
  if (!r) return;
  const k = kayitYap(r);
  const kayit = { tur: 'odeme', tutar: k.tutar, at: k.at, cikis: k.cikis, not: r.not || '', eklendi: Date.now() };
  if (k.cikis.startsWith('b:')) {
    const b = (D.savings || []).find(z => z.id === k.cikis.slice(2));
    if (b) { kayit.birikimId = b.id; kayit.birikimAd = b.name; kayit.dusulen = -birikimOynat(b, -k.tutar); }
  }
  const rec = kartKayitEkle(c, kayit);
  touch();
  const y = kartMotor(c);
  toastGeriAl(`${money(rec.tutar)} ödendi · kalan asgari ${money(y.kalanAsgari)} · kalan dönem borcu ${money(y.kalanDonem)}`, () => {
    kartKayitSil(c, rec.id); touch(); toast('Ödeme geri alındı', 'ok');
  });
}

/* ---------------- PARA YÜKLE ---------------- */
async function kartaYukle(kartId) {
  const c = (D.cards || []).find(z => z.id === kartId);
  if (!c) return;
  const x0 = kartMotor(c);
  const nakit = nakitBirikimi();
  const secenekler = [['', 'Düşme — sadece kayıt']].concat(tlBirikimleri().map(z => [z.id, `${z.name} · ${money(Number(z.amount) || 0)}`]));
  const r = await modal({
    title: 'Karta Para Yükle',
    wide: true,
    desc: 'Kartın içine yatırdığın parayı yaz. Para kartta <b class="hl">yüklü bakiye</b> olarak durur ve net borcundan düşülür. Bu parayla borcunu kapatmak için <b class="hl">Borç Öde</b> → "Karta yüklediğim paradan" — ya da kartın üstündeki <b class="hl">Borca uygula</b>.',
    fields: [
      { type: 'group', cols: 3, items: [
        { k: 'tutar', label: 'Yüklediğin tutar', type: 'money', v: null, ph: '2.000' },
        { k: 'kaynak', label: 'Nereden düşülsün', type: 'select', v: nakit ? nakit.id : '', opts: secenekler },
        { k: 'tarih', label: 'Tarih', type: 'date', v: toISO(today0()) }
      ] },
      { k: 'not', label: 'Not', v: '', ph: 'Havale, ATM…' }
    ],
    submit: 'Yüklemeyi Kaydet',
    live: (v) => {
      const t = Math.max(0, Number(v.tutar) || 0);
      if (!t) return '<div class="ml-bos">Karta yüklediğin tutarı gir.</div>';
      const x1 = kartMotor(c, { ek: [{ id: 'onizleme', tur: 'yukleme', tutar: t, at: Date.now() }] });
      let h = kartFarkSatirlari(x0, x1, ['kartBakiye', 'toplamBorc', 'kullanilabilir']);
      const b = v.kaynak ? (D.savings || []).find(z => z.id === v.kaynak) : null;
      if (b) { const m = Math.max(0, Number(b.amount) || 0); h += kSat(esc(b.name), `${money(m)} → ${money(Math.max(0, m - t))}`, 'var(--orange)'); }
      if (x0.kalanDonem > 0.005) h += `<div class="ml-not">Dönem borcun ${money(x0.kalanDonem)}. Kaydettikten sonra <b>Borca uygula</b> ile bu parayı asgari ve dönem borcundan düşebilirsin.</div>`;
      return h;
    },
    onSubmit: (v) => { if (!v.tutar || v.tutar <= 0) { toast('Tutar gerekli', 'err'); return false; } }
  });
  if (!r) return;
  const kayit = { tur: 'yukleme', tutar: yuvarla(r.tutar), at: zamanBirlestir(r.tarih, null, Date.now()), not: r.not || '', eklendi: Date.now() };
  const b = r.kaynak ? (D.savings || []).find(z => z.id === r.kaynak) : null;
  if (b) { kayit.birikimId = b.id; kayit.birikimAd = b.name; kayit.dusulen = -birikimOynat(b, -kayit.tutar); }
  const rec = kartKayitEkle(c, kayit);
  touch();
  const y = kartMotor(c);
  toastGeriAl(`${money(rec.tutar)} yüklendi · kart bakiyesi ${money(y.kartBakiye)}${y.kalanDonem > 0.005 ? ' — borca uygulamak için "Borca uygula"' : ''}`, () => {
    kartKayitSil(c, rec.id); touch(); toast('Yükleme geri alındı', 'ok');
  });
}

/* ---------------- KARTTAN PARA ÇEK ----------------
   Karttaki yüklü para (bakiye) çekilir: faiz işlemez, bakiye ve net borç kadar oynar.
   Çekilen tutar yüklü paradan fazlaysa fazlası NAKİT AVANS olur (faizli, sıradaki ekstreye yazılır).
   İki kayıt aynı "grup"la bağlanır; biri silinince diğeri de gider. */
function kartCekimEkle(c, a) {
  const t = yuvarla(Math.max(0, kSay(a.tutar)));
  const bakiye = Math.max(0, kartMotor(c).kartBakiye);
  const yukluden = yuvarla(Math.min(t, bakiye)), avanstan = yuvarla(t - yukluden);
  const grup = avanstan > 0.005 && yukluden > 0.005 ? uid() : null;
  const ortak = { at: a.at || Date.now(), not: a.not || '', kaynak: a.kaynak || null, ...(grup ? { grup } : {}) };
  const cekim = yukluden > 0.005 ? kartKayitEkle(c, { tur: 'cekim', tutar: yukluden, ...ortak }) : null;
  const avans = avanstan > 0.005 ? kartKayitEkle(c, { tur: 'avans', tutar: avanstan, baslik: cekim ? 'Nakit avans (yüklü para yetmedi)' : 'Nakit avans', ...ortak }) : null;
  return { cekim, avans, yukluden, avanstan };
}
/* çekimin önizlemesi: motor için geçici kayıtlar */
function kartCekimOnizleme(c, tutar) {
  const t = yuvarla(Math.max(0, kSay(tutar)));
  const bakiye = Math.max(0, kartMotor(c).kartBakiye);
  const yukluden = yuvarla(Math.min(t, bakiye)), avanstan = yuvarla(t - yukluden);
  const ek = [];
  if (yukluden > 0.005) ek.push({ id: 'onizleme-c', tur: 'cekim', tutar: yukluden, at: Date.now() });
  if (avanstan > 0.005) ek.push({ id: 'onizleme-a', tur: 'avans', tutar: avanstan, at: Date.now(), ekstreAy: harcamaEkstreAyi(c, Date.now()) });
  return { ek, yukluden, avanstan, bakiye };
}
async function kartParaCek(kartId) {
  const c = (D.cards || []).find(z => z.id === kartId);
  if (!c) return;
  const x0 = kartMotor(c);
  const hedefler = [['cuzdan', 'Cüzdanıma (nakit) — cüzdan bakiyesi artsın']]
    .concat(tlBirikimleri().map(z => ['b:' + z.id, `${z.name} birikimine — birikim artsın`]))
    .concat([['', 'Başka yere (banka hesabı vb.) — yalnızca kart oynasın']]);
  const r = await modal({
    title: 'Karttan Para Çek',
    wide: true,
    desc: x0.kartBakiye > 0.005
      ? `Kartta <b class="hl">${money(x0.kartBakiye)}</b> yüklü para var. Bu kadarını çekmek <b class="hl">faizsizdir</b> — yalnızca yüklü bakiye azalır. Fazlası <b class="hl">nakit avans</b> olur ve faiz işler.`
      : 'Kartta yüklü para yok — çekeceğin tutarın tamamı <b class="hl">nakit avans</b> olur ve çekildiği günden faiz işler.',
    fields: [
      { type: 'group', cols: 3, items: [
        { k: 'tutar', label: 'Çektiğin tutar', type: 'money', v: null, ph: x0.kartBakiye > 0.005 ? paraBicim(x0.kartBakiye) : '1.000', oneriler: x0.kartBakiye > 0.005 ? [paraBicim(x0.kartBakiye)] : [], oneriAd: ['Yüklü paranın tamamı'] },
        { k: 'hedef', label: 'Para nereye gitti', type: 'select', v: 'cuzdan', opts: hedefler },
        { k: 'tarih', label: 'Tarih', type: 'date', v: toISO(today0()) }
      ] },
      { k: 'not', label: 'Not', v: '', ph: 'ATM, havale…' }
    ],
    submit: 'Çekimi Kaydet',
    onSubmit: (v) => {
      if (!v.tutar || v.tutar <= 0) { toast('Tutar gerekli', 'err'); return false; }
      const p = kartCekimOnizleme(c, Number(v.tutar) || 0), a = p.avanstan > 0.005 ? kartLimitAsimi(c, p.ek) : null;
      if (a) { toast(kartLimitMesaj(a), 'err'); return false; }
    },
    live: (v) => {
      const t = Math.max(0, Number(v.tutar) || 0);
      if (!t) return '<div class="ml-bos">Karttan çektiğin tutarı gir.</div>';
      const p = kartCekimOnizleme(c, t);
      const x1 = kartMotor(c, { ek: p.ek });
      let h = '';
      if (p.yukluden > 0.005) h += kSat('Yüklü paradan (faizsiz)', money(p.yukluden), 'var(--green)');
      if (p.avanstan > 0.005) h += kSat('Nakit avans (faizli)', money(p.avanstan), 'var(--red)');
      h += kartFarkSatirlari(x0, x1, ['kartBakiye', 'toplamBorc', 'kullanilabilir']);
      if (p.avanstan > 0.005) h += `<div class="ml-not neg">${money(p.avanstan)} yüklü paranı aşıyor → nakit avans: ${ayEtiketi(harcamaEkstreAyi(c, Date.now()))} ekstresine yazılır, çekildiği günden faiz işler (%${fmtNum(x0.nakitPct, 2)}).</div>`;
      const asim = p.avanstan > 0.005 ? kartLimitAsimi(c, p.ek) : null;
      if (asim) h += `<div class="ml-not neg">⛔ ${kartLimitMesaj(asim)}</div>`;
      const [ht, hid] = String(v.hedef || '').split(':');
      if (v.hedef === 'cuzdan') h += kSat('Cüzdan', `${money(cuzdanBakiye())} → ${money(cuzdanBakiye() + t)}`, 'var(--green)');
      else if (ht === 'b') { const b = (D.savings || []).find(z => z.id === hid); if (b) h += kSat(esc(b.name), `${money(Number(b.amount) || 0)} → ${money((Number(b.amount) || 0) + t)}`, 'var(--green)'); }
      return h;
    }
  });
  if (!r) return;
  const at = zamanBirlestir(r.tarih, null, Date.now());
  let geri;
  if (r.hedef === 'cuzdan') {
    /* Cüzdan'a giriş olarak kaydedilir; kart kayıtları Cüzdan'dan bağlanır */
    const n = nakitKaydet({ yon: 'giren', tutar: r.tutar, baslik: `${c.name} kartından çekim`, kategori: 'atm', tarih: r.tarih, saat: null, not: r.not || '', etki: `kartCek:${c.id}` }, null);
    geri = () => { nakitGeriAl(n); D.nakitHarcamalar = (D.nakitHarcamalar || []).filter(z => z.id !== n.id); touch(); toast('Çekim geri alındı', 'ok'); };
  } else {
    const k = kartCekimEkle(c, { tutar: r.tutar, at, not: r.not || '' });
    const [ht, hid] = String(r.hedef || '').split(':');
    const b = ht === 'b' ? (D.savings || []).find(z => z.id === hid) : null;
    const ilk = k.cekim || k.avans;
    if (b && ilk) { const eklenen = birikimOynat(b, r.tutar); ilk.birikimId = b.id; ilk.birikimAd = b.name; ilk.dusulen = -eklenen; }
    geri = () => { if (k.cekim) kartKayitSil(c, k.cekim.id); if (k.avans) kartKayitSil(c, k.avans.id); touch(); toast('Çekim geri alındı', 'ok'); };
  }
  touch();
  const y = kartMotor(c);
  toastGeriAl(`${money(r.tutar)} çekildi · yüklü para ${money(y.kartBakiye)}${y.NA > 0.005 ? ` · nakit avans ${money(y.NA)}` : ''}`, geri);
}

/* ---------------- BANKAYLA KARŞILAŞTIR ----------------
   Bankadaki rakamları yaz; kayıtlarla farkı göster, istersen farkı kayıtlara işle.
   Karttaki yüklü para bankada borçtan düşülmüş sayılır ("banka gözüyle"). */
function kartBankaGozu(c, ek = [], sabit, ta) {
  const o = { ek, asgariSabit: sabit };
  if (ta !== undefined) o.taksitAcik = ta;
  const x = kartMotor(c, o);
  if (x.kartBakiye <= 0.005 || x.guncelBorc <= 0.005) return x;
  return kartMotor(c, { ...o, ek: ek.concat({ id: 'sanal-bakiye', tur: 'odeme', tutar: Math.min(x.kartBakiye, x.guncelBorc), cikis: 'bakiye', at: Date.now(), sanal: true }) });
}
function kartMutabakatPlani(c, B, mod) {
  const x0 = kartBankaGozu(c);
  const cur = x0.cur, sira = x0.sira, ek = [], sabit = {}, satirlar = [];
  const sayi = (v) => v == null || v === '' || !isFinite(v) ? null : Number(v);
  const yeni = (r) => { ek.push({ id: uid(), at: Date.now(), eklendi: Date.now(), mutabakat: true, ...r }); };
  const b = { donemBorcu: sayi(B.donemBorcu), kalanDonem: sayi(B.kalanDonem), kalanAsgari: sayi(B.kalanAsgari), guncel: sayi(B.guncel), toplam: sayi(B.toplam), kullanilabilir: sayi(B.kullanilabilir), taksit: sayi(B.gelecekTaksit) };
  /* banka "toplam borç" + "gelecek dönem taksitleri" verir: güncel borç = toplam − taksitler */
  if (b.guncel == null && b.toplam != null && b.taksit != null) b.guncel = yuvarla(b.toplam - b.taksit);
  if (b.toplam == null && b.taksit != null) b.toplamTaksit = true;
  /* 0) dönem borcu (ekstre tutarı) — bankanınki büyükse aradaki fark bu dönem yapılmış ama girilmemiş ödemedir:
        ekstreye fark kadar harcama + aynı tutarda ödeme eklenir, kalan borç değişmez */
  if (b.donemBorcu != null) {
    const f = yuvarla(b.donemBorcu - x0.donemBorcu);
    satirlar.push({ alan: 'Dönem borcu (ekstre tutarı)', kayit: x0.donemBorcu, banka: b.donemBorcu, fark: f,
      neden: Math.abs(f) <= 0.5 ? 'tutuyor' : f > 0 ? 'ekstreye yazılmış ama girilmemiş harcamalar ve bu dönem yapılmış ödemeler' : 'kayıtlardaki ekstre bankadakinden büyük — harcamalarını kontrol et' });
    if (f > 0.5) {
      yeni({ tur: 'duzeltme', tutar: f, ekstreAy: cur, baslik: 'Ekstrede olup kayıtlarda olmayan harcamalar' });
      yeni({ tur: 'odeme', tutar: f, cikis: '', not: 'Bu dönem yapılmış ödeme (ekstre tutarı farkı)' });
    }
  }
  /* 1) kalan dönem borcu */
  if (b.kalanDonem != null) {
    const f = yuvarla(b.kalanDonem - x0.kalanDonem);
    satirlar.push({ alan: 'Kalan dönem borcu', kayit: x0.kalanDonem, banka: b.kalanDonem, fark: f,
      neden: f > 0 ? (mod === 'faiz' ? 'faiz / ücret olarak eklenecek' : 'girilmemiş harcama ya da faiz olabilir') : 'girilmemiş bir ödeme olabilir' });
    if (f > 0.5) yeni({ tur: mod === 'faiz' ? 'faiz' : 'duzeltme', tutar: f, ekstreAy: cur, baslik: mod === 'faiz' ? 'Faiz / ücret (bankayla fark)' : 'Kayıtlarda olmayan harcama (dönem)' });
    if (f < -0.5) yeni({ tur: 'odeme', tutar: -f, cikis: '', not: 'Kayıtlarda olmayan ödeme (bankayla fark)' });
  }
  /* 2) güncel borç — dönem farkı işlendikten sonra kalan fark kesim sonrasıdır */
  if (b.guncel != null) {
    const x1 = kartBankaGozu(c, ek);
    const f = yuvarla(b.guncel - x1.guncelBorc);
    satirlar.push({ alan: 'Güncel borç', kayit: x0.guncelBorc, banka: b.guncel, fark: yuvarla(b.guncel - x0.guncelBorc),
      neden: Math.abs(f) <= 0.5 ? 'dönem farkıyla açıklanıyor' : f > 0 ? 'kesimden sonra girilmemiş harcama' : 'kesimden sonra girilmemiş iade/ödeme' });
    if (Math.abs(f) > 0.5) yeni({ tur: 'duzeltme', tutar: f, ekstreAy: sira, baslik: f > 0 ? 'Kayıtlarda olmayan harcama (kesim sonrası)' : 'Kayıtlarda olmayan iade (kesim sonrası)' });
  }
  /* 3) toplam borç — kalan fark taksitlerdir: "girilmemiş taksit borcu" olarak tutulur,
        taksitlerini girdikçe azalır */
  let taYeni;
  if (b.toplam != null || b.taksit != null) {
    const x2 = kartBankaGozu(c, ek);
    const sadeceTaksit = b.toplam == null;
    const f = sadeceTaksit ? yuvarla(b.taksit - x2.taksitliBorc) : yuvarla(b.toplam - x2.toplamBanka);
    if (b.taksit != null) satirlar.push({ alan: 'Gelecek dönem taksitleri', kayit: x0.taksitliBorc, banka: b.taksit, fark: yuvarla(b.taksit - x0.taksitliBorc),
      neden: b.taksit > x0.taksitliBorc ? 'girilmemiş taksitler — taksitlerini girdikçe azalır' : 'kayıtlardaki taksitler bankadakinden fazla' });
    if (!sadeceTaksit) satirlar.push({ alan: 'Toplam borç', kayit: x0.toplamBanka, banka: b.toplam, fark: yuvarla(b.toplam - x0.toplamBanka),
      neden: Math.abs(f) <= 0.5 ? 'yukarıdaki farklarla açıklanıyor' : f > 0 ? 'girilmemiş taksitler — "girilmemiş taksit borcu" olarak gösterilecek, taksitlerini girdikçe azalır' : 'kayıtlardaki taksitler bankadakinden fazla' });
    else if (b.taksit != null && Math.abs(f) <= 0.5) satirlar[satirlar.length - 1].neden = 'tutuyor';
    if (Math.abs(f) > 0.5) {
      const U = x2.girilmemisTaksit, mevcut = kartDefter(c).taksitAcik;
      const idler = kartDefter(c).islemler.filter(r => r.tur === 'harcama' && kAdet(r) > 1).map(r => r.id);
      if (U + f >= -0.5) {
        taYeni = mevcut && U > 0.005 ? { ...mevcut, tutar: yuvarla(kSay(mevcut.tutar) + f) }
          : { tutar: yuvarla(Math.max(0, f)), ay: cur, at: Date.now(), haric: idler };
      } else {
        taYeni = mevcut ? { ...mevcut, tutar: yuvarla(kSay(mevcut.tutar) - U) } : null;
        const kalan = yuvarla(U + f), ay = Math.max(1, Math.min(36, x2.sonTaksitAy || 6));
        yeni({ tur: 'duzeltme', taksit: true, adet: ay, tutar: kalan, ekstreAy: sira, baslik: 'Fazla görünen taksit borcu', not: `${ay} aya yayıldı — bir taksiti yanlış girdiysen onu düzeltip bunu sil` });
      }
    }
  }
  /* 4) asgari — banka ne diyorsa o */
  if (b.kalanAsgari != null) {
    const x3 = kartBankaGozu(c, ek, undefined, taYeni);
    const f = yuvarla(b.kalanAsgari - x3.kalanAsgari);
    satirlar.push({ alan: 'Kalan asgari', kayit: x0.kalanAsgari, banka: b.kalanAsgari, fark: yuvarla(b.kalanAsgari - x0.kalanAsgari),
      neden: Math.abs(f) <= 0.5 ? 'dönem farkıyla açıklanıyor' : 'bankanın asgarisi esas alınacak' });
    if (Math.abs(f) > 0.5) sabit[cur] = yuvarla(b.kalanAsgari + x3.E.odenen);
  }
  const xs = kartBankaGozu(c, ek, sabit, taYeni);
  if (b.kullanilabilir != null) {
    const f = yuvarla(b.kullanilabilir - xs.kullanilabilir);
    satirlar.push({ alan: 'Kullanılabilir limit', kayit: x0.kullanilabilir, banka: b.kullanilabilir, fark: yuvarla(b.kullanilabilir - x0.kullanilabilir), bilgi: true,
      neden: Math.abs(f) <= 0.5 ? 'diğer farklarla açıklanıyor' : 'provizyon / bloke ya da limit farkı — kayıtlara işlenmez' });
  }
  return { satirlar, ek, sabit, x0, xs, taYeni };
}
async function kartBankayla(kartId) {
  const c = (D.cards || []).find(z => z.id === kartId);
  if (!c) return;
  const d = kartDefter(c);
  const x0 = kartBankaGozu(c);
  const bakiye = kartMotor(c).kartBakiye;
  const eski = d.banka && d.banka.ekstre === x0.cur ? d.banka : {};
  const r = await modal({
    title: 'Bankadaki Rakamlar',
    wide: true,
    desc: `Banka uygulamanda <b class="hl">şu an</b> ne yazıyorsa onu gir — bildiklerini yazman yeter. Kayıtlarınla karşılaştırıp farkı gösteririm; istersen farkı kayıtlara işlerim, böylece rakamlar bankayla birebir tutar.${bakiye > 0.005 ? ` Karttaki <b class="hl">${money(bakiye)}</b> yüklü para bankada borçtan düşülmüş sayılır.` : ''}`,
    fields: [
      { type: 'group', cols: 2, items: [
        { k: 'donemBorcu', label: 'Dönem Borcu (ekstre tutarı)', type: 'money', v: eski.donemBorcu, ph: 'kayıtta ' + paraBicim(x0.donemBorcu) },
        { k: 'kalanDonem', label: 'Kalan Hesap Özeti Borcu', type: 'money', v: eski.kalanDonem, ph: 'kayıtta ' + paraBicim(x0.kalanDonem) }
      ] },
      { type: 'group', cols: 2, items: [
        { k: 'kalanAsgari', label: 'Kalan Asgari Ödeme Tutarı', type: 'money', v: eski.kalanAsgari, ph: 'kayıtta ' + paraBicim(x0.kalanAsgari) },
        { k: 'kullanilabilir', label: 'Kullanılabilir Kart Limiti', type: 'money', v: eski.kullanilabilir, ph: 'kayıtta ' + paraBicim(x0.kullanilabilir) }
      ] },
      { type: 'group', cols: 2, items: [
        { k: 'toplam', label: 'Toplam Borç', type: 'money', v: eski.toplam, ph: 'kayıtta ' + paraBicim(x0.toplamBanka) },
        { k: 'gelecekTaksit', label: 'Gelecek Dönem Taksitleri', type: 'money', v: eski.gelecekTaksit, ph: 'kayıtta ' + paraBicim(x0.taksitliBorc) }
      ] },
      { k: 'mod', label: 'Fark varsa', type: 'select', v: 'harcama', opts: [
        ['harcama', 'Farkı kayıtlara işle (girilmemiş harcama / ödeme / taksit olarak)'],
        ['faiz', 'Farkı kayıtlara işle — dönem borcundaki artışı faiz/ücret say'],
        ['kaydet', 'Sadece karşılaştır, kayıtlara dokunma']] }
    ],
    submit: 'Karşılaştır ve Kaydet',
    live: (v) => {
      const p = kartMutabakatPlani(c, v, v.mod);
      if (!p.satirlar.length) return '<div class="ml-bos">Bankada gördüğün rakamlardan en az birini yaz.</div>';
      let h = '<div class="mt-satir mt-bas"><span class="mt-ad"></span><span>Kayıtların</span><span>Banka</span><b>Fark</b></div>';
      for (const s of p.satirlar) {
        const ok = Math.abs(s.fark) <= 0.5;
        h += `<div class="mt-satir ${ok ? 'tamam' : s.bilgi ? 'bilgi' : 'fark'}"><span class="mt-ad">${s.alan}</span>
          <span class="num">${money(s.kayit)}</span><span class="num">${money(s.banka)}</span>
          <b class="num">${ok ? '✓ tutuyor' : (s.fark > 0 ? '+' : '−') + money(Math.abs(s.fark))}</b></div>
          ${ok ? '' : `<div class="mt-neden">${s.bilgi ? '' : s.fark > 0 ? `Kayıtlarında <b>${money(s.fark)}</b> eksik — ` : `Kayıtlarında <b>${money(-s.fark)}</b> fazla — `}${s.neden}</div>`}`;
      }
      if (v.mod !== 'kaydet' && (p.ek.length || Object.keys(p.sabit).length || p.taYeni !== undefined)) {
        h += '<div class="ml-ayirac"></div><div class="ml-baslik">Kayıtlara eklenecek</div>';
        for (const e of p.ek) h += kSat(e.tur === 'odeme' ? 'Kayıtlarda olmayan ödeme' : e.baslik, (e.tur === 'odeme' || e.tutar < 0 ? '−' : '+') + money(Math.abs(e.tutar)));
        if (p.taYeni !== undefined) h += kSat('Girilmemiş taksit borcu', `${money(p.x0.girilmemisTaksit)} → ${money(kartGirilmemisTaksit(p.taYeni, kartDefter(c).islemler).kalan)}`, 'var(--orange)');
        if (Object.keys(p.sabit).length) h += kSat('Kalan asgari', 'bankadaki ' + money(Number(v.kalanAsgari)));
        h += '<div class="ml-not">İşlenince kayıtların bankayla birebir tutar. Eklenenler "Banka farkı" etiketiyle Hareketler\'de görünür; gerçek harcamayı sonradan girersen farkı silebilirsin.</div>';
      } else if (p.satirlar.every(s => Math.abs(s.fark) <= 0.5)) h += '<div class="ml-not">Hepsi tutuyor ✓</div>';
      return h;
    }
  });
  if (!r) return;
  const p = kartMutabakatPlani(c, r, r.mod);
  const once = JSON.parse(JSON.stringify({ islemler: d.islemler, asgariSabit: d.asgariSabit, banka: d.banka, taksitAcik: d.taksitAcik || null }));
  if (r.mod !== 'kaydet') {
    for (const e of p.ek) d.islemler.push(e);
    Object.assign(d.asgariSabit, p.sabit);
    if (p.taYeni !== undefined) d.taksitAcik = p.taYeni;
  }
  d.banka = { at: Date.now(), ekstre: p.x0.cur, kalanDonem: r.kalanDonem, kalanAsgari: r.kalanAsgari, toplam: r.toplam, gelecekTaksit: r.gelecekTaksit, kullanilabilir: r.kullanilabilir, islendi: r.mod !== 'kaydet' };
  touch();
  const farkli = p.satirlar.filter(s => Math.abs(s.fark) > 0.5 && !s.bilgi);
  toastGeriAl(!farkli.length ? 'Kayıtların bankayla tutuyor ✓'
    : r.mod === 'kaydet' ? `${farkli.length} rakamda fark var — kayıtlara işlenmedi` : `${p.ek.length + Object.keys(p.sabit).length + (p.taYeni !== undefined ? 1 : 0)} düzeltme işlendi — kayıtlar bankayla tutuyor`, () => {
    Object.assign(d, once); touch(); toast('Karşılaştırma geri alındı', 'ok');
  });
}
/* son karşılaştırmanın bugünkü durumu */
function kartMutabakatDurum(c, x) {
  const d = kartDefter(c), b = d.banka;
  if (!b) return { tur: 'yok' };
  if (b.gecis) return { tur: 'gecis', b };                 // eski sürümden kalan rakamlar — bir kez karşılaştırılmalı
  if (b.ekstre !== x.cur) return { tur: 'eski', b };
  if (d.islemler.some(r => (r.eklendi || 0) > b.at && !r.mutabakat)) return { tur: 'sonra', b };
  const p = kartMutabakatPlani(c, b, 'harcama');
  const farkli = p.satirlar.filter(s => Math.abs(s.fark) > 0.5 && !s.bilgi);
  return { tur: farkli.length ? 'fark' : 'tamam', b, farkli };
}

/* ==================================================================
   ARAYÜZ — kart ekranı
   ================================================================== */
function kartKayitSatiri(c, r, x, o = {}) {
  const kat = r.tur === 'harcama' ? katHer(r.kategori) : KART_TUR[r.tur] || ['◆', ''];
  const adet = kAdet(r), taksitli = r.tur === 'harcama' && adet > 1;
  const kaynakli = !!(r.kaynak && (r.kaynak.tur === 'nakit' || r.kaynak.tur === 'borc'));
  const tags = [];
  let alt = [];
  let isaret = '+', renk = '';
  if (r.tur === 'odeme') { isaret = '−'; renk = 'var(--green)';
    tags.push('<span class="tag green">ödeme</span>');
    tags.push(r.cikis === 'bakiye' ? '<span class="tag teal">yüklü paradan</span>' : r.birikimAd ? `<span class="tag teal">${esc(r.birikimAd)}'dan</span>` : '');
    alt.push(`<span>${ayEtiketi(kesimAyiTarih(c, r.at))} ekstresinin dönemi</span>`);
  } else if (r.tur === 'yukleme') { renk = 'var(--green)';
    tags.push('<span class="tag teal">karta yükleme</span>');
    if (r.birikimAd) tags.push(`<span class="tag">${esc(r.birikimAd)}'dan</span>`);
  } else if (r.tur === 'cekim') { isaret = '−'; renk = 'var(--orange)';
    tags.push('<span class="tag teal">yüklü paradan · faizsiz</span>');
    if (r.birikimAd) tags.push(`<span class="tag">${esc(r.birikimAd)}'a</span>`);
    if (r.grup) tags.push('<span class="tag orange">kalanı nakit avans</span>');
  } else {
    if (r.tur === 'iade' || (r.tur === 'duzeltme' && r.tutar < 0)) { isaret = '−'; renk = 'var(--green)'; }
    tags.push(taksitli ? (r.toplamYok ? '' : `<span class="tag purple">${adet} taksit</span>`) : r.tur === 'harcama' ? '<span class="tag">tek çekim</span>' : `<span class="tag ${r.tur === 'faiz' ? 'red' : r.tur === 'avans' ? 'orange' : r.tur === 'duzeltme' ? 'yellow' : 'green'}">${KART_TUR[r.tur][1]}</span>`);
    if (taksitli) {
      const t = kartTaksitDurum(c, r, x.cur);
      tags.push(t.bitti ? '<span class="tag green">bitti</span>' : r.toplamYok ? `<span class="tag blue">${t.kalanAdet === 1 ? 'son taksit' : `${t.kalanAdet} taksit kaldı`}</span>` : `<span class="tag blue">${t.yazilan}/${adet}</span>`);
      alt.push(`<span>aylık <b class="hl num">${money(t.aylik)}</b></span>`);
      if (!t.bitti) alt.push(`<span>kalan <b class="hl num">${t.kalanAdet} taksit · ${money(t.kalanTutar)}</b></span>`);
    } else {
      const kesildi = ayFarki(r.ekstreAy, x.cur) >= 0;
      alt.push(`<span>${ayEtiketi(r.ekstreAy)} ekstresi${kesildi ? '' : ' · henüz kesilmedi'}</span>`);
    }
    if (r.tur === 'duzeltme' && kAdet(r) > 1) alt.push(`<span>${kAdet(r)} ekstreye yayıldı · aylık ${money(Math.abs(r.tutar) / kAdet(r))}</span>`);
    if (x.kayitDisi && [...Array(adet).keys()].every(j => x.kayitDisi.has(r.id + ':' + j))) tags.push('<span class="tag" title="Açılış bakiyesine dahil — tekrar sayılmıyor">açılışta</span>');
  }
  if (r.mutabakat) tags.push('<span class="tag yellow">banka farkı</span>');
  if (r.kaynak && r.kaynak.tur === 'nakit') tags.push('<span class="tag purple">cüzdandan</span>');
  if (r.kaynak && r.kaynak.tur === 'borc') tags.push(`<span class="tag red">↗ ${esc(r.kaynak.kisi || 'borç')}</span>`);
  if (r.kaynak && r.kaynak.tur === 'alacak') tags.push(`<span class="tag green">↘ ${esc(r.kaynak.kisi || 'alacak')} tahsilatı</span>`);
  const duzenlenir = !kaynakli && !['odeme', 'yukleme', 'cekim'].includes(r.tur) && !r.grup;
  return `<div class="item kh">
    <div class="kh-ikon">${kat[0]}</div>
    <div class="body">
      <div class="t">${esc(r.tur === 'odeme' ? 'Kart borcu ödemesi' : r.tur === 'yukleme' ? 'Karta para yükleme' : r.tur === 'cekim' ? 'Karttan para çekme' : kartKayitAd(r))} ${tags.join('')}</div>
      <div class="m"><span>${tarihSaat(r.at)}</span>${r.tur === 'harcama' ? `<span>${esc(katEtiket(r.kategori))}</span>` : ''}${alt.join('')}</div>
      ${taksitli && !o.kisa && !kartTaksitDurum(c, r, x.cur).bitti ? `<div class="kh-aylar">${(() => { const t = kartTaksitDurum(c, r, x.cur), son = yuvarla(kSay(r.tutar) - t.aylik * (adet - 1));
        return Array.from({ length: t.kalanAdet }, (_, i) => t.yazilan + i).slice(0, 12).map((j, i) => `<span class="kh-ay-cip ${i === 0 ? 'ilk' : ''}"><b>${fmtShort(sonOdemeTarihi(c, ayKaydir(r.ekstreAy, j)))}</b> ${r.toplamYok ? (t.kalanAdet === 1 ? 'son taksit' : `${i + 1}. ay`) : `${j + 1}/${adet}`} · ${money(j === adet - 1 ? son : t.aylik)}</span>`).join('')
          + (t.kalanAdet > 12 ? `<span class="kh-ay-cip">+${t.kalanAdet - 12}</span>` : ''); })()}</div>` : ''}
      ${r.not ? `<div class="note">${esc(r.not)}</div>` : ''}
    </div>
    <div class="kh-tutar"><div class="num"${renk ? ` style="color:${renk}"` : ''}>${isaret}${money(Math.abs(r.tutar) - (r.atla ? (Number(r.atla) || 0) * Math.abs(r.tutar) / adet : 0))}</div>${taksitli ? `<div class="kh-alt num">${adet - (Number(r.atla) || 0)} × ${money(Math.abs(r.tutar) / adet)}${r.toplamYok ? ' kalan' : ''}</div>` : ''}</div>
    <div class="acts">${kaynakli ? `<span class="muted" style="font-size:11px;white-space:nowrap">${r.kaynak.tur === 'nakit' ? "Cüzdan'dan" : 'Borç kaydından'} düzenlenir</span>`
      : `${duzenlenir ? `<button class="btn sm ghost" data-kked="${c.id}|${r.id}">Düzenle</button>` : ''}
         <button class="btn sm ghost" data-kksil="${c.id}|${r.id}" style="color:#ff9d95">${['odeme', 'yukleme', 'cekim'].includes(r.tur) || r.grup ? 'Geri al' : 'Sil'}</button>`}</div>
  </div>`;
}

/* ekstre detayı */
function kartEkstreDetay(c, x, ay) {
  const e = x.ekstreler.find(z => z.ay === ay);
  if (!e) return '<div class="ttd-bos">Bu ekstrede kayıt yok.</div>';
  const gelecek = !e.kesildi;
  const odemeler = x.odemeler.filter(r => kesimAyiTarih(c, r.at) === ay || (ayFarki(kesimAyiTarih(c, r.at), x.bas) > 0 && ay === x.bas));
  const kalem = (p) => {
    const ad = p.tur === 'devir' || !p.kayit ? p.ad : kartKayitAd(p.kayit);
    const etiket = p.tur === 'devir' ? (p.aylik ? '<span class="tag blue">bankadaki taksitler</span>' : p.mukerrer ? '<span class="tag">iki kez sayılmaz</span>' : '<span class="tag">açılış</span>')
      : p.adet > 1 ? `<span class="tag blue">${p.kayit && p.kayit.toplamYok ? 'taksit' : `${p.j + 1}/${p.adet}. taksit`}</span>`
      : p.taksit ? '<span class="tag blue">taksit</span>'
      : p.tur !== 'harcama' ? `<span class="tag">${KART_TUR[p.tur][1]}</span>` : '';
    return `<div class="ttd-satir"><div class="ttd-ad">${esc(ad)} ${etiket}</div><div class="num ttd-t"${p.tutar < 0 ? ' style="color:var(--green)"' : ''}>${p.tutar < 0 ? '−' : ''}${money(Math.abs(p.tutar))}</div></div>`;
  };
  return `
    <div class="ttd-ust">
      <div>
        <div class="ttd-ay">${ayEtiketi(ay)} ekstresi${gelecek ? ' · tahmini' : ''}</div>
        <div class="ttd-alt">kesim ${fmtShort(e.kesim)} · son ödeme ${fmtShort(e.sonOdeme)}${gelecek ? ' · henüz kesilmedi' : ''}</div>
      </div>
      <div style="text-align:right">
        <div class="ttd-tutar num">${money(gelecek ? e.yeni : Math.max(0, e.donem))}</div>
        <div class="ttd-alt">${gelecek ? 'şimdiye kadar yazılan' : 'dönem borcu'}</div>
      </div>
    </div>
    ${!gelecek && Math.abs(e.devreden) > 0.005 ? `<div class="ttd-satir pesin"><div class="ttd-ad">${e.devreden > 0 ? 'Önceki ekstreden ödenmeden kalan' : 'Önceki ekstreden fazla ödeme'}</div><div class="num ttd-t">${e.devreden < 0 ? '−' : ''}${money(Math.abs(e.devreden))}</div></div>` : ''}
    ${e.kalemler.length ? e.kalemler.map(kalem).join('') : '<div class="ttd-bos">Bu ekstreye yazılan işlem yok.</div>'}
    ${gelecek ? `<div class="ttd-not">Kesime kadar yapacağın harcamalar da bu ekstreye eklenecek.${ay === x.sira && x.kalanDonem > 0.005 ? ` Dönem borcunu son ödemeye kadar kapatmazsan ${money(x.kalanDonem)} + faiz buraya devreder.` : ''}</div>` : `
    <div class="ttd-not">
      <div class="ml-satir"><span>Asgari ödeme</span><b class="num">${money(e.asgari)}</b></div>
      <div class="ml-satir"><span>Bu dönem ödenen</span><b class="num" style="color:var(--green)">${money(e.odenen)}</b></div>
      ${odemeler.map(r => `<div class="ml-satir"><span>· ${fmtShort(toISO(new Date(r.at)))}${r.cikis === 'bakiye' ? ' (yüklü paradan)' : ''}</span><b class="num">${money(r.tutar)}</b></div>`).join('')}
      <div class="ml-satir"><span>Kalan dönem borcu</span><b class="num" style="color:${e.kalan > 0.005 ? 'var(--orange)' : 'var(--green)'}">${e.kalan > 0.005 ? money(e.kalan) : e.kalan < -0.005 ? `fazla ödeme ${money(-e.kalan)}` : 'kapandı ✓'}</b></div>
      ${e.kalan > 0.005 ? `<div class="ml-satir"><span>Kalan asgari</span><b class="num" style="color:${e.kalanAsgari > 0.005 ? 'var(--orange)' : 'var(--green)'}">${e.kalanAsgari > 0.005 ? money(e.kalanAsgari) : 'ödendi ✓'}</b></div>` : ''}
    </div>`}`;
}

function kartHamBakiye(c, haricId) {
  const d = kartDefter(c);
  let b = kSay(d.acilis.bakiye);
  for (const r of d.islemler) {
    if (r.id === haricId) continue;
    if (r.tur === 'yukleme') b += kSay(r.tutar);
    if (r.tur === 'cekim') b -= kSay(r.tutar);
    if (r.tur === 'odeme' && r.cikis === 'bakiye') b -= kSay(r.tutar);
  }
  return yuvarla(b);
}

/* ---------------- AY AY PLAN ----------------
   Son kesilen ekstreden sonraki aylar: her ay hangi taksit/harcama yazılacak, dönem borcu ve asgari ne olur.
   Bir önceki ekstrenin tamamen ödendiği varsayılır (ödenmezse devreden + faiz eklenir). */
function kartAyPlan(c, x, enAz = 3) {
  const oran = asgariOrani(c);
  const ileri = x.ekstreler.filter(e => ayFarki(e.ay, x.cur) < 0);
  let son = ayKaydir(x.cur, enAz);
  for (const e of ileri) if (Math.abs(e.yeni) > 0.005 && ayFarki(son, e.ay) > 0) son = e.ay;
  if (ayFarki(x.cur, son) > 12) son = ayKaydir(x.cur, 12);
  const fazla = x.E && x.E.kalan < -0.005 ? -x.E.kalan : 0;
  /* bu ayın ödenmemiş dönem borcu faiziyle sıradaki ekstreye devreder. Son gün henüz gelmediyse
     de "şimdilik" böyle gösterilir (devirTahmin) — ödediğin kadar düşer, tamamını ödersen kalkar */
  const devir = x.kalanDonem > 0.005 ? yuvarla(x.kalanDonem + (x.gercek ? x.gercek.faiz : 0)) : 0;
  const devirTahmin = devir > 0.005 && !(x.dueIn != null && x.dueIn < 0);
  const rows = [];
  for (let ay = ayKaydir(x.cur, 1); ayFarki(ay, son) >= 0; ay = ayKaydir(ay, 1)) {
    const e = ileri.find(z => z.ay === ay) || { yeni: 0, taksit: 0, tek: 0, kalemler: [] };
    const dv = ay === x.sira ? devir : 0;
    const donem = Math.max(0, yuvarla(e.yeni + dv - (ay === x.sira ? fazla : 0)));
    rows.push({ ay, devir: dv, devirTahmin: dv > 0.005 && devirTahmin, sonOdeme: sonOdemeTarihi(c, ay), kesim: kesimTarihiAy(c, ay), taksit: yuvarla(e.taksit), tek: yuvarla(e.tek),
      donem, asgari: yuvarla(donem * asgariOrani(c, ay)), kalemler: e.kalemler || [], sira: ay === x.sira });
  }
  return rows;
}

/* ---------------- BANKADAKİ AY AY TAKSİTLER ----------------
   Banka uygulamasındaki "Gelecek Dönem Taksitleri" ay ay ne yazıyorsa onu girersin;
   hangi alışverişten geldiğini girmesen de taksitler doğru aylara yerleşir.
   Ayrı ayrı girdiğin taksitler bu tutarların içinden düşülür (çift sayılmaz). */
async function kartTaksitAylik(kartId) {
  const c = (D.cards || []).find(z => z.id === kartId);
  if (!c) return;
  const d = kartDefter(c), x0 = kartMotor(c);
  const ta0 = d.taksitAcik || null, aylar0 = (ta0 && ta0.aylar) || {};
  const aylar = Array.from({ length: 12 }, (_, i) => ayKaydir(x0.sira, i));
  const anahtar = (ay) => 'm_' + ay.replace('-', '_');
  const banka = d.banka && d.banka.gelecekTaksit != null && d.banka.gelecekTaksit !== '' ? kSay(d.banka.gelecekTaksit) : null;
  const fields = [];
  for (let i = 0; i < aylar.length; i += 3) fields.push({ type: 'group', cols: 3, items: aylar.slice(i, i + 3).map(ay => ({
    k: anahtar(ay), label: fmtDate(sonOdemeTarihi(c, ay), { day: 'numeric', month: 'long', year: 'numeric' }), type: 'money', v: aylar0[ay] != null ? aylar0[ay] : null, ph: '0' })) });
  const oku = (v) => { const o = {}; for (const ay of aylar) { const t = v[anahtar(ay)]; if (t != null && t > 0.005) o[ay] = yuvarla(t); } return o; };
  const taYeni = (o) => {
    const b = ta0 ? { ...ta0 } : { tutar: 0, ay: x0.cur, at: Date.now(), haric: d.islemler.filter(r => r.tur === 'harcama' && kAdet(r) > 1).map(r => r.id) };
    if (Object.keys(o).length) { b.aylar = o; b.aylarAt = Date.now(); } else { delete b.aylar; delete b.aylarAt; }
    return b;
  };
  const esit = (a, b, cls = '') => `<div class="sb-esit ${cls}"><span>${a}</span><b>${b}</b></div>`;
  const res = await modal({ title: 'Bankadaki ay ay taksitler', wide: true, submit: 'Kaydet',
    desc: 'Banka uygulamanda <b class="hl">Gelecek Dönem Taksitleri</b>ne girince her ay ne kadar taksit ödeyeceğin yazar (ör. Kasım 2.000, Aralık 8.000). O tutarları buraya ay ay yaz — hangi alışverişten geldiğini girmesen de aylar doğru hesaplanır. Ayrıca girdiğin taksitler bu tutarların içinden düşülür, çift sayılmaz. Boş ay = 0.',
    fields,
    live: (v) => {
      const o = oku(v), top = yuvarla(Object.values(o).reduce((a, t) => a + t, 0));
      if (!top) return '<div class="sb-bilgi">Ayların tutarlarını yaz.</div>';
      const x1 = kartMotor(c, { taksitAcik: taYeni(o) });
      let h = esit('Yazdığın ayların toplamı', money(top), 'toplam');
      if (banka != null) h += esit('Bankadaki gelecek dönem taksitleri (son girdiğin)', money(banka));
      h += esit('Uygulamadaki taksit borcu', `${money(x0.taksitliBorc)} → ${money(x1.taksitliBorc)}`);
      h += esit('Toplam borç', `${money(x0.toplamBanka)} → ${money(x1.toplamBanka)}`);
      if (banka != null && Math.abs(top - banka) > 1) h += `<div class="ml-not neg">Bankanın toplamıyla ${money(Math.abs(top - banka))} fark var — bir ayı eksik ya da fazla yazmış olabilirsin (ya da o günden beri yeni taksit eklendi).</div>`;
      else if (banka != null) h += '<div class="ml-not">✓ Bankanın toplamıyla tutuyor.</div>';
      if (x1.girilmemisTaksit > 0.5) h += `<div class="ml-not">${money(x1.girilmemisTaksit)} taksit hâlâ aylara yerleşmedi.</div>`;
      return h;
    } });
  if (!res) return;
  const once = ta0 ? JSON.parse(JSON.stringify(ta0)) : null;
  const o = oku(res);
  if (!ta0 && !Object.keys(o).length) return;
  d.taksitAcik = taYeni(o);
  touch();
  const x = kartMotor(c);
  toastGeriAl(`Ay ay taksitler kaydedildi · toplam borç ${money(x.toplamBanka)}`, () => { d.taksitAcik = once; touch(); toast('Geri alındı', 'ok'); });
}

/* modal içinde bir alanı göster/gizle ("Diğer" seçilince açılan kutu gibi) */
function kartAlanGoster(k, goster) {
  if (typeof document === 'undefined' || !document.getElementById) return;
  const el = document.getElementById('f_' + k), f = el && el.closest ? el.closest('.field') : null;
  if (f) f.style.display = goster ? '' : 'none';
}
const kartSayiOku = (v) => { const n = parseInt(String(v == null ? '' : v).replace(/[^0-9]/g, ''), 10); return isFinite(n) ? n : null; };

/* ---------------- TAKSİT SİHİRBAZI ----------------
   Taksiti adım adım sorar: ürün → tutar → kaç taksit kaldı → ödeme günü → not + özet.
   "Kartı eklemeden önce aldım" = bankadaki borçta zaten var (girilmemiş taksitten düşer);
   "Kartı ekledikten sonra aldım" = yeni borç. */
async function kartTaksitSihirbaz(kartId, hazir = {}, r = null) {
  const c = (D.cards || []).find(z => z.id === kartId);
  if (!c) return;
  const d = kartDefter(c);
  const x0 = kartMotor(c), cur = x0.cur, sira = x0.sira;
  const t0 = r ? kartTaksitDurum(c, r, cur) : null;
  /* düzenlenen kayıt hesaba katılmadan önceki hal — karşılaştırma için */
  const cOnce = r ? { ...c, defter: { ...d, islemler: d.islemler.filter(z => z.id !== r.id) } } : c;
  const xOnce = r ? kartMotor(cOnce) : x0;
  const eklenme = d.olusturma || c.createdAt;
  const st = {
    baslik: r ? r.baslik || '' : '', kategori: r ? r.kategori || 'diger' : 'diger',
    tur: r ? (r.mevcutTaksit === false ? 'yeni' : r.mevcutTaksit ? 'mevcut' : kartMevcutTaksitMi(r, d.taksitAcik || {}) ? 'mevcut' : 'yeni')
      : (hazir.tur || (xOnce.girilmemisTaksit > 0.005 ? 'mevcut' : 'yeni')),
    adet: r ? kAdet(r) : null,
    giris: r && r.giris === 'toplam' ? 'toplam' : 'aylik',
    tutar: r ? (r.giris === 'toplam' ? Math.abs(r.tutar) : (r.girilen != null ? r.girilen : yuvarla(r.tutar / kAdet(r)))) : null,
    kalan: t0 && !t0.bitti ? t0.kalanAdet : null,
    sonraki: t0 && !t0.bitti ? t0.sonrakiAy : sira,
    not: r ? r.not || '' : '',
    toplamYok: r ? !!r.toplamYok : false
  };
  const bilgi = (h) => `<div class="sb-bilgi">${h}</div>`;
  const esit = (a, b, cls = '') => `<div class="sb-esit ${cls}"><span>${a}</span><b>${b}</b></div>`;
  const gun = (ay) => fmtDate(sonOdemeTarihi(c, ay), { day: 'numeric', month: 'long', year: 'numeric' });

  const hesap = (s) => {
    const adet = Math.max(0, Math.round(Number(s.adet) || 0));
    const T = adet ? (s.giris === 'toplam' ? yuvarla(kSay(s.tutar)) : yuvarla(kSay(s.tutar) * adet)) : 0;
    const kalan = s.tur === 'yeni' ? adet : Math.max(0, Math.min(adet, Math.round(Number(s.kalan) || 0)));
    const sonraki = s.tur === 'yeni' ? (s.sonraki || sira) : sira;
    const ilkAy = ayKaydir(sonraki, -(adet - kalan));
    const parca = adet ? yuvarla(T / adet) : 0, sonP = adet ? yuvarla(T - parca * (adet - 1)) : 0;
    const parcalar = [];
    for (let j = 0; j < adet; j++) {
      const ay = ayKaydir(ilkAy, j);
      parcalar.push({ no: j + 1, ay, tutar: j === adet - 1 ? sonP : parca, gecti: ayFarki(ay, cur) >= 0, buEkstre: ay === cur });
    }
    const gelecek = parcalar.filter(p => !p.gecti);
    const yok = !!s.toplamYok && s.tur === 'mevcut';   /* toplam taksit sayısı bilinmiyor: yalnız kalanlar */
    return { adet, T, kalan, ilkAy, parca, parcalar, gelecek, yok, atla: yok ? adet - kalan : 0, goster: yok ? gelecek : parcalar,
      kalanTutar: yuvarla(gelecek.reduce((a, p) => a + p.tutar, 0)) };
  };
  const et = (h, p) => h.yok ? (h.gelecek.length === 1 ? 'son taksit' : `kalan ${h.gelecek.indexOf(p) + 1}/${h.gelecek.length}`) : `${p.no}/${h.adet}`;
  const zaman = (h, enCok = 24) => `<div class="tk-zaman">${h.goster.slice(0, enCok).map(p => `<div class="tk-p ${p.gecti ? 'gecti' : ''} ${p.ay === sira && !p.gecti ? 'sira' : ''}">
      <div class="tk-no">${et(h, p)}</div>
      <div class="tk-gun">${p.gecti ? (p.buEkstre ? 'son ekstrende' : 'geçti') : fmtShort(sonOdemeTarihi(c, p.ay))}</div>
      <div class="tk-tl num">${money(p.tutar)}</div></div>`).join('')}${h.goster.length > enCok ? `<div class="tk-p">+${h.goster.length - enCok}</div>` : ''}</div>`;
  const kayitYap = (s) => {
    const h = hesap(s);
    let at = r ? r.at : Date.now();
    if (!r && s.tur === 'mevcut') {   /* alış tarihi: ilk taksitin dönemi (yaklaşık) */
      const o = parseD(kesimTarihiAy(c, ayKaydir(h.ilkAy, -1)));
      if (o && !isNaN(o)) { o.setDate(o.getDate() + 1); o.setHours(12, 0, 0, 0); at = Math.min(Date.now(), o.getTime()); }
    }
    return { tur: 'harcama', tutar: h.T, adet: h.adet, at, ekstreAy: h.ilkAy, ekstreSecim: h.ilkAy, giris: s.giris, girilen: kSay(s.tutar),
      baslik: (s.baslik || '').trim(), kategori: katKoru(s.kategori, r && r.kategori), not: (s.not || '').trim(), mevcutTaksit: s.tur === 'mevcut', kalanGirilen: h.kalan,
      toplamYok: h.yok, atla: h.atla };
  };

  const adimlar = [
    { id: 'urun', ac: () => true, f: (i, N) => modal({ adim: [i, N], title: r ? 'Taksiti düzenle' : 'Taksit ekle', wide: true, submit: 'İleri →', ...(i > 1 ? { geri: '← Geri' } : {}),
      desc: 'Birkaç kısa soru soracağım; sonunda her ay ne ödeyeceğini gösterip onayını alacağım.',
      fields: [
        { k: 'baslik', label: 'Ürünün adı ne?', v: st.baslik, ph: 'Telefon, buzdolabı, uçak bileti…' },
        { k: 'tur', label: 'Bu taksiti ne zaman aldın?', type: 'select', v: st.tur, opts: [
          ['mevcut', `Kartı uygulamaya eklemeden önce — bankadaki borcumda zaten var`],
          ['yeni', `Kartı uygulamaya ekledikten sonra — yeni borç`]] },
        { k: 'kategori', label: 'Kategori', type: 'select', v: katCoz(st.kategori), opts: katSecenek() }
      ],
      live: (v) => v.tur === 'mevcut'
        ? bilgi(`Bu taksit bankadaki borcunun içinde zaten var — girmek <b>toplam borcunu ve limitini değiştirmez</b>, sadece hangi ay ne ödeyeceğini gösterir.${xOnce.girilmemisTaksit > 0.005 ? ` Hangi taksitten geldiği belli olmayan <b>${money(xOnce.girilmemisTaksit)}</b>'den düşer.` : ''}${eklenme ? `<br>Kartı ${fmtDate(toISO(new Date(eklenme)), { day: 'numeric', month: 'long' })} tarihinde ekledin.` : ''}`)
        : bilgi(`Yeni bir taksitli alışveriş: tutarı toplam borcuna eklenir, kullanılabilir limitin o kadar azalır.${eklenme ? `<br>Kartı ${fmtDate(toISO(new Date(eklenme)), { day: 'numeric', month: 'long' })} tarihinde ekledin.` : ''}`),
      onSubmit: (v) => { if (!String(v.baslik || '').trim()) { toast('Ürünün adını yaz', 'err'); return false; } } }) },

    { id: 'tutar', ac: () => st.tur !== 'mevcut', f: (i, N) => modal({ adim: [i, N], title: 'Taksit tutarı', wide: true, submit: 'İleri →', geri: '← Geri',
      desc: `<b class="hl">${esc(st.baslik)}</b> — toplam kaç taksit ve aylık ne kadar?`,
      fields: [
        { type: 'group', cols: 2, items: [
          { k: 'adetSec', label: 'Toplam kaç taksit?', type: 'select', v: st.adet == null ? '' : (st.adet >= 2 && st.adet <= 12 ? String(st.adet) : 'diger'),
            opts: [['', 'Seç…'], ...Array.from({ length: 11 }, (_, j) => [String(j + 2), `${j + 2} taksit`]), ['diger', 'Diğer — kendim yazacağım']] },
          { k: 'giris', label: 'Yazacağım tutar', type: 'select', v: st.giris, opts: [['aylik', 'Aylık taksit tutarı'], ['toplam', 'Ürünün toplam fiyatı']] }
        ] },
        { k: 'adetDiger', label: 'Kaç taksit? (13–48)', type: 'text', v: st.adet > 12 ? String(st.adet) : '', ph: '18' },
        { k: 'tutar', label: 'Tutar', type: 'money', v: st.tutar, ph: '1.500' }
      ],
      live: (v) => {
        kartAlanGoster('adetDiger', v.adetSec === 'diger');
        v.adet = v.adetSec === 'diger' ? kartSayiOku(v.adetDiger) : kartSayiOku(v.adetSec);
        const h = hesap({ ...st, ...v, kalan: v.adet });
        if (!h.adet || !kSay(v.tutar)) return bilgi('Taksit sayısını ve tutarı yaz.');
        return esit(`${h.adet} taksit × ${money(h.parca)}`, money(h.T), 'toplam') + (Math.abs(h.parcalar[h.adet - 1].tutar - h.parca) > 0.005 ? bilgi(`Son taksit kuruş farkıyla ${money(h.parcalar[h.adet - 1].tutar)}.`) : '');
      },
      onSubmit: (v) => {
        const a = v.adetSec === 'diger' ? kartSayiOku(v.adetDiger) : kartSayiOku(v.adetSec);
        if (!v.adetSec) { toast('Toplam taksit sayısını seç', 'err'); return false; }
        if (!(a >= 2 && a <= 48)) { toast('Taksit sayısı 2 ile 48 arasında olmalı', 'err'); return false; }
        if (!kSay(v.tutar)) { toast('Tutarı yaz', 'err'); return false; }
      } }) },

    { id: 'kalan', ac: () => st.tur === 'mevcut', f: (i, N) => {
      const ayOpts = [['', 'Seç…'], ...Array.from({ length: 12 }, (_, j) => [String(j + 1), j === 0 ? '1 ay — sadece son taksit kaldı' : `${j + 1} ay`]), ['diger', 'Diğer — kendim yazacağım']];
      const kSec = st.kalan == null ? '' : (st.kalan <= 12 ? String(st.kalan) : 'diger');
      const tSec = st.toplamYok || st.adet == null || st.adet === st.kalan ? '' : (st.adet <= 12 ? String(st.adet) : 'diger');
      const oku = (v) => {
        const k = v.kalanSec === 'diger' ? kartSayiOku(v.kalanDiger) : kartSayiOku(v.kalanSec);
        const t = v.toplamSec === 'diger' ? kartSayiOku(v.toplamDiger) : kartSayiOku(v.toplamSec);
        return { k, t: t || k };
      };
      return modal({ adim: [i, N], title: 'Taksitin bitmesine kaç ay kaldı?', wide: true, submit: 'İleri →', geri: '← Geri',
        desc: `<b class="hl">${esc(st.baslik)}</b> — önümüzdeki aylarda kaç taksit daha ödeyeceksin? Son kesilen ekstrendeki (${ayEtiketi(cur)}, son ödeme ${fmtShort(sonOdemeTarihi(c, cur))}) taksit <b>sayılmaz</b>, o bu ayki borcunun içinde.<br>Örnek: 6 taksitin 5'i ödendiyse → <b>1 ay</b>.`,
        fields: [
          { type: 'group', cols: 2, items: [
            { k: 'kalanSec', label: 'Kaç ay kaldı?', type: 'select', v: kSec, opts: ayOpts },
            { k: 'tutar', label: 'Aylık taksit tutarı', type: 'money', v: st.tutar, ph: '1.500' }
          ] },
          { k: 'kalanDiger', label: 'Kaç ay kaldı? (sayı yaz)', type: 'text', v: st.kalan > 12 ? String(st.kalan) : '', ph: '18' },
          { k: 'toplamSec', label: 'Toplam kaç taksitti? (isteğe bağlı — sadece "5/6" gibi göstermek için)', type: 'select', v: tSec,
            opts: [['', 'Bilmiyorum / önemli değil'], ...Array.from({ length: 11 }, (_, j) => [String(j + 2), `${j + 2} taksit`]), ['diger', 'Diğer — kendim yazacağım']] },
          { k: 'toplamDiger', label: 'Toplam kaç taksit? (sayı yaz)', type: 'text', v: st.adet > 12 && st.adet !== st.kalan ? String(st.adet) : '', ph: '24' }
        ],
        live: (v) => {
          kartAlanGoster('kalanDiger', v.kalanSec === 'diger');
          kartAlanGoster('toplamDiger', v.toplamSec === 'diger');
          const { k, t } = oku(v);
          if (!k) return bilgi('Taksitin bitmesine kaç ay kaldığını seç ve aylık tutarı yaz.');
          if (t < k) return `<div class="ml-not neg">Toplam taksit (${t}), kalan aydan (${k}) az olamaz.</div>`;
          if (!kSay(v.tutar)) return bilgi('Aylık taksit tutarını yaz.');
          const yok = !(v.toplamSec === 'diger' ? kartSayiOku(v.toplamDiger) : kartSayiOku(v.toplamSec));
          const h = hesap({ ...st, tur: 'mevcut', giris: 'aylik', tutar: v.tutar, adet: yok && k === 1 ? 2 : t, kalan: k, toplamYok: yok });
          return `<div class="tk-ozet">${k === 1 ? `Sadece <b>son taksit</b> kaldı — ödeme günü <b>${gun(h.gelecek[0].ay)}</b>.` : `<b>${k} taksit</b> kaldı — ilki <b>${gun(h.gelecek[0].ay)}</b>, sonuncusu <b>${gun(h.gelecek[h.gelecek.length - 1].ay)}</b>.`}</div>`
            + zaman(h) + esit('Kalan ödemen', `${k} × ${money(h.parca)} = ${money(h.kalanTutar)}`, 'toplam');
        },
        onSubmit: (v) => {
          const { k, t } = oku(v);
          if (!v.kalanSec) { toast('Kaç ay kaldığını seç', 'err'); return false; }
          if (!(k >= 1 && k <= 48)) { toast('Kalan ay 1 ile 48 arasında olmalı', 'err'); return false; }
          if (t < k || t > 48) { toast('Toplam taksit, kalan aydan az olamaz', 'err'); return false; }
          if (!kSay(v.tutar)) { toast('Aylık taksit tutarını yaz', 'err'); return false; }
        } });
    } },

    { id: 'gun', ac: () => true, f: (i, N) => {
      if (st.tur === 'mevcut') {
        const h = hesap(st);
        return modal({ adim: [i, N], title: 'Taksitin ödeme günü', wide: true, submit: 'İleri →', geri: '← Geri',
          desc: `Kredi kartı taksitleri ekstreyle birlikte ödenir. Senin kartında asgariyi son ödeme günü her ayın <b class="hl">${parseD(sonOdemeTarihi(c, sira)).getDate()}.</b> günü civarı (hafta sonuna denk gelirse kayabilir).`,
          fields: [],
          extraHTML: `<div class="modal-live" style="display:block">${esit('Sıradaki taksit', `${et(h, h.gelecek[0])} · ${gun(h.gelecek[0].ay)}`)}${h.gelecek.length > 1 ? esit('Son taksit', `${et(h, h.gelecek[h.gelecek.length - 1])} · ${gun(h.gelecek[h.gelecek.length - 1].ay)}`) : ''}${zaman(h)}</div>` });
      }
      const opts = [0, 1, 2, 3].map(j => { const ay = ayKaydir(sira, j); return [ay, `${gun(ay)} — ${ayEtiketi(ay)} ekstresi${j === 0 ? ' (normal)' : ' (ertelemeli taksit)'}`]; });
      return modal({ adim: [i, N], title: 'İlk taksitin ödeme günü', wide: true, submit: 'İleri →', geri: '← Geri',
        desc: `Taksitler ekstreyle birlikte ödenir. Bugün aldıysan ilk taksit <b class="hl">${gun(sira)}</b>'de ödenir. Ertelemeli bir kampanyaysa sonraki bir ayı seç.`,
        fields: [{ k: 'sonraki', label: 'İlk taksit hangi gün ödenecek?', type: 'select', v: st.sonraki || sira, opts }],
        live: (v) => { const h = hesap({ ...st, ...v }); return zaman(h) + esit('Toplam ödemen', money(h.T), 'toplam'); } });
    } },

    { id: 'ozet', ac: () => true, f: (i, N) => {
      const k = kartMevcutTaksitHazirla(c, kayitYap(st), r && r.id), h = hesap(st);
      const asim = st.tur === 'yeni' ? kartLimitAsimi(c, [k], r && r.id) : null;
      const cSon = { ...c, defter: { ...d, islemler: [...cOnce.defter.islemler, { ...k, id: r ? r.id : 'onizleme' }] } };
      const x1 = kartMotor(cSon);
      const p0 = kartAyPlan(cOnce, xOnce), p1 = kartAyPlan(cSon, x1);
      const aylar = p1.filter(row => h.gelecek.some(p => p.ay === row.ay));
      const tablo = `<div class="tk-tablo"><div class="tk-tr bas"><span>Ödeme günü</span><span>Bu taksit</span><span>O ayki dönem borcun</span><span>Asgari</span></div>
        ${aylar.map(row => { const o = p0.find(z => z.ay === row.ay) || { donem: 0, asgari: 0 }; const p = h.gelecek.find(z => z.ay === row.ay);
          return `<div class="tk-tr"><span>${fmtShort(row.sonOdeme)} <i>${et(h, p)}</i></span><span class="num">${money(p.tutar)}</span>
            <span class="num">${money(row.donem)}${Math.abs(row.donem - o.donem) > 0.005 ? `<i>önce ${money(o.donem)}</i>` : ''}</span><span class="num">${money(row.asgari)}</span></div>`; }).join('')}</div>`;
      return modal({ adim: [i, N], title: 'Bilgilerin doğru mu?', wide: true, submit: r ? 'Evet, doğru — Kaydet' : 'Evet, doğru — Ekle', geri: '← Hayır, düzelt',
        fields: [{ k: 'not', label: 'Not (isteğe bağlı)', type: 'textarea', v: st.not, ph: 'Mağaza, sipariş no, kampanya…' }],
        extraHTML: `<div class="modal-live" style="display:block">
          <div class="tk-baslik">${esc(st.baslik)}</div>
          ${h.yok ? '' : esit('Taksit', `${h.adet} × ${money(h.parca)}`)}
          ${h.yok ? '' : esit('Toplam ödemen', money(h.T))}
          ${st.tur === 'mevcut' && !h.yok ? esit('Ödenen / ekstreye yazılan', `${h.adet - h.kalan} taksit · ${money(yuvarla(h.T - h.kalanTutar))}`) : ''}
          ${esit('Kalan ödemen', `${h.gelecek.length} × ${money(h.parca)} = ${money(h.kalanTutar)}`, 'toplam')}
          ${esit(h.gelecek.length > 1 ? 'Ödeme günleri' : 'Ödeme günü', h.gelecek.length > 1 ? `${gun(h.gelecek[0].ay)} → ${gun(h.gelecek[h.gelecek.length - 1].ay)}` : gun(h.gelecek[0].ay))}
          <div class="tk-ara">Her ay ne ödeyeceksin</div>${tablo}
          <div class="ml-not">Dönem borcu = o ekstreye yazılan bütün taksitler + harcamalar (önceki ekstreyi tamamen ödediğin varsayılır). Asgari = dönem borcu × %${fmtNum(asgariOrani(c) * 100, 0)}.</div>
          ${st.tur === 'mevcut'
            ? `<div class="ml-not">Toplam borcun <b>değişmiyor</b> (${money(x1.toplamBanka)}) — bu taksit bankadaki borcunun içinde zaten vardı.${xOnce.girilmemisTaksit > 0.005 ? ` Girilmemiş taksit ${money(xOnce.girilmemisTaksit)} → <b>${money(x1.girilmemisTaksit)}</b>.` : ''}</div>`
              + (k.borctaVar ? `<div class="ml-not">${money(k.borctaVar)}'i borcunda başka bir kalemde (kesimden sonraki harcamalar / banka farkı) zaten sayılmıştı — ${ayEtiketi(k.borctaAy)} ekstresinden düşülür, iki kez sayılmaz. Kalan taksit sayısını yanlış girdiysen geri dönüp düzelt.</div>` : '')
            : `<div class="ml-not">Toplam borcun ${money(xOnce.toplamBanka)} → <b>${money(x1.toplamBanka)}</b> · kullanılabilir limit ${money(x1.kullanilabilir)}.</div>`}
          ${asim ? `<div class="ml-not neg">⛔ ${kartLimitMesaj(asim)}</div>` : ''}
        </div>`,
        onSubmit: () => { if (asim) { toast(kartLimitMesaj(asim), 'err'); return false; } } });
    } }
  ];

  let i = 0;
  while (i < adimlar.length) {
    const acik = adimlar.filter(a => a.ac());
    const sira0 = acik.indexOf(adimlar[i]);
    const res = await adimlar[i].f(sira0 + 1, acik.length);
    if (!res) return;
    const geri = res.__geri; delete res.__geri;
    if ('adetSec' in res) res.adet = res.adetSec === 'diger' ? kartSayiOku(res.adetDiger) : kartSayiOku(res.adetSec);
    if ('kalanSec' in res) res.kalan = res.kalanSec === 'diger' ? kartSayiOku(res.kalanDiger) : kartSayiOku(res.kalanSec);
    if ('toplamSec' in res) { const t = res.toplamSec === 'diger' ? kartSayiOku(res.toplamDiger) : kartSayiOku(res.toplamSec);
      res.toplamYok = !t; res.adet = t || (res.kalan === 1 ? 2 : res.kalan); res.giris = 'aylik'; }
    if ('adetSec' in res) res.toplamYok = false;
    ['adetSec', 'adetDiger', 'kalanSec', 'kalanDiger', 'toplamSec', 'toplamDiger'].forEach(z => delete res[z]);
    Object.assign(st, res);
    if (st.adet != null) st.adet = Math.round(Number(st.adet));
    if (st.tur === 'mevcut' && st.kalan != null && st.adet) st.kalan = Math.max(1, Math.min(st.adet, Math.round(Number(st.kalan))));
    let j = i;
    do { j += geri ? -1 : 1; } while (j >= 0 && j < adimlar.length && !adimlar[j].ac());
    i = geri ? Math.max(0, j) : j;
  }

  const kayit = kartMevcutTaksitHazirla(c, kayitYap(st), r && r.id);
  let hedef, once = null;
  if (!r) hedef = kartKayitEkle(c, { ...kayit, eklendi: Date.now() });
  else { once = JSON.parse(JSON.stringify(r)); delete r.borctaVar; delete r.borctaAy; Object.assign(r, kayit, { duzenlendi: Date.now() }); delete r.kacinci; hedef = r; }
  touch();
  const x = kartMotor(c);
  const geri = !r
    ? () => { kartKayitSil(c, hedef.id); touch(); toast('Geri alındı', 'ok'); }
    : () => { for (const key of Object.keys(hedef)) delete hedef[key]; Object.assign(hedef, once); touch(); toast('Değişiklik geri alındı', 'ok'); };
  toastGeriAl(`${kartKayitAd(hedef)} ${r ? 'güncellendi' : 'eklendi'} · ${kayit.toplamYok ? `${kayit.kalanGirilen} taksit kaldı` : `${kayit.adet} taksit`} · toplam borç ${money(x.toplamBorc)}`, geri);
}

/* ---------------- BORÇ VE LİMİT PANELİ ----------------
   Toplam borç iki gruba ayrılır:
     NAKİT (taksitsiz) borç = bu ekstreden kalan + kesimden sonraki harcamalar (+ ileri tarihli tek çekim)
     TAKSİT borcu          = kesimde eklenecek taksitler + sonraki aylardaki taksitler (bankadaki "gelecek dönem taksitleri")
   Parçaların toplamı motorun toplamBanka'sına birebir eşittir. */
function kartBorcParcalari(x) {
  const ileri = x.ekstreler.filter(e => ayFarki(e.ay, x.sira) < 0);
  const sonraTaksitAylar = ileri.filter(e => e.taksit > 0.005).map(e => e.ay);
  const siraTaksitAdet = (x.S1.kalemler || []).filter(p => p.taksit && p.kayit && p.kayit.tur === 'harcama').length;
  const bankadaki = (x.S1.kalemler || []).some(p => p.aylik);
  const p = [
    { k: 'donem', grup: 'nakit', ad: 'Bu ekstreden kalan', tutar: yuvarla(x.kalanDonem - x.fazla), renk: 'var(--orange)',
      alt: x.kalanDonem > 0.005 ? `${ayEtiketi(x.cur)} hesap özeti · son gün ${fmtShort(x.sonOdeme)}${x.NA > 0.005 ? ` · ${money(x.NA)} nakit avans` : ''}` : x.fazla > 0.005 ? 'fazla ödedin — sonraki ekstreden düşer' : 'ödendi ✓' },
    { k: 'harcama', grup: 'nakit', ad: 'Kesimden sonraki harcamalar', tutar: x.kesimSonrasi, renk: 'var(--accent)',
      alt: `${fmtShort(x.sonrakiKesim)} kesiminde ekstreye yazılacak` },
    { k: 'siraTaksit', grup: 'taksit', ad: `${fmtShort(x.sonrakiKesim)} kesiminde eklenecek`, tutar: x.siraTaksit, renk: 'var(--purple)',
      alt: x.siraTaksit > 0.005 ? `${siraTaksitAdet ? siraTaksitAdet + ' taksit' : ''}${siraTaksitAdet && bankadaki ? ' + ' : ''}${bankadaki ? 'bankadaki taksitler' : ''} · ${ayEtiketi(x.sira)} hesap özetine` : 'bu kesimde taksit yok' },
    { k: 'sonraki', grup: 'taksit', ad: 'Sonraki aylarda', tutar: yuvarla(x.gelecekTaksit - x.siraTaksit + x.girilmemisTaksit), renk: 'var(--teal)',
      alt: sonraTaksitAylar.length ? `${ayEtiketi(sonraTaksitAylar[0])} → ${ayEtiketi(sonraTaksitAylar[sonraTaksitAylar.length - 1])}${x.girilmemisTaksit > 0.005 ? ` · ${money(x.girilmemisTaksit)}'i aylara dağıtılmadı` : ''}`
        : x.girilmemisTaksit > 0.005 ? 'hangi aylara düştüğü girilmedi' : 'başka taksit yok' }
  ];
  if (x.ileriTek > 0.005) p.splice(2, 0, { k: 'ileriTek', grup: 'nakit', ad: 'İleri tarihli tek çekimler', tutar: x.ileriTek, renk: 'var(--yellow)', alt: 'sonraki aylardan birinin ekstresine yazılacak' });
  return p;
}
/* TAKSİT TAKVİMİ — sıradaki ekstreden başlayarak her ay ne kadar taksit yazılacak, hangileri bitiyor,
   o ayın taksitleri ödendikten sonra ne kadar taksit borcu kalıyor */
function kartTaksitTakvimi(x, enCok = 12) {
  let kalan = yuvarla(x.gelecekTaksit + x.girilmemisTaksit);
  const out = [];
  for (const e of x.ekstreler.filter(z => ayFarki(z.ay, x.cur) < 0)) {
    const kalemler = (e.kalemler || []).filter(q => q.taksit);
    const t = yuvarla(kalemler.reduce((a, q) => a + q.tutar, 0));
    if (t <= 0.005) continue;
    const harc = kalemler.filter(q => q.kayit && q.kayit.tur === 'harcama');
    const biten = harc.filter(q => q.adet > 1 && q.j === q.adet - 1).map(q => ({ ad: kartKayitAd(q.kayit), tutar: q.tutar }));
    kalan = yuvarla(kalan - t);
    out.push({ ay: e.ay, kesim: e.kesim, sonOdeme: e.sonOdeme, taksit: t, adet: harc.length, bankadaki: kalemler.some(q => q.aylik),
      biten, kalanSonra: Math.max(0, kalan) });
    if (out.length >= enCok) break;
  }
  return out;
}
function kartBorcPaneli(c, x) {
  const P = kartBorcParcalari(x);
  const L = x.L, kul = Math.max(0, x.kullanilan);
  const olcek = Math.max(L, kul, 1);
  const serit = P.filter(q => q.tutar > 0.005).map(q => `<i style="width:${q.tutar / olcek * 100}%;background:${q.renk}" title="${esc(q.ad)}: ${money(q.tutar)}"></i>`).join('');
  const dar = L > 0 && x.kullanilabilir < Math.max(500, L * 0.05);
  const top = (g) => yuvarla(P.filter(q => q.grup === g).reduce((a, q) => a + q.tutar, 0));
  const satir = (q) => `<div class="kb-satir ${Math.abs(q.tutar) > 0.005 ? '' : 'sifir'}"><span class="kb-nokta" style="background:${q.renk}"></span>
        <span class="kb-ad">${esc(q.ad)}${q.alt ? `<i>${q.alt}</i>` : ''}</span><b class="num">${q.tutar < -0.005 ? '−' : ''}${money(Math.abs(q.tutar))}</b></div>`;
  const grup = (g, ad, ipucu) => `<div class="kb-grup">
      <div class="kb-grup-bas"><span>${ad}<i>${ipucu}</i></span><b class="num">${money(top(g))}</b></div>
      ${P.filter(q => q.grup === g).map(satir).join('')}</div>`;
  return `<div class="kb-panel">
    <div class="kb-ust">
      <div><div class="ko-lbl">Toplam borç</div><div class="ko-deger num">${money(x.toplamBorc)}</div></div>
      ${L ? `<div class="kb-sag"><div class="ko-lbl">Kullanılabilir limit</div><div class="ko-deger num ${dar ? 'turuncu' : 'yesil'}">${money(x.kullanilabilir)}</div></div>` : ''}
    </div>
    <div class="kb-cubuk">${serit}${L && x.kullanilabilir > 0.005 ? `<i class="bos" style="width:${x.kullanilabilir / olcek * 100}%"></i>` : ''}</div>
    <div class="kb-olcek"><span>${L ? `limit ${money(L)} · %${fmtNum(x.doluluk, 0)} dolu` : 'kart limiti girilmedi'}</span>${L ? `<span>${dar ? `<b class="turuncu">en fazla ${money(x.kullanilabilir)} harcayabilirsin</b>` : 'limiti aşan harcama girilemez'}</span>` : ''}</div>
    <div class="kb-iki">
      ${grup('nakit', 'Nakit borç', 'taksitsiz — ekstreye tek seferde yazılan')}
      ${grup('taksit', 'Taksit borcu', 'henüz ekstreye yazılmamış taksitler')}
    </div>
    ${x.kartBakiye > 0.005 ? `<div class="kb-satir"><span class="kb-nokta" style="background:var(--green)"></span><span class="kb-ad">Karta yüklü para<i>borca uygulayınca limit açılır</i></span><b class="num yesil">−${money(x.kartBakiye)}</b></div>` : ''}
    <div class="kb-satir toplam"><span class="kb-nokta"></span><span class="kb-ad">Toplam borç <i>nakit ${money(top('nakit'))} + taksit ${money(top('taksit'))}${x.kartBakiye > 0.005 ? ` − yüklü para ${money(x.kartBakiye)}` : ''}</i></span><b class="num">${money(x.toplamBorc)}</b></div>
  </div>`;
}


/* TAKSİTLER AY AY — her kesimde ne kadar taksit yazılacak, ne bitiyor, sonra ne kalıyor */
function kartTakvimPaneli(x) {
  const TK = kartTaksitTakvimi(x);
  if (!TK.length) return '';
  return `<div class="kb-panel">
    ${TK.length ? `<div class="kb-tk">
      <div class="kb-tk-bas"><i>her ay hesap özetine ne kadar taksit yazılacak, ne bitiyor</i></div>
      <div class="kb-tk-tr kb-tk-ust"><span>Kesim</span><span>Taksit</span><span>Biten</span><span>Sonra kalan taksit borcu</span></div>
      ${TK.map((t, n) => `<div class="kb-tk-tr ${n === 0 ? 'ilk' : ''}">
        <span><b>${fmtShort(t.kesim)}</b><i>${ayEtiketi(t.ay)}${n === 0 ? ' · sıradaki' : ''}</i></span>
        <span class="num"><b>${money(t.taksit)}</b><i>${t.adet ? t.adet + ' taksit' : ''}${t.adet && t.bankadaki ? ' + ' : ''}${t.bankadaki ? 'bankadaki' : ''}</i></span>
        <span>${t.biten.length ? t.biten.map(b => `<span class="kb-biten">✓ ${esc(b.ad)}</span>`).join('') : '<span class="muted">—</span>'}</span>
        <span class="num">${t.kalanSonra > 0.005 ? money(t.kalanSonra) : '<b class="yesil">taksit kalmıyor ✓</b>'}</span></div>`).join('')}
      ${x.girilmemisTaksit > 0.005 ? `<div class="kb-tk-not">${money(x.girilmemisTaksit)} taksit borcunun hangi aylara düştüğü girilmedi; tabloda yok.</div>` : ''}
    </div>` : ''}
  </div>`;
}
/* ---------------- SIRADAKİ HESAP ÖZETİ DÖKÜMÜ ----------------
   Bir sonraki kesimde (ör. 5 Aralık) hesap özetine neler yazılacak:
     tek çekim harcamalar (girdiklerin · açılıştan · banka farkı) · nakit avans · taksitler ·
     önceki ekstreden devreden borç · faiz — ve her birinin asgari ödemeye katkısı.
   Parçaların toplamı = hesap özeti; asgari = hesap özeti × asgari oranı. */
function kartSiradakiDokum(c, x) {
  const p = kartAyPlan(c, x, 1)[0];
  if (!p) return null;
  const K = p.kalemler || [];
  const topla = (l) => yuvarla(l.reduce((a, q) => a + q.tutar, 0));
  const tek = K.filter(q => !q.taksit);
  const fark = tek.filter(q => q.kayit && q.kayit.mutabakat);
  const harcama = tek.filter(q => q.kayit && !q.kayit.mutabakat && (q.kayit.tur === 'harcama' || q.kayit.tur === 'iade'));
  const avans = tek.filter(q => q.kayit && !q.kayit.mutabakat && q.tur === 'avans');
  const faizK = tek.filter(q => q.kayit && !q.kayit.mutabakat && q.tur === 'faiz');
  const acilis = tek.filter(q => !q.kayit && q.tur === 'devir');
  const kullanildi = new Set([...fark, ...harcama, ...avans, ...faizK, ...acilis]);
  const diger = tek.filter(q => !kullanildi.has(q));
  const taksit = K.filter(q => q.taksit);
  const devreden = p.devir > 0.005 ? Math.min(p.devir, x.kalanDonem) : 0;
  const devirFaiz = p.devir > 0.005 ? yuvarla(p.devir - devreden) : 0;
  const fazla = x.E && x.E.kalan < -0.005 ? yuvarla(-x.E.kalan) : 0;
  const ad = (q) => q.kayit ? kartKayitAd(q.kayit) : q.ad;
  const kalem = (q) => ({ ad: ad(q), tutar: q.tutar, j: q.j, adet: q.adet, aylik: !!q.aylik, mukerrer: !!q.mukerrer,
    tarih: q.kayit && q.kayit.at ? q.kayit.at : null, biten: !!(q.adet > 1 && q.j === q.adet - 1) });
  const sirala = (l) => l.map(kalem).sort((a, b) => (b.tarih || 0) - (a.tarih || 0));
  const nakitAlt = [
    { k: 'girilen', ad: 'Girdiğin harcamalar', tutar: topla(harcama), adet: harcama.length, kalemler: sirala(harcama) },
    { k: 'acilis', ad: 'Kartı eklerken girdiğin tutar', tutar: topla(acilis), ipucu: 'hangi harcamalar olduğu bilinmiyor', kalemler: sirala(acilis) },
    { k: 'fark', ad: 'Bankayla karşılaştırınca eklenen', tutar: topla(fark), ipucu: 'kayıtlarda olmayan harcama', kalemler: sirala(fark) },
    { k: 'diger', ad: 'Düzeltmeler', tutar: topla(diger), kalemler: sirala(diger) }
  ].filter(z => Math.abs(z.tutar) > 0.005 || z.k === 'girilen');
  const gruplar = [
    { k: 'nakit', ad: 'Tek çekim harcamalar', ipucu: `${fmtShort(x.E.kesim)} kesiminden sonra, taksitsiz`, renk: 'var(--accent)',
      tutar: topla([...harcama, ...acilis, ...fark, ...diger]), alt: nakitAlt },
    { k: 'avans', ad: 'Nakit avans', ipucu: 'karttan çekilen nakit', renk: 'var(--orange)', tutar: topla(avans), kalemler: sirala(avans) },
    { k: 'taksit', ad: 'Taksitler', ipucu: (() => { const n = taksit.filter(q => q.kayit && q.kayit.tur === 'harcama').length, b = taksit.some(q => q.aylik); return [n ? `${n} alışverişin taksiti` : '', b ? 'bankadaki taksitler' : ''].filter(Boolean).join(' + ') || 'bu ekstreye düşen taksit yok'; })(), renk: 'var(--purple)',
      tutar: topla(taksit), kalemler: sirala(taksit) },
    { k: 'devir', ad: `${ayEtiketi(x.cur)} hesap özetinden kalan`, ipucu: p.devirTahmin ? `henüz ödenmedi · ${fmtShort(x.sonOdeme)}'e kadar ödediğin kadar düşer` : `${fmtShort(x.sonOdeme)}'e kadar ödenmedi, devretti`, renk: 'var(--red)', tutar: yuvarla(devreden) },
    { k: 'faiz', ad: 'Faiz ve ücretler', ipucu: devirFaiz > 0.005 ? `ödenmeyen borca işleyen faiz, tahmini (vergiler dahil)${p.devirTahmin ? ' · tamamını ödersen kalkar' : ''}` : 'kart ücreti, faiz kayıtları', renk: '#ff6b8b',
      tutar: yuvarla(devirFaiz + topla(faizK)), kalemler: [...(devirFaiz > 0.005 ? [{ ad: `${money(devreden)} borca faiz (tahmini)`, tutar: devirFaiz }] : []), ...sirala(faizK)] },
    { k: 'fazla', ad: 'Önceki ekstreden fazla ödeme', ipucu: 'bu hesap özetinden düşülür', renk: 'var(--green)', tutar: fazla ? -fazla : 0 }
  ];
  /* asgari parçalara pay edilir (fazla ödeme varsa onun düştüğü kısım da orantılı düşer) */
  const arti = gruplar.reduce((a, g) => a + Math.max(0, g.tutar), 0);
  for (const g of gruplar) g.asgari = arti > 0.005 ? yuvarla(p.asgari * Math.max(0, g.tutar) / arti) : 0;
  /* son gün henüz geçmedi: ödenmemiş kısım faiziyle "şimdilik" dahil — ödedikçe düşer */
  const bekleyen = p.devirTahmin ? { tutar: devreden, faiz: devirFaiz, sonGun: x.sonOdeme } : null;
  return { ay: p.ay, kesim: p.kesim, sonOdeme: p.sonOdeme, donem: p.donem, asgari: p.asgari, oran: x.minPct, gruplar, bekleyen,
    kesimeGun: daysTo(p.kesim), sonGunGun: daysTo(p.sonOdeme) };
}
function kartSiradakiPaneli(c, x) {
  const S = kartSiradakiDokum(c, x);
  if (!S) return '';
  const acik = (UI.kartEO || {})[c.id] || {};
  const tl = (v) => `${v < -0.005 ? '−' : ''}${money(Math.abs(v))}`;
  const kalemHTML = (q) => `<div class="eo-kalem"><span>${esc(q.ad)}${q.adet > 1 ? ` <i>${q.j + 1}/${q.adet}${q.biten ? ' · son taksit ✓' : ''}</i>` : ''}${q.aylik ? ' <i>bankadaki taksit tutarı</i>' : ''}${q.mukerrer ? ' <i>iki kez sayılmasın diye düşüldü</i>' : ''}${q.tarih ? ` <i>${fmtShort(toISO(new Date(q.tarih)))}</i>` : ''}</span><b class="num${q.tutar < -0.005 ? ' yesil' : ''}">${tl(q.tutar)}</b></div>`;
  const listeVar = (g) => (g.alt && g.alt.some(a => a.kalemler.length)) || (g.kalemler && g.kalemler.length);
  const satir = (g) => {
    const ac = !!acik[g.k] && listeVar(g);
    return `<div class="eo-grup ${Math.abs(g.tutar) > 0.005 ? '' : 'sifir'} ${ac ? 'acik' : ''}">
      <div class="eo-satir ${listeVar(g) ? 'tik' : ''}" ${listeVar(g) ? `data-keo="${c.id}|${g.k}" title="${ac ? 'Kalemleri gizle' : 'Kalemleri göster'}"` : ''}>
        <span class="kb-nokta" style="background:${g.renk}"></span>
        <span class="eo-ad"><span>${esc(g.ad)}${listeVar(g) ? ` <em>${ac ? '▾ gizle' : '▸ kalemler'}</em>` : ''}</span><i>${esc(g.ipucu || '')}</i></span>
        <b class="num">${tl(g.tutar)}</b>
        <span class="eo-asg num">${g.tutar > 0.005 ? money(g.asgari) : '—'}</span>
      </div>
      ${g.alt && Math.abs(g.tutar) > 0.005 ? `<div class="eo-alt">${g.alt.map(a => `<div class="eo-alt-satir"><span>${esc(a.ad)}${a.adet ? ` <i>${a.adet} kayıt</i>` : ''}${a.ipucu ? ` <i>${esc(a.ipucu)}</i>` : ''}</span><b class="num">${tl(a.tutar)}</b></div>`).join('')}</div>` : ''}
      ${ac ? `<div class="eo-liste">${g.alt ? g.alt.filter(a => a.kalemler.length).map(a => `<div class="eo-liste-bas">${esc(a.ad)}</div>${a.kalemler.map(kalemHTML).join('')}`).join('') : g.kalemler.map(kalemHTML).join('')}</div>` : ''}
    </div>`;
  };
  const goster = S.gruplar.filter(g => Math.abs(g.tutar) > 0.005 || g.k === 'nakit' || g.k === 'taksit');
  return `<div class="eo-panel">
    <div class="eo-ust">
      <div>
        <div class="ko-lbl">${ayEtiketi(S.ay)} hesap özeti</div>
        <div class="eo-tarih"><b>${fmtDate(S.kesim, { day: 'numeric', month: 'long' })}</b> kesim${S.kesimeGun != null && S.kesimeGun >= 0 ? ` (${relDays(S.kesimeGun)})` : ''} · son ödeme <b>${fmtDate(S.sonOdeme, { day: 'numeric', month: 'long' })}</b></div>
      </div>
      <div class="eo-ozet">
        <div><div class="ko-lbl">Hesap özeti</div><div class="eo-deger num">${money(S.donem)}</div></div>
        <div><div class="ko-lbl">Asgari ödeme</div><div class="eo-deger num turuncu">${money(S.asgari)}</div></div>
      </div>
    </div>
    <div class="eo-satir eo-bas"><span></span><span>Nereden geliyor</span><span>Tutar</span><span>Asgariye</span></div>
    ${goster.map(satir).join('')}
    <div class="eo-satir eo-toplam"><span class="kb-nokta"></span><span class="eo-ad">Toplam<i>asgari = hesap özeti × %${fmtNum(S.oran, 0)}</i></span><b class="num">${money(S.donem)}</b><span class="eo-asg num"><b>${money(S.asgari)}</b></span></div>
    ${S.bekleyen ? `<div class="eo-not">⚠ ${ayEtiketi(x.cur)} hesap özetinden <b>${money(S.bekleyen.tutar)}</b> henüz ödenmediği için faiziyle (~${money(S.bekleyen.faiz)}) bu hesap özetine dahil. ${fmtShort(S.bekleyen.sonGun)}'e kadar ödediğin kadar düşer; tamamını ödersen ikisi de kalkar.</div>` : ''}
    <div class="eo-not ince">Tahmini — kesime kadar yapacağın her harcama eklenir, asgari de o harcamanın %${fmtNum(S.oran, 0)} kadarı artar. Satıra tıklayınca kalemler açılır.</div>
  </div>`;
}

/* ---------------- HARCAMA KATEGORİLERİ ----------------
   mod: 'sira' (bu dönem = sıradaki ekstre) · 'cur' (son kesilen ekstre) · 'son3' (son 3 ekstre) · 'tum' (bütün kayıtlar)
   Taksitler ekstrelere düşen parçalarıyla sayılır; "tum"da alışverişin tamamı.
   Ekstrede olup kategorisi bilinmeyen kısım (açılış, banka farkı, bankadaki taksitler) ayrı satırdır. */
function kartKategoriOzet(c, x, mod) {
  const d = kartDefter(c);
  const aylar = mod === 'sira' ? [x.sira] : mod === 'cur' ? [x.cur] : mod === 'son3' ? [ayKaydir(x.cur, -2), ayKaydir(x.cur, -1), x.cur] : null;
  const anahtar = (r) => r.tur === 'avans' ? 'avans' : r.tur === 'faiz' ? 'faiz' : katCoz(r.kategori);
  const say = (ayKume) => {
    const m = new Map();
    let kayitli = 0;
    for (const r of d.islemler) {
      if (!['harcama', 'iade', 'avans', 'faiz'].includes(r.tur)) continue;
      const isaret = r.tur === 'iade' ? -1 : 1, adet = r.tur === 'harcama' ? kAdet(r) : 1, atla = Number(r.atla) || 0;
      const parca = yuvarla(kSay(r.tutar) / adet), son = yuvarla(kSay(r.tutar) - parca * (adet - 1));
      let t = 0;
      for (let j = atla; j < adet; j++) if (!ayKume || ayKume.has(ayKaydir(r.ekstreAy, j))) t += j === adet - 1 ? son : parca;
      if (Math.abs(t) < 0.005) continue;
      const k = anahtar(r), o = m.get(k) || { tutar: 0, adet: 0 };
      o.tutar = yuvarla(o.tutar + isaret * t); o.adet++; m.set(k, o);
      kayitli = yuvarla(kayitli + isaret * t);
    }
    let bilinmeyen = 0;
    if (ayKume) {
      const ekstre = x.ekstreler.filter(e => ayKume.has(e.ay)).reduce((a, e) => a + e.yeni, 0);
      bilinmeyen = Math.max(0, yuvarla(ekstre - kayitli));
    }
    return { m, kayitli, bilinmeyen };
  };
  const simdi = say(aylar ? new Set(aylar) : null);
  const onceki = aylar && aylar.length === 1 ? say(new Set([ayKaydir(aylar[0], -1)])) : null;
  const AD = { avans: ['💵', 'Nakit avans'], faiz: ['％', 'Faiz / ücret'] };
  const satirlar = [...simdi.m.entries()].map(([k, o]) => ({
    kat: k, ikon: (AD[k] || katBilgi(k))[0], ad: (AD[k] || katBilgi(k))[1], tutar: o.tutar, adet: o.adet,
    onceki: onceki ? (onceki.m.get(k) || { tutar: 0 }).tutar : null
  })).filter(s => Math.abs(s.tutar) > 0.005).sort((a, b) => b.tutar - a.tutar);
  const toplam = yuvarla(simdi.kayitli + simdi.bilinmeyen);
  return { mod, aylar, satirlar, kayitli: simdi.kayitli, bilinmeyen: simdi.bilinmeyen, toplam,
    oncekiToplam: onceki ? yuvarla(onceki.kayitli + onceki.bilinmeyen) : null };
}

function vKart(v) {
  kartGocHepsi();
  const cards = D.cards || [];
  head('Kredi Kartı', cards.length ? `${cards.length} kart · rakamlar girdiğin kayıtlardan hesaplanır, bankayla karşılaştırılır` : 'Henüz kart eklenmedi',
    `${cards.length ? '<button class="btn sm" id="kOneri" title="Bugünkü harcama hangi kartla en geç ödenir?">Hangi kartla alayım?</button><button class="btn sm" id="kEkstre" title="Bankanın ekstresinden harcamaları toplu aktar">⇣ Ekstreden aktar</button>' : ''}<button class="btn primary sm" id="add">+ Kart Ekle</button>`);
  if (!cards.length) {
    v.innerHTML = `<div class="card">${empty('▤', 'Kredi kartı ekle; harcamalarını, taksitlerini ve ödemelerini gir —<br>borcun, asgarin ve ekstrelerin kendiliğinden hesaplansın.')}</div>`;
    $('#add').onclick = () => kartSihirbaz(); return;
  }
  /* bölümler: küçültülebilir (kalıcı) · kısa liste / tümü (bu oturum) */
  const G = (D.settings.kartGorunum = D.settings.kartGorunum || {});
  const kapali = (k) => G[k] === 'kapali';
  const bolumBas = (k, ad, ozet, sag = '', cls = '') => `<h3 class="ks-bas ${cls} ${kapali(k) ? 'kapali' : ''}">
      <button type="button" class="ks-kat" data-kkat="${k}" title="${kapali(k) ? 'Aç' : 'Küçült'}"><span class="ks-ok">›</span>${ad}</button>
      ${kapali(k) && ozet ? `<span class="ks-ozet">${ozet}</span>` : ''}<span class="sp"></span>${sag}</h3>`;
  UI.kartTaksitTum = UI.kartTaksitTum || {}; UI.kartPlanTum = UI.kartPlanTum || {}; UI.kartKatMod = UI.kartKatMod || {}; UI.kartEO = UI.kartEO || {}; UI.kartKat = UI.kartKat || {};
  UI.kartEkstre = UI.kartEkstre || {}; UI.kartGecmis = UI.kartGecmis || {}; UI.kartDetay = UI.kartDetay || {}; UI.kartFiltre = UI.kartFiltre || {}; UI.kartTum = UI.kartTum || {}; UI.kartBiten = UI.kartBiten || {};

  v.innerHTML = `<div class="stack">${cards.map(c => {
    const x = kartMotor(c), d = kartDefter(c);
    const kutu = (ad, deger, ipucu, renk, ek = '') => `<div class="kb-kutu">
      <div class="klbl">${ad}</div><div class="kval num"${renk ? ` style="color:${renk}"` : ''}>${deger}</div>
      ${ipucu ? `<div class="khint">${ipucu}</div>` : ''}${ek}</div>`;
    const md = kartMutabakatDurum(c, x);
    const uyar = x.uyarilar.slice();
    if (md.tur === 'fark') uyar.push(`Son girdiğin banka rakamlarıyla kayıtların tutmuyor: ${md.farkli.map(s => `${s.alan.toLocaleLowerCase('tr')} ${s.fark > 0 ? money(s.fark) + ' eksik' : money(-s.fark) + ' fazla'}`).join(', ')}.`);
    const odenenPct = x.donemBorcu > 0.005 ? Math.min(100, (x.buDonemOdenen / x.donemBorcu) * 100) : 100;
    const dueTxt = x.dueIn == null ? '' : x.dueIn < 0 ? `${-x.dueIn} gün geçti` : relDays(x.dueIn);

    /* ekstre şeridi */
    const ilk = ayFarki(x.bas, ayKaydir(x.cur, -3)) > 0 ? ayKaydir(x.cur, -3) : x.bas;
    let sonAy = ayKaydir(x.cur, 6);
    const serit = x.ekstreler.filter(e => ayFarki(ilk, e.ay) >= 0 && ayFarki(e.ay, sonAy) >= 0);
    const deger = (e) => e.kesildi ? Math.max(0, e.donem) : Math.max(0, e.yeni);
    const enB = Math.max(1, ...serit.map(deger));

    /* hareketler */
    const filtre = UI.kartFiltre[c.id] || 'hepsi';
    const tumIslem = d.islemler.slice().sort((a, b) => (b.at || 0) - (a.at || 0));
    const liste = tumIslem.filter(r => filtre === 'hepsi' ? true
      : filtre === 'harcama' ? ['harcama', 'iade', 'avans', 'faiz'].includes(r.tur) && !(r.tur === 'harcama' && kAdet(r) > 1)
      : filtre === 'taksit' ? r.tur === 'harcama' && kAdet(r) > 1
      : filtre === 'odeme' ? r.tur === 'odeme' || r.tur === 'yukleme' || r.tur === 'cekim'
      : r.tur === 'duzeltme' || r.mutabakat)
      .filter(r => { const kf = UI.kartKat[c.id]; if (!kf) return true;
        if (kf === 'avans' || kf === 'faiz') return r.tur === kf;
        return (r.tur === 'harcama' || r.tur === 'iade') && katCoz(r.kategori) === kf; });
    const KISA_H = 5, KISA_T = 3;
    /* harcama kategorileri */
    const katMod = UI.kartKatMod[c.id] || 'sira';
    const KO = kartKategoriOzet(c, x, katMod);
    const katSecili = UI.kartKat[c.id];
    const katAdi = (k) => k === 'avans' ? '💵 Nakit avans' : k === 'faiz' ? '％ Faiz / ücret' : katEtiket(k);
    const katEnB = Math.max(1, ...KO.satirlar.map(s => s.tutar), KO.bilinmeyen);
    const yuzde = (t) => KO.toplam > 0.005 ? fmtNum(t / KO.toplam * 100, 0) : '0';
    const fark = (s) => {
      if (s.onceki == null) return '';
      const f = yuvarla(s.tutar - s.onceki);
      if (Math.abs(f) < 0.5) return '<span class="kk-fark">geçen ayla aynı</span>';
      if (s.onceki < 0.005) return '<span class="kk-fark yeni">geçen ay yoktu</span>';
      return `<span class="kk-fark ${f > 0 ? 'artti' : 'azaldi'}">${f > 0 ? '▲' : '▼'} ${money(Math.abs(f))}</span>`;
    };
    const goster = UI.kartTum[c.id] ? liste : liste.slice(0, KISA_H);
    const gruplar = [];
    for (const r of goster) { const k = ayAnahtar(new Date(r.at || Date.now())); let g = gruplar[gruplar.length - 1]; if (!g || g.k !== k) gruplar.push(g = { k, l: [] }); g.l.push(r); }
    const ayAdi = (k) => { const [y, m] = k.split('-').map(Number); const s = new Date(y, m - 1, 1).toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' }); return s.charAt(0).toLocaleUpperCase('tr-TR') + s.slice(1); };

    /* taksitler */
    const taksitKayit = d.islemler.filter(r => r.tur === 'harcama' && kAdet(r) > 1);
    const aktifT = taksitKayit.filter(r => !kartTaksitDurum(c, r, x.cur).bitti).sort((a, b) => kartTaksitDurum(c, a, x.cur).kalanAdet - kartTaksitDurum(c, b, x.cur).kalanAdet);
    const bitenT = taksitKayit.filter(r => kartTaksitDurum(c, r, x.cur).bitti);

    const planTum = kartAyPlan(c, x, 1);
    const E = x.E, kalemT = (E.kalemler || []).filter(p => p.tur !== 'devir');
    const mtUyari = ['gecis', 'yok', 'eski', 'fark'].includes(md.tur);

    return `<div class="card kart-kart" data-card="${c.id}">
      <div class="ko-ust">
        <div class="ko-ad">
          <div class="ko-isim">${esc(c.name)}</div>
          <div class="ko-tarih">hesap kesimi her ayın ${kesimGunu(c)}. günü · son ödeme ${fmtShort(x.sonOdeme)}${md.tur === 'tamam' ? ' · <span class="yesil">✓ bankayla tutuyor</span>' : ''}</div>
        </div>
        <div class="ko-btnlar">
          <button class="btn sm primary" data-khadd="${c.id}">+ Harcama</button>
          <button class="btn sm primary" data-ktaksit="${c.id}">+ Taksit</button>
          <button class="btn sm" data-kpay="${c.id}">Borç Öde</button>
          <details class="ko-menu"><summary class="btn sm ghost" title="Diğer işlemler">•••</summary>
            <div class="ko-menu-liste">
              <button data-kload="${c.id}">Karta para yükle</button>
              <button data-kcek="${c.id}">Karttan para çek</button>
              <button data-kbanka="${c.id}">Bankadaki rakamlarla karşılaştır</button>
              <button data-ksihir="${c.id}">Kart bilgilerini adım adım güncelle</button>
              <button data-kayar="${c.id}">Kart ayarları (faiz, tarih, açılış)</button>
              <button data-kdel="${c.id}" class="sil">Kartı sil</button>
            </div></details>
        </div>
      </div>

      ${uyar.length ? `<div class="uyari">${uyar.map(u => `<div>⚠ ${esc(u)}</div>`).join('')}</div>` : ''}
      ${x.kartBakiye > 0.005 ? `<div class="kart-bakiye-serit">
        <span>Kartta <b class="num">${money(x.kartBakiye)}</b> yüklü para var${x.kalanDonem > 0.005 ? ` · dönem borcun ${money(x.kalanDonem)}` : ''}.${x.guncelBorc > 0.005 ? '' : ' Borcun yok — istersen geri çekebilirsin.'}</span>
        ${x.guncelBorc > 0.005 ? `<button class="btn sm primary" data-kuygula="${c.id}">Borca uygula</button>` : ''}
        <button class="btn sm" data-kcek="${c.id}" title="Yüklü parayı karttan geri çek (faizsiz)">Para çek</button></div>` : ''}

      ${bolumBas('ozet', 'Bu ay ve sonraki ay', `bu ay <b>${x.kalanDonem > 0.005 ? money(x.kalanDonem) : 'ödendi ✓'}</b>${x.kalanAsgari > 0.005 ? ` · asgari <b>${money(x.kalanAsgari)}</b>` : ''} · sonraki asgari <b>${money((planTum[0] || {}).asgari || 0)}</b>`, '', 'ks-ust')}
      ${kapali('ozet') ? '' : `<div class="ko-ozet">
        <div class="ko-kutu ana">
          <div class="ko-lbl">Bu ay ödemen gereken <span>${ayEtiketi(x.cur)} hesap özeti</span></div>
          <div class="ko-deger num ${x.kalanDonem > 0.005 ? '' : 'yesil'}">${x.kalanDonem > 0.005 ? money(x.kalanDonem) : (x.donemBorcu > 0.005 ? 'Ödendi ✓' : money(0))}</div>
          <div class="ko-alt">${x.kalanDonem > 0.005 ? (x.kalanAsgari > 0.005 ? `en az <b class="turuncu">${money(x.kalanAsgari)}</b> asgari · ` : '<b class="yesil">asgari ödendi ✓</b> · ') : ''}son gün <b>${fmtDate(x.sonOdeme, { day: 'numeric', month: 'long' })}</b>${dueTxt ? ` (${dueTxt})` : ''}</div>
          ${x.kalanDonem > 0.005 && x.dueIn != null && x.dueIn < 0 ? `<div class="ko-alt">ödenmeyen kısım faiziyle (${money(x.gercek.faiz)}) ${fmtShort(x.sonrakiKesim)} kesimindeki ekstreye devreder</div>` : ''}
          ${x.donemBorcu > x.kalanDonem + 0.005 ? `<div class="ko-alt">ekstre ${money(x.donemBorcu)} · bu dönem ödenen <span class="yesil">${money(x.buDonemOdenen)}</span></div>` : ''}
        </div>
        ${(() => { const p = planTum[0]; if (!p) return '';
          const gun = daysTo(p.sonOdeme);
          const tk = kartTaksitTakvimi(x, 2), t0 = tk[0] && tk[0].ay === p.ay ? tk[0] : null, t1 = t0 ? tk[1] : tk[0];
          const bitis = t0 && t0.biten.length ? `<div class="ko-alt">bu ekstreyle biten: <b class="yesil">${t0.biten.map(b => esc(b.ad)).join(', ')}</b> · sonraki ay taksit <b>${money(t1 ? t1.taksit : 0)}</b>'ye düşer</div>`
            : t0 ? `<div class="ko-alt">bu ekstrede biten taksit yok${t1 && t1.biten.length ? ` · ${ayEtiketi(t1.ay)}'da biten: ${t1.biten.map(b => esc(b.ad)).join(', ')}` : ''}</div>` : '';
          return `<div class="ko-kutu sonraki">
          <div class="ko-lbl">Sonraki ay asgari <span>${ayEtiketi(p.ay)} hesap özeti</span></div>
          <div class="ko-deger num">${money(p.asgari)}</div>
          <div class="ko-alt">son gün <b>${fmtDate(p.sonOdeme, { day: 'numeric', month: 'long' })}</b>${gun != null && gun >= 0 ? ` (${relDays(gun)})` : ''} · hesap özeti şimdilik <b>${money(p.donem)}</b></div>
          ${bitis}
          <div class="ko-alt ince">${p.devir ? (p.devirTahmin ? `Bu ayın ödenmemiş borcu (${money(x.kalanDonem)}) faiziyle dahil — ${fmtShort(x.sonOdeme)}'e kadar ödediğin kadar düşer. ` : 'Bu ayın ödenmeyen kısmı faiziyle dahil. ') : ''}Kesime kadar yapacağın her harcamanın %${fmtNum(x.minPct, 0)} kadarı asgariye eklenir.</div>
        </div>`; })()}
      </div>`}
      ${(() => { const S = kartSiradakiDokum(c, x); if (!S) return '';
        return `${bolumBas('siradaki', 'Sıradaki hesap özeti', `${fmtShort(S.kesim)} kesimi · <b>${money(S.donem)}</b> · asgari <b>${money(S.asgari)}</b>`, '', 'ks-ust')}
      ${kapali('siradaki') ? '' : kartSiradakiPaneli(c, x)}`; })()}
      ${bolumBas('borc', 'Borç ve limit', `toplam <b>${money(x.toplamBorc)}</b>${x.L ? ` · kullanılabilir <b>${money(x.kullanilabilir)}</b>` : ''}`, '', 'ks-ust')}
      ${kapali('borc') ? '' : kartBorcPaneli(c, x)}
      ${(() => { const TK = kartTaksitTakvimi(x); if (!TK.length) return '';
        const bit = TK.find(t => t.kalanSonra <= 0.005);
        return `${bolumBas('takvim', 'Taksitler ay ay', `${fmtShort(TK[0].kesim)} kesiminde <b>${money(TK[0].taksit)}</b>${bit ? ` · son taksitler ${ayEtiketi(bit.ay)} ekstresinde` : ''}`, '', 'ks-ust')}
      ${kapali('takvim') ? '' : kartTakvimPaneli(x)}`; })()}

      ${mtUyari ? `<div class="kesim-not kart-mt">${md.tur === 'gecis' ? 'Kart yeni sisteme geçti — banka uygulamandaki rakamlarla <b>bir kez karşılaştır</b>.' : md.tur === 'yok' ? 'Banka uygulamandaki rakamlarla henüz karşılaştırmadın.'
        : md.tur === 'eski' ? `${ayEtiketi(x.cur)} ekstresi kesildi — bankadaki yeni rakamlarla karşılaştır.` : `Son karşılaştırmada fark var (${ago(md.b.at)}).`}
        <button class="btn sm ghost" data-kbanka="${c.id}" style="margin-left:6px">Karşılaştır</button></div>` : ''}

      ${x.girilmemisTaksit > 0.005 ? `<div class="kart-bakiye-serit kart-eksik">
        <span><b class="num">${money(x.girilmemisTaksit)}</b> taksit borcun henüz aylara dağıtılmadı. En kolayı: bankadaki <b>ay ay taksit tutarlarını</b> yaz (Kasım ₺…, Aralık ₺…). Ya da taksitlerini tek tek gir.</span>
        <button class="btn sm primary" data-kaylik="${c.id}">Ay ay gir</button>
        <button class="btn sm" data-ktaksitm="${c.id}">Taksit ekle</button></div>` : ''}


      <div class="sep"></div>
      ${bolumBas('taksit', 'Taksitler',
        `${aktifT.length} aktif${x.taksitliBorc > 0.005 ? ` · kalan <b>${money(x.taksitliBorc)}</b>` : ''}${x.siraTaksit ? ` · ${fmtShort(x.sonrakiKesim)} kesiminde <b>+${money(x.siraTaksit)}</b>` : ''}`,
        `${kapali('taksit') ? '' : `${aktifT.length ? `<span class="tag">${aktifT.length} aktif</span>` : ''}
        ${x.girilmemisTaksit > 0.005 ? `<span class="tag orange">${money(x.girilmemisTaksit)} girilmemiş</span>` : ''}
        ${x.siraTaksit ? `<span class="tag blue">${fmtShort(x.sonrakiKesim)} kesiminde +${money(x.siraTaksit)}</span>` : ''}
        <button class="btn sm ghost" data-kaylik="${c.id}" title="Banka uygulamasındaki aylık taksit tutarlarını gir">Bankadaki ay ay tutarlar</button>`}
        <button class="btn sm ${kapali('taksit') ? 'ghost' : 'primary'}" data-ktaksit="${c.id}">+ Taksit ekle</button>`)}
      ${kapali('taksit') ? '' : `${d.taksitAcik && d.taksitAcik.aylar && Object.keys(d.taksitAcik.aylar).length ? `<div class="kesim-not" style="margin:0 0 8px">Bankadaki ay ay taksitler: ${Object.entries(d.taksitAcik.aylar).sort().map(([ay, t]) => `${AY_KISA[Number(ay.split('-')[1]) - 1]} <b>${money(t)}</b>`).join(' · ')} — tek tek girdiğin taksitler bunların içinden düşülür. <button class="btn sm ghost" data-kaylik="${c.id}">Düzenle</button></div>` : ''}
      ${aktifT.length ? (UI.kartTaksitTum[c.id] ? aktifT : aktifT.slice(0, KISA_T)).map(r => kartKayitSatiri(c, r, x)).join('')
          + (aktifT.length > KISA_T ? `<button type="button" class="btn sm ghost kh-tum" data-ktaksittum="${c.id}">${UI.kartTaksitTum[c.id] ? 'Daha az göster' : `Tümünü göster (${aktifT.length})`}</button>` : '')
        : '<div class="muted" style="padding:10px 4px;font-size:12.5px">Devam eden taksit yok. "+ Taksit ekle" ile adım adım gir — kaç taksitin kaldığını sorup her ay ne ödeyeceğini gösteririm.</div>'}
      ${bitenT.length ? `<button type="button" class="btn sm ghost kh-tum" data-kbiten="${c.id}">${UI.kartBiten[c.id] ? '▾' : '▸'} ${bitenT.length} biten taksit</button>
        ${UI.kartBiten[c.id] ? bitenT.map(r => kartKayitSatiri(c, r, x)).join('') : ''}` : ''}`}

      <div class="sep"></div>
      ${bolumBas('kategori', 'Harcama kategorileri',
        KO.satirlar.length ? KO.satirlar.slice(0, 3).map(s => `${s.ikon} ${esc(s.ad)} <b>${money(s.tutar)}</b>`).join(' · ') : 'bu dönemde kayıt yok',
        kapali('kategori') ? '' : `<div class="seg">${[['sira', `Bu dönem · ${AY_KISA[Number(x.sira.split('-')[1]) - 1]}`], ['cur', `Son ekstre · ${AY_KISA[Number(x.cur.split('-')[1]) - 1]}`], ['son3', 'Son 3 ekstre'], ['tum', 'Tümü']]
          .map(([k, t]) => `<button type="button" data-kkatmod="${c.id}|${k}" class="${katMod === k ? 'on' : ''}">${t}</button>`).join('')}</div>`)}
      ${kapali('kategori') ? '' : `
        <div class="kk-ust">
          <div><span class="muted">${katMod === 'sira' ? `${ayEtiketi(x.sira)} ekstresine yazılanlar (kesim ${fmtShort(x.sonrakiKesim)})` : katMod === 'cur' ? `${ayEtiketi(x.cur)} ekstresi` : katMod === 'son3' ? `${ayEtiketi(ayKaydir(x.cur, -2))} – ${ayEtiketi(x.cur)} ekstreleri` : 'Girdiğin bütün harcamalar (taksitlerin tamamı)'}</span></div>
          <div class="kk-toplam num">${money(KO.toplam)}${KO.oncekiToplam != null ? `<span class="kk-fark ${KO.toplam - KO.oncekiToplam > 0.5 ? 'artti' : KO.toplam - KO.oncekiToplam < -0.5 ? 'azaldi' : ''}">${Math.abs(KO.toplam - KO.oncekiToplam) < 0.5 ? 'geçen ayla aynı' : `${KO.toplam > KO.oncekiToplam ? '▲' : '▼'} ${money(Math.abs(KO.toplam - KO.oncekiToplam))} geçen aya göre`}</span>` : ''}</div>
        </div>
        ${KO.satirlar.length || KO.bilinmeyen > 0.005 ? `<div class="kk-liste">
          ${KO.satirlar.map(s => `<button type="button" class="kk-satir ${katSecili === s.kat ? 'secili' : ''}" data-kkat2="${c.id}|${s.kat}" title="Hareketlerde yalnız bu kategoriyi göster">
            <span class="kk-ad"><span class="kk-ikon">${s.ikon}</span>${esc(s.ad)}<i>${s.adet} işlem</i></span>
            <span class="kk-bar"><i style="width:${Math.max(2, s.tutar / katEnB * 100)}%"></i></span>
            <span class="kk-tutar num">${money(s.tutar)}<i>%${yuzde(s.tutar)}</i></span>
            <span class="kk-sag">${fark(s)}</span></button>`).join('')}
          ${KO.bilinmeyen > 0.005 ? `<div class="kk-satir bilinmeyen" title="Açılışta toplu girilen borç, bankadaki taksitler ya da banka farkı — hangi harcama olduğu girilmedi">
            <span class="kk-ad"><span class="kk-ikon">?</span>Kategorisi belli değil<i>açılış / bankadan</i></span>
            <span class="kk-bar"><i style="width:${Math.max(2, KO.bilinmeyen / katEnB * 100)}%"></i></span>
            <span class="kk-tutar num">${money(KO.bilinmeyen)}<i>%${yuzde(KO.bilinmeyen)}</i></span><span class="kk-sag"></span></div>` : ''}
        </div>` : '<div class="muted" style="padding:10px 4px;font-size:12.5px">Bu aralıkta harcama yok. Harcama girerken seçtiğin kategoriye göre burada toplanır.</div>'}
        <div class="ap-not"><span>Bir kategoriye tıkla → Hareketler'de yalnız o kategori görünür. Taksitler ekstreye düştüğü ay kadar sayılır.</span> <span class="link" data-katyonet>Kategorileri düzenle</span></div>`}

      <div class="sep"></div>
      ${bolumBas('hareket', 'Hareketler', tumIslem.length ? `${tumIslem.length} kayıt · son: ${esc(tumIslem[0].tur === 'odeme' ? 'Kart borcu ödemesi' : tumIslem[0].tur === 'yukleme' ? 'Karta para yükleme' : kartKayitAd(tumIslem[0]))} <b>${money(Math.abs(tumIslem[0].tutar))}</b>` : 'kayıt yok',
        kapali('hareket') ? `<button class="btn sm ghost" data-khadd="${c.id}">+ Harcama</button>` : `${katSecili ? `<button type="button" class="kk-cip" data-kkat2="${c.id}|${katSecili}" title="Kategori süzgecini kaldır">${esc(katAdi(katSecili))} ✕</button>` : ''}<div class="seg">${[['hepsi', 'Tümü'], ['harcama', 'Harcama'], ['taksit', 'Taksitli'], ['odeme', 'Ödeme · yükleme · çekim'], ['fark', 'Banka farkı']]
          .map(([k, t]) => `<button type="button" data-kfil="${c.id}|${k}" class="${filtre === k ? 'on' : ''}">${t}</button>`).join('')}</div>`)}
      ${kapali('hareket') ? '' : `${!tumIslem.length ? `<div class="empty" style="padding:22px"><p class="muted">Henüz kayıt yok. Harcamalarını, taksitlerini ve ödemelerini girdikçe borcun burada hesaplanır.${x.acilisli ? `<br>Açılış: ${ayEtiketi(x.bas)} ekstresinden kalan ${money(kSay(d.acilis.donemBorcu))}${kSay(d.acilis.kesimSonrasi) ? ` + kesim sonrası ${money(kSay(d.acilis.kesimSonrasi))}` : ''}.` : ''}</p>
          <button class="btn primary" data-khadd="${c.id}" style="margin-top:12px">+ Harcama</button></div>`
        : !liste.length ? '<div class="muted" style="padding:14px 4px;font-size:12.5px">Bu filtrede kayıt yok.</div>'
        : gruplar.map(g => `<div class="kh-ay"><span>${ayAdi(g.k)}</span><span class="num">${liste.filter(r => ayAnahtar(new Date(r.at || Date.now())) === g.k).length} kayıt</span></div>${g.l.map(r => kartKayitSatiri(c, r, x, { kisa: true })).join('')}`).join('')}
      ${liste.length > KISA_H ? `<button type="button" class="btn sm ghost kh-tum" data-ktum="${c.id}">${UI.kartTum[c.id] ? 'Daha az göster' : `Tümünü göster (${liste.length})`}</button>` : ''}`}
      ${x.acilisli && !kapali('hareket') ? `<div class="kesim-not">Açılış (${ayEtiketi(x.bas)} ekstresi): kalan dönem borcu ${money(kSay(d.acilis.donemBorcu))}${d.acilis.asgari != null ? ` · kalan asgari ${money(kSay(d.acilis.asgari))}` : ''}${kSay(d.acilis.kesimSonrasi) ? ` · kesim sonrası ${money(kSay(d.acilis.kesimSonrasi))}` : ''}${kSay(d.acilis.bakiye) ? ` · yüklü para ${money(kSay(d.acilis.bakiye))}` : ''} — ⚙︎ Ayarlar'dan düzenlenir.</div>` : ''}

      ${x.kalanDonem > 0.005 ? `
      <div class="sep"></div>
      ${bolumBas('senaryo', 'Ne kadar ödersen ne olur', `ödemezsen faiz <b>${money(x.gercek.faiz)}</b>`, `<span class="muted" style="font-weight:450">kalan dönem borcu ${money(x.kalanDonem)}</span>`)}
      ${kapali('senaryo') ? '' : `<div class="grid g3">
        ${[['Dönem borcunu kapat', x.kalanDonem, x.tamSenaryo, 'faiz işlemez'],
           ['Sadece kalan asgariyi öde', x.kalanAsgari, x.asgariSenaryo, x.asgariTamam ? 'asgari zaten ödendi' : 'gecikme faizinden kurtulursun'],
           ['Hiç ödeme yapmazsan', 0, x.gercek, 'şu anki durum']]
          .map(([t, pay, sc, ek]) => `<div class="item senaryo ${pay === 0 ? 'simdiki' : ''}">
            <div class="s-baslik">${t}</div><div class="num s-tutar">${money(pay)}</div><div class="s-ek">${ek}</div>
            <div class="sep" style="margin:2px 0"></div>
            <div class="s-satir"><span>Kalan dönem borcu</span><b class="num">${money(sc.kalan)}</b></div>
            <div class="s-satir"><span>İşleyecek faiz</span><b class="num" style="color:${sc.faiz > 0 ? 'var(--red)' : 'var(--green)'}">${money(sc.faiz)}</b></div>
            ${sc.gecikmeVar ? '<div class="s-not neg">⚠ asgarinin altı — gecikme faizi işler</div>' : ''}
            ${pay > 0.005 ? `<button class="btn sm ${pay === x.kalanDonem ? 'primary' : ''}" data-kpayt="${c.id}|${pay}" style="margin-top:6px">${money(pay)} öde</button>` : ''}
          </div>`).join('')}
      </div>
      <div class="oran-kutu">
        <div><span class="muted">Akdi faiz</span> <b>%${fmtNum(x.akdiPct, 2)}</b>${x.otomatikOran ? (x.kademeli ? ` <span class="muted">(${money(x.donemBorcu)} kademesi)</span>` : '') : ' <span class="muted">(elle)</span>'}</div>
        ${x.NA > 0 ? `<div><span class="muted">Nakit avans faizi</span> <b>%${fmtNum(x.nakitPct, 2)}</b> <span class="muted">→ karma %${fmtNum(x.karmaPct, 2)}</span></div>` : ''}
        <div><span class="muted">Gecikme faizi</span> <b>%${fmtNum(x.gecPct, 2)}</b> · <span class="muted">asgari oranı</span> <b>%${fmtNum(x.minPct, 0)}</b></div>
        <div><span class="muted">Vergi</span> <b>${x.kkdf ? `KKDF %${fmtNum(x.kkdf, 0)} + ` : ''}BSMV %${fmtNum(x.bsmv, 0)}</b> <span class="muted">→ faiz × ${fmtNum(x.vergiCarpan, 2)}</span></div>
      </div>`}` : ''}
    </div>`;
  }).join('')}${netVarlikKarti()}</div>`;

  /* ---- olaylar ---- */
  const kart = (id) => (D.cards || []).find(z => z.id === id);
  const yerinde = () => { const st = $('#view').scrollTop; render(); $('#view').scrollTop = st; };
  $('#add').onclick = () => kartSihirbaz();
  const kOn = $('#kOneri'); if (kOn) kOn.onclick = () => kartOneriPenceresi();
  const kEk = $('#kEkstre'); if (kEk) kEk.onclick = () => ekstreAktar();
  $$('[data-ksihir]', v).forEach(el => el.onclick = () => kartSihirbaz(kart(el.dataset.ksihir)));
  $$('[data-khadd]', v).forEach(el => el.onclick = () => kartIslemDuzenle(el.dataset.khadd));
  $$('[data-ktaksit]', v).forEach(el => el.onclick = () => kartTaksitSihirbaz(el.dataset.ktaksit));
  $$('[data-ktaksitm]', v).forEach(el => el.onclick = () => kartTaksitSihirbaz(el.dataset.ktaksitm, { tur: 'mevcut' }));
  $$('[data-kaylik]', v).forEach(el => el.onclick = () => kartTaksitAylik(el.dataset.kaylik));
  $$('.ko-menu-liste button', v).forEach(el => el.addEventListener('click', () => { const d = el.closest('details'); if (d) d.open = false; }));
  if (!globalThis.__koMenuKapat && typeof document !== 'undefined' && document.addEventListener) {
    globalThis.__koMenuKapat = true;
    document.addEventListener('click', (e) => { document.querySelectorAll('details.ko-menu[open]').forEach(d => { if (!d.contains(e.target)) d.open = false; }); });
  }
  $$('[data-kpay]', v).forEach(el => el.onclick = () => kartBorcOde(el.dataset.kpay));
  $$('[data-kpayt]', v).forEach(el => el.onclick = () => { const [id, t] = el.dataset.kpayt.split('|'); kartBorcOde(id, { tutar: Number(t) }); });
  $$('[data-kuygula]', v).forEach(el => el.onclick = () => {
    const c = kart(el.dataset.kuygula), x = kartMotor(c);
    kartBorcOde(c.id, { cikis: 'bakiye', tutar: yuvarla(Math.min(x.kartBakiye, x.kalanDonem > 0.005 ? x.kalanDonem : x.guncelBorc)) });
  });
  $$('[data-kload]', v).forEach(el => el.onclick = () => kartaYukle(el.dataset.kload));
  $$('[data-kcek]', v).forEach(el => el.onclick = () => kartParaCek(el.dataset.kcek));
  $$('[data-kbanka]', v).forEach(el => el.onclick = () => kartBankayla(el.dataset.kbanka));
  $$('[data-kayar]', v).forEach(el => el.onclick = () => kartAyarlari(kart(el.dataset.kayar)));
  $$('[data-kdel]', v).forEach(el => el.onclick = async () => {
    const c = kart(el.dataset.kdel);
    if (await confirmDel(`"${c.name}" kartı ve bütün kayıtları silinecek.`)) { D.cards = D.cards.filter(z => z.id !== c.id); touch(); toast('Silindi'); }
  });
  $$('[data-kfil]', v).forEach(el => el.onclick = () => { const [id, f] = el.dataset.kfil.split('|'); UI.kartFiltre[id] = f; yerinde(); });
  $$('[data-kkat]', v).forEach(el => el.onclick = () => { const k = el.dataset.kkat; G[k] = G[k] === 'kapali' ? 'acik' : 'kapali'; save(); yerinde(); });
  $$('[data-keo]', v).forEach(el => el.onclick = () => { const [id, k] = el.dataset.keo.split('|'); const o = UI.kartEO[id] = UI.kartEO[id] || {}; o[k] = !o[k]; yerinde(); });
  $$('[data-kkatmod]', v).forEach(el => el.onclick = () => { const [id, m] = el.dataset.kkatmod.split('|'); UI.kartKatMod[id] = m; yerinde(); });
  $$('[data-kkat2]', v).forEach(el => el.onclick = () => { const [id, k] = el.dataset.kkat2.split('|'); UI.kartKat[id] = UI.kartKat[id] === k ? null : k; UI.kartTum[id] = false; yerinde(); });
  $$('[data-ktaksittum]', v).forEach(el => el.onclick = () => { UI.kartTaksitTum[el.dataset.ktaksittum] = !UI.kartTaksitTum[el.dataset.ktaksittum]; yerinde(); });
  $$('[data-ktum]', v).forEach(el => el.onclick = () => { UI.kartTum[el.dataset.ktum] = !UI.kartTum[el.dataset.ktum]; yerinde(); });
  $$('[data-kbiten]', v).forEach(el => el.onclick = () => { UI.kartBiten[el.dataset.kbiten] = !UI.kartBiten[el.dataset.kbiten]; yerinde(); });
  $$('[data-kked]', v).forEach(el => el.onclick = () => { const [id, rid] = el.dataset.kked.split('|'); const c = kart(id); const r = c && kartKayitBul(c, rid); if (!r) return;
    if (r.tur === 'harcama' && kAdet(r) > 1 && !r.mutabakat) kartTaksitSihirbaz(id, {}, r); else kartIslemDuzenle(id, r); });
  $$('[data-kksil]', v).forEach(el => el.onclick = () => {
    const [id, rid] = el.dataset.kksil.split('|');
    const c = kart(id), r = c && kartKayitBul(c, rid);
    if (!r) return;
    if (r.tur === 'yukleme' && kartHamBakiye(c, r.id) < -0.005) {
      toast(`Bu yüklemenin ${money(-kartHamBakiye(c, r.id))} kısmı bir ödemede kullanıldı — önce o ödemeyi geri al`, 'err'); return;
    }
    const d = kartDefter(c);
    const grup = r.grup ? d.islemler.filter(z => z.grup === r.grup) : [r];
    const yerler = grup.map(z => [z, d.islemler.indexOf(z)]);
    grup.forEach(z => kartKayitSil(c, z.id));
    touch();
    const ad = r.tur === 'odeme' ? 'Ödeme' : r.tur === 'yukleme' ? 'Yükleme' : r.tur === 'cekim' || r.grup ? 'Para çekme' : kartKayitAd(r);
    const top = grup.reduce((a, z) => a + Math.abs(kSay(z.tutar)), 0);
    toastGeriAl(`${ad} ${['odeme', 'yukleme', 'cekim'].includes(r.tur) || r.grup ? 'geri alındı' : 'silindi'} (${money(top)})`, () => {
      for (const [z, i] of yerler) {
        d.islemler.splice(Math.max(0, Math.min(i, d.islemler.length)), 0, z);
        if (z.birikimId && z.dusulen) birikimOynat((D.savings || []).find(b => b.id === z.birikimId), -z.dusulen);
      }
      touch(); toast('Geri getirildi', 'ok');
    });
  });
}
