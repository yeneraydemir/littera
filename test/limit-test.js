/* ============================================================
   Littera — kart limiti ve kartı eklemeden önce alınmış taksitler
   Kurallar:
     • kullanılabilir limitten fazla harcama girilemez: 1 ₺ kaldıysa 2 ₺'lik harcama olmaz, tam 1 ₺ olur
     • taksitli alışverişin tamamı limitten düşer; düzenlemede kaydın eski hali sayılmaz
     • limiti girilmemiş kartta sınır yok
     • kartı eklemeden önce alınmış (bankada zaten olan) taksit toplam borcu ve limiti DEĞİŞTİRMEZ;
       "girilmemiş taksit"ten fazlası sıradaki ekstreden düşülür, kayıt silinince geri gelir
     • borç paneli: parçaların toplamı = toplam borç; kesimde eklenecek taksitler ayrı görünür
     • sıradaki hesap özeti: tek çekim / avans / taksit / devreden / faiz parçaları = hesap özeti; asgari katkıları = asgari
   Çalıştır:  node test/limit-test.js
   ============================================================ */
'use strict';
const { ortamKur, testci } = require('./ortam.js');
const o = ortamKur();
const T = testci('kart limiti ve mevcut taksitler');
const at = (iso) => new Date(iso + 'T12:00:00').getTime();
const yuvarlaT = (v) => Math.round(v * 100) / 100;

o.bugun('2026-11-18');   // kesim her ayın 10'u → son kesilen Kasım, sıradaki Aralık
const d = o.calistir('JSON.parse(JSON.stringify(DEFAULT_DATA))');
const bos = () => ({ v: 3, acilis: {}, islemler: [], asgariSabit: {} });
d.cards = [
  { id: 'k1', name: 'Limitli', bank: 'isbank', limit: 10000, statementDate: '2026-01-10', dueDate: '2026-01-20', defter: bos() },
  { id: 'k2', name: 'Limitsiz', bank: 'isbank', limit: null, statementDate: '2026-01-10', dueDate: '2026-01-20', defter: bos() }
];
o.veri(d);
const js = (k) => o.calistir(k);
const K = (id) => `D.cards.find(c => c.id === ${JSON.stringify(id)})`;
const asim = (id, kayit, haric) => js(`kartLimitAsimi(${K(id)}, [${JSON.stringify(kayit)}]${haric ? ', ' + JSON.stringify(haric) : ''})`);

/* ---------- 1. limit sınırı ---------- */
const h1 = js(`kartKayitEkle(${K('k1')}, { tur: 'harcama', tutar: 9999, adet: 1, at: ${at('2026-11-15')} })`);
T.esit('9.999 harcandı → 1 ₺ kaldı', js(`kartMotor(${K('k1')}).kullanilabilir`), 1);
const a2 = asim('k1', { tur: 'harcama', tutar: 2, adet: 1 });
T.dogru('2 ₺ harcama girilemez', !!a2);
T.esit('mesajdaki kullanılabilir limit 1 ₺', a2 && a2.kullanilabilir, 1);
T.esit('mesajdaki işlem 2 ₺', a2 && a2.artis, 2);
T.dogru('tam 1 ₺ girilebilir', asim('k1', { tur: 'harcama', tutar: 1, adet: 1 }) === null);
T.dogru('3 taksitli 3 ₺ girilemez (taksitin tamamı limitten düşer)', !!asim('k1', { tur: 'harcama', tutar: 3, adet: 3 }));
T.dogru('nakit avans da limiti aşamaz', !!asim('k1', { tur: 'avans', tutar: 5 }));
T.dogru('düzenleme: 9.999 → 10.000 olur (eski hali sayılmaz)', asim('k1', { tur: 'harcama', tutar: 10000, adet: 1 }, h1.id) === null);
const ad = asim('k1', { tur: 'harcama', tutar: 10001, adet: 1 }, h1.id);
T.dogru('düzenleme: 10.001 olmaz', !!ad);
T.esit('düzenlemede kullanılabilir = kaydın eski hali hariç (10.000)', ad && ad.kullanilabilir, 10000);
T.dogru('tutarı düşürmek her zaman olur', asim('k1', { tur: 'harcama', tutar: 500, adet: 1 }, h1.id) === null);
T.dogru('limiti girilmemiş kartta sınır yok', asim('k2', { tur: 'harcama', tutar: 1e7, adet: 1 }) === null);
T.dogru('Cüzdan: kartla ödenen 2 ₺ girilemez', !!js(`nakitKartLimit({ etki: 'kart:k1', tutar: 2 }, null)`));
T.dogru('Cüzdan: limiti etkilemeyen kayıt serbest', js(`nakitKartLimit({ etki: 'yok', tutar: 99999 }, null)`) === null);
/* karta yüklenen para limiti artırmaz → limit yine 1 ₺ */
js(`kartYuklemeEkle(${K('k1')}, { tutar: 5000, at: ${at('2026-11-16')} })`);
T.dogru('karta para yüklemek limiti açmaz — 2 ₺ yine girilemez', !!asim('k1', { tur: 'harcama', tutar: 2, adet: 1 }));
/* borç ödenince limit açılır */
js(`kartKayitEkle(${K('k1')}, { tur: 'odeme', tutar: 1000, at: ${at('2026-11-17')}, cikis: '' })`);
T.dogru('borç ödenince limit açılır — 2 ₺ girilir', asim('k1', { tur: 'harcama', tutar: 2, adet: 1 }) === null);

