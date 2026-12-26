/* Littera — depozito (src/bolumler/10b-depozito.js).  Çalıştır:  node test/depozito-test.js */
'use strict';
const { ortamKur, testci } = require('./ortam.js');
const o = ortamKur(), T = testci('depozito'), js = (k) => o.calistir(k);
o.bugun('2026-11-18');
const d = js('JSON.parse(JSON.stringify(DEFAULT_DATA))');
d.savings = [{ id: 'b1', name: 'Kenar', amount: 50000, currency: 'TRY' }, { id: 'usd', name: 'Dolar', amount: 1000, currency: 'USD' }];
d.settings.cuzdanBaslangic = 5000;
o.veri(d);
const nv = () => js('netVarlik()'), bir = () => js('D.savings[0].amount'), cuz = () => js('cuzdanBakiye()');
const net0 = nv().net;

/* verdim: birikimden */
js(`depozitoKaydet({ yon: 'verdim', ad: 'Ev', kisi: 'Ev sahibi', tutar: 30000, currency: 'TRY', tarih: '2026-11-01', iadeTarihi: '2026-11-25', hesap: 'birikim:b1' })`);
T.esit('birikimden düşer', bir(), 20000);
T.esit('net varlık değişmez (para hâlâ senin)', nv().net, net0);
T.esit('varlıkta görünür', nv().depVerilen, 30000);
T.esit('harcama sayılmaz', js(`JSON.stringify(butceHarcamalari('2026-11'))`), '{}');
js(`depozitoKaydet({ ...depBul(D.depozitolar[0].id), tutar: 25000 }, D.depozitolar[0])`);
T.esit('düzenleyince eski etki geri alınıp yenisi işlenir', bir(), 25000);
T.dogru('birikim yetmezse söyler', !!js(`depHesapHata('birikim:b1', 'TRY', -1, 60000)`));
T.dogru('düzenlemede eski tutar hesaba katılır', js(`depHesapHata('birikim:b1', 'TRY', -1, 50000, D.depozitolar[0].bag)`) === null);
T.dogru('birim uyuşmazlığı söylenir', !!js(`depHesapHata('birikim:usd', 'TRY', -1, 10)`) && !!js(`depHesapHata('cuzdan', 'USD', -1, 10)`));

/* takvim ve hatırlatma */
T.esit('iade günü takvimde', js(`paraVadeleri('2026-11-25').filter(z => z.tur === 'depozito' && z.yon === 'giren' && z.tutar === 25000).length`), 1);
T.esit('iki hatırlatma', js(`hatirlatPlaniHesapla().filter(z => z.key.startsWith('depozito:')).length`), 2);

/* kısmi iade + kesinti */
js(`depozitoIadeEkle(D.depozitolar[0], { tutar: 10000, kesinti: 0, tarih: '2026-11-18', hesap: 'birikim:b1' })`);
T.esit('kısmi iade: kalan', js('depozitoNormal(D.depozitolar[0]).kalan'), 15000);
T.esit('kısmi iade birikime girer', bir(), 35000);
js(`depozitoIadeEkle(D.depozitolar[0], { tutar: 12000, kesinti: 3000, neden: 'boya', tarih: '2026-11-18', hesap: 'cuzdan' })`);
T.dogru('iade + kesinti ile kapanır', js('depozitoNormal(D.depozitolar[0]).bitti'));
T.esit('cüzdana girer', cuz(), 17000);
T.esit('gelir sayılmaz', js(`ozetGelir('2026-11').toplam`), 0);
T.esit('kapanınca hatırlatma düşer', js(`hatirlatPlaniHesapla().filter(z => z.key.startsWith('depozito:')).length`), 0);
js(`depozitoIadeSil(D.depozitolar[0], D.depozitolar[0].iadeler[1].id)`);
T.esit('iade geri alınınca cüzdan ve kalan döner', cuz() + '|' + js('depozitoNormal(D.depozitolar[0]).kalan'), '5000|15000');

/* süren silinince etkiler geri alınır, kapanan silinince para yerinde kalır */
js('depozitoSil(D.depozitolar[0])');
T.esit('süren silindi: birikim başa döner', bir(), 50000);
js(`depozitoKaydet({ yon: 'verdim', ad: 'Araç', tutar: 1000, tarih: '2026-11-02', hesap: 'cuzdan' })`);
T.esit('cüzdandan çıkar', cuz(), 4000);
T.esit('cüzdanda harcama değil transfer', js(`nakitOzet(D.nakitHarcamalar, '2026-11').ayHarcama + '|' + nakitOzet(D.nakitHarcamalar, '2026-11').ayTransfer`), '0|1000');
js(`depozitoIadeEkle(D.depozitolar[0], { tutar: 800, kesinti: 200, tarih: '2026-11-18', hesap: 'cuzdan' }); depozitoSil(D.depozitolar[0])`);
T.esit('kapanan silindi: kesinti geri gelmez', cuz(), 4800);
T.esit('cüzdan kaydı silinmiş depozito diye görünür', js('nakitEtkiEtiket(D.nakitHarcamalar[0].etki)'), 'silinmiş depozito');

