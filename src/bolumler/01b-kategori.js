'use strict';
/* ============================================================
   HARCAMA KATEGORİLERİ — az ve öz liste + kendi kategorilerin

   Hazır liste 8 kategoridir (KAT_TEMEL). Eskiden ayrı duranlar (KAT_ESKI) kapalı gelir ve
   bir üst kategoride sayılır: kafe → yemek, yakıt → ulaşım…
   Kullanıcının ayarı: D.settings.katAyar = { '<anahtar>': { ad, ik, kelime, durum: 'acik'|'kapali', hedef, ozel } }

   KURAL: kayıtların "kategori" alanı hiçbir zaman toplu değiştirilmez. Kapalı kategori okunurken
   hedefine çevrilir (katCoz); geri açılınca eski kayıtlar kendiliğinden ona döner.
   Ekranlar kategoriye yalnız buradaki fonksiyonlarla bakar.
   ============================================================ */
const KAT_TEMEL = {
  market: ['🛒', 'Market'], yemek: ['🍽', 'Yemek'], ulasim: ['🚕', 'Ulaşım'], fatura: ['🧾', 'Fatura'],
  alisveris: ['🛍', 'Alışveriş'], saglik: ['💊', 'Sağlık'], eglence: ['🎬', 'Eğlence'], diger: ['◆', 'Diğer']
};
const KAT_ESKI = {
  kafe: ['☕', 'Kafe', 'yemek'], yakit: ['⛽', 'Yakıt', 'ulasim'], ev: ['🏠', 'Ev', 'fatura'], kisisel: ['🧴', 'Kişisel bakım', 'saglik'],
  hediye: ['🎁', 'Hediye', 'diger'], egitim: ['📚', 'Eğitim', 'diger'], bagis: ['🤲', 'Bağış / sadaka', 'diger']
};
/* alt kategori içindeyken üst kategorinin adı ikisini de söyler */
const KAT_BIRLESIK = { yemek: ['kafe', 'Yemek & kafe'], ulasim: ['yakit', 'Ulaşım & yakıt'], fatura: ['ev', 'Ev & fatura'], saglik: ['kisisel', 'Sağlık & bakım'] };
const KAT_YENI = '__yeni';      // seçim kutularındaki "＋ Yeni kategori…"

const katHas = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const katAyarlari = () => (typeof D !== 'undefined' && D && D.settings && D.settings.katAyar) || {};
const katAyari = (k) => { const a = katAyarlari(); return katHas(a, k) ? a[k] : null; };
const katTanimli = (k) => katHas(KAT_TEMEL, k) || katHas(KAT_ESKI, k) || !!katAyari(k);
function katAcikMi(k) {
  const a = katAyari(k);
  return a && a.durum ? a.durum === 'acik' : katHas(KAT_TEMEL, k);
}
/* kayıttaki anahtar → bugün geçerli kategori */
function katCoz(k) {
  for (let i = 0; i < 12 && k && katTanimli(k); i++) {
    if (k === 'diger' || katAcikMi(k)) return k;
    k = (katAyari(k) || {}).hedef || (KAT_ESKI[k] || [])[2] || 'diger';
  }
  return 'diger';
}
/* kategorinin kendi adı ve simgesi (kapalı olsa da) */
function katTanim(k) {
  const h = (katHas(KAT_TEMEL, k) && KAT_TEMEL[k]) || (katHas(KAT_ESKI, k) && KAT_ESKI[k]) || ['🏷', 'Kategori'], a = katAyari(k) || {};
  const b = KAT_BIRLESIK[k];
  return [a.ik || h[0], a.ad || (b && !katAcikMi(b[0]) && katCoz(b[0]) === k ? b[1] : h[1])];
}
const katBilgi = (k) => katTanim(katCoz(k));
/* açık kategoriler: hazır → geri açılan → kendi eklediğin → Diğer */
function harcamaKatlari() {
  const l = Object.keys(KAT_TEMEL).concat(Object.keys(KAT_ESKI), Object.keys(katAyarlari()).filter(k => !katHas(KAT_TEMEL, k) && !katHas(KAT_ESKI, k)));
  return l.filter(k => k !== 'diger' && katAcikMi(k)).concat('diger').map(k => [k, katTanim(k)]);
}
const katKapalilar = () => Object.keys(KAT_TEMEL).concat(Object.keys(KAT_ESKI), Object.keys(katAyarlari()).filter(k => !katHas(KAT_TEMEL, k) && !katHas(KAT_ESKI, k)))
  .filter(k => k !== 'diger' && !katAcikMi(k));
