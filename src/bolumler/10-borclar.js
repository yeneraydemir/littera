'use strict';
/* ============================================================
   BORÇ & ALACAK — kayıt, kısmi tahsilat ve yönlendirme
   Tahsilat/ödeme bir "hareket"tir. Hareket istenirse otomatik olarak:
     alacak → kredi kartına ödeme (dönem borcuna ya da sadece karta) · birikime ekleme
     borç   → birikimden düşme · kredi kartıyla ödendiyse kesim sonrası harcama
   Her hareket bağlarını (kart ödemesi, harcama kalemi, birikim farkı) saklar;
   düzenlemek ya da silmek bunları da aynen geri alır.
   ============================================================ */
function hedefCoz(hedef) {
  const [tur, id, alt] = String(hedef || 'yok').split(':');
  if (tur === 'birikim') return { tur, id, b: (D.savings || []).find(z => z.id === id) || null };
  if (tur === 'kart') return { tur, id, alt: alt || 'donem', c: (D.cards || []).find(z => z.id === id) || null };
  return { tur: 'yok' };
}
function borcHedefSecenekleri(yon, cur) {
  const sav = (D.savings || []).filter(z => (z.currency || 'TRY') === (cur || 'TRY'));
  const kartlar = D.cards || [];
  if (yon === 'borc') return [['yok', 'Sadece kaydet — hiçbir hesaptan düşme']]
    .concat(sav.map(z => [`birikim:${z.id}`, `${z.name} birikiminden ödedim — düş`]))
    .concat(kartlar.map(c => [`kart:${c.id}:harcama`, `${c.name} ile ödedim — kart harcaması olarak ekle`]));
  return [['yok', 'Sadece kaydet — hiçbir hesaba ekleme']]
    .concat(kartlar.map(c => [`kart:${c.id}:donem`, `${c.name} borcuna yatır — dönem borcundan düşsün`]))
    .concat(kartlar.map(c => [`kart:${c.id}:karta`, `${c.name}'a yatır — ekstreye sayılmasın`]))
    .concat(sav.map(z => [`birikim:${z.id}`, `${z.name} birikimine ekle`]));
}
function borcHedefEtiket(hedef) {
  const h = hedefCoz(hedef);
  if (h.tur === 'birikim') return h.b ? h.b.name : 'silinmiş birikim';
  if (h.tur === 'kart') return (h.c ? h.c.name : 'silinmiş kart') + (h.alt === 'karta' ? ' · sadece karta' : h.alt === 'harcama' ? ' · kart harcaması' : ' · dönem borcu');
  return '';
}

/* Hareketi uygular; bağları h.bag'e yazar. Kur çevrimi: kart her zaman ₺ ile çalışır. */
function borcHareketUygula(b, v, eski = {}) {
  const n0 = borcNormal(b);
  const tutar = yuvarla(Math.max(0, Number(v.tutar) || 0));
  const at = zamanBirlestir(v.tarih, v.saat, eski.at);
  const h = { id: eski.id || uid(), at, tutar, not: v.not || '', hedef: v.hedef || 'yok',
              kalanHedef: v.kalanHedef || 'yok', bag: {} };
  if (eski.eski) h.eski = true;
  const kur = toTRY(1, n0.currency);
  const kisi = b.kisi || (n0.alacakMi ? 'Alacak' : 'Borç');
  const hd = hedefCoz(h.hedef);

  if (n0.alacakMi) {
    let kartaGiden = 0;
    if (hd.tur === 'kart' && hd.c && kur != null) {
      const istenen = v.kartTutar == null || v.kartTutar === '' ? tutar : Math.min(tutar, Math.max(0, Number(v.kartTutar) || 0));
      kartaGiden = yuvarla(istenen);
      if (kartaGiden > 0) {
        const tl = yuvarla(kartaGiden * kur);
        // tahsil edilen para karta yüklenir — kart bakiyesi artar, banka rakamları değişmez
        const kayit = kartYuklemeEkle(hd.c, { tutar: tl, at: at || Date.now(), not: h.not || `${kisi} tahsilatı`,
          kaynak: { tur: 'alacak', borcId: b.id, hareketId: h.id, kisi } });
        Object.assign(h.bag, { kartId: hd.c.id, kartYuklemeId: kayit.id, kartTutar: tl, kartaGidenOrijinal: kartaGiden });
      }
      const artan = yuvarla(tutar - kartaGiden);
      const kh = hedefCoz(h.kalanHedef);
      if (artan > 0 && kh.tur === 'birikim' && kh.b) {
        Object.assign(h.bag, { birikimId: kh.b.id, birikimDelta: birikimOynat(kh.b, artan) });
      }
    } else if (hd.tur === 'birikim' && hd.b) {
      Object.assign(h.bag, { birikimId: hd.b.id, birikimDelta: birikimOynat(hd.b, tutar) });
    }
  } else {
    if (hd.tur === 'birikim' && hd.b) {
      Object.assign(h.bag, { birikimId: hd.b.id, birikimDelta: birikimOynat(hd.b, -tutar) });   // eksiye inmez
    } else if (hd.tur === 'kart' && hd.c && kur != null) {
      const k = kartHarcamaEkle(hd.c, { tutar: yuvarla(tutar * kur), at, baslik: `${kisi} — borç ödemesi`, kategori: 'diger', not: h.not,
        kaynak: { tur: 'borc', borcId: b.id, hareketId: h.id, kisi } });
      Object.assign(h.bag, { kartId: hd.c.id, kartHarcamaId: k.id, kartTutar: k.tutar });
    }
  }
  b.hareketler = b.hareketler || [];
  b.hareketler.push(h);
  return h;
}

/* Hareketin bütün etkilerini geri alır ve listeden çıkarır */
function borcHareketGeriAl(b, h) {
  const bag = h.bag || {};
  const c = bag.kartId ? (D.cards || []).find(z => z.id === bag.kartId) : null;
  if (c && bag.kartYuklemeId) {
    if (kartKayitBul(c, bag.kartYuklemeId)) kartKayitSil(c, bag.kartYuklemeId);
    else kartEskiYuklemeGeriAl(c, Number(bag.kartTutar) || 0);      // geçişten önceki yükleme
  }
  if (c && bag.kartHarcamaId) kartHarcamaSil(c, bag.kartHarcamaId);
  if (bag.birikimId && bag.birikimDelta) birikimOynat((D.savings || []).find(z => z.id === bag.birikimId), -bag.birikimDelta);
  b.hareketler = (b.hareketler || []).filter(z => z.id !== h.id);
}

