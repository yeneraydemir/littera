/* ============================================================
   Littera — "Söyle, kaydedeyim" (src/komut.js) testleri
   Kurallar:
     • cümle işlemlere bölünür (", " · "ve" · nokta); her parçada tutar, tür, kaynak, kategori bulunur
     • sayılar: 14000 · 14.000 · 14 bin · on dört bin · bin beş yüz · iki buçuk bin; taksit sayısı tutar sanılmaz
     • kart borcu ödemesi, harcama (cüzdan / kart / taksit), cüzdana giriş (maaş, ATM, avans) ayrılır
     • adı geçmeyen kart / kaynak "tahmin" olarak işaretlenir; anlaşılmayan parça ayrıca söylenir
     • kayıt öncesi kontrol: kart limiti, güncel borçtan fazla ödeme; kaydedilen her şey geri alınabilir
   Çalıştır:  node test/komut-test.js
   ============================================================ */
'use strict';
const { ortamKur, testci } = require('./ortam.js');
const o = ortamKur();
const T = testci('söyle, kaydedeyim');
o.bugun('2026-12-04');
const d = o.calistir('JSON.parse(JSON.stringify(DEFAULT_DATA))');
d.cards = [
  { id: 'k1', name: 'Bonus', bank: 'isbank', limit: 50000, statementDate: '2026-01-05', dueDate: '2026-01-15',
    defter: { v: 3, baslangicAy: '2026-11', acilis: { donemBorcu: 20000, asgari: 4000, kesimSonrasi: 3000 }, islemler: [], asgariSabit: {} } },
  { id: 'k2', name: 'Maximum Kart', bank: 'isbank', limit: 1000, statementDate: '2026-01-12', dueDate: '2026-01-22', defter: { v: 3, acilis: {}, islemler: [], asgariSabit: {} } }
];
d.savings = [{ id: 's1', name: 'Nakit', amount: 50000, currency: 'TRY' }, { id: 's2', name: 'Altın hesabı', amount: 1000, currency: 'TRY' }];
d.settings.hizliSonKaynak = 'cuzdan';
o.veri(d);
const js = (k) => o.calistir(k);
const coz = (m) => js(`komutCozumle(${JSON.stringify(m)})`);

/* ---------- 1. sayılar ---------- */
const say = (m) => js(`komutSayilastir(${JSON.stringify(m.split(' '))}).join(' ')`);
T.esit('on dört bin', say('on dört bin lira'), '14000 lira');
T.esit('14 bin', say('14 bin'), '14000');
T.esit('bin beş yüz', say('bin beş yüz'), '1500');
T.esit('iki buçuk bin', say('iki buçuk bin'), '2500');
T.esit('yirmi beş', say('yirmi beş'), '25');
T.esit('"bir kahve" sayı değil', say('bir kahve'), 'bir kahve');
T.esit('14.000,50', js(`komutRakam('14.000,50')`), 14000.5);

/* ---------- 2. kullanıcının örneği ---------- */
{
  const z = coz('kredi kartı borcu ödedim 14000₺, 500₺ market alışverişi yaptım');
  T.esit('iki işlem anlaşıldı', z.eylemler.length, 2);
  T.esit('1: kart borcu ödemesi 14.000', `${z.eylemler[0].tur} ${z.eylemler[0].tutar}`, 'odeme 14000');
  T.esit('kart adı geçmedi → borcu olan kart seçildi', z.eylemler[0].kartId, 'k1');
  T.dogru('iki kart var → kart tahmin', z.eylemler[0].tahmin.includes('kart'));
  T.esit('2: 500 market harcaması', `${z.eylemler[1].tur} ${z.eylemler[1].tutar} ${z.eylemler[1].kategori}`, 'harcama 500 market');
  T.esit('başlık', z.eylemler[1].baslik, 'Market alışverişi');
  T.esit('kaynak söylenmedi → kredi kartı, hangi kart tahmin', `${z.eylemler[1].kaynak.startsWith('kart:')} ${z.eylemler[1].tahmin.includes('kart')}`, 'true true');
  const su = coz('10tl ye su aldım').eylemler[0];
  T.esit('"10tl ye su aldım" → 10 TL market, kredi kartından', `${su.tutar} ${su.kategori} ${su.baslik} ${su.kaynak}`, `10 market Su kart:${js('komutVarsayilanKart().id')}`);
  T.esit('"nakit" denirse cüzdandan', coz('nakit 10 tl su').eylemler[0].kaynak, 'cuzdan');
  js(`D.settings.hizliSonKaynak = 'kart:k1'`);
  T.esit('son kullandığın kart varsayılan olur', coz('10 tl su').eylemler[0].kaynak, 'kart:k1');
  js(`D.settings.hizliSonKaynak = 'cuzdan'`);
  const sc = coz('25 liraya simit ve çay');
  T.esit('"simit ve çay" tek harcama', `${sc.eylemler.length} ${sc.eylemler[0].baslik} ${sc.anlasilmayan.length}`, '1 Simit, çay 0');
}

