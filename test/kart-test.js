/* ============================================================
   Littera — kredi kartı testleri
   Beklenen değerler kodun çıktısından değil, kartın KURALLARINDAN yazıldı
   (README "Kredi kartı" bölümü / İş Bankası mantığı):
     • kesim gününden önceki işlem o ayın, kesim günü ve sonrası sıradaki ayın ekstresine
     • taksitin her parçası art arda ekstrelere, kuruş farkı son taksite
     • dönem borcu = önceki ekstreden kalan + bu ekstreye yazılanlar
     • asgari = dönem borcu × %20 (limit ≤ 100.000) / %40 (üstü); banka farklı derse sabit
     • ödeme önce asgariyi VE dönem borcunu birlikte düşürür, asgari bitince yalnız dönemden,
       dönem de bitince kesim sonrası harcamalardan (güncel borç)
     • toplam borç = güncel borç + gelecek taksitler − karttaki yüklü para
     • kullanılabilir = limit − toplam borç (yüklü para DÜŞÜLMEDEN — yükleme limiti
       artırmaz, yalnızca borç ödemesi artırır)
   Çalıştır:  node test/kart-test.js
   ============================================================ */
'use strict';
const { ortamKur, testci } = require('./ortam.js');
const o = ortamKur();
const T = testci('kredi kartı');
const yuvarlaT = (v) => Math.round(v * 100) / 100;

let say = 0;
function yeniKart(ek = {}) {
  return { id: 'k' + (++say), name: 'Test Kartı', bank: 'isbank', limit: 50000, statementDate: '2026-01-10', dueDate: '2026-01-20',
    defter: { v: 3, acilis: {}, islemler: [], asgariSabit: {} }, ...ek };
}
function kur(bugun, kartlar) {
  o.bugun(bugun);
  const d = o.calistir('JSON.parse(JSON.stringify(DEFAULT_DATA))');
  d.cards = kartlar;
  o.veri(d);
}
const ekle = (c, r) => { o.ctx.__c = c; o.ctx.__r = r; return o.calistir('kartKayitEkle(__c, __r)'); };
const at = (iso) => new Date(iso + 'T12:00:00').getTime();
const hesap = (c) => { o.ctx.__c = c; return o.calistir('kartMotor(__c)'); };
const fn = (ad, ...a) => { o.ctx.__a = a; return o.calistir(`${ad}(...__a)`); };

/* ---------- 1. ekstre ayı (kesim günü 10) ---------- */
{
  const c = yeniKart();
  kur('2026-11-18', [c]);
  T.esit('kesimden önce (5 Kas) → Kasım ekstresi', fn('harcamaEkstreAyi', c, at('2026-11-05')), '2026-11');
  T.esit('kesim günü (10 Kas) → Aralık ekstresi', fn('harcamaEkstreAyi', c, at('2026-11-10')), '2026-12');
  T.esit('kesimden sonra (12 Kas) → Aralık ekstresi', fn('harcamaEkstreAyi', c, at('2026-11-12')), '2026-12');
  T.esit('9 Kas → Kasım ekstresi', fn('harcamaEkstreAyi', c, at('2026-11-09')), '2026-11');
  T.esit('son ödeme: kesim 10 · ödeme günü 20 → aynı ay', fn('sonOdemeTarihi', c, '2026-11'), '2026-11-20');
  const c2 = yeniKart({ dueDate: '2026-01-05' });
  T.esit('ödeme günü kesimden önceyse → sonraki ay (5 Aralık Cumartesi → önceki iş günü)', fn('sonOdemeTarihi', c2, '2026-11'), '2026-12-04');
  T.esit('hafta içine denk gelen gün kaymaz', fn('sonOdemeTarihi', c2, '2026-12'), '2027-01-05');
  T.esit('resmî tatil (1 Ocak) → önceki iş günü (31 Aralık)', fn('sonOdemeTarihi', yeniKart({ statementDate: '2026-01-21', dueDate: '2026-01-01' }), '2026-12'), '2026-12-31');
  const c3 = yeniKart({ statementDate: '2026-01-31' });
  T.esit('kesim 31 → Şubat’ta ayın son günü', fn('kesimTarihiAy', c3, '2027-02'), '2027-02-28');
}

