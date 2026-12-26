'use strict';
/* ============================================================
   AYLIK AKIŞ — paranın 12 aylık zaman çizgisi

   Gelir, alacak tahsilatı, abonelik, taksit, kart ödemesi, borç
   ödemesi ve nakit harcama tek eksende toplanır. Hiçbir yeni veri
   istenmez; var olan bölümlerden okunur.

   Çift sayma kuralı — ÖNEMLİ:
     Bu ayın taksidi zaten hesap özetine yazılmıştır. Bu yüzden
     0. ayda kart kaleminin içinde taksit de vardır; 0. ayda ayrıca
     taksit satırı YAZILMAZ. 1. aydan itibaren kartın gelecek borcu
     bilinmediği için yalnızca taksit takvimi kullanılır.
   ============================================================ */

/* bir gelirin verilen ayda getireceği TRY tutarı */
function gelirAyTutari(inc, yil, ay) {
  const durum = inc.status || 'aktif';
  if (durum === 'bitti' || durum === 'basvuru' || durum === 'planlanan') return 0;
  if (inc.active === false) return 0;
  const t = toTRY(Number(inc.amount) || 0, inc.currency || 'TRY');
  if (t == null || t <= 0) return 0;
  const f = inc.frequency || 'monthly';
  const d = inc.nextDate ? parseD(inc.nextDate) : null;
  const ayBas = new Date(yil, ay, 1), aySon = new Date(yil, ay + 1, 1);
  if (f === 'monthly') {
    // tarih verilmişse o tarihten önceki aylarda sayılmaz
    if (d && new Date(d.getFullYear(), d.getMonth(), 1) > ayBas) return 0;
    return durum === 'bekleyen' && d && d >= aySon ? 0 : t;
  }
  if (f === 'yearly') {
    if (!d) return ay === new Date().getMonth() ? t : 0;
    return (d.getMonth() === ay && new Date(yil, ay, 1) >= new Date(d.getFullYear(), d.getMonth(), 1)) ? t : 0;
  }
  // tek seferlik
  if (!d) return 0;
  return (d >= ayBas && d < aySon) ? t : 0;
}

/* bir aboneliğin verilen ayda kaç kez yenileneceği */
function abonelikAyAdedi(s, yil, ay) {
  if (s.active === false || !s.nextRenew) return 0;
  const bas = parseD(s.nextRenew);
  if (!bas) return 0;
  const ayBas = new Date(yil, ay, 1), aySon = new Date(yil, ay + 1, 1);
  const c = s.cycle || 'monthly';
  const d = new Date(bas);
  let say = 0, guard = 0;
  while (d < aySon && guard++ < 400) {
    if (d >= ayBas) say++;
    if (c === 'weekly') d.setDate(d.getDate() + 7);
    else if (c === 'quarterly') d.setMonth(d.getMonth() + 3);
    else if (c === 'yearly') d.setFullYear(d.getFullYear() + 1);
    else d.setMonth(d.getMonth() + 1);
  }
  return say;
}

/* ============================================================
   GELİR EĞİLİMİ — kazancın sabit değil, bir yönelimi var

   Geçmişte eline geçen paraya bakıp aylık artış/azalış oranı çıkarır
   ve gelecek ayların gelirini bu oranla ölçekler. Oynaklık da ölçülür;
   akışta "iyi / kötü senaryo" bandı bundan çıkar.

   Geçmiş sayılan kayıtlar (gerçekten eline geçen taze para):
     · cüzdana giren, etkisi olmayan kayıtlar  (maaş, elden, satış…)
     · tahsil edilen alacak hareketleri
   Sayılmayanlar: karttan avans (borç), birikimden çekme (kendi paran),
   sayım düzeltmesi, kayıt öncesi toplu girilen geçmiş tahsilatlar.
   ============================================================ */

/* ay anahtarı → o ay gerçekten eline geçen para. Bu ay hariç (henüz bitmedi). */
function gelirGecmisi(aySayisi = 12) {
  const bitis = ayKaydir(buAyKey(), -1);
  const kova = {};
  for (let i = aySayisi - 1; i >= 0; i--) kova[ayKaydir(bitis, -i)] = 0;
  const yaz = (at, tutar) => {
    if (!at || !(tutar > 0)) return;
    const k = ayAnahtar(new Date(at));
    if (k in kova) kova[k] += tutar;
  };
  for (const n of (D.nakitHarcamalar || [])) {
    if (n.yon !== 'giren') continue;
    if (String(n.etki || 'yok') !== 'yok') continue;      // avans = borç, birikimden çekme = kendi paran
    if ((n.kategori || '') === 'sayim') continue;
    yaz(n.at, Number(n.tutar) || 0);
  }
  for (const inc of (D.incomes || [])) {
    const kur = toTRY(1, inc.currency || 'TRY') || 1;
    for (const k of (inc.tahsilatlar || [])) if (!String(k.hedef || '').startsWith('cuzdan')) yaz(k.at, (Number(k.tutar) || 0) * kur);
  }
  for (const b of (D.borclar || [])) {
    if (b.yon === 'borc') continue;                        // ödediğin değil, tahsil ettiğin
    const kur = toTRY(1, b.currency || 'TRY') || 1;
    for (const h of (b.hareketler || [])) {
      if (h.eski) continue;                                // kayıttan önceki toplu giriş eğilimi bozar
      yaz(h.at, (Number(h.tutar) || 0) * kur);
    }
  }
  return Object.keys(kova).sort().map(ay => ({ ay, tutar: yuvarla(kova[ay]) }));
}

/* log-lineer regresyon: geometrik eğilim + oynaklık */
function egilimHesapla(seri) {
  const p = seri.map((s, i) => ({ i, y: s.tutar })).filter(s => s.y > 0.005);
  if (p.length < 3) return { yeterli: false, r: 0, oynaklik: 0, n: p.length, ort: p.length ? p.reduce((a, s) => a + s.y, 0) / p.length : 0 };
  const n = p.length;
  const xs = p.map(s => s.i), ys = p.map(s => Math.log(s.y));
  const mx = xs.reduce((a, x) => a + x, 0) / n, my = ys.reduce((a, y) => a + y, 0) / n;
  let pay = 0, payda = 0;
  for (let k = 0; k < n; k++) { pay += (xs[k] - mx) * (ys[k] - my); payda += (xs[k] - mx) ** 2; }
  const egim = payda > 0 ? pay / payda : 0;
  /* artık (residual) standart sapması → oynaklık */
  let kare = 0;
  for (let k = 0; k < n; k++) { const tahmin = my + egim * (xs[k] - mx); kare += (ys[k] - tahmin) ** 2; }
  const s = n > 2 ? Math.sqrt(kare / (n - 2)) : 0;
  const r = Math.max(-0.15, Math.min(0.15, Math.exp(egim) - 1));          // aylık %15'i geçmesin
  const oynaklik = Math.max(0, Math.min(0.5, Math.exp(s) - 1));           // bant yarıçapı
  return { yeterli: true, r, oynaklik, n, ort: p.reduce((a, z) => a + z.y, 0) / n,
           ilk: p[0].y, son: p[p.length - 1].y };
}

