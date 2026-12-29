#!/bin/bash
# ══════════════════════════════════════════════════════════════
#  Littera — kurulum ve güncelleme
#  Bu dosyaya çift tıkla. Verilerine dokunmaz.
# ══════════════════════════════════════════════════════════════
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:$PATH"
cd "$(dirname "$0")" || exit 1
PROJE="$(pwd)"
VERI="$HOME/Library/Application Support/Günlük"   # ad Littera oldu, veri klasörü aynı kaldı
ELE="$PROJE/node_modules/electron/dist/Electron.app"
LOG="$PROJE/kurulum.log"; : > "$LOG"

bitir() { echo; echo "$1"; echo; read -n 1 -s -r -p "(kapatmak için bir tuşa bas)"; echo; exit "${2:-0}"; }

clear
echo "╭────────────────────────────────────────────────╮"
echo "│   Littera — kurulum                            │"
echo "╰────────────────────────────────────────────────╯"
echo

# ── 1. Verileri koru ──────────────────────────────────────────
if [ -f "$VERI/veri.json" ]; then
  echo "▸ Mevcut verilerin bulundu ($(du -h "$VERI/veri.json" | cut -f1)) — korunacak"
  mkdir -p "$VERI/yedekler"
  cp "$VERI/veri.json" "$VERI/yedekler/veri-kurulum-oncesi-$(date +%Y%m%d-%H%M).json" 2>/dev/null \
    && echo "  ✓ kurulum öncesi ek yedek alındı"
elif [ -f "$PROJE/yedek/veri.json" ]; then
  # Yedekten geri yükleme — bilgisayar sıfırlandıysa veya klasör taşındıysa
  echo "▸ Veri bulunamadı ama proje içinde yedek var — geri yükleniyor"
  mkdir -p "$VERI"
  cp "$PROJE/yedek/veri.json" "$VERI/veri.json" \
    && echo "  ✓ yedek/veri.json geri yüklendi ($(du -h "$VERI/veri.json" | cut -f1))" \
    || echo "  ✗ geri yüklenemedi — yedek/veri.json dosyasını elle kopyalaman gerekebilir"
  if [ -d "$PROJE/yedek/gecmis/uygulama-yedekleri" ]; then
    mkdir -p "$VERI/yedekler"
    cp "$PROJE/yedek/gecmis/uygulama-yedekleri/"*.json "$VERI/yedekler/" 2>/dev/null \
      && echo "  ✓ eski günlük yedekler de geri kondu"
  fi
else
  echo "▸ İlk kurulum — veri klasörü uygulama açılınca oluşacak"
fi

# ── 2. Node ───────────────────────────────────────────────────
command -v node >/dev/null 2>&1 || bitir "✗ Node.js bulunamadı.
   nodejs.org adresinden LTS sürümünü kur, sonra bu dosyaya tekrar çift tıkla." 1
echo "▸ Node.js $(node -v)"

# ── 3. Paketler ve Electron ───────────────────────────────────
echo "▸ Paketler kuruluyor…"
npm install --no-audit --no-fund >>"$LOG" 2>&1
if [ ! -x "$ELE/Contents/MacOS/Electron" ]; then
  echo "▸ Electron indiriliyor (~100 MB, biraz sürebilir)…"
  npm approve-scripts electron >>"$LOG" 2>&1
  ( cd node_modules/electron && node install.js ) >>"$LOG" 2>&1
fi
[ -x "$ELE/Contents/MacOS/Electron" ] || bitir "✗ Electron kurulamadı. kurulum.log dosyasını bir sorun kaydıyla gönder." 1
SURUM=$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' node_modules/electron/package.json | head -1)
echo "▸ Electron $SURUM hazır"

# ── 4. İkon ───────────────────────────────────────────────────
if [ ! -f build/icon.icns ] && [ -f build/icon.png ]; then
  rm -rf /tmp/gi.iconset; mkdir -p /tmp/gi.iconset
  for S in 16 32 64 128 256 512; do
    sips -z $S $S build/icon.png --out "/tmp/gi.iconset/icon_${S}x${S}.png" >/dev/null 2>&1
    sips -z $((S*2)) $((S*2)) build/icon.png --out "/tmp/gi.iconset/icon_${S}x${S}@2x.png" >/dev/null 2>&1
  done
  iconutil -c icns /tmp/gi.iconset -o build/icon.icns >/dev/null 2>&1
fi

# ── 5. Uygulamayı oluştur ─────────────────────────────────────
# Electron.app kopyalanır, adı/ikonu Littera yapılır, kod da içine konur.
# Uygulama tek başına çalışır: kurulumdan sonra bu klasör silinebilir.
echo "▸ Uygulama hazırlanıyor…"
AD="Littera"
YAPI=/tmp/LitteraYapi
W="$YAPI/$AD.app"
PB=/usr/libexec/PlistBuddy
SURUM_APP=$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' package.json | head -1)

