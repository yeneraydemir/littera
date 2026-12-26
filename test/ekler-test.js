/* ============================================================
   Littera — bütçe, kart önerisi, ekstre aktarımı, hatırlatmalar, yıl özeti, abonelik
   Beklenenler kurallardan:
     • bütçe: kart harcaması − iade + cüzdan harcaması; karta işlenen cüzdan kaydı bir kez,
       karta yükleme (transfer) hiç sayılmaz · %80'de bir kez uyarı
     • kart önerisi: bugünkü harcamayı en geç ödeten kart önce; limiti yetmeyen sona
     • ekstre: tarih + tutar okunur; aynı gün aynı tutar "zaten var"; 2/6 gibi önceki taksit seçili gelmez;
       1/3 taksit → toplam 3 katı, 3 taksitli alışveriş
     • hatırlatma: asgari ödenmemiş kart son ödemesi, otomatik çekimli kredide 1 gün önce, abonelikte N gün önce
   Çalıştır:  node test/ekler-test.js
   ============================================================ */
'use strict';
const { ortamKur, testci } = require('./ortam.js');
const o = ortamKur();
const T = testci('ekler');
o.bugun('2026-11-18');
const at = (iso) => new Date(iso + 'T12:00:00').getTime();
const d = o.calistir('JSON.parse(JSON.stringify(DEFAULT_DATA))');
const kart = (id, ad, kesim, son, limit = 50000) => ({ id, name: ad, bank: 'isbank', limit, statementDate: `2026-01-${kesim}`, dueDate: `2026-01-${son}`, defter: { v: 3, acilis: {}, islemler: [], asgariSabit: {} } });
d.cards = [kart('c1', 'A Kart', '10', '20'), kart('c2', 'B Kart', '20', '30', 3000)];
d.savings = [{ id: 'b1', name: 'Nakit', amount: 10000, currency: 'TRY' }];
o.veri(d);
const js = (k) => o.calistir(k);
const ekle = (kid, r) => { o.ctx.__r = r; js(`kartKayitEkle(D.cards.find(c => c.id === ${JSON.stringify(kid)}), __r)`); };

/* ---------- 1. kategori bütçesi ---------- */
ekle('c1', { tur: 'harcama', tutar: 500, adet: 1, kategori: 'market', at: at('2026-11-12') });
ekle('c1', { tur: 'iade', tutar: 100, kategori: 'market', at: at('2026-11-13') });
ekle('c1', { tur: 'harcama', tutar: 999, adet: 1, kategori: 'market', at: at('2026-10-28') });   // geçen ay
js(`nakitKaydet({ yon: 'cikan', tutar: 300, kategori: 'market', tarih: '2026-11-14', etki: 'yok' })`);
js(`nakitKaydet({ yon: 'cikan', tutar: 200, kategori: 'market', tarih: '2026-11-15', etki: 'kart:c1' })`);   // karta işlenir
js(`nakitKaydet({ yon: 'cikan', tutar: 1000, kategori: 'diger', tarih: '2026-11-15', etki: 'kartaYukle:c1' })`); // transfer
const h = js(`butceHarcamalari('2026-11')`);
T.esit('market = 500 − 100 + 300 + 200 (karta işlenen bir kez)', h.market, 900);
T.dogru('karta yükleme harcama sayılmaz', !h.diger);
js(`D.settings.butceler = { market: 1000, yemek: 2000 }`);
const b = js(`butceDurum('2026-11')`);
T.esit('bütçeli kategori sayısı', b.satirlar.length, 2);
T.esit('market %90', Math.round(b.satirlar[0].yuzde), 90);
T.esit('market 100 kaldı', b.satirlar[0].kalan, 100);
js('butceKontrol()');
T.esit('%80 uyarısı bir kez işaretlendi', js(`D.butceUyari['2026-11:market']`), 80);
T.dogru('yemek için uyarı yok', !js(`D.butceUyari['2026-11:yemek']`));
js(`nakitKaydet({ yon: 'cikan', tutar: 150, kategori: 'market', tarih: '2026-11-16', etki: 'yok' }); butceKontrol()`);
T.esit('aşınca %100 uyarısı', js(`D.butceUyari['2026-11:market']`), 100);