/* Akışta kullanılacak nihai eğilim — ayar neyse o */
function gelirEgilimi() {
  const mod = D.settings.akisGelirMod || 'oto';
  const gecmis = gelirGecmisi(12);
  const h = egilimHesapla(gecmis);
  const bantAcik = D.settings.akisBant !== false;
  if (mod === 'sabit') return { mod, r: 0, oynaklik: 0, gecmis, hesap: h, aciklama: 'Gelir her ay aynı varsayılıyor.' };
  if (mod === 'elle') {
    const r = Math.max(-0.5, Math.min(0.5, (Number(D.settings.akisGelirOran) || 0) / 100));
    return { mod, r, oynaklik: bantAcik ? (Number(D.settings.akisOynaklik) || 0) / 100 : 0, gecmis, hesap: h,
      aciklama: r === 0 ? 'Elle: gelir sabit.' : `Elle: gelirin her ay %${fmtNum(Math.abs(r * 100), 1)} ${r > 0 ? 'artıyor' : 'azalıyor'} varsayılıyor.` };
  }
  if (!h.yeterli) return { mod, r: 0, oynaklik: 0, gecmis, hesap: h,
    aciklama: `Eğilim çıkarmak için en az 3 aylık geçmiş gerekiyor (${h.n} ay var). Şimdilik sabit sayılıyor.` };
  return { mod, r: h.r, oynaklik: bantAcik ? h.oynaklik : 0, gecmis, hesap: h,
    aciklama: `Son ${h.n} ayda eline geçen paraya göre gelirin ayda %${fmtNum(Math.abs(h.r * 100), 1)} ${h.r >= 0 ? 'artıyor' : 'azalıyor'}.` };
}

/* kartModu: 'tam' = kalan hesap özeti borcunu kapat · 'asgari' = yalnızca kalan asgari */
function akisTakvimi(aySayisi = 12, kartModu = 'tam') {
  const bugun = today0();
  const bo = borcOzet();
  const borcKova = borcTakvimi(bo.acik, aySayisi);
  const kartlar = (D.cards || []).map(c => ({ c, x: cardCalc(c) }));
  const nakitListe = D.nakitHarcamalar || [];

  /* nakit harcama tahmini: son 3 dolu ayın ortalaması */
  let ortTop = 0, ortAy = 0;
  for (let j = 1; j <= 3; j++) {
    const o = nakitOzet(nakitListe, ayKaydir(buAyKey(), -j));
    if (o.ayElden > 0.005) { ortTop += o.ayElden; ortAy++; }   // kartla ödenenler kart ekstresinde zaten var
  }
  const buAyN = nakitOzet(nakitListe, buAyKey());
  const nakitOrt = ortAy ? ortTop / ortAy : (buAyN.tahminElden || buAyN.ayElden || 0);

  /* kart: 0. ay gerçek rakamlardan, asgari modunda kalan kısım 1. aya devreder */
  const kartBuAy = kartlar.reduce((a, o) => a + (kartModu === 'asgari' ? o.x.kalanAsgari : o.x.kalanDonem), 0);
  const kartDevir = kartModu === 'asgari'
    ? kartlar.reduce((a, o) => a + Math.max(0, o.x.kalanDonem - o.x.kalanAsgari) + o.x.asgariSenaryo.faiz, 0)
    : 0;

  /* gelir eğilimi: geçmişe göre aydan aya artış/azalış + oynaklık bandı */
  const eg = gelirEgilimi();
  const giderR = Math.max(-0.2, Math.min(0.2, (Number(D.settings.akisGiderOran) || 0) / 100));

  /* başlangıç bakiyesi: TRY'ye çevrilebilen tüm birikimler */
  let baslangic = 0, kurEksik = false;
  for (const s of (D.savings || [])) {
    const t = toTRY(Number(s.amount) || 0, s.currency || 'TRY');
    if (t == null) kurEksik = true; else baslangic += t;
  }

  const aylar = [];
  let bakiye = baslangic, bakAlt = baslangic, bakUst = baslangic;
  for (let i = 0; i < aySayisi; i++) {
    /* 0. ay bugünkü gerçek durum — ölçeklenmez. Sonraki aylar eğilimle büyür/küçülür. */
    const gelirCarpan = i === 0 ? 1 : Math.pow(1 + eg.r, i);
    const giderCarpan = i === 0 ? 1 : Math.pow(1 + giderR, i);
    const d = new Date(bugun.getFullYear(), bugun.getMonth() + i, 1);
    const yil = d.getFullYear(), ay = d.getMonth();
    const kalemler = [];
    const ekle = (tur, ad, tutar, yon, ipucu) => {
      if (Math.abs(tutar) > 0.005) kalemler.push({ tur, ad, tutar, yon, ipucu: ipucu || '' });
    };

    /* ---- GİREN ---- */
    let gelir = 0;
    for (const inc of (D.incomes || [])) {
      const ham = gelirAyTutari(inc, yil, ay);
      if (ham <= 0.005) continue;
      const t = ham * gelirCarpan;
      gelir += t;
      ekle('gelir', inc.name || 'Gelir', t, 'giren',
        (FREQ[inc.frequency || 'monthly'] || '') + (i > 0 && Math.abs(gelirCarpan - 1) > 0.005
          ? ` · eğilimle ${gelirCarpan > 1 ? '+' : '−'}%${fmtNum(Math.abs(gelirCarpan - 1) * 100, 0)}` : ''));
    }
    let alacak = borcKova[i] ? borcKova[i].alacak : 0;
    if (alacak > 0.005) ekle('alacak', 'Alacak tahsilatı', alacak, 'giren', 'Gelir & Borçlar');
    /* krediden pay verdiğin kişilerin ödemesi */
    try {
      const kp = krediPayAyToplami(ayAnahtar(d), i === 0);
      kp.kalemler.forEach(z => ekle('alacak', `${z.p.kisi || 'Kişi'} — ${z.k.ad || 'kredi'} payı`, z.tutar, 'giren', fmtShort(z.s.tarih)));
      alacak += kp.tutar;
    } catch (e) { console.error('[akış] kredi payı', e); }

    /* ---- ÇIKAN ---- */
    let kart = 0, taksit = 0;
    if (i === 0) {
      kart = kartBuAy;
      kartlar.forEach(o => {
        const t = kartModu === 'asgari' ? o.x.kalanAsgari : o.x.kalanDonem;
        ekle('kart', o.c.name || 'Kredi kartı', t, 'cikan',
          kartModu === 'asgari' ? 'kalan asgari' : 'kalan dönem borcu · taksit dahil');
      });
    }
    {
      taksit = kartlar.reduce((a, o) => a + (o.x.taksitTakvimi[i] ? o.x.taksitTakvimi[i].tutar : 0), 0);
      kartlar.forEach(o => {
        const m = o.x.taksitTakvimi[i];
        if (m && m.tutar > 0.005) ekle('taksit', `${o.c.name || 'Kart'} · ${m.ekstreler.map(ayEtiketi).join(', ')} ekstresi`, m.tutar, 'cikan',
          `tahmini · ${m.taksit > 0.005 ? money(m.taksit) + ' taksit' : ''}${m.taksit > 0.005 && m.tek > 0.005 ? ' + ' : ''}${m.tek > 0.005 ? money(m.tek) + ' harcama' : ''}`);
      });
      if (i === 1 && kartDevir > 0.005) { kart = kartDevir; ekle('kart', 'Karttan devreden (tahmini)', kartDevir, 'cikan', 'asgari ödendiği için kalan + faiz'); }
    }

    let abonelik = 0;
    for (const s of (D.subs || [])) {
      const adet = abonelikAyAdedi(s, yil, ay);
      if (!adet) continue;
      const t = (toTRY(Number(s.amount) || 0, s.currency || 'TRY') || 0) * adet * giderCarpan;
      if (t > 0.005) { abonelik += t; ekle('abonelik', s.name || 'Abonelik', t, 'cikan', adet > 1 ? `${adet} yenileme` : CYCLE[s.cycle || 'monthly']); }
    }

    const borc = borcKova[i] ? borcKova[i].borc : 0;
    if (borc > 0.005) ekle('borc', 'Borç ödemesi', borc, 'cikan', 'Gelir & Borçlar');

    /* kredi taksitleri — bu ay yalnız henüz ödenmemişler */
    let kredi = 0;
    try {
      const ka = krediAyToplami(ayAnahtar(d), i === 0);
      kredi = ka.tutar;
      ka.kalemler.forEach(z => ekle('kredi', `${z.k.ad || 'Kredi'} · ${z.s.no}/${z.adet}. taksit`, z.s.taksit, 'cikan', `${fmtShort(z.s.tarih)}${z.s.odemesiz ? ' · ödemesiz dönem' : ''}`));
    } catch (e) { console.error('[akış] kredi', e); }

    const nakit = i === 0 ? (buAyN.tahminElden != null ? buAyN.tahminElden : buAyN.ayElden) : nakitOrt * giderCarpan;
    if (nakit > 0.005) ekle('nakit', 'Elden nakit harcama', nakit, 'cikan', i === 0 ? 'bu ay · ay sonu tahmini' : 'son aylar ortalaması');

    const girenT = gelir + alacak;
    const cikanT = kart + taksit + abonelik + borc + kredi + nakit;
    const net = girenT - cikanT;
    bakiye += net;
    /* oynaklık bandı: gelir bu kadar sapabilir */
    const sapma = i === 0 ? 0 : eg.oynaklik;
    const gelirAlt = gelir * (1 - sapma), gelirUst = gelir * (1 + sapma);
    const netAlt = (gelirAlt + alacak) - cikanT, netUst = (gelirUst + alacak) - cikanT;
    bakAlt += netAlt; bakUst += netUst;
    kalemler.sort((a, z) => z.tutar - a.tutar);

    aylar.push({
      i, key: ayAnahtar(d), ay: AY_KISA[ay], yil, simdi: i === 0,
      giren: { gelir, alacak, toplam: girenT, gelirAlt, gelirUst },
      cikan: { kart, taksit, abonelik, borc, kredi, nakit, toplam: cikanT },
      net, netAlt, netUst, bakiye, bakAlt, bakUst, bantVar: sapma > 0.005,
      gelirCarpan, giderCarpan, kalemler,
      tahminli: i > 0 || nakit > 0.005
    });
  }

  const enDusuk = aylar.reduce((a, m) => (m.bakiye < a.bakiye ? m : a), aylar[0]);
  const ilkEksi = aylar.find(m => m.bakiye < 0) || null;
  const sonAy = aylar[aylar.length - 1];
  return {
    aylar, baslangic, kurEksik, nakitOrt, nakitOrtAy: ortAy, kartModu,
    egilim: eg, giderOran: giderR,
    enDusuk, ilkEksi, bitis: sonAy.bakiye, bitisAlt: sonAy.bakAlt, bitisUst: sonAy.bakUst,
    enDusukAlt: aylar.reduce((a, m) => (m.bakAlt < a.bakAlt ? m : a), aylar[0]),
    ilkEksiAlt: aylar.find(m => m.bakAlt < 0) || null,
    toplamGiren: aylar.reduce((a, m) => a + m.giren.toplam, 0),
    toplamCikan: aylar.reduce((a, m) => a + m.cikan.toplam, 0)
  };
}

