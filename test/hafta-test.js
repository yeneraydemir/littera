/* ============================================================
   Littera — Takvim "7 gün · saat saat" (src/bolumler/06b-hafta-saat.js) testleri
     • saati olan görev/etkinlik saat çizelgesine, olmayan "gün boyu" satırına
     • çakışan bloklar yan yana şeritlere bölünür
     • tekrar eden açık görev sonraki günlerde de görünür; tarihi geçmiş açık görev bugüne düşer
     • kart 7 gün çizer ve bugün içindeyse "şu an" çizgisi vardır
   Çalıştır:  node test/hafta-test.js
   ============================================================ */
'use strict';
const { ortamKur, testci } = require('./ortam.js');
const o = ortamKur();
const T = testci('7 gün · saat saat');
o.bugun('2026-12-08');
const d = o.calistir('JSON.parse(JSON.stringify(DEFAULT_DATA))');
const G = (title, due, time, sure, ek = {}) => ({ id: title, title, due, time, sure, priority: 'normal', repeat: 'none', done: false, ...ek });
d.tasks = [
  G('rapor', '2026-12-08', '10:00', 120),
  G('toplanti', '2026-12-08', '11:00', 60),
  G('ogle', '2026-12-08', '13:00', 30),
  G('saatsiz', '2026-12-08', '', 60),
  G('yuruyus', '2026-12-08', '07:30', 45, { repeat: 'daily' }),
  G('haftalik', '2026-12-08', '09:00', 60, { repeat: 'weekly' }),
  G('eski', '2026-12-05', '', 60)
];
d.events = [{ id: 'e1', title: 'Dişçi', date: '2026-12-09', time: '15:00', sure: 90, type: 'diger', priority: 'normal' }];
o.veri(d);
const js = (k) => o.calistir(k);
const gun = (iso) => js(`haftaSaatGunu('${iso}', '2026-12-08')`);

const g0 = gun('2026-12-08');
const bul = (l, id) => l.find(x => x.id === id);
T.esit('saatli görevler çizelgede', g0.saatli.map(x => x.id).join(','), 'yuruyus,haftalik,rapor,toplanti,ogle');
T.dogru('saatsiz görev gün boyu satırında', !!bul(g0.gunBoyu, 'saatsiz'));
T.dogru('tarihi geçmiş açık görev bugünün gün boyu satırında, gecikti işaretli', bul(g0.gunBoyu, 'eski') && bul(g0.gunBoyu, 'eski').gecikti);
T.esit('10:00 → 600. dakika, 2 saat', `${bul(g0.saatli, 'rapor').bas} ${bul(g0.saatli, 'rapor').sure}`, '600 120');
T.esit('çakışan rapor ve toplantı iki şeride bölünür', `${bul(g0.saatli, 'rapor').seritSay} ${bul(g0.saatli, 'rapor').serit} ${bul(g0.saatli, 'toplanti').serit}`, '2 0 1');
T.esit('çakışmayan öğle tek şerit', bul(g0.saatli, 'ogle').seritSay, 1);

const g1 = gun('2026-12-09');
T.dogru('her gün tekrar eden görev yarın da görünür (tekrar)', bul(g1.saatli, 'yuruyus') && bul(g1.saatli, 'yuruyus').tekrar);
T.dogru('haftalık görev yarın görünmez', !bul(g1.saatli, 'haftalik'));
T.dogru('haftalık görev 7 gün sonra görünür', !!bul(gun('2026-12-15').saatli, 'haftalik'));
T.dogru('etkinlik saatine yerleşir', bul(g1.saatli, 'e1') && bul(g1.saatli, 'e1').bas === 900 && bul(g1.saatli, 'e1').sure === 90);
T.dogru('geciken görev yalnız bugüne düşer', !bul(g1.gunBoyu, 'eski'));

T.esit('saatDakika / dakikaSaat', `${js(`saatDakika('09:45')`)} ${js(`dakikaSaat(585)`)}`, '585 09:45');
js(`UI.hsBas = '2026-12-08'`);
const h = js('haftaSaatKart()');
T.esit('7 gün sütunu', (h.match(/data-hssutun=/g) || []).length, 7);
T.dogru('bugün aralıktayken "şu an" çizgisi var', /hs-simdi-tum/.test(h) && /class="hs-simdi"/.test(h));
js(`UI.hsBas = '2026-12-15'`);
T.dogru('bugün aralıkta değilse çizgi yok', !/hs-simdi/.test(js('haftaSaatKart()')));

/* ---------- kritik görev bildirimleri: 4 saat (ya da daha az) kala ve son 1 saat kala ---------- */
{
  const d2 = o.calistir('JSON.parse(JSON.stringify(DEFAULT_DATA))');      /* şimdi: 8 Aralık 12:00 */
  d2.tasks = [
    G('ucSaat', '2026-12-08', '15:00', 60, { priority: 'kritik' }),
    G('yarimSaat', '2026-12-08', '12:30', 60, { priority: 'kritik' }),
    G('saatsizK', '2026-12-08', '', 60, { priority: 'kritik' }),
    G('yarin', '2026-12-09', '10:00', 60, { priority: 'kritik' }),
    G('normal', '2026-12-08', '15:00', 60),
    G('bitmis', '2026-12-08', '15:00', 60, { priority: 'kritik', done: true }),
    G('gecmis', '2026-12-07', '15:00', 60, { priority: 'kritik' })
  ];
  o.veri(d2);
  const plan = js(`hatirlatPlaniHesapla().filter(p => p.key.startsWith('gorev:'))`);
  const saat = (id, tip) => { const p = plan.find(z => z.key.startsWith(`gorev:${id}:`) && z.key.endsWith(':' + tip)); return p ? js(`new Date(${p.at}).toTimeString().slice(0, 5)`) : null; };
  T.esit('3 saat kalan kritik görev: 4 saat bildirimi hemen (11:00, gönderilmemiş sayılır)', saat('ucSaat', 4), '11:00');
  T.esit('3 saat kalan kritik görev: son 1 saat 14:00', saat('ucSaat', 1), '14:00');
  T.dogru('30 dk kalan: yalnız son 1 saat bildirimi (ikisi birden gelmez)', !saat('yarimSaat', 4) && saat('yarimSaat', 1) === '11:30');
  T.esit('saatsiz kritik görev gün sonuna göre: 19:59 ve 22:59', `${saat('saatsizK', 4)} ${saat('saatsizK', 1)}`, '19:59 22:59');
  T.esit('yarınki kritik görev: 06:00 ve 09:00', `${saat('yarin', 4)} ${saat('yarin', 1)}`, '06:00 09:00');
  T.dogru('normal öncelikli, bitmiş ve süresi geçmiş görevlere bildirim yok', !plan.some(p => /gorev:(normal|bitmis|gecmis):/.test(p.key)));
  T.dogru('her bildirimde bitiş anı var (geç kalmış bildirim gönderilmesin)', plan.every(p => p.son > 0));
  js(`D.settings.hatirlatGorev = false`);
  T.esit('ayardan kapatılınca bildirim yok', js(`hatirlatPlaniHesapla().filter(p => p.key.startsWith('gorev:')).length`), 0);
}

process.exit(T.bitir() ? 1 : 0);
