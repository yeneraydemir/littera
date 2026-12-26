/* ============================================================
   Littera — az ve öz kategoriler + kendi kategorin (src/bolumler/01b-kategori.js)
     • hazır liste 8 kategori; eski kategoriler üst kategoride sayılır, KAYIT DEĞİŞMEZ
     • kapalı kategori geri açılınca eski kayıtlar ona döner
     • kendi kategorin her yerde seçilir, kelimeleriyle tanınır; kaldırılınca kayıt kaybolmaz
   Çalıştır:  node test/ozel-kategori-test.js
   ============================================================ */
'use strict';
const { ortamKur, testci } = require('./ortam.js');
const o = ortamKur();
const T = testci('az ve öz kategoriler');
const js = (k) => o.calistir(k);
const at = (iso) => new Date(iso + 'T12:00:00').getTime();
o.bugun('2026-11-18');
const d = js('JSON.parse(JSON.stringify(DEFAULT_DATA))');
d.cards = [{ id: 'c1', name: 'Test', bank: 'isbank', limit: 50000, statementDate: '2026-01-10', dueDate: '2026-01-20', defter: { v: 3, acilis: {}, islemler: [], asgariSabit: {} } }];
o.veri(d);
const ekle = (r) => { o.ctx.__r = r; js('kartKayitEkle(D.cards[0], __r)'); };
const acik = () => js('harcamaKatlari().map(z => z[0]).join()');
const kart = () => Object.fromEntries(js(`kartKategoriOzet(D.cards[0], kartMotor(D.cards[0]), 'tum')`).satirlar.map(s => [s.kat, s.tutar]));

T.esit('8 hazır kategori, Diğer sonda', acik(), 'market,yemek,ulasim,fatura,alisveris,saglik,eglence,diger');
T.esit('seçim kutusunun sonunda "yeni kategori"', js('katSecenek().at(-1)[0]'), '__yeni');

/* eski kategoriler */
const eski = { kafe: 100, yemek: 200, yakit: 300, ulasim: 50, ev: 400, kisisel: 60, hediye: 70, egitim: 80, bagis: 90, bilinmez: 5 };
for (const [k, t] of Object.entries(eski)) ekle({ tur: 'harcama', kategori: k, tutar: t, adet: 1, at: at('2026-11-12') });
const top = (l) => Object.values(l).reduce((a, t) => a + t, 0);
T.esit('kafe yemekte', kart().yemek, 300);
T.esit('yakıt ulaşımda', kart().ulasim, 350);
T.esit('ev faturada, bakım sağlıkta', kart().fatura + kart().saglik, 460);
T.esit('hediye, eğitim, bağış, bilinmeyen Diğer\'de', kart().diger, 245);
T.esit('toplam değişmez', top(kart()), 1355);
T.esit('kayıtların kendi etiketi durur', js(`D.cards[0].defter.islemler.map(r => r.kategori).join()`), Object.keys(eski).join());
T.esit('üst kategorinin adı ikisini de söyler', js(`katEtiket('kafe')`), '🍽 Yemek & kafe');
T.esit('düzenlemede kategori değişmediyse eski etiket korunur', js(`katKoru('yemek', 'kafe') + katKoru('market', 'kafe')`), 'kafemarket');

/* bütçe */
js(`D.settings.butceler = { yemek: 2000, kafe: 500, egitim: 400 }`);
T.esit('yemek + kafe bütçesi birleşir', js('butceTablosu().yemek'), 2500);
T.dogru('Diğer\'in bütçesi yoksa eğitim bütçesi ona dayatılmaz', js('butceTablosu().diger === undefined'));
T.esit('bütçede harcanan', js(`butceDurum('2026-11').satirlar[0].harcanan`), 300);

/* geri açma: adını yazınca */
T.esit('"kafe" yazınca eskisi açılır', js(`JSON.stringify(katEkle(' KAFE '))`), '{"k":"kafe","durum":"acildi"}');
T.dogru('eski kahveler Kafe\'ye döner', kart().kafe === 100 && kart().yemek === 200);
T.esit('yemek adı sadeleşir', js(`katEtiket('yemek')`), '🍽 Yemek');
T.esit('bütçe de ayrılır', js(`butceTablosu().kafe + ' ' + butceTablosu().yemek`), '500 2000');

