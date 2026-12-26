/* ============================================================
   Littera — kredi testleri
   Beklenen değerler kuraldan / formülden yazıldı:
     • eşit taksit  P = A·r' / (1 − (1+r')^−n),  r' = r × (1 + KKDF + BSMV)
     • azalan       anapara = A / n her ay; taksit = anapara + kalan × r × (1 + vergi) → aydan aya azalır
     • konutta KKDF/BSMV yok → faiz = kalan × r
     • ödemesiz dönemde yalnız faiz + vergi ödenir, anapara azalmaz
     • balon: son taksit balonu da kapatır; anaparalar toplamı her zaman çekilen tutar
     • otomatik çekimde tarihi gelen taksit ödenmiş sayılır; elle modda ödenmeyen "gecikti"
     • ara ödeme: 'vade' → taksit aynı, vade kısalır · 'taksit' → vade aynı, taksit küçülür
   Çalıştır:  node test/kredi-test.js
   ============================================================ */
'use strict';
const { ortamKur, testci } = require('./ortam.js');
const o = ortamKur();
const T = testci('krediler');
o.bugun('2026-11-18');
const d = o.calistir('JSON.parse(JSON.stringify(DEFAULT_DATA))');
o.veri(d);
const durum = (k, bugun = '2026-11-18') => { o.ctx.__k = k; return o.calistir(`krediDurum(__k, ${JSON.stringify(bugun)})`); };
const yuv = (n) => Math.round(n * 100) / 100;
const topla = (l, f) => yuv(l.reduce((a, s) => a + s[f], 0));
const taban = { anapara: 100000, faiz: 3, vade: 12, kkdf: 15, bsmv: 15, ilkTaksit: '2026-12-15', otomatik: true };

/* 1. eşit taksit */
{
  const x = durum({ ...taban, odemeTipi: 'esit' });
  const rb = 0.03 * 1.3, P = 100000 * rb / (1 - Math.pow(1 + rb, -12));
  T.esit('taksit sayısı', x.adet, 12);
  T.esit('aylık taksit formülle aynı', x.plan[0].taksit, yuv(P));
  T.esit('ilk ay faiz = 100.000 × %3', x.plan[0].faiz, 3000);
  T.esit('ilk ay KKDF = faiz × %15', x.plan[0].kkdf, 450);
  T.esit('anaparalar toplamı = çekilen', topla(x.plan, 'anapara'), 100000);
  T.esit('son taksitten sonra kalan 0', x.plan[11].kalan, 0);
  T.dogru('her taksit (son hariç) aynı', x.plan.slice(0, 11).every(s => Math.abs(s.taksit - x.plan[0].taksit) < 0.011));
  T.esit('toplam faiz = toplam ödeme − anapara', x.toplamFaiz, yuv(x.toplamOdeme - 100000));
  T.esit('tarihler ay ay', x.plan[1].tarih, '2027-01-15');
  T.esit('henüz ödenen yok', x.odenenAdet, 0);
  T.esit('faizi bilmeden taksitten faiz bulunur', o.calistir(`krediFaizBul(100000, 12, ${yuv(P)}, 15, 15)`), 3);
}

/* 2. azalan (eşit anaparalı) */
{
  const x = durum({ ...taban, odemeTipi: 'azalan' });
  T.esit('her ay anapara = A / n', x.plan[0].anapara, 8333.33);
  T.esit('ilk taksit = 8.333,33 + 3.000 × 1,3', x.plan[0].taksit, 12233.33);
  T.esit('ikinci ay faiz = 91.666,67 × %3', x.plan[1].faiz, 2750);
  T.dogru('taksit her ay azalıyor', x.plan.every((s, i) => i === 0 || s.taksit < x.plan[i - 1].taksit));
  T.esit('anaparalar toplamı = çekilen', topla(x.plan, 'anapara'), 100000);
  T.dogru('durum "azalan" diyor', x.azalan === true);
  const esit = durum({ ...taban, odemeTipi: 'esit' });
  T.dogru('azalan toplam faizi eşit taksitliden az', x.toplamFaiz < esit.toplamFaiz);
}

