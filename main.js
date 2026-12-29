'use strict';
const { app, BrowserWindow, ipcMain, Notification, shell, dialog, Tray, Menu, nativeImage, powerMonitor, session, globalShortcut } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = require('fs/promises');
const KurKaynak = require('./src/kur-kaynak.js');   // para birimleri: arayüzle ortak
const { guncelleyici } = require('./src/guncelle-ana.js');   // GitHub'dan güncelleme
const Senkron = require('./src/senkron.js');   // arayüzle yama tabanlı veri alışverişi

const KOD_SURUM = '2026.12.29-83-tek-basina';   // her güncellemede artar, Ayarlar'da görünür
const isMac = process.platform === 'darwin';
app.setName('Littera');   // Dock ve menü çubuğunda görünen ad
// Uygulamanın adı değişti ama veri klasörü AYNI kalır: ~/Library/Application Support/Günlük
// (bu satır olmasa ad değişince Electron boş bir 'Littera' klasörüne bakardı)
// LITTERA_VERI: yalnız test için ayrı veri klasörü; o zaman sistemde hiçbir şey değiştirilmez
const DENEME = !!process.env.LITTERA_VERI;
app.setPath('userData', DENEME ? path.resolve(process.env.LITTERA_VERI) : path.join(app.getPath('appData'), 'Günlük'));
const PAKETLI = /app\.asar|\.app\/Contents\/Resources\/app$/.test(__dirname);   // kurulu uygulama: DMG, kurulum dosyası ya da KUR.command (npm start değil)
let win = null;
let tray = null;

/* ----------------------------------------------------------------
   VERİ DEPOSU  —  ~/Library/Application Support/Günlük/veri.json
   Atomik yazım + otomatik yedek. Uygulama kapansa da veri kalır.
------------------------------------------------------------------*/
const DATA_DIR = app.getPath('userData');
const DATA_FILE = path.join(DATA_DIR, 'veri.json');
const BAK_FILE = path.join(DATA_DIR, 'veri.yedek.json');
const YEDEK_DIR = path.join(DATA_DIR, 'yedekler');
const SEMA_SURUM = 19;   // veri şeması sürümü — güncellemelerde veri kaybını önler

const DEFAULT_DATA = {
  version: 1,
  schemaVersion: SEMA_SURUM,
  tasks: [],
  events: [],
  savings: [],
  assets: [],              // mal varlıkları: araç, elektronik, takı, gayrimenkul…
  cards: [],
  krediler: [],           // banka kredileri: ihtiyaç, konut, taşıt… ödeme planı src/kredi.js'te hesaplanır
  incomes: [],
  borclar: [],            // borç & alacak planları (aylık taksitli olabilir) · hareketler[] ile kısmi tahsilat
  depozitolar: [],        // verilen / alınan depozitolar ve iadeleri (src/bolumler/10b-depozito.js)
  nakitHarcamalar: [],    // elden harcanan paralar — varsayılan olarak hiçbir hesabı etkilemez
  subs: [],
  watches: [],
  hatirlatPlan: [],        // arayüzün hesapladığı yaklaşan hatırlatmalar [{ key, at, baslik, govde, git }]
  hatirlatGiden: {},       // gönderilen hatırlatmalar { key: ms } — aynısı iki kez gelmez
  butceUyari: {},          // kategori bütçesi uyarıları { 'YYYY-MM:kat': 80|100 }
  vault: null,              // { salt, iv, ct }  — master şifre ile AES-256-GCM
  notes: '',
  notDefteri: { sekmeler: [], notlar: [], aktif: null },   // Notlarım: sekmeler + sınırsız not
  rates: { usdTry: null, eurUsd: null, gbpUsd: null, goldUsdOz: null, at: null, gecmis: [] },
  settings: {
    checkIntervalHours: 24,
    autoCheckOnLaunch: true,
    notifyOnDrop: true,
    akdiRate: 3.08,         // TCMB aylık azami akdi faiz (1 Aralık 2026, 30.000₺ altı)
    gecikmeRate: 3.38,      // gecikme = akdi + %0,30
    kkdf: 15,               // %
    bsmv: 15,               // %
    cuzdanBaslangic: 0,     // cüzdandaki açılış tutarı
    akisGelirMod: 'oto',    // akışta gelir eğilimi: oto | elle | sabit
    akisGelirOran: null, akisOynaklik: null, akisGiderOran: null, akisBant: true,
    minRatio: 20,           // müşteri limiti 100.000₺ ve altı: %20 (21 Kasım 2026'dan itibaren)
    minRatioMid: 30,        // 100.000–200.000₺: %30
    minRatioHigh: 40,       // 200.000₺ üstü: %40
    minRatioThreshold: 100000,
    minRatioThreshold2: 200000,
    eventLookaheadDays: 30,
    vaultLockMinutes: 10,
    transparency: true,
    malNete: true,          // mal varlıkları net varlığa dahil
    borcEksi: true,         // borçları banka gibi eksi işaretiyle göster
    nakitButce: null,       // aylık nakit harcama bütçesi (isteğe bağlı)
    lastPriceSweep: null,
    fiyatKoruma: true,      // şüpheli fiyat koruması (29.000 → 40 gibi hatalı okumalar)
    fiyatEsikDusus: 50,     // % — bundan fazla düşüş şüpheli sayılır
    fiyatEsikArtis: 100,    // % — bundan fazla artış şüpheli sayılır
    giristeBaslat: true,    // Mac açılınca menü çubuğunda, pencere açmadan başla
    yedekKopya: true,       // günlük yedeğin ikinci kopyası (iCloud Drive ya da seçilen klasör)
    yedekKlasor: null,      // null = iCloud Drive/Littera Yedekleri
    butceler: {},           // aylık kategori bütçesi { market: 8000, … }
    hatirlatAcik: true, hatirlatGun: 3, hatirlatKart: true, hatirlatKredi: true, hatirlatAbonelik: true, hatirlatGorev: true, hatirlatDepozito: true
  }
};

let DATA = null;
let saveTimer = null;

function deepMerge(base, obj) {
  const out = Array.isArray(base) ? base.slice() : { ...base };
  if (!obj || typeof obj !== 'object') return out;
  for (const k of Object.keys(obj)) {
    const bv = out[k], ov = obj[k];
    if (bv && ov && typeof bv === 'object' && typeof ov === 'object' && !Array.isArray(bv) && !Array.isArray(ov)) {
      out[k] = deepMerge(bv, ov);
    } else if (ov !== undefined) {
      out[k] = ov;
    }
  }
  return out;
}

/* Şema göçleri: yeni sürümde alan adı değişirse burada taşınır.
   Kural — hiçbir göç veriyi SİLMEZ, yalnızca ekler veya kopyalar. */
const GOCLER = {
  19: (d) => {
    /* v18 → v19: Krediler bölümü, kategori bütçeleri, hatırlatmalar. Yalnızca boş alanlar eklenir. */
    if (!Array.isArray(d.krediler)) d.krediler = [];
    d.settings = d.settings || {};
    if (!d.settings.butceler || typeof d.settings.butceler !== 'object') d.settings.butceler = {};
    if (!d.hatirlatPlan || !Array.isArray(d.hatirlatPlan)) d.hatirlatPlan = [];
    if (!d.hatirlatGiden || typeof d.hatirlatGiden !== 'object') d.hatirlatGiden = {};
    return d;
  },
  18: (d) => {
    /* v17 → v18: Notlarım bölümü. Sekmeli not defteri eklenir; eski tek
       metin alanı (notes) doluysa ilk sekmeye not olarak kopyalanır.
       Eski alan SİLİNMEZ. */
    const nd = (d.notDefteri && typeof d.notDefteri === 'object') ? d.notDefteri : {};
    if (!Array.isArray(nd.sekmeler)) nd.sekmeler = [];
    if (!Array.isArray(nd.notlar)) nd.notlar = [];
    if (!nd.sekmeler.length) nd.sekmeler.push({ id: 's' + Date.now().toString(36), ad: 'Genel', renk: '' });
    if (typeof d.notes === 'string' && d.notes.trim() && !nd.notlar.some(n => n.eskiNot)) {
      const t = Date.now();
      nd.notlar.push({ id: 'n' + t.toString(36), sekme: nd.sekmeler[0].id, baslik: 'Eski notlarım', metin: d.notes, sabit: false, olusturma: t, guncelleme: t, eskiNot: true });
    }
    if (!nd.aktif) nd.aktif = nd.sekmeler[0].id;
    d.notDefteri = nd;
    return d;
  },
  17: (d) => {
    /* v16 → v17: Aylık Akış'ta gelir artık sabit değil, geçmişten çıkan bir
       eğilimle ölçekleniyor. Yalnızca ayar alanları eklenir. */
    d.settings = d.settings || {};
    if (d.settings.akisGelirMod === undefined) d.settings.akisGelirMod = 'oto';
    if (d.settings.akisGelirOran === undefined) d.settings.akisGelirOran = null;
    if (d.settings.akisOynaklik === undefined) d.settings.akisOynaklik = null;
    if (d.settings.akisGiderOran === undefined) d.settings.akisGiderOran = null;
    if (d.settings.akisBant === undefined) d.settings.akisBant = true;
    return d;
  },
  16: (d) => {
    /* v15 → v16: "Nakit Harcamalar" artık CÜZDAN — her kaydın bir yönü var.
       Eski kayıtların hepsi harcamadır (cikan). Hiçbir alan silinmez. */
    (d.nakitHarcamalar || []).forEach(n => { if (n.yon === undefined) n.yon = 'cikan'; });
    d.settings = d.settings || {};
    if (d.settings.cuzdanBaslangic === undefined) d.settings.cuzdanBaslangic = 0;
    return d;
  },
  15: (d) => {
    /* v14 → v15: kart formu bankanın beş rakamına indirildi.
       ÖNEMLİ anlam değişikliği: "asgari" alanı artık KALAN asgari ödeme
       tutarıdır (hâlâ ödemen gereken). Eski asgariTutar değeri kullanıcının
       bankadan okuduğu kalan asgariydi, o yüzden doğrudan taşınır.
       Eski alanlar SİLİNMEZ. */
    (d.cards || []).forEach(c => {
      if (c.kalanAsgari === undefined) {
        c.kalanAsgari = (c.asgariTutar != null && c.asgariTutar !== '') ? c.asgariTutar : null;
      }
      if (c.toplamBorc === undefined) c.toplamBorc = null;
      if (c.otoTaksit === undefined) c.otoTaksit = true;
      if (c.taksitOtoAy === undefined) {
        // ilk çalıştırmada taban alınır; geçmiş taksitler geriye dönük ödenmiş sayılmaz
        const g = c.statementDate ? new Date(c.statementDate).getDate() : 5;
        const t = new Date();
        const d0 = t.getDate() >= g ? t : new Date(t.getFullYear(), t.getMonth() - 1, 1);
        c.taksitOtoAy = `${d0.getFullYear()}-${String(d0.getMonth() + 1).padStart(2, '0')}`;
      }
    });
    return d;
  },
  14: (d) => {
    // v13 → v14: kart artık bankadaki rakamlarla elle doldurulur; dönem/devretme
    // makinesi kaldırıldı. Eski alanlar SİLİNMEZ, yalnızca yeni alanlara kopyalanır.
    (d.cards || []).forEach(c => {
      if (!Array.isArray(c.yuklemeler)) c.yuklemeler = [];
      if (c.kartBakiye == null) c.kartBakiye = Math.max(0, Number(c.kartaYatan) || 0);
      if (c.guncelBorc == null && c.nakitBorc != null && c.nakitBorc !== '') c.guncelBorc = c.nakitBorc;
      if (c.kalanDonem == null && c.donemBorcu != null && c.odenen != null) {
        c.kalanDonem = Math.max(0, (Number(c.donemBorcu) || 0) - (Number(c.odenen) || 0));
      }
      if (c.taksitliBorc === undefined) c.taksitliBorc = null;
      if (c.asgariTutar === undefined) c.asgariTutar = null;
      if (c.kullanilabilirLimit === undefined) c.kullanilabilirLimit = null;
    });
    return d;
  },
  13: (d) => {
    // v12 → v13: mal varlıkları listesi eklendi. Hiçbir alan silinmez.
    if (!Array.isArray(d.assets)) d.assets = [];
    d.settings = d.settings || {};
    if (d.settings.malNete === undefined) d.settings.malNete = true;
    return d;
  },
  12: (d) => {
    // v11 → v12: nakit harcamalar bölümü; kart defteri (ödeme/harcama kayıtları + düzeltme)
    // ve borç/alacak hareketleri arayüzde ilk açılışta kurulur (kartGocu). Burada yalnızca
    // eksik diziler eklenir — mevcut hiçbir alan silinmez.
    if (!Array.isArray(d.nakitHarcamalar)) d.nakitHarcamalar = [];
    (d.cards || []).forEach(c => { if (!Array.isArray(c.harcamalar)) c.harcamalar = []; });
    return d;
  },
  11: (d) => {
    // v10 → v11: kart artık bankadaki iki rakamla tutuluyor:
    // donemBorcu (ekstre) ve nakitBorc (güncel taksitsiz borç).
    // Eski alanlar (statementDebt / currentSpend) silinmez; boşsa cardCalc onlardan hesaplar.
    (d.cards || []).forEach(c => {
      if (c.donemBorcu === undefined) c.donemBorcu = null;
      if (c.nakitBorc === undefined) c.nakitBorc = null;
    });
    return d;
  },
  10: (d) => {
    // v9 → v10: kartlarda devreden bakiye alanı (geçen dönemden gelen kısım).
    (d.cards || []).forEach(c => { if (c.devreden == null) c.devreden = 0; });
    return d;
  },
  9: (d) => {
    // v8 → v9: borç gösterim tercihi + kartta alacak bakiyesi desteği.
    d.settings = d.settings || {};
    if (d.settings.borcEksi === undefined) d.settings.borcEksi = true;
    return d;
  },
  8: (d) => {
    // v7 → v8: kartlar artık ekstre dönemi takip ediyor.
    // statementDebt ödemelerle değişmez; ödenen tutar ayrı alanda tutulur.
    const simdi = new Date();
    const buAy = `${simdi.getFullYear()}-${String(simdi.getMonth() + 1).padStart(2, '0')}`;
    (d.cards || []).forEach(c => {
      if (!c.donem) c.donem = buAy;
      if (c.odenen == null) c.odenen = 0;
      if (!Array.isArray(c.donemGecmisi)) c.donemGecmisi = [];
    });
    return d;
  },
  7: (d) => {
    // v6 → v7: kartlara ödeme geçmişi eklendi (geri alınabilir).
    (d.cards || []).forEach(c => { if (!Array.isArray(c.payments)) c.payments = []; });
    return d;
  },
  6: (d) => {
    // v5 → v6: her taksit planı artık "sıradaki taksit hangi ay" bilgisini taşıyor.
    // Eski davranış "bu ay" varsayıyordu; aynen koruyoruz, kullanıcı formdan değiştirir.
    const simdi = new Date();
    const buAy = `${simdi.getFullYear()}-${String(simdi.getMonth() + 1).padStart(2, '0')}`;
    (d.cards || []).forEach(c => {
      (c.installments || []).forEach(t => { if (!t.sonrakiAy) t.sonrakiAy = buAy; });
    });
    return d;
  },
  5: (d) => {
    // v4 → v5: taksit tutarı artık "aylık" veya "toplam" olarak girilebiliyor.
    // Eski kayıtlarda tutar her zaman toplamdı; işaretleyip aynen bırakıyoruz.
    (d.cards || []).forEach(c => {
      (c.installments || []).forEach(t => {
        if (!t.giris) { t.giris = 'toplam'; if (t.tutar === undefined) t.tutar = t.toplam; }
      });
    });
    return d;
  },
  4: (d) => {
    // v3 → v4: borç & alacak listesi eklendi. Hiçbir alan silinmez.
    if (!Array.isArray(d.borclar)) d.borclar = [];
    return d;
  },
  3: (d) => {
    // v2 → v3: kartlara taksit planı listesi eklendi. Hiçbir alan silinmez.
    (d.cards || []).forEach(c => {
      if (!Array.isArray(c.installments)) c.installments = [];
    });
    return d;
  },
  2: (d) => {
    // v1 → v2: kartlara banka şeması ve nakit avans alanı eklendi
    (d.cards || []).forEach(c => {
      if (!c.bank) c.bank = (c.akdiRate != null && c.akdiRate !== '') ? 'manuel' : 'isbank';
      if (c.cashAdvance === undefined) c.cashAdvance = null;
      if (c.cashRate === undefined) c.cashRate = null;
    });
    return d;
  }
};