const AKIS_TUR = {
  gelir: ['▲', 'Gelir', 'var(--green)'], alacak: ['▲', 'Alacak', 'var(--green)'],
  kart: ['▤', 'Kart', 'var(--red)'], taksit: ['≡', 'Taksit', 'var(--orange)'],
  abonelik: ['↻', 'Abonelik', 'var(--purple)'], borc: ['▼', 'Borç', 'var(--red)'], kredi: ['⌂', 'Kredi', 'var(--orange)'],
  nakit: ['₺', 'Nakit', 'var(--orange)']
};

/* Gelir eğilimi ayarı — otomatik / elle / sabit */
async function akisEgilimAyar() {
  const eg = gelirEgilimi();
  const h = eg.hesap;
  const r = await modal({
    title: 'Gelir Eğilimi',
    wide: true,
    desc: `Akışta giderlerin bilinen rakamlardan gelir, ama <b class="hl">gelirin sabit değildir</b>.
      Geçmişte eline geçen paraya bakıp aydan aya artış ya da azalış eğilimi çıkarabilirim; gelecek ayların geliri bu oranla ölçeklenir.
      Ne kadar oynadığını da ölçüp <b class="hl">iyi/kötü senaryo bandı</b> çizerim.`,
    fields: [
      { k: 'mod', label: 'Gelir nasıl hesaplansın', type: 'select', v: D.settings.akisGelirMod || 'oto',
        opts: [['oto', 'Otomatik — geçmişime bakıp eğilimi sen çıkar'],
               ['elle', 'Elle — oranı ben yazayım'],
               ['sabit', 'Sabit — her ay aynı kalsın']] },
      { type: 'group', cols: 2, items: [
        { k: 'oran', label: 'Aylık gelir değişimi (elle)', type: 'percent', v: D.settings.akisGelirOran ?? null, ph: '2' },
        { k: 'oynaklik', label: 'Oynaklık — bant genişliği (elle)', type: 'percent', v: D.settings.akisOynaklik ?? null, ph: '10' }
      ] },
      { type: 'group', cols: 2, items: [
        { k: 'gider', label: 'Aylık gider artışı (abonelik + nakit)', type: 'percent', v: D.settings.akisGiderOran ?? null, ph: '0' },
        { k: 'bant', label: 'İyi/kötü senaryo bandını göster', type: 'checkbox', v: D.settings.akisBant !== false }
      ] }
    ],
    live: (v) => {
      const sat = (a, b, renk) => `<div class="ml-satir"><span>${a}</span><b class="num"${renk ? ` style="color:${renk}"` : ''}>${b}</b></div>`;
      const mod = v.mod || 'oto';
      let rr = 0, oy = 0;
      if (mod === 'elle') { rr = (Number(v.oran) || 0) / 100; oy = (Number(v.oynaklik) || 0) / 100; }
      else if (mod === 'oto' && h.yeterli) { rr = h.r; oy = h.oynaklik; }
      if (v.bant === false) oy = 0;
      const gr = (Number(v.gider) || 0) / 100;
      const ornek = h.yeterli ? h.son : (eg.gecmis.length ? eg.gecmis[eg.gecmis.length - 1].tutar : 0);
      const y12 = ornek * Math.pow(1 + rr, 12);
      return `
        <div class="ml-baslik">Geçmişin</div>
        ${h.yeterli
          ? sat(`Son ${h.n} ayda eline geçen`, `ortalama ${money(h.ort)} · ${money(h.ilk)} → ${money(h.son)}`)
          : `<div class="ml-not">Eğilim için en az 3 ay geçmiş gerekiyor; şu an ${h.n} ay var. Cüzdana giren paraları ve tahsil ettiğin alacakları kaydettikçe otomatik mod güçlenir.</div>`}
        <div class="ml-ayirac"></div>
        <div class="ml-baslik">Uygulanacak</div>
        ${sat('Aylık gelir değişimi', rr === 0 ? 'yok — sabit' : `${rr > 0 ? '+' : '−'}%${fmtNum(Math.abs(rr * 100), 2)}`, rr > 0 ? 'var(--green)' : rr < 0 ? 'var(--orange)' : '')}
        ${sat('Yıllık karşılığı', rr === 0 ? '—' : `${rr > 0 ? '+' : '−'}%${fmtNum(Math.abs((Math.pow(1 + rr, 12) - 1) * 100), 0)}`)}
        ${oy ? sat('Oynaklık bandı', `±%${fmtNum(oy * 100, 0)}`, 'var(--accent)') : sat('Oynaklık bandı', 'kapalı', 'var(--txt-3)')}
        ${gr ? sat('Aylık gider artışı', `+%${fmtNum(gr * 100, 2)}`, 'var(--orange)') : ''}
        ${ornek > 0 ? `<div class="ml-ayirac"></div>${sat('Örnek: bugün ' + money(ornek) + ' kazanıyorsan', '12 ay sonra ' + money(y12), rr >= 0 ? 'var(--green)' : 'var(--orange)')}` : ''}
        <div class="ml-not">Oran yalnızca <b>düzenli gelir kaynaklarına</b> uygulanır. Tarihi belli alacaklar, taksitler, kart ve borç ödemeleri bilinen rakamlardır — ölçeklenmez.</div>`;
    },
    submit: 'Kaydet'
  });
  if (!r) return;
  D.settings.akisGelirMod = r.mod || 'oto';
  D.settings.akisGelirOran = (r.oran == null || r.oran === '') ? null : Number(r.oran);
  D.settings.akisOynaklik = (r.oynaklik == null || r.oynaklik === '') ? null : Number(r.oynaklik);
  D.settings.akisGiderOran = (r.gider == null || r.gider === '') ? null : Number(r.gider);
  D.settings.akisBant = r.bant !== false;
  touch();
  const y = gelirEgilimi();
  toast(y.r === 0 ? 'Gelir sabit varsayılacak' : `Gelir aylık ${y.r > 0 ? '+' : '−'}%${fmtNum(Math.abs(y.r * 100), 1)} ile hesaplanacak`, 'ok');
}

