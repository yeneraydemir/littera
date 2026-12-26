'use strict';
/* ============================================================
   AY ÖZETİ — bir ayın parası ve işleri tek ekranda
   Gelir (eline geçen), kart ve cüzdan harcamaları, kart ödemeleri ve
   ekstre, birikim değişimi, abonelikler, fiyatı düşen ürünler, görevler.
   Hiçbir şeyi değiştirmez; yalnızca mevcut kayıtlardan okur.
   Her bölüm ayrı hesaplanır: biri hata verse bile diğerleri görünür.
   ============================================================ */
function ozetAyAraligi(ay) {
  const [y, m] = ay.split('-').map(Number);
  return { bas: new Date(y, m - 1, 1).getTime(), son: new Date(y, m, 1).getTime() };
}
function ozetGuvenli(fn, yedek) { try { return fn(); } catch (e) { console.error('[ay özeti]', e); return yedek; } }

/* Eline geçen para — Aylık Akış'taki "gelir geçmişi" ile aynı kurallar */
function ozetGelir(ay) {
  const { bas, son } = ozetAyAraligi(ay);
  const icinde = (at) => at && at >= bas && at < son;
  const kalem = [];
  for (const n of (D.nakitHarcamalar || [])) {
    if (n.yon !== 'giren' || String(n.etki || 'yok') !== 'yok' || (n.kategori || '') === 'sayim' || !icinde(n.at)) continue;
    kalem.push({ ad: n.baslik || katEtiket(n.kategori || 'digerGiris'), tutar: Number(n.tutar) || 0, at: n.at, nere: 'Cüzdan' });
  }
  for (const inc of (D.incomes || [])) {
    for (const k of (inc.tahsilatlar || [])) {
      if (String(k.hedef || '').startsWith('cuzdan') || !icinde(k.at)) continue;   // cüzdana gidenler yukarıda sayıldı
      const kur = toTRY(1, k.cur || inc.currency || 'TRY') || 1;
      kalem.push({ ad: inc.name || 'Gelir', tutar: (Number(k.tutar) || 0) * kur, at: k.at, nere: 'Gelir' });
    }
  }
  for (const b of (D.borclar || [])) {
    if (b.yon === 'borc') continue;
    const kur = toTRY(1, b.currency || 'TRY') || 1;
    for (const h of (b.hareketler || [])) {
      if (h.eski || !icinde(h.at)) continue;
      kalem.push({ ad: (b.kisi || 'Alacak') + ' — tahsilat', tutar: (Number(h.tutar) || 0) * kur, at: h.at, nere: 'Alacak' });
    }
  }
  try { kalem.push(...krediPayTahsilatlari(bas, son)); } catch (_) {}
  kalem.sort((a, b) => b.tutar - a.tutar);
  return { toplam: yuvarla(kalem.reduce((a, k) => a + k.tutar, 0)), kalem };
}

function ozetKart(ay) {
  const { bas, son } = ozetAyAraligi(ay);
  return (D.cards || []).map(c => ozetGuvenli(() => {
    const x = kartMotor(c);
    const isl = (kartDefter(c).islemler || []).filter(r => r.at >= bas && r.at < son);
    const harcamalar = isl.filter(r => r.tur === 'harcama' || r.tur === 'avans');
    const ekstre = x.ekstreler.find(e => e.ay === ay) || null;
    return {
      c, x, ekstre,
      harcama: yuvarla(harcamalar.reduce((a, r) => a + kSay(r.tutar), 0)),
      taksitli: harcamalar.filter(r => kAdet(r) > 1),
      iade: yuvarla(isl.filter(r => r.tur === 'iade').reduce((a, r) => a + kSay(r.tutar), 0)),
      odeme: yuvarla(isl.filter(r => r.tur === 'odeme').reduce((a, r) => a + kSay(r.tutar), 0)),
      enBuyuk: harcamalar.slice().sort((a, b) => kSay(b.tutar) - kSay(a.tutar)).slice(0, 4)
    };
  }, null)).filter(Boolean);
}

