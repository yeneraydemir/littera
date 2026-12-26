'use strict';
/* ============================================================
   GÜNCELLEME (ana süreç) — GitHub'daki yeni sürümü bulur, indirir, kurar

   Yalnız DMG / kurulum dosyasından kurulan sürümde çalışır; kod klasöründen çalışan
   geliştirici kurulumu eskisi gibi ⇧⌘R ile yenilenir.
   GÜVENLİK: dosya yalnız bu deponun sürüm adresinden (https) alınır ve GitHub'ın bildirdiği
   SHA-256 özeti tutmazsa kurulmaz. Kullanıcı "Güncelle" demeden hiçbir şey inmez.
     Windows  kurulum dosyası sessiz çalıştırılır, uygulamayı kendisi yeniden açar
     Mac      DMG bağlanır, uygulama denetlenir, Littera kapanınca küçük bir betik eskisiyle
              yer değiştirir; olmazsa eskisi geri konur
   Sonuç bir sonraki açılışta guncelleme.json'dan anlaşılır.
   ============================================================ */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn, execFile } = require('child_process');

const DEPO = 'yeneraydemir/littera';
const SURUM_SAYFASI = `https://github.com/${DEPO}/releases/latest`;
const INDIRME_KOKU = `https://github.com/${DEPO}/releases/download/`;
const DOSYA = { darwin: 'Littera-Mac.dmg', win32: 'Littera-Windows-Kurulum.exe' };
const EN_BUYUK = 700 * 1024 * 1024;

function surumCoz(s) { const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(s || '').trim()); return m ? m.slice(1).map(Number) : null; }
function yeniMi(aday, simdiki) {
  const a = surumCoz(aday), b = surumCoz(simdiki);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}
/* GitHub yanıtı → { surum, not, url, sha, boyut } ya da null (yeni değil / dosya eksik / adres ya da özet güvenilir değil) */
function surumSec(j, simdiki, platform, kok = INDIRME_KOKU) {
  if (!j || j.draft || j.prerelease || !yeniMi(j.tag_name, simdiki)) return null;
  const d = (j.assets || []).find(a => a && a.name === DOSYA[platform]);
  const sha = d && /^sha256:([0-9a-f]{64})$/i.exec(d.digest || '');
  if (!d || !sha || !String(d.browser_download_url).startsWith(kok)) return null;
  return { surum: surumCoz(j.tag_name).join('.'), not: String(j.body || '').slice(0, 4000), url: d.browser_download_url, sha: sha[1].toLowerCase(), boyut: Number(d.size) || 0 };
}
const calistir = (k, a) => new Promise((ok, no) => execFile(k, a, { maxBuffer: 8e6 }, (e, out, err) => e ? no(new Error(String(err || e.message).trim().split('\n').pop())) : ok(String(out))));

/* Littera kapanınca çalışır. $1 süreç no · $2 kurulu uygulama · $3 yenisi · $4 eskisinin geçici yeri */
const MAC_BETIK = `
for i in $(seq 1 150); do kill -0 "$1" 2>/dev/null || break; sleep 0.2; done
kill -0 "$1" 2>/dev/null && { rm -rf "$3"; exit 1; }
if mv "$2" "$4"; then
  if mv "$3" "$2"; then rm -rf "$4"; else mv "$4" "$2"; fi
fi
rm -rf "$3"
if [ -n "$LITTERA_VERI" ]; then "$2/Contents/MacOS/Littera" >/dev/null 2>&1 & else open "$2"; fi
`;

