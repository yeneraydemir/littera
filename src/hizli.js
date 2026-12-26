'use strict';
/* ============================================================
   HIZLI HARCAMA — ⌥⌘N ya da menü çubuğu → "Hızlı Harcama Ekle"
   Küçük pencere: tutar · nereden (cüzdan / kart) · kategori · açıklama → Enter.
   Kayıt ana uygulamayla aynı fonksiyonlardan geçer (nakitKaydet / kartKayitEkle)
   ve aynı yama yoluyla kaydedilir; açık ana pencere anında görür.
   ============================================================ */
render = function () {};          // bu pencerede ekran yok; touch() → yalnız kayıt

const HZ = { kaynak: null, kategori: null, adet: 1, cozum: null, sonuc: null, uyari: '' };
const HZ_MAC = /Mac/i.test(navigator.platform || '');

/* yazılanları koruyarak yeniden çiz */
function hzYenidenCiz() {
  const y = ['#hzTutar', '#hzAd', '#hzSoz'].map(s => [s, $(s) ? $(s).value : '']);
  hzCiz();
  y.forEach(([s, v]) => { $(s).value = v; });
  $('#hzTutar').focus();
  setTimeout(() => { const t = $('#hzTutar'); if (t) t.focus(); }, 60);   /* hzSozBagla'nın gecikmeli odağından sonra */
}
function hzCiz() {
  const kartlar = D.cards || [];
  const oneri = kartlar.length ? kartOnerileri(0)[0] : null;
  if (!HZ.kaynak) HZ.kaynak = D.settings.hizliSonKaynak && (D.settings.hizliSonKaynak === 'cuzdan' || kartlar.some(c => 'kart:' + c.id === D.settings.hizliSonKaynak)) ? D.settings.hizliSonKaynak : 'cuzdan';
  HZ.kategori = katCoz(HZ.kategori || D.settings.hizliSonKat || 'market');
  const kartMi = HZ.kaynak.startsWith('kart:');
  $('#hz').innerHTML = `
    <h1>Hızlı harcama</h1>
    ${hzSozKutusu()}
    <div class="hz-ya">ya da elle gir</div>
    <div class="para-wrap"><span class="para-sim">₺</span><input type="text" inputmode="decimal" class="para hz-tutar" id="hzTutar" placeholder="0" autocomplete="off" spellcheck="false"></div>
    <div class="hz-lbl">Nereden</div>
    <div class="hz-sec" id="hzKaynak">
      <button data-k="cuzdan" class="${HZ.kaynak === 'cuzdan' ? 'on' : ''}">₺ Cüzdan</button>
      ${kartlar.map(c => `<button data-k="kart:${c.id}" class="${HZ.kaynak === 'kart:' + c.id ? 'on' : ''}" title="${oneri && oneri.c.id === c.id && kartlar.length > 1 ? 'Bugün en uzun faizsiz süreyi bu kart veriyor' : ''}">▤ ${esc(c.name || 'Kart')}${oneri && oneri.c.id === c.id && kartlar.length > 1 ? `<i>★ ${oneri.gun} gün</i>` : ''}</button>`).join('')}
    </div>
    ${kartMi ? `<div class="hz-satir"><select id="hzAdet">${[1, 2, 3, 4, 5, 6, 9, 12].map(n => `<option value="${n}" ${n === HZ.adet ? 'selected' : ''}>${n === 1 ? 'Tek çekim' : n + ' taksit'}</option>`).join('')}</select></div>` : ''}
    <div class="hz-lbl">Kategori</div>
    <div class="hz-sec" id="hzKat">${harcamaKatlari().map(([k, x]) => `<button data-k="${esc(k)}" class="${HZ.kategori === k ? 'on' : ''}">${esc(x[0])} ${esc(x[1])}</button>`).join('')}<button type="button" id="hzKatYeni">＋ Yeni</button></div>
    <input type="text" id="hzAd" placeholder="Açıklama (isteğe bağlı) — Migros, benzin…" autocomplete="off">
    <div class="hz-durum" id="hzDurum">${hzButceSatiri()}</div>
    <div class="hz-alt"><button class="btn" id="hzVaz">Vazgeç</button><button class="btn primary" id="hzKaydet">Ekle ↵</button></div>`;
  paraAlanlariniBagla($('#hz'));
  $$('#hzKaynak button').forEach(b => b.onclick = () => { HZ.kaynak = b.dataset.k; hzYenidenCiz(); });
  $('#hzKatYeni').onclick = (e) => katYerindeEkle(e.currentTarget, (k) => { if (k) HZ.kategori = k; hzYenidenCiz(); });
  $$('#hzKat button[data-k]').forEach(b => b.onclick = () => { HZ.kategori = b.dataset.k; $$('#hzKat button').forEach(z => z.classList.toggle('on', z === b)); $('#hzDurum').innerHTML = hzButceSatiri(); });
  const ad = $('#hzAdet'); if (ad) ad.onchange = () => { HZ.adet = Number(ad.value) || 1; };
  $('#hzVaz').onclick = () => window.api.hizliKapat();
  $('#hzKaydet').onclick = hzKaydet;
  hzSozBagla();
}