paket_tam() {
  rm -rf "$YAPI"; mkdir -p "$YAPI"
  ditto "$ELE" "$W" || return 1
  local P="$W/Contents/Info.plist"
  $PB -c "Set :CFBundleName $AD" "$P" || return 1
  $PB -c "Set :CFBundleDisplayName $AD" "$P" 2>/dev/null || $PB -c "Add :CFBundleDisplayName string $AD" "$P"
  $PB -c "Set :CFBundleIdentifier com.littera.app" "$P" || return 1
  $PB -c "Set :CFBundleShortVersionString $SURUM_APP" "$P" 2>/dev/null
  $PB -c "Set :CFBundleVersion $SURUM_APP" "$P" 2>/dev/null
  if [ -f build/icon.icns ]; then
    cp build/icon.icns "$W/Contents/Resources/littera.icns"
    $PB -c "Set :CFBundleIconFile littera.icns" "$P" 2>/dev/null || $PB -c "Add :CFBundleIconFile string littera.icns" "$P"
  fi
  local K="$W/Contents/Resources/app"
  mkdir -p "$K/build" || return 1
  cp main.js preload.js package.json "$K/" && cp -R src "$K/src" && cp build/icon.png "$K/build/" || return 1
  xattr -cr "$W" 2>/dev/null
  codesign --force --deep --sign - "$W" >>"$LOG" 2>&1 || return 1
  codesign --verify --deep "$W" >>"$LOG" 2>&1 || return 1
}

# ── 6. Kur, dene ──────────────────────────────────────────────
# eski "Günlük" uygulamasını ve çalışan kopyaları kapat/kaldır
pkill -f "Electron.*$PROJE" 2>/dev/null
pkill -f "$AD.app/Contents/MacOS" 2>/dev/null
sleep 1
for ESKI in "/Applications/Günlük.app" "$HOME/Applications/Günlük.app"; do
  [ -d "$ESKI" ] && rm -rf "$ESKI" 2>/dev/null && echo "  ✓ eski 'Günlük' uygulaması kaldırıldı"
done

# $1'e kurar; eski sürüm yenisi açılana kadar yanında bekler
yerine_koy() {
  HEDEF="$1/$AD.app"; ESKISI="$1/.$AD-eski.app"
  local YENI="$1/.$AD-yeni.app"
  rm -rf "$YENI" "$ESKISI" 2>/dev/null
  if ditto "$W" "$YENI" 2>/dev/null && { [ ! -e "$HEDEF" ] || mv "$HEDEF" "$ESKISI" 2>/dev/null; }; then
    mv "$YENI" "$HEDEF" 2>/dev/null && return 0
    [ -e "$ESKISI" ] && mv "$ESKISI" "$HEDEF"
  fi
  rm -rf "$YENI" 2>/dev/null
  return 1
}

kur_ve_dene() {
  yerine_koy /Applications || { mkdir -p "$HOME/Applications"; yerine_koy "$HOME/Applications"; } || return 1
  xattr -cr "$HEDEF" 2>/dev/null
  echo "▸ Deneniyor…"
  "$HEDEF/Contents/MacOS/Electron" >>"$LOG" 2>&1 &
  local P=$!; sleep 8
  if kill -0 "$P" 2>/dev/null; then
    kill "$P" 2>/dev/null; sleep 1
    pkill -f "$AD.app/Contents/MacOS" 2>/dev/null; sleep 1
    rm -rf "$ESKISI"
    return 0
  fi
  rm -rf "$HEDEF"
  [ -e "$ESKISI" ] && mv "$ESKISI" "$HEDEF" && echo "  ! yeni sürüm açılmadı, eskisi geri kondu"
  return 1
}

paket_tam && kur_ve_dene || bitir "✗ Uygulama kurulamadı. kurulum.log dosyasını bir sorun kaydıyla gönder.
   Hazır uygulama: https://github.com/yeneraydemir/littera/releases/latest" 1

# Spotlight ve Launchpad hemen görsün
LSREG=/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister
[ -x "$LSREG" ] && "$LSREG" -f "$HEDEF" >/dev/null 2>&1
mdimport "$HEDEF" >/dev/null 2>&1

# fazladan kopyalar ve geçici yapı klasörü — Launchpad'de tek Littera kalsın
for A in "/Applications/$AD.app" "$HOME/Applications/$AD.app" "$YAPI/$AD.app"; do
  [ "$A" = "$HEDEF" ] && continue
  [ -e "$A" ] && { [ -x "$LSREG" ] && "$LSREG" -u "$A" >/dev/null 2>&1; rm -rf "$A"; }
done
rm -rf "$YAPI" 2>/dev/null

open "$HEDEF"
rm -f "$LOG"
bitir "✓ Hazır — Littera açılıyor.

   Konum : $HEDEF
   Veri  : $VERI

   Launchpad'den ya da ⌘Space → 'Littera' ile açabilirsin.
   Uygulama tek başına çalışır; bu klasörü silebilirsin (içinde 'yedek'
   klasörü varsa önce onu başka yere al). Yeni sürüm çıkınca Littera haber verir."