/* ---------- 2. hangi kartla alayım ---------- */
{
  const l = js(`kartOnerileri(0).map(o => ({ id: o.c.id, gun: o.gun, son: o.sonOdeme, yeter: o.yeter }))`);
  T.esit('A kart önde (Aralık ekstresi)', l[0].id, 'c1');
  T.esit('A: son ödeme 20 Aralık Pazar → 18 Aralık Cuma', l[0].son, '2026-12-18');
  T.esit('A: 30 gün faizsiz', l[0].gun, 30);
  T.esit('B: son ödeme 30 Kasım, 12 gün', l[1].gun, 12);
  const l2 = js(`kartOnerileri(5000).map(o => ({ id: o.c.id, yeter: o.yeter }))`);
  T.dogru('B kartın limiti 5.000\'e yetmez', l2.find(z => z.id === 'c2').yeter === false);
}

/* ---------- 3. ekstreden aktar ---------- */
{
  o.ctx.__t = `12.11.2026   MIGROS KADIKOY   500,00
16.11.2026   STARBUCKS        125,50
14.11.2026   TRENDYOL 2/6 TAKSIT   833,33
15.11.2026   ZARA 1/3 TAKSIT   1.000,00
13.11.2026   İADE ZARA   -100,00
17.11.2026   HESAPTAN ÖDEME   2.000,00-`;
  const l = js(`ekstreHazirla(D.cards[0], ekstreSatirlariOku(__t), false)`);
  T.esit('6 satır', l.length, 6);
  T.dogru('Migros 500 zaten var', l[0].var1 && !l[0].sec);
  T.esit('Migros → market', l[0].kategori, 'market');
  T.esit('Starbucks → kafe', l[1].kategori, 'kafe');
  T.dogru('2/6 taksit seçili gelmez', !l[2].sec);
  T.dogru('1/3 taksit seçili', l[3].sec);
  T.esit('iade 100 zaten var', l[4].var1, true);
  T.dogru('ödeme seçili gelmez', l[5].tur === 'odeme' && !l[5].sec);
  o.ctx.__l = l;
  const eklenen = js(`ekstreKayitlariEkle(D.cards[0], __l.filter(s => s.sec)).map(r => ({ tur: r.tur, tutar: r.tutar, adet: r.adet || 1 }))`);
  T.esit('2 kayıt eklendi (Starbucks, Zara)', eklenen.length, 2);
  T.esit('1/3 taksit → 3.000 toplam', eklenen[1].tutar, 3000);
  T.esit('3 taksit', eklenen[1].adet, 3);
  const tekrar = js(`ekstreHazirla(D.cards[0], ekstreSatirlariOku(__t), false)`);
  T.dogru('ikinci aktarımda Starbucks zaten var', tekrar[1].var1);
}