function vAkis(v) {
  UI.akis = UI.akis || { mod: 'tam', acikAy: null };
  const A = UI.akis;
  const t = akisTakvimi(12, A.mod);
  const bu = t.aylar[0];
  const varMi = t.toplamGiren > 0.005 || t.toplamCikan > 0.005;

  head('Aylık Akış', varMi ? `${fmtNum(t.baslangic, 0)}₺ birikimle başlıyorsun · 12 ay ileriye bakılıyor` : 'Henüz hesaplanacak bir hareket yok',
    `<button class="btn sm" id="akEgilim" title="Gelirin aydan aya nasıl değişsin?">${
       t.egilim.r === 0 ? 'Gelir sabit' : `Gelir ${t.egilim.r > 0 ? '▲' : '▼'} %${fmtNum(Math.abs(t.egilim.r * 100), 1)}/ay`}</button>
     <div class="seg">
       <button data-mod="tam" class="${A.mod === 'tam' ? 'on' : ''}">Kartı tam öde</button>
       <button data-mod="asgari" class="${A.mod === 'asgari' ? 'on' : ''}">Sadece asgari</button>
     </div>`);

  const egBagla = () => { ['#akEgilim', '#akEgilim2'].forEach(id => { const e = $(id); if (e) e.onclick = () => akisEgilimAyar(); }); };

  if (!varMi) {
    v.innerHTML = `<div class="card">${empty('⇅', 'Gelir, abonelik, kart ya da borç ekleyince<br>paranın 12 aylık akışı burada çıkar.')}</div>`;
    $$('[data-mod]').forEach(el => el.onclick = () => { A.mod = el.dataset.mod; render(); });
    egBagla();
    return;
  }

  const bantVar = t.egilim.oynaklik > 0.005;
  const gecmisDolu = (t.egilim.gecmis || []).filter(g => g.tutar > 0.005);
  const enBuyukGecmis = Math.max(1, ...gecmisDolu.map(g => g.tutar));
  const enBuyuk = Math.max(1, ...t.aylar.map(m => Math.max(m.giren.toplam, m.cikan.toplam)));
  const bakMin = Math.min(0, ...t.aylar.map(m => Math.min(m.bakiye, m.bakAlt)));
  const bakMax = Math.max(1, ...t.aylar.map(m => Math.max(m.bakiye, m.bakUst)));
  const bakYuzde = (b) => ((b - bakMin) / (bakMax - bakMin || 1)) * 100;

  const satir = (ad, tutar, renk) => tutar > 0.005
    ? `<div class="ak-satir"><span>${ad}</span><b class="num"${renk ? ` style="color:${renk}"` : ''}>${money(tutar)}</b></div>` : '';

  v.innerHTML = `<div class="stack">

    <div class="grid g4">
      <div class="card stat ${bu.net >= 0 ? 'green' : 'red'}">
        <div class="lbl">Bu Ay Net</div><div class="val">${bu.net >= 0 ? '+' : ''}${money(bu.net)}</div>
        <div class="hint">${fmtNum(bu.giren.toplam, 0)}₺ giren · ${fmtNum(bu.cikan.toplam, 0)}₺ çıkan</div>
      </div>
      <div class="card stat ${bu.bakiye >= 0 ? 'accent' : 'red'}">
        <div class="lbl">Ay Sonu Bakiyen</div><div class="val">${money(bu.bakiye)}</div>
        <div class="hint">${money(t.baslangic)} birikimle başladın</div>
      </div>
      <div class="card stat ${t.enDusuk.bakiye >= 0 ? 'green' : 'red'}">
        <div class="lbl">En Dar Ay</div><div class="val">${money(t.enDusuk.bakiye)}</div>
        <div class="hint">${t.enDusuk.ay} ${t.enDusuk.yil}${t.enDusuk.simdi ? ' · bu ay' : ''}${
          bantVar ? ` · kötü senaryoda ${money(t.enDusukAlt.bakAlt)}` : ''}</div>
      </div>
      <div class="card stat ${t.bitis >= t.baslangic ? 'green' : 'orange'}">
        <div class="lbl">12 Ay Sonra</div><div class="val">${money(t.bitis)}</div>
        <div class="hint">${bantVar
          ? `${fmtNum(t.bitisAlt, 0)}₺ — ${fmtNum(t.bitisUst, 0)}₺ aralığında`
          : `${t.bitis >= t.baslangic ? '+' : ''}${fmtNum(t.bitis - t.baslangic, 0)}₺ değişim`}</div>
      </div>
    </div>

    ${!t.ilkEksi && t.ilkEksiAlt ? `<div class="card" style="border-color:rgba(255,159,10,.3)">
      <div class="uyari"><div>⚠ Ortalama gidişte sorun yok ama <b>kötü senaryoda</b> — gelirin her zamanki kadar oynarsa — <b>${t.ilkEksiAlt.ay} ${t.ilkEksiAlt.yil}</b> ayında bakiyen ${money(t.ilkEksiAlt.bakAlt)} oluyor.</div></div>
    </div>` : ''}
    ${t.ilkEksi ? `<div class="card" style="border-color:rgba(255,69,58,.35)">
      <div class="uyari"><div>⚠ Bu gidişle <b>${t.ilkEksi.ay} ${t.ilkEksi.yil}</b> ayında bakiyen ${money(t.ilkEksi.bakiye)} olur — ${money(-t.ilkEksi.bakiye)} açık verirsin.
        ${A.mod === 'tam' ? 'Kartta asgariye düşersen bu ay rahatlarsın ama faiz işler; sağ üstten deneyebilirsin.' : 'Zaten asgari ödeme varsayımıyla bakıyorsun.'}</div></div>
    </div>` : ''}

    <div class="card">
      <h3>12 Aylık Akış<span class="sp"></span>
        <span class="muted" style="font-weight:450">bir aya tıkla — o ayın dökümü açılır</span></h3>

      <div class="akis-izgara">
        ${t.aylar.map(m => `<button type="button" class="ak-ay ${m.simdi ? 'simdi' : ''} ${A.acikAy === m.i ? 'secili' : ''}" data-akay="${m.i}"
            title="${m.ay} ${m.yil} · giren ${money(m.giren.toplam)} · çıkan ${money(m.cikan.toplam)} · bakiye ${money(m.bakiye)}">
          <div class="ak-cubuk">
            <div class="ak-in" style="height:${(m.giren.toplam / enBuyuk) * 54}px"></div>
            <div class="ak-out" style="height:${(m.cikan.toplam / enBuyuk) * 54}px"></div>
          </div>
          <div class="ak-etiket">${m.ay}</div>
          <div class="ak-net num ${m.net >= 0 ? 'pos' : 'neg'}">${m.net >= 0 ? '+' : '−'}${fmtNum(Math.abs(m.net), 0)}</div>
          <div class="ak-bak num ${m.bakiye >= 0 ? '' : 'neg'}">${fmtNum(m.bakiye, 0)}</div>
          ${m.bantVar ? `<div class="ak-bant num ${m.bakAlt < 0 ? 'neg' : ''}">${fmtNum(m.bakAlt, 0)} – ${fmtNum(m.bakUst, 0)}</div>` : ''}
        </button>`).join('')}
      </div>

      <div class="ak-cizgi">
        ${t.aylar.map(m => `<div class="ak-sutun">
          ${m.bantVar ? `<div class="ak-bant-cizgi" style="bottom:${bakYuzde(m.bakAlt)}%;height:${Math.max(2, bakYuzde(m.bakUst) - bakYuzde(m.bakAlt))}%"></div>` : ''}
          <div class="ak-nokta ${m.bakiye < 0 ? 'eksi' : ''}" style="bottom:${bakYuzde(m.bakiye)}%" title="${m.ay}: ${money(m.bakiye)}${m.bantVar ? ` (${money(m.bakAlt)} – ${money(m.bakUst)})` : ''}"></div>
        </div>`).join('')}
        <div class="ak-sifir" style="bottom:${bakYuzde(0)}%"></div>
      </div>
      <div class="ak-cizgi-alt"><span>bakiye seyri</span><span class="num">${money(bakMin)} — ${money(bakMax)}</span></div>

      <div class="ak-detay" id="akDetay"></div>
    </div>

    <div class="grid g2">
      <div class="card">
        <h3>Bu Ay Giren<span class="sp"></span><b class="num pos">${money(bu.giren.toplam)}</b></h3>
        ${satir('Gelir kaynakları', bu.giren.gelir, 'var(--green)')}
        ${satir('Alacak tahsilatı', bu.giren.alacak, 'var(--green)')}
        ${bu.giren.toplam <= 0.005 ? '<div class="nv-bos">Bu ay beklenen giriş yok.</div>' : ''}
      </div>
      <div class="card">
        <h3>Bu Ay Çıkan<span class="sp"></span><b class="num neg">${money(bu.cikan.toplam)}</b></h3>
        ${satir(A.mod === 'asgari' ? 'Kart — kalan asgari' : 'Kart — kalan hesap özeti', bu.cikan.kart, 'var(--red)')}
        ${satir('Abonelikler', bu.cikan.abonelik, 'var(--purple)')}
        ${satir('Borç ödemeleri', bu.cikan.borc, 'var(--red)')}
        ${satir('Kredi taksitleri', bu.cikan.kredi, 'var(--orange)')}
        ${satir('Elden nakit (tahmini)', bu.cikan.nakit, 'var(--orange)')}
        ${bu.cikan.toplam <= 0.005 ? '<div class="nv-bos">Bu ay beklenen çıkış yok.</div>' : ''}
      </div>
    </div>

    <div class="card">
      <h3>Gelir Eğilimi<span class="sp"></span>
        <button class="btn sm ghost" id="akEgilim2">Ayarla</button></h3>
      <div class="eg-ust">
        <div>
          <div class="klbl">Aylık değişim</div>
          <div class="eg-oran num ${t.egilim.r > 0 ? 'pos' : t.egilim.r < 0 ? 'neg' : ''}">${
            t.egilim.r === 0 ? 'sabit' : `${t.egilim.r > 0 ? '+' : '−'}%${fmtNum(Math.abs(t.egilim.r * 100), 1)}`}</div>
          <div class="khint">${t.egilim.mod === 'oto' ? 'geçmişten otomatik' : t.egilim.mod === 'elle' ? 'elle girilmiş' : 'sabit seçildi'}${
            bantVar ? ` · ±%${fmtNum(t.egilim.oynaklik * 100, 0)} oynaklık` : ''}</div>
        </div>
        ${gecmisDolu.length ? `<div class="eg-grafik">
          ${gecmisDolu.map(g => `<div class="eg-sutun" title="${esc(ayEtiketi(g.ay))}: ${money(g.tutar)}">
            <div class="eg-bar" style="height:${Math.max(3, (g.tutar / enBuyukGecmis) * 56)}px"></div>
            <div class="eg-ay">${esc(ayEtiketi(g.ay).split(' ')[0])}</div></div>`).join('')}
        </div>` : ''}
      </div>
      <div class="kesim-not">${esc(t.egilim.aciklama)}
        ${t.giderOran ? ` Giderlerin (abonelik + nakit) aylık %${fmtNum(t.giderOran * 100, 2)} artıyor varsayılıyor.` : ''}
        ${bantVar ? ' Izgaradaki ikinci satır ve çizgideki gölge, gelirin her zamanki kadar oynaması hâlinde bakiyenin düşeceği aralıktır.' : ''}
        Eğilim yalnızca düzenli gelir kaynaklarına uygulanır; tarihi belli alacaklar, taksitler ve kart/borç ödemeleri bilinen rakamlardır.</div>
    </div>

    <div class="card">
      <div class="kesim-not">
        Bu ayın kart kaleminin içinde <b>bu ayın taksidi de var</b> — hesap özetine zaten yazıldığı için ayrıca sayılmaz; sonraki aylarda yalnızca taksit takvimi kullanılır.
        Gelecek ayların kart harcaması bilinemez, o yüzden hesaba katılmaz.
        Elden nakit harcama ${t.nakitOrtAy ? `son ${t.nakitOrtAy} ayın ortalamasından (${money(t.nakitOrt)})` : 'bu ayki gidişattan'} tahmin edilir.
        ${t.kurEksik ? ' Bazı birikim kalemlerinin kuru çekilmediği için başlangıç bakiyesi eksik olabilir.' : ''}
      </div>
    </div>
  </div>`;

  $$('[data-mod]').forEach(el => el.onclick = () => { A.mod = el.dataset.mod; render(); });
  egBagla();
  const ciz = () => {
    const kutu = $('#akDetay');
    if (!kutu) return;
    if (A.acikAy == null) { kutu.classList.remove('acik'); kutu.innerHTML = ''; return; }
    const m = t.aylar[A.acikAy];
    kutu.innerHTML = `
      <div class="ttd-ust">
        <div>
          <div class="ttd-ay">${m.ay} ${m.yil}${m.simdi ? ' · bu ay' : ''}</div>
          <div class="ttd-alt">${m.kalemler.length} kalem${m.tahminli && !m.simdi ? ' · tahmini' : ''}</div>
        </div>
        <div style="text-align:right">
          <div class="ttd-tutar num ${m.net >= 0 ? 'pos' : 'neg'}">${m.net >= 0 ? '+' : ''}${money(m.net)}</div>
          <div class="ttd-alt">ay sonu bakiye ${money(m.bakiye)}${m.bantVar ? ` · ${money(m.bakAlt)} – ${money(m.bakUst)}` : ''}</div>
        </div>
      </div>
      ${m.kalemler.map(k => {
        const tur = AKIS_TUR[k.tur] || AKIS_TUR.nakit;
        return `<div class="ttd-satir">
          <div class="ttd-ad"><span style="color:${tur[2]};margin-right:7px">${tur[0]}</span>${esc(k.ad)}
            <span class="tag">${tur[1]}</span>${k.ipucu ? `<span class="tag">${esc(k.ipucu)}</span>` : ''}</div>
          <div class="num ttd-t" style="color:${k.yon === 'giren' ? 'var(--green)' : ''}">${k.yon === 'giren' ? '+' : '−'}${money(k.tutar)}</div></div>`;
      }).join('')}
      ${!m.kalemler.length ? '<div class="ttd-bos">Bu ay için kayıtlı bir hareket yok.</div>' : ''}`;
    kutu.classList.add('acik');
  };
  $$('[data-akay]', v).forEach(el => el.onclick = () => {
    const i = Number(el.dataset.akay);
    A.acikAy = (A.acikAy === i) ? null : i;
    $$('[data-akay]', v).forEach(z => z.classList.toggle('secili', Number(z.dataset.akay) === A.acikAy));
    ciz();
  });
  ciz();
}

