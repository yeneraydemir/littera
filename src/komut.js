'use strict';
/* ============================================================
   SÖYLE, KAYDEDEYİM — yazılı ya da sesle (Mac: fn fn · Windows: Win+H) söylenen cümleden kayıt
   "kredi kartı borcu ödedim 14000₺, 500₺ market alışverişi yaptım"
     → 1) karta 14.000 ödeme  2) 500 market harcaması
   İnternet ve yapay zekâ kullanılmaz: Türkçe kalıplar bu dosyada. Hiçbir şey doğrudan kaydedilmez;
   önce onay kartı çıkar, her alan düzeltilebilir, kaydedince geri alınabilir.

   Anlaşılanlar
     • kart borcu ödemesi   "kart borcuna 14.000 yatırdım", "Bonus'un asgarisini ödedim", "ekstreyi kapattım"
     • harcama              "500 TL market", "kartla 3 taksit 6.000 telefon aldım", "nakit 80 lira kahve"
     • cüzdana giriş        "maaş yattı 45 bin", "ATM'den 2.000 çektim", "elden 500 aldım", "karttan 3.000 nakit avans"
   Sayılar: 14000 · 14.000 · 14.000,50 · 14 bin · on dört bin · bin beş yüz · iki buçuk bin
   ============================================================ */

const KOMUT_SAYI = { sifir: 0, bir: 1, iki: 2, uc: 3, dort: 4, bes: 5, alti: 6, yedi: 7, sekiz: 8, dokuz: 9,
  on: 10, yirmi: 20, otuz: 30, kirk: 40, elli: 50, altmis: 60, yetmis: 70, seksen: 80, doksan: 90 };

/* Türkçe harfleri sadeleştir: eşleştirmede "ödedim" = "odedim" */
function komutSade(s) {
  return String(s || '').toLocaleLowerCase('tr-TR')
    .replace(/[çÇ]/g, 'c').replace(/[ğĞ]/g, 'g').replace(/[ıİ]/g, 'i').replace(/[öÖ]/g, 'o').replace(/[şŞ]/g, 's').replace(/[üÜ]/g, 'u')
    .replace(/[âÂ]/g, 'a').replace(/[îÎ]/g, 'i').replace(/[ûÛ]/g, 'u');
}

/* "14.000" "14000" "14.000,50" "12,5" → sayı */
function komutRakam(t) {
  if (!/^\d/.test(t)) return null;
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) return parseFloat(t.replace(/\./g, '').replace(',', '.'));
  if (/^\d+,\d+$/.test(t)) return parseFloat(t.replace(',', '.'));
  if (/^\d+\.\d{1,2}$/.test(t)) return parseFloat(t);            // 12.5 (yazarken)
  if (/^\d+$/.test(t)) return parseFloat(t);
  return null;
}

/* Yazıyla sayıları rakama çevir: "on dört bin" → "14000", "14 bin" → "14000", "iki buçuk bin" → "2500".
   Girdi sadeleştirilmiş kelimeler; çıktı kelime dizisi. */
function komutSayilastir(kelimeler) {
  const out = [];
  let top = 0, cur = 0, var_ = false;
  const bitir = () => { if (var_) out.push(String(Math.round((top + cur) * 100) / 100)); top = 0; cur = 0; var_ = false; };
  const sade = kelimeler.map(komutSade);
  for (let i = 0; i < kelimeler.length; i++) {
    const w = sade[i];
    const rak = komutRakam(w);
    if (rak != null) {
      if (var_ && cur !== 0) bitir();       // iki sayı yan yana: ayrı sayılar
      cur += rak; var_ = true; continue;
    }
    if (KOMUT_SAYI[w] != null) {
      /* "bir" tek başına çoğunlukla "bir kahve" gibi tanımlık — ardından sayı/çarpan gelmiyorsa sayı sayma */
      if (w === 'bir' && !var_) {
        const s = sade[i + 1] || '';
        if (!/^(yuz|bin|milyon|bucuk)/.test(s)) { out.push(kelimeler[i]); continue; }
      }
      if (var_ && cur % 10 !== 0 && KOMUT_SAYI[w] < 10) bitir();
      cur += KOMUT_SAYI[w]; var_ = true; continue;
    }
    if (w === 'bucuk' && var_) { cur += 0.5; continue; }
    if (/^yuz(lik|e|u)?$/.test(w)) { cur = (cur || 1) * 100; var_ = true; continue; }
    if (/^bin(lik|e|i)?$/.test(w)) { top += (cur || 1) * 1000; cur = 0; var_ = true; continue; }
    if (/^milyon(luk|a|u)?$/.test(w)) { top += (cur || 1) * 1e6; cur = 0; var_ = true; continue; }
    bitir();
    out.push(kelimeler[i]);
  }
  bitir();
  return out;
}