/* aldım */
const net1 = nv().net;
js(`depozitoKaydet({ yon: 'aldim', ad: 'Kiracı', tutar: 20000, tarih: '2026-11-02', hesap: 'birikim:b1' })`);
T.esit('birikime girer', bir(), 70000);
T.esit('yükümlülükte', nv().depAlinan, 20000);
T.esit('aldığın depozito seni zengin göstermez', nv().net, net1);
js(`depozitoIadeEkle(D.depozitolar[0], { tutar: 20000, tarih: '2026-11-18', hesap: 'birikim:b1' })`);
T.esit('geri verince birikimden çıkar', bir(), 50000);

/* eski depozito: sadece kayıt */
js(`depozitoKaydet({ yon: 'verdim', ad: '<b>x', tutar: 500, tarih: '2020-01-01', hesap: 'yok' })`);
T.esit('sadece kaydet hiçbir hesabı oynatmaz', bir() + '|' + cuz(), '50000|4800');
T.dogru('ekran çizilir, ad kaçışlı', js('depozitoKarti()').includes('&lt;b&gt;x') && !js('depozitoKarti()').includes('<b>x'));
js('delete D.depozitolar');
T.dogru('eski veride alan yoksa sorun çıkmaz', js('depozitoOzet().hepsi.length') === 0 && js('depozitoKarti()').length > 0);

/* ---------- kredide bankada bloke duran para ---------- */
js(`D.depozitolar = []; D.krediler = [{ id: 'k', ad: 'Ev', banka: 'Banka', tur: 'ihtiyac', odemeTipi: 'esit', anapara: 100000, vade: 12, faiz: 3, kkdf: 15, bsmv: 15, ilkTaksit: '2026-12-15', otomatik: true, isGunu: false, odenen: {}, paylar: [], araOdemeler: [] }]; RENDER_TIK++`);
const kd = () => js("krediDurum(D.krediler[0], '2026-11-18')");
const x0 = kd(), n0 = nv().net;
js(`D.krediler[0].bloke = 10000; krediBlokeEsitle(D.krediler[0]); RENDER_TIK++`);
const x1 = kd();
T.esit('bloke: taksitler ve maliyet değişmez', x1.toplamOdeme + '|' + x1.gercekMaliyet + '|' + x1.kesinti, x0.toplamOdeme + '|' + x0.gercekMaliyet + '|' + x0.kesinti);
T.dogru('gerçek yıllık oran yükselir', x1.ymo.yillik > x0.ymo.yillik);
{ /* bağımsız denetim: 90.000 al, taksitleri öde, sonda 10.000 geri al */
  const r = x1.ymo.aylik / 100, bd = x1.plan.reduce((a, s, i) => a + s.taksit / Math.pow(1 + r, i + 1), 0) - 10000 / Math.pow(1 + r, 12);
  T.esit('oran nakit akışını sıfırlar', bd, 90000);
}
T.esit('net varlıkta varlık', nv().net - n0, 10000);
T.esit('tarih boşsa son taksit günü', js('depozitoOzet().acik[0].iadeTarihi'), x1.sonTaksit);
T.esit('o gün takvimde', js(`paraVadeleri('${x1.sonTaksit}').filter(z => z.tur === 'depozito').length`), 1);
js(`D.krediler[0].blokeTarih = '2026-11-30'; krediBlokeEsitle(D.krediler[0]); RENDER_TIK++`);
T.esit('düzenleyince ikinci kayıt açılmaz', js('D.depozitolar.length + D.depozitolar[0].iadeTarihi'), '12026-11-30');
T.esit('hatırlatma adı', js(`hatirlatPlaniHesapla().find(z => z.key.startsWith('depozito:')).baslik`), 'Ev blokesi: iadeye 3 gün');
T.dogru('kredi kartında düğme, depozitoda Sil yok', js('krediKarti(kredilerHesapli()[0])').includes('data-depiade') && !js('depozitoKarti()').includes('data-depsil'));
const b0 = bir();
js(`depozitoIadeEkle(D.depozitolar[0], { tutar: 9500, kesinti: 500, tarih: '2026-11-18', hesap: 'birikim:b1' }); RENDER_TIK++`);
T.esit('geri alınca birikime girer ve kapanır', (bir() - b0) + '|' + js('depozitoNormal(D.depozitolar[0]).bitti'), '9500|true');
T.dogru('kredi kartında "geri alındı"', js('krediBlokeSatiri(D.krediler[0])').includes('geri alındı ✓'));
js('D.krediler[0].bloke = 0; krediBlokeEsitle(D.krediler[0])');
T.esit('bloke silinince kayıt kalkar', js('D.depozitolar.length'), 0);

process.exit(T.bitir() ? 1 : 0);