/* 3. konut: vergi yok */
{
  const x = durum({ ...taban, odemeTipi: 'esit', kkdf: 0, bsmv: 0, anapara: 2000000, faiz: 2.5, vade: 120 });
  const P = 2000000 * 0.025 / (1 - Math.pow(1.025, -120));
  T.esit('konut taksiti formülle aynı', x.plan[0].taksit, yuv(P));
  T.esit('vergi yok', x.plan[0].kkdf + x.plan[0].bsmv, 0);
  T.esit('120 taksit', x.adet, 120);
  T.esit('anaparalar toplamı', topla(x.plan, 'anapara'), 2000000);
}

/* 4. balon */
{
  const x = durum({ ...taban, odemeTipi: 'balon', balon: 40000 });
  T.esit('anaparalar toplamı = çekilen', topla(x.plan, 'anapara'), 100000);
  T.dogru('son taksit balonu içeriyor', x.plan[11].taksit > 40000 && x.plan[11].balon);
  T.dogru('aylık taksit eşit taksitliden düşük', x.plan[0].taksit < durum({ ...taban, odemeTipi: 'esit' }).plan[0].taksit);
  T.esit('son taksit = kalan × (1 + r′) — balon + son ayın faizi', x.plan[11].taksit, yuv(x.plan[10].kalan * 1.039));
}

/* 5. ödemesiz dönem */
{
  const x = durum({ ...taban, odemeTipi: 'esit', odemesizAy: 3 });
  T.esit('ödemesiz ayda yalnız faiz + vergi', x.plan[0].taksit, 3900);
  T.esit('ödemesiz ayda anapara düşmez', x.plan[2].kalan, 100000);
  const rb = 0.039, P = 100000 * rb / (1 - Math.pow(1 + rb, -9));
  T.esit('kalan 9 ay eşit taksit', x.plan[3].taksit, yuv(P));
  T.esit('toplam 12 taksit', x.adet, 12);
}

/* 6. otomatik çekim: geçmiş taksitler ödenmiş */
{
  const x = durum({ ...taban, odemeTipi: 'esit', ilkTaksit: '2026-06-10' });
  T.esit('Haziran–Kasım 6 taksit ödendi', x.odenenAdet, 6);
  T.esit('6 taksit kaldı', x.kalanAdet, 6);
  T.esit('sıradaki Aralık', x.siradaki.tarih, '2026-12-10');
  T.esit('kalan anapara = 6. taksitten sonraki bakiye', x.kalanAnapara, x.plan[5].kalan);
  T.esit('kalan ödeme = 6 taksit', x.kalanTutar, topla(x.plan.slice(6), 'taksit'));
  T.esit('gecikme yok', x.geciken.length, 0);
}

/* 7. elle ödeme: işaretlenmeyen geçmiş taksit gecikir */
{
  const k = { ...taban, odemeTipi: 'esit', ilkTaksit: '2026-09-10', otomatik: false, odenen: { 1: 1 } };
  let x = durum(k);
  T.esit('1 ödendi', x.odenenAdet, 1);
  T.esit('Ekim ve Kasım gecikti', x.geciken.length, 2);
  T.esit('sıradaki = ilk ödenmemiş (Ekim)', x.siradaki.no, 2);
  k.odenen[2] = 1; k.odenen[3] = 1;
  x = durum(k);
  T.esit('işaretleyince gecikme kalmaz', x.geciken.length, 0);
  const x2 = durum({ ...k, odenen: {}, acilisOdenen: 3 });
  T.esit('girmeden önce ödenen 3 taksit', x2.odenenAdet, 3);
}