function gocUygula(d) {
  let v = Number(d.schemaVersion) || 1;
  const baslangic = v;
  while (v < SEMA_SURUM) {
    v++;
    try { if (GOCLER[v]) d = GOCLER[v](d); }
    catch (e) { console.error('[göç] v' + v + ' başarısız:', e.message); }
  }
  d.schemaVersion = SEMA_SURUM;
  if (baslangic !== SEMA_SURUM) console.log('[göç] veri şeması v' + baslangic + ' → v' + SEMA_SURUM);
  return d;
}

function loadData() {
  // sırayla: asıl dosya → bir önceki kayıt → en yeni günlük yedek
  let gunlukler = [];
  try { gunlukler = fs.readdirSync(YEDEK_DIR).filter(f => /^veri-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().reverse().map(f => path.join(YEDEK_DIR, f)); } catch (_) {}
  const bozuklar = [];
  for (const f of [DATA_FILE, BAK_FILE, ...gunlukler]) {
    try {
      if (fs.existsSync(f)) {
        const raw = fs.readFileSync(f, 'utf8');
        if (raw.trim()) {
          const parsed = JSON.parse(raw);
          if (f !== DATA_FILE) hataYaz('VERİ', 'veri.json okunamadı, şuradan açıldı: ' + f);
          // okunamayan asıl dosyayı silmeden kenara koy (üzerine yazılmasın)
          for (const b of bozuklar) { try { fs.copyFileSync(b, b.replace(/\.json$/, '') + '.bozuk-' + Date.now() + '.json'); } catch (_) {} }
          return gocUygula(deepMerge(DEFAULT_DATA, parsed));
        }
      }
    } catch (e) {
      console.error('[veri] okunamadı', f, e.message);
      if (f === DATA_FILE || f === BAK_FILE) bozuklar.push(f);
    }
  }
  for (const b of bozuklar) { try { fs.copyFileSync(b, b.replace(/\.json$/, '') + '.bozuk-' + Date.now() + '.json'); } catch (_) {} }
  const yeni = JSON.parse(JSON.stringify(DEFAULT_DATA));
  if (!bozuklar.length) yeni.settings.tanitim = 'bekliyor';   // hiç veri yok → ilk açılış ekranı (24-tanitim.js)
  return yeni;
}
const tanitimBekliyor = () => !!(DATA && DATA.settings && DATA.settings.tanitim === 'bekliyor');

async function gunlukYedek() {
  try {
    if (!fs.existsSync(DATA_FILE)) return;
    await fsp.mkdir(YEDEK_DIR, { recursive: true });
    const g = new Date();
    const ad = `veri-${g.getFullYear()}-${String(g.getMonth() + 1).padStart(2, '0')}-${String(g.getDate()).padStart(2, '0')}.json`;
    const hedef = path.join(YEDEK_DIR, ad);
    if (!fs.existsSync(hedef)) {
      await fsp.copyFile(DATA_FILE, hedef);
      const hepsi = (await fsp.readdir(YEDEK_DIR)).filter(f => f.startsWith('veri-')).sort();
      for (const eski of hepsi.slice(0, Math.max(0, hepsi.length - 30))) {
        await fsp.unlink(path.join(YEDEK_DIR, eski)).catch(() => {});
      }
    }
  } catch (e) { console.error('[yedek]', e.message); }
  ikinciKopya(false).catch(() => {});
}

/* ----------------------------------------------------------------
   İKİNCİ KOPYA — yedeklerin bu diskten başka bir yerde de durması için.
   Varsayılan: iCloud Drive/Littera Yedekleri. En fazla saatte bir, gün adıyla
   (aynı gün içinde güncellenerek) kopyalanır; son 30 gün tutulur.
------------------------------------------------------------------*/
// Mac'te iCloud Drive, Windows'ta OneDrive
const ICLOUD_DIR = isMac ? path.join(app.getPath('home'), 'Library', 'Mobile Documents', 'com~apple~CloudDocs')
  : (process.env.OneDrive || process.env.OneDriveConsumer || process.env.OneDriveCommercial || path.join(app.getPath('home'), 'OneDrive'));
const BULUT_AD = isMac ? 'iCloud Drive' : 'OneDrive';
const IKINCI = { son: 0, hata: null };
function ikinciKlasor() {
  const s = (DATA && DATA.settings) || {};
  if (s.yedekKopya === false) return null;
  if (s.yedekKlasor) return s.yedekKlasor;
  return fs.existsSync(ICLOUD_DIR) ? path.join(ICLOUD_DIR, 'Littera Yedekleri') : null;
}
async function ikinciKopya(zorla) {
  if (DENEME || tanitimBekliyor()) return false;   // ilk açılışta önce sorulur
  const k = ikinciKlasor();
  if (!k) { IKINCI.hata = (DATA && DATA.settings && DATA.settings.yedekKopya === false) ? null : BULUT_AD + ' bulunamadı — bir klasör seç'; return false; }
  if (!fs.existsSync(DATA_FILE)) return false;
  if (!zorla && Date.now() - IKINCI.son < 3600 * 1000) return true;
  try {
    await fsp.mkdir(k, { recursive: true });
    const g = new Date();
    const ad = `veri-${g.getFullYear()}-${String(g.getMonth() + 1).padStart(2, '0')}-${String(g.getDate()).padStart(2, '0')}.json`;
    const tmp = path.join(k, '.' + ad + '.tmp');
    await fsp.copyFile(DATA_FILE, tmp);
    await fsp.rename(tmp, path.join(k, ad));
    const hepsi = (await fsp.readdir(k)).filter(f => /^veri-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
    for (const eski of hepsi.slice(0, Math.max(0, hepsi.length - 30))) await fsp.unlink(path.join(k, eski)).catch(() => {});
    IKINCI.son = Date.now(); IKINCI.hata = null;
    return true;
  } catch (e) { IKINCI.hata = e.message; hataYaz('İKİNCİ YEDEK', e); return false; }
}
async function ikinciDurum() {
  const s = (DATA && DATA.settings) || {};
  const k = ikinciKlasor();
  let son = IKINCI.son || null, sayi = 0;
  if (k) {
    try {
      const l = (await fsp.readdir(k)).filter(f => /^veri-\d{4}-\d{2}-\d{2}\.json$/.test(f));
      sayi = l.length;
      for (const f of l) { const st = await fsp.stat(path.join(k, f)); if (!son || st.mtimeMs > son) son = st.mtimeMs; }
    } catch (_) {}
  }
  return { acik: s.yedekKopya !== false, klasor: k, ozel: !!s.yedekKlasor, icloud: fs.existsSync(ICLOUD_DIR), bulutAd: BULUT_AD, son, sayi, hata: IKINCI.hata };
}

/* ----------------------------------------------------------------
   GİRİŞTE BAŞLAT — Mac açılınca pencere açmadan menü çubuğunda başlar,
   fiyat taraması ve hatırlatmalar kaçmaz. LaunchAgent ile (imza gerektirmez).
------------------------------------------------------------------*/
const GIRIS_PLIST = path.join(app.getPath('home'), 'Library', 'LaunchAgents', 'com.littera.app.giris.plist');
/* eski adla yazılmış girişte başlatma dosyası kalırsa uygulama iki kez açılır */
function eskiGirisSil() {
  const k = path.dirname(GIRIS_PLIST);
  try { for (const f of fs.readdirSync(k)) if (/\.littera\.giris\.plist$/.test(f)) fs.unlinkSync(path.join(k, f)); } catch (_) {}
}
const GIZLI_BASLA = process.argv.includes('--gizli');   // yalnızca girişte başlatıldığında
function uygulamaPaketi() {
  const m = process.execPath.match(/^(.*?\.app)\/Contents\/MacOS\//);
  const adaylar = [m && m[1], '/Applications/Littera.app', path.join(app.getPath('home'), 'Applications', 'Littera.app')];
  return adaylar.find(a => a && /Littera\.app$/.test(a) && fs.existsSync(a)) || null;
}
function girisAyarla() {
  if (DENEME || tanitimBekliyor()) return { acik: false, desteklenir: true };
  if (isMac) eskiGirisSil();
  const acik = !DATA || DATA.settings.giristeBaslat !== false;
  try {
    if (!isMac) {
      app.setLoginItemSettings({ openAtLogin: acik, args: ['--gizli'] });
      return { acik, desteklenir: true };
    }
    const paket = uygulamaPaketi();
    if (!acik || !paket) {
      if (fs.existsSync(GIRIS_PLIST)) fs.unlinkSync(GIRIS_PLIST);
      return { acik: false, desteklenir: !!paket, paket };
    }
    const x = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const icerik = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>com.littera.app.giris</string>
  <key>ProgramArguments</key><array>
    <string>/usr/bin/open</string><string>-g</string><string>-j</string><string>-a</string><string>${x(paket)}</string>
    <string>--args</string><string>--gizli</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>LimitLoadToSessionType</key><string>Aqua</string>
</dict></plist>
`;
    let eski = null; try { eski = fs.readFileSync(GIRIS_PLIST, 'utf8'); } catch (_) {}
    if (eski !== icerik) { fs.mkdirSync(path.dirname(GIRIS_PLIST), { recursive: true }); fs.writeFileSync(GIRIS_PLIST, icerik, 'utf8'); }
    return { acik: true, desteklenir: true, paket };
  } catch (e) { hataYaz('GİRİŞTE BAŞLAT', e); return { acik: false, desteklenir: false, hata: e.message }; }
}

/* Her yazım kendi geçici dosyasına yapılır, diske işlendiği (fsync) doğrulanınca
   tek hamlede (rename) veri.json'un yerine geçer. Sıra numarası sayesinde geç biten
   eski bir yazım, daha yeni bir yazımın üzerine asla geçemez. */
let YAZIM_NO = 0, SON_YERLESEN = 0;
async function writeData() {
  const no = ++YAZIM_NO;
  const tmp = `${DATA_FILE}.${process.pid}-${no}.tmp`;
  const json = JSON.stringify(DATA, null, 2);
  await fsp.mkdir(DATA_DIR, { recursive: true });
  const fh = await fsp.open(tmp, 'w');
  try { await fh.writeFile(json, 'utf8'); await fh.sync(); } finally { await fh.close(); }
  if (no < SON_YERLESEN) { await fsp.unlink(tmp).catch(() => {}); return; }   // daha yenisi zaten yazıldı
  try { if (fs.existsSync(DATA_FILE)) await fsp.copyFile(DATA_FILE, BAK_FILE); } catch (_) {}
  if (no < SON_YERLESEN) { await fsp.unlink(tmp).catch(() => {}); return; }
  await fsp.rename(tmp, DATA_FILE);
  SON_YERLESEN = no;
  await gunlukYedek();
}

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { writeData().catch(e => console.error('[veri] yazılamadı', e)); }, 350);
}

function saveNow() {
  clearTimeout(saveTimer);
  if (!DATA) return;
  const no = ++YAZIM_NO;
  const tmp = `${DATA_FILE}.${process.pid}-${no}.tmp`;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const fd = fs.openSync(tmp, 'w');
    try { fs.writeFileSync(fd, JSON.stringify(DATA, null, 2), 'utf8'); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, DATA_FILE);
    SON_YERLESEN = no;
  } catch (e) { hataYaz('VERİ YAZILAMADI', e); try { fs.unlinkSync(tmp); } catch (_) {} }
}

/* ----------------------------------------------------------------
   FİYAT TAKİBİ
------------------------------------------------------------------*/
/* Amazon'un istek listesi / reklam parametreli adresleri "Alışverişe devam et"
   ara sayfasına düşürüyor. Kanonik /dp/ASIN adresine indirgiyoruz. */
function adresSadelestir(url) {
  try {
    const u = new URL(url);
    if (!/amazon\./i.test(u.hostname)) return url;
    const m2 = u.pathname.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/i);
    return m2 ? `${u.origin}/dp/${m2[1].toUpperCase()}` : url;
  } catch (_) { return url; }
}

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36';

function toNumber(raw) {
  if (raw === null || raw === undefined) return null;
  let s = String(raw).trim();
  if (!s) return null;
  s = s.replace(/[^\d.,]/g, '');
  if (!s) return null;
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma > -1 && lastDot > -1) {
    if (lastComma > lastDot) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (lastComma > -1) {
    const dec = s.length - lastComma - 1;
    s = dec === 3 && s.split(',').length === 2 && /^\d{1,3},\d{3}$/.test(s) ? s.replace(',', '') : s.replace(/\./g, '').replace(',', '.');
  } else if (lastDot > -1) {
    const dec = s.length - lastDot - 1;
    if (dec === 3 && /^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  }
  const n = parseFloat(s);
  if (!isFinite(n) || n <= 0) return null;
  return Math.round(n * 100) / 100;
}

function walkJsonForPrice(node, depth = 0) {
  if (!node || depth > 8) return null;
  if (Array.isArray(node)) {
    for (const it of node) { const r = walkJsonForPrice(it, depth + 1); if (r) return r; }
    return null;
  }
  if (typeof node !== 'object') return null;
  const keys = ['price', 'lowPrice', 'salePrice', 'amount', 'value'];
  if (node['@type'] && /Offer/i.test(String(node['@type']))) {
    for (const k of keys) { const n = toNumber(node[k]); if (n) return n; }
  }
  if (node.offers) { const r = walkJsonForPrice(node.offers, depth + 1); if (r) return r; }
  for (const k of Object.keys(node)) {
    if (/^(price|lowPrice|salePrice|discountedPrice|sellingPrice)$/i.test(k)) {
      const n = toNumber(typeof node[k] === 'object' ? (node[k].value ?? node[k].amount) : node[k]);
      if (n) return n;
    }
  }
  for (const k of Object.keys(node)) {
    if (/(product|offer|detail|item|data|props|state)/i.test(k)) {
      const r = walkJsonForPrice(node[k], depth + 1); if (r) return r;
    }
  }
  return null;
}

function parseTrendyol(html) {
  let m = html.match(/__PRODUCT_DETAIL_APP_INITIAL_STATE__\s*=\s*({[\s\S]*?});?\s*<\/script>/);
  if (!m) m = html.match(/window\.__PRODUCT_DETAIL_APP_INITIAL_STATE__\s*=\s*({[\s\S]*?})\s*;/);
  if (m) {
    try {
      const st = JSON.parse(m[1]);
      const p = st?.product?.price;
      const v = toNumber(p?.discountedPrice?.value ?? p?.sellingPrice?.value ?? p?.originalPrice?.value);
      if (v) return v;
    } catch (_) {}
  }
  const dp = html.match(/"discountedPrice"\s*:\s*{\s*"value"\s*:\s*([\d.]+)/);
  if (dp) { const n = toNumber(dp[1]); if (n) return n; }
  const sp = html.match(/"sellingPrice"\s*:\s*{\s*"value"\s*:\s*([\d.]+)/);
  if (sp) { const n = toNumber(sp[1]); if (n) return n; }
  return null;
}

function parseAmazon(html) {
  let m = html.match(/"priceAmount"\s*:\s*([\d.]+)/);
  if (m) { const n = toNumber(m[1]); if (n) return n; }
  m = html.match(/id="corePriceDisplay[\s\S]{0,1200}?<span class="a-price-whole">([^<]+)<\/span><span class="a-price-decimal">[^<]*<\/span><span class="a-price-fraction">([^<]*)<\/span>/);
  if (m) { const n = toNumber(m[1] + ',' + (m[2] || '00')); if (n) return n; }
  m = html.match(/<span class="a-offscreen">\s*([\d.,]+)\s*(?:TL|₺|TRY)/i);
  if (m) { const n = toNumber(m[1]); if (n) return n; }
  m = html.match(/<span class="a-price-whole">([^<]+)<\/span>/);
  if (m) { const n = toNumber(m[1]); if (n) return n; }
  return null;
}

function parseHepsiburada(html) {
  let m = html.match(/"currentPriceBeforeDiscount"\s*:\s*"?([\d.,]+)/) || html.match(/"price"\s*:\s*"?([\d.,]+)"?\s*,\s*"currency"/i);
  if (m) { const n = toNumber(m[1]); if (n) return n; }
  return null;
}

function parseGeneric(html) {
  // 1) JSON-LD
  const lds = [...html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)];
  for (const ld of lds) {
    try {
      const j = JSON.parse(ld[1].trim());
      const n = walkJsonForPrice(j);
      if (n) return n;
    } catch (_) {}
  }
  // 2) meta etiketleri
  const metas = [
    /<meta[^>]+(?:property|name)=["'](?:product:price:amount|og:price:amount|twitter:data1)["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:product:price:amount|og:price:amount)["']/i,
    /<meta[^>]+itemprop=["']price["'][^>]+content=["']([^"']+)["']/i,
    /<[^>]+itemprop=["']price["'][^>]+content=["']([^"']+)["']/i
  ];
  for (const re of metas) { const m = html.match(re); if (m) { const n = toNumber(m[1]); if (n) return n; } }
  // 3) Next.js / Nuxt gömülü durum
  const nx = html.match(/__NEXT_DATA__[^>]*>([\s\S]*?)<\/script>/);
  if (nx) { try { const n = walkJsonForPrice(JSON.parse(nx[1])); if (n) return n; } catch (_) {} }
  // 4) data-price öznitelikleri
  const dp = html.match(/data-(?:price|product-price)=["']([\d.,]+)["']/i);
  if (dp) { const n = toNumber(dp[1]); if (n) return n; }
  // 5) son çare: para birimli ilk makul sayı
  const cur = html.match(/(?:₺|TL|TRY)\s*([\d]{1,3}(?:[.\s]\d{3})*(?:,\d{2})?)/) || html.match(/([\d]{1,3}(?:[.\s]\d{3})*(?:,\d{2})?)\s*(?:₺|TL)/);
  if (cur) { const n = toNumber(cur[1]); if (n) return n; }
  return null;
}

function siteOf(url) {
  try {
    const h = new URL(url).hostname.replace(/^www\./, '');
    if (h.includes('trendyol')) return 'trendyol';
    if (h.includes('amazon')) return 'amazon';
    if (h.includes('hepsiburada')) return 'hepsiburada';
    return h;
  } catch (_) { return 'bilinmiyor'; }
}


/* Sayfanın içinde çalışacak fiyat okuyucu — gerçek DOM üzerinden.
   Trendyol/Amazon gibi siteler düz HTTP isteğini 403'le reddettiği için
   gizli bir tarayıcı penceresinde sayfayı açıp buradan okuyoruz. */
/* Çerez onayı / "Alışverişe devam et" gibi ara sayfaları geçer */
const ARA_SAYFA_GEC = `(() => {
  const kalip = /continue shopping|alışverişe devam|devam et|accept all|accept cookies|tümünü kabul|kabul et|çerezleri kabul|onayla/i;
  const adaylar = [...document.querySelectorAll('button, input[type=submit], input[type=button], a.a-button-text, [role=button]')];
  for (const e of adaylar) {
    const t = ((e.innerText || e.value || e.getAttribute('aria-label') || '') + '').replace(/\\s+/g,' ').trim();
    if (t && t.length < 60 && kalip.test(t)) { try { e.click(); return t; } catch (_) {} }
  }
  return null;
})()`;

const SAYFA_OKUYUCU = `(() => {
  const al = (sec) => { try { const e = document.querySelector(sec); if (!e) return null;
    return (e.getAttribute('content') || e.textContent || '').replace(/\s+/g,' ').trim() || null; } catch (_) { return null; } };
  const dene = [];
  const govde = (document.body && document.body.innerText || '').slice(0, 4000);

  // --- bot kontrolü / doğrulama sayfası mı?
  const botIz = /Enter the characters you see below|Bot Check|robot olmad|güvenlik doğrulama|Type the characters|captcha|Access Denied|Erişim Engellendi/i;
  const araIz = /Continue shopping|Alışverişe devam et/i;
  const botMu = botIz.test(govde) || /\\/errors\\/validateCaptcha/i.test(location.href);

  // --- Trendyol gömülü durum
  try {
    const st = window.__PRODUCT_DETAIL_APP_INITIAL_STATE__;
    const p = st && st.product && st.product.price;
    if (p) dene.push(String((p.discountedPrice && p.discountedPrice.value) || (p.sellingPrice && p.sellingPrice.value) || ''));
  } catch (_) {}
  try {
    const nd = window.__NEXT_DATA__ || (document.getElementById('__NEXT_DATA__') && JSON.parse(document.getElementById('__NEXT_DATA__').textContent));
    const gez = (o, d) => { if (!o || d > 7) return null; if (Array.isArray(o)) { for (const x of o) { const r = gez(x, d+1); if (r) return r; } return null; }
      if (typeof o !== 'object') return null;
      for (const k of ['discountedPrice','sellingPrice','currentPrice','finalPrice','price']) {
        if (o[k] != null) { const v = typeof o[k] === 'object' ? (o[k].value != null ? o[k].value : o[k].amount) : o[k];
          if (v != null && !isNaN(parseFloat(v))) return String(v); } }
      for (const k in o) { const r = gez(o[k], d+1); if (r) return r; } return null; };
    if (nd) { const r = gez(nd, 0); if (r) dene.push(r); }
  } catch (_) {}

  // --- Amazon (birden çok yerleşim) ve diğer mağazalar
  [
    '#corePriceDisplay_desktop_feature_div .priceToPay .a-offscreen',
    '#corePriceDisplay_desktop_feature_div .a-price .a-offscreen',
    '#corePrice_feature_div .priceToPay .a-offscreen',
    '#corePrice_feature_div .a-price .a-offscreen',
    '#apex_offerDisplay_desktop .a-price .a-offscreen',
    '#apex_desktop .a-price .a-offscreen',
    '.reinventPricePriceToPayMargin .a-offscreen',
    '.priceToPay .a-offscreen',
    '#price_inside_buybox', '#newBuyBoxPrice', '#tp_price_block_total_price_ww .a-offscreen',
    '#sns-base-price', '#corePrice_desktop .a-price .a-offscreen',
    '[data-a-color="price"] .a-offscreen', '.a-price .a-offscreen',
    '[data-testid="price-current-price"]', '.prc-dsc', '.product-price-container .prc-dsc',
    '.pr-bx-w .prc-dsc', '.campaign-price .new-price',
    '[data-test-id="price-current-price"]', '[data-test-id="default-price"]',
    '.product-price', '.price-value', '.current-price', '[itemprop="price"]',
    'meta[property="product:price:amount"]', 'meta[property="og:price:amount"]', 'meta[itemprop="price"]'
  ].forEach(s => { const v = al(s); if (v) dene.push(v); });

  // --- Amazon: a-price yapısı (whole + fraction)
  try {
    const kutu = document.querySelector('#corePriceDisplay_desktop_feature_div .a-price, #corePrice_feature_div .a-price, .priceToPay, #apex_desktop .a-price');
    if (kutu) {
      const w = kutu.querySelector('.a-price-whole'), f = kutu.querySelector('.a-price-fraction');
      if (w) dene.push(w.textContent.replace(/[^0-9.,]/g,'') + (f ? ',' + f.textContent.replace(/\\D/g,'') : ''));
    }
  } catch (_) {}

  // --- JSON-LD
  try {
    document.querySelectorAll('script[type="application/ld+json"]').forEach(s => {
      const bul = (o, d) => { if (!o || d > 6) return; if (Array.isArray(o)) return o.forEach(x => bul(x, d+1));
        if (typeof o !== 'object') return;
        if (o.price != null) dene.push(String(o.price));
        if (o.lowPrice != null) dene.push(String(o.lowPrice));
        for (const k in o) bul(o[k], d+1); };
      bul(JSON.parse(s.textContent), 0);
    });
  } catch (_) {}

  // --- son çare: fiyat gibi duran sınıflardaki TL tutarları
  if (!dene.length) {
    try {
      document.querySelectorAll('[class*="price" i],[class*="fiyat" i],[id*="price" i]').forEach(e => {
        if (dene.length > 12) return;
        const t = (e.textContent || '').replace(/\\s+/g,' ').trim();
        const m2 = t.match(/(\\d{1,3}(?:[.\\s]\\d{3})*(?:,\\d{2})?)\\s*(?:TL|₺|TRY)|(?:TL|₺|TRY)\\s*(\\d{1,3}(?:[.\\s]\\d{3})*(?:,\\d{2})?)/i);
        if (m2) dene.push(m2[1] || m2[2]);
      });
    } catch (_) {}
  }

  return { adaylar: dene.filter(Boolean).slice(0, 30), baslik: (document.title || '').trim().slice(0, 140), botMu: botMu, araSayfa: araIz.test(govde) && dene.length === 0 };
})()`;


/* ---- teşhis: sayfanın gerçekte ne döndürdüğünü dosyaya yazar ---- */
const TESHIS_BETIK = `(() => {
  const d = {};
  d.adres = location.href;
  d.baslik = document.title || '';
  d.durum = document.readyState;
  d.govdeUzunluk = (document.body && document.body.innerHTML || '').length;
  d.metinBasi = (document.body && document.body.innerText || '').replace(/\\s+/g,' ').slice(0, 1800);
  const secimler = [
    '#corePriceDisplay_desktop_feature_div .priceToPay .a-offscreen',
    '#corePriceDisplay_desktop_feature_div .a-price .a-offscreen',
    '#corePrice_feature_div .a-price .a-offscreen',
    '#apex_desktop .a-price .a-offscreen',
    '.reinventPricePriceToPayMargin .a-offscreen',
    '.priceToPay .a-offscreen', '.a-price .a-offscreen',
    '#price_inside_buybox', '#newBuyBoxPrice',
    '[data-testid="price-current-price"]', '.prc-dsc',
    '[itemprop="price"]', 'meta[property="og:price:amount"]'
  ];
  d.secicilerBulundu = {};
  secimler.forEach(s => { try { const e = document.querySelector(s);
    if (e) d.secicilerBulundu[s] = ((e.getAttribute('content') || e.textContent || '').replace(/\\s+/g,' ').trim()).slice(0,60); } catch(_){} });
  d.sayfadaKacPriceSinifi = document.querySelectorAll('[class*="price" i],[id*="price" i]').length;
  d.ornekPriceDugumleri = [];
  try {
    document.querySelectorAll('[class*="price" i],[id*="price" i]').forEach(e => {
      if (d.ornekPriceDugumleri.length >= 14) return;
      const t = (e.textContent||'').replace(/\\s+/g,' ').trim().slice(0,70);
      if (t) d.ornekPriceDugumleri.push((e.id ? '#'+e.id : '.'+String(e.className).split(' ').slice(0,3).join('.')) + ' → ' + t);
    });
  } catch(_){}
  d.jsonLdSayisi = document.querySelectorAll('script[type="application/ld+json"]').length;
  d.jsonLdOrnek = [];
  try { document.querySelectorAll('script[type="application/ld+json"]').forEach(s => {
    if (d.jsonLdOrnek.length < 2) d.jsonLdOrnek.push((s.textContent||'').replace(/\\s+/g,' ').slice(0,600)); }); } catch(_){}
  d.botIzi = /Enter the characters you see below|Bot Check|robot|captcha|Access Denied|Erişim Engellendi|Çerez|cookie/i.test(d.metinBasi);
  return d;
})()`;

function teshisTopla(url) {
  return new Promise((resolve) => {
    let w = null, bitti = false;
    const bitir = (x) => { if (bitti) return; bitti = true; clearTimeout(z);
      setTimeout(() => { try { if (w && !w.isDestroyed()) { GIZLI_WC.delete(w.webContents.id); w.destroy(); } } catch (_) {} }, 0);
      resolve(x); };
    const z = setTimeout(() => bitir({ hata: 'zaman aşımı' }), 45000);
    try {
      fiyatOturumu();
      w = new BrowserWindow({ show: false, width: 1400, height: 1000,
        webPreferences: { images: false, contextIsolation: true, nodeIntegration: false, sandbox: true,
          partition: 'persist:fiyat-takip', backgroundThrottling: false } });
      w.webContents.setUserAgent(UA);
      GIZLI_WC.add(w.webContents.id);
      let httpDurum = null;
      w.webContents.session.webRequest.onHeadersReceived({ urls: ['*://*/*'] }, (det, cb) => {
        if (det.resourceType === 'mainFrame' && httpDurum === null) httpDurum = det.statusCode;
        cb({});
      });
      w.webContents.once('did-finish-load', async () => {
        await new Promise(r => setTimeout(r, 7000));
        if (bitti || !w || w.isDestroyed()) return;
        try {
          const d = await w.webContents.executeJavaScript(TESHIS_BETIK, true);
          d.httpDurum = httpDurum;
          bitir(d);
        } catch (e) { bitir({ hata: e.message, httpDurum }); }
      });
      w.webContents.on('did-fail-load', (_e, kod, acik, _a, ana) => { if (ana && kod !== -3) bitir({ hata: acik + ' (' + kod + ')' }); });
      w.loadURL(adresSadelestir(url), { userAgent: UA }).catch(() => {});
    } catch (e) { bitir({ hata: e.message }); }
  });
}

let _fiyatOturumu = null;
const GIZLI_WC = new Set();   // görselleri yalnızca gizli okuma pencerelerinde engelle
function fiyatOturumu() {
  if (_fiyatOturumu) return _fiyatOturumu;
  const o = session.fromPartition('persist:fiyat-takip');
  try {
    o.setUserAgent(UA);
    // görsel/medya/font indirme — sayfa hızlansın diye engelli
    o.webRequest.onBeforeRequest({ urls: ['*://*/*'] }, (d, cb) => {
      const gizli = d.webContentsId != null && GIZLI_WC.has(d.webContentsId);
      cb({ cancel: gizli && ['image', 'media', 'font'].includes(d.resourceType) });
    });
    // gerçek bir Chrome gibi görün — bot korumaları başlıklara bakıyor
    o.webRequest.onBeforeSendHeaders({ urls: ['*://*/*'] }, (d, cb) => {
      const h = { ...d.requestHeaders };
      h['Accept-Language'] = 'tr-TR,tr;q=0.9,en-US;q=0.7,en;q=0.6';
      h['sec-ch-ua'] = '"Chromium";v="127", "Not)A;Brand";v="99", "Google Chrome";v="127"';
      h['sec-ch-ua-mobile'] = '?0';
      h['sec-ch-ua-platform'] = '"macOS"';
      if (d.resourceType === 'mainFrame') {
        h['Sec-Fetch-Site'] = 'none'; h['Sec-Fetch-Mode'] = 'navigate';
        h['Sec-Fetch-User'] = '?1'; h['Sec-Fetch-Dest'] = 'document';
        h['Upgrade-Insecure-Requests'] = '1';
        h['Accept'] = 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8';
      }
      cb({ requestHeaders: h });
    });
  } catch (e) { console.error('[fiyat] oturum kurulamadı', e.message); }
  _fiyatOturumu = o;
  return o;
}

let _fiyatKuyrugu = Promise.resolve();
/* Sayfada birden çok fiyat adayı varsa (taksit tutarı, "40₺ indirim", kargo…) referans fiyata
   en yakın ve en sık görüneni seç; kullanıcının "hatalı" dediği değerleri hiç seçme. */
function adaySec(fiyatlar, ipucu = {}) {
  const haric = (ipucu.haric || []).filter(x => x > 0);
  let liste = fiyatlar.filter(f => !haric.some(h => Math.abs(f - h) / h < 0.005));
  if (!liste.length) return null;
  const ref = ipucu.ref;
  if (ref > 0) {
    const yakin = liste.filter(f => f >= ref * 0.4 && f <= ref * 2.5);
    if (yakin.length) liste = yakin;
  }
  const sayac = new Map();
  liste.forEach(f => sayac.set(f, (sayac.get(f) || 0) + 1));
  return [...sayac.entries()].sort((a, b) => b[1] - a[1]
    || (ref > 0 ? Math.abs(a[0] - ref) - Math.abs(b[0] - ref) : a[0] - b[0]))[0][0];
}

function fetchPriceViaWindow(url, ipucu = {}) {
  // aynı anda tek pencere — sıraya al
  const is = () => new Promise((resolve) => {
    let w = null, bitti = false;
    const bitir = (sonuc) => {
      if (bitti) return; bitti = true;
      clearTimeout(zamanlayici);
      setTimeout(() => { try { if (w && !w.isDestroyed()) { GIZLI_WC.delete(w.webContents.id); w.destroy(); } } catch (_) {} }, 0);
      resolve(sonuc);
    };
    const zamanlayici = setTimeout(() => bitir({ ok: false, error: 'Sayfa zamanında yüklenmedi' }), 45000);
    try {
      fiyatOturumu();
      w = new BrowserWindow({
        show: false, width: 1400, height: 1000, paintWhenInitiallyHidden: false,
        webPreferences: {
          images: false, contextIsolation: true, nodeIntegration: false, sandbox: true,
          partition: 'persist:fiyat-takip', backgroundThrottling: false, offscreen: false
        }
      });
      w.webContents.setUserAgent(UA);
      w.webContents.setAudioMuted(true);
      GIZLI_WC.add(w.webContents.id);
      // -3 (ERR_ABORTED) sahte hatadır: sayfa yönlendirdiğinde de gelir, yok say
      w.webContents.on('did-fail-load', (_e, kod, aciklama, _adres, anaCerceve) => {
        if (anaCerceve && kod !== -3 && kod !== 0) bitir({ ok: false, error: 'Sayfa açılamadı (' + aciklama + ')' });
      });

      const yokla = async () => {
        let botGordum = false, tiklamaSayisi = 0;
        for (let deneme = 0; deneme < 22; deneme++) {          // ~20 saniye boyunca yokla
          if (bitti || !w || w.isDestroyed()) return;
          await new Promise(r => setTimeout(r, deneme === 0 ? 1200 : 800));
          if (bitti || !w || w.isDestroyed()) return;
          let sonuc;
          try { sonuc = await w.webContents.executeJavaScript(SAYFA_OKUYUCU, true); }
          catch (_) { continue; }
          if (sonuc && sonuc.botMu) botGordum = true;
          // Fiyat yoksa: çerez onayı / "Alışverişe devam et" gibi bir ara sayfa olabilir.
          // ARA_SAYFA_GEC yalnızca metni eşleşen düğmeye basar, o yüzden her denemede güvenle çağrılabilir.
          const adaySayisi = (sonuc && sonuc.adaylar || []).length;
          if (adaySayisi === 0 && tiklamaSayisi < 3) {
            try {
              const basildi = await w.webContents.executeJavaScript(ARA_SAYFA_GEC, true);
              if (basildi) { tiklamaSayisi++; console.log('[fiyat] ara sayfa geçildi:', basildi); botGordum = false;
                await new Promise(r => setTimeout(r, 2500)); continue; }
            } catch (_) {}
          }
          const fiyatlar = (sonuc && sonuc.adaylar || []).map(toNumber).filter(n => n && n > 0.5);
          const enIyi = fiyatlar.length ? adaySec(fiyatlar, ipucu) : null;
          let stok = null;
          try { stok = await w.webContents.executeJavaScript(STOK_OKUYUCU, true); } catch (_) {}
          if (enIyi) return bitir({ ok: true, price: enIyi, title: sonuc.baslik || null, yontem: 'tarayıcı', stok });
          if (stok === false && deneme >= 5) return bitir({ ok: false, stokYok: true, stok: false, error: 'Stokta yok' });
        }
        bitir({ ok: false, error: botGordum
          ? 'Site doğrulama istedi — "tarayıcıda aç" ile bir kez geç, sonra tekrar dene'
          : 'Fiyat okunamadı — "tarayıcıda aç" ile siteyi bir kez ziyaret et' });
      };
      w.webContents.once('did-finish-load', yokla);
      w.webContents.once('did-navigate', () => { setTimeout(() => { if (!bitti) yokla(); }, 1500); });
      w.loadURL(adresSadelestir(url), { userAgent: UA }).catch(e => {
        const msg = String((e && e.message) || e);
        if (/ERR_ABORTED|\(-3\)/.test(msg)) return;   // yönlendirme, hata değil
        bitir({ ok: false, error: msg });
      });
    } catch (e) { bitir({ ok: false, error: e.message }); }
  });
  _fiyatKuyrugu = _fiyatKuyrugu.then(is, is);
  return _fiyatKuyrugu;
}

/* STOK DURUMU — yalnız yapısal işaretlere bakılır (schema.org availability, ürün meta etiketi,
   Trendyol/Amazon alanları); sayfadaki rastgele "tükendi" yazısı (başka beden/renk) sayılmaz.
   true = stokta · false = stokta yok · null = anlaşılamadı */
function stokOkuHTML(html) {
  if (!html) return null;
  const av = html.match(/"availability"\s*:\s*"(?:https?:\/\/schema\.org\/)?(InStock|InStoreOnly|OnlineOnly|LimitedAvailability|PreOrder|BackOrder|OutOfStock|SoldOut|Discontinued)"/i);
  if (av) return !/OutOfStock|SoldOut|Discontinued/i.test(av[1]);
  const meta = html.match(/<meta[^>]+(?:property|name)=["'](?:product:availability|og:availability)["'][^>]+content=["']([^"']+)["']/i);
  if (meta) return !/out ?of ?stock|oos|sold ?out|unavailable/i.test(meta[1]);
  const ty = html.match(/"isSoldOut"\s*:\s*(true|false)/);
  if (ty) return ty[1] === 'false';
  const ins = html.match(/"inStock"\s*:\s*(true|false)/);
  if (ins) return ins[1] === 'true';
  const amz = html.match(/id="availability"[\s\S]{0,600}?<\/div>/i);
  if (amz) { if (/Stokta yok|Şu anda mevcut değil|Currently unavailable|out of stock/i.test(amz[0])) return false; if (/Stokta var|In stock|Stokta sadece/i.test(amz[0])) return true; }
  return null;
}
const STOK_OKUYUCU = `(() => {
  try {
    for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
      const m = (s.textContent || '').match(/"availability"\\s*:\\s*"(?:https?:\\/\\/schema\\.org\\/)?(\\w+)"/i);
      if (m) return !/OutOfStock|SoldOut|Discontinued/i.test(m[1]);
    }
    const meta = document.querySelector('meta[property="product:availability"],meta[property="og:availability"]');
    if (meta) return !/out ?of ?stock|oos|sold ?out|unavailable/i.test(meta.content || '');
    const amz = document.querySelector('#availability');
    if (amz) { const t = amz.innerText || ''; if (/Stokta yok|Şu anda mevcut değil|Currently unavailable/i.test(t)) return false; if (/Stokta|In stock/i.test(t)) return true; }
  } catch (_) {}
  return null;
})()`;

async function fetchPriceHTTP(url) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 25000);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': UA,
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.6',
        'Cache-Control': 'no-cache'
      }
    });
    if (!res.ok) return { ok: false, error: 'HTTP ' + res.status };
    const html = await res.text();
    const site = siteOf(url);
    const stok = stokOkuHTML(html);
    let price = null;
    if (site === 'trendyol') price = parseTrendyol(html);
    else if (site === 'amazon') price = parseAmazon(html);
    else if (site === 'hepsiburada') price = parseHepsiburada(html);
    if (!price) price = parseGeneric(html);
    if (!price) return stok === false ? { ok: false, stokYok: true, stok: false, error: 'Stokta yok' } : { ok: false, error: 'Fiyat sayfada bulunamadı' };
    let title = null;
    const tm = html.match(/<title[^>]*>([\s\S]{0,300}?)<\/title>/i);
    if (tm) title = tm[1].replace(/\s+/g, ' ').trim().slice(0, 120);
    return { ok: true, price, title, site, stok };
  } catch (e) {
    const msg = e.name === 'AbortError' ? 'Zaman aşımı' : (e.message || 'Bağlantı hatası');
    return { ok: false, error: msg };
  } finally { clearTimeout(t); }
}

async function fetchPrice(url, ipucu = {}) {
  const hizli = await fetchPriceHTTP(url);
  if (hizli.ok) return { ...hizli, yontem: 'http' };
  if (hizli.stokYok) return hizli;
  console.log('[fiyat] HTTP başarısız (' + hizli.error + '), tarayıcıyla deneniyor:', url);
  const tarayici = await fetchPriceViaWindow(url, ipucu);
  if (tarayici.ok) return tarayici;
  return { ok: false, error: tarayici.error };
}

/* ----------------------------------------------------------------
   ŞÜPHELİ FİYAT KORUMASI
   Son onaylı ölçümlerin medyanına göre eşikten fazla oynayan okuma
   geçmişe yazılmaz: önce ikinci kez okunur, yine tutmazsa "kontrol bekliyor"
   olarak kullanıcıya sorulur. Kullanıcının reddettiği değerler bir daha seçilmez.
------------------------------------------------------------------*/
function referansFiyat(w) {
  const tum = w.history || [];
  const onay = tum.map(x => !!(x && x.ok)).lastIndexOf(true);     // "doğru" denen ölçüm yeni başlangıçtır
  const h = (onay > -1 ? tum.slice(onay) : tum).slice(-5).map(x => x.p).filter(p => p > 0);
  if (!h.length) return w.currentPrice > 0 ? w.currentPrice : null;
  const s = h.slice().sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
}
function supheliMi(w, p) {
  if (DATA.settings.fiyatKoruma === false || !(p > 0)) return null;
  const ref = referansFiyat(w);
  if (!ref) return null;
  const dus = Math.min(95, Math.max(5, Number(DATA.settings.fiyatEsikDusus) || 50));
  const art = Math.max(10, Number(DATA.settings.fiyatEsikArtis) || 100);
  const yuzde = (p - ref) / ref * 100;
  if (yuzde <= -dus) return { yon: 'dusus', ref, yuzde };
  if (yuzde >= art) return { yon: 'artis', ref, yuzde };
  return null;
}
const hataliMi = (w, p) => (w.hataliDegerler || []).some(h => h > 0 && Math.abs(p - h) / h < 0.005);

async function checkWatch(w) {
  const ipucu = { ref: referansFiyat(w), haric: w.hataliDegerler || [] };
  let r = await fetchPrice(w.url, ipucu);
  const now = Date.now();
  w.lastChecked = now;
  const adi = () => w.name || w.title || w.url;
  /* stok değişimi: tükendi / tekrar stokta */
  const stokIsle = (yeni) => {
    if (yeni !== true && yeni !== false) return;
    const eski = w.stok;
    w.stok = yeni;
    if (eski === yeni || eski == null) { if (eski == null) w.stokAt = now; return; }
    w.stokAt = now;
    if (w.stokBildir === false || !DATA.settings.notifyOnDrop) return;
    if (yeni) notify('📦 Tekrar stokta: ' + adi(), r.price ? 'Şu anki fiyat ' + fmtTRY(r.price) : 'Ürün yeniden satışta', w.url);
    else notify('⛔ Tükendi: ' + adi(), 'Ürün stokta yok — tekrar gelince haber vereceğim', null);
  };
  if (r.stokYok) { w.lastError = null; stokIsle(false); return { id: w.id, ok: true, stokYok: true }; }
  if (!r.ok) { w.lastError = r.error; return { id: w.id, ok: false, error: r.error }; }

  // 1) Daha önce "hatalı" dediğin değer geldiyse tarayıcıyla yeniden oku (o değeri dışarıda bırakarak)
  if (hataliMi(w, r.price)) {
    const r2 = await fetchPriceViaWindow(w.url, ipucu);
    if (r2.ok && !hataliMi(w, r2.price)) r = r2;
    else {
      w.lastError = `Hatalı olarak işaretlediğin değer (${fmtTRY(r.price)}) okundu — sonraki taramada tekrar denenecek`;
      return { id: w.id, ok: false, error: w.lastError };
    }
  }
  // 2) Eşikten fazla oynadıysa ikinci görüş
  let sup = supheliMi(w, r.price);
  let ikinciAyni = false;
  if (sup) {
    const r2 = await fetchPriceViaWindow(w.url, ipucu);
    if (r2.ok && !supheliMi(w, r2.price) && !hataliMi(w, r2.price)) { r = r2; sup = null; }
    else if (r2.ok && Math.abs(r2.price - r.price) / r.price < 0.01) ikinciAyni = true;
  }
  w.lastError = null;
  w.lastMethod = r.yontem || null;
  if (!w.title && r.title) w.title = r.title;
  const name = w.name || w.title || w.url;

  if (sup) {
    const onceki = w.supheli;
    const ayniDeger = onceki && Math.abs(onceki.p - r.price) / r.price < 0.01;
    w.supheli = {
      p: r.price, t: ayniDeger ? onceki.t : now, son: now, ref: sup.ref, yuzde: sup.yuzde, yon: sup.yon,
      say: ayniDeger ? (onceki.say || 1) + 1 : 1, ikinciAyni: ikinciAyni || !!(ayniDeger && onceki.ikinciAyni), yontem: r.yontem || null
    };
    if (!ayniDeger && DATA.settings.notifyOnDrop)
      notify('⚠ Şüpheli fiyat: ' + name,
        `${fmtTRY(sup.ref)} → ${fmtTRY(r.price)} (%${Math.abs(sup.yuzde).toFixed(0)} ${sup.yon === 'dusus' ? 'düşüş' : 'artış'}) — hatalı okuma olabilir, Littera'da onayla`, null);
    return { id: w.id, ok: true, supheli: true, price: r.price, prev: w.currentPrice };
  }
  w.supheli = null;   // normal bir okuma geldiyse bekleyen şüphe geçici hataymış
  stokIsle(r.stok === false ? false : true);   // fiyatı okunabilen ürün satıştadır (sayfa aksini açıkça söylemedikçe)

  const prev = w.currentPrice;
  w.currentPrice = r.price;
  w.history = w.history || [];
  const last = w.history[w.history.length - 1];
  if (!last || last.p !== r.price) w.history.push({ t: now, p: r.price });
  if (w.history.length > 1500) w.history = w.history.slice(-1500);
  if (w.lowestPrice == null || r.price < w.lowestPrice) { w.lowestPrice = r.price; w.lowestAt = now; }
  if (w.highestPrice == null || r.price > w.highestPrice) w.highestPrice = r.price;
  const dropped = prev != null && r.price < prev;
  const hitTarget = w.targetPrice != null && r.price <= w.targetPrice;
  const hedefYeni = hitTarget && !(prev != null && prev <= w.targetPrice);
  /* yüzde alarmı: alarm kurulduğundaki fiyattan %X düşünce bir kez; fiyat eşiğin üstüne çıkınca yeniden kurulur */
  let alarmOldu = false;
  const yuz = Number(w.alarmYuzde) || 0, ref = Number(w.alarmRef) || 0;
  if (yuz > 0 && ref > 0) {
    const esik = ref * (1 - yuz / 100);
    if (r.price <= esik && !w.alarmBildirildi) {
      w.alarmBildirildi = now; alarmOldu = true;
      if (DATA.settings.notifyOnDrop !== false) notify(`📉 %${((ref - r.price) / ref * 100).toFixed(0)} düştü: ${name}`, `${fmtTRY(ref)} → ${fmtTRY(r.price)} (${fmtTRY(ref - r.price)} ucuz)${hitTarget ? ' · 🎯 hedefte' : ''}`, w.url);
    } else if (r.price > esik && w.alarmBildirildi) w.alarmBildirildi = null;
  }
  if ((dropped || hedefYeni) && !alarmOldu && DATA.settings.notifyOnDrop) {
    const body = dropped
      ? `${fmtTRY(prev)} → ${fmtTRY(r.price)}  (${fmtTRY(prev - r.price)} düştü)${hitTarget ? ' · 🎯 hedefte' : ''}`
      : `Hedef fiyatın altında: ${fmtTRY(r.price)}`;
    notify(dropped ? '💸 Fiyat düştü: ' + name : '🎯 Hedefe ulaştı: ' + name, body, w.url);
  }
  return { id: w.id, ok: true, price: r.price, prev, dropped, hitTarget };
}

function fmtTRY(n) {
  if (n == null) return '—';
  return new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', maximumFractionDigits: 2 }).format(n);
}

function notify(title, body, url, gorunum) {
  try {
    if (!Notification.isSupported()) return;
    const n = new Notification({ title, body, silent: false });
    n.on('click', () => {
      if (!win || win.isDestroyed()) createWindow();
      if (win) { win.show(); win.focus(); }
      if (gorunum) { const git = () => win?.webContents.send('menu', 'git:' + gorunum); win?.webContents.isLoading() ? win.webContents.once('did-finish-load', () => setTimeout(git, 600)) : git(); }
      if (url) shell.openExternal(url).catch(() => {});
    });
    n.show();
  } catch (e) { console.error('[bildirim]', e.message); }
}

/* Hatırlatmalar: arayüzün hesapladığı planda zamanı gelen ve gönderilmemiş olanı bildir.
   36 saatten eski kaçmış hatırlatma gönderilmez (Mac günlerce kapalı kaldıysa bildirim yağmasın). */
function hatirlatKontrol() {
  if (!DATA || !Array.isArray(DATA.hatirlatPlan)) return;
  const simdi = Date.now();
  DATA.hatirlatGiden = DATA.hatirlatGiden || {};
  let gonderildi = 0;
  for (const p of DATA.hatirlatPlan) {
    if (!p || !p.key || !(p.at <= simdi) || simdi - p.at > 36 * 3600 * 1000 || DATA.hatirlatGiden[p.key]) continue;
    if (p.son && simdi > p.son) continue;          /* görevin bitişi geçtiyse geç kalmış bildirim gönderme */
    DATA.hatirlatGiden[p.key] = simdi;
    notify(p.baslik || 'Littera', p.govde || '', null, p.git || null);
    gonderildi++;
  }
  for (const [k, t] of Object.entries(DATA.hatirlatGiden)) if (simdi - t > 60 * 86400000) delete DATA.hatirlatGiden[k];
  if (gonderildi) { scheduleSave(); if (win && !win.isDestroyed()) win.webContents.send('data:changed', DATA); }
}

async function sweepWatches(force = false) {
  if (!DATA) return { checked: 0 };
  /* kontrol aralığı: kullanıcı seçer, en sık 4 saatte bir (sitelere yük bindirme / engellenme), en seyrek haftada bir */
  const hours = Math.min(168, Math.max(4, Number(DATA.settings.checkIntervalHours) || 24));
  const cutoff = Date.now() - hours * 3600 * 1000;
  const due = (DATA.watches || []).filter(w => w.active !== false &&
    (force || !w.lastChecked || w.lastChecked < cutoff || w.lastError));   // hatalı olanlar her seferinde tekrar denenir
  if (!due.length) return { checked: 0 };
  const results = [];
  for (const w of due) {
    results.push(await checkWatch(w));
    await new Promise(r => setTimeout(r, 1500)); // nazik ol, rate-limit yeme
  }
  DATA.settings.lastPriceSweep = Date.now();
  scheduleSave();
  if (win && !win.isDestroyed()) win.webContents.send('data:changed', DATA);
  return { checked: results.length, results };
}

/* ----------------------------------------------------------------
   KUR / ALTIN  (anahtarsız, ücretsiz kaynaklar; çevrimdışıyken cache)
------------------------------------------------------------------*/
async function fetchRates() {
  /* döviz (ECB + open.er-api), gram altın (gold-api), kripto (Binance; yedek CoinGecko) — bkz. src/kur-kaynak.js */
  const kodlar = KurKaynak.izlenecekler(DATA);
  const { out, any } = await KurKaynak.kurlariCek(fetch, kodlar, DATA.rates || {}, UA);
  if (any) {
    out.gecmis = KurKaynak.gecmisEkle(DATA.rates && DATA.rates.gecmis, out, kodlar);
    out.at = Date.now();
    DATA.rates = out;
    scheduleSave();
  }
  return { ok: any, rates: DATA.rates };
}

/* ----------------------------------------------------------------
   PENCERE
------------------------------------------------------------------*/
function guvenliPencere(opts) {
  try { return new BrowserWindow(opts); }
  catch (e) {
    console.error('[pencere] gelişmiş seçenekler reddedildi, sade pencereye düşülüyor:', e.message);
    return new BrowserWindow({
      width: opts.width, height: opts.height, minWidth: opts.minWidth, minHeight: opts.minHeight,
      title: opts.title, show: false, backgroundColor: '#0b0b0d', webPreferences: opts.webPreferences
    });
  }
}

let gizliIlkAcilis = false;
function createWindow() {
  win = guvenliPencere({
    width: 1240, height: 820, minWidth: 940, minHeight: 640,
    title: 'Littera',
    titleBarStyle: isMac ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 18, y: 20 },
    vibrancy: isMac ? 'under-window' : undefined,
    visualEffectState: 'active',
    backgroundColor: isMac ? '#00000000' : '#0b0b0d',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false
    }
  });
  win.webContents.on('did-finish-load', () => { if (KOD_DEGISTI) win?.webContents.send('menu', 'guncelleme-hazir'); });
  win.loadFile(path.join(__dirname, 'src', 'index.html')).catch(e => {
    console.error('[pencere] arayüz yüklenemedi', e);
    dialog.showErrorBox('Littera açılamadı', 'Arayüz dosyası yüklenemedi:\n' + (e.message || e));
  });
  // Mac açılışında (--gizli) pencere gösterilmez; arayüz yine yüklenir, menü çubuğundan açılır
  const gizli = gizliIlkAcilis; gizliIlkAcilis = false;
  win.once('ready-to-show', () => { if (!gizli) win.show(); });
  // güvenlik ağı: ready-to-show hiç gelmezse pencere yine de görünsün
  if (!gizli) setTimeout(() => { if (win && !win.isDestroyed() && !win.isVisible()) { win.show(); win.focus(); } }, 4000);
  win.webContents.on('did-fail-load', (_e, code, desc) => {
    console.error('[pencere] yükleme hatası', code, desc);
    if (win && !win.isDestroyed()) win.show();
  });
  win.webContents.on('render-process-gone', (_e, d) => console.error('[pencere] render süreci çöktü', d));
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.on('close', () => { saveNow(); });
  win.on('closed', () => { win = null; });
}

