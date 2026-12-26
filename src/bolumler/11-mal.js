'use strict';
/* ============================================================
   MAL VARLIKLARI — araç, elektronik, takı, gayrimenkul…
   Güncel değer iki yoldan bulunur:
     elle → tahmini piyasa değerini sen girersin
     oto  → alış fiyatından yıllık değer kaybı oranıyla hesaplanır
   Birimi "Gram Altın" seçersen tutar gram cinsinden tutulur ve
   güncel altın kuruyla her gün kendiliğinden güncellenir.
   ============================================================ */
const MAL_KAT = {
  arac:        { ad: 'Araç',                 kayip: 12, ic: 'arac' },
  elektronik:  { ad: 'Telefon / Bilgisayar', kayip: 25, ic: 'elektronik' },
  esya:        { ad: 'Ev eşyası / Mobilya',  kayip: 15, ic: 'esya' },
  ekipman:     { ad: 'İş ekipmanı',          kayip: 20, ic: 'ekipman' },
  taki:        { ad: 'Altın / Takı',         kayip: 0,  ic: 'taki' },
  gayrimenkul: { ad: 'Gayrimenkul',          kayip: 0,  ic: 'ev' },
  koleksiyon:  { ad: 'Koleksiyon / Sanat',   kayip: 0,  ic: 'koleksiyon' },
  diger:       { ad: 'Diğer',                kayip: 10, ic: 'diger' }
};

function malYil(iso) {
  const d = parseD(iso);
  if (!d) return 0;
  return Math.max(0, (today0() - d) / (365.25 * DAY));
}

function malNormal(m) {
  const kat = MAL_KAT[m.kategori] || MAL_KAT.diger;
  const adet = Math.max(1, Math.round(Number(m.adet) || 1));
  const cur = m.currency || 'TRY';
  const alisBirim = Math.max(0, Number(m.alisFiyati) || 0);
  const yil = malYil(m.alisTarihi);
  const otoMu = m.degerTipi === 'oto';
  const oran = (m.kayipOran != null && m.kayipOran !== '') ? Math.max(0, Number(m.kayipOran)) : kat.kayip;

  let guncelBirim;
  if (otoMu) {
    guncelBirim = alisBirim * Math.pow(1 - Math.min(99, oran) / 100, yil);
  } else if (m.guncelDeger != null && m.guncelDeger !== '') {
    guncelBirim = Math.max(0, Number(m.guncelDeger) || 0);
  } else {
    guncelBirim = alisBirim;   // değer girilmediyse alış fiyatı varsayılır
  }

  const alis = alisBirim * adet;
  const guncel = guncelBirim * adet;
  const alisTRY = toTRY(alis, cur);
  const guncelTRY = toTRY(guncel, cur);
  /* Gram altın kaleminde alış ve güncel gram sayısı aynıdır; değişim
     kurdan gelir, bu yüzden TL karşılığı üzerinden ölçülür. */
  const kurdan = cur === 'GOLD' || cur !== 'TRY';
  const fark = (guncelTRY != null && alisTRY != null) ? guncelTRY - alisTRY : null;
  const yuzde = (fark != null && alisTRY) ? (fark / alisTRY) * 100 : null;

  return {
    ...m, kat, adet, cur, alisBirim, guncelBirim, alis, guncel,
    alisTRY: alisTRY == null ? 0 : alisTRY,
    guncelTRY: guncelTRY == null ? 0 : guncelTRY,
    kurYok: guncelTRY == null, yil, otoMu, oran, kurdan, fark, yuzde,
    yillikKayip: otoMu ? alisBirim * adet - guncel : null
  };
}

function malOzet() {
  const hepsi = (D.assets || []).map(malNormal);
  const toplam = hepsi.reduce((a, m) => a + m.guncelTRY, 0);
  const alisToplam = hepsi.reduce((a, m) => a + m.alisTRY, 0);
  const kategori = {};
  for (const m of hepsi) {
    const k = m.kategori || 'diger';
    kategori[k] = (kategori[k] || 0) + m.guncelTRY;
  }
  return {
    hepsi, toplam, alisToplam,
    fark: toplam - alisToplam,
    yuzde: alisToplam ? ((toplam - alisToplam) / alisToplam) * 100 : null,
    kategori, kurYok: hepsi.some(m => m.kurYok)
  };
}