/* 8. ara ödeme */
{
  const temel = durum({ ...taban, odemeTipi: 'esit' });
  const v = durum({ ...taban, odemeTipi: 'esit', araOdemeler: [{ id: 'a', tarih: '2027-03-20', tutar: 30000, mod: 'vade' }] });
  T.dogru('vade modu: taksit aynı kalır', Math.abs(v.plan[4].taksit - temel.plan[4].taksit) < 0.011);
  T.dogru('vade modu: vade kısalır', v.adet < 12);
  T.esit('anapara + ara ödeme = çekilen', yuv(topla(v.plan, 'anapara') + 30000), 100000);
  T.dogru('vade modu: faiz azalır', v.toplamFaiz < temel.toplamFaiz);
  const t = durum({ ...taban, odemeTipi: 'esit', araOdemeler: [{ id: 'a', tarih: '2027-03-20', tutar: 30000, mod: 'taksit' }] });
  T.esit('taksit modu: vade aynı', t.adet, 12);
  T.dogru('taksit modu: taksit küçülür', t.plan[4].taksit < temel.plan[4].taksit - 1000);
  T.esit('ara ödeme 4. taksitten sonra düşer', t.plan[3].kalan, yuv(temel.plan[3].kalan - 30000));
  const kapat = durum({ ...taban, odemeTipi: 'esit', araOdemeler: [{ id: 'a', tarih: '2027-01-20', tutar: 999999, mod: 'vade' }] });
  T.esit('kalandan fazlası krediyi kapatır', kapat.adet, 2);
}

/* 9. bankanın planı elle */
{
  const satirlar = o.calistir(`krediTabloOku("1  15.12.2026  10.250,00  8.000,00\\n2  15.01.2027  10.180,50  8.100,00\\n15.02.2027 10.111,00 8.200,00")`);
  T.esit('3 satır okundu', satirlar.length, 3);
  T.esit('Türk sayı biçimi', satirlar[1].tutar, 10180.5);
  T.esit('tarih', satirlar[0].tarih, '2026-12-15');
  T.esit('taksit numarası atlandı, anapara okundu', satirlar[0].anapara, 8000);
  const x = durum({ odemeTipi: 'elle', anapara: 24300, ilkTaksit: '2026-12-15', elleTablo: satirlar, otomatik: true }, '2027-01-20');
  T.esit('2 taksit ödendi', x.odenenAdet, 2);
  T.esit('kalan = son taksit', x.kalanTutar, 10111);
  T.esit('kalan anapara tablodan', x.kalanAnapara, 8200);
  T.dogru('azalan algılandı', x.azalan === true);
}

/* 10. diğer bölümlerle bağ: takvim, akış, net varlık, ekran */
{
  d.krediler = [{ id: 'kr1', ad: 'İhtiyaç', tur: 'ihtiyac', ...taban, odemeTipi: 'esit', odenen: {}, araOdemeler: [] }];
  o.veri(d);
  const vade = o.calistir(`paraVadeleri('2026-12-15')`);
  T.dogru('takvimde 15 Aralık taksiti var', vade.some(z => z.tur === 'kredi' && Math.abs(z.tutar - 10593.48) < 0.02));
  const ak = o.calistir(`akisTakvimi(3)`);
  T.esit('akışta Aralık kredi taksiti', ak.aylar[1].cikan.kredi, 10593.48);
  T.esit('akışta Kasım boş', ak.aylar[0].cikan.kredi, 0);
  const nv = o.calistir('netVarlik()');
  T.esit('net varlıkta kalan anapara borç', nv.krediBorcu, 100000);
  T.dogru('kredi ekranı hatasız çiziliyor', (() => { try { o.calistir(`vKredi({ set innerHTML(v) { this.h = v; }, querySelectorAll: () => [], querySelector: () => null })`); return true; } catch (e) { console.log(e); return false; } })());
  T.dogru('panel hatasız çiziliyor', (() => { try { o.calistir(`vPanel({ set innerHTML(v) { this.h = v; }, querySelectorAll: () => [], querySelector: () => null })`); return true; } catch (e) { console.log(e); return false; } })());
}