async function borcHareketDuzenle(b, h) {
  if (!b) return;
  const isNew = !h;
  const n = borcNormal(b);
  const alacak = n.alacakMi;
  const cur = n.currency;
  // düzenlerken bu hareket hesaba katılmadan kalan
  const kalanOnce = isNew ? n.kalanTutar : n.kalanTutar + (Number(h.tutar) || 0);
  const varsayilanTutar = isNew ? yuvarla(n.buAyKalan > 0.005 ? n.buAyKalan : (n.siradakiKalan || n.kalanTutar)) : h.tutar;
  const hedef0 = isNew ? (b.varsayilanHedef || 'yok') : (h.hedef || 'yok');
  const kalanHedef0 = isNew ? (b.varsayilanKalanHedef || 'yok') : (h.kalanHedef || 'yok');
  const hedefOpts = borcHedefSecenekleri(b.yon, cur);
  const kalanOpts = [['yok', 'Hiçbir yere — sadece kaydet']].concat((D.savings || []).filter(z => (z.currency || 'TRY') === cur).map(z => [`birikim:${z.id}`, `${z.name} birikimine ekle`]));
  const kur = toTRY(1, cur);

  const onizleme = (v) => {
    const tutar = Math.max(0, Number(v.tutar) || 0);
    if (!tutar) return `<div class="ml-bos">${alacak ? 'Aldığın' : 'Ödediğin'} tutarı gir; kalanı ve nereye gideceğini burada göstereyim.</div>`;
    const sat = (a, z, renk) => `<div class="ml-satir"><span>${a}</span><b class="num"${renk ? ` style="color:${renk}"` : ''}>${z}</b></div>`;
    const kalanSonra = kalanOnce - tutar;
    let html = `<div class="ml-baslik">${esc(b.kisi || '')} · ${alacak ? 'alacak' : 'borç'}</div>
      ${sat('Toplam', money(n.toplam, cur))}
      ${sat(alacak ? 'Bu tahsilattan önce kalan' : 'Bu ödemeden önce kalan', money(kalanOnce, cur))}
      ${sat(alacak ? 'Tahsilat' : 'Ödeme', money(tutar, cur), 'var(--accent-2)')}
      ${sat('Sonra kalan', kalanSonra > 0.005 ? money(kalanSonra, cur) : 'kapanıyor ✓', kalanSonra > 0.005 ? 'var(--orange)' : 'var(--green)')}
      ${kalanSonra < -0.005 ? `<div class="ml-not">Toplamı ${money(-kalanSonra, cur)} aşıyor — fazlası "fazla ${alacak ? 'tahsilat' : 'ödeme'}" olarak görünür.</div>` : ''}
      <div class="ml-ayirac"></div>`;
    const hd = hedefCoz(v.hedef);
    if (hd.tur === 'kart' && hd.c) {
      if (kur == null) return html + '<div class="ml-not neg">Bu birimin kuru henüz alınamadı; karta yönlendirme için ₺ karşılığı hesaplanamıyor.</div>';
      if (alacak) {
        const kartaGiden = v.kartTutar == null || v.kartTutar === '' ? tutar : Math.min(tutar, Math.max(0, Number(v.kartTutar) || 0));
        const tl = kartaGiden * kur;
        const kx = cardCalc(hd.c);
        const geri = (!isNew && h.bag && h.bag.kartYuklemeId && h.bag.kartId === hd.c.id) ? (Number(h.bag.kartTutar) || 0) : 0;
        const bakiyeOnce = Math.max(0, kx.kartBakiye - geri);
        const bakiyeSonra = bakiyeOnce + tl;
        html += `<div class="ml-baslik">${esc(hd.c.name)} · karta yükleme</div>
          ${sat('Karta giden', money(tl) + (cur !== 'TRY' ? ` (${money(kartaGiden, cur)})` : ''), 'var(--accent-2)')}
          ${sat('Kart bakiyesi', `${money(bakiyeOnce)} → ${money(bakiyeSonra)}`, 'var(--green)')}
          ${sat('Net borç', `${borcMoney(Math.max(0, kx.toplamBanka - bakiyeOnce))} → ${borcMoney(Math.max(0, kx.toplamBanka - bakiyeSonra))}`, 'var(--accent-2)')}
          <div class="ml-not">Para kartta yüklü bakiye olarak durur; borca uygulamak için kartta <b>Borca uygula</b>.</div>`;
        const artan = tutar - kartaGiden;
        if (artan > 0.005) {
          const kh = hedefCoz(v.kalanHedef);
          html += sat('Karta gitmeyen kısım', money(artan, cur) + (kh.tur === 'birikim' && kh.b ? ` → ${esc(kh.b.name)}` : ' · sadece kayıt'));
        }
      } else {
        const x = cardCalc(hd.c);
        html += `<div class="ml-baslik">${esc(hd.c.name)} · kart harcaması</div>
          ${sat('Güncel borç', `${money(x.guncelBorc)} → ${money(x.guncelBorc + tutar * kur)}`, 'var(--accent-2)')}
          ${sat('Kullanılabilir limit', `${money(x.kullanilabilir)} → ${money(Math.max(0, x.kullanilabilir - tutar * kur))}`)}`;
      }
    } else if (hd.tur === 'birikim' && hd.b) {
      const m = Number(hd.b.amount) || 0;
      const son = alacak ? m + tutar : Math.max(0, m - tutar);
      html += sat(esc(hd.b.name), `${money(m, cur)} → ${money(son, cur)}`, alacak ? 'var(--green)' : 'var(--orange)');
      if (!alacak && tutar > m) html += `<div class="ml-not neg">${esc(hd.b.name)} yetmiyor: yalnızca ${money(m, cur)} düşülüp 0'a inecek.</div>`;
    } else {
      html += `<div class="ml-not">Sadece kayıt: hiçbir birikim ya da kart etkilenmez.</div>`;
    }
    return html;
  };

  const fields = [
    { type: 'group', cols: 3, items: [
      { k: 'tutar', label: alacak ? 'Aldığın tutar' : 'Ödediğin tutar', type: 'money', sim: CUR[cur] || '₺', v: varsayilanTutar, ph: fmtNum(n.kalanTutar, 0) },
      { k: 'tarih', label: 'Tarih', type: 'date', v: toISO(new Date(h?.at || Date.now())) },
      { k: 'saat', label: 'Saat', type: 'time', v: saatISO(h?.at || Date.now()) }
    ] },
    { k: 'hedef', label: alacak ? 'Para nereye gitti' : 'Nereden ödedin', type: 'select', v: hedef0, opts: hedefOpts }
  ];
  if (alacak) fields.push({ type: 'group', cols: 2, items: [
    { k: 'kartTutar', label: 'Karta giden kısım (kart seçtiysen · boş = hepsi)', type: 'money', sim: CUR[cur] || '₺', v: !isNew && h.bag && h.bag.kartaGidenOrijinal != null && h.bag.kartaGidenOrijinal !== h.tutar ? h.bag.kartaGidenOrijinal : null, ph: 'hepsi' },
    { k: 'kalanHedef', label: 'Karta gitmeyen kısım', type: 'select', v: kalanHedef0, opts: kalanOpts }
  ] });
  fields.push({ k: 'not', label: 'Not', v: h?.not || '', ph: 'Havale, elden, IBAN…' });
  fields.push({ k: 'varsayilan', label: `${b.kisi || 'Bu kayıt'} için sonraki ${alacak ? 'tahsilatlar' : 'ödemeler'} de böyle yönlendirilsin`, type: 'checkbox', v: isNew && (b.varsayilanHedef || 'yok') !== 'yok' });

  const r = await modal({
    title: isNew ? (alacak ? `${b.kisi || 'Alacak'} · Tahsilat` : `${b.kisi || 'Borç'} · Ödeme`) : 'Hareketi Düzenle',
    wide: true,
    desc: alacak
      ? `Parça parça tahsil edebilirsin — <b class="hl">30.000'in 15.000'ini aldım</b> gibi. İstersen para otomatik olarak kredi kartına ödeme ya da birikim olarak işlenir.${!isNew ? ' Kaydedince eski hareketin etkileri geri alınıp yenisi uygulanır.' : ''}`
      : `Parça parça ödeyebilirsin. İstersen tutar bir birikimden düşülür ya da kartla ödediysen kart harcaması olarak eklenir.${!isNew ? ' Kaydedince eski hareketin etkileri geri alınıp yenisi uygulanır.' : ''}`,
    fields, live: onizleme, submit: isNew ? (alacak ? 'Tahsilatı İşle' : 'Ödemeyi İşle') : 'Kaydet',
    onSubmit: (v) => {
      if (!v.tutar || v.tutar <= 0) { toast('Tutar gerekli', 'err'); return false; }
      const hd = hedefCoz(v.hedef);
      if (hd.tur === 'kart' && kur == null) { toast('Kur alınamadığı için karta yönlendirilemiyor', 'err'); return false; }
      if (!alacak && hd.tur === 'kart' && hd.c) {
        const a = kartLimitAsimi(hd.c, [{ tur: 'harcama', tutar: yuvarla(v.tutar * kur), adet: 1 }], !isNew && h.bag && h.bag.kartId === hd.c.id ? h.bag.kartHarcamaId : null);
        if (a) { toast(kartLimitMesaj(a), 'err'); return false; }
      }
    }
  });
  if (!r) return;
  if (!isNew) borcHareketGeriAl(b, h);
  const yeni = borcHareketUygula(b, r, isNew ? {} : { id: h.id, at: h.at, eski: h.eski });
  if (r.varsayilan) { b.varsayilanHedef = r.hedef; b.varsayilanKalanHedef = r.kalanHedef || 'yok'; }
  touch();
  const y = borcNormal(b);
  const nereye = borcHedefEtiket(yeni.hedef);
  toast(`${money(yeni.tutar, cur)} ${alacak ? 'tahsil edildi' : 'ödendi'}${nereye ? ' → ' + nereye : ''} · ${y.bitti ? 'kapandı ✓' : 'kalan ' + money(y.kalanTutar, cur)}`, 'ok');
}