/* Cümleyi işlemlere böl: nokta, noktalı virgül, ", " , "ve", "sonra", "bir de", "ayrıca" */
function komutBol(metin) {
  return String(metin || '')
    .split(/[\n;!?]+|\.(?=\s|$)|,(?=\s)|\s+(?:ve|sonra|ayrica|ayrıca|bir de|artı|arti|bide)\s+/i)
    .map(s => s.trim()).filter(Boolean);
}

/* Harcama kategorisi anahtar kelimeleri (sadeleştirilmiş) — sıra önemli: ilk eşleşen kazanır */
const KOMUT_KAT = [
  ['fatura', /fatura|elektrik|dogalgaz|dogal gaz|\bsu parasi|internet|aidat|turkcell|vodafone|turk telekom/],
  ['market', /market|migros|\bbim\b|a101|a 101|\bsok\b|carrefour|bakkal|manav|\bpazar|kasap|firin|ekmek|sut\b|file market|macro|\bsu\b|\bsuyu\b|\bsular\b|damacana|maden suyu|soda\b|yumurta|peynir|yogurt|meyve|sebze|\bmakarna|\bpirinc|\bseker\b|\bun\b|\bciko|cips|\bkola\b|gazoz|ayran|bisku|atistirma/],
  ['yakit', /benzin|mazot|motorin|yakit|akaryakit|\bopet\b|shell|\bbp\b|\blpg\b|petrol ofisi|depo(yu)? doldur/],
  ['kafe', /kahve|kafe|cafe|starbucks|\bcay|espresso|latte/],
  ['yemek', /yemek|restoran|lokanta|doner|pizza|burger|kebap|lahmacun|yemeksepeti|getir|ogle|aksam yemegi|kahvalti|tost|simit/],
  ['ulasim', /\btaksi\b|taksiye|taksiyle|otobus|metro|marmaray|uber|bitaksi|bilet|istanbulkart|dolmus|otopark|kopru|\bhgs\b|ogs|vapur|ucak/],
  ['saglik', /eczane|ilac|doktor|hastane|dis(ci)?\b|muayene|vitamin|tahlil/],
  ['kisisel', /berber|kuafor|kozmetik|parfum|sampuan|makyaj|tiras/],
  ['eglence', /sinema|konser|netflix|spotify|oyun|tiyatro|mac bileti|bowling/],
  ['egitim', /kitap|kurs|okul|ders\b|kirtasiye|udemy/],
  ['hediye', /hediye|dogum gunu/],
  ['bagis', /bagis|sadaka|zekat|fitre/],
  ['ev', /mobilya|ikea|koltuk|perde|tamir|tadilat|\bkira\b|temizlik|deterjan|beyaz esya|buzdolabi|camasir makinesi/],
  ['alisveris', /kiyafet|ayakkabi|telefon|tisort|pantolon|ceket|mont|trendyol|hepsiburada|amazon|n11|giyim|canta|saat|kulaklik|bilgisayar|laptop|alisveris/]
];
const KOMUT_DOLGU = /^(ye|ya|tl|lira|liralik|lirayi|liraya|try|kurus|ve|de|da|ile|icin|bir|tane|adet|yaptim|ettim|geldi|odedim|harcadim|verdim|aldim|satin|cektim|bugun|dun|simdi|biraz|toplam|tutarinda|kadar|para|parasi|paraya|odeme|harcama|ben|benim|nakit|nakitle|pesin|cuzdandan|cuzdan|kartla|kartimla|kartimdan|kartindan|karttan|kredi|kart|kartiyla|kartimla|taksit|taksitle|taksitli|tek|cekim)$/;