/* ---------- 2. dönem borcu, asgari, güncel/toplam borç, limit ---------- */
{
  const c = yeniKart();
  kur('2026-11-18', [c]);
  ekle(c, { tur: 'harcama', tutar: 1000, adet: 1, at: at('2026-11-05') });
  ekle(c, { tur: 'harcama', tutar: 2000, adet: 1, at: at('2026-11-12') });
  const x = hesap(c);
  T.esit('bu ekstre', x.cur, '2026-11');
  T.esit('dönem borcu', x.donemBorcu, 1000);
  T.esit('asgari (%20, limit 50.000)', x.donemAsgari, 200);
  T.esit('kalan asgari', x.kalanAsgari, 200);
  T.esit('kesim sonrası harcama', x.kesimSonrasi, 2000);
  T.esit('güncel borç', x.guncelBorc, 3000);
  T.esit('toplam borç', x.toplamBorc, 3000);
  T.esit('kullanılabilir limit', x.kullanilabilir, 47000);
  T.esit('son ödeme', x.sonOdeme, '2026-11-20');
}

/* ---------- 3. ödeme sırası: asgari + dönem birlikte → yalnız dönem → güncel borç ---------- */
{
  const c = yeniKart();
  kur('2026-11-18', [c]);
  ekle(c, { tur: 'harcama', tutar: 1000, adet: 1, at: at('2026-11-05') });
  ekle(c, { tur: 'harcama', tutar: 2000, adet: 1, at: at('2026-11-12') });
  ekle(c, { tur: 'odeme', tutar: 100, at: at('2026-11-15') });
  let x = hesap(c);
  T.esit('100 ödeme → kalan asgari', x.kalanAsgari, 100);
  T.esit('100 ödeme → kalan dönem', x.kalanDonem, 900);
  ekle(c, { tur: 'odeme', tutar: 150, at: at('2026-11-16') });
  x = hesap(c);
  T.esit('asgari bitti (fazlası dönemden)', x.kalanAsgari, 0);
  T.dogru('asgari tamam bayrağı', x.asgariTamam === true);
  T.esit('kalan dönem', x.kalanDonem, 750);
  ekle(c, { tur: 'odeme', tutar: 800, at: at('2026-11-17') });
  x = hesap(c);
  T.esit('dönem kapandı', x.kalanDonem, 0);
  T.esit('fazlası güncel borçtan düştü', x.guncelBorc, 1950);
  T.esit('toplam borç', x.toplamBorc, 1950);
  T.esit('kullanılabilir', x.kullanilabilir, 48050);
}

/* ---------- 4. taksit: art arda ekstreler, kuruş son taksitte ---------- */
{
  const c = yeniKart();
  kur('2026-11-18', [c]);
  ekle(c, { tur: 'harcama', tutar: 6000, adet: 6, at: at('2026-11-05') });
  let x = hesap(c);
  T.esit('ilk taksit bu ekstrede', x.donemBorcu, 1000);
  T.esit('gelecek taksitler', x.gelecekTaksit, 5000);
  T.esit('toplam borç = dönem + gelecek taksit', x.toplamBorc, 6000);
  T.esit('asgari yalnız bu ayın taksitinden', x.donemAsgari, 200);
  const ileri = x.ekstreler.filter(e => e.ay > '2026-11').map(e => e.ay + ':' + e.taksit).join(' ');
  T.esit('Ara–Nis her ay 1.000', ileri, '2026-12:1000 2027-01:1000 2027-02:1000 2027-03:1000 2027-04:1000');
  const c2 = yeniKart();
  kur('2026-11-18', [c2]);
  ekle(c2, { tur: 'harcama', tutar: 1000, adet: 3, at: at('2026-11-05') });
  x = hesap(c2);
  const parcalar = x.ekstreler.map(e => e.taksit).filter(t => t > 0);
  T.esit('3 taksit: 333,33 + 333,33 + 333,34', parcalar.join(' '), '333.33 333.33 333.34');
  T.esit('taksit toplamı birebir korunur', parcalar.reduce((a, b) => a + b, 0), 1000);
  // eski taksitli alışveriş: alış tarihini yazmak yeter, kaçıncı taksitte olduğu kendiliğinden çıkar
  const c3 = yeniKart();
  kur('2026-11-18', [c3]);
  const r = ekle(c3, { tur: 'harcama', tutar: 1200, adet: 12, at: at('2026-08-05') });
  const d = fn('kartTaksitDurum', c3, r, '2026-11');
  T.esit('Ağustos alışverişi Kasım’da 4. taksitte', d.yazilan, 4);
  T.esit('kalan taksit adedi', d.kalanAdet, 8);
}