/* ---- söylenen cümle → hemen kayıt (src/komut.js) ----
   Anlaşılan ve sorunsuz her işlem doğrudan kaydedilir; ekranda ne yapıldığı
   ve "Geri al" görünür. Onay kartı yalnız sorunlu işlem için çıkar
   (tutar yok, limit yetmiyor, borçtan fazla ödeme…). */
function hzSozKutusu() {
  return `<div class="hz-soz">
      <input type="text" id="hzSoz" placeholder="Söyle ya da yaz: 500 TL market…" title="Örn. 500 TL market, kart borcuna 14.000 ödedim" autocomplete="off" spellcheck="false">
      <div class="hz-soz-ipucu ${HZ.uyari ? 'uyari' : ''}" id="hzSozIpucu">${HZ.uyari || `🎙 ${HZ_MAC ? '<b>fn</b> tuşuna iki kez bas, konuş' : '<b>Win + H</b> ile konuş'} · <b>Enter</b> → hemen kaydeder`}</div>
    </div>`;
}
function hzSozBagla() {
  const g = $('#hzSoz');
  if (!g) return;
  g.oninput = () => { clearTimeout(hzKapatZaman); };
  setTimeout(() => g.focus(), 50);
}

async function hzSozCalistir() {
  if (hzKayitta) return;
  const metin = $('#hzSoz').value.trim();
  if (!metin) { if (HZ.sonuc) window.api.hizliKapat(); else $('#hzTutar') && $('#hzTutar').focus(); return; }
  clearTimeout(hzKapatZaman);
  const z = komutCozumle(metin);
  if (!z.eylemler.length) {
    HZ.uyari = `<span class="neg">Anlayamadım.</span> Tutarı ve ne olduğunu söyle: “300 lira benzin”, “kart borcuna 5.000 ödedim”.`;
    const ip = $('#hzSozIpucu'); if (ip) { ip.innerHTML = HZ.uyari; ip.classList.add('uyari'); }
    HZ.uyari = '';
    return;
  }
  const hazir = z.eylemler.filter(e => !komutKontrol(e));
  const sorunlu = z.eylemler.filter(e => komutKontrol(e));
  hzKayitta = true;
  try {
    const sonuc = hazir.length ? komutUygula(hazir) : [];
    const kaynakli = hazir.find(e => e.tur === 'harcama');
    if (kaynakli) { D.settings.hizliSonKaynak = kaynakli.kaynak; D.settings.hizliSonKat = kaynakli.kategori; }
    if (sonuc.length) await save();
    HZ.sonuc = (HZ.sonuc || []).concat(sonuc);
    HZ.cozum = sorunlu.length || z.anlasilmayan.length ? { eylemler: sorunlu, anlasilmayan: z.anlasilmayan, metin } : null;
    hzSonucCiz();
  } catch (e) {
    console.error('[söyle]', e); toast('Kaydedilemedi: ' + e.message, 'err');
  }
  hzKayitta = false;
}