async function editBorc(b) {
  const isNew = !b;
  const n = b ? borcNormal(b) : null;
  const giris0 = b ? (b.giris || (Number(b.adet) > 1 ? 'aylik' : 'toplam')) : 'toplam';
  const tutar0 = b ? (giris0 === 'toplam' ? (b.toplamTutar != null ? b.toplamTutar : n.toplam) : b.aylik) : null;
  const r = await modal({
    title: isNew ? 'Borç / Alacak Ekle' : 'Borç / Alacak Düzenle',
    desc: `“Ahmet'ten 30.000₺ alacağım”, “3 ay boyunca 500₺ alacağım”, “6 ay boyunca 1.200₺ ödeyeceğim” gibi. Tutarı <b class="hl">toplam</b> ya da <b class="hl">aylık</b> gir. Tahsilat ve ödemeleri kayıt açıldıktan sonra <b class="hl">parça parça</b> işlersin; istersen otomatik olarak karta ya da birikime gider.${!isNew ? ` <br>Şimdiye kadar ${n.alacakMi ? 'tahsil edilen' : 'ödenen'}: <b class="hl">${money(n.tahsil, n.currency)}</b> — hareketlerden düzenlenir.` : ''}`,
    wide: true,
    fields: [
      { type: 'group', cols: 2, items: [
        { k: 'yon', label: 'Yön', type: 'select', v: b?.yon || 'alacak', opts: [['alacak', '↘ Alacağım — bana ödenecek'], ['borc', '↗ Borcum — ben ödeyeceğim']] },
        { k: 'kisi', label: 'Kişi / Kurum', v: b?.kisi, ph: 'Ahmet, kuzenim, X firması…' }
      ] },
      { type: 'group', cols: 4, items: [
        { k: 'giris', label: 'Tutar nasıl', type: 'select', v: giris0, opts: [['toplam', 'Toplam tutar'], ['aylik', 'Aylık taksit']] },
        { k: 'tutar', label: 'Tutar', type: 'money', sim: '', v: tutar0, ph: '30.000' },
        { k: 'currency', label: 'Birim', type: 'select', v: b?.currency || 'TRY', opts: Object.entries(CUR_NAME).filter(([k]) => k !== 'GOLD').map(([k, x]) => [k, x]) },
        { k: 'adet', label: 'Kaç ayda', type: 'number', v: b?.adet ?? 1, ph: '1' }
      ] },
      { type: 'group', cols: 2, items: [
        { k: 'baslangic', label: 'İlk ödeme / vade tarihi', type: 'date', v: b?.baslangic || toISO(today0()) },
        isNew ? { k: 'baslangicTahsil', label: 'Şimdiye kadar alınan / ödenen', type: 'money', sim: '', v: null, ph: '0' }
              : { k: 'varsayilanHedef', label: 'Tahsilat / ödemeler otomatik nereye', type: 'select', v: b.varsayilanHedef || 'yok', opts: borcHedefSecenekleri(b.yon, b.currency || 'TRY') }
      ] },
      { k: 'note', label: 'Not', type: 'textarea', v: b?.note, ph: 'Neyin karşılığı, hangi hesaptan, koşullar…' }
    ],
    live: (v) => {
      const adet = Math.max(1, Math.round(Number(v.adet) || 1));
      const t = Number(v.tutar) || 0;
      if (!t) return '';
      const toplam = v.giris === 'toplam' ? t : t * adet, aylik = toplam / adet;
      const cur = v.currency || 'TRY';
      const onceki = isNew ? (Number(v.baslangicTahsil) || 0) : n.tahsil;
      return `<div class="ml-satir"><span>Toplam</span><b class="num">${money(toplam, cur)}</b></div>
        ${adet > 1 ? `<div class="ml-satir"><span>Aylık</span><b class="num">${money(aylik, cur)} × ${adet} ay</b></div>` : ''}
        ${onceki ? `<div class="ml-satir"><span>${v.yon === 'borc' ? 'Ödenen' : 'Tahsil edilen'}</span><b class="num">${money(onceki, cur)}</b></div>` : ''}
        <div class="ml-satir"><span>Kalan</span><b class="num" style="color:var(--orange)">${money(Math.max(0, toplam - onceki), cur)}</b></div>`;
    },
    onSubmit: (v) => {
      if (!v.kisi) { toast('Kişi / kurum adı gerekli', 'err'); return false; }
      if (!v.tutar || v.tutar <= 0) { toast('Tutar gerekli', 'err'); return false; }
      if (!v.adet || v.adet < 1) { toast('Ay sayısı en az 1 olmalı', 'err'); return false; }
    }
  });
  if (!r) return;
  const adet = Math.max(1, Math.round(Number(r.adet) || 1));
  const kayit = { yon: r.yon, kisi: r.kisi, giris: r.giris, currency: r.currency, adet, baslangic: r.baslangic, note: r.note,
    toplamTutar: r.giris === 'toplam' ? r.tutar : r.tutar * adet, aylik: r.giris === 'toplam' ? r.tutar / adet : r.tutar };
  D.borclar = D.borclar || [];
  if (isNew) {
    const yeni = { id: uid(), ...kayit, hareketler: [], varsayilanHedef: 'yok', createdAt: Date.now() };
    if (Number(r.baslangicTahsil) > 0) yeni.hareketler.push({ id: uid(), at: Date.now(), tutar: yuvarla(r.baslangicTahsil), not: 'Kayıttan önce', hedef: 'yok', bag: {} });
    D.borclar.push(yeni);
  } else {
    if (b.yon !== r.yon && (b.hareketler || []).some(h => h.bag && (h.bag.kartId || h.bag.birikimId))) {
      toast('Yönü değiştirmeden önce karta/birikime işlenmiş hareketleri sil', 'err'); return;
    }
    Object.assign(b, kayit, { varsayilanHedef: r.varsayilanHedef || 'yok' });
  }
  touch();
  const y = borcNormal(isNew ? D.borclar[D.borclar.length - 1] : b);
  toast(`${y.adet > 1 ? `${y.adet} ay × ${money(y.aylik, y.currency)} · ` : ''}toplam ${money(y.toplam, y.currency)} · kalan ${money(y.kalanTutar, y.currency)}`, 'ok');
}