/* ---------- 5. asgari oranı: limit > 100.000 → %40; banka farklı derse sabit ---------- */
{
  const c = yeniKart({ limit: 150000 });
  kur('2026-11-18', [c]);
  ekle(c, { tur: 'harcama', tutar: 10000, adet: 1, at: at('2026-11-05') });
  T.esit('limit 150.000 → asgari %40', hesap(c).donemAsgari, 4000);
  const c2 = yeniKart({ limit: 100000 });
  kur('2026-11-18', [c2]);
  ekle(c2, { tur: 'harcama', tutar: 10000, adet: 1, at: at('2026-11-05') });
  T.esit('limit tam 100.000 → %20', hesap(c2).donemAsgari, 2000);
  c2.defter.asgariSabit['2026-11'] = 2500;
  T.esit('bankanın asgarisi sabitlenince o kullanılır', hesap(c2).donemAsgari, 2500);
}

/* ---------- 6. ödenmeyen ekstre devreder ---------- */
{
  const c = yeniKart();
  kur('2026-11-18', [c]);
  ekle(c, { tur: 'harcama', tutar: 1000, adet: 1, at: at('2026-10-05') });   // Ekim ekstresi, ödenmedi
  ekle(c, { tur: 'harcama', tutar: 500, adet: 1, at: at('2026-11-01') });    // Kasım ekstresi
  const x = hesap(c);
  T.esit('devreden', x.E.devreden, 1000);
  T.dogru('ödenmeyen Ekim borcuna faiz kesimde eklendi', x.E.otoFaiz > 0 && x.E.kalemler.some(p => p.otoFaiz));
  T.esit('dönem borcu = devreden + yeni + faiz', x.donemBorcu, yuvarlaT(1500 + x.E.otoFaiz));
  /* bankayla karşılaştırılmış ya da faizi elle girilmiş ekstrede faiz bir daha eklenmez */
  ekle(c, { tur: 'faiz', tutar: 30, at: at('2026-11-06'), baslik: 'Bankanın faizi' });
  const xf = hesap(c);
  T.esit('elle faiz girilince otomatik faiz yok', xf.E.otoFaiz, 0);
  T.esit('dönem borcu = devreden + yeni + elle faiz', xf.donemBorcu, 1530);
  T.dogru('devir uyarısı var', x.uyarilar.some(u => /devretti/.test(u)));
}

/* ---------- 7. iade ve karta yüklenen para ---------- */
{
  const c = yeniKart();
  kur('2026-11-18', [c]);
  ekle(c, { tur: 'harcama', tutar: 2000, adet: 1, at: at('2026-11-05') });
  ekle(c, { tur: 'iade', tutar: 300, at: at('2026-11-06') });
  let x = hesap(c);
  T.esit('iade ekstreden düşer', x.donemBorcu, 1700);
  ekle(c, { tur: 'yukleme', tutar: 500, at: at('2026-11-14') });
  x = hesap(c);
  T.esit('yüklü para', x.kartBakiye, 500);
  T.esit('yükleme asgariyi kendiliğinden düşürmez', x.kalanAsgari, 340);
  T.esit('toplam borçtan düşülür', x.toplamBorc, 1200);
  T.esit('yükleme limiti artırmaz', x.kullanilabilir, 48300);
  ekle(c, { tur: 'odeme', tutar: 500, at: at('2026-11-15'), cikis: 'bakiye' });   // "Borca uygula"
  x = hesap(c);
  T.esit('borca uygulanınca bakiye biter', x.kartBakiye, 0);
  T.esit('asgari kapandı', x.kalanAsgari, 0);
  T.esit('dönem 1.200 kaldı', x.kalanDonem, 1200);
  T.esit('toplam borç değişmez', x.toplamBorc, 1200);
  T.esit('borç ödenince limit açılır', x.kullanilabilir, 48800);
}

