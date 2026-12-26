'use strict';
/* Paket yapılırken Mac uygulamasını kişisel sertifika KULLANMADAN (ad-hoc) imzalar.
   İmzasız uygulama Apple Silicon'da hiç açılmaz; ad-hoc imzada kimseye ait ad yer almaz. */
const { execFileSync } = require('child_process');
const path = require('path');
exports.default = async (c) => {
  if (c.electronPlatformName !== 'darwin' || /-temp$/.test(c.appOutDir)) return;
  const app = path.join(c.appOutDir, c.packager.appInfo.productFilename + '.app');
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
  execFileSync('codesign', ['--verify', '--deep', '--strict', app], { stdio: 'inherit' });
  console.log('  • ad-hoc imzalandı', app);
};
