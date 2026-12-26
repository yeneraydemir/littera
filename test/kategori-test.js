/* ============================================================
   Littera — kart harcama kategorileri testleri
   Beklenenler kurallardan yazıldı:
     • harcama, seçilen ekstreye düştüğü tutarla kendi kategorisine sayılır (kesim günü 10)
     • taksitin yalnız o ekstreye düşen parçası sayılır; "Tümü"nde alışverişin tamamı
     • iade kategorisinden düşer; nakit avans ve faiz ayrı satırdır
     • ekstrede olup kayıtla açıklanmayan kısım (banka farkı, açılış) "kategorisi belli değil"
   Çalıştır:  node test/kategori-test.js
   ============================================================ */
'use strict';
const { ortamKur, testci } = require('./ortam.js');
const o = ortamKur();
const T = testci('kart kategorileri');
const at = (iso) => new Date(iso + 'T12:00:00').getTime();

o.bugun('2026-11-18');
const d = o.calistir('JSON.parse(JSON.stringify(DEFAULT_DATA))');
const c = { id: 'k1', name: 'Test', bank: 'isbank', limit: 50000, statementDate: '2026-01-10', dueDate: '2026-01-20', defter: { v: 3, acilis: {}, islemler: [], asgariSabit: {} } };
d.cards = [c]; o.veri(d);
const ekle = (r) => { o.ctx.__r = r; o.calistir('kartKayitEkle(D.cards[0], __r)'); };
ekle({ tur: 'harcama', kategori: 'market', tutar: 500, adet: 1, at: at('2026-11-12') });      // kesimden sonra → Aralık
ekle({ tur: 'harcama', kategori: 'market', tutar: 300, adet: 1, at: at('2026-11-05') });      // kesimden önce → Kasım
ekle({ tur: 'harcama', kategori: 'yemek', tutar: 200, adet: 1, at: at('2026-11-15') });       // Aralık
ekle({ tur: 'iade', kategori: 'market', tutar: 100, at: at('2026-11-16') });                  // Aralık, marketten düşer
ekle({ tur: 'harcama', kategori: 'alisveris', tutar: 3000, adet: 3, at: at('2026-10-20') });  // Kas/Ara/Oca 1.000'er
ekle({ tur: 'avans', tutar: 400, at: at('2026-11-14') });                                     // Aralık, ayrı satır
ekle({ tur: 'duzeltme', tutar: 250, ekstreAy: '2026-12', mutabakat: true });                  // banka farkı
ekle({ tur: 'harcama', tutar: 50, adet: 1, at: at('2026-11-17') });                           // kategorisiz → Diğer

const oz = (mod) => o.calistir(`kartKategoriOzet(D.cards[0], kartMotor(D.cards[0]), ${JSON.stringify(mod)})`);
const bul = (r, k) => (r.satirlar.find(s => s.kat === k) || { tutar: 0, adet: 0 });

const s = oz('sira');
T.esit('bu dönem (Aralık) market = 500 − 100 iade', bul(s, 'market').tutar, 400);
T.esit('market 2 işlem', bul(s, 'market').adet, 2);
T.esit('taksitin yalnız Aralık parçası', bul(s, 'alisveris').tutar, 1000);
T.esit('yemek', bul(s, 'yemek').tutar, 200);
T.esit('nakit avans ayrı satır', bul(s, 'avans').tutar, 400);
T.esit('kategorisiz harcama → Diğer', bul(s, 'diger').tutar, 50);
T.esit('kayıtlı toplam', s.kayitli, 2050);
T.esit('banka farkı → kategorisi belli değil', s.bilinmeyen, 250);
T.esit('dönem toplamı = Aralık ekstresine yazılan', s.toplam, 2300);
T.esit('toplam ekstreyle aynı', s.toplam, o.calistir("kartMotor(D.cards[0]).ekstreler.find(e => e.ay === '2026-12').yeni"));
T.esit('en büyük kategori başta', s.satirlar[0].kat, 'alisveris');
T.esit('geçen ay (Kasım) market karşılaştırması', bul(s, 'market').onceki, 300);
T.esit('geçen ay toplamı', s.oncekiToplam, 1300);

const k = oz('cur');
T.esit('son ekstre (Kasım) market', bul(k, 'market').tutar, 300);
T.esit('son ekstre taksit parçası', bul(k, 'alisveris').tutar, 1000);
T.esit('son ekstre toplam', k.toplam, 1300);
T.esit('son ekstrede bilinmeyen yok', k.bilinmeyen, 0);

const t = oz('tum');
T.esit('tümü: taksitin tamamı', bul(t, 'alisveris').tutar, 3000);
T.esit('tümü: market 500 + 300 − 100', bul(t, 'market').tutar, 700);
T.esit('tümü: banka farkı sayılmaz', t.bilinmeyen, 0);

const u = oz('son3');
T.esit('son 3 ekstre (Eyl–Kas) = Kasım ekstresi kadar', u.toplam, 1300);

process.exit(T.bitir() ? 1 : 0);
