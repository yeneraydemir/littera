#!/bin/bash
# Littera — Windows paketini hazırlar. Mac dosyalarına ve verilerine DOKUNMAZ:
# kod dosyaları geçici bir klasöre kopyalanır, paket orada yapılır, sonuç bu klasöre (windows/) konur.
# Gerekenler: Node.js (npm) ve internet (ilk seferde Electron'un Windows sürümü iner).
set -e
cd "$(dirname "$0")"
W="$(pwd)"; P="$(cd .. && pwd)"
Y="$(mktemp -d "${TMPDIR:-/tmp}/littera-win.XXXXXX")"
echo "▸ Kod dosyaları kopyalanıyor (veriler kopyalanmaz)…"
mkdir -p "$Y/src" "$Y/build"
cp "$P/main.js" "$P/preload.js" "$Y/"
cp -R "$P/src/." "$Y/src/"
cp "$P/build/icon.png" "$Y/build/"
cp "$W/win-main.js" "$W/win-shim.js" "$W/ikon-ekle.js" "$W/package.json" "$Y/"
cd "$Y"
echo "▸ Söz dizimi denetimi…"
for f in main.js preload.js win-main.js win-shim.js src/*.js src/bolumler/*.js; do node --check "$f"; done
echo "▸ Paketleme araçları kuruluyor…"
npm install --no-audit --no-fund --loglevel=error
echo "▸ Windows uygulaması hazırlanıyor…"
npx electron-builder --win dir --x64 --publish never
node ikon-ekle.js "dist/win-unpacked/Littera.exe" "build/icon.png"
cp "$W/KURULUM.txt" "dist/win-unpacked/KURULUM.txt"   # alan kişi için kısa kurulum notu
echo "▸ Arşivleniyor…"
npx electron-builder --win zip --x64 --publish never --prepackaged dist/win-unpacked
# Kurulum .exe'si (NSIS) için wine gerekir; yoksa yalnız zip yapılır
XV=""; command -v xvfb-run >/dev/null 2>&1 && XV="xvfb-run -a"
KURULUM=0
if command -v wine >/dev/null 2>&1; then
  for deneme in 1 2 3; do   # wine ara sıra çöküyor; birkaç kez dene
    rm -f dist/*Kurulum*.exe
    if WINEDEBUG=-all $XV npx electron-builder --win nsis --x64 --publish never --prepackaged dist/win-unpacked; then KURULUM=1; break; fi
  done
fi
[ "$KURULUM" = 1 ] && echo "  kurulum dosyası da hazır" || { rm -f dist/*Kurulum*.exe; echo "  (kurulum .exe'si bu bilgisayarda yapılamadı — zip yeterli)"; }
mkdir -p "$W/cikti"
cp dist/*.zip "$W/cikti/" 2>/dev/null || true
cp dist/*Kurulum*.exe "$W/cikti/" 2>/dev/null || true
echo "✓ Bitti → $W/cikti"
ls -la "$W/cikti"