/* ---------- 4. hatırlatmalar ---------- */
{
  /* A kartta Kasım ekstresi (kesim 10) kesildi, asgari ödenmedi → son ödeme 20 Kasım */
  ekle('c1', { tur: 'harcama', tutar: 4000, adet: 1, kategori: 'alisveris', at: at('2026-11-05') });
  js(`D.krediler = [{ id: 'k1', ad: 'İhtiyaç', tur: 'ihtiyac', odemeTipi: 'esit', anapara: 50000, faiz: 3, vade: 12, kkdf: 15, bsmv: 15, ilkTaksit: '2026-11-25', otomatik: true, odenen: {}, araOdemeler: [] }];
      D.subs = [{ id: 's1', name: 'Netflix', amount: 229.99, currency: 'TRY', cycle: 'monthly', nextRenew: '2026-11-28', active: true }];
      RENDER_TIK++`);
  const p = js('hatirlatPlaniHesapla()');
  const bul = (k) => p.find(z => z.key === k);
  T.dogru('kart: son gün hatırlatması (20 Kasım)', !!bul('kart:c1:2026-11:0'));
  T.esit('kart: son gün 09:30', bul('kart:c1:2026-11:0') && new Date(bul('kart:c1:2026-11:0').at).getHours(), 9);
  T.dogru('kredi: otomatik çekimden 1 gün önce', !!bul('kredi:k1:1:1'));
  T.esit('kredi hatırlatması 24 Kasım', bul('kredi:k1:1:1') && toISO(bul('kredi:k1:1:1').at), '2026-11-24');
  T.dogru('abonelik: 3 gün önce (25 Kasım)', !!bul('abonelik:s1:2026-11-28'));
  js(`D.subs[0].hatirlat = false`);
  T.dogru('aboneliği kapatınca yok', !js('hatirlatPlaniHesapla()').some(z => z.key.startsWith('abonelik')));
  js(`D.settings.hatirlatAcik = false`);
  T.esit('hepsi kapalıyken boş', js('hatirlatPlaniHesapla()').length, 0);
  js(`D.settings.hatirlatAcik = true`);
  /* asgari ödenince kart hatırlatması düşer */
  ekle('c1', { tur: 'odeme', tutar: 4000, at: at('2026-11-18') });
  T.dogru('ödeyince kart hatırlatması kalmaz', !js('hatirlatPlaniHesapla()').some(z => z.key.startsWith('kart:')));
}
function toISO(ms) { const x = new Date(ms); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; }

/* ---------- 5. yıl özeti + ekranlar ---------- */
{
  const y = js('yilOzeti(2026)');
  const kasim = js(`ozetToplam('2026-11')`);
  T.esit('yıl özetinde 11 ay', y.ayAdet, 11);
  T.esit('Kasım harcaması Ay Özeti ile aynı', y.aylar.find(a => a.ay === '2026-11').harcama, kasim.harcama);
  T.esit('yıl toplamı = ayların toplamı', y.harcama, Math.round(y.aylar.reduce((a, m) => a + m.harcama, 0) * 100) / 100);
  const ciz = (f) => { try { js(`${f}({ set innerHTML(v) { this.h = v; }, querySelectorAll: () => [], querySelector: () => null })`); return true; } catch (e) { console.log(e); return false; } };
  T.dogru('yıl özeti ekranı', ciz('vYilOzeti'));
  js(`D.subs[0].kullanilmiyor = true`);
  T.dogru('abonelik ekranı (kullanmıyorum)', ciz('vAbonelik'));
  T.dogru('ay özeti ekranı (bütçe kartıyla)', ciz('vOzet'));
  T.dogru('ayarlar ekranı (hatırlatmalar)', ciz('vAyar'));
  T.dogru('fiyat ekranı', ciz('vFiyat'));
  T.dogru('kart ekranı', ciz('vKart'));
}

/* ---------- 6. döviz/altın kâr-zarar, hedef planı ---------- */
{
  js(`D.rates = Object.assign(D.rates || {}, { usdTry: 36, at: Date.now() })`);
  const usd = js(`toTRY(1, 'USD')`);
  T.dogru('test kuru okunuyor', usd > 0, 'USD kuru: ' + usd);
  const k = js(`birikimKar({ amount: 1000, currency: 'USD', alisKuru: 34 })`);
  T.esit('maliyet = 1.000 × 34', k.maliyet, 34000);
  T.esit('kâr = bugünkü değer − maliyet', k.kar, Math.round((usd * 1000 - 34000) * 100) / 100);
  T.dogru('TL birikimde kâr/zarar yok', js(`birikimKar({ amount: 1000, currency: 'TRY', alisKuru: 1 })`) === null);
  T.dogru('alış kuru yoksa yok', js(`birikimKar({ amount: 1000, currency: 'USD' })`) === null);
  const gun = 24 * 3600 * 1000, simdi = new Date('2026-11-18T12:00:00').getTime();
  o.ctx.__s = { amount: 20000, currency: 'TRY', goal: 50000, goalDate: '2027-11-18', history: [{ t: simdi - 120 * gun, a: 10000 }, { t: simdi - 95 * gun, a: 14000 }, { t: simdi, a: 20000 }] };
  const p = js('birikimHedefPlan(__s)');
  T.esit('kalan 30.000', p.kalan, 30000);
  T.esit('12 ayda ayda ~2.500', Math.round(p.gerekli / 10) * 10, 2500);
  T.esit('son ~3 ayda ayda ~1.920 eklendi (6.000 / 95 gün)', Math.round(p.hiz / 10) * 10, Math.round(6000 / (95 / 30.44) / 10) * 10);
  T.dogru('bu hızla hedefe geç kalır', p.yetisir === false && p.fark > 0);
  T.dogru('hedefe ulaşınca tamam', js(`birikimHedefPlan({ amount: 50000, goal: 50000 })`).tamam === true);
}