function borcSatiri(n) {
  const yesil = n.alacakMi;
  const acik = UI.borcAcik && UI.borcAcik[n.id];
  const hs = n.hareketler || [];
  return `<div class="item borc ha ${n.bitti ? 'bitmis' : ''}" style="flex-wrap:wrap">
    <div class="yon-ok ${yesil ? 'al' : 'bo'}">${yesil ? '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg>' : '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12l7 7 7-7"/></svg>'}</div>
    <div class="body">
      <div class="t">${esc(n.kisi || '—')}
        <span class="tag ${yesil ? 'green' : 'red'}">${yesil ? 'alacak' : 'borç'}</span>
        ${n.adet > 1 ? `<span class="tag ${n.bitti ? 'green' : 'blue'}">${n.odenen}/${n.adet} ay${n.kismi > 0.005 ? ' + kısmi' : ''}</span>` : ''}
        ${n.vazgecildi ? `<span class="tag red">tahsil edilemedi · ${money(n.tahsilEdilemeyen, n.currency)}</span>`
          : n.bitti ? '<span class="tag green">kapandı</span>'
          : n.supheli ? `<span class="tag orange" title="Net varlık, aylık akış ve takvime katılmıyor">şüpheli · hesaba katılmıyor</span>${n.gecikmisAsil ? '<span class="tag">tarihi geçti</span>' : ''}`
          : n.gecikmis ? `<span class="tag red">${n.planMi ? money(n.gecikenTutar, n.currency) + ' gecikti' : 'gecikti'}</span>`
          : n.buAyTamam ? `<span class="tag green">✓ bu ay ${yesil ? 'alındı' : 'ödendi'}</span>` : ''}
        ${n.varsayilanHedef && n.varsayilanHedef !== 'yok' ? `<span class="tag teal" title="${yesil ? 'Tahsilatlar' : 'Ödemeler'} otomatik buraya işlenir">→ ${esc(borcHedefEtiket(n.varsayilanHedef))}</span>` : ''}
        ${n.ertelemeSay ? `<span class="tag" title="Vade ${n.ertelemeSay} kez ertelendi">↷ ${n.ertelemeSay} kez ertelendi</span>` : ''}
        ${hs.length ? `<button type="button" class="bh-ac" data-bhar="${n.id}">${acik ? '▾' : '▸'} ${hs.length} hareket</button>` : ''}</div>
      <div class="m">
        <span>toplam <b class="hl num">${money(n.toplam, n.currency)}</b>${n.adet > 1 ? ` · ayda ${money(n.aylik, n.currency)}` : ''}</span>
        ${n.tahsil > 0.005 ? `<span class="pos">${yesil ? 'alındı' : 'ödendi'} ${money(n.tahsil, n.currency)}</span>` : ''}
        ${n.planMi && !n.bitti && n.gelecekTutar > 0.005 ? `<span>sonraki aylar ${money(n.gelecekTutar, n.currency)} · ${n.adet - Math.max(n.vadeAdet, n.odenen)} ay</span>` : ''}
        ${n.fazla > 0.005 ? `<span class="neg">fazla ${money(n.fazla, n.currency)}</span>` : ''}
        ${!n.bitti && n.sonrakiTarih ? `<span class="${n.gecikmis ? 'neg' : (n.gun != null && n.gun <= 3 ? 'pos' : '')}">sıradaki ${fmtShort(n.sonrakiTarih)} · ${relDays(n.gun)}${n.adet > 1 && n.kismi > 0.005 ? ` · ${money(n.siradakiKalan, n.currency)} kaldı` : ''}</span>` : ''}
        ${n.adet > 1 && n.bitisTarihi && !n.bitti ? `<span>biter ${fmtShort(n.bitisTarihi)}</span>` : ''}
        ${n.currency !== 'TRY' && n.kalanTRY ? `<span>≈ ${money(n.kalanTRY)}</span>` : ''}
      </div>
      <div class="bar" style="margin-top:8px;height:6px"><i class="${n.bitti ? 'green' : yesil ? 'green' : ''}" style="width:${n.yuzde}%"></i></div>
      ${n.note ? `<div class="note">${esc(n.note)}</div>` : ''}
      ${(n.supheli || n.vazgecildi) && n.durumNot ? `<div class="note">${esc(n.durumNot)}</div>` : ''}
    </div>
    <div class="borc-tutar">
      ${n.planMi && !n.bitti
        ? (n.buAyTamam
          ? `<div class="num" style="font-size:17px;font-weight:600;color:var(--green)">✓</div><div class="muted" style="font-size:10.5px">bu ay tamam</div>`
          : `<div class="num" style="font-size:17px;font-weight:600;color:${yesil ? 'var(--green)' : 'var(--red)'}">${yesil ? '+' : '−'}${money(n.buAyKalan, n.currency)}</div>
             <div class="muted" style="font-size:10.5px">${n.gecikenTutar > 0.005 ? 'gecikmiş dahil' : 'bu ay'}</div>`)
        : `<div class="num" style="font-size:17px;font-weight:600;color:${yesil ? 'var(--green)' : 'var(--red)'}">${yesil ? '+' : '−'}${money(n.bitti ? n.toplam : n.kalanTutar, n.currency)}</div>
           <div class="muted" style="font-size:10.5px">${n.bitti ? 'toplam' : 'kalan'}</div>`}
      ${yesil
        ? (!n.bitti ? `<button class="btn sm ${alacakVadesiGeldi(n) ? 'primary' : ''} borc-hizli" data-btahsil="${n.id}" title="${money(alacakBeklenen(n), n.currency)} tahsil edildi olarak işle${n.varsayilanHedef && n.varsayilanHedef !== 'yok' ? ' → ' + esc(borcHedefEtiket(n.varsayilanHedef)) : ''}">✓ Tahsil ettim</button>` : '')
        : (n.planMi && !n.bitti && n.buAyKalan > 0.005 ? `<button class="btn sm primary borc-hizli" data-bhizli="${n.id}">✓ Bu ayı ödedim</button>` : '')}
    </div>
    <div class="acts">
      ${!n.bitti ? `<button class="btn sm" data-bpay="${n.id}">${yesil ? 'Kısmen aldım…' : (n.planMi ? 'Kısmi / erken öde…' : '↗ Öde')}</button>` : ''}
      ${yesil && !n.bitti ? `<button class="btn sm ghost" data-bertele="${n.id}" title="Vadeyi ileri al">Ertele</button>
        <button class="btn sm ghost" data-bdurum="${n.id}" title="Alamayabilirim / alamadım">${n.supheli ? 'Durum…' : 'Alamadım…'}</button>` : ''}
      ${n.vazgecildi ? `<button class="btn sm ghost" data-bdurum="${n.id}">Yeniden aç</button>` : ''}
      <button class="btn sm ghost" data-bedit="${n.id}">Düzenle</button>
      <button class="btn sm ghost" data-bdel="${n.id}" style="color:#ff8d85">Sil</button>
    </div>
    ${acik && hs.length ? `<div class="borc-hareketler">${hs.map(h => {
      const et = borcHedefEtiket(h.hedef);
      const kalanEt = h.bag && h.bag.birikimId && hedefCoz(h.hedef).tur === 'kart' ? borcHedefEtiket(h.kalanHedef) : '';
      return `<div class="bh-satir">
        <span class="bh-tarih">${tarihSaat(h.at)}</span>
        <b class="num">${money(h.tutar, n.currency)}</b>
        <span class="bh-hedef">${et ? `→ ${esc(et)}${h.bag && h.bag.kartTutar && h.bag.kartOdemeId && Math.abs(h.bag.kartTutar - h.tutar) > 0.005 && n.currency === 'TRY' ? ` (${money(h.bag.kartTutar)})` : ''}${kalanEt ? ` · artan → ${esc(kalanEt)}` : ''}` : '<span class="muted">sadece kayıt</span>'}
          ${h.kartSilindi ? '<span class="tag orange">kart kaydı silinmiş</span>' : ''}${h.eski ? '<span class="tag">eski kayıt</span>' : ''}</span>
        ${h.not ? `<span class="muted bh-not">${esc(h.not)}</span>` : '<span class="sp"></span>'}
        <button class="btn sm ghost" data-bhedit="${n.id}|${h.id}">Düzenle</button>
        <button class="btn sm ghost" data-bhdel="${n.id}|${h.id}" style="color:#ff8d85">Sil</button>
      </div>`; }).join('')}</div>` : ''}
  </div>`;
}