/* ---------- 2. kartı eklemeden önce alınmış taksit ---------- */
{
  /* açılış: ekstreden kalan 5.000 + kesimden sonra 3.000 (banka taksiti buraya katmış) + girilmemiş taksit 1.000 */
  js(`D.cards.push({ id: 'k3', name: 'Açılışlı', bank: 'isbank', limit: 50000, statementDate: '2026-01-10', dueDate: '2026-01-20',
    defter: { v: 3, baslangicAy: '2026-11', acilis: { donemBorcu: 5000, kesimSonrasi: 3000, asgari: 1000 }, islemler: [], asgariSabit: {},
      taksitAcik: { tutar: 1000, ay: '2026-11', at: ${at('2026-11-01')} } } })`);
  const x0 = js(`kartMotor(${K('k3')})`);
  T.esit('başlangıç toplam borç 9.000', x0.toplamBanka, 9000);
  /* 6 × 500 taksit, Eylül'de başlamış → Ara, Oca, Şub kaldı (1.500) — girilmemiş taksitten 500 fazla */
  const rec = { tur: 'harcama', tutar: 3000, adet: 6, at: at('2026-08-20'), ekstreAy: '2026-09', mevcutTaksit: true, baslik: 'Telefon' };
  const k = js(`kartMevcutTaksitHazirla(${K('k3')}, ${JSON.stringify(rec)})`);
  T.esit('fazla kısım (1.500 − 1.000)', k.borctaVar, 500);
  T.esit('fazla kısım sıradaki ekstreden düşülür', k.borctaAy, '2026-12');
  T.dogru('mevcut taksit limite takılmaz', js(`kartLimitAsimi(${K('k3')}, [${JSON.stringify(k)}])`) === null);
  const eklenen = js(`kartKayitEkle(${K('k3')}, ${JSON.stringify(k)})`);
  const x1 = js(`kartMotor(${K('k3')})`);
  T.esit('toplam borç değişmez', x1.toplamBanka, x0.toplamBanka);
  T.esit('kullanılabilir limit değişmez', x1.kullanilabilir, x0.kullanilabilir);
  T.esit('girilmemiş taksit biter', x1.girilmemisTaksit, 0);
  T.esit('Aralık kesiminde eklenecek taksit 500', x1.siraTaksit, 500);
  T.esit('kesimden sonraki harcamalar 3.000 → 2.500 (iki kez sayılmaz)', x1.kesimSonrasi, 2500);
  const p = js(`kartBorcParcalari(kartMotor(${K('k3')}))`);
  T.esit('panel parçalarının toplamı = toplam borç', p.reduce((a, z) => a + z.tutar, 0), x1.toplamBanka);
  T.esit('panel: kesimde eklenecek taksitler', p.find(z => z.k === 'siraTaksit').tutar, 500);
  T.esit('panel: sonraki aylardaki taksitler (Oca + Şub)', p.find(z => z.k === 'sonraki').tutar, 1000);
  const grupTop = (g) => p.filter(z => z.grup === g).reduce((a, z) => a + z.tutar, 0);
  T.esit('nakit borç = ekstreden kalan 5.000 + kesim sonrası 2.500', grupTop('nakit'), 7500);
  T.esit('taksit borcu = 3 × 500', grupTop('taksit'), 1500);
  const tk = js(`kartTaksitTakvimi(kartMotor(${K('k3')}))`);
  T.esit('taksit takvimi 3 ay (Ara, Oca, Şub)', tk.map(t => t.ay).join(','), '2026-12,2027-01,2027-02');
  T.esit('her ay 500 taksit', tk.map(t => t.taksit).join(','), '500,500,500');
  T.esit('sonra kalan taksit borcu azalır', tk.map(t => t.kalanSonra).join(','), '1000,500,0');
  T.dogru('Telefon Şubat ekstresiyle biter', tk[2].biten.length === 1 && tk[2].biten[0].ad === 'Telefon' && !tk[0].biten.length && !tk[1].biten.length);
  js(`kartKayitSil(${K('k3')}, ${JSON.stringify(eklenen.id)})`);
  T.esit('kayıt silinince borç ilk haline döner', js(`kartMotor(${K('k3')}).toplamBanka`), 9000);
  /* girilmemiş taksit hiç yoksa: kalanın tamamı başka kalemde sayılmış demektir */
  js(`${K('k3')}.defter.taksitAcik = null`);
  const k2 = js(`kartMevcutTaksitHazirla(${K('k3')}, ${JSON.stringify(rec)})`);
  T.esit('girilmemiş taksit yoksa kalanın tamamı (1.500) düşülür', k2.borctaVar, 1500);
  js(`kartKayitEkle(${K('k3')}, ${JSON.stringify(k2)})`);
  T.esit('yine toplam borç değişmez', js(`kartMotor(${K('k3')}).toplamBanka`), js(`kartMotor(${K('k3')}, { haric: D.cards.find(c => c.id === 'k3').defter.islemler[0].id }).toplamBanka`));
  /* yeni (kartı ekledikten sonra alınan) taksit borca eklenir */
  const yeni = js(`kartMevcutTaksitHazirla(${K('k3')}, { tur: 'harcama', tutar: 1200, adet: 3, mevcutTaksit: false, at: Date.now(), ekstreAy: '2026-12' })`);
  T.dogru('yeni taksitte düşülen kısım olmaz', yeni.borctaVar === undefined);
}

