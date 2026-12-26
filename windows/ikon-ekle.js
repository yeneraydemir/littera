/* Windows .exe dosyasına Littera simgesini ve ürün bilgisini yazar (wine gerektirmez). */
'use strict';
const fs = require('fs');
(async () => {
  const [exe, png] = process.argv.slice(2);
  const R = await import('resedit');
  const pngToIco = (await import('png-to-ico')).default;
  const ico = await pngToIco(png);
  const exeObj = R.NtExecutable.from(fs.readFileSync(exe), { ignoreCert: true });
  const res = R.NtExecutableResource.from(exeObj);
  const iconFile = R.Data.IconFile.from(ico);
  const gruplar = R.Resource.IconGroupEntry.fromEntries(res.entries);
  const id = gruplar.length ? gruplar[0].id : 1, lang = gruplar.length ? gruplar[0].lang : 1033;
  R.Resource.IconGroupEntry.replaceIconsForResource(res.entries, id, lang, iconFile.icons.map(i => i.data));
  const vi = R.Resource.VersionInfo.fromEntries(res.entries)[0];
  if (vi) {
    for (const l of vi.getAllLanguagesForStringValues()) {
      vi.setStringValues(l, { ProductName: 'Littera', FileDescription: 'Littera', CompanyName: 'Littera',
        LegalCopyright: '© Littera', OriginalFilename: 'Littera.exe', InternalName: 'Littera' });
    }
    const surum = (require('./package.json').version || '1.0.0').split('.').map(Number);
    vi.setFileVersion(surum[0] || 0, surum[1] || 0, surum[2] || 0, 0);
    vi.setProductVersion(surum[0] || 0, surum[1] || 0, surum[2] || 0, 0);
    for (const l of vi.getAllLanguagesForStringValues()) vi.setStringValues(l, { FileVersion: surum.join('.'), ProductVersion: surum.join('.') });
    vi.outputToResourceEntries(res.entries);
  }
  res.outputResource(exeObj);
  fs.writeFileSync(exe, Buffer.from(exeObj.generate()));
  console.log('simge ve ürün bilgisi yazıldı:', exe);
})().catch(e => { console.error('simge yazılamadı (uygulama yine çalışır):', e.message); });