/* 11. kullandırım tarihi: ilk taksitin faizi gün sayısıyla */
{
  const x = durum({ ...taban, odemeTipi: 'esit', kullandirim: '2026-11-01' });   // 44 gün
  const normal = durum({ ...taban, odemeTipi: 'esit' });
  T.esit('ilk ay faizi = 100.000 × %3 × 44/30', x.plan[0].faiz, 4400);
  T.esit('fark yalnız ilk taksitte: +1.400 faiz × 1,3 vergi', x.plan[0].taksit, yuv(normal.plan[0].taksit + 1820));
  T.esit('ikinci taksit değişmez', x.plan[1].taksit, normal.plan[1].taksit);
  T.esit('anaparalar toplamı yine çekilen', topla(x.plan, 'anapara'), 100000);
}

/* 12. hafta sonu / bayram kayması */
{
  const x = durum({ ...taban, odemeTipi: 'esit', ilkTaksit: '2027-01-02' });   // Cumartesi
  T.esit('Cumartesi → Pazartesi', x.plan[0].tarih, '2027-01-04');
  T.esit('sözleşme günü saklanır', x.plan[0].vade, '2027-01-02');
  T.esit('hafta içi kaymaz', x.plan[1].tarih, '2027-02-02');
  T.esit('Ramazan Bayramı (9 Mart) → 12 Mart', durum({ ...taban, odemeTipi: 'esit', ilkTaksit: '2027-03-09' }).plan[0].tarih, '2027-03-12');
  T.esit('arife iş günü sayılır (8 Mart)', durum({ ...taban, odemeTipi: 'esit', ilkTaksit: '2027-03-08' }).plan[0].tarih, '2027-03-08');
  T.esit('29 Ekim → 1 Kasım (Cuma tatil, hafta sonu)', durum({ ...taban, odemeTipi: 'esit', ilkTaksit: '2027-10-29' }).plan[0].tarih, '2027-11-01');
  T.esit('kapatılınca kaymaz', durum({ ...taban, odemeTipi: 'esit', ilkTaksit: '2027-01-02', isGunu: false }).plan[0].tarih, '2027-01-02');
}

/* 13. kesinti, aylık sigorta, gerçek maliyet */
{
  const x = durum({ ...taban, odemeTipi: 'esit', eleGecen: 96000, aylikEk: 150 });
  const normal = durum({ ...taban, odemeTipi: 'esit' });
  T.esit('kesinti 4.000', x.kesinti, 4000);
  T.esit('eline geçen 96.000', x.eleGecen, 96000);
  T.esit('taksite aylık 150 eklenir', x.plan[0].taksit, yuv(normal.plan[0].taksit + 150));
  T.esit('gerçek maliyet = toplam ödeme − eline geçen', x.gercekMaliyet, yuv(x.toplamOdeme - 96000));
  T.dogru('yıllık maliyet kesintiyle daha yüksek', x.ymo.yillik > normal.ymo.yillik);
  T.esit('kesintisiz yıllık maliyet = (1 + %3,9)^12 − 1', Math.round(normal.ymo.yillik * 10) / 10, Math.round((Math.pow(1.039, 12) - 1) * 1000) / 10);
  const m = durum({ ...taban, odemeTipi: 'esit', masraf: 2500 });
  T.esit('cepten masraf: eline geçen 97.500', m.eleGecen, 97500);
}

/* 14. başkasına pay */
{
  const k = { ...taban, odemeTipi: 'esit', ilkTaksit: '2026-09-15', paylar: [{ id: 'p', kisi: 'Ali', verilen: 40000, oran: 0.4, tahsilatlar: [{ id: 't', at: 1, tutar: 5000 }] }] };
  const x = durum(k);
  const p = x.paylar[0];
  const P = x.plan[0].taksit;
  T.esit('payı her taksitin %40\'ı', p.sira[0].beklenen, yuv(P * 0.4));
  T.esit('Eylül–Kasım 3 pay vadesi geldi', p.vadesiGelen, yuv(yuv(P * 0.4) * 3));
  T.esit('gecikmiş = vadesi gelen − ödediği', p.gecikmis, yuv(p.vadesiGelen - 5000));
  T.esit('tahsilat önce eski taksite: Eylül tam', p.sira[0].odenen, yuv(P * 0.4));
  T.esit('kalan = toplam − ödediği', p.kalan, yuv(p.toplam - 5000));
  T.esit('senin payın %60', x.benimPayim, 0.6);
  k.paylar[0].bas = '2026-12-15';
  T.esit('Aralık\'tan başlarsa gecikme yok', durum(k).paylar[0].gecikmis, 0);
}