function guncelleyici({ app, paketli, deneme, veriKlasoru, hazirlan, bildir, hataYaz }) {
  const api = (deneme && process.env.LITTERA_GUNCEL_API) || `https://api.github.com/repos/${DEPO}/releases/latest`;
  const kok = deneme && process.env.LITTERA_GUNCEL_API ? 'http://127.0.0.1:' : INDIRME_KOKU;
  const isaret = path.join(veriKlasoru, 'guncelleme.json');
  let bulunan = null, D = { desteklenir: paketli && !!DOSYA[process.platform], simdiki: app.getVersion(), durum: 'bos', sayfa: SURUM_SAYFASI };
  const yaz = (x) => { D = { ...D, ...x }; try { bildir(D); } catch (_) {} return D; };

  async function denetle() {
    if (!D.desteklenir || ['iniyor', 'kuruluyor'].includes(D.durum)) return D;
    yaz({ durum: 'bakiliyor', hata: null });
    try {
      const r = await fetch(api, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Littera' }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error(r.status === 403 || r.status === 429 ? 'GitHub şu an yanıt vermiyor, biraz sonra dene' : 'GitHub yanıtı ' + r.status);
      bulunan = surumSec(await r.json(), D.simdiki, process.platform, kok);
      return yaz(bulunan ? { durum: 'var', surum: bulunan.surum, not: bulunan.not, boyut: bulunan.boyut, bakildi: Date.now() } : { durum: 'guncel', bakildi: Date.now() });
    } catch (e) {
      return yaz({ durum: 'bakilamadi', hata: /fetch failed|timeout|aborted/i.test(e.message) ? 'İnternete ulaşılamadı' : e.message });
    }
  }

  async function indir(hedef) {
    const r = await fetch(bulunan.url, { headers: { 'User-Agent': 'Littera' }, signal: AbortSignal.timeout(30 * 60000) });
    if (!r.ok || !r.body) throw new Error('Dosya indirilemedi (' + r.status + ')');
    const top = Number(r.headers.get('content-length')) || bulunan.boyut, ozet = crypto.createHash('sha256');
    const fh = await fs.promises.open(hedef, 'w');
    let inen = 0, son = -1;
    try {
      for await (const p of r.body) {
        inen += p.length;
        if (inen > EN_BUYUK) throw new Error('Dosya beklenenden büyük');
        ozet.update(p); await fh.write(p);
        const y = top ? Math.min(99, Math.floor(inen / top * 100)) : 0;
        if (y !== son) { son = y; yaz({ yuzde: y }); }
      }
    } finally { await fh.close(); }
    if (ozet.digest('hex') !== bulunan.sha) throw new Error('İndirilen dosya doğrulanamadı, kurulmadı');
  }

  async function macHazirla(dmg, gecici) {
    const m = /^(.*\.app)\/Contents\/MacOS\//.exec(process.execPath), uyg = m && m[1];
    if (!uyg || /\/AppTranslocation\//.test(uyg)) throw new Error('Littera, Uygulamalar klasöründe değil');
    fs.accessSync(path.dirname(uyg), fs.constants.W_OK);
    const bag = path.join(gecici, 'dmg'), yeni = path.join(path.dirname(uyg), '.Littera-yeni.app');
    fs.mkdirSync(bag);
    await calistir('/usr/bin/hdiutil', ['attach', dmg, '-mountpoint', bag, '-nobrowse', '-readonly', '-quiet']);
    try {
      const k = path.join(bag, 'Littera.app'), plist = path.join(k, 'Contents', 'Info.plist');
      await calistir('/usr/bin/codesign', ['--verify', '--deep', '--strict', k]);
      const oku = async (a) => (await calistir('/usr/bin/plutil', ['-extract', a, 'raw', '-o', '-', plist])).trim();
      if (await oku('CFBundleIdentifier') !== 'com.littera.app' || await oku('CFBundleShortVersionString') !== bulunan.surum) throw new Error('İndirilen uygulama beklenen sürüm değil');
      fs.rmSync(yeni, { recursive: true, force: true });
      await calistir('/usr/bin/ditto', [k, yeni]);
    } finally { await calistir('/usr/bin/hdiutil', ['detach', bag, '-force', '-quiet']).catch(() => {}); }
    return { komut: '/bin/bash', arg: ['-c', MAC_BETIK, 'littera-guncelle', String(process.pid), uyg, yeni, path.join(path.dirname(uyg), '.Littera-eski.app')] };
  }

  async function kur() {
    if (!bulunan || D.durum === 'iniyor' || D.durum === 'kuruluyor') return D;
    let gecici = null;
    try {
      yaz({ durum: 'iniyor', yuzde: 0, hata: null });
      gecici = fs.mkdtempSync(path.join(app.getPath('temp'), 'littera-guncelleme-'));
      const dosya = path.join(gecici, DOSYA[process.platform]);
      await indir(dosya);
      yaz({ durum: 'kuruluyor', yuzde: 100 });
      const is = process.platform === 'darwin' ? await macHazirla(dosya, gecici) : { komut: dosya, arg: ['--updated', '/S', '--force-run'] };
      hazirlan();                                                  // kaydet + yedekle
      fs.writeFileSync(isaret, JSON.stringify({ hedef: bulunan.surum, gecici, at: Date.now() }), 'utf8');
      await new Promise((ok, no) => {
        const p = spawn(is.komut, is.arg, { detached: true, stdio: 'ignore' });
        p.once('error', no); p.once('spawn', () => { p.unref(); ok(); });
      });
      app.quit();
      return D;
    } catch (e) {
      hataYaz('GÜNCELLEME', e);
      try { fs.unlinkSync(isaret); } catch (_) {}
      try { if (gecici) fs.rmSync(gecici, { recursive: true, force: true }); } catch (_) {}
      return yaz({ durum: 'hata', hata: e.code === 'EACCES' ? 'Uygulamalar klasörüne yazma izni yok' : e.message });
    }
  }

  /* açılışta: az önceki güncelleme oldu mu? */
  function sonuc() {
    let i; try { i = JSON.parse(fs.readFileSync(isaret, 'utf8')); } catch (_) { return null; }
    try { fs.unlinkSync(isaret); } catch (_) {}
    const g = String(i.gecici || '');
    if (/^littera-guncelleme-/.test(path.basename(g)) && path.dirname(g) === path.normalize(app.getPath('temp')).replace(/[\\/]$/, '')) { try { fs.rmSync(g, { recursive: true, force: true }); } catch (_) {} }
    return i.hedef === D.simdiki ? yaz({ durum: 'kuruldu' }) : yaz({ durum: 'hata', surum: i.hedef, hata: 'Yeni sürüm yerine konamadı' });
  }
  return { denetle, kur, sonuc, durum: () => D };
}
module.exports = { guncelleyici, yeniMi, surumSec, INDIRME_KOKU };