/* ---------- 7b. borçsuz karta yükleme: limit 50.000 → 55.000 olmaz ---------- */
{
  const c = yeniKart();
  kur('2026-11-18', [c]);
  ekle(c, { tur: 'yukleme', tutar: 5000, at: at('2026-11-14') });
  let x = hesap(c);
  T.esit('yüklü para 5.000', x.kartBakiye, 5000);
  T.esit('kullanılabilir 50.000 kalır', x.kullanilabilir, 50000);
  ekle(c, { tur: 'harcama', tutar: 3000, adet: 1, at: at('2026-11-15') });
  x = hesap(c);
  T.esit('harcama limitten düşer (yüklü para limiti büyütmez)', x.kullanilabilir, 47000);
  ekle(c, { tur: 'odeme', tutar: 3000, at: at('2026-11-16'), cikis: 'bakiye' });   // yüklü parayla borç ödendi
  x = hesap(c);
  T.esit('ödeyince limit geri açılır', x.kullanilabilir, 50000);
  T.esit('kalan yüklü para 2.000', x.kartBakiye, 2000);
  ekle(c, { tur: 'odeme', tutar: 1000, at: at('2026-11-17') });   // dışarıdan borçsuz karta ödeme
  x = hesap(c);
  T.esit('limit hiçbir zaman limitin üstüne çıkmaz', x.kullanilabilir, 50000);
}

/* ---------- 8. kesim günü geçince yeni ekstre ---------- */
{
  const c = yeniKart();
  kur('2026-12-09', [c]);
  ekle(c, { tur: 'harcama', tutar: 1000, adet: 1, at: at('2026-11-05') });
  ekle(c, { tur: 'harcama', tutar: 2000, adet: 1, at: at('2026-11-12') });
  let x = hesap(c);
  T.esit('9 Aralık: hâlâ Kasım ekstresi', x.cur, '2026-11');
  o.bugun('2026-12-10');
  x = hesap(c);
  T.esit('10 Aralık: Aralık ekstresi kesildi', x.cur, '2026-12');
  T.dogru('yeni ekstreye ödenmeyen borcun faizi eklendi', x.E.otoFaiz > 0);
  T.esit('ödenmeyen Kasım devretti + Aralık harcaması + faiz', x.donemBorcu, yuvarlaT(3000 + x.E.otoFaiz));
}

/* ---------- 8b. yıl dönümü: Aralık 2026'dan ödenmeyen borç faiziyle Ocak 2027'ye geçer ---------- */
{
  const c = yeniKart({ statementDate: '2026-01-05', dueDate: '2026-01-14', limit: 150000,
    defter: { v: 3, baslangicAy: '2026-12', acilis: { donemBorcu: 48000, asgari: 9600 }, islemler: [], asgariSabit: {} } });
  kur('2026-12-05', [c]);
  let x = hesap(c);
  const p = fn('kartAyPlan', c, x, 1)[0];
  T.esit('5 Aralık: sıradaki hesap özeti Ocak 2027', p.ay, '2027-01');
  T.dogru('son gün gelmeden ödenmemiş borç faiziyle Ocak\'a dahil', p.devir > 48000 && p.devirTahmin);
  T.esit('Ocak hesap özeti = kalan + faiz', p.donem, yuvarlaT(48000 + x.gercek.faiz));
  const faiz = x.gercek.faiz;
  o.bugun('2027-01-06');
  x = hesap(c);
  T.esit('6 Ocak: Ocak 2027 ekstresi kesildi', x.cur, '2027-01');
  T.esit('Ocak ekstresi = Aralık\'tan kalan + faizi', x.donemBorcu, yuvarlaT(48000 + faiz));
  T.dogru('uyarıda faiz de yazıyor', x.uyarilar.some(u => /faizi/.test(u)));
}