/* 15. taksit birikimden düşülür, geri alınınca iade */
{
  d.savings = [{ id: 'b1', name: 'Vadesiz', amount: 50000, currency: 'TRY' }];
  d.krediler = [{ id: 'kr2', ad: 'Test', ...taban, odemeTipi: 'esit', ilkTaksit: '2026-11-10', otomatik: false, odenen: {}, odemeHesabi: 'birikim:b1', hesapBas: '2026-11-01', dusulen: {} }];
  o.veri(d);
  o.calistir('krediHesapIsle()');
  T.esit('ödenmeden düşülmez', o.calistir('D.savings[0].amount'), 50000);
  o.calistir(`D.krediler[0].odenen[1] = 1; krediHesapIsle()`);
  T.esit('ödendi → taksit kadar düşer', o.calistir('D.savings[0].amount'), yuv(50000 - 10593.48));
  o.calistir('krediHesapIsle()');
  T.esit('ikinci kez düşülmez', o.calistir('D.savings[0].amount'), yuv(50000 - 10593.48));
  o.calistir(`delete D.krediler[0].odenen[1]; krediHesapIsle()`);
  T.esit('ödendi geri alınınca iade', o.calistir('D.savings[0].amount'), 50000);
  o.calistir(`D.krediler[0].hesapBas = '2026-12-01'; D.krediler[0].odenen[1] = 1; krediHesapIsle()`);
  T.esit('hesap bağlanmadan önceki taksit düşülmez', o.calistir('D.savings[0].amount'), 50000);
}