/* ---------- 3. kart ekranı hatasız çiziliyor ---------- */
T.dogru('kart ekranı hatasız çiziliyor', (() => { try { js(`vKart({ set innerHTML(v) { this.h = v; }, querySelectorAll: () => [], querySelector: () => null })`); return true; } catch (e) { console.log(e); return false; } })());
const h = js(`(() => { const v = { set innerHTML(x) { this.h = x; }, querySelectorAll: () => [], querySelector: () => null }; vKart(v); return v.h; })()`);
T.dogru('panelde kesimde eklenecek taksitler satırı var', /kesiminde eklenecek/.test(h));
T.dogru('panelde nakit borç ve taksit borcu ayrı', /Nakit borç/.test(h) && /Taksit borcu/.test(h));
T.dogru('panelde limit uyarısı var (1 ₺ kalan kart)', /harcayabilirsin|limiti aşan harcama girilemez/.test(h));

/* ---------- 4. sıradaki hesap özeti dökümü ---------- */
{
  /* Kasım ekstresinden 5.000 kaldı; kesimden sonra: açılış 3.000 + girilen 1.000 tek çekim + 500 avans + 50 faiz kaydı + 200 banka farkı;
     Aralık'tan başlayan 3 × 600 taksit */
  js(`D.cards.push({ id: 'k4', name: 'Dökümlü', bank: 'isbank', limit: 100000, statementDate: '2026-01-10', dueDate: '2026-01-20',
    defter: { v: 3, baslangicAy: '2026-11', acilis: { donemBorcu: 5000, kesimSonrasi: 3000, asgari: 1000 }, islemler: [], asgariSabit: {} } })`);
  js(`kartKayitEkle(${K('k4')}, { tur: 'harcama', tutar: 1000, adet: 1, at: ${at('2026-11-12')}, baslik: 'Market' })`);
  js(`kartKayitEkle(${K('k4')}, { tur: 'harcama', tutar: 1800, adet: 3, at: ${at('2026-11-13')}, baslik: 'Buzdolabı' })`);
  js(`kartKayitEkle(${K('k4')}, { tur: 'avans', tutar: 500, at: ${at('2026-11-14')} })`);
  js(`kartKayitEkle(${K('k4')}, { tur: 'faiz', tutar: 50, at: ${at('2026-11-14')}, baslik: 'Kart ücreti' })`);
  js(`kartKayitEkle(${K('k4')}, { tur: 'duzeltme', tutar: 200, adet: 1, at: ${at('2026-11-15')}, mutabakat: true, baslik: 'Kayıtlarda olmayan harcama (kesim sonrası)' })`);
  const S = js(`kartSiradakiDokum(${K('k4')}, kartMotor(${K('k4')}))`);
  const g = (k) => S.gruplar.find(z => z.k === k);
  const alt = (k) => g('nakit').alt.find(z => z.k === k);
  T.esit('döküm Aralık hesap özeti için', S.ay, '2026-12');
  T.esit('tek çekim = 1.000 + 3.000 + 200', g('nakit').tutar, 4200);
  T.esit('girdiğin harcamalar 1.000', alt('girilen').tutar, 1000);
  T.esit('kartı eklerken girilen 3.000', alt('acilis').tutar, 3000);
  T.esit('bankayla karşılaştırınca eklenen 200', alt('fark').tutar, 200);
  T.esit('nakit avans 500', g('avans').tutar, 500);
  T.esit('taksit 600', g('taksit').tutar, 600);
  const fz = S.bekleyen ? S.bekleyen.faiz : 0;
  T.dogru('faiz satırında kart ücreti kaydı (50) ve ödenmeyen borcun faizi var', fz > 0 && yuvarlaT(g('faiz').tutar) === yuvarlaT(50 + fz));
  T.esit('son gün gelmeden de ödenmemiş 5.000 şimdilik dahil', g('devir').tutar, 5000);
  T.dogru('ödenmeyen 5.000 için açıklama var', S.bekleyen && S.bekleyen.tutar === 5000);
  T.esit('parçaların toplamı = hesap özeti', yuvarlaT(S.gruplar.reduce((a, z) => a + z.tutar, 0)), S.donem);
  T.esit('hesap özeti = 5.350 + ödenmemiş 5.000 + faizi', S.donem, yuvarlaT(10350 + fz));
  T.esit('asgari = hesap özetinin %20\'si', S.asgari, yuvarlaT(S.donem * 0.2));
  /* bu ayın borcu ödenince devir ve faizi kalkar */
  js(`kartKayitEkle(${K('k4')}, { tur: 'odeme', tutar: 5000, at: Date.now() })`);
  const S0 = js(`kartSiradakiDokum(${K('k4')}, kartMotor(${K('k4')}))`);
  T.esit('ödeyince sıradaki hesap özeti 5.350\'ye iner', S0.donem, 5350);
  T.dogru('ödeyince açıklama da kalkar', !S0.bekleyen);
  js(`(() => { const c = ${K('k4')}; c.defter.islemler = c.defter.islemler.filter(r => r.tur !== 'odeme'); })()`);
  T.esit('asgari katkıları toplamı = asgari', yuvarlaT(S.gruplar.reduce((a, z) => a + z.asgari, 0)), S.asgari);
  const h4 = js(`(() => { const v = { set innerHTML(x) { this.h = x; }, querySelectorAll: () => [], querySelector: () => null }; vKart(v); return v.h; })()`);
  T.dogru('kart ekranında sıradaki hesap özeti bölümü var', /Sıradaki hesap özeti/.test(h4) && /Asgariye/.test(h4));
  /* üstteki bölümler de alttakiler gibi küçültülebilir */
  const ciz = () => js(`(() => { const v = { set innerHTML(x) { this.h = x; }, querySelectorAll: () => [], querySelector: () => null }; vKart(v); return v.h; })()`);
  T.dogru('dört üst bölümün başlığı var', ['data-kkat="ozet"', 'data-kkat="siradaki"', 'data-kkat="borc"', 'data-kkat="takvim"'].every(k => h4.includes(k)));
  js(`D.settings.kartGorunum = { ozet: 'kapali', siradaki: 'kapali', borc: 'kapali', takvim: 'kapali' }`);
  const hk = ciz();
  T.dogru('küçültülünce içerikleri çizilmez', !/class="ko-ozet"|class="eo-panel"|class="kb-panel"/.test(hk));
  T.dogru('küçültülünce başlıkta özet görünür', /sonraki asgari/.test(hk) && /kesimi · <b>/.test(hk) && /kullanılabilir <b>/.test(hk) && /kesiminde <b>/.test(hk));
  js(`D.settings.kartGorunum = {}`);
  T.dogru('açınca içerikler geri gelir', /class="ko-ozet"/.test(ciz()) && /class="eo-panel"/.test(ciz()));
  /* son ödeme günü (20 Kasım) geçti, ödenmedi → 5.000 + faiz devreder */
  o.bugun('2026-11-25');
  const S2 = js(`kartSiradakiDokum(${K('k4')}, kartMotor(${K('k4')}))`);
  const g2 = (k) => S2.gruplar.find(z => z.k === k);
  T.esit('son gün geçince devreden 5.000', g2('devir').tutar, 5000);
  T.dogru('ödenmeyen borca faiz eklenir', g2('faiz').tutar > 50);
  T.dogru('artık uyarı yok (borç dökümde)', !S2.bekleyen);
  T.esit('son gün geçince de toplam = hesap özeti', yuvarlaT(S2.gruplar.reduce((a, z) => a + z.tutar, 0)), S2.donem);
}

process.exit(T.bitir() ? 1 : 0);
