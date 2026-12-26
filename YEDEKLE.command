#!/bin/bash
# ══════════════════════════════════════════════════════════════
#  Littera — yedek al
#  Bu dosyaya çift tıkla. Verilerini proje klasörünün içine
#  kopyalar; böylece bilgisayarı sıfırlasan bile klasörü
#  taşıdığında her şey geri gelir.
# ══════════════════════════════════════════════════════════════
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:$PATH"
cd "$(dirname "$0")" || exit 1
PROJE="$(pwd)"
VERI="$HOME/Library/Application Support/Günlük"
HEDEF="$PROJE/yedek"
DAMGA="$(date +%Y%m%d-%H%M)"

bitir() { echo; echo "$1"; echo; read -n 1 -s -r -p "(kapatmak için bir tuşa bas)"; echo; exit "${2:-0}"; }

clear
echo "╭────────────────────────────────────────────────╮"
echo "│   Littera — yedek al                           │"
echo "╰────────────────────────────────────────────────╯"
echo

if [ ! -f "$VERI/veri.json" ]; then
  bitir "✗ Veri dosyası bulunamadı:
   $VERI/veri.json

   Uygulamayı en az bir kez açıp kapatmış olman gerekiyor." 1
fi

mkdir -p "$HEDEF/gecmis"

# 1) Ana yedek — KUR.command bunu otomatik geri yükler
cp "$VERI/veri.json" "$HEDEF/veri.json" || bitir "✗ Kopyalanamadı." 1
echo "▸ veri.json kopyalandı ($(du -h "$HEDEF/veri.json" | cut -f1))"

# 2) Tarihli kopya — üzerine yazılmaz
cp "$VERI/veri.json" "$HEDEF/gecmis/veri-$DAMGA.json"
echo "▸ tarihli kopya: yedek/gecmis/veri-$DAMGA.json"

# 3) Uygulamanın kendi günlük yedekleri
if [ -d "$VERI/yedekler" ]; then
  mkdir -p "$HEDEF/gecmis/uygulama-yedekleri"
  cp "$VERI/yedekler/"*.json "$HEDEF/gecmis/uygulama-yedekleri/" 2>/dev/null
  SAY=$(ls -1 "$HEDEF/gecmis/uygulama-yedekleri/" 2>/dev/null | wc -l | tr -d ' ')
  echo "▸ uygulamanın günlük yedekleri de alındı ($SAY dosya)"
fi

# 4) Özet
KAYIT=$(python3 -c "
import json,sys
try:
    d=json.load(open('$HEDEF/veri.json'))
    p=[('görev',len(d.get('tasks',[]))),('önemli gün',len(d.get('events',[]))),
       ('birikim',len(d.get('savings',[]))),('kart',len(d.get('cards',[]))),
       ('gelir',len(d.get('incomes',[]))),('borç/alacak',len(d.get('borclar',[]))),
       ('abonelik',len(d.get('subs',[]))),('fiyat takibi',len(d.get('watches',[])))]
    print(' · '.join(f'{n} {a}' for a,n in p if n))
except Exception: print('')
" 2>/dev/null)
[ -n "$KAYIT" ] && echo "▸ içerik: $KAYIT"
[ -n "$(python3 -c "import json;print('var' if json.load(open('$HEDEF/veri.json')).get('vault') else '')" 2>/dev/null)" ] \
  && echo "▸ Kasa kayıtların şifreli olarak yedeğin içinde — ana şifreni unutma!"

echo
echo "✓ Yedek hazır:"
echo "  $HEDEF"
echo
echo "ŞİMDİ YAPMAN GEREKEN:"
echo "  Bu klasörün tamamını (gunluk) harici diske, iCloud'a"
echo "  veya bir USB'ye kopyala. Sıfırlamadan sonra klasörü geri"
echo "  koyup KUR.command'a çift tıklaman yeterli — veriler"
echo "  otomatik geri yüklenir."
bitir "Bitti."