async function editMal(m) {
  const isNew = !m;
  const onizleme = (v) => {
    const n = malNormal({ kategori: v.kategori, adet: v.adet, currency: v.currency,
      alisFiyati: v.alisFiyati, alisTarihi: v.alisTarihi, degerTipi: v.degerTipi,
      guncelDeger: v.guncelDeger, kayipOran: v.kayipOran });
    if (!n.alis && !n.guncel) return '<div class="ml-bos">Alış fiyatını ya da tahmini değeri gir, hesabı burada göstereyim.</div>';
    const satir = (a, b, renk) => `<div class="ml-satir"><span>${a}</span><b class="num"${renk ? ` style="color:${renk}"` : ''}>${b}</b></div>`;
    const grm = n.cur === 'GOLD';
    return `
      <div class="ml-baslik">Tahmini değer</div>
      ${satir('Alış', money(n.alis, n.cur) + (n.adet > 1 ? ` (${n.adet} adet)` : ''))}
      ${n.alisTarihi ? satir('Yaş', n.yil < 1 ? Math.round(n.yil * 12) + ' ay' : fmtNum(n.yil, 1) + ' yıl') : ''}
      ${n.otoMu ? satir(`Yıllık değer kaybı %${fmtNum(n.oran, 0)}`, '−' + money(n.yillikKayip, n.cur), 'var(--orange)') : ''}
      ${satir('Güncel tahmini değer', money(n.guncel, n.cur), 'var(--accent-2)')}
      ${n.cur !== 'TRY' ? satir('₺ karşılığı', n.kurYok ? 'kur bekleniyor' : money(n.guncelTRY)) : ''}
      ${n.fark != null ? satir(n.fark >= 0 ? 'Değer kazancı' : 'Değer kaybı',
        `${n.fark >= 0 ? '+' : '−'}${money(Math.abs(n.fark))}${n.yuzde != null ? ` · %${fmtNum(Math.abs(n.yuzde), 1)}` : ''}`,
        n.fark >= 0 ? 'var(--green)' : 'var(--red)') : ''}
      ${grm ? '<div class="ml-not">Gram altın olarak tutuluyor; ₺ değeri her gün güncel altın kuruyla kendiliğinden değişir.</div>' : ''}`;
  };

  const r = await modal({
    title: isNew ? 'Mal Varlığı Ekle' : 'Düzenle',
    wide: true,
    desc: 'Aracın, telefonun, takın, eşyan… Güncel değeri <b class="hl">kendin girebilir</b> ya da <b class="hl">yıllık değer kaybı oranıyla</b> hesaplatabilirsin. Altın/döviz cinsinden tuttuğun şeylerde birimi değiştir — ₺ karşılığı güncel kurla kendiliğinden hesaplanır.',
    fields: [
      { type: 'group', cols: 2, items: [
        { k: 'ad', label: 'Ne', v: m?.ad, ph: 'Honda Civic, iPhone 15, bilezik…' },
        { k: 'kategori', label: 'Kategori', type: 'select', v: m?.kategori || 'elektronik',
          opts: Object.entries(MAL_KAT).map(([k, x]) => [k, `${x.ad}${x.kayip ? ` · yılda %${x.kayip} değer kaybı` : ''}`]) }
      ] },
      { type: 'group', cols: 3, items: [
        { k: 'alisFiyati', label: 'Alış fiyatı (adet başına)', type: 'money', v: m?.alisFiyati, ph: '450.000' },
        { k: 'currency', label: 'Birim', type: 'select', v: m?.currency || 'TRY',
          opts: Object.entries(CUR_NAME).map(([k, n]) => [k, n]) },
        { k: 'adet', label: 'Adet', type: 'number', v: m?.adet ?? 1, ph: '1' }
      ] },
      { type: 'group', cols: 3, items: [
        { k: 'alisTarihi', label: 'Alış tarihi', type: 'date', v: m?.alisTarihi },
        { k: 'degerTipi', label: 'Güncel değer nasıl bulunsun', type: 'select', v: m?.degerTipi || 'elle',
          opts: [['elle', 'Tahmini değeri kendim gireceğim'], ['oto', 'Yıllık değer kaybı oranıyla hesapla']] },
        { k: 'kayipOran', label: 'Yıllık değer kaybı (boş = kategori oranı)', type: 'percent', v: m?.kayipOran, ph: 'oto' }
      ] },
      { k: 'guncelDeger', label: 'Tahmini güncel değer (adet başına)', type: 'money', v: m?.guncelDeger, ph: 'piyasada ne eder' },
      { k: 'not', label: 'Not', type: 'textarea', v: m?.not, ph: 'Model yılı, km, durumu, nerede duruyor…' }
    ],
    live: onizleme,
    onSubmit: (v) => {
      if (!v.ad) { toast('İsim gerekli', 'err'); return false; }
      if (v.degerTipi === 'oto' && !v.alisFiyati) { toast('Oranla hesaplamak için alış fiyatı gerekli', 'err'); return false; }
      if (v.degerTipi === 'elle' && !v.guncelDeger && !v.alisFiyati) { toast('Tahmini değer ya da alış fiyatı gerekli', 'err'); return false; }
    }
  });
  if (!r) return;
  D.assets = D.assets || [];
  if (isNew) D.assets.push({ id: uid(), ...r, createdAt: Date.now() });
  else Object.assign(m, r);
  touch();
  const n = malNormal(isNew ? D.assets[D.assets.length - 1] : m);
  toast(`${esc(n.ad)} · tahmini ${money(n.guncelTRY)}`, 'ok');
}