/* sorunlu işlemi düzeltip kaydet */
async function hzOnayKaydet() {
  if (hzKayitta || !HZ.cozum) return;
  const kok = $('.hz-duzelt');
  const secili = kok ? komutOnayOku(kok, HZ.cozum) : [];
  if (!secili.length) { HZ.cozum = null; hzSonucCiz(); return; }
  const hatali = secili.map(komutKontrol).filter(Boolean);
  if (hatali.length) { hzSonucCiz(); toast(hatali[0], 'err'); return; }
  hzKayitta = true;
  try {
    const sonuc = komutUygula(secili);
    await save();
    HZ.sonuc = (HZ.sonuc || []).concat(sonuc); HZ.cozum = null;
    hzSonucCiz();
  } catch (e) {
    console.error('[söyle]', e); toast('Kaydedilemedi: ' + e.message, 'err');
  }
  hzKayitta = false;
}

/* tahmin edilen alanı kısa not olarak göster: "kartı tahmin ettim" */
function hzTahminNotu(e) {
  const t = e.tahmin || [];
  if (!t.length) return '';
  const ad = { kaynak: 'nereden ödendiğini', kart: 'kartı', kategori: 'kategoriyi' };
  return t.map(k => ad[k] || k).join(', ') + ' tahmin ettim';
}

let hzKapatZaman = null;
function hzSonucCiz() {
  const s = HZ.sonuc || [];
  const canli = s.filter(r => !r.hata && !r.geri);
  const z = HZ.cozum;
  const satir = (r, i) => r.hata ? '' : `<div class="km-sonuc ${r.geri ? 'geri' : ''}">
      <span class="km-s-yazi">${r.geri ? '↶' : '✓'} ${esc(r.yazi)}${!r.geri && hzTahminNotu(r.e) ? `<small>${esc(hzTahminNotu(r.e))}</small>` : ''}${r.geri ? '<small>geri alındı</small>' : ''}</span>
      ${r.geri ? '' : `<button class="km-geri" data-geri="${i}" title="Bu kaydı geri al">↶</button>`}
    </div>`;
  $('#hz').innerHTML = `
    <h1>${canli.length ? 'Kaydedildi' : z ? 'Bir bakman gerek' : 'Hızlı harcama'}</h1>
    ${hzSozKutusu()}
    <div class="hz-onay">
      ${s.map(satir).join('')}
      ${z && z.eylemler.length ? `<div class="hz-duzelt"><div class="km-ust">Bunu kaydedemedim — düzelt:</div>${komutOnayHTML({ eylemler: z.eylemler, anlasilmayan: [] }).replace(/<div class="km-ust">[^<]*<\/div>/, '')}
        <button class="btn primary" id="hzOnayKaydet">Kaydet</button></div>` : ''}
      ${z && z.anlasilmayan.length ? `<div class="km-anlasilmayan">Anlaşılamadı: ${z.anlasilmayan.map(p => `“${esc(p)}”`).join(', ')}<br><span>Tutarı ve ne olduğunu söyle: “300 lira benzin”, “kart borcuna 5.000 ödedim”.</span></div>` : ''}
    </div>
    <div class="hz-alt">${canli.length > 1 ? `<button class="btn" id="hzGeriAl">↶ Hepsini geri al</button>` : ''}<button class="btn primary" id="hzKapat">Kapat</button></div>`;
  hzSozBagla();
  $('#hzKapat').onclick = () => window.api.hizliKapat();
  $$('[data-geri]').forEach(b => b.onclick = () => hzGeriAl([s[Number(b.dataset.geri)]]));
  const ga = $('#hzGeriAl'); if (ga) ga.onclick = () => hzGeriAl(canli);
  const kok = $('.hz-duzelt');
  if (kok) {
    kok.querySelectorAll('select,[data-ke="secili"]').forEach(f => f.onchange = () => { komutOnayOku(kok, z); hzSonucCiz(); });
    kok.querySelectorAll('input[type=text]').forEach(f => f.onchange = () => { komutOnayOku(kok, z); });
    $('#hzOnayKaydet').onclick = hzOnayKaydet;
  }
  /* sorun yoksa birkaç saniye sonra kendiliğinden kapanır; üstüne gelince ya da yazınca bekler */
  clearTimeout(hzKapatZaman);
  if (z || !canli.length) return;
  const kapat = () => { clearTimeout(hzKapatZaman); hzKapatZaman = setTimeout(() => { if (HZ.sonuc && !HZ.cozum && !($('#hzSoz') && $('#hzSoz').value.trim())) window.api.hizliKapat(); }, 5000); };
  $('#hz').onmouseenter = () => clearTimeout(hzKapatZaman);
  $('#hz').onmouseleave = () => { if (HZ.sonuc && !HZ.cozum) kapat(); };
  kapat();
}
async function hzGeriAl(liste) {
  clearTimeout(hzKapatZaman);
  for (const r of liste.slice().reverse()) {
    if (!r || r.hata || r.geri) continue;
    try { r.geriAl(); r.geri = true; } catch (e) { console.error(e); }
  }
  await save();
  hzSonucCiz();
  toast('Geri alındı', 'ok');
}