function vNakit(v) {
  UI.nakit = UI.nakit || { ay: buAyKey(), q: '', kat: '', yonFiltre: '', hizliYon: 'cikan' };
  const N = UI.nakit;
  if (N.hizliYon !== 'giren') N.hizliYon = N.hizliYon === 'giren' ? 'giren' : 'cikan';
  if (UI.nakitQ !== undefined) N.q = UI.nakitQ;
  const liste = (D.nakitHarcamalar || []).slice().sort((a, b) => (b.at || 0) - (a.at || 0));
  const o = nakitOzet(liste, N.ay);
  const bakiye = cuzdanBakiye(liste);
  const butce = Number(D.settings.nakitButce) || 0;
  const q = (N.q || '').toLocaleLowerCase('tr-TR');
  const gorunen = o.ayListe
    .filter(n => !N.yonFiltre || (n.yon === 'giren' ? 'giren' : 'cikan') === N.yonFiltre)
    .filter(n => !N.kat || katGoster(n.kategori || (n.yon === 'giren' ? 'digerGiris' : 'diger')) === N.kat)
    .filter(n => !q || `${n.baslik} ${n.not} ${katAd(n.kategori)}`.toLocaleLowerCase('tr-TR').includes(q))
    .sort((a, b) => (b.at || 0) - (a.at || 0));
  const gunler = {};
  gorunen.forEach(n => { const g = toISO(new Date(n.at)); (gunler[g] = gunler[g] || []).push(n); });
  const enBuyukKat = Math.max(1, ...o.kategoriler.map(k => k[1]));
  const degisim = o.oncekiToplam > 0 ? ((o.ayHarcama - o.oncekiToplam) / o.oncekiToplam) * 100 : null;
  const girenVar = liste.some(n => n.yon === 'giren');

  head('Cüzdan', liste.length
      ? `cüzdanında ${money(bakiye)} var · ${liste.length} hareket · karttan ve birikimden bağımsız`
      : 'Fiziksel cüzdanın — ne girdi, ne çıktı. Kart ve birikim etkilenmez.',
    `<button class="btn sm" id="nhSay">Cüzdanı Say</button>
     <button class="btn sm" id="nhButce">${butce ? 'Bütçe ' + money(butce) : 'Aylık bütçe'}</button>
     <button class="btn sm" id="nhGiris">+ Para Girişi</button>
     <button class="btn primary sm" id="nhEkle">+ Harcama</button>`);

  const satir = (n) => {
    const giren = n.yon === 'giren';
    const et = nakitEtkiEtiket(n.etki);
    const transfer = cuzdanTransfer(n) && !giren;
    return `<div class="item ha ${giren ? 'cz-giren' : ''}">
      <div class="cz-ikon ${giren ? 'arti' : ''}">${hareketIkon(n)}</div>
      <div class="body">
        <div class="t">${esc(n.baslik || katAd(n.kategori))}
          <span class="tag">${esc(katAd(n.kategori))}</span>
          ${transfer ? '<span class="tag orange">transfer · harcama sayılmaz</span>' : ''}
          ${et ? `<span class="tag ${nakitEtkiRenk(n.etki)}">${esc(et)}</span>` : ''}</div>
        <div class="m"><span>${saatISO(n.at)}</span>${n.duzenlendi ? `<span>düzenlendi ${ago(n.duzenlendi)}</span>` : ''}</div>
        ${n.not ? `<div class="note">${esc(n.not)}</div>` : ''}
      </div>
      <div class="num cz-tutar ${giren ? 'pos' : ''}">${giren ? '+' : '−'}${money(n.tutar)}</div>
      <div class="acts" style="margin-left:8px">
        <button class="btn sm ghost" data-nhkopya="${n.id}" title="Aynısını şimdi için tekrar ekle">Tekrarla</button>
        <button class="btn sm ghost" data-nhedit="${n.id}">Düzenle</button>
        <button class="btn sm ghost" data-nhdel="${n.id}" style="color:#ff8d85">Sil</button></div>
    </div>`;
  };

  v.innerHTML = `<div class="stack nh-sayfa">

    <div class="card cz-hero">
      <div class="cz-ust">
        <div>
          <div class="klbl">Cüzdanında</div>
          <div class="cz-bakiye num ${bakiye < 0 ? 'neg' : ''}">${money(bakiye)}</div>
          <div class="khint">${liste.length ? `${esc(ayEtiketi(N.ay))}: ${o.ayCuzdanNet >= 0 ? '+' : '−'}${money(Math.abs(o.ayCuzdanNet))} net` : 'ilk hareketi ekle'}</div>
        </div>
        <div class="cz-kirilim">
          <div><span class="muted">Bu ay giren</span><b class="num pos">+${money(o.ayGiren)}</b></div>
          <div><span class="muted">Bu ay harcanan</span><b class="num">−${money(o.ayHarcama)}</b></div>
          ${o.ayTransfer ? `<div><span class="muted">Karta / birikime / depozitoya giden</span><b class="num" style="color:var(--orange)">−${money(o.ayTransfer)}</b></div>` : ''}
          <div class="nakit-toplam"><span class="muted">Ay net</span><b class="num ${o.ayCuzdanNet >= 0 ? 'pos' : 'neg'}">${o.ayCuzdanNet >= 0 ? '+' : '−'}${money(Math.abs(o.ayCuzdanNet))}</b></div>
        </div>
      </div>
      ${bakiye < 0 ? `<div class="uyari" style="margin-top:12px"><div>⚠ Cüzdan eksiye düşmüş — kaydetmediğin bir para girişi var gibi. "Cüzdanı Say" ile düzeltebilirsin.</div></div>` : ''}
    </div>

    <div class="card nh-hizli">
      <h3>Hızlı ekle<span class="sp"></span>
        <div class="seg" id="czYon">
          <button data-hy="cikan" class="${N.hizliYon === 'cikan' ? 'on' : ''}">↓ Çıktı</button>
          <button data-hy="giren" class="${N.hizliYon === 'giren' ? 'on' : ''}">↑ Girdi</button>
        </div>
        <span class="muted" style="font-weight:450;margin-left:10px">↵ ile kaydet</span></h3>
      <div class="nh-hizli-satir">
        <div class="para-wrap"><span class="para-sim">₺</span><input type="text" inputmode="decimal" class="para" id="nhTutar" placeholder="Tutar" autocomplete="off"></div>
        <input type="text" id="nhBaslik" placeholder="${N.hizliYon === 'giren' ? 'Nereden — ATM, maaş, elden…' : 'Ne için — simit, taksi, berber…'}" autocomplete="off">
        <select id="nhKat">${(N.hizliYon === 'giren' ? katSecenekGiris(UI.nakitSonKatGiris) : katSecenek())
          .map(k => `<option value="${k[0]}" ${((N.hizliYon === 'giren' ? UI.nakitSonKatGiris || 'digerGiris' : katGoster(UI.nakitSonKat)) === k[0]) ? 'selected' : ''}>${esc(k[1])}</option>`).join('')}</select>
        <select id="nhEtki" title="Kart ya da birikim de etkilensin mi?">${nakitEtkiSecenekleri(true, N.hizliYon).map(k => `<option value="${esc(k[0])}">${esc(k[1])}</option>`).join('')}</select>
        <button class="btn primary" id="nhHizliEkle">Ekle</button>
      </div>
      <div class="muted" style="font-size:11px;margin-top:9px;line-height:1.55">
        ${N.hizliYon === 'giren'
          ? 'Varsayılan: para sadece cüzdana girer. <b>Karttan avans</b> seçersen kartının nakit avans borcu artar, <b>birikimden çektim</b> seçersen birikimin azalır.'
          : 'Varsayılan: para sadece cüzdandan çıkar. <b>Karta yükledim</b> seçersen kart bakiyen artıp net borcun düşer, <b>birikime koydum</b> seçersen birikimin artar.'}
      </div>
    </div>

    <div class="grid nh-istat">
      <div class="card stat"><div class="lbl">Bugün</div><div class="val">${money(o.bugun)}</div>
        <div class="hint">${o.bugunGiren ? `<span class="pos">+${fmtNum(o.bugunGiren, 0)}₺ girdi</span> · ` : ''}harcama</div></div>
      <div class="card stat"><div class="lbl">Bu Hafta</div><div class="val">${money(o.hafta)}</div><div class="hint">pazartesiden bu yana</div></div>
      <div class="card stat ${butce && o.ayHarcama > butce ? 'red' : 'accent'}"><div class="lbl">${esc(ayEtiketi(N.ay))} Harcama</div><div class="val">${money(o.ayHarcama)}</div>
        <div class="hint">${degisim != null ? `<span class="${degisim > 0 ? 'neg' : 'pos'}">${degisim > 0 ? '▲' : '▼'} %${fmtNum(Math.abs(degisim), 0)}</span> önceki aya göre` : `${o.ayListe.length} hareket`}</div></div>
      <div class="card stat"><div class="lbl">Günlük Ortalama</div><div class="val">${money(o.gunlukOrt)}</div>
        <div class="hint">${o.tahmin != null ? `ay sonu tahmini ${money(o.tahmin)}` : 'ay kapandı'}</div></div>
    </div>

    ${butce ? `<div class="card">
      <h3>Aylık nakit bütçesi<span class="sp"></span><span class="muted" style="font-weight:450">${money(o.ayHarcama)} / ${money(butce)}</span></h3>
      <div class="bar" style="height:9px"><i class="${o.ayHarcama > butce ? 'red' : o.ayHarcama > butce * 0.8 ? 'orange' : 'green'}" style="width:${Math.min(100, (o.ayHarcama / butce) * 100)}%"></i></div>
      <div class="muted" style="font-size:11.5px;margin-top:7px">${o.ayHarcama > butce ? `<span class="neg">Bütçeyi ${money(o.ayHarcama - butce)} aştın.</span>` : `${money(butce - o.ayHarcama)} kaldı`}${o.buAyMi && o.tahmin != null && o.ayHarcama <= butce ? ` · bu hızla ay sonunda ${money(o.tahmin)}${o.tahmin > butce ? ' <span class="neg">(aşar)</span>' : ''}` : ''}
        ${o.ayTransfer ? ` · karta/birikime aktardığın ${money(o.ayTransfer)} bütçeye sayılmadı` : ''}</div>
    </div>` : ''}

    <div class="grid nh-alt" style="align-items:start">
      <div class="card">
        <h3>
          <span class="ay-gez"><button class="btn sm ghost ok-btn" id="nhOnceki" title="Önceki ay">‹</button>
          <span style="min-width:74px;text-align:center;color:var(--txt)">${esc(ayEtiketi(N.ay))}</span>
          <button class="btn sm ghost ok-btn" id="nhSonraki" title="Sonraki ay" ${N.ay >= buAyKey() ? 'disabled' : ''}>›</button></span>
          <span class="sp"></span>
          ${girenVar ? `<div class="seg" id="czFiltre">
            <button data-yf="" class="${!N.yonFiltre ? 'on' : ''}">Hepsi</button>
            <button data-yf="giren" class="${N.yonFiltre === 'giren' ? 'on' : ''}">Giren</button>
            <button data-yf="cikan" class="${N.yonFiltre === 'cikan' ? 'on' : ''}">Çıkan</button>
          </div>` : ''}
          <div class="search" style="max-width:170px"><input type="search" id="nhAra" placeholder="Ara" value="${esc(N.q || '')}"></div>
        </h3>
        ${N.kat ? `<div style="margin:-6px 0 12px"><span class="tag blue">${esc(katEtiket(N.kat))}</span> <span class="link" id="nhKatTemizle" style="font-size:11.5px">filtreyi kaldır</span></div>` : ''}
        ${Object.keys(gunler).length ? Object.entries(gunler).map(([g, ns]) => {
          const net = ns.reduce((a, n) => a + cuzdanDelta(n), 0);
          return `<div class="nh-gun"><span>${fmtDate(g, { weekday: 'long', day: 'numeric', month: 'long' })}${g === toISO(today0()) ? ' · bugün' : ''}</span>
            <b class="num ${net >= 0 ? 'pos' : ''}">${net >= 0 ? '+' : '−'}${money(Math.abs(net))}</b></div>
          ${ns.map(satir).join('')}`;
        }).join('')
          : empty('◈', q || N.kat || N.yonFiltre ? 'Bu filtreye uyan hareket yok.' : `${ayEtiketi(N.ay)} için cüzdan hareketi yok.<br>Yukarıdan hızlıca ekleyebilirsin.`)}
      </div>
      <div class="card">
        <h3>Harcama Kategorileri<span class="sp"></span><span class="muted" style="font-weight:450">${esc(ayEtiketi(N.ay))}</span></h3>
        ${o.kategoriler.length ? o.kategoriler.map(([k, t]) => `
          <button type="button" class="nh-kat ${N.kat === k ? 'on' : ''}" data-nhkat="${k}">
            <span class="nh-kat-ad">${esc(katEtiket(k))}</span>
            <span class="nh-kat-bar"><i style="width:${(t / enBuyukKat) * 100}%"></i></span>
            <b class="num">${money(t)}</b><span class="muted num nh-kat-yuzde">%${fmtNum(o.ayHarcama ? (t / o.ayHarcama) * 100 : 0, 0)}</span>
          </button>`).join('') : '<div class="empty" style="padding:18px"><p class="muted">Harcama yok.</p></div>'}

        ${o.girisKategorileri.length ? `<div class="sep"></div>
          <h3 style="margin-top:4px">Para Girişleri<span class="sp"></span><b class="num pos" style="font-size:13px">+${money(o.ayGiren)}</b></h3>
          ${o.girisKategorileri.map(([k, t]) => `
            <button type="button" class="nh-kat giris ${N.kat === k ? 'on' : ''}" data-nhkat="${k}">
              <span class="nh-kat-ad">${esc(katEtiket(k))}</span>
              <span class="nh-kat-bar giris"><i style="width:${(t / Math.max(1, ...o.girisKategorileri.map(z => z[1]))) * 100}%"></i></span>
              <b class="num pos">${money(t)}</b></button>`).join('')}` : ''}
        <div class="muted" style="font-size:11px;margin-top:10px">Bir kategoriye tıkla — liste ona göre süzülür. <span class="link" data-katyonet>Kategorileri düzenle</span></div>
      </div>
    </div>
  </div>`;

  paraAlanlariniBagla(v);
  $('#nhEkle').onclick = () => nakitDuzenle(null, false, 'cikan');
  $('#nhGiris').onclick = () => nakitDuzenle(null, false, 'giren');
  $('#nhSay').onclick = () => cuzdanSay();
  $('#nhButce').onclick = async () => {
    const r = await modal({ title: 'Aylık Nakit Bütçesi',
      desc: 'Cüzdandan yaptığın <b class="hl">harcamalar</b> için aylık üst sınır. Karta yükleme ve birikime aktarma transferdir, bütçeye sayılmaz. Boş bırakırsan bütçe kapanır.',
      fields: [{ k: 'butce', label: 'Aylık bütçe', type: 'money', v: butce || null, ph: '5.000' }], submit: 'Kaydet' });
    if (!r) return;
    D.settings.nakitButce = r.butce && r.butce > 0 ? r.butce : null; touch();
  };
  $$('[data-hy]', v).forEach(el => el.onclick = () => { N.hizliYon = el.dataset.hy; render(); });
  $$('[data-yf]', v).forEach(el => el.onclick = () => { N.yonFiltre = el.dataset.yf; render(); });
  const hizliEkle = () => {
    const tutar = paraOku($('#nhTutar').value);
    if (!tutar || tutar <= 0) { toast('Tutar gerekli', 'err'); $('#nhTutar').focus(); return; }
    const n = nakitKaydet({ tutar, yon: N.hizliYon, baslik: $('#nhBaslik').value.trim(),
                            kategori: $('#nhKat').value, etki: $('#nhEtki').value, not: '' });
    N.ay = buAyKey();
    touch();
    const et = nakitEtkiEtiket(n.etki);
    toast(`${n.yon === 'giren' ? '+' : '−'}${money(n.tutar)} · cüzdan ${money(cuzdanBakiye())}${et ? ' · ' + et : ''}`, 'ok');
    setTimeout(() => { const el = $('#nhTutar'); if (el) el.focus(); }, 30);
  };
  $('#nhHizliEkle').onclick = hizliEkle;
  ['#nhTutar', '#nhBaslik'].forEach(s => $(s).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); hizliEkle(); } }));
  $('#nhOnceki').onclick = () => { N.ay = ayKaydir(N.ay, -1); render(); };
  $('#nhSonraki').onclick = () => { if (N.ay < buAyKey()) { N.ay = ayKaydir(N.ay, 1); render(); } };
  wireSearch('nhAra', 'nakitQ');
  const kt = $('#nhKatTemizle'); if (kt) kt.onclick = () => { N.kat = ''; render(); };
  $$('[data-nhkat]', v).forEach(el => el.onclick = () => { N.kat = N.kat === el.dataset.nhkat ? '' : el.dataset.nhkat; render(); });
  const bul = (id) => (D.nakitHarcamalar || []).find(z => z.id === id);
  $$('[data-nhedit]', v).forEach(el => el.onclick = () => nakitDuzenle(bul(el.dataset.nhedit)));
  $$('[data-nhkopya]', v).forEach(el => el.onclick = () => nakitDuzenle(bul(el.dataset.nhkopya), true));
  $$('[data-nhdel]', v).forEach(el => el.onclick = async () => {
    const n = bul(el.dataset.nhdel);
    if (!n || depozitoyaGit(n)) return;
    const et = nakitEtkiEtiket(n.etki);
    const d = cuzdanDelta(n);
    if (!await window.api.confirm({ title: 'Hareket silinsin mi?',
      message: `${n.yon === 'giren' ? '+' : '−'}${money(n.tutar)} · ${n.baslik || katAd(n.kategori)} · ${tarihSaat(n.at)}`,
      detail: `Cüzdan ${money(cuzdanBakiye())} → ${money(cuzdanBakiye() - d)} olacak.${et ? ` Etkisi de geri alınacak: ${et}.` : ''}` })) return;
    nakitGeriAl(n);
    D.nakitHarcamalar = D.nakitHarcamalar.filter(z => z.id !== n.id);
    touch(); toast(`Silindi · cüzdan ${money(cuzdanBakiye())}`);
  });
}
