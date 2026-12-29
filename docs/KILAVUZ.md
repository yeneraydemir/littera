# Littera — ayrıntılı kılavuz

Kurulum için [README](../README.md). Burada özelliklerin nasıl çalıştığı ve kod düzeni anlatılır.

## Kaynak koddan kurulum (geliştiriciler)

**İlk kurulum:** `KUR.command` dosyasına çift tıkla (Node.js gerekir). Kod uygulamanın içine konur ve
Littera, Uygulamalar klasörüne kurulur; **bu klasörü sonra silebilirsin**. İçinde `yedek` klasörü varsa
önce onu başka yere al.

**Güncelleme:** yeni sürüm çıkınca Littera haber verir, **Güncelle** demen yeter. Koddaki kendi
değişikliğini kurmak için `GÜNCELLE.command` dosyasına çift tıkla: testler geçerse açık Littera'yı
kapatır, verini yedekler ve yeniden kurar. Kod bozuksa ya da yeni sürüm açılmazsa eskisi kalır.

**Kurmadan denemek:** `npm start` kodu bu klasörden çalıştırır. Kod değişince sağ altta
**"Yeni sürüm hazır — Yeniden başlat"** çıkar; menüden de: **Araçlar → Güncellemeyi Uygula (⌘⇧R)**.

## Dosyalar nerede