const katSecenek = () => harcamaKatlari().map(([k, x]) => [k, x[0] + '  ' + x[1]]).concat([[KAT_YENI, '＋  Yeni kategori…']]);

/* cüzdana giriş kategorileri ayrı bir listedir; orada olmayan her anahtar harcama kategorisidir */
const katGirisMi = (k) => typeof CUZDAN_GIRIS_KAT !== 'undefined' && !!k && katHas(CUZDAN_GIRIS_KAT, k);
const katGoster = (k) => katGirisMi(k) ? k : katCoz(k);
const katHer = (k) => katGirisMi(k) ? CUZDAN_GIRIS_KAT[k] : katBilgi(k);
const katEtiket = (k) => { const x = katHer(k); return x[0] + ' ' + x[1]; };
/* düzenlemede kategori değişmediyse kaydın asıl etiketi (ör. kafe) korunur */
const katKoru = (yeni, eski) => { const y = !yeni || yeni === KAT_YENI ? 'diger' : yeni; return eski && !katGirisMi(y) && !katGirisMi(eski) && katTanimli(eski) && katCoz(eski) === y ? eski : y; };

/* ---------- söylenen cümle / ekstre satırından kendi kategorini tanıma ---------- */
const katSade = (s) => String(s || '').toLocaleLowerCase('tr-TR').replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
function katOzelBul(metin) {
  const s = ' ' + katSade(metin) + ' ';
  let en = null, uz = 0;
  for (const [k] of harcamaKatlari()) {
    const a = katAyari(k); if (!a) continue;
    for (const t0 of String(a.kelime || '').split(/[,;\n]/).concat(a.ozel ? [a.ad] : [])) {
      const t = katSade(t0);
      if (t.length < 2 || t.length <= uz) continue;
      /* kısa kelime tam eşleşir; uzun kelime ek alabilir (mama → mamaya, çocuk → çocuğa) */
      const govde = t.slice(0, -1) + ({ k: '[kg]', p: '[pb]', t: '[td]' }[t.slice(-1)] || t.slice(-1));
      if (new RegExp(t.length <= 3 ? ` ${t} ` : ` ${govde}`).test(s)) { en = k; uz = t.length; }
    }
  }
  return en;
}

