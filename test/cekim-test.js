/* ============================================================
   Littera — karttan para çekme testleri
   Kurallar:
     • karttaki yüklü paradan çekmek faizsizdir: yalnız yüklü bakiye azalır, net borç o kadar artar
     • yüklü paradan fazlası nakit avans olur: sıradaki ekstreye yazılır, nakit avans borcu artar
     • geri alınınca her şey eski haline döner (çekim + avans birlikte)
     • Cüzdan'dan "yüklü paramı çektim" girilince cüzdan artar, kart aynı kurala uyar
   Çalıştır:  node test/cekim-test.js
   ============================================================ */
'use strict';
const { ortamKur, testci } = require('./ortam.js');
const o = ortamKur();
const T = testci('karttan para çekme');
const at = (iso) => new Date(iso + 'T12:00:00').getTime();

o.bugun('2026-11-18');
const d = o.calistir('JSON.parse(JSON.stringify(DEFAULT_DATA))');
d.cards = [{ id: 'k1', name: 'Test', bank: 'isbank', limit: 50000, statementDate: '2026-01-10', dueDate: '2026-01-20', defter: { v: 3, acilis: {}, islemler: [], asgariSabit: {} } }];
o.veri(d);
const js = (k) => o.calistir(k);
const x = () => js('kartMotor(D.cards[0])');
js(`kartKayitEkle(D.cards[0], { tur: 'harcama', tutar: 10000, adet: 1, at: ${at('2026-11-12')} })`);
js(`kartYuklemeEkle(D.cards[0], { tutar: 5000, at: ${at('2026-11-13')} })`);
const x0 = x();
T.esit('başlangıç yüklü para', x0.kartBakiye, 5000);

/* 1) yüklü paradan 2.000 çek */
let k = js(`kartCekimEkle(D.cards[0], { tutar: 2000, at: ${at('2026-11-14')} })`);
let x1 = x();
T.esit('yüklü paradan çekilen', k.yukluden, 2000);
T.esit('nakit avans yok', k.avanstan, 0);
T.esit('yüklü para 5.000 → 3.000', x1.kartBakiye, 3000);
T.esit('net borç 2.000 artar', x1.toplamBorc - x0.toplamBorc, 2000);
T.esit('yüklü para limit sayılmaz — çekince limit değişmez', x0.kullanilabilir - x1.kullanilabilir, 0);
T.esit('nakit avans borcu oluşmaz', x1.kesimSonrasi, x0.kesimSonrasi);
js(`kartKayitSil(D.cards[0], ${JSON.stringify(k.cekim.id)})`);
T.esit('geri alınca yüklü para 5.000', x().kartBakiye, 5000);

/* 2) yüklü paradan fazla: 7.000 çek → 5.000 faizsiz + 2.000 nakit avans */
k = js(`kartCekimEkle(D.cards[0], { tutar: 7000, at: ${at('2026-11-14')} })`);
x1 = x();
T.esit('yüklü paradan 5.000', k.yukluden, 5000);
T.esit('fazlası nakit avans 2.000', k.avanstan, 2000);
T.esit('yüklü para biter', x1.kartBakiye, 0);
T.esit('avans sıradaki ekstreye (Aralık) yazılır', x1.kesimSonrasi - x0.kesimSonrasi, 2000);
T.dogru('iki kayıt aynı grupta', k.cekim.grup && k.cekim.grup === k.avans.grup);
T.esit('kullanılabilir yalnız nakit avans (2.000) kadar azalır', x0.kullanilabilir - x1.kullanilabilir, 2000);
js(`kartKayitSil(D.cards[0], ${JSON.stringify(k.cekim.id)}); kartKayitSil(D.cards[0], ${JSON.stringify(k.avans.id)})`);
x1 = x();
T.esit('ikisi silinince yüklü para geri gelir', x1.kartBakiye, 5000);
T.esit('ikisi silinince borç eski haline döner', x1.toplamBanka, x0.toplamBanka);

/* 3) Cüzdan'dan: "yüklü paramı çektim" */
const c0 = js('cuzdanBakiye()');
const n = js(`nakitKaydet({ yon: 'cikan', tutar: 1500, baslik: 'ATM', kategori: 'atm', tarih: '2026-11-15', saat: '12:00', not: '', etki: 'kartCek:k1' }, null)`);
T.esit('cüzdan 1.500 artar (yön kendiliğinden "giren")', js('cuzdanBakiye()') - c0, 1500);
T.esit('kart yüklü parası 1.500 azalır', x().kartBakiye, 3500);
o.ctx.__n = n;
js('nakitGeriAl(__n); D.nakitHarcamalar = D.nakitHarcamalar.filter(z => z.id !== __n.id)');
T.esit('cüzdan kaydı geri alınınca kart eski haline', x().kartBakiye, 5000);
T.esit('cüzdan eski haline', js('cuzdanBakiye()'), c0);

/* 4) yüklü para yokken çekim = tamamı nakit avans */
js(`kartCekimEkle(D.cards[0], { tutar: 5000, at: ${at('2026-11-16')} })`);
k = js(`kartCekimEkle(D.cards[0], { tutar: 800, at: ${at('2026-11-16')} })`);
T.esit('yüklü para yokken: yüklüden 0', k.yukluden, 0);
T.esit('yüklü para yokken: 800 nakit avans', k.avanstan, 800);
T.dogru('tek kayıtta grup yok', !k.avans.grup);

process.exit(T.bitir() ? 1 : 0);