/* kendi kategorin */
const k = js(`katEkle('Kedi', { kelime: 'mama, veteriner' }).k`);
T.dogru('listede, Diğer\'den önce', acik().endsWith(',' + k + ',diger'));
T.esit('simge kendiliğinden', js(`katEtiket('${k}')`), '🐾 Kedi');
T.esit('aynı ad ikinci kez eklenmez', js(`JSON.stringify(katEkle('kedi'))`), JSON.stringify({ k, durum: 'vardi' }));
T.dogru('boş ad eklenmez', js(`katEkle('   ')`) === null);
ekle({ tur: 'harcama', kategori: k, tutar: 900, adet: 3, at: at('2026-11-12') });
js(`nakitKaydet({ yon: 'cikan', tutar: 100, kategori: '${k}', tarih: '2026-11-14', etki: 'yok' })`);
T.esit('kart dağılımında', kart()[k], 900);
T.esit('kart + cüzdan bütçe hesabında', js(`butceHarcamalari('2026-11')['${k}']`), 1000);
T.esit('cüzdan dağılımında', js(`nakitOzet(D.nakitHarcamalar, '2026-11').kategoriler.map(z => z.join()).join()`), k + ',100');
T.esit('ad söylenince tanınır', js(`komutKatBul('kediye 200')`), k);
T.esit('kelimesinden tanınır (hazır listeden önce)', js(`komutCozumle('300 TL mama aldım').eylemler[0].kategori`), k);
T.esit('ekstrede tanınır', js(`ekstreKategoriTahmin('PATİ VETERİNER KLİNİĞİ')`), k);
T.esit('hazır tanıma bozulmaz', js(`ekstreKategoriTahmin('MIGROS 123')`), 'market');
T.esit('ünsüz yumuşaması: çocuk → çocuğa', js(`(() => { const c = katEkle('Çocuk').k; return katOzelBul('çocuğa ayakkabı 500') === c && katOzelBul('çocuklar') === c; })()`), true);
T.dogru('kısa kelime başka kelimenin içinde eşleşmez', js(`(() => { katYaz('${k}', { kelime: 'su' }); return katOzelBul('süpermarket') !== '${k}' && katOzelBul('su 10') === '${k}'; })()`));

/* ad değiştirme, kaldırma, geri açma */
js(`katYaz('${k}', { ad: 'Evcil hayvan' })`);
T.esit('ad değişince eski kayıt yeni adla', js(`kartKayitAd({ tur: 'harcama', kategori: '${k}' })`), 'Evcil hayvan');
js(`katYaz('${k}', { durum: 'kapali', hedef: 'market' })`);
T.dogru('kaldırılınca kayıt seçilen kategoride sayılır', kart()[k] === undefined && kart().market === 900);
js(`katYaz('market', { durum: 'kapali', hedef: 'alisveris' })`);
T.esit('zincir: market de kaldırılırsa', kart().alisveris, 900);
js(`katYaz('alisveris', { durum: 'kapali', hedef: 'diger' }); katYaz('diger', { durum: 'kapali', hedef: 'alisveris' })`);
T.esit('Diğer kapatılamaz, sonsuz döngü olmaz', js(`katCoz('${k}')`), 'diger');
js(`['market', 'alisveris', 'diger', '${k}'].forEach(z => katYaz(z, { durum: 'acik' }))`);
T.esit('geri açılınca kayıt geri gelir', kart()[k], 900);
T.esit('toplam hep aynı', top(kart()), 2255);

/* güvenlik ve cüzdan girişleri */
T.dogru('addaki işaretler temizlenir', !/[<>"&]/.test(js(`katEtiket(katEkle('<img src=x>"&').k)`)));
T.esit('nesne özelliği adları kategori sayılmaz', js(`katCoz('constructor') + katCoz('__proto__')`), 'digerdiger');
T.esit('giriş kategorileri sadeleşti', js(`katSecenekGiris().map(z => z[0]).join()`), 'atm,maasNakit,elden,digerGiris');
T.dogru('eski giriş kaydının kategorisi listede kalır', js(`katSecenekGiris('satis').some(z => z[0] === 'satis')`) && js(`katEtiket('satis')`) === '🏷 Satış');
T.dogru('ayar ekranı çizilir', js(`katAyarHTML()`).includes('data-katduz'));

const oku = (f) => require('fs').readFileSync(require('path').join(__dirname, '../src/bolumler', f), 'utf8');
const ekran = (oku('01b-kategori.js').match(/VIEW = '(\w+)'/) || [])[1];
T.dogru('"Kategorileri düzenle" var olan ekrana gider', new RegExp(`\\b${ekran}: vAyar\\b`).test(oku('02-arayuz.js')));

process.exit(T.bitir() ? 1 : 0);
