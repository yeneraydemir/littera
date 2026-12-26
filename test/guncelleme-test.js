/* Littera — GitHub güncellemesi: sürüm karşılaştırma ve güvenlik denetimi.  node test/guncelleme-test.js
   Gerçek geçiş (eski sürüm → yeni sürüm) kurulum dosyalarıyla: node test/guncelleme-gecis.js */
'use strict';
const { testci } = require('./ortam.js');
const { yeniMi, surumSec, INDIRME_KOKU } = require('../src/guncelle-ana.js');
const T = testci('güncelleme');
T.dogru('1.1.0 > 1.0.0', yeniMi('v1.1.0', '1.0.0'));
T.dogru('1.10.0 > 1.9.9 (sayı olarak)', yeniMi('v1.10.0', '1.9.9'));
T.dogru('aynı sürüm yeni değil', !yeniMi('v1.1.0', '1.1.0'));
T.dogru('eskiye dönülmez', !yeniMi('v1.0.9', '1.1.0'));
T.dogru('tanınmayan etiket yok sayılır', !yeniMi('beta', '1.0.0') && !yeniMi('v2.0.0-beta', '1.0.0') && !yeniMi(null, '1.0.0'));
const sha = 'a'.repeat(64);
const j = (x = {}, d = {}) => ({ tag_name: 'v2.0.0', assets: [{ name: 'Littera-Mac.dmg', digest: 'sha256:' + sha, size: 5, browser_download_url: INDIRME_KOKU + 'v2.0.0/Littera-Mac.dmg', ...d }], ...x });
T.esit('uygun sürüm seçilir', JSON.stringify(surumSec(j(), '1.0.0', 'darwin')), JSON.stringify({ surum: '2.0.0', not: '', url: INDIRME_KOKU + 'v2.0.0/Littera-Mac.dmg', sha, boyut: 5 }));
T.dogru('bu sistemin dosyası yoksa önerilmez', surumSec(j(), '1.0.0', 'win32') === null);
T.dogru('özeti olmayan dosya kurulmaz', surumSec(j({}, { digest: null }), '1.0.0', 'darwin') === null);
T.dogru('başka adresten indirilmez', surumSec(j({}, { browser_download_url: 'https://example.com/Littera-Mac.dmg' }), '1.0.0', 'darwin') === null);
T.dogru('http adresi kabul edilmez', surumSec(j({}, { browser_download_url: INDIRME_KOKU.replace('https', 'http') + 'x' }), '1.0.0', 'darwin') === null);
T.dogru('taslak ve ön sürüm önerilmez', surumSec(j({ draft: true }), '1.0.0', 'darwin') === null && surumSec(j({ prerelease: true }), '1.0.0', 'darwin') === null);
process.exit(T.bitir() ? 1 : 0);
