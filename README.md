<p align="center"><img src="build/icon.png" width="96" alt=""></p>
<h1 align="center">Littera</h1>
<p align="center">Kredi kartı, kredi, harcama, birikim, görev ve notların tek yerde.<br>Hesap yok, sunucu yok; verilerin kendi bilgisayarında durur.</p>

<p align="center">
  <a href="https://github.com/yeneraydemir/littera/releases/latest/download/Littera-Mac.dmg"><b>⬇ Mac için indir (.dmg)</b></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/yeneraydemir/littera/releases/latest/download/Littera-Windows-Kurulum.exe"><b>⬇ Windows için indir (.exe)</b></a>
</p>

![Littera paneli](docs/panel.png)

## Mac'e kurulum

1. **Littera-Mac.dmg** dosyasını indirip aç. Apple Silicon (M serisi) ve Intel Mac'lerde çalışır.
2. Littera simgesini **Applications** klasörüne sürükle. Sürüklemeden açarsan kendini oraya taşır.
3. İlk açılışta macOS "Apple doğrulayamadı" der, çünkü uygulama Apple'ın ücretli geliştirici imzasını taşımıyor.
   **Bitti**'ye bas, **Sistem Ayarları → Gizlilik ve Güvenlik**'te en alta in, **Yine de Aç**'ı seç. Bu bir kez gerekir.

Sonra **⌘ Boşluk**'a basıp `Littera` yazman yeterli.

## Windows'a kurulum

1. **Littera-Windows-Kurulum.exe** dosyasını indirip çalıştır (Windows 10/11, 64 bit).
2. "Bilgisayarınız korundu" çıkarsa **Ek bilgi → Yine de çalıştır** de; kurulum dosyası imzasızdır.

Kurulum kendiliğinden biter; Littera masaüstüne ve Başlat menüsüne eklenir.

## İlk açılış

- **Yeni başlıyorum**: cüzdanındaki nakit, girişte başlatma, hatırlatma ve yedek tercihlerin sorulur.
- **Daha önce kullandım**: bu bilgisayardaki ve iCloud Drive / OneDrive'daki yedekler listelenir ya da dosyayı kendin seçersin.
  Eski bilgisayarında dosyayı **Dosya → Yedeği Dışa Aktar** ile oluştur; şifreli yedek de yüklenir.

## Güncelleme

Yeni sürüm çıkınca sağ altta **"Littera … çıktı"** görünür; **Güncelle**'ye bas. Önce verin yedeklenir, dosya indirilip doğrulanır, sonra Littera yeni sürümle açılır.
Elle bakmak için: **Ayarlar → Sürüm ve Güncelleme → Güncellemeyi denetle**. Kendiliğinden denetlemeyi oradan kapatabilirsin.

1.0.0 sürümünde bu özellik yoktur: Littera'dan çık, son sürümü bir kez elle indirip kur. Verilerin yerinde kalır.

## Neler yapar

- **Kredi kartı**: ekstre, asgari, taksit ve faiz hesabı, limit kontrolü
- **Krediler**: ödeme planı, bankayla eşitleme, kredi ortakları, blokaj
- **Cüzdan, birikim, bütçe, depozito, borç/alacak** ve net varlık
- **Söyle, kaydedeyim**: "500 TL market" yaz ya da söyle, kaydolsun
- **Görev, takvim, not, abonelik, fiyat takibi** ve şifreli kasa

Hesaplar bilgilendirme amaçlıdır; bankanın rakamı esastır. Ayrıntılar: [docs/KILAVUZ.md](docs/KILAVUZ.md)

## Gizlilik

Kayıtların `~/Library/Application Support/Günlük` (Mac) ya da `%APPDATA%\Günlük` (Windows) içinde durur ve bir Littera sunucusuna gönderilmez.
İnternet yalnız kurları almak, takip ettiğin ürünlerin sayfasını açmak ve GitHub'da yeni sürüm olup olmadığına bakmak için kullanılır. İstersen yedeğin bir kopyası kendi iCloud Drive / OneDrive klasörüne konur.

## Geliştirme

```bash
npm install
npm start
npm test
npm run mac       # dist/Littera-Mac.dmg (Mac'te)
npm run windows   # dist/Littera-Windows-Kurulum.exe (Windows'ta)
```

`v` ile başlayan bir etiket gönderilince GitHub Actions iki kurulum dosyasını derler, dener ve sürüm sayfasına koyar.

[MIT lisansı](LICENSE)
