/* Littera — tüm testler. GÜNCELLE.command her güncellemeden önce bunu çalıştırır;
   bir test bile geçmezse güncelleme yapılmaz, açık sürüme dokunulmaz.
   Elle:  node test/hepsi.js */
'use strict';
const { spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const { ortamKur } = require('./ortam.js');

let hata = 0;
// 1) arayüz kodu eksiksiz yükleniyor mu, her ekran fonksiyonu yerinde mi
try {
  const o = ortamKur();
  const eksik = ['vPanel', 'vNotlar', 'vMal', 'vGorevler', 'vGunler', 'vKart', 'vBirikim', 'vNakit', 'vAkis', 'vGelir', 'vAbonelik', 'vFiyat', 'vKasa', 'vAyar', 'vOzet', 'vKredi', 'krediDurum',
    'save', 'veriBirlestir', 'veriTazele', 'kartMotor', 'ftOzet', 'render', 'modal']
    .filter(f => o.calistir(`typeof ${f}`) !== 'function');
  if (eksik.length) { hata++; console.log('✗ arayüz: eksik fonksiyon → ' + eksik.join(', ')); }
  else console.log('✓ arayüz: tüm dosyalar yüklendi, ekranlar yerinde');
} catch (e) { hata++; console.log('✗ arayüz yüklenemedi: ' + e.message); }
// 2) diğer test dosyaları
for (const t of ['senkron-test.js', 'kart-test.js', 'kategori-test.js', 'ozel-kategori-test.js', 'cekim-test.js', 'kur-test.js', 'ozet-test.js', 'kredi-test.js', 'ekler-test.js', 'limit-test.js', 'komut-test.js', 'hafta-test.js', 'depozito-test.js', 'guncelleme-test.js']) {
  if (!fs.existsSync(path.join(__dirname, t))) continue;
  const r = spawnSync(process.execPath, [path.join(__dirname, t)], { encoding: 'utf8' });
  process.stdout.write(r.stdout || ''); process.stderr.write(r.stderr || '');
  if (r.status !== 0) hata++;
}
console.log(hata ? `✗ ${hata} test grubu başarısız` : '✓ tüm testler geçti');
process.exit(hata ? 1 : 0);