| Ne | Nerede |
|---|---|
| Uygulama | `/Applications/Littera.app` |
| Kod | uygulamanın içinde |
| Veriler | `~/Library/Application Support/Günlük/veri.json` |
| Günlük yedekler | `~/Library/Application Support/Günlük/yedekler/` (son 30 gün) |
| İkinci kopya | `iCloud Drive/Littera Yedekleri/` (ya da Ayarlar'da seçtiğin klasör, son 30 gün) |
| Girişte başlatma | `~/Library/LaunchAgents/com.littera.app.giris.plist` (Ayarlar'dan kapatınca silinir) |

Veriler kodun dışında durduğu için uygulamayı silip baştan kursan bile kaybolmaz.

### Kod düzeni

| Dosya | İçerik |
|---|---|
| `main.js` | ana süreç: veri dosyası, yedekler, fiyat taraması, pencere, menü |
| `src/senkron.js` | arayüz ↔ ana süreç veri yaması (bkz. "Veri güvenliği") |
| `src/kart.js` | kredi kartı hesap motoru |
| `src/bolumler/01-temel.js … 17-baslat.js` | arayüz, bölüm bölüm (notlar, görevler, cüzdan, fiyat, kasa, ay özeti, ayarlar…) |
| `test/` | otomatik testler — `node test/hepsi.js` |

## Veri güvenliği

- **Yama ile kayıt**: arayüz her kayıtta bütün veriyi göndermez, yalnızca **değişen yerleri** gönderir; ana süreç
  bunları kendi verisine işler. Arka planda fiyat taraması sürerken yaptığın bir değişiklik taramayı silmez; tarama
  bitince gelen veri de açık bir pencerede düzenlediğin kaydı ezmez (eskiden ikisi de olabiliyordu).
- **Diske yazım**: her yazım ayrı bir geçici dosyaya yapılır, diske işlendiği doğrulanınca (fsync) tek hamlede
  `veri.json`'un yerine geçer. Geç biten eski bir yazım yenisinin üstüne geçemez.
- **Açılışta**: `veri.json` okunamazsa sırayla `veri.yedek.json` ve en yeni günlük yedek denenir; okunamayan dosya
  silinmez, `.bozuk-…` adıyla kenara konur.
- **Yedekten dönüş / içe aktarma** öncesinde o anki veri `yedekler/…-oncesi-….json` olarak saklanır.
- **Testler**: `GÜNCELLE.command` kodu kurmadan önce `node test/hepsi.js` çalıştırır (kart hesapları, veri yaması,
  ay özeti, arayüz dosyaları). Biri bile geçmezse güncelleme yapılmaz, açık sürüme dokunulmaz.

## Ay Özeti

Bir ayın tek ekranda dökümü (‹ › ile önceki aylar): **eline geçen** (gelir tahsilatları, cüzdana giren, alacak
tahsilatları), **harcadığın** (kart + elden; karta/birikime aktarılan para ve kart ödemeleri harcama sayılmaz),
kart borcuna ödediğin, o ay kesilen ekstre (dönem borcu, asgari, ödenen, kalan), cüzdan kategorileri, birikim
değişimi, abonelikler, fiyatı düşen ürünler ve görevler. Geçen ayla karşılaştırır. Hiçbir kaydı değiştirmez.

## Arka planda başlama ve ikinci yedek

- **Mac açılınca arka planda başlat** (Ayarlar → Fiyat Takibi, varsayılan açık): Littera girişte pencere açmadan menü
  çubuğunda başlar; fiyat kontrolleri ve hatırlatmalar kaçmaz. Simgesine tıklayınca pencere açılır.
- **Yedeklerin ikinci kopyası** (Ayarlar → Yedekleme, varsayılan açık): günlük yedek, en fazla saatte bir
  güncellenerek **iCloud Drive/Littera Yedekleri** klasörüne de kopyalanır (istersen harici disk gibi başka bir klasör
  seçebilirsin). Bu kopyalar "Yedekten Geri Yükle" ile doğrudan geri yüklenebilir.

## Bölümler

Panel · Ay Özeti · Görevler · Takvim · Notlarım · Kredi Kartı · Krediler · Birikimler · Nakit Harcamalar ·
Gelirler & Burs · Abonelikler · Fiyat Takibi · Kasa · Ayarlar

## Takvim · 7 gün saat saat

Takvim'in üstünde **🕘 7 gün · saat saat** düğmesi: bugün (ya da takvimde seçtiğin gün) ve sonraki 6 gün yan yana,
saatler satır satır. Görev ve etkinliklere **saat** ve **süre** verilebilir; saatli olanlar o saate süresi kadar
yerleşir (çakışanlar yan yana), saatsizler, tatiller ve para vadeleri üstteki "gün boyu" satırındadır.
- Kırmızı yatay çizgi = şu an (kendiliğinden ilerler); saat çizgileri tam saatte düz, yarım saatte silik.
- Boş bir saate tıkla → o gün ve saate görev ekle (yarım saate yuvarlanır). Bloğa tıkla → düzenle, kutucuk → tamamla.
- Her gün/hafta tekrar eden açık görevler sonraki günlerde çizgili görünür; tarihi geçmiş açık görevler bugünün
  "gün boyu" satırında ⚠ ile durur. ‹ › ile 7 gün ileri/geri, gün başlığına tıklayınca o gün aylık takvimde açılır.

## Kredi kartı (defter modeli)

Kartın bütün rakamları **girdiğin kayıtlardan** hesaplanır: harcamalar, taksitli alışverişler, iadeler,
nakit avans, faiz/ücret, ödemeler ve karta yüklenen para. Kart kodu `src/kart.js` içindedir; kuralları `test/kart-test.js` sınar.

- **Adım adım kurulum**: yeni kart açınca (ya da kartın üstündeki **Adım adım** ile) bankanın ekranındaki
  adlarla sırayla sorar: kart & limit → hesap kesimi ve asgariyi son ödeme günü → Kalan Hesap Özeti Borcu
  ve Kalan Asgari → Toplam Borç ve Gelecek Dönem Taksitleri → Kullanılabilir Kart Limiti ile kontrol →
  bankadaki gibi özet tablo. Kesimden sonraki harcamalar = toplam − hesap özeti − gelecek taksitler.
  Kartta kayıt varsa rakamlar bankayla karşılaştırılıp farklar işlenir.
- **Kart özeti** bankanın ekranıyla aynı düzende: Toplam / Kullanılabilir Kart Limiti · Toplam Borç ·
  Gelecek Dönem Taksitleri · Gelecek Hesap Özeti (Kalan Hesap Özeti Borcu, Kalan Asgari, hesap kesimi, son ödeme).
- **Ekstre mantığı** bankanınki gibidir: kesim gününden önceki işlem o ayın, sonrası sıradaki ayın
  ekstresine yazılır; taksitin her parçası art arda ekstrelere düşer. Eski bir taksitli alışverişi
  girerken alış tarihini yazman yeter — kaçıncı taksitte olduğun kendiliğinden çıkar.
- **Dönem borcu** = önceki ekstreden kalan (faiziyle) + o ekstreye yazılanlar. **Asgari** = dönem borcu × %20
  (müşteri limiti ≤ 100.000) / %30 (100.000–200.000) / %40 (üstü); banka farklı derse karşılaştırmadan sabitlenir.
- **Borç Öde**: ödeme kalan asgariyi ve kalan dönem borcunu *birlikte* düşürür; asgari bitince yalnızca
  dönem borcundan, o da bitince kesimden sonraki harcamalardan (güncel borç) düşer. Para karta yüklü
  paradan, bir birikimden ya da başka yerden çıkabilir.
- **Para Yükle**: para kartta yüklü bakiye olarak durur, net borçtan düşülür. **Borca uygula** ile
  asgari ve dönem borcuna işlenir. Yüklenen para **kullanılabilir limiti artırmaz** — limit yalnızca
  kart borcu ödenince (Borç Öde / Borca uygula) açılır.
- **Güncel borç** = kalan dönem borcu + kesim sonrası harcamalar. **Toplam borç** = güncel borç +
  gelecek taksitler. **Kullanılabilir limit** = limit − toplam borç (yüklü para düşülmeden).
- **Bankadaki Rakamlar** (karşılaştırma): banka uygulamasındaki rakamları yaz; kayıtlarla farkı gösterir
  ("kayıtlarında 5.000₺ eksik — girilmemiş harcama olabilir"). İstersen farkı kayıtlara işler
  (girilmemiş harcama / ödeme / taksit / faiz olarak, "Banka farkı" etiketiyle); sonra rakamlar
  bankayla birebir tutar. Karttaki yüklü para bankada borçtan düşülmüş sayılır.
- **Ekstreler** şeridinde her aya tıklayınca o ekstreye neyin yazıldığı, asgarisi, ödenen ve kalanı görünür.
- Hesap kesildiğinde açılışta bildirim gelir; bir sonraki ekstre "tahmini" olarak önceden görünür.
- Her ekleme, düzenleme, ödeme ve silme sağ altta **Geri al** ile geri alınabilir (⌘Z).
- **Girilmemiş taksit borcu**: ⚙︎ Ayarlar'da bankadaki toplam borcu yazarsan (ör. toplam 70.000, dönem
  30.000) aradaki fark (40.000) "girilmemiş taksit borcu" olarak toplam borca sayılır.
- **Kart ekranı**: üstte üç kutu — *Bu ay ödemen gereken* (kalan hesap özeti, asgari, son gün), *Toplam borç*,
  *Kullanılabilir limit*. Altında **Ay ay ödemelerin** tablosu: her ödeme günü için taksitler, harcamalar,
  dönem borcu ve asgari (bir aya tıklayınca içindekiler açılır). Bankadaki gibi ayrıntılı tablo "Banka
  uygulamasındaki gibi ayrıntılı göster" altında; seyrek kullanılan işlemler ••• menüsünde.
- **Sonraki ay asgari**: üstteki turuncu kutu sıradaki ekstrenin tahmini asgarisini, dönem borcunu, son ödeme
  gününü ve bu ekstreyle biten taksitleri gösterir.
- **Sıradaki hesap özeti**: hemen altındaki bölüm, bir sonraki kesimde (ör. 5 Aralık) hesap özetine neyin yazılacağını
  ayırır — tek çekim harcamalar (girdiklerin · kartı eklerken girilen tutar · bankayla karşılaştırınca eklenen),
  nakit avans, taksitler, önceki ekstreden devreden borç ve faiz/ücretler. Her satırın yanında asgariye ne kadar
  kattığı yazar; parçaların toplamı hesap özetine, asgari katkıları asgariye eşittir. Satıra tıklayınca kalemler açılır.
  Bu ayın hesap özetinden ödenmemiş kısım, son günü gelmemiş olsa da **faiziyle birlikte şimdiden dahildir**
  (yıl dönümünde de: Aralık'tan kalan Ocak'a geçer). Ödediğin kadar düşer, tamamını ödersen ikisi de kalkar.
- **Devreden borca faiz**: ödenmeyen borç bir sonraki kesimde yeni ekstreye geçerken faizi de (kalan asgariye gecikme,
  gerisine akdi faiz, KKDF + BSMV dahil, tahmini) eklenir. O ekstreyi bankayla karşılaştırdıysan ya da faizi elle
  "Faiz / ücret" olarak girdiysen otomatik faiz eklenmez — iki kez sayılmaz.
- **Bölümleri küçültme**: kart ekranındaki her bölüm (Bu ay ve sonraki ay · Sıradaki hesap özeti · Borç ve limit ·
  Taksitler ay ay · Taksitler · Harcama kategorileri · Hareketler · Ne kadar ödersen ne olur) başlığına tıklayınca
  küçülür; küçükken başlıkta kısa özeti görünür. Seçim kalıcıdır.
- **Karttan para çek**: kartta yüklü para varken "Para çek" (yüklü para şeridinde) ya da ••• → "Karttan para çek".
  Yüklü paradan çekilen kısım faizsizdir — yalnız yüklü bakiye azalır; fazlası nakit avans olur (sıradaki ekstreye,
  faizli). Para Cüzdan'a, bir birikime ya da başka yere gidebilir. Cüzdan'da da "…kartındaki yüklü paramı çektim"
  seçeneği aynı işi yapar. Geri alınca çekim ve avans birlikte geri döner. Testi: `node test/cekim-test.js`.
- **Harcama kategorileri**: harcamalar girerken seçtiğin kategoriye göre (Market, Yemek & kafe, Ulaşım & yakıt…) toplanır.
  Bu dönem (sıradaki ekstre) / son ekstre / son 3 ekstre / tümü seçilebilir; her kategoride tutar, yüzde,
  işlem sayısı ve geçen aya göre fark görünür. Taksitler ekstreye düştüğü parça kadar sayılır (Tümü'nde tamamı),
  iade kendi kategorisinden düşer, nakit avans ve faiz ayrı satırdır. Ekstrede olup hangi harcama olduğu girilmemiş
  kısım (açılış, banka farkı) "Kategorisi belli değil" olarak ayrıca gösterilir. Bir kategoriye tıklayınca
  Hareketler yalnız o kategoriyi gösterir. Testi: `node test/kategori-test.js`.
- **Bölümleri küçült**: "Ay ay ödemelerin", "Taksitler", "Hareketler" ve "Ne kadar ödersen ne olur" başlığına
  tıklayınca bölüm tek satıra iner (kısa özetiyle); tercih kalıcıdır. Açıkken kısa liste gösterilir (4 ay, 3 taksit,
  son 5 hareket) — altta "Tümünü göster". Hareketlerdeki taksitler ay çiplerini göstermez (Taksitler'de var).
- **+ Taksit** adım adım sorar: ürünün adı ve ne zaman alındığı → toplam taksit ve tutar → kaç taksit kaldı
  (taksitler kutucuk kutucuk tarihleriyle gösterilir, "4/6" karışıklığı olmasın) → ödeme günü → not ve
  "Bilgilerin doğru mu?" özeti (her ay o taksit, o ayki dönem borcu ve asgari). Taksit satırlarında kalan
  her taksit tarihiyle görünür; Düzenle aynı sihirbazı açar.
- **Bankadaki ay ay tutarlar**: banka uygulamasındaki gelecek dönem taksitlerini ay ay yaz (Kasım 2.000,
  Aralık 8.000…). Hangi alışverişten geldiğini girmeden aylar doğru hesaplanır; tek tek girdiğin taksitler bu
  tutarların içinden düşülür, çift sayılmaz. Taksitler bölümünde "Bankadaki ay ay tutarlar".
- **Taksit girmenin iki yolu** (sihirbazın ilk sorusu):
  - *Bankadaki taksiti gir*: bankada zaten görünen bir taksiti kaydeder; girilmemiş taksit tutarından
    düşer, toplam borç değişmez. "Kaçıncı taksitte?" (3/9 ise 3) yazarsan kalan taksitler doğru aylara dağılır.
  - *Yeni taksitli alışveriş*: yeni aldığın taksitli ürün; toplam borca eklenir.
- **Dönem Borcu (ekstre tutarı)** ile **Kalan Hesap Özeti Borcu** ayrı tutulur: ekstre 40.000, kalan
  25.000 ise aradaki 15.000 "Bu dönem ödenen" olarak görünür ve asgariye sayılır.
- **Geçiş**: eski sürümdeki kart, o anki rakamlarla "açılış bakiyesi" olarak taşındı; eski alanlar
  silinmedi. Açılış ⚙︎ Ayarlar'dan düzenlenir.


## Krediler

İhtiyaç, konut, taşıt, eğitim, ticari kredileri ve ödeme planlarını takip eder. Kod `src/kredi.js` (hesap motoru)
ve `src/bolumler/18-kredi.js` (ekran); kuralları `test/kredi-test.js` sınar.

- **Ödeme şekilleri**: *Eşit taksitli* (her ay aynı tutar) · *Azalan taksitli* (eşit anapara — taksit her ay azalır) ·
  *Balon ödemeli* (son taksitte toplu ödeme) · *Bankanın planını gir* (artan/değişken taksit: banka tablosunu yapıştır).
- **Hesap**: faiz = kalan anapara × aylık faiz (**aylık ya da yıllık** yazılır; yıllık akdi faiz ÷ 12 = aylık); KKDF + BSMV faizin üstüne eklenir (ihtiyaç/taşıt %15 + %15, konut 0,
  ticari %5 BSMV — tür seçince kendiliğinden gelir, değiştirilebilir). Faizi bilmiyorsan aylık taksiti yaz, faiz bulunur.
  Ödemesiz dönemde yalnız faiz ödenir.
- **Otomatik çekim** (varsayılan): tarihi gelen taksit ödenmiş sayılır. Kapatırsan her taksiti "ödedim" ile işaretlersin;
  işaretlenmeyen geçmiş taksit **gecikti** olur (menüde kırmızı rozet).
- **Ara ödeme / erken kapama**: anaparadan düşer; *vade kısalsın* ya da *taksit azalsın* seçilir, faiz kazancı önceden görünür.
- Taksitler **Takvim**, **Aylık Akış**, **Panel** ve **Net Varlık**'ta (kalan anapara yükümlülük) görünür.
- **Kredinin hesaba geçtiği gün**: girersen ilk taksitin faizi bankadaki gibi gün sayısıyla hesaplanır (gün/30) —
  ilk ay 44 gün sürüyorsa ilk taksit o kadar büyük olur, sonrakiler değişmez.
- **Tatil kayması** (varsayılan açık): taksit günü hafta sonu ya da resmî/dini bayrama denk gelirse ilk iş gününe kayar
  (arifeler ve 28 Ekim yarım gün — iş günü sayılır). Bayram tarihleri 2027 sonuna kadar gömülü; sonrası için hafta sonu
  ve sabit tatiller uygulanır. Planda kayan taksitler ↷ ile işaretli.
- **Kesintiler**: "Hesabına geçen" (100.000 çektin, 96.000 geçti → 4.000 kesinti), taksite eklenen aylık sigorta/ücret,
  ya da cepten ödenen tek seferlik masraf. Kredi kartında **gerçek maliyet** (toplam ödeme − eline geçen) ve
  **gerçek yıllık maliyet** (kesinti, sigorta, vergi dahil iç verim oranı) görünür.
- **Bankada bloke duran para**: kredi formunda tutarı ve (biliyorsan) çözüleceği günü yaz; boşsa son taksit günü sayılır.
  Masraf değildir: toplam maliyeti artırmaz, baştan kullanamadığın için gerçek yıllık oranı yükseltir. Net Varlık'ta varlık olur,
  Depozitolar'da ve Takvim'de görünür, günü gelince hatırlatılır; kredi kartındaki **✓ Geri aldım** ile kesintili/parça parça kapanır.
- **Taksit hangi hesaptan çıkıyor**: bir birikim seçersen ödenen her taksit o birikimden düşülür (bağladığın günden
  itibaren; önceki taksitler düşülmez). "Ödendi" geri alınırsa para iade edilir.
- **Kredi Ortakları**: krediden birine para verdiysen (**+ Ortak ekle**) o kişi her taksitin kendi payı kadarını sana öder.
  Baştan ortaksa pay = verdiğin tutar ÷ hesaba geçen para; sonradan ortak olduysa verdiğin tutar ÷ o günkü kalan anapara
  (yüzde elle de yazılabilir). Her ayın bir **tiki** var: tikleyince o ay ödendi, tekrar tıklayınca geri alınır; istersen para
  seçtiğin birikime eklenir. Farklı tutar ödediyse "Farklı tutar ödedi" — eski aydan başlayarak kapanır. Senin ara ödemen ya da
  krediyi erken kapatman ortağın borcunu azaltmaz. Payı Takvim, Aylık Akış ve Net Varlık'ta görünür; ödemediyse taksit günü hatırlatılır.
- **Bankayla eşitle**: toplam bankadakinden farklı çıkıyorsa bankanın yazdığı toplamı (baştan sona ya da bugünden sonra kalan)
  ve/veya aylık taksiti gir. Bilinen sebepler denenir (vergi faize dahil, ilk ay gün farkı, sigorta, yıllık faiz yazılması) ve
  bulunursa söylenir; plan her durumda bankanın rakamına kuruşuna eşitlenir. Girdiğin bilgiler değişmez, eşitleme kaldırılabilir;
  kredi bilgilerini değiştirirsen eşitleme durur ve uyarı çıkar. Aynı alanlar kredi eklerken de var.
- **Teklifleri karşılaştır**: aynı tutar ve vade için en çok 3 banka teklifi (faiz, kesinti, aylık sigorta) — gerçek
  maliyete göre sıralanır, en ucuzuyla tek tıkla kredi eklenir.

## Birikimler: kâr/zarar ve hedef planı

- Döviz/altın birikimine **ortalama alış kurunu** girersen bugünkü kurla kâr/zarar (₺ ve %) görünür; üstte toplam kâr/zarar.
- **Hedef tutar + hedef tarihi** olan birikimde: hedefe yetişmek için ayda ne kadar gerektiği, son ~3 ayda ayda ne kadar
  eklediğin ve bu hızla hedefe ne zaman ulaşacağın (zamanında / kaç ay geç).

## ⌘K — her yerde ara

Görev, not, önemli gün, kart işlemi, cüzdan, kredi (ve pay verilen kişi), abonelik, ürün, birikim, gelir, borç/alacak,
mal varlığı ve bölüm adları. Tutar da aranır ("1250" → ±%2). ↑↓ seç, Enter git, Esc kapat. Kasa aranmaz.

## Kategoriler

Hazır liste 8 kategoridir: Market, Yemek & kafe, Ulaşım & yakıt, Ev & fatura, Alışveriş, Sağlık & bakım, Eğlence, Diğer.

- **Yeni kategori**: kategori seçilen her kutunun sonundaki **＋ Yeni kategori…** (hızlı pencerede **＋ Yeni**) ya da
  Ayarlar → **Harcama Kategorileri**. Orada ad, simge ve tanınacak kelimeler de düzenlenir ("mama, veteriner" → "300 TL mama" Kedi'ye yazılır).
- **Eski kategoriler** (Kafe, Yakıt, Ev, Kişisel bakım, Hediye, Eğitim, Bağış) kaybolmadı: kayıtlar olduğu gibi durur, üst kategoride sayılır.
  Ayarlar'dan tek tıkla geri eklenince eski kayıtlar yeniden kendi kategorisinde görünür.
- **Kaldırma** kayıt silmez; kayıtların hangi kategoride sayılacağı sorulur. Kod: `src/bolumler/01b-kategori.js`, test: `node test/ozel-kategori-test.js`.

## Kategori bütçesi

Ay Özeti'nde (ya da Panel'de) **Bütçe belirle**: market, yemek, ulaşım… her kategoriye aylık sınır. Kart + cüzdan birlikte
sayılır (alışveriş tarihine göre, Ay Özeti ile aynı kural); karta işlenen cüzdan kaydı bir kez, karta yükleme hiç sayılmaz.
%80'e gelince ve aşınca bir kez bildirim gelir.

## Kredi kartı araçları

- **Limit sınırı**: kullanılabilir limiti aşan harcama, yeni taksit ya da nakit avans girilemez (1 ₺ kaldıysa 2 ₺'lik
  harcama olmaz) — kart ekranı, hızlı harcama, Cüzdan ve borç ödemesinde aynı kural. Karta yüklenen para limiti açmaz.
- **Kartı eklemeden önce alınmış taksit** toplam borcu ve limiti değiştirmez, yalnızca aylara dağılır. Bankadaki borçta
  başka bir kalemde (kesimden sonraki harcamalar / banka farkı) sayılmışsa o kısım sıradaki ekstreden düşülür; kayıt
  silinince geri gelir.
- **Borç ve limit paneli**: toplam borç iki gruba ayrılır — **nakit borç** (bu ekstreden kalan + kesimden sonraki
  harcamalar) ve **taksit borcu** (kesimde eklenecek + sonraki aylardaki taksitler); limit çubuğunda aynı renklerle görünür.
  Altında **Taksitler ay ay**: her kesimde ne kadar taksit yazılacak, hangi taksit bitiyor, sonra ne kadar taksit borcu kalıyor.
  "Sonraki ay asgari" kutusu o ekstreyle biten taksitleri ve sonraki ay taksitin ne kadara düşeceğini de söyler.
- Kesim ve son ödeme günü kart eklerken ve Kart Ayarları'nda **1–31 arası gün** olarak seçilir.

- **Hangi kartla alayım?** (Kredi Kartı sayfasının üstünde): bugünkü harcama hangi ekstreye yazılır, son ödeme ne zaman —
  en uzun faizsiz süreyi veren kart önde; tutar yazarsan limiti yetmeyen sona düşer.
- **Ekstreden aktar**: bankanın CSV dosyasını seç ya da PDF ekstredeki satırları kopyalayıp yapıştır. Tarih + tutar okunur,
  kategori işyeri adından tahmin edilir; kayıtlarda zaten olan (aynı gün aynı tutar), önceki taksit parçaları (2/6…) ve
  ödemeler seçili gelmez. Eklemeden önce satır satır kontrol edersin; "Geri al" ile hepsi geri alınır.

## Hatırlatmalar

Ayarlar → Hatırlatmalar. macOS bildirimi; uygulama menü çubuğunda çalıştığı sürece pencere kapalıyken de gelir.
- Kart son ödeme: asgari ödenmediyse N gün önce (varsayılan 3) ve son gün sabahı.
- Kredi taksiti: otomatik çekimde 1 gün önce ("bakiyen yeterli olsun"), elle ödemede N gün önce + o gün.
- Abonelik yenileme: N gün önce. Ödeme yapınca / asgari kapanınca hatırlatma kendiliğinden düşer.
- Kritik görev: bitişe 4 saat kala (görev eklendiğinde daha az kaldıysa hemen) ve son 1 saat kala. Bitiş = tarih + saat; saat yoksa gün sonu (23:59). Görev tamamlanınca bildirim düşer; bitiş geçtiyse eski bildirim gönderilmez. Kontrol dakikada bir.

## Abonelikler

Her aboneliğin **yıllık** maliyeti görünür. **Kullanmıyorum** diye işaretlediklerin ayrı listelenir (iptal edersen yılda ne kalır);
**İptal ettim** aboneliği iptal edilenlere taşır (geri alınabilir). Abonelik başına yenileme hatırlatması açılıp kapatılabilir.

## Fiyat takibi: yüzde alarmı ve stok

Ürünü düzenlerken **yüzde alarmı** (ör. %15): alarm kurulduğundaki fiyattan o kadar düşünce bir kez bildirim; fiyat eşiğin
üstüne çıkınca yeniden kurulur. **Stok takibi**: sayfanın yapısal stok bilgisinden (schema.org, ürün etiketi) okunur;
tükenince ve tekrar stoğa girince bildirim gelir, kartta "stokta yok" etiketi görünür.

## Hızlı harcama penceresi

**⌥⌘N** (her uygulamadayken), menü çubuğu simgesi ya da Araçlar menüsü → küçük pencere: tutar, nereden (cüzdan / kart —
en uzun faizsiz süreyi veren kart ★ ile işaretli), kategori, açıklama → Enter. Kategorinin bütçe durumu anında görünür.

## Yıl özeti

Ay Özeti → **Yıl**: ay ay giren/harcanan, kategori dağılımı, en çok harcanan ay, ödenen kart ve kredi faizi, kart ekstrelerinin
seyri. **PDF olarak kaydet** ile dışa aktarılır.

## Fiyat takibi

- **Kontrol sıklığı**: Fiyat Takibi sayfasının üstündeki ⏱ seçiciden (ya da Ayarlar → Fiyat Takibi →
  Kontrol aralığı) istediğin saat: en sık **4 saatte bir**, en seyrek haftada bir. 4'ün altı girilirse 4 olur.
- **Grafik süreye göre gruplanır**: birkaç günlük takipte gün gün, ~3 haftadan sonra hafta hafta, aylarca
  sonra ay ay. Ayrıntıda (ürüne ya da grafiğe tıkla) 7G / 30G / 3A / 1Y / Tümü aralığı ve Gün / Hafta / Ay
  ölçeği elle de seçilir. Çizgi düşüşte yeşil, artışta kırmızı; gri bant o dönemdeki en düşük–en yüksek
  aralık; turuncu kesikli çizgi hedef fiyat. Üzerine gelince o günün/haftanın ayrıntısı çıkar.
- **Şüpheli fiyat koruması**: fiyat son ölçümlere göre %50'den fazla düşer ya da %100'den fazla artarsa
  (29.000 → 40 gibi) bir kez daha okunur; yine tutmazsa grafiğe ve "fiyat düştü" bildirimine işlenmez,
  "Şüpheli fiyat — kontrol et" kutusunda sorulur. **Doğru** dersen yeni fiyat olarak kabul edilir; **Hatalı**
  dersen o değer bir daha hiç seçilmez. Sayfada birden fazla fiyat varsa (taksit, kargo, indirim tutarı)
  önceki fiyata en yakın olan seçilir. Eşikler Ayarlar → Fiyat Takibi'nde.
- Eski sürümde kaydedilmiş hatalı ölçümler otomatik ayıklanır (grafiğe/istatistiğe girmez); ayrıntıdaki
  **Tüm ölçümler** listesinden tek tek ya da topluca silinebilir. Her işlem **Geri al** ile geri alınır.
- Kartlarda: son değişim, 7 gün / 30 gün / takipten beri yüzdeleri, en düşük, zaman ağırlıklı ortalama ve
  "bu fiyat iyi mi?" yorumları (en düşük fiyat, ortalamanın altı/üstü, **indirimden önce fiyat şişirilmiş mi**,
  kaç gündür sabit, hedefe ne kadar kaldı). Hedef bildirimi artık yalnızca hedefe ilk inildiğinde gelir.

## Söyle, kaydedeyim

Sol menüde Littera adının hemen altındaki **🎙 Söyle, kaydedeyim** düğmesine bas (ya da ⌥⌘N / menü çubuğu).
Açılan Hızlı Harcama penceresinin en üstündeki kutuya yaz ya da **sesle söyle**
(Mac: `fn` tuşuna iki kez bas · Windows: `Win + H`), Enter'a bas:

> kredi kartı borcu ödedim 14000₺, 500₺ market alışverişi yaptım

Uygulama cümleyi işlemlere böler ve anladığı her işlemi **hemen kaydeder**, onay sormaz. Ekranda ne kaydettiği
görünür ("₺14.000 Bonus borcuna ödendi · Nakit birikiminden"); kendisi seçtiği bir şey varsa altında küçükçe yazar
("kartı tahmin ettim"). Yanlışsa satırın yanındaki ↶ ile o kaydı, "Hepsini geri al" ile hepsini geri alırsın.
Pencere birkaç saniye sonra kendiliğinden kapanır; aynı kutuya hemen yeni bir cümle de yazabilirsin.
Düzeltme kartı yalnız kaydedilemeyen işlem için çıkar (kart limiti yetmiyor, borçtan fazla ödeme, tutar yok).

Anlaşılanlar (internet ve yapay zekâ kullanılmaz — Türkçe kalıplar `src/komut.js`'te):
- **Kart borcu ödemesi** — "kart borcuna 14.000 yatırdım", "Bonus'un asgarisini ödedim" (tutar söylenmezse kalan asgari),
  "ekstreyi kapattım" (kalan dönem borcu), "… Altın hesabından" (o birikimden düşer)
- **Harcama** — "500 TL market", "kartla 3 taksit 6.000 telefon aldım", "nakit 80 lira kahve"; kategori anahtar
  kelimeden (migros, su, ekmek, benzin, taksi, eczane…). Nereden ödendiği söylenmezse **kredi kartından** düşer
  (son kullandığın kart; yoksa bugün en uzun faizsiz süreyi veren). Nakit için "nakit" demen yeter.
  Örnek: "10 tl'ye su aldım" → ₺10 Market harcaması, kredi kartından. "25 liraya simit ve çay" → tek harcama.
- **Cüzdana giriş** — "maaş yattı 45 bin", "ATM'den 2.000 çektim", "elden 500 aldım", "Maximum'dan 3.000 nakit avans"
- Sayılar: 14000 · 14.000 · 14 bin · on dört bin · bin beş yüz · iki buçuk bin

Kart limiti ve "güncel borçtan fazla ödeme" kuralları burada da geçerlidir.

## Döviz, altın ve kripto

Sol alttaki kur listesi **Ayarlar → Döviz, Altın ve Kripto**'dan yönetilir: göster/gizle, sırala (↑ ↓), kaldır,
**+ Para birimi ekle**. Varsayılan: Dolar, Euro, Sterlin, Gram altın, Bitcoin, Ethereum. Katalogda ~30 birim hazır
(JPY, CNY, CHF, AZN, RUB, SAR, AED… SOL, XRP, DOGE, USDT…); katalogda olmayan bir kodu da eklersen kuru internetten
aranır (dövizde open.er-api, kriptoda Binance). Dolar, euro, sterlin ve altın temel birimdir: gizlenir, silinmez.

Her birimin kuru **₺ ya da $** olarak gösterilebilir (Ayarlar'daki satırda ₺ / $ seçimi; sol alttaki kura tıklamak da
ikisi arasında değiştirir). Örn. Bitcoin $91.234 diye görünür. Seçim sol alttaki listeye ve Birikimler → Kur Bilgisi'ne uygulanır;
notlar ve TL hesapları değişmez.

Listedeki her birim **notlarda da tanınır** — sembolü (¥ ₿ Ξ ₼…), kodu (jpy, btc) ve kelimeleri (yen, bitcoin,
eklerken yazdıkların): `100¥`, `0,5 btc`, `2 ETH + 100 dolar`, `5.000 TL kaç yen`. Birikim, gelir ve diğer kayıtlarda
da bu birimler seçilebilir; TL karşılığı aynı kurla hesaplanır. Bir kayıtta kullanılan birimi listeden kaldırsan da
kuru güncellenmeye devam eder.

Kaynaklar: ECB (frankfurter) + open.er-api (döviz), gold-api (altın), Binance (kripto; yedek CoinGecko).
Kod: `src/kur-kaynak.js` (ana süreç ile arayüz ortak). Testi: `node test/kur-test.js`.

## Kredi kartı faiz mantığı

Kartın "Banka / faiz şeması" seçimine göre, aylık, vergiler hariç:

**İş Bankası bireysel (Maximum)** — TCMB'nin azami oranları:

| | 1 Ocak 2027'den itibaren | Aralık 2026 | öncesi |
|---|---|---|---|
| En düşük kademe | 40.000₺ altı: %3,08 | 30.000₺ altı: %3,08 | 30.000₺ altı: %3,25 |
| Orta kademe | 40.000–200.000₺: %3,58 | 30.000–180.000₺: %3,58 | 30.000–180.000₺: %3,75 |
| En yüksek kademe | 200.000₺ üstü: %4,08 | 180.000₺ üstü: %4,08 | 180.000₺ üstü: %4,25 |
| Gecikme faizi | akdi + %0,30 | akdi + %0,30 | akdi |
| Nakit avans akdi / gecikme | %4,08 / %4,38 | %4,08 / %4,38 | %4,25 |

Faizin üzerine KKDF %15 + BSMV %15 eklenir (çarpan 1,30).

**Halkbank Paraf Esnaf (ticari kart)**:

| | 1 Aralık 2026'dan itibaren |
|---|---|
| Alışveriş ve nakit avans faizi (borca bakılmadan) | %4,08 |
| Gecikme faizi | %4,38 |
| Vergi | yalnız BSMV %5, KKDF yok (çarpan 1,05) |
| Asgari ödeme | limitten bağımsız %20 |
| Son ödeme (gün yazılmadıysa) | kesimden 5 gün sonra |

Bilgi için (hesaba kendiliğinden yazılmaz, kesilince harcama olarak gir): yıllık kart ücreti 2.100₺ + BSMV, Halkbank'tan nakit
avans ücreti %1, SGK prim ödemesi %2,66; anlık ve otomatik fatura ödemelerine %4,08 faiz.

Kaynaklar (29 Aralık 2026): [Resmî Gazete 18.12.2026](https://www.resmigazete.gov.tr/eskiler/2026/12/20261218-8.htm) ·
[TCMB](https://www.tcmb.gov.tr/wps/wcm/connect/TR/TCMB+TR/Main+Menu/Istatistikler/Bankacilik+Verileri/Kredi_Karti_Islemlerinde_Uygulanacak_Azami_Faiz_Oranlari) ·
[İş Bankası](https://www.isbank.com.tr/urun-ve-hizmet-ucretleri) ·
[Halkbank](https://www.halkbank.com.tr/tr/urun-ve-hizmet-ucretleri/kredi-kartlari-ve-banka-kartlari) ·
[Paraf Esnaf](https://www.paraf.com.tr/tr/kart-cesitleri/Paraf-Esnaf.html) (asgari ve süre)

Hangi oranın kullanılacağına ödenmeyen borcun son ödeme tarihi karar verir.

Bireysel kartta asgari ödeme (21 Kasım 2026'dan itibaren kesilen ekstreler), **müşteri limitine** göre — o bankadaki bütün kartlarının
toplam limiti: 100.000₺ ve altı %20 · 100.000–200.000₺ %30 · 200.000₺ üstü %40. Daha önce kesilen ekstreler eski
kuralla (≤100.000 %20, üstü %40). Müşteri limitini kart ayarlarına yaz; boş bırakırsan kart limiti kullanılır.

Son ödeme günü hafta sonuna ya da resmî tatile denk gelirse kendiliğinden **bir önceki iş günü** olur
(ör. 20 Aralık 2026 Pazar → 18 Aralık Cuma).

Oranlar Ayarlar'dan veya kart bazında değiştirilebilir (kart ayarlarında elle girilen oran her zaman önceliklidir).
Kart yıllık ücreti gibi ücretler otomatik eklenmez; ekstrende görünce "Faiz / ücret" olarak gir.

## Kısayollar

⌘1–⌘9 bölümler · ⌘N yeni kayıt · ⌘⇧P fiyatları kontrol et ·
⌘L kasayı kilitle · ⌘⇧E yedek al · ⌘R arayüzü yenile

## Yedekleme ve bilgisayar değişimi

Veriler uygulamanın içinde değil, şurada durur:
`~/Library/Application Support/Günlük/veri.json`
Bu klasör bilgisayar sıfırlandığında **silinir**. Proje klasörü (bu klasör) silinmez
ama içinde veri yoktur — ikisini birlikte taşımak gerekir.

**Sıfırlamadan önce:** `YEDEKLE.command` dosyasına çift tıkla.
Verileri `gunluk/yedek/` klasörüne kopyalar. Sonra `gunluk` klasörünün tamamını
harici diske / iCloud'a / USB'ye kopyala.

**Sıfırladıktan sonra:** `gunluk` klasörünü Belgeler'e geri koy, Node.js'i kur,
`KUR.command` dosyasına çift tıkla. `yedek/veri.json` varsa ve sistemde veri yoksa
kurulum onu otomatik geri yükler.

Not: Kasa (şifre kasası) kayıtları yedeğin içinde şifrelidir; ana şifreni
unutursan geri getirilemez.

## Alt görevler

İsteğe bağlı. Görevin üzerine gelip **+ Alt görev** ile ya da Düzenle'deki "Alt görevler" kutusuna
her satıra bir tane yazarak eklenir; satırdaki kutuya yazıp Enter'a basmak da yeni alt görev ekler.

- Alt görevlerin hepsi bitince ana görev kendiliğinden biter (Düzenle'den kapatılabilir).
- Ana görevi bitirirsen bütün alt görevler biter; geri alırsan önceki durumlarına döner.
- Bir alt görevi geri alırsan ya da bitmiş göreve yeni alt görev eklersen ana görev yeniden açılır.
- Bir görevi tamamlayınca (ya da geri açınca) sağ altta **↶ Geri al** butonlu bildirim çıkar; ~7 saniye durur, üzerine gelince süre durur. ⌘Z de aynı işi yapar.
- Tekrar eden görevin yeni kopyası alt görevleriyle birlikte, hepsi açık olarak oluşur.
- Her alt görevin solunda onay kutusu var; kutuya ya da yazının üstüne tıklayınca tik atılır. Adını ✎ ile değiştirebilir, × ile silebilirsin. Sayaca tıklamak listeyi küçültür.

## Gelirler: tahsil edildi

Aktif gelirlerde ve **Gelecek Ödemeler**'de her satırda **✓ Tahsil edildi** var. Tutarı ve paranın
nereye gittiğini seç: **Cüzdana ekle**, **kart borcuna öde** (asgari ve dönem borcundan düşer; borçtan
fazlası kartta yüklü para olarak kalır), **karta yükle**, **birikime ekle** ya da sadece kaydet.

- Aylık/yıllık gelirde sonraki ödeme tarihi ileri alınır; tek seferlik gelir "tahsil edildi" olarak Geçmiş Gelirler'e geçer.
- Son seçtiğin yer bir dahaki sefere hazır gelir. Kaydedince sağ altta Geri al çıkar.
- Tahsilatlar **Tahsil Ettiklerim**'de alacak tahsilatlarıyla birlikte ay ay listelenir; oradan silinirse etkisi de geri alınır.

## Alacaklar: tahsil ettim / alamadım

Alacaklarım üç gruba ayrılır: **Vadesi geldi · tahsil bekliyor**, **Yaklaşan** ve **Şüpheli**.

- **✓ Tahsil ettim**: beklenen tutarın tamamını (taksitliyse bu ayınkini, gecikmiş dahil) tek tıkla işler;
  para varsayılan hedefe (kart, birikim…) gider. Sağ altta Geri al çıkar.
- **Kısmen aldım…**: tutarı ve nereye gideceğini seçerek parça tahsilat.
- **Ertele**: vade gelmedi mi, yeni tarih ver; taksitliyse sonraki aylar da kayar. Kaç kez ertelendiği görünür.
- **Alamadım…**: *Alamayabilirim* → kayıt açık kalır ama net varlık, aylık akış, takvim ve "bu ay alacak"
  toplamına katılmaz. *Alamadım* → kayıt kapanır, kalan "tahsil edilemedi" olarak Kapananlar'da durur
  (Yeniden aç ile geri getirilebilir).
- **Tahsil Ettiklerim**: bütün tahsilatların ay ay listesi ve toplamları; buradan düzenlenip silinebilir.

## Depozito

Gelir & Borçlar → **Depozitolar**: verdiğin (kira, elektrik, kiralık araç…) ya da aldığın (kiracından) ve geri dönecek para.
Harcama ya da gelir sayılmaz; kalan kısmı Net Varlık'ta varlık (verdiğin) ya da yükümlülük (aldığın) olur. Cüzdan ya da bir birikim
seçilirse bakiye değişir, "Sadece kaydet"te değişmez. **Geri aldım / Geri verdim** parça parça ve kesintiyle işlenir, geri alınabilir.
İade tarihi yazılırsa Takvim'de görünür ve hatırlatılır; Aylık Akış tahminine katılmaz.
Kod: `src/bolumler/10b-depozito.js`, test: `node test/depozito-test.js`.

## Borç / alacak hareketleri

Tahsilat ve ödemeler parça parça girilir (30.000'in 15.000'i gibi). Her hareket istenirse
otomatik olarak karta ödeme, birikime ekleme/düşme ya da kart harcaması olarak işlenir;
hareketi düzenlemek veya silmek bu etkileri de geri alır.

## Nakit harcamalar

Elden harcanan paralar. Varsayılan olarak hiçbir birikimi ya da kartı etkilemez;
kayıt bazında "birikimden düş" veya "karta harcama olarak ekle" seçilebilir.

## Notlarım

Üstte sekmeler (Genel, İş, Fikirler… istediğin kadar). **+** ile sekme ekle; sekmeye çift tıkla
ya da **⋯** ile adını/rengini değiştir veya sil (içindeki notlar başka sekmeye taşınabilir ya da
birlikte silinir). Sekmeleri sürükleyip sıralayabilir, bir notu listeden sürükleyip başka sekmeye
bırakabilirsin. **Tümü** bütün sekmelerdeki notları gösterir.

- Not sayısı sınırsız. ⌘N (Notlarım açıkken) yeni not.
- **Madde**: "☐ Madde" düğmesi ya da ⌘⇧L satırı (seçiliyse satırları) madde yapar; satır başına `[] ` yazmak da olur.
  Apple Notlar gibi yuvarlak kutuya tıklayınca tiklenir ve metnin üstü çizilir; tekrar tıklayınca geri döner. Maddede Enter yeni madde
  açar, boş maddede Enter maddeyi bitirir.
- **Üstü çizili metin**: `-metin-` yazınca metnin ortasından çizilir (içinde harf olmalı; `1.000 - 500 -` gibi
  hesaplar etkilenmez).
- Ok işaretli satırlar (`300.000 -> 308.000`, `→`, `=>`, `<-`) hesaplanmaz; yalnızca "400.000 -> altın" gibi birim çevirileri çalışır.
- Yazdıkça otomatik kaydedilir; başlığı boş bırakırsan ilk satır başlık olur.
- Sabitle → listenin en üstünde kalır. Sil → sağ altta **Geri al** çıkar.
- Hiçbir şey yazılmamış boş notlar kendiliğinden temizlenir.

### Notlarda hesap

- Yazarken sayılar kendiliğinden **1.000** biçimine girer (⌘Z geri alır). Tarih, saat, 0 ile başlayan numara ve "Ekim 2026" gibi yıllar bozulmaz.
- `1.000 - 500` → satırın sağında renkli **= 500**. Sonuca tıklayınca (ya da satır sonunda → / Tab) sonuç satıra yazılır,
  sağına yazmaya devam edebilirsin. Yazılı sonuç eskirse (kur değişti) üstü çizilir, yanında güncel değer çıkar; tıklayınca güncellenir.
  ⌘ + tık kopyalar.
- `X = 500`, `kira: 15.000 TL` değişken tanımlar; `X + Y`, `kira * 12` hesaplanır.
- `toplam` / `ortalama` → boş satıra kadar üstteki satırlar. `önceki` → bir üst sonucun değeri.
- `1.000 + %18`, `500 * %20`, `3 x 250`, `2 ^ 10`, parantez.
- Döviz ve altın kenar çubuğundaki güncel kurla TL'ye çevrilir: `50 dolar =`, `$50`, `11.000 - 10 altın`, `2 çeyrek altın`.
  Ters yön: `11.000 TL kaç dolar`, `400.000 kaç altın`. Kur yoksa satırda "kur yok" yazar.
- Araç çubuğundaki **= Hesap** ve **1.000** düğmeleriyle kapatılabilir. Ayrıntı: notun altındaki "Hesap nasıl yapılır?".
