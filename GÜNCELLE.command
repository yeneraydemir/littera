#!/bin/bash
# ══════════════════════════════════════════════════════════════
#  Littera — GÜNCELLE
#  Çift tıkla: açık Littera'yı kapatır, yeni kodla TEK kopya olarak
#  yeniden açar. Verilerine dokunmaz (önce yedek alır).
#  Paket (Electron) değiştiyse kendiliğinden tam kuruluma geçer.
# ══════════════════════════════════════════════════════════════
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:$PATH"
cd "$(dirname "$0")" || exit 1
PROJE="$(pwd)"
AD="Littera"
VERI="$HOME/Library/Application Support/Günlük"
LSREG=/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister
ELE="$PROJE/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron"

bitir() { echo; echo "$1"; echo; read -n 1 -s -r -t 20 -p "(kapatmak için bir tuşa bas)"; echo; exit "${2:-0}"; }

clear
echo "╭────────────────────────────────────────────────╮"
echo "│   Littera — güncelle                           │"
echo "╰────────────────────────────────────────────────╯"
echo

# ── 1. Yeni kod sağlam mı? Bozuksa eski sürüm açık kalsın ─────
if command -v node >/dev/null 2>&1; then
  for F in main.js preload.js src/*.js src/bolumler/*.js; do
    [ -f "$F" ] || continue
    if ! node --check "$F" >/tmp/littera-kontrol.log 2>&1; then
      bitir "✗ $F dosyasında hata var — güncelleme yapılmadı, açık sürüme dokunulmadı.
   Ayrıntı: /tmp/littera-kontrol.log (sorun kaydına ekle)" 1
    fi
  done
  echo "▸ Kod kontrol edildi ✓"
  # Kart hesapları, veri senkronu ve arayüz testleri — biri bile geçmezse güncelleme yapılmaz
  if [ -f test/hepsi.js ]; then
    if node test/hepsi.js >/tmp/littera-test.log 2>&1; then
      echo "▸ Testler geçti ✓ ($(grep -c '^✓' /tmp/littera-test.log) grup)"
    else
      cat /tmp/littera-test.log | grep -v '^✓' | head -20
      bitir "✗ Testler geçmedi — güncelleme yapılmadı, açık sürüme dokunulmadı.
   Ayrıntı: /tmp/littera-test.log (sorun kaydına ekle)" 1
    fi
  fi
fi

# ── 2. Verileri yedekle ──────────────────────────────────────
if [ -f "$VERI/veri.json" ]; then
  mkdir -p "$VERI/yedekler"
  cp "$VERI/veri.json" "$VERI/yedekler/veri-guncelleme-oncesi-$(date +%Y%m%d-%H%M).json" 2>/dev/null \
    && echo "▸ Verilerin yedeklendi ✓"
fi

# ── 3. Açık Littera'yı kapat (önce nazikçe, kaydetsin) ───────
calisiyor() { pgrep -f "$AD.app/Contents/MacOS" >/dev/null 2>&1 || pgrep -f "Electron.app/Contents/MacOS/Electron $PROJE" >/dev/null 2>&1; }
if calisiyor; then
  echo "▸ Açık Littera kapatılıyor…"
  osascript -e "tell application \"$AD\" to quit" >/dev/null 2>&1
  for i in $(seq 1 24); do calisiyor || break; sleep 0.25; done
  if calisiyor; then
    pkill -f "$AD.app/Contents/MacOS" 2>/dev/null; pkill -f "Electron.app/Contents/MacOS/Electron $PROJE" 2>/dev/null; sleep 1
    pkill -9 -f "$AD.app/Contents/MacOS" 2>/dev/null; pkill -9 -f "Electron.app/Contents/MacOS/Electron $PROJE" 2>/dev/null; sleep 0.5
  fi
  echo "  ✓ kapandı"
fi

# ── 4. Fazladan kopyaları temizle — Launchpad/Spotlight'ta tek Littera ──
HEDEF=""
for A in "/Applications/$AD.app" "$HOME/Applications/$AD.app"; do
  [ -d "$A" ] || continue
  if [ -z "$HEDEF" ]; then HEDEF="$A"
  else "$LSREG" -u "$A" >/dev/null 2>&1; rm -rf "$A" && echo "  ✓ fazladan kopya kaldırıldı: $A"; fi
done
for A in "/tmp/LitteraYapi/$AD.app" "/Applications/Günlük.app" "$HOME/Applications/Günlük.app"; do
  [ -e "$A" ] && { "$LSREG" -u "$A" >/dev/null 2>&1; rm -rf "$A"; }
done
rm -rf /tmp/LitteraYapi 2>/dev/null

# ── 5. Paket değiştiyse ya da uygulama yoksa → tam kurulum ───
DAMGA="$VERI/.kurulum-damga"
YENI="$(shasum package.json 2>/dev/null | cut -d' ' -f1)"
if [ -z "$HEDEF" ] || [ ! -x "$ELE" ] || [ "$(cat "$DAMGA" 2>/dev/null)" != "$YENI" ]; then
  echo "▸ Uygulama paketi de yenilenmeli — tam kurulum başlıyor…"
  sleep 1
  exec bash "$PROJE/KUR.command"
fi

# ── 6. Tek kopya olarak aç ───────────────────────────────────
"$LSREG" -f "$HEDEF" >/dev/null 2>&1
open "$HEDEF"
KOD="$(sed -n "s/^const KOD_SURUM = '\([^']*\)'.*/\1/p" main.js | head -1)"
echo
echo "✓ Littera güncellendi ve açıldı.   (sürüm: $KOD)"
echo
echo "   Bir dahaki sefere: uygulama açıkken yeni sürüm gelirse sağ altta"
echo "   'Yeni sürüm hazır — Yeniden başlat' çıkar; bu dosyaya gerek kalmaz."
sleep 3
exit 0
