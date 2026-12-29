#!/bin/bash
# ══════════════════════════════════════════════════════════════
#  Littera — GÜNCELLE
#  Çift tıkla: kodu denetler, açık Littera'yı kapatır ve bu klasördeki
#  kodla yeniden kurar (KUR.command). Verilerine dokunmaz.
# ══════════════════════════════════════════════════════════════
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:$PATH"
cd "$(dirname "$0")" || exit 1
PROJE="$(pwd)"
AD="Littera"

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

# ── 2. Açık Littera'yı kapat (önce nazikçe, kaydetsin) ───────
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

# ── 3. Yedekle, kur, aç ───────────────────────────────────────
exec bash "$PROJE/KUR.command"