/* ---------- 8c. mevzuat: 1 Aralık 2026 faiz oranları, 21 Kasım 2026 asgari oranları ---------- */
{
  const c = yeniKart();
  kur('2026-12-07', [c]);
  const f = (borc, iso) => fn('kartFaizOranlari', c, borc, iso);
  T.esit('30.000 altı akdi %3,08', f(29999, '2026-12-14').akdi, 3.08);
  T.esit('30.000–180.000 akdi %3,58', f(30000, '2026-12-14').akdi, 3.58);
  T.esit('180.000 üstü akdi %4,08', f(180000, '2026-12-14').akdi, 4.08);
  T.esit('gecikme = akdi + %0,30', Math.round(f(50000, '2026-12-14').gecikme * 100) / 100, 3.88);
  T.esit('nakit avans akdi %4,08', f(10000, '2026-12-14').nakit, 4.08);
  T.esit('nakit avans gecikme %4,38', f(10000, '2026-12-14').nakitGecikme, 4.38);
  T.esit('1 Aralık öncesi eski oran (%3,25)', f(10000, '2026-11-20').akdi, 3.25);
  T.esit('elle girilen oran öncelikli', fn('kartFaizOranlari', yeniKart({ akdiRate: 2.5 }), 10000, '2026-12-14').akdi, 2.5);
  const a = (limit, ay, ek = {}) => Math.round(fn('asgariOrani', yeniKart({ limit, ...ek }), ay) * 100);
  T.esit('limit 100.000 → %20', a(100000, '2026-12'), 20);
  T.esit('limit 150.000 → %30', a(150000, '2026-12'), 30);
  T.esit('limit 200.000 → %30', a(200000, '2026-12'), 30);
  T.esit('limit 250.000 → %40', a(250000, '2026-12'), 40);
  T.esit('21 Kasım öncesi kesilen ekstre: 150.000 → %40 (eski kural)', a(150000, '2026-11'), 40);
  T.esit('müşteri limiti girilirse o kullanılır (kart 50.000, müşteri 150.000 → %30)', a(50000, '2026-12', { musteriLimiti: 150000 }), 30);
}

/* ---------- 8d. 1 Ocak 2027 kademe sınırları (Tebliğ 2026/14) ---------- */
{
  const c = yeniKart();
  kur('2027-01-07', [c]);
  for (const bank of ['isbank', 'tcmb']) {
    const f = (borc, iso) => fn('kartFaizOranlari', { ...c, bank }, borc, iso);
    T.esit(bank + ': 39.999 → %3,08', f(39999, '2027-01-14').akdi, 3.08);
    T.esit(bank + ': 40.000 → %3,58', f(40000, '2027-01-14').akdi, 3.58);
    T.esit(bank + ': 199.999 → %3,58', f(199999, '2027-01-14').akdi, 3.58);
    T.esit(bank + ': 200.001 → %4,08', f(200001, '2027-01-14').akdi, 4.08);
    T.esit(bank + ': gecikme %3,88', f(50000, '2027-01-14').gecikme, 3.88);
    T.esit(bank + ': 31 Aralık son ödemede eski sınır (35.000 → %3,58)', f(35000, '2026-12-31').akdi, 3.58);
  }
}

/* ---------- 8e. Paraf Esnaf: tek oran, KKDF yok, asgari %20, 5 gün ---------- */
{
  const esnaf = (ek = {}) => yeniKart({ bank: 'parafesnaf', limit: 300000, statementDate: '2026-01-10', dueDate: '', ...ek });
  const c = esnaf({ defter: { v: 3, baslangicAy: '2026-12', acilis: { donemBorcu: 100000 }, islemler: [], asgariSabit: {} } });
  kur('2026-12-12', [c]);
  for (const borc of [1000, 100000, 500000]) {
    const f = fn('kartFaizOranlari', c, borc, '2026-12-15');
    T.esit(`${borc}: akdi %4,08`, f.akdi, 4.08); T.esit(`${borc}: gecikme %4,38`, f.gecikme, 4.38);
    T.esit(`${borc}: nakit %4,08`, f.nakit, 4.08); T.esit(`${borc}: nakit gecikme %4,38`, f.nakitGecikme, 4.38);
  }
  for (const limit of [50000, 150000, 300000]) T.esit(`limit ${limit}: asgari %20`, fn('asgariOrani', esnaf({ limit }), '2026-12') * 100, 20);
  T.esit('son ödeme kesimden 5 gün sonra', fn('sonOdemeTarihi', c, '2026-12'), '2026-12-15');
  T.esit('elle yazılan son ödeme günü geçerli', fn('sonOdemeTarihi', esnaf({ dueDate: '2026-01-18' }), '2026-12'), '2026-12-18');
  const x = hesap(c);
  T.esit('asgari = 20.000', x.kalanAsgari, 20000);
  T.esit('asgari ödenirse faiz = 80.000 × %4,08 × 1,05', x.asgariSenaryo.faiz, 80000 * 0.0408 * 1.05);
  T.esit('hiç ödenmezse = (20.000 × %4,38 + 80.000 × %4,08) × 1,05', x.gercek.faiz, (20000 * 0.0438 + 80000 * 0.0408) * 1.05);
  /* yanındaki bireysel kartın vergisi değişmez */
  const b = yeniKart({ defter: { v: 3, baslangicAy: '2026-12', acilis: { donemBorcu: 10000 }, islemler: [], asgariSabit: {} } });
  kur('2026-12-12', [c, b]);
  T.esit('bireysel kart hâlâ × 1,30', hesap(b).asgariSenaryo.faiz, 8000 * 0.0308 * 1.30);
}