function ozetBirikim(ay) {
  const { bas, son } = ozetAyAraligi(ay);
  return (D.savings || []).map(s => {
    const h = (s.history || []).filter(x => x && x.t).slice().sort((a, b) => a.t - b.t);
    const an = (t) => { let v = null; for (const x of h) { if (x.t < t) v = Number(x.a) || 0; else break; } return v; };
    const simdi = Number(s.amount) || 0;
    const sonDeger = son > Date.now() ? simdi : (an(son) ?? (h.length ? null : simdi));
    const basDeger = an(bas);
    const kur = toTRY(1, s.currency || 'TRY') || 0;
    return { s, bas: basDeger, son: sonDeger, fark: basDeger != null && sonDeger != null ? (sonDeger - basDeger) * kur : null, tl: (sonDeger ?? simdi) * kur };
  });
}

function ozetFiyat(ay) {
  const { bas, son } = ozetAyAraligi(ay);
  const bitis = Math.min(son - 1, Date.now());
  return (D.watches || []).map(w => {
    const seri = ftSeri(w);
    if (!seri.length || seri[0].t >= son) return null;
    const p0 = ftFiyatAn(seri, bas) ?? seri.find(x => x.t >= bas)?.p ?? null;
    const p1 = ftFiyatAn(seri, bitis);
    if (p0 == null || p1 == null) return null;
    const ayIci = seri.filter(x => x.t >= bas && x.t < son).map(x => x.p).concat([p0]);
    return { w, p0, p1, fark: p1 - p0, yuzde: ftYuzde(p1, p0), min: Math.min(...ayIci), hedef: w.targetPrice != null && p1 <= w.targetPrice };
  }).filter(Boolean).sort((a, b) => (a.yuzde ?? 0) - (b.yuzde ?? 0));
}

function ozetGorev(ay) {
  const { bas, son } = ozetAyAraligi(ay);
  const t = D.tasks || [];
  const bugunISO = toISO(today0());
  return {
    biten: t.filter(x => x.done && x.doneAt >= bas && x.doneAt < son).sort((a, b) => b.doneAt - a.doneAt),
    eklenen: t.filter(x => x.createdAt >= bas && x.createdAt < son).length,
    acik: t.filter(x => !x.done).length,
    geciken: t.filter(x => !x.done && x.due && x.due < bugunISO).length
  };
}

function ozetAbonelik() {
  const l = (D.subs || []).filter(s => s.active !== false).map(s => {
    const t = toTRY(Number(s.amount) || 0, s.currency || 'TRY') || 0;
    return { s, aylik: s.cycle === 'yearly' ? t / 12 : s.cycle === 'quarterly' ? t / 3 : s.cycle === 'weekly' ? t * 4.33 : t };
  }).sort((a, b) => b.aylik - a.aylik);
  return { l, toplam: yuvarla(l.reduce((a, x) => a + x.aylik, 0)) };
}

function ozetToplam(ay) {
  const gelir = ozetGuvenli(() => ozetGelir(ay), { toplam: 0, kalem: [] });
  const kart = ozetGuvenli(() => ozetKart(ay), []);
  const nakit = ozetGuvenli(() => nakitOzet(D.nakitHarcamalar || [], ay), null);
  const kartHarcama = yuvarla(kart.reduce((a, k) => a + k.harcama - k.iade, 0));
  const cuzdanHarcama = nakit ? yuvarla(nakit.ayElden) : 0;   // kartla ödenen cüzdan kaydı kartta sayıldı
  return { gelir, kart, nakit, kartHarcama, cuzdanHarcama, harcama: yuvarla(kartHarcama + cuzdanHarcama),
    kartOdeme: yuvarla(kart.reduce((a, k) => a + k.odeme, 0)) };
}