function malSatiri(n) {
  const arttiMi = n.fark != null && n.fark >= 0;
  return `<div class="item mal">
    <div class="mal-ikon">${IC[n.kat.ic] || IC.diger}</div>
    <div class="body">
      <div class="t">${esc(n.ad || '—')}
        <span class="tag">${esc(n.kat.ad)}</span>
        ${n.adet > 1 ? `<span class="tag blue">${n.adet} adet</span>` : ''}
        ${n.otoMu ? `<span class="tag orange">yılda %${fmtNum(n.oran, 0)} kayıp</span>` : ''}
        ${n.cur === 'GOLD' ? '<span class="tag yellow">gram altın</span>' : n.cur !== 'TRY' ? `<span class="tag teal">${esc(n.cur)}</span>` : ''}</div>
      <div class="m">
        ${n.alis ? `<span>alış ${money(n.alis, n.cur)}${n.alisTarihi ? ' · ' + (parseD(n.alisTarihi)?.getFullYear() === today0().getFullYear() ? fmtShort(n.alisTarihi) : ayEtiketi(ayAnahtar(n.alisTarihi))) : ''}</span>` : ''}
        ${n.alisTarihi ? `<span>${n.yil < 1 ? Math.round(n.yil * 12) + ' aylık' : fmtNum(n.yil, 1) + ' yıllık'}</span>` : ''}
        ${n.cur !== 'TRY' ? `<span>${n.kurYok ? 'kur bekleniyor' : '≈ ' + money(n.guncelTRY)}</span>` : ''}
        ${n.fark != null && Math.abs(n.fark) > 0.5 ? `<span class="${arttiMi ? 'pos' : 'neg'}">${arttiMi ? '+' : '−'}${money(Math.abs(n.fark))}${n.yuzde != null ? ` · %${fmtNum(Math.abs(n.yuzde), 1)}` : ''}</span>` : ''}
      </div>
      ${n.not ? `<div class="note">${esc(n.not)}</div>` : ''}
    </div>
    <div style="text-align:right;flex:0 0 auto">
      <div class="num" style="font-size:17px;font-weight:650">${money(n.guncel, n.cur)}</div>
      <div class="muted" style="font-size:10.5px">tahmini değer</div>
    </div>
    <div class="acts" style="margin-left:8px">
      <button class="btn sm ghost" data-medit="${n.id}">Düzenle</button>
      <button class="btn sm ghost" data-mdel="${n.id}" style="color:#ff8d85">Sil</button>
    </div>
  </div>`;
}