function komutKartlar() { return D.cards || []; }
/* Cümlede adı geçen kart */
/* kart söylenmediyse: son kullandığın kart → bugün en uzun faizsiz süreyi veren → ilk kart */
function komutVarsayilanKart() {
  const kl = komutKartlar(), son = (D.settings || {}).hizliSonKaynak;
  const sonKart = son && son.startsWith('kart:') && kl.find(k => 'kart:' + k.id === son);
  if (sonKart) return sonKart;
  try { const o = typeof kartOnerileri === 'function' ? kartOnerileri(0)[0] : null; if (o && o.c) return o.c; } catch (_) {}
  return kl[0];
}
function komutKartBul(sade) {
  for (const c of komutKartlar()) {
    const adlar = [komutSade(c.name)];
    for (const a of adlar) {
      const kel = a.split(/\s+/).filter(w => w.length >= 3 && !['kart', 'karti', 'kredi', 'card'].includes(w));
      if (kel.some(w => new RegExp('\\b' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(sade))) return c;
    }
  }
  return null;
}
function komutBirikimBul(sade) {
  for (const b of (typeof tlBirikimleri === 'function' ? tlBirikimleri() : [])) {
    const kel = komutSade(b.name).split(/\s+/).filter(w => w.length >= 3);
    if (kel.length && kel.some(w => sade.includes(w))) return b;
  }
  return null;
}

/* Tutarı seç: para birimiyle yazılan sayı önce; taksit sayısı, gün/ay sayıları hariç */
function komutTutar(kel) {
  const adaylar = [];
  for (let i = 0; i < kel.length; i++) {
    const v = komutRakam(kel[i]);
    if (v == null) continue;
    const sonra = kel[i + 1] || '', once = kel[i - 1] || '';
    if (/^(taksit|ay\b|ay$|aylik|gun|tane|adet|kisi|yas|saat|dakika|ocak|subat|mart|nisan|mayis|haziran|temmuz|agustos|eylul|ekim|kasim|aralik)/.test(sonra)) continue;
    if (/^(saat)$/.test(once)) continue;
    const birimli = /^(tl|lira|try)/.test(sonra) || /^(tl|lira)$/.test(once);
    adaylar.push({ v, birimli, i });
  }
  if (!adaylar.length) return null;
  const b = adaylar.find(a => a.birimli);
  return b ? b.v : adaylar.reduce((m, a) => a.v > m.v ? a : m).v;
}
function komutTaksit(sade, kel) {
  if (/\b(pesin|tek cekim)\b/.test(sade)) return 1;
  for (let i = 0; i < kel.length; i++) if (/^taksit/.test(kel[i] || '') && komutRakam(kel[i - 1] || '') != null) return Math.max(1, Math.min(36, Math.round(komutRakam(kel[i - 1]))));
  return 1;
}
/* önce senin kategorilerin (adı ve kelimeleri), sonra hazır liste; bulunamazsa null */
function komutKatBul(sade) {
  const o = katOzelBul(sade); if (o) return o;
  const z = KOMUT_KAT.find(([, re]) => re.test(sade)); return z ? z[0] : null;
}
function komutBaslik(kel, kategori) {
  const kalan = kel.filter(w => komutRakam(w) == null && !KOMUT_DOLGU.test(w) && !/^taksit/.test(w));
  const s = kalan.join(' ').trim();
  if (s.length >= 2) return s.charAt(0).toLocaleUpperCase('tr-TR') + s.slice(1);
  return katBilgi(kategori)[1];
}
/* Asıl yazımı koru: sadeleştirilmiş kelimelerin orijinal hallerini bul (başlık için) */
function komutOrijinal(parca) {
  return String(parca).replace(/₺/g, ' tl ').replace(/(\d)([A-Za-zÇĞİÖŞÜçğıöşü])/g, '$1 $2').split(/\s+/).filter(Boolean).map(w => w.split(/['’]/)[0].replace(/[.,:]+$/, ''));
}

/* ---- tek bir parçayı anla ---- */
function komutParca(parca) {
  const orj = komutOrijinal(parca);
  const sadeKel = komutSayilastir(orj.map(w => komutSade(w)));
  const sade = ' ' + sadeKel.join(' ') + ' ';
  let tutar = komutTutar(sadeKel);
  const kart = komutKartBul(sade);
  const kartlar = komutKartlar();
  const metin = parca;

  /* 1) kart borcu ödemesi */
  if (kartlar.length && /(borc|ekstre|asgari|hesap ozeti|donem)/.test(sade) && /(ode|yatir|kapat)/.test(sade) && !/avans/.test(sade)
    && (kart || /(kart|ekstre|asgari|hesap ozeti)/.test(sade))
    || kartlar.length && /\bkart\w* (odemesi|odeme yaptim|odeme yaptik)|\bkart\w* (borcuna|borcunu)/.test(sade) && /(ode|yatir|kapat)/.test(sade)) {
    let c = kart, tahminKart = false;
    if (!c) {
      const x = kartlar.map(k => ({ k, x: kartMotor(k) }));
      const b = x.filter(z => z.x.guncelBorc > 0.005).sort((a, z) => z.x.kalanDonem - a.x.kalanDonem || z.x.guncelBorc - a.x.guncelBorc)[0] || x[0];
      c = b.k; tahminKart = kartlar.length > 1;
    }
    const x = kartMotor(c);
    let tutarNot = '';
    if (tutar == null) {
      if (/asgari/.test(sade)) { tutar = x.kalanAsgari; tutarNot = 'kalan asgari'; }
      else if (/(tamam|hepsi|tum|butun)/.test(sade) && !/(donem|ekstre|hesap ozeti)/.test(sade)) { tutar = x.guncelBorc; tutarNot = 'güncel borcun tamamı'; }
      else if (/(donem|ekstre|hesap ozeti|kapat)/.test(sade)) { tutar = x.kalanDonem; tutarNot = 'kalan dönem borcu'; }
    }
    const b = komutBirikimBul(sade);
    let cikis;
    if (/(yuklu|bakiye)/.test(sade) && x.kartBakiye > 0.005) cikis = 'bakiye';
    else if (b) cikis = 'b:' + b.id;
    else if (/(banka|hesab|havale|eft|baska)/.test(sade)) cikis = '';
    else cikis = x.kartBakiye > 0.005 ? 'bakiye' : (typeof nakitBirikimi === 'function' && nakitBirikimi() ? 'b:' + nakitBirikimi().id : '');
    return { tur: 'odeme', tutar: tutar != null ? yuvarla(tutar) : null, kartId: c.id, cikis, tutarNot, tahmin: tahminKart ? ['kart'] : [], metin };
  }

  /* 2) cüzdana giriş */
  const avans = /avans/.test(sade);
  const giris = avans || /\b(maas|maasim|maasi)\b/.test(sade) || /\batm\b.*\b(cektim|cekildi)|\b(cektim)\b.*\batm\b/.test(sade)
    || (/\b(yatti|geldi|girdi|kazandim|tahsil ettim|harclik)\b/.test(sade) && !/fatura/.test(sade)) || /\belden\b.*\baldim\b/.test(sade) || /\b(sattim)\b/.test(sade)
    || /\bbankadan\b.*\bcektim\b/.test(sade) || /\b(borcunu|alacagimi)\b.*\b(verdi|odedi|aldim)\b/.test(sade);
  if (giris) {
    const kat = avans ? 'avans' : /maas/.test(sade) ? 'maasNakit' : /(atm|bankadan)/.test(sade) ? 'atm' : /harclik|hediye/.test(sade) ? 'hediyeGelen'
      : /sattim|satis/.test(sade) ? 'satis' : /elden|borcunu|alacagimi/.test(sade) ? 'elden' : 'digerGiris';
    let etki = 'yok', tahmin = [];
    if (avans && kartlar.length) {
      const c = kart || kartlar[0];
      etki = 'kartAvans:' + c.id; if (!kart && kartlar.length > 1) tahmin.push('kart');
    }
    const ad = { avans: 'Nakit avans', maasNakit: 'Maaş', atm: 'ATM', hediyeGelen: 'Harçlık / hediye', satis: 'Satış', elden: 'Elden', digerGiris: 'Para girişi' }[kat];
    const orjK = komutSayilastir(orj.map(w => w.toLocaleLowerCase('tr-TR')));
    const baslikHam = komutBaslik(orjK.filter(w => !/^(maas|maasim|maasi|yatti|geldi|girdi|atm|atmden|avans|cektim|elden|aldim|sattim|harclik|nakit)$/.test(komutSade(w)) && !KOMUT_DOLGU.test(komutSade(w)) && !kartBaslikKelimesi(w)), 'diger');
    return { tur: 'giris', tutar: tutar != null ? yuvarla(tutar) : null, kategori: kat, baslik: baslikHam && baslikHam !== 'Diğer' ? baslikHam : ad, etki, tahmin, metin };
  }

  /* 3) harcama */
  if (tutar == null) return { tur: 'anlasilmadi', metin, neden: 'tutar bulunamadı' };
  const bulunan = komutKatBul(sade), kategori = bulunan || 'diger';
  const tahmin = [];
  let kaynak;
  if (kart) kaynak = 'kart:' + kart.id;
  else if (/\b(nakit|nakitle|cuzdan|cuzdandan|elden|pesin para)\b/.test(sade)) kaynak = 'cuzdan';
  else if (kartlar.length) {
    /* nereden ödendiği söylenmediyse kredi kartından (nakit için "nakit" demek yeter) */
    kaynak = 'kart:' + komutVarsayilanKart().id; if (kartlar.length > 1) tahmin.push('kart');
  } else {
    kaynak = 'cuzdan';
  }
  if (!bulunan) tahmin.push('kategori');
  const adet = kaynak.startsWith('kart:') ? komutTaksit(sade, sadeKel) : 1;
  /* başlık: orijinal yazımdan, dolgu kelimeleri atılarak */
  const orjKel = komutSayilastir(orj.map(w => w.toLocaleLowerCase('tr-TR')));
  const baslik = komutBaslik(orjKel.filter(w => !KOMUT_DOLGU.test(komutSade(w)) && !kartBaslikKelimesi(w)), kategori);
  return { tur: 'harcama', tutar: yuvarla(tutar), kaynak, adet, kategori, baslik, tahmin, metin };
}
function kartBaslikKelimesi(w) {
  const s = komutSade(w);
  return komutKartlar().some(c => komutSade(c.name).split(/\s+/).filter(z => z.length >= 3).includes(s));
}

/* Bütün cümle → işlemler */
function komutCozumle(metin) {
  const parcalar = komutBol(metin);
  const eylemler = [], anlasilmayan = [];
  for (const p of parcalar) {
    const e = komutParca(p);
    if (e.tur === 'anlasilmadi') {
      /* tutarsız kısa parça bir öncekine ait olabilir: "500 TL market, kartla" */
      const onceki = eylemler[eylemler.length - 1];
      const s = ' ' + komutSade(p) + ' ';
      if (onceki && onceki.tur === 'harcama' && komutKartBul(s)) { onceki.kaynak = 'kart:' + komutKartBul(s).id; onceki.tahmin = onceki.tahmin.filter(t => t !== 'kaynak'); continue; }
      if (onceki && onceki.tur === 'harcama' && komutKartlar().length && /\bkart/.test(s)) {
        const kl = komutKartlar();
        if (!String(onceki.kaynak).startsWith('kart:')) onceki.kaynak = 'kart:' + komutVarsayilanKart().id;
        onceki.tahmin = onceki.tahmin.filter(t => t !== 'kaynak'); if (kl.length > 1 && !onceki.tahmin.includes('kart')) onceki.tahmin.push('kart');
        const tk = komutTaksit(s, komutSayilastir(s.trim().split(/\s+/))); if (tk > 1) onceki.adet = tk;
        continue;
      }
      if (onceki && onceki.tur === 'harcama' && /\b(nakit|cuzdan|cuzdandan)\b/.test(s)) { onceki.kaynak = 'cuzdan'; onceki.adet = 1; onceki.tahmin = onceki.tahmin.filter(t => t !== 'kaynak' && t !== 'kart'); continue; }
      /* "25 liraya simit ve çay" → çay da aynı harcamanın parçası */
      if (onceki && onceki.tur === 'harcama' && s.trim().split(/\s+/).length <= 3 && komutKatBul(s)) {
        const ek = komutBaslik(komutOrijinal(p).map(w => w.toLocaleLowerCase('tr-TR')).filter(w => !KOMUT_DOLGU.test(komutSade(w))), 'diger');
        if (ek && ek !== katBilgi('diger')[1]) onceki.baslik = `${onceki.baslik}, ${ek.toLocaleLowerCase('tr-TR')}`;
        continue;
      }
      anlasilmayan.push(p);
      continue;
    }
    eylemler.push(e);
  }
  return { eylemler, anlasilmayan };
}

/* ---- kaydetmeden önce kontrol: sorun varsa açıklama döner ---- */
function komutKontrol(e) {
  if (!(Number(e.tutar) > 0)) return 'Tutar yok';
  if (e.tur === 'harcama' && String(e.kaynak).startsWith('kart:')) {
    const c = komutKartlar().find(k => 'kart:' + k.id === e.kaynak);
    if (!c) return 'Kart bulunamadı';
    const a = kartLimitAsimi(c, [{ tur: 'harcama', tutar: e.tutar, adet: e.adet || 1 }]);
    if (a) return kartLimitMesaj(a);
  }
  if (e.tur === 'odeme') {
    const c = komutKartlar().find(k => k.id === e.kartId);
    if (!c) return 'Kart bulunamadı';
    const x = kartMotor(c);
    if (x.guncelBorc <= 0.005) return `${c.name}: ödenecek borç görünmüyor`;
    if (e.tutar > x.guncelBorc + 0.5) return `${c.name} güncel borcu ${money(x.guncelBorc)} — fazlası ödenemez`;
    if (e.cikis === 'bakiye' && e.tutar > x.kartBakiye + 0.005) return `Kartta ${money(x.kartBakiye)} yüklü para var`;
  }
  if (e.tur === 'giris' && String(e.etki).startsWith('kartAvans:')) {
    const a = nakitKartLimit({ etki: e.etki, tutar: e.tutar }, null);
    if (a) return kartLimitMesaj(a);
  }
  return null;
}

/* ---- kaydet: her işlem için geri alma fonksiyonu döner ---- */
function komutUygula(eylemler) {
  const sonuc = [];
  for (const e of eylemler) {
    const hata = komutKontrol(e);
    if (hata) { sonuc.push({ e, hata }); continue; }
    if (e.tur === 'harcama' && e.kaynak === 'cuzdan') {
      const n = nakitKaydet({ yon: 'cikan', tutar: e.tutar, baslik: e.baslik, kategori: e.kategori, tarih: null, saat: null, not: '', etki: 'yok' }, null);
      sonuc.push({ e, yazi: `−${money(e.tutar)} ${e.baslik} · cüzdandan`, geriAl: () => { nakitGeriAl(n); D.nakitHarcamalar = D.nakitHarcamalar.filter(z => z.id !== n.id); } });
    } else if (e.tur === 'harcama') {
      const c = komutKartlar().find(k => 'kart:' + k.id === e.kaynak);
      const r = kartKayitEkle(c, { tur: 'harcama', tutar: e.tutar, adet: e.adet || 1, at: Date.now(), baslik: e.baslik, kategori: e.kategori, not: '', kaynak: { tur: 'hizli' } });
      sonuc.push({ e, yazi: `−${money(e.tutar)} ${e.baslik} · ${c.name}${e.adet > 1 ? ` · ${e.adet} taksit` : ''}`, geriAl: () => kartKayitSil(c, r.id) });
    } else if (e.tur === 'odeme') {
      const c = komutKartlar().find(k => k.id === e.kartId);
      const kayit = { tur: 'odeme', tutar: yuvarla(e.tutar), at: Date.now(), cikis: e.cikis || '', not: 'Söyleyerek eklendi', eklendi: Date.now() };
      if (kayit.cikis.startsWith('b:')) {
        const b = (D.savings || []).find(z => z.id === kayit.cikis.slice(2));
        if (b) { kayit.birikimId = b.id; kayit.birikimAd = b.name; kayit.dusulen = -birikimOynat(b, -kayit.tutar); }
      }
      const r = kartKayitEkle(c, kayit);
      const nereden = kayit.birikimAd ? ` · ${kayit.birikimAd} birikiminden` : kayit.cikis === 'bakiye' ? ' · karttaki yüklü paradan' : ' · banka hesabından';
      sonuc.push({ e, yazi: `${money(e.tutar)} ${c.name} borcuna ödendi${nereden}`, geriAl: () => kartKayitSil(c, r.id) });
    } else if (e.tur === 'giris') {
      const n = nakitKaydet({ yon: 'giren', tutar: e.tutar, baslik: e.baslik, kategori: e.kategori, tarih: null, saat: null, not: '', etki: e.etki || 'yok' }, null);
      sonuc.push({ e, yazi: `+${money(e.tutar)} ${e.baslik} · cüzdana`, geriAl: () => { nakitGeriAl(n); D.nakitHarcamalar = D.nakitHarcamalar.filter(z => z.id !== n.id); } });
    }
  }
  return sonuc;
}

/* ---- onay kartı ---- */
function komutCikisSecenek(c) {
  const x = kartMotor(c), o = [];
  if (x.kartBakiye > 0.005) o.push(['bakiye', `Karttaki yüklü paradan · ${money(x.kartBakiye)}`]);
  (typeof tlBirikimleri === 'function' ? tlBirikimleri() : []).forEach(b => o.push(['b:' + b.id, `${b.name} birikiminden · ${money(Number(b.amount) || 0)}`]));
  o.push(['', 'Banka hesabından / başka yerden']);
  return o;
}
function komutSec(ad, deger, opts, tahmin) {
  return `<select data-ke="${ad}" class="${tahmin ? 'tahmin' : ''}">${opts.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(deger) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
}
function komutOnayHTML(cozum) {
  const kartlar = komutKartlar();
  const kaynakOpts = [['cuzdan', '₺ Cüzdandan (nakit)']].concat(kartlar.map(c => ['kart:' + c.id, '▤ ' + c.name]));
  const taksitOpts = [1, 2, 3, 4, 5, 6, 9, 12].map(n => [n, n === 1 ? 'Tek çekim' : n + ' taksit']);
  const kart = (e, i) => {
    const t = (k) => (e.tahmin || []).includes(k);
    const tutar = `<div class="km-tutar"><span>₺</span><input type="text" inputmode="decimal" data-ke="tutar" value="${e.tutar != null ? esc(paraBicim(e.tutar)) : ''}" placeholder="tutar"></div>`;
    let ic = '', baslik = '';
    if (e.tur === 'harcama') {
      baslik = 'Harcama';
      ic = `${tutar}
        <input type="text" data-ke="baslik" value="${esc(e.baslik || '')}" placeholder="Ne için">
        <div class="km-iki">${komutSec('kaynak', e.kaynak, kaynakOpts, t('kaynak'))}${komutSec('kategori', katCoz(e.kategori), katSecenek(), t('kategori'))}</div>
        <div class="km-iki km-taksit" ${String(e.kaynak).startsWith('kart:') ? '' : 'hidden'}>${komutSec('adet', e.adet || 1, taksitOpts)}</div>`;
    } else if (e.tur === 'odeme') {
      const c = kartlar.find(k => k.id === e.kartId) || kartlar[0];
      const x = kartMotor(c);
      baslik = 'Kart borcu ödemesi';
      ic = `${tutar}${e.tutarNot ? `<div class="km-not">${esc(e.tutarNot)} · ${esc(c.name)}</div>` : ''}
        <div class="km-iki">${komutSec('kartId', c.id, kartlar.map(k => [k.id, '▤ ' + k.name]), t('kart'))}${komutSec('cikis', e.cikis, komutCikisSecenek(c))}</div>
        <div class="km-not">kalan asgari ${money(x.kalanAsgari)} · dönem borcu ${money(x.kalanDonem)} · güncel borç ${money(x.guncelBorc)}</div>`;
    } else if (e.tur === 'giris') {
      baslik = 'Cüzdana para girişi';
      ic = `${tutar}
        <input type="text" data-ke="baslik" value="${esc(e.baslik || '')}" placeholder="Ne">
        <div class="km-iki">${komutSec('kategori', e.kategori, katSecenekGiris(e.kategori), false)}${kartlar.length && String(e.etki).startsWith('kartAvans:') ? komutSec('etki', e.etki, kartlar.map(k => ['kartAvans:' + k.id, k.name + ' nakit avans']), t('kart')) : ''}</div>`;
    }
    const hata = komutKontrol(e);
    return `<div class="km-kart" data-ki="${i}">
      <div class="km-bas"><label><input type="checkbox" data-ke="secili" ${e.secili === false ? '' : 'checked'}> ${baslik}</label><i title="Söylediğin">“${esc(e.metin)}”</i></div>
      ${ic}
      ${hata ? `<div class="km-hata">⛔ ${esc(hata)}</div>` : (e.tahmin || []).length ? '<div class="km-not tahmin-not">Sarı alanları tahmin ettim — doğru mu bak.</div>' : ''}
    </div>`;
  };
  return `${cozum.eylemler.length ? `<div class="km-ust">${cozum.eylemler.length} işlem anlaşıldı</div>` : '<div class="km-ust">Bir işlem anlayamadım</div>'}
    <div class="km-liste">${cozum.eylemler.map(kart).join('')}
    ${cozum.anlasilmayan.length ? `<div class="km-anlasilmayan">Anlaşılamadı: ${cozum.anlasilmayan.map(p => `“${esc(p)}”`).join(', ')}<br><span>Tutarı ve ne olduğunu söyle: “300 lira benzin”, “kart borcuna 5.000 ödedim”.</span></div>` : ''}</div>`;
}
/* onay kartındaki düzeltmeleri işlemlere geri yaz */
function komutOnayOku(kok, cozum) {
  kok.querySelectorAll('.km-kart').forEach(el => {
    const e = cozum.eylemler[Number(el.dataset.ki)];
    if (!e) return;
    el.querySelectorAll('[data-ke]').forEach(f => {
      const k = f.dataset.ke;
      if (k === 'secili') e.secili = f.checked;
      else if (k === 'tutar') e.tutar = paraOku(f.value);
      else if (k === 'adet') e.adet = Number(f.value) || 1;
      else if (k === 'kategori' && e.tur === 'harcama') e.kategori = katKoru(f.value, e.kategori);
      else e[k] = f.value;
    });
    if (e.tur === 'harcama' && !String(e.kaynak).startsWith('kart:')) e.adet = 1;
  });
  return cozum.eylemler.filter(e => e.secili !== false);
}
