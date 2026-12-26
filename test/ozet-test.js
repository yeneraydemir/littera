/* Littera — Ay Özeti testleri: gelir/harcama doğru kaynaklardan, transferler harcama sayılmadan toplanıyor mu */
'use strict';
const { ortamKur, testci } = require('./ortam.js');
const o = ortamKur();
const T = testci('ay özeti');
o.bugun('2026-11-20');
const at = (iso) => new Date(iso + 'T12:00:00').getTime();
const d = o.calistir('JSON.parse(JSON.stringify(DEFAULT_DATA))');
d.cards = [{ id: 'c1', name: 'Kart', bank: 'isbank', limit: 50000, statementDate: '2026-01-10', dueDate: '2026-01-20', defter: { v: 3, acilis: {}, islemler: [], asgariSabit: {} } }];
d.nakitHarcamalar = [
  { id: 'n1', yon: 'cikan', tutar: 300, at: at('2026-11-03'), kategori: 'market' },
  { id: 'n2', yon: 'cikan', tutar: 1000, at: at('2026-11-04'), kategori: 'diger', etki: 'kartaYukle:c1' },   // transfer
  { id: 'n3', yon: 'giren', tutar: 2000, at: at('2026-11-05'), kategori: 'elden', etki: 'yok' },
  { id: 'n4', yon: 'giren', tutar: 700, at: at('2026-11-06'), kategori: 'atm', etki: 'birikimCek:b1' },       // kendi paran, gelir değil
  { id: 'n5', yon: 'cikan', tutar: 999, at: at('2026-10-30'), kategori: 'market' },                            // geçen ay
  { id: 'n6', yon: 'cikan', tutar: 250, at: at('2026-11-09'), kategori: 'yemek', etki: 'kart:c1' }             // kartla ödendi → kartta sayılır
];
d.incomes = [{ id: 'g1', name: 'Burs', currency: 'TRY', tahsilatlar: [
  { id: 'x1', at: at('2026-11-10'), tutar: 3000, hedef: 'yok' },
  { id: 'x2', at: at('2026-11-11'), tutar: 500, hedef: 'cuzdan' } ] }];
d.borclar = [{ id: 'a1', yon: 'alacak', kisi: 'Ali', currency: 'TRY', hareketler: [{ id: 'h1', at: at('2026-11-12'), tutar: 1500 }, { id: 'h2', at: at('2026-11-12'), tutar: 99, eski: true }] }];
d.tasks = [{ id: 't1', title: 'A', done: true, doneAt: at('2026-11-02'), createdAt: at('2026-10-01') }, { id: 't2', title: 'B', done: false, due: '2026-11-01', createdAt: at('2026-11-01') }];
o.veri(d);
o.calistir(`nakitUygula(D.nakitHarcamalar.find(n => n.id === 'n6'))`);   // kayıt yolu gibi: karta harcama olarak işlenir
o.ctx.__c = o.calistir('D.cards[0]');
o.calistir(`kartKayitEkle(__c, { tur: 'harcama', tutar: 1200, adet: 1, at: ${at('2026-11-05')} });
            kartKayitEkle(__c, { tur: 'harcama', tutar: 6000, adet: 6, at: ${at('2026-11-07')} });
            kartKayitEkle(__c, { tur: 'iade', tutar: 200, at: ${at('2026-11-08')} });
            kartKayitEkle(__c, { tur: 'odeme', tutar: 800, at: ${at('2026-11-15')} });
            kartKayitEkle(__c, { tur: 'harcama', tutar: 5000, adet: 1, at: ${at('2026-10-20')} });`);
const x = o.calistir(`ozetToplam('2026-11')`);
T.esit('eline geçen = elden 2.000 + burs 3.000 + alacak 1.500', x.gelir.toplam, 6500);
T.esit('kart harcaması = 1.200 + 6.000 − 200 iade + 250 cüzdandan kartla', x.kartHarcama, 7250);
T.esit('cüzdan harcaması (karta yükleme ve kartla ödenen hariç)', x.cuzdanHarcama, 300);
T.esit('toplam harcama — kartla ödenen 250 bir kez', x.harcama, 7550);
T.esit('cüzdan sayfası yine hepsini gösterir', x.nakit.ayHarcama, 550);
T.esit('kartla ödenen ayrıca görünür', x.nakit.ayKartla, 250);
const ak = o.calistir('akisTakvimi(2)');
T.esit('Aylık Akış elden nakit tahmini kartla ödeneni saymaz', Math.round(ak.aylar[0].cikan.nakit), Math.round(300 / 20 * 30));
T.esit('kart ödemesi', x.kartOdeme, 800);
const g = o.calistir(`ozetGorev('2026-11')`);
T.esit('tamamlanan görev', g.biten.length, 1);
T.esit('gecikmiş görev', g.geciken, 1);
T.dogru('ekran hatasız çiziliyor', (() => { try { o.calistir(`UI.ozetAy = '2026-11'; vOzet({ set innerHTML(v) { this.h = v; } })`); return true; } catch (e) { console.log(e); return false; } })());
process.exit(T.bitir() ? 1 : 0);