function borcWire(v) {
  $$('[data-bedit]', v).forEach(el => el.onclick = () => editBorc((D.borclar || []).find(x => x.id === el.dataset.bedit)));
  $$('[data-bpay]', v).forEach(el => el.onclick = () => borcHareketDuzenle((D.borclar || []).find(x => x.id === el.dataset.bpay)));
  $$('[data-bhizli]', v).forEach(el => el.onclick = () => {
    const b = (D.borclar || []).find(x => x.id === el.dataset.bhizli);
    if (!b) return;
    const n = borcNormal(b);
    if (n.buAyKalan <= 0.005) return;
    const simdi = new Date();
    borcHareketUygula(b, { tutar: yuvarla(n.buAyKalan), tarih: toISO(simdi), saat: saatISO(simdi.getTime()),
      hedef: b.varsayilanHedef || 'yok', kalanHedef: b.varsayilanKalanHedef || 'yok',
      not: `${ayEtiketi(buAyKey())} ${n.alacakMi ? 'tahsilatı' : 'ödemesi'}${n.gecikenTutar > 0.005 ? ' (gecikmiş dahil)' : ''}` });
    touch();
    const y = borcNormal(b);
    const nereye = borcHedefEtiket(b.varsayilanHedef);
    toast(`${b.kisi}: ${money(n.buAyKalan, n.currency)} ${n.alacakMi ? 'alındı' : 'ödendi'}${nereye ? ' → ' + nereye : ''} · ${y.bitti ? 'tamamen kapandı ✓' : 'bu ay tamam ✓' + (y.sonrakiTarih ? ' · sıradaki ' + fmtShort(y.sonrakiTarih) : '')}`, 'ok');
  });
  $$('[data-btahsil]', v).forEach(el => el.onclick = () => { const b = (D.borclar || []).find(x => x.id === el.dataset.btahsil); if (b) alacakTahsilEttim(b); });
  $$('[data-bertele]', v).forEach(el => el.onclick = () => { const b = (D.borclar || []).find(x => x.id === el.dataset.bertele); if (b) alacakErtele(b); });
  $$('[data-bdurum]', v).forEach(el => el.onclick = () => { const b = (D.borclar || []).find(x => x.id === el.dataset.bdurum); if (b) alacakDurum(b); });
  const tt = $('#tahsilTum');
  if (tt) tt.onclick = () => { const st = $('#view').scrollTop; UI.tahsilTum = !UI.tahsilTum; render(); $('#view').scrollTop = st; };
  $$('[data-bhar]', v).forEach(el => el.onclick = () => { UI.borcAcik = UI.borcAcik || {}; UI.borcAcik[el.dataset.bhar] = !UI.borcAcik[el.dataset.bhar]; render(); });
  $$('[data-bhedit]', v).forEach(el => el.onclick = () => {
    const [bid, hid] = el.dataset.bhedit.split('|');
    const b = (D.borclar || []).find(x => x.id === bid);
    borcHareketDuzenle(b, b && (b.hareketler || []).find(h => h.id === hid));
  });
  $$('[data-bhdel]', v).forEach(el => el.onclick = async () => {
    const [bid, hid] = el.dataset.bhdel.split('|');
    const b = (D.borclar || []).find(x => x.id === bid);
    const h = b && (b.hareketler || []).find(z => z.id === hid);
    if (!h) return;
    const et = borcHedefEtiket(h.hedef);
    if (!await window.api.confirm({ title: 'Hareket silinsin mi?', message: `${money(h.tutar, b.currency || 'TRY')} · ${tarihSaat(h.at)}`,
      detail: et ? `Etkileri de geri alınacak: ${et}.` : 'Kalan tutar yeniden hesaplanacak.' })) return;
    borcHareketGeriAl(b, h); touch(); toast('Hareket silindi, etkileri geri alındı', 'ok');
  });
  $$('[data-bdel]', v).forEach(el => el.onclick = async () => {
    const b = (D.borclar || []).find(x => x.id === el.dataset.bdel);
    if (!b) return;
    const bagli = (b.hareketler || []).filter(h => h.bag && (h.bag.kartYuklemeId || h.bag.kartHarcamaId || h.bag.birikimId));
    if (!await confirmDel(`"${b.kisi}" kaydı silinecek.${bagli.length ? ` Karta/birikime işlenmiş ${bagli.length} hareket olduğu gibi kalır (kart ödemeleri ve birikimler değişmez).` : ''}`)) return;
    // bağlı kart kayıtlarında kaynak etiketi kalsın ama geri bağ kopsun
    for (const h of bagli) {
      const c = h.bag.kartId && (D.cards || []).find(z => z.id === h.bag.kartId);
      const p = c && (c.payments || []).find(z => z.id === h.bag.kartOdemeId);
      if (p && p.kaynak) p.kaynak.borcSilindi = true;
      const k = c && kartKayitBul(c, h.bag.kartHarcamaId || h.bag.kartYuklemeId);
      if (k && k.kaynak) { k.kaynak.borcSilindi = true; k.kaynak.tur = 'borcSilindi'; }
    }
    D.borclar = D.borclar.filter(x => x.id !== b.id); touch(); toast('Silindi');
  });
}