function vOzet(v) {
  if (UI.ozetMod === 'yil') return vYilOzeti(v);
  const buAy = buAyKey();
  if (!UI.ozetAy || ayFarki(UI.ozetAy, buAy) < 0) UI.ozetAy = buAy;
  const ay = UI.ozetAy, onceki = ayKaydir(ay, -1);
  const [yy, mm] = ay.split('-').map(Number);
  const ayAdi = new Date(yy, mm - 1, 1).toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' });
  const suruyor = ay === buAy;
  const T = ozetToplam(ay), O = ozetGuvenli(() => ozetToplam(onceki), null);
  const net = yuvarla(T.gelir.toplam - T.harcama);
  const kiyas = (a, b, tersIyi) => {
    if (b == null || !(Math.abs(b) > 0.5)) return '';
    const y = (a - b) / Math.abs(b) * 100;
    if (Math.abs(y) < 0.5) return `<span class="muted">geçen ayla aynı</span>`;
    const iyi = tersIyi ? y < 0 : y > 0;
    return `<span class="${iyi ? 'pos' : 'neg'}">${y > 0 ? '↑' : '↓'} %${fmtNum(Math.abs(y), 0)}</span> <span class="muted">geçen aya göre</span>`;
  };

  head('Ay Özeti', `${ayAdi}${suruyor ? ' · ay sürüyor, bugüne kadar' : ''}`,
    `<div class="seg"><button class="on">Ay</button><button id="ozModYil">Yıl</button></div>
     <div class="seg"><button id="ozGeri" title="Önceki ay">‹</button><button class="on" style="min-width:120px">${esc(ayAdi)}</button><button id="ozIleri" ${suruyor ? 'disabled style="opacity:.35"' : ''} title="Sonraki ay">›</button></div>
     ${suruyor ? '' : '<button class="btn sm ghost" id="ozBuAy">Bu ay</button>'}`);

  const bolum = (baslik, sag, govde) => `<div class="card"><h3>${baslik}<span class="sp"></span>${sag ? `<span class="muted" style="font-weight:450">${sag}</span>` : ''}</h3>${govde}</div>`;
  const satir = (ad, tutar, ek, renk) => `<div class="oz-satir"><span class="oz-ad">${ad}</span>${ek ? `<span class="muted oz-ek">${ek}</span>` : ''}<b class="num ${renk || ''}">${tutar}</b></div>`;
  const yok = (m) => `<div class="muted" style="font-size:12px;padding:6px 0">${m}</div>`;

  // --- kart
  const kartHTML = !T.kart.length ? yok('Kredi kartı eklenmemiş.') : T.kart.map(k => {
    const e = k.ekstre;
    return `<div class="oz-kart">
      <div class="oz-kart-ad">${esc(k.c.name || 'Kredi Kartı')}</div>
      ${satir('Bu ay kartla harcadığın', money(k.harcama), k.taksitli.length ? `${k.taksitli.length} taksitli alışveriş` : '')}
      ${k.iade > 0.005 ? satir('İadeler', '−' + money(k.iade), '', 'pos') : ''}
      ${satir('Kart borcuna ödediğin', money(k.odeme), '', k.odeme > 0.005 ? 'pos' : '')}
      ${e ? `<div class="oz-ekstre">
        <div class="muted" style="font-size:11px;margin-bottom:6px">${fmtShort(e.kesim)} kesilen ekstre${e.kesildi ? '' : ' (henüz kesilmedi — tahmini)'} · son ödeme ${fmtShort(e.sonOdeme)}</div>
        <div class="oz-ekstre-grid">
          <div><span>Dönem borcu</span><b class="num">${money(Math.max(0, e.donem))}</b></div>
          <div><span>Asgari</span><b class="num">${money(e.asgari)}</b></div>
          <div><span>Ödenen</span><b class="num pos">${money(e.odenen)}</b></div>
          <div><span>Kalan</span><b class="num ${e.kalan > 0.005 ? 'neg' : 'pos'}">${e.kalan > 0.005 ? money(e.kalan) : 'kapandı'}</b></div>
        </div></div>` : ''}
      ${k.enBuyuk.length ? `<div class="oz-liste">${k.enBuyuk.map(r => `<div><span>${esc(kartKayitAd(r))}${kAdet(r) > 1 ? ` <i class="muted">· ${kAdet(r)} taksit</i>` : ''}</span><span class="muted">${fmtShort(r.at)}</span><b class="num">${money(kSay(r.tutar))}</b></div>`).join('')}</div>` : ''}
    </div>`;
  }).join('');

  // --- cüzdan
  const N = T.nakit;
  const nakitHTML = !N || (!N.ayListe.length) ? yok('Bu ay cüzdan hareketi yok.') : `
    ${satir('Cüzdana giren', money(N.ayGiren), '', 'pos')}
    ${satir('Elden harcadığın', money(N.ayElden), N.oncekiElden ? kiyas(N.ayElden, N.oncekiElden, true) : '')}
    ${N.ayKartla > 0.005 ? satir('Cüzdandan kartla ödediğin', money(N.ayKartla), 'kart bölümünde sayıldı') : ''}
    ${N.ayTransfer > 0.005 ? satir('Karta / birikime aktardığın', money(N.ayTransfer), 'harcama sayılmaz') : ''}
    ${N.kategorilerElden.length ? `<div class="oz-kategoriler">${N.kategorilerElden.slice(0, 6).map(([k, t]) => `
      <div class="oz-kat"><span>${esc(katEtiket(k))}</span><i style="width:${Math.max(4, t / N.kategorilerElden[0][1] * 100)}%"></i><b class="num">${money(t)}</b></div>`).join('')}</div>` : ''}`;

  // --- gelir
  const gelirHTML = !T.gelir.kalem.length ? yok(suruyor ? 'Bu ay henüz tahsil edilmiş gelir yok.' : 'Bu ay tahsil edilmiş gelir yok.') :
    `<div class="oz-liste">${T.gelir.kalem.slice(0, 8).map(k => `<div><span>${esc(k.ad)} <i class="muted">· ${k.nere}</i></span><span class="muted">${fmtShort(k.at)}</span><b class="num pos">${money(k.tutar)}</b></div>`).join('')}</div>
     ${T.gelir.kalem.length > 8 ? `<div class="muted" style="font-size:11px;margin-top:6px">+${T.gelir.kalem.length - 8} kalem daha</div>` : ''}`;

  // --- birikim
  const B = ozetGuvenli(() => ozetBirikim(ay), []);
  const birikimFark = B.filter(b => b.fark != null).reduce((a, b) => a + b.fark, 0);
  const birikimHTML = !B.length ? yok('Birikim eklenmemiş.') : `<div class="oz-liste">${B.map(b => `<div>
      <span>${esc(b.s.name || 'Birikim')}</span>
      <span class="${b.fark == null ? 'muted' : b.fark > 0.5 ? 'pos' : b.fark < -0.5 ? 'neg' : 'muted'}">${b.fark == null ? 'değişim bilinmiyor' : Math.abs(b.fark) < 0.5 ? 'değişmedi' : (b.fark > 0 ? '+' : '−') + money(Math.abs(b.fark))}</span>
      <b class="num">${money(b.tl)}</b></div>`).join('')}</div>`;

  // --- abonelik
  const A = ozetGuvenli(() => ozetAbonelik(), { l: [], toplam: 0 });
  const abonelikHTML = !A.l.length ? yok('Aktif abonelik yok.') : `<div class="oz-liste">${A.l.slice(0, 6).map(x => `<div><span>${esc(x.s.name || 'Abonelik')}</span><span class="muted">${x.s.cycle === 'yearly' ? 'yıllık' : x.s.cycle === 'quarterly' ? '3 aylık' : x.s.cycle === 'weekly' ? 'haftalık' : 'aylık'}</span><b class="num">${money(Math.round(x.aylik))}</b></div>`).join('')}</div>`;

  // --- fiyat
  const F = ozetGuvenli(() => ozetFiyat(ay), []);
  const fiyatHTML = !F.length ? yok('Bu ay takip edilen ürün yok.') : `<div class="oz-liste">${F.slice(0, 6).map(f => `<div>
      <span>${esc(ftAd(f.w))}${f.hedef ? ' <span class="tag green">🎯</span>' : ''}</span>
      <span class="${Math.abs(f.fark) < 0.009 ? 'muted' : f.fark < 0 ? 'pos' : 'neg'}">${Math.abs(f.fark) < 0.009 ? 'değişmedi' : (f.fark < 0 ? '↓ ' : '↑ ') + money(Math.abs(f.fark)) + ' · %' + fmtNum(Math.abs(f.yuzde), 1)}</span>
      <b class="num">${money(f.p1)}</b></div>`).join('')}</div>`;

  // --- görevler
  const G = ozetGuvenli(() => ozetGorev(ay), { biten: [], eklenen: 0, acik: 0, geciken: 0 });
  const gorevHTML = `<div class="oz-gorev-say">
      <div><b class="num pos">${G.biten.length}</b><span>tamamlandı</span></div>
      <div><b class="num">${G.eklenen}</b><span>eklendi</span></div>
      <div><b class="num">${G.acik}</b><span>açık</span></div>
      <div><b class="num ${G.geciken ? 'neg' : ''}">${G.geciken}</b><span>gecikmiş</span></div>
    </div>
    ${G.biten.length ? `<div class="oz-liste" style="margin-top:10px">${G.biten.slice(0, 5).map(t => `<div><span>✓ ${esc(t.title || '')}</span><span class="muted">${fmtShort(t.doneAt)}</span><b></b></div>`).join('')}</div>` : ''}`;

  v.innerHTML = `<div class="stack">
    <div class="grid g4">
      <div class="card stat green"><div class="lbl">Eline geçen</div><div class="val">${money(T.gelir.toplam)}</div><div class="hint">${O ? kiyas(T.gelir.toplam, O.gelir.toplam, false) || `${T.gelir.kalem.length} tahsilat` : ''}</div></div>
      <div class="card stat red"><div class="lbl">Harcadığın</div><div class="val">${money(T.harcama)}</div><div class="hint">kart ${money(T.kartHarcama)} · elden ${money(T.cuzdanHarcama)}${O ? '<br>' + kiyas(T.harcama, O.harcama, true) : ''}</div></div>
      <div class="card stat"><div class="lbl">Kart borcuna ödediğin</div><div class="val">${money(T.kartOdeme)}</div><div class="hint">${T.kart.length ? T.kart.length + ' kart' : 'kart yok'}</div></div>
      <div class="card stat ${net >= 0 ? 'green' : 'orange'}"><div class="lbl">Gelir − harcama</div><div class="val">${net < 0 ? '−' : ''}${money(Math.abs(net))}</div><div class="hint">${net >= 0 ? 'gelirin harcamayı karşıladı' : 'harcama geliri aştı'}${birikimFark && Math.abs(birikimFark) > 0.5 ? ` · birikim ${birikimFark > 0 ? '+' : '−'}${money(Math.abs(birikimFark))}` : ''}</div></div>
    </div>
    <div class="muted" style="font-size:11.5px;margin-top:-4px;line-height:1.6">Kart harcaması alışveriş tarihine göredir (taksitli alışverişin tamamı alındığı aya yazılır). Karta / birikime aktarılan para ve kart ödemeleri harcama sayılmaz.</div>
    ${ozetGuvenli(() => butceKarti(ay, false), '')}
    <div class="grid g2">
      ${bolum('Kredi kartı', '', kartHTML)}
      <div class="stack">
        ${bolum('Cüzdan', N ? `${N.ayListe.length} hareket` : '', nakitHTML)}
        ${bolum('Eline geçen', money(T.gelir.toplam), gelirHTML)}
      </div>
    </div>
    <div class="grid g3">
      ${bolum('Birikimler', birikimFark && Math.abs(birikimFark) > 0.5 ? `bu ay ${birikimFark > 0 ? '+' : '−'}${money(Math.abs(birikimFark))}` : '', birikimHTML)}
      ${bolum('Abonelikler', `aylık ${money(Math.round(A.toplam))}`, abonelikHTML)}
      ${bolum('Fiyat takibi', F.filter(f => f.fark < -0.009).length ? `${F.filter(f => f.fark < -0.009).length} üründe düşüş` : '', fiyatHTML)}
    </div>
    ${bolum('Görevler', '', gorevHTML)}
  </div>`;

  butceBagla(v);
  $('#ozModYil').onclick = () => { UI.ozetMod = 'yil'; UI.ozetYil = Number(ay.slice(0, 4)); render(); };
  $('#ozGeri').onclick = () => { UI.ozetAy = ayKaydir(ay, -1); render(); };
  const il = $('#ozIleri'); if (il && !suruyor) il.onclick = () => { UI.ozetAy = ayKaydir(ay, 1); render(); };
  const ba = $('#ozBuAy'); if (ba) ba.onclick = () => { UI.ozetAy = buAy; render(); };
}