function vMal(v) {
  const o = malOzet();
  const q = (UI.malQ || '').toLocaleLowerCase('tr');
  const liste = q ? o.hepsi.filter(m => (m.ad || '').toLocaleLowerCase('tr').includes(q)
    || (m.kat.ad || '').toLocaleLowerCase('tr').includes(q)
    || (m.not || '').toLocaleLowerCase('tr').includes(q)) : o.hepsi;
  const sirali = liste.slice().sort((a, b) => b.guncelTRY - a.guncelTRY);
  const katSirali = Object.entries(o.kategori).sort((a, b) => b[1] - a[1]);
  const enBuyuk = Math.max(1, ...katSirali.map(k => k[1]));

  head('Mal Varlıkları', o.hepsi.length
      ? `${o.hepsi.length} kalem · tahmini toplam ${money(o.toplam)}`
      : 'Araç, elektronik, takı, eşya — ne varsa buraya',
    `<button class="btn primary sm" id="add">+ Mal Varlığı Ekle</button>`);

  v.innerHTML = `<div class="stack">
    <div class="grid g4">
      <div class="card stat green"><div class="lbl">Tahmini Toplam Değer</div><div class="val">${money(o.toplam)}</div>
        <div class="hint">${o.hepsi.length} kalem${o.kurYok ? ' · kur bekleniyor' : ''}</div></div>
      <div class="card stat"><div class="lbl">Alış Toplamı</div><div class="val">${money(o.alisToplam)}</div>
        <div class="hint">ödediğin tutar</div></div>
      <div class="card stat ${o.fark >= 0 ? 'green' : 'red'}"><div class="lbl">${o.fark >= 0 ? 'Değer Kazancı' : 'Değer Kaybı'}</div>
        <div class="val">${o.fark >= 0 ? '+' : '−'}${money(Math.abs(o.fark))}</div>
        <div class="hint">${o.yuzde != null ? `alışa göre %${fmtNum(Math.abs(o.yuzde), 1)}` : 'alış bilgisi yok'}</div></div>
      <div class="card stat purple"><div class="lbl">En Değerli Kalem</div>
        <div class="val">${sirali.length ? money(sirali[0].guncelTRY) : '—'}</div>
        <div class="hint">${sirali.length ? esc(sirali[0].ad) : 'kalem yok'}</div></div>
    </div>

    ${katSirali.length > 1 ? `
    <div class="card">
      <h3>Kategoriye Göre Dağılım</h3>
      ${katSirali.map(([k, tutar]) => {
        const kat = MAL_KAT[k] || MAL_KAT.diger;
        const pay = o.toplam ? (tutar / o.toplam) * 100 : 0;
        return `<div class="mal-kat">
          <div class="mal-kat-ust"><span>${esc(kat.ad)}</span>
            <span class="num"><b>${money(tutar)}</b> <span class="muted">%${fmtNum(pay, 1)}</span></span></div>
          <div class="bar" style="height:8px"><i style="width:${(tutar / enBuyuk) * 100}%"></i></div>
        </div>`;
      }).join('')}
    </div>` : ''}

    <div class="card">
      <h3>Kalemler<span class="sp"></span>
        <input id="q" placeholder="Ara…" value="${esc(UI.malQ || '')}" style="max-width:220px"></h3>
      ${sirali.length ? sirali.map(malSatiri).join('')
        : o.hepsi.length ? empty('◆', 'Aramaya uyan kalem yok.')
        : empty('◆', 'Araban, telefonun, bilgisayarın, takıların…<br>Ekle; tahmini değerlerini ve net varlığa katkısını göreyim.')}
    </div>

    ${o.hepsi.some(m => m.otoMu) ? `<div class="muted" style="font-size:11px;line-height:1.6;padding:0 2px">
      Oranla hesaplanan değerler <b>kaba tahmindir</b> — gerçek piyasa fiyatı modele, duruma ve talebe göre değişir.
      Önemli kalemlerde güncel değeri elle girmen daha doğru olur.</div>` : ''}
  </div>`;

  $('#add').onclick = () => editMal();
  wireSearch('q', 'malQ');
  $$('[data-medit]', v).forEach(el => el.onclick = () => editMal((D.assets || []).find(x => x.id === el.dataset.medit)));
  $$('[data-mdel]', v).forEach(el => el.onclick = async () => {
    const m = (D.assets || []).find(x => x.id === el.dataset.mdel);
    if (await confirmDel(`"${m.ad}" silinecek.`)) { D.assets = D.assets.filter(x => x.id !== m.id); touch(); toast('Silindi'); }
  });
}