/* ----------------------------------------------------------------
   HIZLI HARCAMA PENCERESİ — ⌥⌘N (her yerden) · menü çubuğu · Araçlar menüsü
------------------------------------------------------------------*/
const HIZLI_KISAYOL = 'CommandOrControl+Alt+N';
let hizliWin = null;
function hizliPencere() {
  if (hizliWin && !hizliWin.isDestroyed()) {
    hizliWin.webContents.send('menu', 'hizli-sifirla');
    hizliWin.show(); hizliWin.focus(); return;
  }
  hizliWin = guvenliPencere({
    width: 430, height: 640, resizable: false, minimizable: false, maximizable: false, fullscreenable: false,
    alwaysOnTop: true, title: 'Hızlı Harcama', show: false,
    titleBarStyle: isMac ? 'hiddenInset' : 'default', trafficLightPosition: { x: 14, y: 14 },
    vibrancy: isMac ? 'hud' : undefined, visualEffectState: 'active',
    backgroundColor: isMac ? '#00000000' : '#16161a',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false, spellcheck: false }
  });
  if (!isMac) try { hizliWin.removeMenu(); } catch (_) {}   // Windows: küçük pencerede menü çubuğu olmasın
  hizliWin.loadFile(path.join(__dirname, 'src', 'hizli.html')).catch(e => console.error('[hızlı] yüklenemedi', e));
  hizliWin.once('ready-to-show', () => { hizliWin?.show(); hizliWin?.focus(); });
  hizliWin.on('closed', () => { hizliWin = null; });
}
/* görünen sayfayı PDF olarak kaydet (Yıl Özeti) — yazdırma CSS'i yan menüyü gizler */
ipcMain.handle('sys:pdf', async (e, ad) => {
  try {
    const sahip = BrowserWindow.fromWebContents(e.sender) || win;
    const r = await dialog.showSaveDialog(sahip, { title: 'PDF olarak kaydet', defaultPath: path.join(app.getPath('documents'), String(ad || 'Littera.pdf').replace(/[\\/:*?"<>|]/g, '-')), filters: [{ name: 'PDF', extensions: ['pdf'] }] });
    if (r.canceled || !r.filePath) return { ok: false };
    const veri = await e.sender.printToPDF({ printBackground: true, pageSize: 'A4', landscape: false, margins: { marginType: 'default' } });
    await fsp.writeFile(r.filePath, veri);
    shell.showItemInFolder(r.filePath);
    return { ok: true, yol: r.filePath };
  } catch (err) { return { ok: false, error: err.message }; }
});

ipcMain.handle('hizli:kapat', () => { if (hizliWin && !hizliWin.isDestroyed()) hizliWin.close(); return true; });
ipcMain.handle('hizli:ac', () => { hizliPencere(); return true; });

function buildMenu() {
  const template = [
    ...(isMac ? [{ role: 'appMenu', label: 'Littera' }] : []),
    {
      label: 'Dosya',
      submenu: [
        { label: 'Yedeği Dışa Aktar…', accelerator: 'CmdOrCtrl+Shift+E', click: () => win?.webContents.send('menu', 'export') },
        { label: 'Yedekten Geri Yükle…', click: () => win?.webContents.send('menu', 'import') },
        { type: 'separator' },
        { label: 'Veri Klasörünü Aç', click: () => shell.openPath(DATA_DIR) },
        { label: 'Otomatik Yedekler Klasörü', click: () => shell.openPath(YEDEK_DIR) },
        { type: 'separator' },
        isMac ? { role: 'close', label: 'Kapat' } : { role: 'quit', label: 'Çıkış' }
      ]
    },
    { role: 'editMenu', label: 'Düzen' },
    {
      label: 'Görünüm',
      submenu: [
        { label: 'Yenile', accelerator: 'CmdOrCtrl+R', click: () => win?.reload() },
        { role: 'toggleDevTools', label: 'Geliştirici Araçları' },
        { type: 'separator' },
        { role: 'resetZoom', label: 'Gerçek Boyut' },
        { role: 'zoomIn', label: 'Büyüt' },
        { role: 'zoomOut', label: 'Küçült' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Tam Ekran' }
      ]
    },
    {
      label: 'Araçlar',
      submenu: [
        { label: 'Hızlı Harcama Ekle…', accelerator: HIZLI_KISAYOL, click: () => hizliPencere() },
        { label: 'Tüm Fiyatları Şimdi Kontrol Et', accelerator: 'CmdOrCtrl+Shift+P', click: () => sweepWatches(true) },
        { label: 'Kurları Güncelle', click: async () => { await fetchRates(); win?.webContents.send('data:changed', DATA); } },
        { label: 'Kasayı Kilitle', accelerator: 'CmdOrCtrl+L', click: () => win?.webContents.send('menu', 'lock') },
        { type: 'separator' },
        ...(PAKETLI ? [{ label: 'Güncellemeyi Denetle…', click: () => { if (win) { win.show(); win.webContents.send('menu', 'guncelleme-denetle'); } else createWindow(); } }] : []),
        { label: PAKETLI ? 'Yeniden Başlat' : 'Güncellemeyi Uygula (Yeniden Başlat)', accelerator: 'CmdOrCtrl+Shift+R', click: () => yenidenBaslat() }
      ]
    },
    { role: 'windowMenu', label: 'Pencere' }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function makeTray() {
  try {
    const img = nativeImage.createFromDataURL(TRAY_ICON).resize({ width: 16, height: 16 });
    if (img.isEmpty()) { console.error('[tray] ikon yüklenemedi, menü çubuğu simgesi atlandı'); return; }
    img.setTemplateImage(true);
    tray = new Tray(img);
    tray.setToolTip('Littera');
    tray.on('click', () => { if (win) { win.isVisible() ? win.focus() : win.show(); } else createWindow(); });
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Littera\'yı Aç', click: () => { if (win) { win.show(); win.focus(); } else createWindow(); } },
      { label: 'Hızlı Harcama Ekle…', accelerator: HIZLI_KISAYOL, click: () => hizliPencere() },
      { label: 'Fiyatları Kontrol Et', click: () => sweepWatches(true) },
      { type: 'separator' },
      { label: 'Çıkış', click: () => { saveNow(); app.quit(); } }
    ]));
  } catch (e) { console.error('[tray]', e.message); }
}
const TRAY_ICON = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAACXBIWXMAAAsTAAALEwEAmpwYAAACHUlEQVR4nNWXSU5bQRCGP/wuAZgFhhsEjsCwALInkcBBYFgzrBCIPYMUwiYy5CwRJDssjgDiDAwLRrVUoFKpu93tZyLll0qy3NVV3dV/DQ/+UxRAPzAi0i//fSiGgA3gD/AIvBhx/50B60Ctm44HgJOA05A43WOgWtb5AnCX4djKLTDfieMCOAgYvQS+A0vAtEgDOASuAnv2cjly4DFyDowl7B0HWp79+zlhf1HyDGwCPRkXqADbslfbqqcQ7k5teAJm6RxfzCFu2xHzlzmxu3lZbBubzZDisEm188ywx55Dc8L5GPQpbpiTphAuFRPG9ppP6a9SuEq4/ZCkXyOx8l0q+6d2sTDhdzkdwzfgXunfJzD8h9J/sHWhakLkikzs5tq5PkQsEstGv08vjprFqQxDqQefMbqui75jxCy68hpCI3KAxci+z0b3k17sM4vOSbefYMXo9+rFQoiRSsK6h4Ttut5RjITIMJGThjV586VQYVFwtq6V/d8+pXUTItfVuoVJY3s1dKNHpdSSMloWzsaFCX8wYk1zUtdIymLH2PwZU65Ky9SzgGupneKrpx27CTqKec9AspX5HBW5uR1I5lIN7HnyvCVdLZYdPUI4/eZvsptxAQqZ4XzV7lpyelnK64wUmSOTatZ5Rx8udcOJXLnJCXuMmM3MD5MHYXtbwuWgJpPMmSnb2umpFJl2lbE0KtLA3j5O3e9uFK1/j1cUhzWC1fPRZwAAAABJRU5ErkJggg==';

/* ----------------------------------------------------------------
   IPC
------------------------------------------------------------------*/
ipcMain.handle('store:get', () => DATA);
ipcMain.handle('store:set', (_e, next) => { DATA = next; scheduleSave(); return true; });   // yalnızca yedekten dönüş / içe aktarma
/* Yedekten dönüş / içe aktarma: önce mevcut veri kenara kopyalanır, gelen veri şemaya taşınır */
function oncekiniSakla(etiket) {
  try {
    if (!fs.existsSync(DATA_FILE)) return null;
    fs.mkdirSync(YEDEK_DIR, { recursive: true });
    const hedef = path.join(YEDEK_DIR, `${etiket}-oncesi-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    saveNow();
    fs.copyFileSync(DATA_FILE, hedef);
    return hedef;
  } catch (e) { hataYaz('ÖNCEKİNİ SAKLA', e); return null; }
}
ipcMain.handle('store:replace', (_e, next) => {
  if (!next || typeof next !== 'object' || !next.settings) return { ok: false, error: 'Geçersiz veri' };
  const kenar = oncekiniSakla('ice-aktarma');
  DATA = gocUygula(deepMerge(DEFAULT_DATA, next));
  saveNow();
  return { ok: true, data: DATA, kenar };
});
ipcMain.handle('yedek2:durum', () => ikinciDurum());
ipcMain.handle('yedek2:simdi', async () => { saveNow(); await ikinciKopya(true); return ikinciDurum(); });
ipcMain.handle('yedek2:sec', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(win, { title: 'Yedeklerin ikinci kopyası nereye?', properties: ['openDirectory', 'createDirectory'] });
  if (canceled || !filePaths || !filePaths.length) return { ok: false };
  return { ok: true, klasor: filePaths[0] };
});
ipcMain.handle('yedek2:ac', async () => { const k = ikinciKlasor(); if (k) { fs.mkdirSync(k, { recursive: true }); shell.openPath(k); } return !!k; });
ipcMain.handle('giris:uygula', () => girisAyarla());

/* Arayüz yalnızca değişen yerleri gönderir; tarama gibi ana süreç değişiklikleri ezilmez. */
ipcMain.handle('store:patch', (_e, islemler) => {
  try {
    if (!Array.isArray(islemler)) return { ok: false, error: 'geçersiz yama' };
    Senkron.uygula(DATA, islemler);
    scheduleSave();
    /* başka bir pencere (hızlı giriş) yazdıysa ana pencere de görsün */
    for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed() && w.webContents !== _e.sender) w.webContents.send('data:changed', DATA);
    return { ok: true };
  } catch (e) { hataYaz('YAMA', e); return { ok: false, error: e.message }; }
});
ipcMain.handle('store:flush', () => { saveNow(); return true; });
ipcMain.handle('store:path', () => DATA_FILE);

ipcMain.handle('price:check', async (_e, id) => {
  const w = (DATA.watches || []).find(x => x.id === id);
  if (!w) return { ok: false, error: 'Kayıt yok' };
  const r = await checkWatch(w);
  scheduleSave();
  return { ...r, watch: w };
});
ipcMain.handle('price:checkAll', async () => sweepWatches(true));
ipcMain.handle('price:probe', async (_e, url) => fetchPrice(url));

/* Bot doğrulaması çıktığında: aynı oturumu kullanan GÖRÜNÜR bir pencere açar.
   Kullanıcı doğrulamayı bir kez geçer, çerez kalıcı oturumda saklanır,
   sonraki otomatik kontroller sorunsuz çalışır. */
ipcMain.handle('price:debug', async (_e, id) => {
  const w = (DATA.watches || []).find(x => x.id === id);
  if (!w) return { ok: false, error: 'Kayıt bulunamadı' };
  const rapor = await teshisTopla(w.url);
  const klasor = path.join(DATA_DIR, 'teshis');
  try { fs.mkdirSync(klasor, { recursive: true }); } catch (_) {}
  const ad = 'fiyat-' + (w.name || 'urun').replace(/[^\w]+/g, '-').slice(0, 24) + '-' + Date.now() + '.json';
  const yol = path.join(klasor, ad);
  try {
    fs.writeFileSync(yol, JSON.stringify({ kod: KOD_SURUM, url: w.url, zaman: new Date().toISOString(), rapor }, null, 2), 'utf8');
  } catch (e) { return { ok: false, error: e.message }; }
  return { ok: true, path: yol };
});

ipcMain.handle('price:solve', async (_e, url) => {
  try {
    fiyatOturumu();
    const g = new BrowserWindow({
      width: 1180, height: 860, title: 'Doğrulamayı tamamla — sonra pencereyi kapat',
      webPreferences: { partition: 'persist:fiyat-takip', contextIsolation: true, nodeIntegration: false, sandbox: true }
    });
    g.webContents.setUserAgent(UA);
    await g.loadURL(adresSadelestir(url), { userAgent: UA }).catch(() => {});
    return { ok: true };
  } catch (e) { return { ok: false, error: e.message }; }
});

ipcMain.handle('rates:fetch', async () => fetchRates());

ipcMain.handle('backup:local', async () => {
  try {
    if (!fs.existsSync(YEDEK_DIR)) return [];
    const dosyalar = (await fsp.readdir(YEDEK_DIR)).filter(f => f.startsWith('veri-')).sort().reverse();
    return Promise.all(dosyalar.slice(0, 30).map(async f => {
      const st = await fsp.stat(path.join(YEDEK_DIR, f));
      return { ad: f, boyut: st.size, tarih: st.mtimeMs };
    }));
  } catch (_) { return []; }
});

ipcMain.handle('backup:restoreLocal', async (_e, ad) => {
  try {
    const p = path.join(YEDEK_DIR, path.basename(ad));
    if (!fs.existsSync(p)) return { ok: false, error: 'Yedek bulunamadı' };
    const d = JSON.parse(await fsp.readFile(p, 'utf8'));
    oncekiniSakla('geri-donus');
    DATA = gocUygula(deepMerge(DEFAULT_DATA, d));
    saveNow();
    return { ok: true, data: DATA };
  } catch (e) { return { ok: false, error: e.message }; }
});

ipcMain.handle('sys:openData', () => { shell.openPath(DATA_DIR); return true; });
ipcMain.handle('sys:openBackups', () => { fs.mkdirSync(YEDEK_DIR, { recursive: true }); shell.openPath(YEDEK_DIR); return true; });

ipcMain.handle('sys:info', () => ({
  kod: KOD_SURUM,
  uygulama: app.getVersion(),
  electron: process.versions.electron,
  chrome: process.versions.chrome,
  node: process.versions.node,
  sema: SEMA_SURUM,
  veriYolu: DATA_FILE,
  yedekYolu: YEDEK_DIR,
  kodYolu: __dirname,
  paketli: PAKETLI,
  platform: `${process.platform} ${require('os').release()} ${process.arch}`
}));

/* Yeniden başlat (npm start ile çalışırken değişen kod da böyle yüklenir).
   Tek kopya: eski süreç tamamen kapanır, yenisi tek pencereyle açılır. */
function yenidenBaslat() {
  try { saveNow(); } catch (_) {}
  try { if (KOD_IZLEYICI) KOD_IZLEYICI.forEach(w => w.close()); } catch (_) {}
  app.relaunch();
  app.exit(0);
}
ipcMain.handle('sys:relaunch', () => yenidenBaslat());

/* npm start ile çalışırken kod değişince uygulamaya haber ver:
   "Yeni sürüm hazır — yeniden başlat". Değişiklik içerikle kontrol edilir, boş uyarı vermez. */
let KOD_IZLEYICI = null, KOD_DEGISTI = false;
function kodIzle() {
  const crypto = require('crypto');
  const dosyalar = () => {
    const l = ['main.js', 'preload.js'].map(d => path.join(__dirname, d));
    const tara = (k) => { try { for (const f of fs.readdirSync(k).sort()) { const t = path.join(k, f); if (fs.statSync(t).isDirectory()) tara(t); else if (/\.(js|css|html)$/.test(f)) l.push(t); } } catch (_) {} };
    tara(path.join(__dirname, 'src'));
    return l;
  };
  const ozet = () => { const h = crypto.createHash('sha1'); for (const d of dosyalar()) { h.update(d); try { h.update(fs.readFileSync(d)); } catch (_) {} } return h.digest('hex'); };
  const ilk = ozet();
  let zaman = null, bildirildi = false;
  const kontrol = () => {
    clearTimeout(zaman);
    zaman = setTimeout(() => {
      if (bildirildi) return;
      if (ozet() !== ilk) { bildirildi = true; KOD_DEGISTI = true; win?.webContents.send('menu', 'guncelleme-hazir'); }
    }, 1500);
  };
  KOD_IZLEYICI = [];
  for (const klasor of [__dirname, path.join(__dirname, 'src'), path.join(__dirname, 'src', 'bolumler')]) {
    try { KOD_IZLEYICI.push(fs.watch(klasor, { persistent: false }, kontrol)); } catch (_) {}
  }
}

/* GitHub'daki yeni sürüm (src/guncelle-ana.js) */
const GUNCEL = guncelleyici({
  app, paketli: PAKETLI, deneme: DENEME, veriKlasoru: DATA_DIR, hataYaz,
  hazirlan: () => { saveNow(); oncekiniSakla('guncelleme'); },
  bildir: (g) => { if (win && !win.isDestroyed()) win.webContents.send('guncelleme', g); }
});
let GUNCEL_BILDIRILEN = '';
async function guncellemeBak() {
  if (!PAKETLI || !DATA || DATA.settings.guncellemeBak === false || tanitimBekliyor()) return;
  const g = await GUNCEL.denetle();
  /* pencere kapalıysa sürüm başına bir kez sistem bildirimi */
  if (g.durum === 'var' && g.surum !== GUNCEL_BILDIRILEN && !(win && !win.isDestroyed() && win.isVisible())) { GUNCEL_BILDIRILEN = g.surum; notify(`Littera ${g.surum} çıktı`, 'Güncellemek için Littera\'yı aç.'); }
}
ipcMain.handle('guncelle:durum', () => GUNCEL.durum());
ipcMain.handle('guncelle:denetle', () => GUNCEL.denetle());
ipcMain.handle('guncelle:kur', () => GUNCEL.kur());

ipcMain.handle('sys:open', (_e, url) => { shell.openExternal(url).catch(() => {}); return true; });
ipcMain.handle('sys:notify', (_e, { title, body }) => { notify(title, body); return true; });
ipcMain.handle('sys:online', () => true);

ipcMain.handle('backup:export', async (_e, { content, suggested }) => {
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'Yedeği Kaydet',
    defaultPath: path.join(app.getPath('downloads'), suggested || 'gunluk-yedek.json'),
    filters: [{ name: 'Littera Yedeği', extensions: ['json'] }]
  });
  if (canceled || !filePath) return { ok: false };
  await fsp.writeFile(filePath, content, 'utf8');
  return { ok: true, path: filePath };
});

/* İlk açılış: eski yedekleri bul (uygulamanın kendi yedekleri + iCloud Drive / OneDrive kopyası). Arayüz yalnız listedekini okuyabilir. */
let BULUNAN = [];
ipcMain.handle('backup:bul', async () => {
  BULUNAN = [];
  for (const [yer, k] of [['Bu bilgisayar', YEDEK_DIR], [BULUT_AD, path.join(ICLOUD_DIR, 'Littera Yedekleri')]]) {
    try {
      for (const f of await fsp.readdir(k)) {
        if (!/^veri-.*\.json$/.test(f)) continue;
        const yol = path.join(k, f), st = await fsp.stat(yol);
        BULUNAN.push({ yer, yol, boyut: st.size, tarih: st.mtimeMs });
      }
    } catch (_) {}
  }
  /* ilk açılışta oluşan boş dosyanın yedeği listeye girmesin */
  const dolu = [];
  for (const y of BULUNAN.sort((a, b) => b.tarih - a.tarih)) {
    if (dolu.length >= 6) break;
    try { const d = JSON.parse(await fsp.readFile(y.yol, 'utf8')); if (d && d.settings && d.settings.tanitim !== 'bekliyor') dolu.push(y); } catch (_) {}
  }
  BULUNAN = dolu;
  return BULUNAN.map((y, id) => ({ id, yer: y.yer, boyut: y.boyut, tarih: y.tarih }));
});
ipcMain.handle('backup:oku', async (_e, id) => {
  const y = BULUNAN[id];
  if (!y) return { ok: false };
  try { return { ok: true, content: await fsp.readFile(y.yol, 'utf8') }; } catch (e) { return { ok: false, error: e.message }; }
});

ipcMain.handle('backup:import', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: 'Yedek Dosyası Seç', properties: ['openFile'],
    filters: [{ name: 'Littera Yedeği', extensions: ['json'] }]
  });
  if (canceled || !filePaths?.length) return { ok: false };
  const content = await fsp.readFile(filePaths[0], 'utf8');
  return { ok: true, content };
});

ipcMain.handle('confirm', async (_e, { title, message, detail, danger }) => {
  const { response } = await dialog.showMessageBox(win, {
    type: danger ? 'warning' : 'question',
    buttons: ['Vazgeç', danger ? 'Sil' : 'Devam'],
    defaultId: 1, cancelId: 0, title: title || 'Onay', message: message || '', detail
  });
  return response === 1;
});

/* ----------------------------------------------------------------
   YAŞAM DÖNGÜSÜ
------------------------------------------------------------------*/
function hataYaz(etiket, err) {
  const satir = `[${new Date().toISOString()}] ${etiket}: ${(err && err.stack) || err}\n`;
  try { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.appendFileSync(path.join(DATA_DIR, 'hata.log'), satir); } catch (_) {}
  console.error(satir);
}
process.on('uncaughtException', (e) => {
  hataYaz('YAKALANMAYAN HATA', e);
  try { dialog.showErrorBox('Littera bir hatayla karşılaştı', String((e && e.message) || e) + '\n\nAyrıntı: ' + path.join(DATA_DIR, 'hata.log')); } catch (_) {}
});
process.on('unhandledRejection', (e) => hataYaz('BEKLENMEYEN REDDETME', e));

/* DMG'den ya da İndirilenler'den açıldıysa kendini Uygulamalar'a taşır (Spotlight'ta çıksın), oradan yeniden açılır */
function uygulamalaraTasi() {
  if (!isMac || !PAKETLI || DENEME) return false;
  try {
    if (app.isInApplicationsFolder()) return false;
    return app.moveToApplicationsFolder({
      conflictHandler: (tur) => {
        if (tur === 'exists') return true;          // eski sürümün yerine geçer; veriler ayrı klasörde durur
        dialog.showMessageBoxSync({ type: 'info', message: 'Littera zaten açık', detail: 'Yeni sürümü kurmak için önce açık Littera\'dan çık (menü çubuğundaki simge → Çık), sonra bunu yeniden aç.', buttons: ['Tamam'] });
        return false;
      }
    });
  } catch (e) { hataYaz('UYGULAMALARA TAŞI', e); return false; }   // izin yoksa bulunduğu yerden çalışır
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) { app.quit(); }
else {
  app.on('second-instance', () => { if (win) { win.show(); win.focus(); } });

  app.whenReady().then(() => {
    console.log('[başlangıç] Littera kod', KOD_SURUM, '| Electron', process.versions.electron, '| Chrome', process.versions.chrome, '| Node', process.versions.node, '| macOS', require('os').release());
    if (uygulamalaraTasi()) return;      // yeni konumdan yeniden başlar
    DATA = loadData();
    saveNow();
    // yarım kalmış geçici yazım dosyalarını temizle
    try { for (const f of fs.readdirSync(DATA_DIR)) if (/^veri\.json\..*\.tmp$/.test(f)) fs.unlinkSync(path.join(DATA_DIR, f)); } catch (_) {}
    gizliIlkAcilis = GIZLI_BASLA;
    try { girisAyarla(); } catch (_) {}
    setTimeout(() => ikinciKopya(true).catch(() => {}), 15000);
    try {
      if (isMac && app.dock) {
        const ic = nativeImage.createFromPath(path.join(__dirname, 'build', 'icon.png'));
        if (!ic.isEmpty()) app.dock.setIcon(ic);
      }
    } catch (_) {}
    GUNCEL.sonuc();                     // az önceki güncelleme oldu mu?
    createWindow();
    buildMenu();
    makeTray();
    if (!PAKETLI) { try { kodIzle(); } catch (_) {} }

    // Açılışta bir kez, sonra 15 dakikada bir "vadesi gelen var mı" taraması
    if (DATA.settings.autoCheckOnLaunch) setTimeout(() => sweepWatches(false), 6000);
    setTimeout(() => fetchRates().then(() => win?.webContents.send('data:changed', DATA)), 4000);
    setInterval(() => sweepWatches(false), 15 * 60 * 1000);
    setTimeout(hatirlatKontrol, 15000);
    setTimeout(guncellemeBak, 12000);
    setInterval(guncellemeBak, 6 * 3600 * 1000);
    /* her yerden hızlı harcama kısayolu (başka uygulama kullanıyorsa sessizce geçilir) */
    if (!DENEME) try { if (!globalShortcut.register(HIZLI_KISAYOL, () => hizliPencere())) console.log('[kısayol] ' + HIZLI_KISAYOL + ' başka uygulamada kullanılıyor'); }
    catch (e) { console.error('[kısayol]', e.message); }
    setInterval(hatirlatKontrol, 60 * 1000);          // dakikada bir: görevlerin "son 1 saat" bildirimi gecikmesin
    setInterval(() => fetchRates().then(() => win?.webContents.send('data:changed', DATA)), 6 * 3600 * 1000);

    powerMonitor.on('resume', () => { setTimeout(() => sweepWatches(false), 20000); setTimeout(hatirlatKontrol, 8000); });

    app.on('activate', () => { if (win && !win.isDestroyed()) { win.show(); win.focus(); } else createWindow(); });
  });

  app.on('window-all-closed', () => { saveNow(); if (!isMac) app.quit(); });
  app.on('before-quit', () => saveNow());
  app.on('will-quit', () => { try { globalShortcut.unregisterAll(); } catch (_) {} });
}