/* 16. bankayla eşitleme: bankanın rakamı formülden bağımsız hesaplandı */
{
  const coz = (k, h, bugun = '2026-11-18') => { o.ctx.__k = k; o.ctx.__h = h; return o.calistir(`krediBankaCoz(__k, __h, '${bugun}')`); };
  const uygula = (k, c) => durum({ ...k, bankaAyar: c.ayar });
  const k = { ...taban, odemeTipi: 'esit' };
  /* vergisiz banka: P = 100.000 × 0,03 / (1 − 1,03^−12) */
  const P = yuv(100000 * 0.03 / (1 - Math.pow(1.03, -12)));
  let c = coz(k, { toplam: 120554.5 });
  T.dogru('sebep: vergi faize dahil', c.ayar && c.ayar.sebepBulundu && /vergiler/.test(c.ayar.neden), JSON.stringify(c.hata));
  T.esit('toplam kuruşuna bankanınki', uygula(k, c).toplamOdeme, 120554.5);
  T.esit('taksit bankanınki', uygula(k, c).plan[3].taksit, P);
  T.esit('anaparalar toplamı yine çekilen', topla(uygula(k, c).plan, 'anapara'), 100000);
  T.esit('girilen faiz değişmez, bilgi değişince eşitleme devreden çıkar', durum({ ...k, faiz: 3.1, bankaAyar: c.ayar }).toplamOdeme, durum({ ...k, faiz: 3.1 }).toplamOdeme);

  const g = { ...k, kullandirim: '2026-11-01' };                      // 44 gün → ilk taksit fazladan 1.820
  c = coz(g, { toplam: durum(k).toplamOdeme, taksit: 10593.48 });
  T.dogru('sebep: ilk ay gün farkı', c.ayar.sebepBulundu && /ilk ayı tam ay/.test(c.ayar.neden));
  T.esit('ilk taksit de normal', uygula(g, c).plan[0].taksit, 10593.48);
  const ek = { ...k, aylikEk: 150 };
  T.dogru('sebep: sigorta bankanın rakamında yok', /sigorta/.test(coz(ek, { toplam: 127121.8 }).ayar.neden));
  T.dogru('sebep: yıllık faiz yazılmış', /yıllık/.test(coz({ ...k, faiz: 36 }, { toplam: 127121.8 }).ayar.neden));
  /* ilk ay faizi bütün taksitlere yayılan banka: P = A(1 + r'·44/30) / (1 + a(11)) */
  const rb = 0.039, Py = yuv(100000 * (1 + rb * 44 / 30) / (1 + (1 - Math.pow(1 + rb, -11)) / rb));
  c = coz(g, { toplam: yuv(Py * 12), taksit: Py });
  T.dogru('sebep: gün farkı eşit yayılmış', c.ayar.sebepBulundu && /eşit yayıyor/.test(c.ayar.neden));
  T.dogru('bütün taksitler eşit ve bankanınki', uygula(g, c).plan.slice(0, 11).every(z => Math.abs(z.taksit - Py) < 0.011));
  T.esit('toplam da aynı', uygula(g, c).toplamOdeme, yuv(Py * 12));

  /* bilinmeyen sebep: her ödeme şeklinde toplam yine tutar */
  for (const tip of ['esit', 'azalan', 'balon']) for (const T0 of [109876.54, 131313.13]) {
    const kk = { ...taban, odemeTipi: tip, balon: tip === 'balon' ? 20000 : 0, kullandirim: '2026-11-10', odemesizAy: tip === 'esit' ? 2 : 0 };
    c = coz(kk, { toplam: T0 });
    T.dogru(`${tip} ${T0}: sebep uydurulmaz`, c.ayar && !c.ayar.sebepBulundu, c.hata);
    const x = uygula(kk, c);
    T.esit(`${tip} ${T0}: toplam eşit`, x.toplamOdeme, T0);
    T.esit(`${tip} ${T0}: anapara korunur`, topla(x.plan, 'anapara'), 100000);
    T.dogru(`${tip} ${T0}: son bakiye 0, eksi faiz yok`, x.plan[x.adet - 1].kalan === 0 && x.plan.every(z => z.faiz >= 0));
  }
  /* taksit + farklı ilk taksit */
  c = coz(k, { taksit: 10300, toplam: 124400 });
  T.esit('fark ilk taksitte', uygula(k, c).plan[0].taksit, 11100);
  T.esit('diğer taksitler bankanınki', uygula(k, c).plan[5].taksit, 10300);
  T.esit('toplam bankanınki', uygula(k, c).toplamOdeme, 124400);
  /* yalnız taksit */
  T.esit('yalnız taksit yazılınca', uygula(k, coz(k, { taksit: 10100 })).plan[4].taksit, 10100);
  /* kalan toplam: 6 taksit ödenmiş */
  const y = { ...k, ilkTaksit: '2026-06-10' };
  c = coz(y, { toplam: 60277.26, kapsam: 'kalan' });
  T.esit('kalan ödeme bankanınki', uygula(y, c).kalanTutar, 60277.26);
  T.esit('ödenmemiş taksit sayısı aynı', uygula(y, c).kalanAdet, 6);
  /* 120 ay konut ve ara ödemeli kredi */
  const konut = { ...taban, anapara: 2000000, faiz: 2.5, vade: 120, kkdf: 0, bsmv: 0, odemeTipi: 'esit' };
  T.esit('120 ay: toplam eşit', uygula(konut, coz(konut, { toplam: 6100000 })).toplamOdeme, 6100000);
  const ar = { ...k, araOdemeler: [{ id: 'a', tarih: '2027-03-20', tutar: 30000, mod: 'taksit' }] };
  T.esit('ara ödemeli kredide toplam eşit', uygula(ar, coz(ar, { toplam: 119000 })).toplamOdeme, 119000);
  /* hatalar */
  T.dogru('toplam anaparadan küçükse uyarır', /altında/.test(coz(k, { toplam: 90000 }).hata));
  T.dogru('taksit × vade tutmuyorsa vadeyi söyler', /24 taksit/.test(coz(k, { taksit: 10000, toplam: 240000 }).hata));
  T.dogru('boş hedef', !!coz(k, {}).hata);
}