/* ---------- 3. diğer kalıplar ---------- */
{
  const a = coz('Bonus kartla 3 taksit 6.000 TL telefon aldım ve nakit 80 lira kahve').eylemler;
  T.esit('taksitli kart harcaması', `${a[0].kaynak} ${a[0].adet} ${a[0].tutar} ${a[0].kategori} ${a[0].baslik}`, 'kart:k1 3 6000 alisveris Telefon');
  T.esit('nakit kahve', `${a[1].kaynak} ${a[1].tutar} ${a[1].kategori}`, 'cuzdan 80 kafe');
  const m = coz('maaş yattı 45 bin').eylemler[0];
  T.esit('maaş → cüzdana giriş', `${m.tur} ${m.tutar} ${m.kategori}`, 'giris 45000 maasNakit');
  T.esit('ATM', coz("ATM'den 2.000 çektim").eylemler[0].kategori, 'atm');
  const av = coz("Maximum'dan 3000 nakit avans çektim").eylemler[0];
  T.esit('nakit avans adı geçen karttan', `${av.tur} ${av.etki}`, 'giris kartAvans:k2');
  const as = coz("Bonus'un asgarisini ödedim").eylemler[0];
  T.esit('tutarsız "asgariyi ödedim" → kalan asgari', `${as.tutar} ${as.tutarNot}`, '4000 kalan asgari');
  T.esit('ödemenin kaynağı: adı geçen birikim', coz('14.000TL kart ödemesi yaptım Altın hesabından').eylemler[0].cikis, 'b:s2');
  T.esit('yazıyla tutar', coz('bin beş yüz liralık benzin aldım').eylemler[0].tutar, 1500);
  T.esit('"taksi" ≠ "taksit"', coz('Bonus ile 3 taksit 900 lira ayakkabı').eylemler[0].kategori, 'alisveris');
  T.esit('fatura geldi → harcama, giriş değil', coz('fatura geldi 650 TL elektrik').eylemler[0].tur, 'harcama');
  const k = coz('300 lira taksi, kartla').eylemler;
  T.esit('ayrı söylenen "kartla" önceki harcamaya bağlanır', `${k.length} ${k[0].kaynak}`, `1 kart:${js('komutVarsayilanKart().id')}`);
  const n = coz('bugün hava güzel');
  T.esit('anlaşılmayan söylenir', `${n.eylemler.length} ${n.anlasilmayan[0]}`, '0 bugün hava güzel');
  T.esit('gün sayısı tutar sanılmaz', coz('3 gün önce 250 lira eczane').eylemler[0].tutar, 250);
}

/* ---------- 4. kontrol ve kayıt ---------- */
{
  T.dogru('limiti aşan harcama kaydedilmez', !!js(`komutKontrol({ tur: 'harcama', tutar: 5000, kaynak: 'kart:k2', adet: 1 })`));
  T.dogru('güncel borçtan fazla ödeme kaydedilmez', /fazlası ödenemez/.test(js(`komutKontrol({ tur: 'odeme', tutar: 999999, kartId: 'k1', cikis: '' })`)));
  const x0 = js(`kartMotor(D.cards[0])`), cz0 = js('cuzdanBakiye()'), b0 = js(`D.savings[0].amount`);
  js(`globalThis.__s = komutUygula(komutCozumle('kredi kartı borcu ödedim 14000₺, 500₺ market alışverişi yaptım').eylemler)`);
  T.esit('iki kayıt yapıldı', js('__s.filter(r => !r.hata).length'), 2);
  T.dogru('sonuçta ödemenin nereden düştüğü yazıyor', /Nakit birikiminden/.test(js('__s[0].yazi')));
  T.esit('kart borcu 14.000 azaldı', js(`kartMotor(D.cards[0]).guncelBorc`), x0.guncelBorc - 14000);
  T.esit('ödeme Nakit birikiminden düştü', js(`D.savings[0].amount`), b0 - 14000);
  T.esit('cüzdana dokunulmadı (kart söylenmedi → kredi kartı)', js('cuzdanBakiye()'), cz0);
  T.dogru('500 market karta yazıldı', js(`D.cards.some(c => c.defter.islemler.some(r => r.tur === 'harcama' && r.tutar === 500 && r.kategori === 'market'))`));
  js(`__s.slice().reverse().forEach(r => r.geriAl())`);
  T.esit('geri al: kart borcu eski haline döndü', js(`kartMotor(D.cards[0]).guncelBorc`), x0.guncelBorc);
  T.esit('geri al: birikim eski haline döndü', js(`D.savings[0].amount`), b0);
  T.esit('geri al: cüzdan eski haline döndü', js('cuzdanBakiye()'), cz0);
  js(`globalThis.__s = komutUygula(komutCozumle('Bonus kartla 3 taksit 6.000 TL telefon aldım').eylemler)`);
  T.esit('taksitli harcama karta 3 taksit yazıldı', js(`D.cards[0].defter.islemler.filter(r => r.tur === 'harcama').map(r => r.adet + ' ' + r.tutar + ' ' + r.baslik).join()`), '3 6000 Telefon');
}

/* ---------- 5. onaysız kayıt: sorunsuz işlem doğrudan kaydedilir, sorunlu olan bekler ---------- */
{
  const z = js(`(() => { const z = komutCozumle('Maximum kartla 5000 telefon aldım, 80 lira kahve nakit'); return z.eylemler.map(e => !!komutKontrol(e)); })()`);
  T.esit('limit aşan sorunlu, nakit kahve sorunsuz', JSON.stringify(z), '[true,false]');
}

/* ---------- 6. onay kartı (yalnız sorunlu işlem için) ---------- */
{
  const h = js(`komutOnayHTML(komutCozumle('kredi kartı borcu ödedim 14000₺, 500₺ market alışverişi yaptım'))`);
  T.dogru('onay kartında iki işlem', /2 işlem anlaşıldı/.test(h) && /Kart borcu ödemesi/.test(h) && /Harcama/.test(h));
  T.dogru('tahmin edilen alanlar işaretli', /class="tahmin"/.test(h));
}

process.exit(T.bitir() ? 1 : 0);
