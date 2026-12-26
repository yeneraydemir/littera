'use strict';
/* Littera — Windows girişi.
   Mac sürümünün main.js'ine dokunmadan Windows'a özel küçük ayarları yapar, sonra aynı main.js'i çalıştırır.
   Veriler Windows'ta %APPDATA%\Günlük\veri.json içinde durur (Mac'tekinden ayrı). */
const { app, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');

/* Tek paket kaynağında bu dosya windows/ içindedir; eski zip paketinde main.js ile yan yana */
const KOK = fs.existsSync(path.join(__dirname, 'main.js')) ? __dirname : path.join(__dirname, '..');

if (process.platform === 'win32') {
  /* Windows bildirimleri (toast) için uygulama kimliği şart */
  app.setAppUserModelId('com.littera.app');

  /* Menü çubuğu simgesi Mac'te siyah "şablon" simge; Windows'un koyu görev çubuğunda görünmez.
     Yerine uygulama simgesi kullanılır. */
  try {
    const asil = nativeImage.createFromDataURL.bind(nativeImage);
    nativeImage.createFromDataURL = (url) => {
      const ic = nativeImage.createFromPath(path.join(KOK, 'build', 'icon.png'));
      return ic.isEmpty() ? asil(url) : ic;
    };
  } catch (_) {}
}

/* Arayüze Windows uyumu: ⌘ kısayolları Ctrl ile çalışır, ekrandaki ⌘ yazıları Ctrl olur */
const SHIM = fs.readFileSync(path.join(__dirname, 'win-shim.js'), 'utf8');
app.on('browser-window-created', (_e, w) => {
  w.webContents.on('dom-ready', () => { w.webContents.executeJavaScript(SHIM).catch(() => {}); });
});

require(path.join(KOK, 'main.js'));