/* 17. kredi ortağı: pay matematiği ve ay tikleri */
{
  const x = durum({ ...taban, odemeTipi: 'esit' });
  o.ctx.__x = x;
  const oran = (v, bas = '') => o.calistir(`krediPayOrani(__x, ${v}, '${bas}')`);
  T.esit('50.000 / 100.000 → yarısı', oran(50000), 0.5);
  o.ctx.__x = durum({ ...taban, odemeTipi: 'esit', eleGecen: 96000 });
  T.dogru('kesinti varsa hesaba geçene göre', Math.abs(oran(48000) - 0.5) < 1e-9);
  /* sonradan ortak: ödeyeceklerinin kredi faiziyle bugünkü değeri = verilen para */
  o.ctx.__x = x;
  const bas = x.plan[4].tarih, or2 = oran(30000, bas);
  const bd = x.plan.slice(4).reduce((a, s, i) => a + s.taksit * or2 / Math.pow(1.039, i + 1), 0);
  T.dogru('sonradan ortak: verilen para faiziyle tam döner', Math.abs(bd - 30000) < 1, String(bd));

  d.savings = [{ id: 'b1', name: 'Vadesiz', amount: 1000, currency: 'TRY' }];
  d.krediler = [{ id: 'kr3', ad: 'Ortaklı', ...taban, odemeTipi: 'esit', ilkTaksit: '2026-10-15', odenen: {}, araOdemeler: [], dusulen: {},
    paylar: [{ id: 'p1', kisi: 'Annem', verilen: 50000, oran: 0.5, oranElle: false, bas: '', hedef: 'birikim:b1', tahsilatlar: [] }] }];
  o.veri(d);
  const pd = () => o.calistir('krediDurum(D.krediler[0], "2026-11-18").paylar[0]');
  const tik = (no) => o.calistir(`try { krediPayTik(D.krediler[0], D.krediler[0].paylar[0], ${no}) } catch (e) { if (!/toast|classList|innerHTML|querySelector|null|undefined/.test(e.message)) throw e; }`);
  const ay = pd().sira[0].beklenen;
  T.esit('her ay payı taksitin yarısı', ay, 5296.74);
  T.esit('12 ay', pd().sira.length, 12);
  tik(2);
  T.dogru('Kasım tiki yalnız Kasım\'ı kapatır (Ekim açık kalır)', pd().sira[1].odendi && !pd().sira[0].odendi && pd().sira[0].gecikti);
  T.esit('bekleyen = Ekim', pd().gecikmis, ay);
  T.esit('tik parayı seçilen birikime ekler', o.calistir('D.savings[0].amount'), yuv(1000 + ay));
  tik(2);
  T.dogru('tekrar tıklayınca tik kalkar', !pd().sira[1].odendi && pd().tahsil === 0);
  T.esit('birikim eski hâline döner', o.calistir('D.savings[0].amount'), 1000);
  o.calistir(`krediPayTahsilEkle(D.krediler[0].paylar[0], { at: 1, tutar: 2000, hedef: 'yok' })`);
  T.esit('kısmi ödeme eski aya yazılır', pd().sira[0].kalan, yuv(ay - 2000));
  tik(1);
  T.dogru('kısmi ayda tik yalnız kalanı tamamlar', pd().sira[0].odendi && Math.abs(pd().tahsil - ay) < 0.011);
  tik(5);
  T.esit('gelecek ay tiki: kalan borç düşer', pd().kalan, yuv(pd().toplam - 2 * ay));
  /* ortağın payı bankaya eşitlenen taksitle değişir */
  o.calistir(`D.krediler[0].paylar[0].tahsilatlar = []; D.krediler[0].bankaAyar = krediBankaCoz(D.krediler[0], { toplam: 120554.5 }, '2026-11-18').ayar`);
  T.esit('banka eşitlemesi ortağa da yansır', pd().sira[3].beklenen, 5023.11);
  /* senin erken ödemen ortağın borcunu azaltmaz */
  const t0 = pd().toplam;
  o.calistir(`D.krediler[0].araOdemeler = [{ id: 'a', tarih: '2026-12-20', tutar: 40000, mod: 'taksit' }]`);
  T.esit('ara ödeme ortağın toplamını değiştirmez', pd().toplam, t0);
  o.calistir(`D.krediler[0].kapandi = { tarih: '2026-12-20' }`);
  T.esit('kredi kapansa da ortağın borcu sürer', pd().toplam, t0);
  o.calistir(`D.krediler[0].kapandi = null; D.krediler[0].araOdemeler = []; RENDER_TIK++`);
  const h = o.calistir('krediOrtaklarKarti()');
  T.esit('ekranda her ay için bir tik', (h.match(/data-krtik=/g) || []).length, 12);
  T.dogru('hatırlatma planı hatasız', o.calistir('hatirlatPlaniHesapla()').some(z => z.key.startsWith('kredipay:')));
}