/* ---------- 7. ⌘K arama ---------- */
{
  js(`D.tasks = [{ id: 't1', title: 'Kira sözleşmesini yenile', done: false, createdAt: Date.now() }];
      D.notDefteri = { sekmeler: [{ id: 's1', ad: 'Genel' }], notlar: [{ id: 'n1', sekme: 's1', baslik: 'Tatil planı', metin: 'Antalya otel fiyatları' }], aktif: 's1' }`);
  const ad = (q) => js(`aramaSonuc(${JSON.stringify(q)}).map(r => r.tur + ':' + r.baslik)`);
  T.dogru('görev bulunur (büyük/küçük harf, Türkçe)', ad('KİRA').includes('gorev:Kira sözleşmesini yenile'));
  T.dogru('not metninde arar', ad('antalya').includes('not:Tatil planı'));
  T.dogru('kart işlemi bulunur', ad('starbucks').some(x => x.startsWith('kart:')));
  T.dogru('kredi bulunur', ad('ihtiyaç').some(x => x.startsWith('kredi:')));
  T.dogru('bölüm adı bulunur', ad('krediler').includes('bolum:Krediler'));
  T.dogru('tutarla arama (125,50)', ad('125,50').some(x => x.startsWith('kart:')));
  T.esit('boş arama boş', ad('').length, 0);
}

/* ---------- 8. kart formu: kesim / son ödeme yalnızca ayın günü (1–31) ---------- */
{
  /* bugün 18 Kasım 2026 */
  T.esit('gün 25 → bu ayın 25\'i', js(`kartGunTarih('25')`), '2026-11-25');
  T.esit('gün 18 (bugün) → bugün', js(`kartGunTarih(18)`), '2026-11-18');
  T.esit('gün 5 (geçti) → gelecek ay', js(`kartGunTarih('5')`), '2026-12-05');
  T.esit('gün 31 → 31 çeken ilk ay (Aralık)', js(`kartGunTarih('31')`), '2026-12-31');
  T.esit('geçersiz gün boş', js(`kartGunTarih('0') + kartGunTarih('32') + kartGunTarih('')`), '');
  T.esit('tarihten gün okunur', js(`kartGunu('2026-01-07')`), '7');
  const c = js(`kartGunCevir({ name: 'X', statementDate: '31', dueDate: '' })`);
  T.dogru('form değeri çevrilir, boş son ödeme boş kalır, diğer alanlar korunur', c.statementDate === '2026-12-31' && c.dueDate === '' && c.name === 'X');
  T.esit('zaten tarihse dokunulmaz', js(`kartGunCevir({ statementDate: '2026-01-10' }).statementDate`), '2026-01-10');
  const t = js(`(() => { const t = kartGunCevir({ statementDate: '31', dueDate: '10' }); return { g: kesimGunu(t), k: kesimTarihiAy(t, '2026-11'), s: sonOdemeTarihi(t, '2026-10') }; })()`);
  T.esit('kesim günü 31 korunur', t.g, 31);
  T.esit('30 çeken ayda kesim ayın son günü', t.k, '2026-11-30');
  T.esit('son ödeme ertesi ayın 10\'u', t.s, '2026-11-10');
  T.esit('seçenekler: boş + 31 gün', js(`kartGunSecenek('—').length`), 32);
}

process.exit(T.bitir() ? 1 : 0);