function vGelir(v) {
  const list = D.incomes || [];
  const gelecekMi = (i) => { const n = i.nextDate ? daysTo(i.nextDate) : null; return n != null && n >= 0; };
  const aktif = list.filter(i => i.status === 'aktif');
  // "sona erdi" işaretli ama ödemesi ileride olan kayıtlar geçmişe değil, gelecek ödemelere gider
  const gelecek = list.filter(i => i.status === 'bekleyen' || (i.status !== 'aktif' && i.status !== 'basvuru' && i.status !== 'planlanan' && gelecekMi(i) && !i.tahsilEdildi));
  const bekleyen = list.filter(i => i.status === 'basvuru' || i.status === 'planlanan');
  const gecmis = list.filter(i => i.status === 'bitti' && (!gelecekMi(i) || i.tahsilEdildi));
  const monthly = aktif.reduce((a, i) => { const t = toTRY(Number(i.amount) || 0, i.currency || 'TRY') || 0; return a + (i.frequency === 'monthly' ? t : i.frequency === 'yearly' ? t / 12 : 0); }, 0);
  const yearly = monthly * 12
    + aktif.filter(i => i.frequency === 'once').reduce((a, i) => a + (toTRY(Number(i.amount) || 0, i.currency) || 0), 0)
    + gelecek.reduce((a, i) => a + (toTRY(Number(i.amount) || 0, i.currency) || 0), 0);
  const potansiyel = bekleyen.reduce((a, i) => { const t = toTRY(Number(i.amount) || 0, i.currency || 'TRY') || 0; return a + (i.frequency === 'monthly' ? t : i.frequency === 'yearly' ? t / 12 : t); }, 0);

  const bo = borcOzet();
  const buAyNet = monthly + bo.buAyAlacak - bo.buAyBorc;
  const enBuyukAy = Math.max(1, ...bo.takvim.map(t => Math.max(t.alacak, t.borc)));

  const row = (i) => {
    const ty = INC_TYPE[i.type] || INC_TYPE.diger;
    const n = i.nextDate ? daysTo(i.nextDate) : null;
    const ileride = gelecekMi(i);
    const stCol = { aktif: 'green', bekleyen: 'teal', basvuru: 'yellow', planlanan: 'blue', bitti: '' }[i.status] || '';
    const stTxt = { aktif: 'Aktif', bekleyen: 'Ödemesi gelecek', basvuru: 'Başvuru bekliyor', planlanan: 'Planlanan', bitti: ileride ? 'Ödemesi gelecek' : 'Sona erdi' }[i.status] || '';
    return `<div class="item">
      <div style="font-size:16px;width:22px;text-align:center;flex:0 0 22px">${ty[0]}</div>
      <div class="body">
        <div class="t">${esc(i.name)}<span class="tag ${stCol}">${stTxt}</span><span class="tag">${FREQ[i.frequency]}</span></div>
        <div class="m">
          ${i.currency !== 'TRY' && toTRY(Number(i.amount), i.currency) != null ? `<span>≈ ${money(toTRY(Number(i.amount), i.currency))}</span>` : ''}
          ${n != null && !i.tahsilEdildi ? `<span class="${n < 0 ? 'neg' : n <= 3 ? 'pos' : ''}">${i.frequency === 'once' ? 'ödeme' : 'sonraki ödeme'} ${fmtShort(i.nextDate)} · ${relDays(n)}</span>` : ''}
          ${(() => { const k = (i.tahsilatlar || []).slice(-1)[0]; return k ? `<span class="pos">✓ son tahsilat ${fmtShort(toISO(new Date(k.at)))} · ${money(k.tutar, k.cur)}${gelirHedefEtiket(k.hedef) ? ' → ' + esc(gelirHedefEtiket(k.hedef)) : ''}</span>` : ''; })()}
        </div>
        ${i.note ? `<div class="note">${esc(i.note)}</div>` : ''}
      </div>
      <div class="borc-tutar"><div class="num" style="font-size:17px;font-weight:600">${money(Number(i.amount) || 0, i.currency)}</div>
        ${(i.status === 'aktif' || i.status === 'bekleyen' || (i.status === 'bitti' && ileride)) && !i.tahsilEdildi
          ? `<button class="btn sm ${n != null && n <= 3 ? 'primary' : ''} borc-hizli" data-itahsil="${i.id}" title="Parayı aldım — cüzdana, karta ya da birikime ekle">✓ Tahsil edildi</button>` : ''}</div>
      <div class="acts" style="margin-left:8px">
        <button class="btn sm ghost" data-iedit="${i.id}">Düzenle</button>
        <button class="btn sm ghost" data-idel="${i.id}" style="color:#ff8d85">Sil</button></div>
    </div>`;
  };

  const ozetSatir = [];
  if (list.length) ozetSatir.push(`${aktif.length} aktif kaynak · aylık ${money(monthly)}`);
  if (bo.acik.length) ozetSatir.push(`${bo.alacaklar.length} alacak · ${bo.borclar.length} borç`);

  head('Gelirler, Burslar & Borçlar', ozetSatir.length ? ozetSatir.join('  ·  ') : 'Gelir kaynaklarını, alacaklarını ve borçlarını tek yerde takip et',
    `<button class="btn sm" data-depekle>+ Depozito</button><button class="btn sm" id="addBorc">+ Borç / Alacak</button><button class="btn primary sm" id="add">+ Gelir Ekle</button>`);

  v.innerHTML = `<div class="stack">
    <div class="grid g4">
      <div class="card stat green"><div class="lbl">Aylık Gelir</div><div class="val">${money(monthly)}</div><div class="hint">${aktif.length} aktif kaynak</div></div>
      <div class="card stat ${buAyNet >= 0 ? 'accent' : 'red'}"><div class="lbl">Bu Ay Net Akış</div><div class="val">${money(buAyNet)}</div>
        <div class="hint">gelir ${fmtNum(monthly, 0)}₺${bo.buAyAlacak ? ` · <span class="pos">+${fmtNum(bo.buAyAlacak, 0)}₺ alacak</span>` : ''}${bo.buAyBorc ? ` · <span class="neg">−${fmtNum(bo.buAyBorc, 0)}₺ borç</span>` : ''}</div></div>
      <div class="card stat ${bo.toplamAlacak ? 'teal' : ''}"><div class="lbl">Toplam Alacağım</div><div class="val">${bo.toplamAlacak ? money(bo.toplamAlacak) : '—'}</div>
        <div class="hint">${bo.alacaklar.length ? `vadesi gelen${bo.gelecekAlacak > 0.005 ? ` · sonraki aylar +${money(bo.gelecekAlacak)}` : ''}` : 'alacak yok'}</div></div>
      <div class="card stat ${bo.toplamBorc ? 'red' : ''}"><div class="lbl">Toplam Borcum</div><div class="val">${bo.toplamBorc ? money(bo.toplamBorc) : '—'}</div>
        <div class="hint">${bo.borclar.length ? `vadesi gelen${bo.gelecekBorc > 0.005 ? ` · sonraki aylar ${money(bo.gelecekBorc)}` : ''}` : 'borç yok'}</div></div>
    </div>

    ${bo.gecikmis.length ? `<div class="uyari">⚠︎ ${bo.gecikmis.length} ödeme tarihi geçti: ${bo.gecikmis.map(b => esc(b.kisi)).join(', ')}</div>` : ''}

    <div class="card"><h3>Aktif Gelirler<span class="sp"></span><span class="muted" style="font-weight:450">yıllık tahmini ${money(yearly)}</span></h3>${aktif.length ? aktif.map(row).join('') : empty('↗', 'Aktif gelir kaynağı yok.')}</div>
    ${gelecek.length ? `<div class="card"><h3>Gelecek Ödemeler<span class="sp"></span><span class="muted" style="font-weight:450">${gelecek.length}</span></h3>${gelecek.sort((x, z) => (daysTo(x.nextDate) ?? 9e9) - (daysTo(z.nextDate) ?? 9e9)).map(row).join('')}</div>` : ''}
    ${bekleyen.length ? `<div class="card"><h3>Başvurular & Planlananlar<span class="sp"></span><span class="muted" style="font-weight:450">potansiyel ${money(potansiyel)}</span></h3>${bekleyen.map(row).join('')}</div>` : ''}

    ${(() => {
      const sirala = (l) => l.slice().sort((a, b) => (a.gun ?? 9e9) - (b.gun ?? 9e9));
      const gelen = sirala(bo.alacaklar.filter(alacakVadesiGeldi));
      const supheli = sirala(bo.alacaklar.filter(n => n.supheli));
      const bekleyen = sirala(bo.alacaklar.filter(n => !n.supheli && !alacakVadesiGeldi(n)));
      const tl = (n) => (toTRY(1, n.currency) || 0) * alacakBeklenen(n);
      const gelenTop = gelen.reduce((a, n) => a + tl(n), 0);
      const supTop = supheli.reduce((a, n) => a + n.kalanTRY, 0);
      const ara = (bas, ipucu) => `<div class="kh-ay"><span>${bas}</span><span class="num">${ipucu}</span></div>`;
      return `<div class="card">
      <h3>Alacaklarım<span class="sp"></span><span class="muted" style="font-weight:450">${bo.alacaklar.length ? `bu ay ${money(bo.buAyAlacak)}${supheli.length ? ` · şüpheli ${money(supTop)} hariç` : ''}` : ''}</span></h3>
      ${!bo.alacaklar.length ? empty('↘', 'Kimseden alacağın yok.<br>“3 ay boyunca 500₺ alacağım” gibi planları buraya ekle.') : `
        ${gelen.length ? ara('Vadesi geldi · tahsil bekliyor', `${gelen.length} kişi · ${money(gelenTop)}`) + gelen.map(borcSatiri).join('')
          + '<div class="kesim-not">Parayı aldıysan <b>✓ Tahsil ettim</b>; bir kısmını aldıysan <b>Kısmen aldım</b>. Gelmediyse <b>Ertele</b> ile yeni tarih ver ya da <b>Alamadım</b> ile şüpheli işaretle — hesapların gerçekçi kalsın.</div>' : ''}
        ${bekleyen.length ? ara(gelen.length ? 'Yaklaşan' : 'Bekleyen', `${bekleyen.length} kişi`) + bekleyen.map(borcSatiri).join('') : ''}
        ${supheli.length ? ara('Şüpheli · hesaplara katılmıyor', `${supheli.length} kişi · ${money(supTop)}`) + supheli.map(borcSatiri).join('') : ''}`}
    </div>`;
    })()}
    ${tahsilatKarti()}
    <div class="card">
      <h3>Borçlarım<span class="sp"></span><span class="muted" style="font-weight:450">${bo.borclar.length ? `bu ay ${money(bo.buAyBorc)}` : ''}</span></h3>
      ${bo.borclar.length ? bo.borclar.slice().sort((a, b) => (a.gun ?? 9e9) - (b.gun ?? 9e9)).map(borcSatiri).join('') : empty('↗', 'Ödemen gereken borç yok.<br>“6 ay boyunca 1.200₺ ödeyeceğim” gibi planları buraya ekle.')}
    </div>

    ${depozitoKarti()}

    ${bo.acik.length ? `
    <div class="card">
      <h3>12 Aylık Takvim<span class="sp"></span><span class="muted" style="font-weight:450">yeşil alacak · kırmızı borç</span></h3>
      <div class="ba-takvim">
        ${bo.takvim.map(t => `<div class="ba-ay ${t.simdi ? 'simdi' : ''} ${!t.adet ? 'bos' : ''}" title="${t.ay} ${t.yil} — alacak ${money(t.alacak)} · borç ${money(t.borc)} · net ${money(t.net)}">
          <div class="ba-alan ust"><div class="ba-bar al" style="height:${t.alacak ? Math.max(4, (t.alacak / enBuyukAy) * 46) : 0}px"></div></div>
          <div class="ba-orta"></div>
          <div class="ba-alan alt"><div class="ba-bar bo" style="height:${t.borc ? Math.max(4, (t.borc / enBuyukAy) * 46) : 0}px"></div></div>
          <div class="ba-etiket">${t.ay}</div>
          <div class="ba-net num ${t.net > 0 ? 'pos' : t.net < 0 ? 'neg' : ''}">${t.adet ? (t.net > 0 ? '+' : '') + fmtNum(t.net, 0) : '—'}</div>
        </div>`).join('')}
      </div>
    </div>` : ''}

    ${bo.kapanan.length ? `<div class="card" style="opacity:.6"><h3>Kapanan Borç & Alacaklar</h3>${bo.kapanan.map(borcSatiri).join('')}</div>` : ''}
    ${gecmis.length ? `<div class="card" style="opacity:.6"><h3>Geçmiş Gelirler</h3>${gecmis.map(row).join('')}</div>` : ''}
    ${!list.length && !bo.hepsi.length ? `<div class="card">${empty('↗', 'Burs, freelance iş, kira, destek…<br>Alacakların ve borçların da burada — hepsini yaz, aylık akışını göreyim.')}</div>` : ''}
  </div>`;

  $('#add').onclick = () => editIncome();
  $('#addBorc').onclick = () => editBorc();
  depozitoBagla(v);
  $$('[data-iedit]', v).forEach(el => el.onclick = () => editIncome(D.incomes.find(x => x.id === el.dataset.iedit)));
  $$('[data-itahsil]', v).forEach(el => el.onclick = () => gelirTahsilEt(D.incomes.find(x => x.id === el.dataset.itahsil)));
  $$('[data-gtsil]', v).forEach(el => el.onclick = async () => {
    const [gid, kid] = el.dataset.gtsil.split('|');
    const inc = (D.incomes || []).find(x => x.id === gid), k = inc && (inc.tahsilatlar || []).find(z => z.id === kid);
    if (!k) return;
    const et = gelirHedefEtiket(k.hedef);
    if (!await window.api.confirm({ title: 'Tahsilat silinsin mi?', message: `${inc.name} · ${money(k.tutar, k.cur)} · ${tarihSaat(k.at)}`,
      detail: et ? `Etkisi de geri alınır: ${et}. Sonraki ödeme tarihi değişmez.` : 'Sonraki ödeme tarihi değişmez.' })) return;
    gelirTahsilatSil(inc, kid); touch(); toast('Tahsilat silindi, etkisi geri alındı', 'ok');
  });
  $$('[data-idel]', v).forEach(el => el.onclick = async () => {
    const i = D.incomes.find(x => x.id === el.dataset.idel);
    if (await confirmDel(`"${i.name}" silinecek.`)) { D.incomes = D.incomes.filter(x => x.id !== i.id); touch(); toast('Silindi'); }
  });
  borcWire(v);
}