/* ---------- faiz aylık ya da yıllık yazılır ---------- */
{
  const js = (k) => o.calistir(k);
  T.esit('yıllık 38,28 = aylık 3,19', js(`krediFaizAylik(38.28, 'yil')`), 3.19);
  T.esit('aylık olduğu gibi kalır', js(`krediFaizAylik(3.19, 'ay')`), 3.19);
  T.esit('tür yoksa aylık (eski kayıtlar)', js(`krediFaizAylik(3.19) + '|' + krediFaizYaz(3.19)`), '3.19|3.19');
  T.dogru('boş faiz boş kalır', js(`krediFaizAylik(null, 'yil') === null && krediFaizAylik('', 'ay') === null && krediFaizYaz(null, 'yil') === null`));
  T.esit('sıfır faiz sıfırdır', js(`krediFaizAylik(0, 'yil')`), 0);
  T.dogru('her yıllık oran kaydedilip açılınca aynı görünür', js(`(() => { for (let i = 0; i <= 12000; i++) { const y = i / 100; if (krediFaizYaz(krediFaizAylik(y, 'yil'), 'yil') !== y) return false; } return true; })()`));
  T.dogru('her aylık oran türü değişip dönünce aynı kalır', js(`(() => { for (let i = 0; i <= 1000; i++) { const a = i / 100; if (krediFaizAylik(krediFaizYaz(a, 'yil'), 'yil') !== a) return false; } return true; })()`));
  const top = (f) => js(`krediDurum({ anapara: 250000, vade: 36, faiz: ${f}, kkdf: 15, bsmv: 15, odemeTipi: 'esit', ilkTaksit: '2027-01-15', otomatik: true }, '2026-12-24').toplamOdeme`);
  T.esit('yıllık yazılan kredinin toplamı aylıkla kuruşuna aynı', top(`krediFaizAylik(38.28, 'yil')`), top('3.19'));
  /* formda tür değişince */
  const iz = (ilk, girilen, a, b) => js(`(() => { const f = krFaizTurIzle('${a}', [{ k: 'faizG', v: ${ilk} }]); return f({ faizG: ${girilen}, faizTur: '${b}' }).faizG; })()`);
  T.esit('kayıtlı 3,19 aylık → yıllık seçilince 38,28', iz(3.19, 3.19, 'ay', 'yil'), 38.28);
  T.esit('yeni yazılan 38 olduğu gibi kalır', iz(3.19, 38, 'ay', 'yil'), 38);
  T.esit('boş formda yazılan 38 olduğu gibi kalır', iz(null, 38, 'ay', 'yil'), 38);
  T.esit('ileri geri çevirmek sayıyı bozmaz', js(`(() => { const f = krFaizTurIzle('ay', [{ k: 'faizG', v: 3.19 }]); let x = 3.19; for (let i = 0; i < 6; i++) x = f({ faizG: x, faizTur: i % 2 ? 'ay' : 'yil' }).faizG; return x; })()`), 3.19);
  T.dogru('ters tür uyarısı', js(`!!krFaizUyari(3.19, 'yil') && !!krFaizUyari(38, 'ay') && !krFaizUyari(38, 'yil') && !krFaizUyari(3.19, 'ay')`));
}

process.exit(T.bitir() ? 1 : 0);