/* ---------- 9. değişmezler: rastgele 300 kart ---------- */
{
  let tohum = 7; const r = () => (tohum = (tohum * 16807) % 2147483647) / 2147483647;
  const gunler = ['2026-08-03', '2026-09-14', '2026-10-09', '2026-10-10', '2026-10-28', '2026-11-02', '2026-11-11', '2026-11-16'];
  let bozuk = 0;
  for (let n = 0; n < 300; n++) {
    const c = yeniKart({ limit: [20000, 50000, 100000, 150000][Math.floor(r() * 4)] });
    kur('2026-11-18', [c]);
    const toplamHarcama = [];
    for (let i = 0; i < 1 + r() * 8; i++) {
      const tur = r() < 0.7 ? 'harcama' : r() < 0.5 ? 'odeme' : r() < 0.5 ? 'iade' : 'yukleme';
      const tutar = Math.round(r() * 500000) / 100;
      const adet = tur === 'harcama' ? [1, 1, 2, 3, 6, 9, 12][Math.floor(r() * 7)] : 1;
      ekle(c, { tur, tutar, adet, at: at(gunler[Math.floor(r() * gunler.length)]) });
      if (tur === 'harcama') toplamHarcama.push(tutar);
    }
    const x = hesap(c);
    const sorun = [];
    const yazilan = x.ekstreler.reduce((a, e) => a + e.kalemler.filter(k => k.tur === 'harcama').reduce((b, k) => b + k.tutar, 0), 0);
    if (Math.abs(yazilan - toplamHarcama.reduce((a, b) => a + b, 0)) > 0.011) sorun.push('taksit parçaları toplamı tutmuyor');
    if (x.kalanAsgari > x.kalanDonem + 0.011) sorun.push('kalan asgari dönem borcundan büyük');
    if (x.donemAsgari > Math.max(0, x.donemBorcu) + 0.011) sorun.push('asgari dönem borcundan büyük');
    if (Math.abs(x.kullanilabilir - Math.max(0, x.L - Math.max(0, x.toplamBanka))) > 0.011) sorun.push('kullanılabilir ≠ limit − borç (yüklü para hariç)');
    if (x.kullanilabilir > x.L + 0.011) sorun.push('kullanılabilir limiti aştı');
    if (Math.abs(x.toplamBorc - Math.max(0, x.guncelBorc + x.gelecekTaksit + x.ileriTek + x.girilmemisTaksit - x.kartBakiye)) > 0.011) sorun.push('toplam borç parçaları tutmuyor');
    for (const e of x.ekstreler) if (e.kesildi && e.kalan > 0.005 && e.kalanAsgari > e.asgari + 0.011) sorun.push('ekstre kalan asgarisi asgariden büyük');
    // ek bir ödeme hiçbir zaman borcu artırmaz
    const once = x;
    ekle(c, { tur: 'odeme', tutar: 250, at: at('2026-11-17') });
    const sonra = hesap(c);
    if (sonra.kalanDonem > once.kalanDonem + 0.011 || sonra.kalanAsgari > once.kalanAsgari + 0.011 || sonra.toplamBorc > once.toplamBorc + 0.011) sorun.push('ödeme borcu artırdı');
    if (Math.abs((once.toplamBorc - sonra.toplamBorc) - Math.min(250, once.toplamBorc + 0)) > 0.011 && once.alacakBakiye < 0.005 && once.toplamBorc >= 250) sorun.push('250 ödeme toplam borcu 250 düşürmedi');
    if (sorun.length) { bozuk++; if (bozuk <= 3) console.log('  örnek', n, sorun.join(', ')); }
  }
  T.esit('rastgele 300 kartta değişmez bozulması', bozuk, 0);
}

process.exit(T.bitir() ? 1 : 0);
