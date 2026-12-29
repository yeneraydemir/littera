/* Kurulu eski sürüm → yeni sürüm geçişini gerçek dosyalarla dener (Mac ve Windows).
   node test/guncelleme-gecis.js <kurulu Littera çalıştırılabilir dosyası> <yeni sürümün dmg/exe dosyası> <yeni sürüm no>
   GitHub yerine bu bilgisayardaki küçük bir sunucu kullanılır; veri klasörü geçicidir. */
'use strict';
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const { spawn, execFileSync } = require('child_process');
const [exe, dosya, surum] = process.argv.slice(2), mac = process.platform === 'darwin';
const veri = fs.mkdtempSync(path.join(os.tmpdir(), 'littera-gecis-')), ad = mac ? 'Littera-Mac.dmg' : 'Littera-Windows-Kurulum.exe';
const w = (ms) => new Promise(r => setTimeout(r, ms));
const icerik = fs.readFileSync(dosya), ozet = crypto.createHash('sha256').update(icerik).digest('hex');
let bozuk = true;                                   // ilk indirme bilerek bozulur: kurulmamalı
const srv = http.createServer((q, r) => {
  if (q.url === '/api') return r.end(JSON.stringify({ tag_name: 'v' + surum, body: '', assets: [{ name: ad, size: icerik.length, digest: 'sha256:' + ozet, browser_download_url: `http://127.0.0.1:${srv.address().port}/d` }] }));
  r.setHeader('content-length', icerik.length); r.end(bozuk ? Buffer.concat([icerik.subarray(1), Buffer.from([0])]) : icerik);
});
const kurulu = () => mac ? execFileSync('/usr/bin/plutil', ['-extract', 'CFBundleShortVersionString', 'raw', '-o', '-', path.join(exe, '../../Info.plist')], { encoding: 'utf8' }).trim()
  : execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Item '${exe}').VersionInfo.ProductVersion`], { encoding: 'utf8' }).trim().split('.').slice(0, 3).join('.');
async function baglan(port) {
  let u; for (let i = 0; i < 80 && !u; i++) { await w(400); try { u = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => /index\.html/.test(t.url)); } catch (_) {} }
  if (!u) throw new Error('pencere açılmadı');
  const ws = new WebSocket(u.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r; });
  let n = 0; const bek = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (bek[d.id]) bek[d.id](d.result); };
  return (e) => new Promise(r => { bek[++n] = (x) => r(x.exceptionDetails ? 'HATA ' + x.exceptionDetails.exception.description : x.result.value); ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression: e, awaitPromise: true, returnByValue: true } })); });
}
(async () => {
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const once = kurulu(); console.log('kurulu sürüm:', once);
  const p = spawn(exe, ['--remote-debugging-port=9344'], { env: { ...process.env, LITTERA_VERI: veri, LITTERA_GUNCEL_API: `http://127.0.0.1:${srv.address().port}/api` }, stdio: 'ignore' });
  const js = await baglan(9344); await w(1500);
  await js("D.settings.tanitim='bitti'; D.settings.cuzdanBaslangic=4321; touch(); tanitimKapat(); 1"); await w(800);
  await js('gncDenetle(); 1'); await w(1500);
  console.log('bildirim:', await js("document.querySelector('#gncBildirim')?.innerText.replace(/\\s+/g,' ')"));
  await js("document.querySelector('#gncBildirim [data-g=kur]').click(); 1");
  let d; for (let i = 0; i < 60; i++) { await w(500); d = await js('GNC.durum'); if (d === 'hata') break; }
  console.log('bozuk dosya:', await js('GNC.durum + " — " + GNC.hata'));
  if (d !== 'hata' || kurulu() !== once) throw new Error('bozuk dosya reddedilmedi');
  bozuk = false;
  await js('window.api.guncelleDenetle()'); await w(500);
  js("gncKur(); 1");
  const bitti = new Promise(r => p.once('exit', r));
  let tamam = false;
  for (let i = 0; i < 90 && !tamam; i++) { await w(1000); try { tamam = kurulu() === surum; } catch (_) {} }
  if (!tamam) throw new Error('yeni sürüm yerine geçmedi: ' + (() => { try { return kurulu(); } catch (e) { return e.message; } })());
  await Promise.race([bitti, w(5000)]);
  console.log('yeni kurulu sürüm:', kurulu());
  let acik = false;
  for (let i = 0; i < 30 && !acik; i++) { await w(1000); try { acik = mac ? !!execFileSync('/usr/bin/pgrep', ['-f', '^' + path.dirname(exe)]).length : /Littera\.exe/.test(execFileSync('tasklist', ['/FI', 'IMAGENAME eq Littera.exe'], { encoding: 'utf8' })); } catch (_) {} }
  if (!acik) throw new Error('yeni sürüm açılmadı');
  const v = JSON.parse(fs.readFileSync(path.join(veri, 'veri.json')));
  if (v.settings.cuzdanBaslangic !== 4321) throw new Error('veri korunmadı');
  if (!fs.readdirSync(path.join(veri, 'yedekler')).some(f => f.startsWith('guncelleme-oncesi-'))) throw new Error('güncelleme öncesi yedek yok');
  if (mac) { for (let i = 0; i < 30 && fs.existsSync(path.join(veri, 'guncelleme.json')); i++) await w(1000); if (fs.existsSync(path.join(veri, 'guncelleme.json'))) throw new Error('yeni sürüm sonucu okumadı'); if (fs.readdirSync(path.join(exe, '../../../..')).some(f => /^\.Littera/.test(f))) throw new Error('geçici kopya kaldı'); }
  console.log('✓ güncellendi, yeniden açıldı, veri ve yedek yerinde');
  try { mac ? execFileSync('/usr/bin/pkill', ['-f', '^' + path.dirname(exe)]) : execFileSync('taskkill', ['/F', '/IM', 'Littera.exe']); } catch (_) {}
  process.exit(0);
})().catch(e => { console.log('✗', e.message); try { console.log(fs.readFileSync(path.join(veri, 'hata.log'), 'utf8').slice(-1500)); } catch (_) {} try { mac ? execFileSync('/usr/bin/pkill', ['-f', '^' + path.dirname(exe)]) : execFileSync('taskkill', ['/F', '/IM', 'Littera.exe']); } catch (_) {} process.exit(1); });