/* ---------- ekleme / düzenleme / kaldırma ---------- */
const KAT_SIMGE = [
  [/kahve|kafe|cay/, '☕'], [/yakit|benzin/, '⛽'], [/kedi|kopek|evcil|mama|veteriner|hayvan/, '🐾'], [/cocuk|bebek|oyuncak/, '🧸'], [/spor|gym|fitness/, '🏋'],
  [/tatil|seyahat|gezi|otel|ucak/, '✈️'], [/hediye|dogum/, '🎁'], [/bagis|sadaka|zekat/, '🤲'], [/sigara|tutun/, '🚬'], [/araba|arac|oto|motor/, '🚗'],
  [/kira|ev\b|mobilya/, '🏠'], [/telefon|internet|teknoloji|bilgisayar|elektronik/, '📱'], [/kitap|okul|egitim|kurs|ders/, '📚'], [/giyim|kiyafet|ayakkabi/, '👕'],
  [/bakim|kuafor|berber|kozmetik/, '🧴'], [/oyun/, '🎮'], [/muzik/, '🎵'], [/is\b|ofis/, '💼'], [/sigorta/, '🛡'], [/vergi|ceza/, '🏛'], [/abonelik/, '🔁'], [/aile|anne|baba/, '👪']
];
const katSimgeOner = (ad) => { const s = katSade(ad); const z = KAT_SIMGE.find(([re]) => re.test(s)); return z ? z[1] : '🏷'; };
const katAdTemiz = (ad) => String(ad || '').replace(/[<>&"']/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 24).trim();
function katSimgeTemiz(ik) {
  const s = String(ik || '').replace(/[<>&"'\s]/g, '');
  if (!s) return '';
  try { return [...new Intl.Segmenter('tr').segment(s)][0].segment.slice(0, 16); } catch (_) { return [...s].slice(0, 2).join(''); }
}
function katYaz(k, z) {
  const A = (D.settings.katAyar = D.settings.katAyar || {});
  A[k] = { ...(katHas(A, k) ? A[k] : {}), ...z };
}
/* aynı adda kategori varsa onu döndürür, kapalıysa geri açar, yoksa oluşturur */
function katBul(ad) {
  const s = katSade(ad) || String(ad || '');
  const ayni = (k) => [katTanim(k)[1], (KAT_TEMEL[k] || KAT_ESKI[k] || [])[1]].some(a => a && (katSade(a) || a) === s);
  return harcamaKatlari().map(z => z[0]).find(ayni) || katKapalilar().find(ayni) || null;
}
function katEkle(ad, ek = {}) {
  ad = katAdTemiz(ad);
  if (!ad) return null;
  const var1 = katBul(ad);
  if (var1) {
    const acik = var1 === 'diger' || katAcikMi(var1);
    if (!acik) katYaz(var1, { durum: 'acik' });
    return { k: var1, durum: acik ? 'vardi' : 'acildi' };
  }
  const k = 'o_' + uid();
  katYaz(k, { ozel: true, ad, ik: katSimgeTemiz(ek.ik) || katSimgeOner(ad), kelime: String(ek.kelime || '').trim(), durum: 'acik' });
  return { k, durum: 'yeni' };
}
/* kategori başına kayıt sayısı (kart + cüzdan harcamaları) */
function katKayitSayilari(ham) {
  const m = {}, ekle = (k) => { const a = ham ? (k || 'diger') : katCoz(k); m[a] = (m[a] || 0) + 1; };
  for (const c of (D.cards || [])) for (const r of (kartDefter(c).islemler || [])) if (r.tur === 'harcama' || r.tur === 'iade') ekle(r.kategori);
  for (const n of (D.nakitHarcamalar || [])) if (n.yon !== 'giren' && !cuzdanTransfer(n) && !katGirisMi(n.kategori)) ekle(n.kategori);
  return m;
}
async function katDuzenle(k) {
  const a = k ? katAyari(k) || {} : {}, t = k ? katTanim(k) : ['', ''];
  const r = await modal({
    title: k ? `${t[1]} — kategoriyi düzenle` : 'Yeni kategori', submit: k ? 'Kaydet' : 'Ekle',
    desc: k ? 'Ad değişince eski kayıtlar da yeni adla görünür.' : 'Kart harcamasında, taksitte, cüzdanda, ekstre aktarmada ve hızlı girişte seçebilirsin.',
    fields: [
      { type: 'group', cols: 2, items: [
        { k: 'ad', label: 'Adı', v: t[1], ph: 'Kedi, Çocuk, Tatil…' },
        { k: 'ik', label: 'Simge (boşsa kendim seçerim)', v: k ? t[0] : '', ph: '🐾' }
      ] },
      { k: 'kelime', label: 'Tanınacak kelimeler — virgülle ayır (isteğe bağlı)', v: a.kelime || '', ph: 'mama, veteriner, petshop' }
    ],
    live: () => '<div class="ml-not">Kelimeler, "300 TL mama" deyince ya da ekstreden aktarırken bu kategorinin kendiliğinden seçilmesi içindir.</div>',
    onSubmit: (v) => {
      const ad = katAdTemiz(v.ad);
      if (!ad) { toast('Kategorinin adını yaz', 'err'); return false; }
      const b = katBul(ad);
      if (b && b !== k && (b === 'diger' || katAcikMi(b))) { toast(`"${katTanim(b)[1]}" zaten var`, 'err'); return false; }
      if (k && b && b !== k) { toast(`"${katTanim(b)[1]}" kaldırılanlar arasında — oradan geri ekleyebilirsin`, 'err'); return false; }
    }
  });
  if (!r) return;
  if (!k) {
    const e = katEkle(r.ad, r);
    if (e.durum === 'acildi' && (r.kelime || r.ik)) katYaz(e.k, { ...(r.kelime ? { kelime: r.kelime } : {}), ...(katSimgeTemiz(r.ik) ? { ik: katSimgeTemiz(r.ik) } : {}) });
    touch(); toast(`${katEtiket(e.k)} ${e.durum === 'acildi' ? 'geri açıldı' : 'eklendi'}`, 'ok');
    return;
  }
  const ad = katAdTemiz(r.ad), z = { kelime: r.kelime };
  if (ad !== t[1]) z.ad = ad;
  const ik = katSimgeTemiz(r.ik) || katSimgeOner(ad);
  if (ik !== t[0]) z.ik = ik;
  katYaz(k, z);
  touch(); toast('Kategori güncellendi', 'ok');
}
async function katKaldir(k) {
  const t = katTanim(k), say = katKayitSayilari()[k] || 0;
  const hedefler = harcamaKatlari().filter(z => z[0] !== k);
  const r = await modal({
    title: `${t[1]} — kaldır`, submit: 'Kaldır',
    desc: say ? `Bu kategoride <b class="hl">${say} kayıt</b> var. Kayıtlar silinmez, seçtiğin kategoride sayılır; kategoriyi geri eklersen ona döner.` : 'Bu kategoride kayıt yok. İstediğinde geri ekleyebilirsin.',
    fields: [{ k: 'hedef', label: 'Kayıtları hangi kategoride sayılsın', type: 'select', v: (KAT_ESKI[k] && katCoz(KAT_ESKI[k][2]) !== k) ? katCoz(KAT_ESKI[k][2]) : 'diger', opts: hedefler.map(([a, x]) => [a, x[0] + '  ' + x[1]]) }]
  });
  if (!r) return;
  const once = katAyari(k) ? { ...katAyari(k) } : null;
  katYaz(k, { durum: 'kapali', hedef: r.hedef });
  touch();
  toastGeriAl(`${t[1]} kaldırıldı${say ? ` · ${say} kayıt ${katTanim(r.hedef)[1]} içinde` : ''}`, () => { if (once) D.settings.katAyar[k] = once; else delete D.settings.katAyar[k]; touch(); });
}

/* ---------- Ayarlar kartı ---------- */
function katAyarHTML() {
  const say = katKayitSayilari(), kapali = katKapalilar();
  return `<div class="card" id="katKart"><h3>Harcama Kategorileri<span class="sp"></span><button class="btn sm primary" id="katEkleBtn">+ Kategori ekle</button></h3>
    <div class="muted" style="font-size:11.5px;margin-bottom:12px;line-height:1.6">Kart harcamaları, taksitler, cüzdan, bütçe ve ekstre aktarma bu listeyi kullanır. Kategori kaldırınca kayıtların silinmez.</div>
    <div class="kat-liste">${harcamaKatlari().map(([k, x]) => `<div class="kat-satir"><span class="kat-ik">${esc(x[0])}</span><b>${esc(x[1])}</b><i>${say[k] ? say[k] + ' kayıt' : 'kayıt yok'}</i><span class="sp"></span>
      <button class="btn sm ghost" data-katduz="${esc(k)}">Düzenle</button>${k === 'diger' ? '' : `<button class="btn sm ghost" data-katsil="${esc(k)}" style="color:#ff8d85">Kaldır</button>`}</div>`).join('')}</div>
    ${kapali.length ? `<div class="kat-kapali"><span class="muted">Tek tıkla ekle:</span>${kapali.map(k => { const x = katTanim(k); return `<button type="button" class="kk-cip" data-katac="${esc(k)}" title="Şu an ${esc(katBilgi(k)[1])} içinde sayılıyor">+ ${esc(x[0])} ${esc(x[1])}</button>`; }).join('')}</div>` : ''}
  </div>`;
}
function katAyarBagla(v) {
  const b = $('#katEkleBtn'); if (b) b.onclick = () => katDuzenle();
  $$('[data-katduz]', v).forEach(el => el.onclick = () => katDuzenle(el.dataset.katduz));
  $$('[data-katsil]', v).forEach(el => el.onclick = () => katKaldir(el.dataset.katsil));
  $$('[data-katac]', v).forEach(el => el.onclick = () => { katYaz(el.dataset.katac, { durum: 'acik' }); touch(); toast(`${katEtiket(el.dataset.katac)} eklendi`, 'ok'); });
  if (UI.katGit) { UI.katGit = false; const el = $('#katKart'); if (el) el.scrollIntoView({ block: 'start' }); }
}
document.addEventListener('click', (e) => {
  if (!e.target || !e.target.closest || !e.target.closest('[data-katyonet]')) return;
  UI.katGit = true; VIEW = 'ayar'; render();
});

/* ---------- seçim kutusunda "＋ Yeni kategori…": açık pencereyi kapatmadan yerinde ekle ---------- */
function katYerindeEkle(el, bitti) {
  if (el._katAcik) return;
  el._katAcik = true;
  const kutu = document.createElement('div');
  kutu.className = 'kat-yeni';
  kutu.innerHTML = '<input type="text" maxlength="24" placeholder="Yeni kategorinin adı" autocomplete="off" aria-label="Yeni kategorinin adı"><button type="button" class="btn sm primary">Ekle</button><button type="button" class="btn sm ghost" title="Vazgeç" aria-label="Vazgeç">✕</button>';
  el.style.display = 'none';
  el.after(kutu);
  const inp = kutu.querySelector('input'), [ekle, vaz] = kutu.querySelectorAll('button');
  const kapat = (k) => { kutu.remove(); el.style.display = ''; el._katAcik = false; bitti(k); };
  const tamam = () => {
    const e = katEkle(inp.value);
    if (!e) { inp.focus(); return; }
    if (e.durum !== 'vardi') { save(); toast(`${katEtiket(e.k)} ${e.durum === 'acildi' ? 'geri açıldı' : 'eklendi'}`, 'ok'); }
    kapat(e.k);
  };
  ekle.onclick = tamam;
  vaz.onclick = () => kapat(null);
  /* Enter / Esc pencereyi kaydetmesin ya da kapatmasın; yazılan ad formun değeri sayılmasın */
  kutu.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); tamam(); } else if (e.key === 'Escape') { e.preventDefault(); kapat(null); } });
  for (const t of ['input', 'change']) kutu.addEventListener(t, (e) => e.stopPropagation());
  inp.focus();
}
function katSecimDinle(e) {
  const s = e.target;
  if (!s || s.tagName !== 'SELECT' || !s.querySelector(`option[value="${KAT_YENI}"]`)) return;
  if (s.value !== KAT_YENI) { s._katOnceki = s.value; return; }
  if (e.type !== 'input' && e.type !== 'change') return;
  e.stopImmediatePropagation();
  const once = s._katOnceki || ([...s.options].find(o => o.defaultSelected) || s.options[0]).value;
  s.value = once;
  katYerindeEkle(s, (k) => {
    if (k) {
      document.querySelectorAll('select').forEach(z => {
        const y = z.querySelector(`option[value="${KAT_YENI}"]`);
        if (y && ![...z.options].some(o => o.value === k)) { const x = katTanim(k); y.before(new Option(x[0] + '  ' + x[1], k)); }
      });
      s.value = k; s._katOnceki = k;
    }
    s.focus();
    for (const t of ['input', 'change']) s.dispatchEvent(new Event(t, { bubbles: true }));
  });
}
for (const t of ['focusin', 'pointerdown', 'input', 'change']) document.addEventListener(t, katSecimDinle, true);