function hzButceSatiri(ek) {
  try {
    const s = butceDurum(buAyKey()).satirlar.find(z => z.k === HZ.kategori);
    if (!s) return '';
    const sonra = s.harcanan + (ek || 0);
    return `${esc(katEtiket(s.k))} bütçesi: <b>${money(sonra)}</b> / ${money(s.limit)}${sonra > s.limit ? ' <span class="neg">— aşıldı</span>' : ` · ${money(s.limit - sonra)} kaldı`}`;
  } catch (_) { return ''; }
}

let hzKayitta = false;
async function hzKaydet() {
  if (hzKayitta) return;
  const tutar = paraOku($('#hzTutar').value);
  if (!(tutar > 0)) { $('#hzTutar').focus(); toast('Tutarı yaz', 'err'); return; }
  const baslik = $('#hzAd').value.trim();
  hzKayitta = true;
  try {
    let yer;
    if (HZ.kaynak === 'cuzdan') {
      nakitKaydet({ yon: 'cikan', tutar, baslik, kategori: HZ.kategori, tarih: null, saat: null, not: '', etki: 'yok' }, null);
      yer = 'cüzdandan';
    } else {
      const c = (D.cards || []).find(z => 'kart:' + z.id === HZ.kaynak);
      if (!c) { toast('Kart bulunamadı', 'err'); hzKayitta = false; return; }
      const asim = kartLimitAsimi(c, [{ tur: 'harcama', tutar, adet: HZ.adet || 1 }]);
      if (asim) { $('#hzDurum').innerHTML = `<span class="neg">${esc(kartLimitMesaj(asim))}</span>`; toast('Kart limiti yetmiyor', 'err'); hzKayitta = false; return; }
      kartKayitEkle(c, { tur: 'harcama', tutar, adet: HZ.adet || 1, at: Date.now(), baslik, kategori: HZ.kategori, not: '', kaynak: { tur: 'hizli' } });
      yer = (c.name || 'kart') + (HZ.adet > 1 ? ` · ${HZ.adet} taksit` : '');
    }
    D.settings.hizliSonKaynak = HZ.kaynak; D.settings.hizliSonKat = HZ.kategori;
    await save();
    $('#hzDurum').innerHTML = `<span class="pos">✓ ${money(tutar)} ${esc(yer)} eklendi</span>${hzButceSatiri() ? '<br>' + hzButceSatiri() : ''}`;
    setTimeout(() => window.api.hizliKapat(), 1300);
  } catch (e) {
    console.error('[hızlı]', e); toast('Eklenemedi: ' + e.message, 'err'); hzKayitta = false;
  }
}

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { e.preventDefault(); window.api.hizliKapat(); }
  else if (e.key === 'Enter' && !e.isComposing && !$('.overlay')) {
    e.preventDefault();
    const a = document.activeElement;
    if (a && a.id === 'hzSoz') hzSozCalistir();
    else if (HZ.cozum && a && a.closest && a.closest('.hz-duzelt')) { if (a.matches('input[type=text]')) a.dispatchEvent(new Event('change')); hzOnayKaydet(); }
    else if (HZ.sonuc || HZ.cozum) window.api.hizliKapat();
    else hzKaydet();
  }
});

(async function () {
  D = await window.api.getData();
  tabanAyarla();
  window.api.onDataChanged(d => { if (!KAYIT_BEKLEYEN) veriBirlestir(d); });
  /* pencere yeniden gösterildiğinde formu sıfırla */
  window.api.onMenu(a => { if (a === 'hizli-sifirla') { hzKayitta = false; HZ.adet = 1; HZ.cozum = null; HZ.sonuc = null; HZ.uyari = ''; clearTimeout(hzKapatZaman); veriTazele().then(hzCiz); } });
  hzCiz();
})();
