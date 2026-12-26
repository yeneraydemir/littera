# Littera — Windows sürümü

Bu klasör Mac sürümüne dokunmaz. Windows paketi, üst klasördeki aynı kod dosyalarından
(main.js, preload.js, src/) geçici bir kopyada hazırlanır; veriler (veri.json, yedekler) pakete girmez.

## Windows'a kurmak
- **Littera-Kurulum-x64.exe** (varsa): çalıştır → kurulum yeri seç → masaüstü ve Başlat menüsü kısayolu oluşur.
  Kaldırmak: Ayarlar → Uygulamalar → Littera → Kaldır.
- **cikti/Littera-Windows-x64.zip**: zip'i kalıcı bir klasöre çıkar (ör. Belgeler\\Littera), **Littera.exe**'yi çalıştır.
  Zip'in içinde alan kişi için **KURULUM.txt** vardır — başkasına göndermek için zip'i olduğu gibi yollamak yeterli.
- İmzasız olduğu için ilk açılışta Windows "Bilgisayarınız korundu" diyebilir:
  **Ek bilgi → Yine de çalıştır**.

## Veriler
- Windows'ta veriler `%APPDATA%\Günlük\veri.json` içinde tutulur (Mac'tekinden ayrı).
- Mac'teki verileri taşımak: Mac'te **Dosya → Yedeği Dışa Aktar…** (⌘⇧E) → oluşan .json dosyasını
  Windows'a kopyala → Windows'ta **Dosya → Yedekten Geri Yükle…**

## Windows'ta farklar
- Kısayollar ⌘ yerine **Ctrl** ile çalışır (Ctrl+N, Ctrl+Z, Ctrl+Shift+L…); ekrandaki ⌘ yazıları Ctrl olarak görünür.
- Pencere Windows'un kendi çerçevesiyle açılır; menü penceredeki menü çubuğundadır.
- Görev çubuğunun sağında Littera simgesi durur (Mac'teki menü çubuğu simgesi gibi).

## Güncel kodla yeniden paketlemek
Mac'te `WINDOWS-PAKETLE.command`'a çift tıkla (Node.js ve internet gerekir) → `cikti/` klasörüne yeni zip gelir.
Kurulum .exe'si yapmak için bilgisayarda wine gerekir; yoksa yalnız zip yapılır.
