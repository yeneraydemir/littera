'use strict';
/* ============================================================
   NOTLARIM — sekmeli, sınırsız not
   Veri: D.notDefteri = { sekmeler:[{id,ad,renk}], notlar:[{id,sekme,baslik,metin,sabit,olusturma,guncelleme}], aktif }
   Yazarken ekran yeniden çizilmez; kayıt 350 ms gecikmeyle yapılır.
   ============================================================ */
const NOT_RENKLER = [['', 'Renksiz'], ['blue', 'Mavi'], ['green', 'Yeşil'], ['orange', 'Turuncu'], ['purple', 'Mor'], ['pink', 'Pembe'], ['teal', 'Turkuaz'], ['yellow', 'Sarı']];
const NOT_RENK_HEX = { blue: '#0a84ff', green: '#30d158', orange: '#ff9f0a', purple: '#bf5af2', pink: '#ff375f', teal: '#64d2ff', yellow: '#ffd60a' };
let NOT_BEKLEYEN = {};          // kaydedilmemiş yazımlar: { notId: {baslik, metin, guncelleme} }
let notKayitT = null;

function notDefteri() {
  if (!D.notDefteri || typeof D.notDefteri !== 'object') D.notDefteri = {};
  const nd = D.notDefteri;
  if (!Array.isArray(nd.sekmeler)) nd.sekmeler = [];
  if (!Array.isArray(nd.notlar)) nd.notlar = [];
  if (!nd.sekmeler.length) nd.sekmeler.push({ id: uid(), ad: 'Genel', renk: '' });
  if (!nd.aktif || (nd.aktif !== 'tumu' && !nd.sekmeler.some(s => s.id === nd.aktif))) nd.aktif = nd.sekmeler[0].id;
  const ilk = nd.sekmeler[0].id;
  nd.notlar.forEach(x => { if (!nd.sekmeler.some(s => s.id === x.sekme)) x.sekme = ilk; });
  return nd;
}
function notHemenKaydet() {
  if (!notKayitT) return;
  clearTimeout(notKayitT); notKayitT = null;
  const gonderilen = NOT_BEKLEYEN;
  save().then(() => { if (NOT_BEKLEYEN === gonderilen) NOT_BEKLEYEN = {}; });
}
function notKaydetGecikmeli() {
  clearTimeout(notKayitT);
  notKayitT = setTimeout(() => { notKayitT = 1; notHemenKaydet(); }, 350);
}
/* dışarıdan (kur, fiyat taraması) yeni veri geldiğinde henüz gönderilmemiş yazımı kaybetme */
function notBekleyenUygula() {
  if (!D || !Object.keys(NOT_BEKLEYEN).length) return;
  const nd = notDefteri();
  for (const [id, alan] of Object.entries(NOT_BEKLEYEN)) {
    const x = nd.notlar.find(n => n.id === id);
    if (x) Object.assign(x, alan);
  }
}
window.addEventListener('beforeunload', notHemenKaydet);

function notBaslik(n) {
  const b = (n.baslik || '').trim();
  if (b) return b;
  const ilk = (n.metin || '').split('\n').map(s => s.trim()).find(Boolean);
  return ilk ? ilk.slice(0, 80) : 'Yeni not';
}
function notOnizleme(n) {
  const satirlar = (n.metin || '').split('\n').map(s => s.trim()).filter(Boolean);
  if (!(n.baslik || '').trim()) satirlar.shift();
  return satirlar.join(' · ').slice(0, 140);
}
function notZaman(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  if (toISO(d) === toISO(new Date())) return d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  if (toISO(d) === toISO(new Date(Date.now() - DAY))) return 'Dün';
  return d.toLocaleDateString('tr-TR', d.getFullYear() === new Date().getFullYear() ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
}
function notSirala(a, b) { return (b.sabit ? 1 : 0) - (a.sabit ? 1 : 0) || (b.guncelleme || 0) - (a.guncelleme || 0); }
function sekmeNokta(s) { return s && s.renk && NOT_RENK_HEX[s.renk] ? `<i class="not-nokta" style="background:${NOT_RENK_HEX[s.renk]}"></i>` : ''; }

function yeniNot() {
  const nd = notDefteri();
  const sekme = nd.aktif === 'tumu' ? nd.sekmeler[0].id : nd.aktif;
  const simdi = Date.now();
  const n = { id: uid(), sekme, baslik: '', metin: '', sabit: false, olusturma: simdi, guncelleme: simdi };
  nd.notlar.push(n);
  UI.notSecili = n.id; UI.nq = '';
  UI.notOdak = 'notBaslik';
  if (VIEW !== 'notlar') VIEW = 'notlar';
  save(); render();
}

async function sekmeEkle() {
  const nd = notDefteri();
  const r = await modal({ title: 'Yeni sekme', submit: 'Ekle', fields: [
    { type: 'group', cols: 2, items: [
      { k: 'ad', label: 'Sekme adı', ph: 'örn. İş, Fikirler, Alışveriş' },
      { k: 'renk', label: 'Renk', type: 'select', v: '', opts: NOT_RENKLER }
    ] }
  ], onSubmit: v => { if (!v.ad) { toast('Sekmeye bir ad ver', 'warn'); return false; } } });
  if (!r) return;
  const s = { id: uid(), ad: r.ad.slice(0, 40), renk: r.renk || '' };
  nd.sekmeler.push(s); nd.aktif = s.id; UI.notSecili = null;
  touch();
}

async function sekmeDuzenle(id) {
  const nd = notDefteri();
  const s = nd.sekmeler.find(x => x.id === id);
  if (!s) return;
  const say = nd.notlar.filter(n => n.sekme === id).length;
  const p = modal({ title: 'Sekmeyi düzenle', desc: `${say} not`, submit: 'Kaydet', fields: [
    { type: 'group', cols: 2, items: [
      { k: 'ad', label: 'Sekme adı', v: s.ad },
      { k: 'renk', label: 'Renk', type: 'select', v: s.renk || '', opts: NOT_RENKLER }
    ] }
  ], extraHTML: `<div style="margin-top:16px"><button class="btn sm danger" id="sekmeSil" type="button">Sekmeyi sil…</button></div>`,
  onSubmit: v => { if (!v.ad) { toast('Sekme adı boş olamaz', 'warn'); return false; } } });
  let silIstendi = false;
  const silBtn = $('#sekmeSil');
  if (silBtn) silBtn.onclick = () => { silIstendi = true; $('#modalRoot [data-x]')?.click(); };
  const r = await p;
  if (silIstendi) return sekmeSil(id);
  if (!r) return;
  s.ad = r.ad.slice(0, 40); s.renk = r.renk || '';
  touch();
}

async function sekmeSil(id) {
  const nd = notDefteri();
  const s = nd.sekmeler.find(x => x.id === id);
  if (!s) return;
  if (nd.sekmeler.length === 1) { toast('En az bir sekme kalmalı — adını değiştirebilirsin', 'warn'); return; }
  const notlari = nd.notlar.filter(n => n.sekme === id);
  const digerleri = nd.sekmeler.filter(x => x.id !== id);
  let hedef = digerleri[0].id;
  if (notlari.length) {
    const r = await modal({ title: `“${s.ad}” silinsin mi?`, desc: `Bu sekmede ${notlari.length} not var. Notlar ne olsun?`, submit: 'Sekmeyi sil',
      fields: [{ k: 'ne', label: 'Notlar', type: 'select', v: 'tasi:' + hedef,
        opts: [...digerleri.map(x => ['tasi:' + x.id, `“${x.ad}” sekmesine taşı`]), ['sil', 'Notlarla birlikte sil']] }] });
    if (!r) return;
    if (r.ne === 'sil') {
      if (!(await confirmDel(`“${s.ad}” sekmesi ve içindeki ${notlari.length} not silinecek.`))) return;
      nd.notlar = nd.notlar.filter(n => n.sekme !== id);
    } else {
      hedef = r.ne.slice(5);
      notlari.forEach(n => { n.sekme = hedef; });
    }
  } else if (!(await confirmDel(`“${s.ad}” sekmesi silinecek.`))) return;
  nd.sekmeler = digerleri;
  if (nd.aktif === id) nd.aktif = hedef;
  toast('Sekme silindi', 'ok');
  touch();
}

/* ---------- Notlarım: hesap motoru ----------
   "1.000 - 500" → 500 · "X = 500" ya da "kira: 15.000" değişken tanımlar · "X + Y" → 800
   toplam / ortalama → boş satıra kadar üstteki satırlar · önceki → bir üst satırın sonucu
   "1.000 + %18" → 1.180 · "500 * %20" → 100 · "3 x 250" → 750 · ₺ $ € £ ve TL yazılabilir */
const NH_HARF = 'A-Za-zÇĞİÖŞÜçğıöşüÂâÎîÛû_';
const NH_HARF_RE = new RegExp('[' + NH_HARF + ']');
const NH_ADKAR_RE = new RegExp('[' + NH_HARF + '0-9]');
const NH_AD_RE = new RegExp('^[' + NH_HARF + '][' + NH_HARF + '0-9 ]{0,39}$');
const NH_KELIME_RE = new RegExp('^[' + NH_HARF + ']+');
const NH_SEMBOL = { '₺': '₺', tl: '₺', lira: '₺', try: '₺' };
/* döviz ve altın: uygulamanın kenar çubuğundaki güncel kurlarla TL'ye çevrilir */
const NH_BIRIM = { dolar: 'usd', usd: 'usd', '$': 'usd', euro: 'eur', avro: 'eur', eur: 'eur', '€': 'eur',
  sterlin: 'gbp', gbp: 'gbp', pound: 'gbp', '£': 'gbp', 'altın': 'gold', altin: 'gold' };
/* ziynet altınları: has altın karşılığı (gram × 0,916) — kuyumcu satış fiyatı işçilik nedeniyle biraz farklıdır */
const NH_ZIYNET = { 'çeyrek': 1.6067, ceyrek: 1.6067, 'yarım': 3.2133, yarim: 3.2133, tam: 6.4267, 'ziynet': 6.4267, cumhuriyet: 6.6099, ata: 6.6099 };
const NH_NOTR = new Set(['gram', 'gr', 'g', 'adet', 'tane', 'kaç', 'kac']);
const NH_HEDEF = { dolar: ['usd', '$'], usd: ['usd', '$'], '$': ['usd', '$'], euro: ['eur', '€'], avro: ['eur', '€'], '€': ['eur', '€'],
  sterlin: ['gbp', '£'], '£': ['gbp', '£'], 'altın': ['gold', 'gr altın'], altin: ['gold', 'gr altın'], 'gram altın': ['gold', 'gr altın'],
  'çeyrek altın': ['çeyrek', 'çeyrek'], 'yarım altın': ['yarım', 'yarım'], 'tam altın': ['tam', 'tam altın'] };
const NH_BIRIM_AD = { usd: '1 $', eur: '1 €', gbp: '1 £', gold: '1 gr altın' };
/* Ayarlar'da eklenen para birimleri (yen, ¥, bitcoin, btc, ₿…) notlarda da tanınır.
   Çekirdek birimler (dolar, euro, sterlin, altın) yukarıda sabit; diğerleri listeden her değişiklikte kurulur. */
const NH_BIRIM_TABAN = { ...NH_BIRIM }, NH_HEDEF_TABAN = { ...NH_HEDEF };
const nhRegexKac = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
let NH_HEDEF_RE = null, NH_BIRIM_IMZA = null;
function nhBirimTazele() {
  const liste = (typeof KurKaynak !== 'undefined' && typeof D !== 'undefined' && D) ? KurKaynak.liste(D.settings) : [];
  const imza = JSON.stringify(liste);
  if (imza === NH_BIRIM_IMZA && NH_HEDEF_RE) return;
  NH_BIRIM_IMZA = imza;
  for (const k of Object.keys(NH_BIRIM)) delete NH_BIRIM[k];
  for (const k of Object.keys(NH_HEDEF)) delete NH_HEDEF[k];
  Object.assign(NH_BIRIM, NH_BIRIM_TABAN); Object.assign(NH_HEDEF, NH_HEDEF_TABAN);
  for (const e of liste) {
    if (KurKaynak.CEKIRDEK.includes(e.kod)) continue;
    const t = KurKaynak.tanim(e), goster = t.sembol || e.kod;
    const kelimeler = new Set();
    for (const w of t.kelime) { kelimeler.add(w.toLocaleLowerCase('tr')); kelimeler.add(w.toLowerCase()); }
    kelimeler.add(e.kod.toLocaleLowerCase('tr')); kelimeler.add(e.kod.toLowerCase());
    for (const w of kelimeler) {
      if (!w || !NH_KELIME_RE.test(w) || NH_KELIME_RE.exec(w)[0] !== w) continue;   // yalnız harflerden oluşanlar kelime olur
      if (!(w in NH_BIRIM)) NH_BIRIM[w] = e.kod;
      if (!(w in NH_HEDEF)) NH_HEDEF[w] = [e.kod, goster];
    }
    if (t.sembol && [...t.sembol].length === 1 && !(t.sembol in NH_BIRIM) && t.sembol !== '₺') { NH_BIRIM[t.sembol] = e.kod; NH_HEDEF[t.sembol] = [e.kod, t.sembol]; }
    NH_BIRIM_AD[e.kod] = '1 ' + goster;
  }
  const hedefler = Object.keys(NH_HEDEF).sort((a, b) => b.length - a.length).map(nhRegexKac).join('|');
  NH_HEDEF_RE = new RegExp('\\s(?:kaç|kac|→|->)\\s*(' + hedefler + ')\\s*\\??\\s*=?\\s*$', 'i');
}
function nhKur(kod) {
  if (NH_ZIYNET[kod]) { const g = kurTL(D.rates, 'gold'); return g ? g * NH_ZIYNET[kod] : null; }
  return kurTL(D.rates, kod);
}
const NH_ANAHTAR = new Set(['toplam', 'ortalama', 'önceki', 'genel toplam', 'ara toplam']);
const nhKey = (s) => s.trim().replace(/\s+/g, ' ').toLocaleLowerCase('tr');

function nhSayi(t) {
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) return { v: parseFloat(t.replace(/\./g, '').replace(',', '.')) };
  if (/^\d+(,\d+)?$/.test(t)) return { v: parseFloat(t.replace(',', '.')) };
  if (/^\d+\.\d+$/.test(t)) return { v: parseFloat(t), belirsiz: true };   // 3.14 — tarih de olabilir
  return null;
}
function nhBicim(n) {
  const a = Math.abs(n);
  return new Intl.NumberFormat('tr-TR', { maximumFractionDigits: a !== 0 && a < 1 ? 6 : 2 }).format(n);
}
const NH_AY_RE = /(ocak|şubat|mart|nisan|mayıs|haziran|temmuz|ağustos|eylül|ekim|kasım|aralık|yılı|yıl|sene)\s*$/;
function nhTokenle(s, vars, onceki, varSem) {
  const out = []; let sembol = '', etiket = false, i = 0, kur = false, kurYok = false, ziynet = false, bekleyen = null;
  const birimUygula = (kod) => {
    const v = nhKur(kod);
    if (v == null) { kurYok = true; out.push({ k: 'x' }); return; }
    kur = true; if (NH_ZIYNET[kod]) ziynet = true;
    const s0 = son();
    if (s0 && (s0.k === 'n' || s0.k === ')' || s0.k === '%')) out.push({ k: 'o', o: '*' });   // 10 altın = 10 × gram altın
    out.push({ k: 'n', v, d: true });
  };
  const low = s.toLocaleLowerCase('tr');
  const adlar = Object.keys(vars).sort((a, b) => b.length - a.length);
  const son = () => out[out.length - 1];
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    const m = /^\d[\d.,]*/.exec(s.slice(i));
    if (m) {
      const t = m[0].replace(/[.,]+$/, '');
      const n = /^0\d/.test(t) ? null : nhSayi(t);                         // 0532… telefon numarası sayı değil
      const yil = n && /^(19|20)\d\d$/.test(t) && NH_AY_RE.test(low.slice(Math.max(0, i - 14), i));   // "Ekim 2026"
      out.push(n && !yil ? { k: 'n', v: n.v, belirsiz: n.belirsiz } : { k: 'x' });
      i += t.length;
      if (bekleyen) { birimUygula(bekleyen); bekleyen = null; }      // $50 → 50 dolar
      continue;
    }
    if (c === '+') { out.push({ k: 'o', o: '+' }); i++; continue; }
    /* ok işareti işlem değildir: "300.000 -> 308.000", "a --> b", "x <- y", "→ ⇒ =>" hesaplanmaz */
    const ok = /^(?:[-−–—]+>|<[-−–—]+|=>|[→⇒⟶➝➔←⇐])/.exec(s.slice(i));
    if (ok) { out.push({ k: 'x' }); i += ok[0].length; continue; }
    if (c === '-' || c === '−' || c === '–') { out.push({ k: 'o', o: '-' }); i++; continue; }
    if (c === '*' || c === '×' || c === '·') { out.push({ k: 'o', o: '*' }); i++; continue; }
    if (c === '/' || c === '÷') { out.push({ k: 'o', o: '/', bitisik: /\d/.test(s[i - 1] || '') && /\d/.test(s[i + 1] || '') }); i++; continue; }
    if (c === '^') { out.push({ k: 'o', o: '^' }); i++; continue; }
    if (c === '(' || c === ')' || c === '%') { out.push({ k: c }); i++; continue; }
    if (NH_SEMBOL[c]) { sembol = NH_SEMBOL[c]; i++; continue; }
    if (NH_BIRIM[c]) {
      const s0 = son();
      if (/^\s*\d/.test(s.slice(i + 1)) && !(s0 && (s0.k === 'n' || s0.k === ')'))) bekleyen = NH_BIRIM[c];
      else birimUygula(NH_BIRIM[c]);
      i++; continue;
    }
    if (NH_HARF_RE.test(c)) {
      let bul = null;
      if (!NH_ADKAR_RE.test(s[i - 1] || '')) {
        for (const ad of adlar) if (low.startsWith(ad, i) && !NH_ADKAR_RE.test(s[i + ad.length] || '')) { bul = ad; break; }
      }
      const s1 = son();
      if (bul === 'x' && s1 && (s1.k === 'n' || s1.k === ')' || s1.k === '%')) bul = null;   // "3 x 250" çarpmadır
      if (bul) { out.push({ k: 'n', v: vars[bul], d: true }); if (!sembol && varSem && varSem[bul]) sembol = varSem[bul]; i += bul.length; continue; }
      const w = NH_KELIME_RE.exec(s.slice(i))[0];
      const wl = w.toLocaleLowerCase('tr');
      const s0 = son();
      if (NH_ZIYNET[wl] && /^\s+alt[ıi]n/i.test(s.slice(i + w.length))) {        // çeyrek altın, yarım altın…
        birimUygula(wl);
        i += w.length; i += /^\s+alt[ıi]n/i.exec(s.slice(i))[0].length; continue;
      }
      if (NH_BIRIM[wl]) { birimUygula(NH_BIRIM[wl]); i += w.length; continue; }
      if (NH_NOTR.has(wl)) { i += w.length; continue; }
      if (wl === 'önceki' && onceki != null) out.push({ k: 'n', v: onceki, d: true });
      else if (wl === 'x' && s0 && (s0.k === 'n' || s0.k === ')' || s0.k === '%')) out.push({ k: 'o', o: '*' });
      else if (NH_SEMBOL[wl]) sembol = NH_SEMBOL[wl];
      else etiket = true;
      i += w.length; continue;
    }
    i++;   // : ; ' " ! ? gibi işaretler yok sayılır
  }
  if (kur) sembol = '₺';
  return { out, sembol, etiket, kur, kurYok, ziynet };
}
function nhDegerlendir(t) {
  if (!t.length || t.some(x => x.k === 'x')) return null;
  let p = 0, islem = false;
  const bak = () => t[p];
  const deger = (r) => r.y ? r.v / 100 : r.v;
  const yuzdeMi = (v) => { if (bak() && bak().k === '%') { p++; return { v, y: true }; } return { v, y: false }; };
  function birincil() {
    const k = bak(); if (!k) throw 0;
    if (k.k === '%') { p++; const n = bak(); if (!n || n.k !== 'n') throw 0; p++; return { v: n.v, y: true }; }
    if (k.k === 'n') { p++; return yuzdeMi(k.v); }
    if (k.k === '(') { p++; const r = ifade(); if (!bak() || bak().k !== ')') throw 0; p++; return yuzdeMi(deger(r)); }
    throw 0;
  }
  function tekli() {
    const k = bak();
    if (k && k.k === 'o' && (k.o === '-' || k.o === '+')) { p++; const r = tekli(); return { v: k.o === '-' ? -r.v : r.v, y: r.y }; }
    return birincil();
  }
  function us() {
    const a = tekli(); const k = bak();
    if (k && k.k === 'o' && k.o === '^') { p++; islem = true; const b = us(); return { v: Math.pow(deger(a), deger(b)), y: false }; }
    return a;
  }
  function carpim() {
    let a = us();
    for (;;) {
      const k = bak(); if (!k || k.k !== 'o' || (k.o !== '*' && k.o !== '/')) return a;
      p++; islem = true; const b = us();
      if (k.o === '*') a = { v: deger(a) * deger(b), y: false };
      else { if (deger(b) === 0) throw 0; a = { v: deger(a) / deger(b), y: false }; }
    }
  }
  function ifade() {
    let a = carpim();
    for (;;) {
      const k = bak(); if (!k || k.k !== 'o' || (k.o !== '+' && k.o !== '-')) return a;
      p++; islem = true; const b = carpim();
      const av = deger(a), bv = b.y ? av * b.v / 100 : deger(b);   // 1.000 + %18 → 1.180
      a = { v: k.o === '+' ? av + bv : av - bv, y: false };
    }
  }
  try {
    const r = ifade();
    if (p !== t.length) return null;
    const v = deger(r);
    return isFinite(v) ? { v, islem } : null;
  } catch (_) { return null; }
}
/* her satır için { v, tur: ifade|atama|toplam, goster, sembol } ya da null */
/* madde satırı: "☐ metin" / "☑ metin" (başta girinti olabilir) */
const NOT_MADDE_RE = /^([ \t]*)([☐☑])([ \u2003]?)/;
const NOT_MADDE_ON = '☐\u2003';   /* kutu + geniş boşluk: yuvarlak kutu ile metin arasında Apple Notlar'daki gibi pay kalır */
function notHesapla(metin) {
  nhBirimTazele();
  const vars = {}, varSem = {}; let onceki = null; let blok = []; let blokSembol = '';
  const hesapla = (t) => {
    t = t.replace(NOT_MADDE_RE, '').trim();
    const lw = nhKey(t.replace(/[:=]\s*$/, ''));
    const tm = /^(genel |ara )?(toplam|ortalama)$/.exec(lw);
    if (tm) {
      if (!blok.length) return null;
      const top = blok.reduce((a, b) => a + b, 0);
      const v = tm[2] === 'ortalama' ? top / blok.length : top;
      onceki = v;
      return { v, tur: 'toplam', goster: true, sembol: blokSembol };
    }
    /* "11.000 TL kaç dolar" · "400.000 → altın" : TL'yi başka birime çevir */
    const hm = NH_HEDEF_RE.exec(' ' + t);
    if (hm) {
      const hedef = NH_HEDEF[hm[1].toLocaleLowerCase('tr')] || NH_HEDEF[hm[1].toLowerCase()] || NH_HEDEF[hm[1]];
      const govde = (' ' + t).slice(0, hm.index).trim();
      const tk = nhTokenle(govde, vars, onceki, varSem);
      const r = nhDegerlendir(tk.out);
      if (!r) return null;
      const birim = nhKur(hedef[0]);
      if (!birim) return { tur: 'hata', goster: true, mesaj: 'kur yok — internete bağlanınca gelir' };
      const v = r.v / birim; onceki = v;
      return { v, tur: 'ifade', goster: true, sembol: hedef[1], kur: true, ziynet: !!NH_ZIYNET[hedef[0]] };
    }
    const am = /^([^=:]+?)\s*[=:]\s*(.+)$/.exec(t);
    if (am && NH_AD_RE.test(am[1].trim()) && !NH_ANAHTAR.has(nhKey(am[1]))) {
      const tk = nhTokenle(am[2], vars, onceki, varSem);
      const r = tk.etiket ? null : nhDegerlendir(tk.out);
      if (r) {
        vars[nhKey(am[1])] = r.v; varSem[nhKey(am[1])] = tk.sembol; blok.push(r.v); onceki = r.v; if (tk.sembol) blokSembol = tk.sembol;
        return { v: r.v, tur: 'atama', goster: r.islem || tk.out.some(x => x.d), sembol: tk.sembol, kur: tk.kur, ziynet: tk.ziynet };
      }
    }
    const esit = /=\s*$/.test(t);                                         // "50 dolar =" → sonucu mutlaka göster
    const tk = nhTokenle(t.replace(/=\s*$/, ''), vars, onceki, varSem);
    if (tk.etiket && tk.out.some(x => x.belirsiz || x.bitisik)) return null;   // 12.10 toplantı, 12/10 gibi tarihler
    if (tk.kurYok && (esit || tk.out.some(x => x.k === 'o'))) return { tur: 'hata', goster: true, mesaj: 'kur yok — internete bağlanınca gelir' };
    const r = nhDegerlendir(tk.out);
    if (!r) return null;
    blok.push(r.v); onceki = r.v; if (tk.sembol) blokSembol = tk.sembol;
    return { v: r.v, tur: 'ifade', goster: esit || tk.kur || r.islem || tk.out.some(x => x.d), sembol: tk.sembol, kur: tk.kur, ziynet: tk.ziynet };
  };
  return metin.split('\n').map(ham => {
    const t = ham.replace(NOT_MADDE_RE, '').trim();
    if (!t) { blok = []; blokSembol = ''; return null; }
    /* sonucu satıra yazılmış satır: "11.000 - altın ≈ 5.000,00 ₺ ödenecek"
       solu yeniden hesaplanır; yazılı rakam eskidiyse yanında güncel değer gösterilir */
    const am = /^([^=:]+?)\s*[=:]/.exec(t);
    const atamaMi = am && NH_AD_RE.test(am[1].trim()) && !NH_ANAHTAR.has(nhKey(am[1]));
    const ym = atamaMi ? null : NH_YAZILI_RE.exec(ham);
    if (ym) {
      const r = hesapla(ym[1].trim());
      if (r && r.tur !== 'hata') {
        const isaretBas = ym[1].length + (ym[2].length - ym[2].trimStart().length);
        const sayiBas = ym[1].length + ym[2].length;
        const sayiBit = sayiBas + ym[3].length;
        return { ...r, goster: true, yazili: { bas: isaretBas, bit: sayiBit + ym[4].length, sayiBas, sayiBit }, eski: ym[3] !== nhBicim(r.v) };
      }
    }
    return hesapla(t);
  });
}
/* yazılı sonuç: "≈ 125.000,50 ₺". Rakamın arasına yanlışlıkla boşluk girmişse ("≈ 1 25.000,50")
   bütünü tek sonuç sayılır — eskiyse tamamı çizilir ve tek tıkla doğru rakamla değişir. */
const NH_YAZILI_RE = /^(.*?[^\s=≈])(\s*[=≈]\s*)(-?\d[\d.]*(?:,\d+)?(?:[ \t  ]+\d{1,3}(?:\.\d{3})+(?:,\d+)?)*)((?:\s*(?:₺|TL|\$|€|£|gr altın|tam altın|yarım|çeyrek)(?![A-Za-zÇĞİÖŞÜçğıöşü]))?)/;

/* ---------- yazarken 1000 → 1.000 ----------
   Yalnızca imlecin bulunduğu sayıya dokunur; ⌘Z ile geri alınabilir.
   Tarih (12.10.2026), saat (14:30), 0 ile başlayan numara ve "Ekim 2026" gibi yıllar bozulmaz. */
let NH_ONCEKI = '', NH_BICIMDE = false;
function nhCanliBicim(met, e) {
  if (!D.notDefteri || D.notDefteri.otoBicim === false) return;
  const ekle = e.inputType === 'insertText' && /^\d$/.test(e.data || '');
  const sil = /^delete/.test(e.inputType || '');
  if (!ekle && !sil) return;
  const s = met.value, c = met.selectionStart;
  if (c !== met.selectionEnd) return;
  let a = c, b = c;
  while (a > 0 && /[\d.]/.test(s[a - 1])) a--;
  while (b < s.length && /[\d.]/.test(s[b])) b++;
  while (a < b && s[a] === '.') a++;
  while (b > a && s[b - 1] === '.') b--;
  if (a >= b || c < a) return;
  const tok = s.slice(a, b);
  const once = s[a - 1] || '', sonra = s[b] || '';
  if (NH_ADKAR_RE.test(once) || ',:/'.includes(once) && once !== '' || sonra === ':' || sonra === '/') return;
  if (/^0\d/.test(tok)) return;                       // 0532…, 007
  const rakam = tok.replace(/\./g, '');
  if (rakam.length > 15) return;                      // IBAN, kart no
  const eski = NH_ONCEKI;
  let ea = Math.min(a, eski.length), eb = ea;
  while (ea > 0 && /[\d.]/.test(eski[ea - 1])) ea--;
  while (eb < eski.length && /[\d.]/.test(eski[eb])) eb++;
  const eRaw = eski.slice(ea, eb);
  if (ekle && eRaw.endsWith('.') && eb === c - 1) return;              // "12." + 1 → kullanıcı nokta koydu: tarih / ondalık
  const eTok = eRaw.replace(/^\.+|\.+$/g, '');
  if (tok.includes('.') && !eTok.includes('.')) return;
  if (eTok && !/^\d+$/.test(eTok) && !/^\d{1,3}(\.\d{3})+$/.test(eTok)) return;   // tarih vb.
  if (sil && eTok.replace(/\./g, '') === rakam) return;   // yalnızca nokta silindi
  if (rakam.length === 4 && +rakam >= 1900 && +rakam <= 2099 &&
      /(ocak|şubat|mart|nisan|mayıs|haziran|temmuz|ağustos|eylül|ekim|kasım|aralık|yılı|yıl|sene)\s*$/.test(s.slice(Math.max(0, a - 14), a).toLocaleLowerCase('tr'))) return;
  const yeni = rakam.length < 4 ? rakam : rakam.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  if (yeni === tok) return;
  let yc;
  if (c >= b) yc = c + (yeni.length - tok.length);
  else {
    const solRakam = s.slice(a, c).replace(/\./g, '').length;
    let say = 0; yc = a;
    while (say < solRakam && yc < a + yeni.length) { if (yeni[yc - a] !== '.') say++; yc++; }
  }
  met.setSelectionRange(a, b);
  document.execCommand('insertText', false, yeni);
  met.setSelectionRange(yc, yc);
}
let NOT_RO = null;
function nhKurAciklama(ziynet) {
  const r = D.rates || {};
  nhBirimTazele();
  const ekler = (typeof KurKaynak !== 'undefined' ? KurKaynak.liste(D.settings) : []).map(e => e.kod).filter(k => !KurKaynak.CEKIRDEK.includes(k));
  const satir = ['usd', 'eur', 'gbp', 'gold', ...ekler].map(k => { const v = kurTL(r, k); return v ? `${NH_BIRIM_AD[k] || '1 ' + k} = ${nhBicim(v)} ₺` : null; }).filter(Boolean);
  return satir.join(' · ') + (r.at ? ` — kurlar ${ago(r.at)} güncellendi` : '') +
    (ziynet ? '\nÇeyrek/yarım/tam: has altın karşılığı, kuyumcu fiyatı biraz farklı olabilir' : '') + '\nKopyalamak için tıkla';
}

function notHesapYardim() {
  modal({ title: 'Notlarda hesap', submit: 'Tamam', wide: true, fields: [], desc: `
    <div class="nh-yardim">
      <div><code>1.000 - 500</code><span>satırın sonunda <b class="nh-ornek">= 500</b> görünür</span></div>
      <div><code>X = 500</code><code>kira: 15.000</code><span>değişken tanımlar (harf ya da kelime)</span></div>
      <div><code>X + Y</code><code>kira * 12</code><span>değişkenlerle işlem</span></div>
      <div><code>Market 1.250 + yol 300</code><span>aradaki kelimeler etiket sayılır</span></div>
      <div><code>1.000 + %18</code><code>500 * %20</code><span>yüzde ekle / yüzdesini al</span></div>
      <div><code>3 x 250</code><code>2 ^ 10</code><code>(1 + 2) * 3</code><span>çarpma, üs, parantez</span></div>
      <div><code>toplam</code><code>ortalama</code><span>boş satıra kadar üstteki satırları toplar</span></div>
      <div><code>önceki * 2</code><span>bir üst satırın sonucu</span></div>
      <div><code>50 dolar =</code><code>$50</code><code>100 euro + 20 sterlin</code><span>güncel kurla TL karşılığı <b style="color:#ffcc66">≈ …₺</b></span></div>
      <div><code>11.000 - 10 altın</code><code>2 çeyrek altın</code><code>tam altın</code><span>gram altın kuruyla (çeyrek/yarım/tam has altın karşılığı)</span></div>
      <div><code>11.000 TL kaç dolar</code><code>400.000 kaç altın</code><span>TL'yi dövize / altına çevir</span></div>
      <div><code>100¥</code><code>0,5 btc</code><code>2 ETH + 100 dolar</code><code>5.000 TL kaç yen</code><span>Ayarlar → <b>Döviz, Altın ve Kripto</b>'ya eklediğin her birim (sembolü, kodu, adı) tanınır</span></div>
    </div>
    <p style="margin-top:12px">Sayılar yazarken kendiliğinden <b>1.000</b> biçimine girer (⌘Z geri alır). Ondalık için virgül: <code>2,5</code>.
    <b>Sonucun sağına yazmak için</b> sonuca tıkla ya da satır sonundayken <b>→</b> veya <b>Tab</b>'a bas: sonuç satıra yazılır, devamına istediğini yazarsın.
    Kur değişip yazılı rakam eskirse üstü çizilir, yanında güncel değer çıkar; ona tıklayınca rakam güncellenir.
    Kopyalamak için <b>⌘ + tık</b>. İmleç bir satırdayken kullanılan kurlar alt çubukta görünür. Araç çubuğundaki <b>= Hesap</b> ve <b>1.000</b> düğmeleriyle kapatılabilir.</p>` });
}

function vNotlar(v) {
  notBekleyenUygula();
  const nd = notDefteri();
  /* ilk sürümde madde "☐ " (dar boşluk) ile yazılıyordu → yuvarlak kutu metne değmesin diye geniş boşluk */
  if (!nd.maddeV2) {
    nd.notlar.forEach(n => { if (n.metin && /[☐☑]/.test(n.metin)) n.metin = n.metin.replace(/^([ \t]*)([☐☑]) /gm, '$1$2\u2003'); });
    nd.maddeV2 = true; save();
  }
  // boş bırakılmış notları sessizce temizle (açık olan hariç)
  nd.notlar = nd.notlar.filter(n => n.id === UI.notSecili || (n.baslik || '').trim() || (n.metin || '').trim());

  const sekmeAd = Object.fromEntries(nd.sekmeler.map(s => [s.id, s]));
  const q = (UI.nq || '').trim().toLocaleLowerCase('tr');
  let liste = nd.notlar.filter(n => nd.aktif === 'tumu' || n.sekme === nd.aktif);
  if (q) liste = liste.filter(n => ((n.baslik || '') + '\n' + (n.metin || '')).toLocaleLowerCase('tr').includes(q));
  liste.sort(notSirala);
  if (!UI.notSecili || !liste.some(n => n.id === UI.notSecili)) UI.notSecili = liste[0] ? liste[0].id : null;
  const secili = nd.notlar.find(n => n.id === UI.notSecili) || null;

  head('Notlarım', `${nd.notlar.length} not · ${nd.sekmeler.length} sekme`,
    `<button class="btn sm" id="nSekmeEkle">+ Sekme</button><button class="btn sm primary" id="nYeni">+ Not</button>`);

  // dışarıdan gelen yenilemede imleci koru
  const odak = document.activeElement;
  const odakId = odak && odak.id && v.contains(odak) ? odak.id : null;
  const secim = odakId && 'selectionStart' in odak ? [odak.selectionStart, odak.selectionEnd] : null;
  const metinKaydir = $('#notMetin')?.scrollTop || 0;

  const sayAll = nd.notlar.length;
  const sekmeHTML = `<button class="not-sekme ${nd.aktif === 'tumu' ? 'on' : ''}" data-sekme="tumu">Tümü<span class="say">${sayAll}</span></button>` +
    nd.sekmeler.map(s => {
      const c = nd.notlar.filter(n => n.sekme === s.id).length;
      return `<button class="not-sekme ${nd.aktif === s.id ? 'on' : ''}" data-sekme="${s.id}" draggable="true" title="Çift tıkla: düzenle · sürükle: sırala">
        ${sekmeNokta(s)}<span class="ad">${esc(s.ad)}</span><span class="say">${c}</span>
        <span class="not-sekme-ayar" data-sekme-ayar="${s.id}" title="Düzenle / sil">⋯</span></button>`;
    }).join('') + `<button class="not-sekme ekle" id="nSekmeEkle2" title="Yeni sekme">+</button>`;

  const listeHTML = liste.length ? liste.map(n => {
    const s = sekmeAd[n.sekme];
    return `<div class="not-satir ${n.id === UI.notSecili ? 'on' : ''}" data-not="${n.id}" draggable="true">
      <div class="not-satir-ust">${n.sabit ? `<span class="not-pin" title="Sabitlendi">${NOT_PIN}</span>` : ''}<b>${esc(notBaslik(n))}</b></div>
      <div class="not-satir-alt"><span class="zaman">${notZaman(n.guncelleme)}</span><span class="on-iz">${esc(notOnizleme(n)) || '<i>Ek metin yok</i>'}</span></div>
      ${nd.aktif === 'tumu' && s ? `<div class="not-satir-sekme">${sekmeNokta(s)}${esc(s.ad)}</div>` : ''}
    </div>`;
  }).join('') : `<div class="empty" style="padding-top:40px">${'<div class="ico">' + IC.not + '</div>'}<p>${q ? 'Aramaya uyan not yok.' : 'Bu sekmede henüz not yok.<br><span class="link" id="nBosYeni">İlk notu yaz</span>'}</p></div>`;

  const duzenHTML = secili ? `
      <div class="not-arac">
        <select id="notSekme" title="Sekme">${nd.sekmeler.map(s => `<option value="${s.id}" ${s.id === secili.sekme ? 'selected' : ''}>${esc(s.ad)}</option>`).join('')}</select>
        <span class="muted not-durum" id="notDurum">${secili.guncelleme ? 'Düzenlendi · ' + notZaman(secili.guncelleme) : ''}</span>
        <span style="flex:1"></span>
        <button class="btn sm ghost" id="notMadde" title="Madde (yapılacak) ekle/kaldır · ⌘⇧L — yuvarlağa tıklayınca tiklenir"><svg class="not-madde-ikon" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><circle cx="8" cy="8" r="6.6" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M5.1 8.2l2 2 3.9-4.2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>Madde</button>
        <button class="btn sm ghost not-ac ${nd.hesap !== false ? 'on' : ''}" id="notHesapAc" title="Satırdaki işlemlerin sonucunu göster (1.000 - 500, X + Y, toplam…)">= Hesap</button>
        <button class="btn sm ghost not-ac ${nd.otoBicim !== false ? 'on' : ''}" id="notBicimAc" title="Yazarken 1000 → 1.000">1.000</button>
        <button class="btn sm ghost ${secili.sabit ? 'on' : ''}" id="notSabit" title="Listede en üstte tut">${NOT_PIN}${secili.sabit ? 'Sabitlendi' : 'Sabitle'}</button>
        <button class="btn sm ghost" id="notKopya" title="Notu panoya kopyala">Kopyala</button>
        <button class="btn sm danger" id="notSil" title="Notu sil">Sil</button>
      </div>
      <input type="text" id="notBaslik" class="not-baslik" placeholder="Başlık" value="${esc(secili.baslik || '')}" autocomplete="off" spellcheck="false">
      <div class="not-yazi" id="notYazi">
        <textarea id="notMetin" class="not-metin" placeholder="Yazmaya başla…  ·  1.000 - 500  ·  X = 500  ·  toplam  ·  [] madde  ·  -üstü çizili-" spellcheck="false">${esc(secili.metin || '')}</textarea>
        <div class="not-katman" aria-hidden="true"><div class="not-katman-ic" id="notKatman"></div></div>
      </div>
      <div class="not-alt"><span id="notSay"></span><span class="not-satir-bilgi" id="notSatirBilgi"></span><span class="link" id="notYardim">Hesap nasıl yapılır?</span><span>Oluşturuldu ${secili.olusturma ? new Date(secili.olusturma).toLocaleString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'}</span></div>`
    : `<div class="empty" style="margin:auto"><div class="ico">${IC.not}</div><p>Bir not seç ya da <span class="link" id="nBosYeni2">yeni not</span> yaz.<br><span style="font-size:11px">⌘N yeni not</span></p></div>`;

  v.innerHTML = `
  <div class="not-sayfa">
    <div class="not-sekmeler" id="notSekmeler">${sekmeHTML}</div>
    <div class="not-alan">
      <div class="card not-liste-kart">
        <div class="search not-ara"><input type="search" id="nqAra" placeholder="Notlarda ara" value="${esc(UI.nq || '')}"></div>
        <div class="not-liste" id="notListe">${listeHTML}</div>
      </div>
      <div class="card not-duzen">${duzenHTML}</div>
    </div>
  </div>`;

  /* ---- olaylar ---- */
  ['#nYeni', '#nBosYeni', '#nBosYeni2'].forEach(s => { const el = $(s); if (el) el.onclick = yeniNot; });
  ['#nSekmeEkle', '#nSekmeEkle2'].forEach(s => { const el = $(s); if (el) el.onclick = sekmeEkle; });
  wireSearch('nqAra', 'nq');

  let surukSekme = null, surukNot = null;
  $$('.not-sekme[data-sekme]', v).forEach(el => {
    const id = el.dataset.sekme;
    el.onclick = (e) => {
      if (e.target.closest('[data-sekme-ayar]')) { e.stopPropagation(); sekmeDuzenle(e.target.closest('[data-sekme-ayar]').dataset.sekmeAyar); return; }
      if (nd.aktif === id) return;
      nd.aktif = id; UI.notSecili = null; save(); render();
    };
    if (id !== 'tumu') el.ondblclick = () => sekmeDuzenle(id);
    el.addEventListener('dragstart', e => { surukSekme = id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'sekme'); });
    el.addEventListener('dragover', e => { if (surukSekme && id !== 'tumu' && surukSekme !== id || surukNot) { e.preventDefault(); el.classList.add('hedef'); } });
    el.addEventListener('dragleave', () => el.classList.remove('hedef'));
    el.addEventListener('drop', e => {
      e.preventDefault(); el.classList.remove('hedef');
      if (surukNot && id !== 'tumu') {
        const n = nd.notlar.find(x => x.id === surukNot);
        if (n && n.sekme !== id) { n.sekme = id; toast(`Not “${sekmeAd[id].ad}” sekmesine taşındı`, 'ok'); touch(); }
      } else if (surukSekme && id !== 'tumu' && surukSekme !== id) {
        const a = nd.sekmeler.findIndex(x => x.id === surukSekme), b = nd.sekmeler.findIndex(x => x.id === id);
        const [s] = nd.sekmeler.splice(a, 1); nd.sekmeler.splice(b, 0, s); touch();
      }
      surukSekme = surukNot = null;
    });
    el.addEventListener('dragend', () => { surukSekme = null; });
  });

  $$('.not-satir', v).forEach(el => {
    el.onclick = () => { if (UI.notSecili === el.dataset.not) return; notHemenKaydet(); UI.notSecili = el.dataset.not; render(); };
    el.addEventListener('dragstart', e => { surukNot = el.dataset.not; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'not'); });
    el.addEventListener('dragend', () => { surukNot = null; $$('.not-sekme.hedef', v).forEach(x => x.classList.remove('hedef')); });
  });

  if (!secili) return;
  const bas = $('#notBaslik'), met = $('#notMetin'), sayEl = $('#notSay');
  const sayGuncelle = () => {
    const t = met.value;
    const k = (t.trim().match(/\S+/g) || []).length;
    sayEl.textContent = `${fmtNum(k, 0)} kelime · ${fmtNum(t.length, 0)} karakter`;
  };
  sayGuncelle();
  const satirGuncelle = () => {
    const satir = $(`.not-satir[data-not="${secili.id}"]`, v);
    if (!satir) return;
    satir.querySelector('b').textContent = notBaslik(secili);
    const oi = satir.querySelector('.on-iz'); const t = notOnizleme(secili);
    if (t) oi.textContent = t; else oi.innerHTML = '<i>Ek metin yok</i>';
    satir.querySelector('.zaman').textContent = notZaman(secili.guncelleme);
    const liste = $('#notListe'); if (liste && !secili.sabit && liste.firstElementChild !== satir) {
      // en son düzenlenen, sabitlerin hemen altına çıkar
      const ilkSabitsiz = [...liste.children].find(c => !c.querySelector('.not-pin'));
      if (ilkSabitsiz && ilkSabitsiz !== satir) liste.insertBefore(satir, ilkSabitsiz);
    }
  };
  const degisti = () => {
    secili.baslik = bas.value; secili.metin = met.value; secili.guncelleme = Date.now();
    NOT_BEKLEYEN[secili.id] = { baslik: secili.baslik, metin: secili.metin, guncelleme: secili.guncelleme };
    $('#notDurum').textContent = 'Kaydediliyor…';
    notKaydetGecikmeli();
    clearTimeout(degisti.t); degisti.t = setTimeout(() => { const d = $('#notDurum'); if (d) d.textContent = 'Kaydedildi · ' + notZaman(secili.guncelleme); }, 500);
    satirGuncelle();
  };
  bas.addEventListener('input', degisti);
  /* hesap katmanı: metni bu katman çizer (yazı alanının metni şeffaf, imleç ve seçim ondan gelir).
     Böylece satıra yazılmış sonuçlar renkli görünür, yazılmamış sonuçlar satırın sağında belirir. */
  const yazi = $('#notYazi'), katman = $('#notKatman');
  let sonSonuc = [];
  const katmanKaydir = () => { katman.style.transform = `translateY(${-met.scrollTop}px)`; };
  const sanal = (r, i) => {
    if (r.tur === 'hata') return `<span class="not-sonuc hata" data-satir="${i}">${esc(r.mesaj)}</span>`;
    const d = nhBicim(r.v) + (r.sembol ? ' ' + r.sembol : '');
    const isaret = r.tur === 'toplam' ? 'Σ' : r.kur ? '≈' : '=';
    return `<span class="not-sonuc ${r.tur}${r.kur ? ' kur' : ''}" data-satir="${i}" data-kopya="${esc(nhBicim(r.v))}">${isaret} ${esc(d)}</span>`;
  };
  /* her karakterin süsü: madde kutusu (mk), tiklenmiş madde metni (mb), -çizili- metin (ci: tire, cz: metin) */
  const dekor = (l) => {
    const k = new Array(l.length).fill('');
    const m = NOT_MADDE_RE.exec(l);
    if (m) {
      const p = m[1].length, on = m[2] === '☑';
      k[p] = on ? 'mk on' : 'mk';
      if (on) for (let j = p + 1 + m[3].length; j < l.length; j++) k[j] = 'mb';
    }
    const re = /(^|[\s(])-([^\s-](?:[^\n-]*[^\s-])?)-(?=$|[\s.,;:!?)])/g;
    let x;
    while ((x = re.exec(l))) {
      if (!/[A-Za-zÇĞİÖŞÜçğıöşüÂâÎîÛû]/.test(x[2])) continue;          // "-5-" gibi sayılar çizilmez
      const b = x.index + x[1].length, e = b + x[2].length + 2;
      for (let j = b; j < e; j++) k[j] = (k[j] ? k[j] + ' ' : '') + (j === b || j === e - 1 ? 'ci' : 'cz');
    }
    return k;
  };
  const parca = (l, k, a, b, satir) => {
    let h = '', i = a;
    while (i < b) {
      let j = i; while (j < b && k[j] === k[i]) j++;
      const t = esc(l.slice(i, j));
      h += k[i] ? `<span class="${k[i].split(' ').map(z => 'nd-' + z).join(' ')}"${k[i].startsWith('mk') ? ` data-mk="${satir}"` : ''}>${t}</span>` : t;
      i = j;
    }
    return h;
  };
  const katmanCiz = () => {
    if (!katman.isConnected) return;
    const acik = nd.hesap !== false;
    yazi.classList.add('renkli');                 // katman hep çizer: maddeler ve çizili metin hesap kapalıyken de görünür
    const sonuc = acik ? notHesapla(met.value) : [];
    sonSonuc = sonuc;
    const satirlar = met.value.split('\n');
    let html = '';
    satirlar.forEach((l, i) => {
      const r = sonuc[i], k = dekor(l);
      if (r && r.yazili) {
        const y = r.yazili;
        html += parca(l, k, 0, y.bas, i) +
          `<span class="not-yazili ${r.tur}${r.kur ? ' kur' : ''}${r.eski ? ' eski' : ''}" data-kopya="${esc(nhBicim(r.v))}">${parca(l, k, y.bas, y.bit, i)}</span>` +
          parca(l, k, y.bit, l.length, i);
        if (r.eski) html += `<span class="not-sonuc guncel${r.kur ? ' kur' : ''}" data-satir="${i}" data-kopya="${esc(nhBicim(r.v))}">→ ${esc(nhBicim(r.v) + (r.sembol ? ' ' + r.sembol : ''))}</span>`;
      } else {
        html += parca(l, k, 0, l.length, i);
        if (r && r.goster) html += sanal(r, i);
      }
      if (i < satirlar.length - 1) html += '\n';
    });
    katman.innerHTML = html + '\n';
    katman.style.width = met.clientWidth + 'px';
    katmanKaydir();
    satirBilgiGuncelle();
  };
  met.addEventListener('scroll', katmanKaydir);
  if (NOT_RO) NOT_RO.disconnect();
  NOT_RO = new ResizeObserver(() => requestAnimationFrame(katmanCiz)); NOT_RO.observe(met);

  /* sonucu satıra yaz: sonucun üstüne/sağına tıkla, ya da satır sonundayken → veya Tab.
     Sonra sağına istediğini yazabilirsin. Eskimiş sonuçta aynı hareket rakamı günceller. */
  const satirBaslangic = (i) => met.value.split('\n').slice(0, i).reduce((a, l) => a + l.length + 1, 0);
  const sonucuYaz = (i) => {
    const r = sonSonuc[i];
    if (!r || !r.goster || r.tur === 'hata') return false;
    const bas = satirBaslangic(i);
    const l = met.value.split('\n')[i];
    if (r.yazili) {
      if (!r.eski) return false;
      met.setSelectionRange(bas + r.yazili.sayiBas, bas + r.yazili.sayiBit);
      document.execCommand('insertText', false, nhBicim(r.v));
      const son = bas + met.value.split('\n')[i].length;
      met.setSelectionRange(son, son);
      return true;
    }
    const deger = nhBicim(r.v) + (r.sembol ? ' ' + r.sembol : '');
    const isaret = r.tur === 'toplam' ? '=' : r.kur ? '≈' : '=';
    const bosluk = /\s$/.test(l) ? '' : ' ';
    const ek = /[=≈]\s*$/.test(l) ? bosluk + deger + ' ' : bosluk + isaret + ' ' + deger + ' ';
    met.setSelectionRange(bas + l.length, bas + l.length);
    document.execCommand('insertText', false, ek);
    return true;
  };
  const noktadakiSonuc = (x, y, secici) => [...katman.querySelectorAll(secici)].find(el => {
    const r = el.getBoundingClientRect();
    return x >= r.left - 4 && y >= r.top && y <= r.bottom;     // sonucun üstü ya da sağı
  });
  met.addEventListener('mousedown', async (e) => {
    if (e.metaKey) {                                             // ⌘ + tık: kopyala
      const s = [...katman.querySelectorAll('[data-kopya]')].find(el => {
        const r = el.getBoundingClientRect();
        return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      });
      if (!s) return;
      e.preventDefault();
      s.classList.add('kopyalandi'); setTimeout(() => s.classList.remove('kopyalandi'), 500);
      try { await navigator.clipboard.writeText(s.dataset.kopya); toast(s.dataset.kopya + ' panoya kopyalandı', 'ok'); } catch (_) {}
      return;
    }
    if (e.shiftKey || e.button !== 0) return;
    const s = noktadakiSonuc(e.clientX, e.clientY, '.not-sonuc[data-satir]:not(.hata)');
    if (!s) return;
    e.preventDefault();
    met.focus();
    sonucuYaz(+s.dataset.satir);
  });

  /* ---- maddeler ---- */
  const maddeKutusu = (x, y) => [...katman.querySelectorAll('[data-mk]')].find(el => {
    const r = el.getBoundingClientRect();
    return x >= r.left - 3 && x <= r.left + 21 && y >= r.top - 2 && y <= r.bottom + 2;
  });
  const maddeDegistir = (i) => {
    const bas0 = satirBaslangic(i), l = met.value.split('\n')[i] || '', m = NOT_MADDE_RE.exec(l);
    if (!m) return;
    const p = bas0 + m[1].length, sec = [met.selectionStart, met.selectionEnd];
    met.focus();
    met.setSelectionRange(p, p + 1);
    document.execCommand('insertText', false, m[2] === '☑' ? '☐' : '☑');
    met.setSelectionRange(sec[0], sec[1]);
  };
  met.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || e.metaKey || e.shiftKey || e.altKey) return;
    const s = maddeKutusu(e.clientX, e.clientY);
    if (!s) return;
    e.preventDefault(); e.stopImmediatePropagation();
    maddeDegistir(+s.dataset.mk);
  }, true);
  met.addEventListener('mousemove', (e) => {
    const s = maddeKutusu(e.clientX, e.clientY);
    met.style.cursor = s ? 'pointer' : '';
    katman.querySelectorAll('.nd-mk.uzerinde').forEach(z => { if (z !== s) z.classList.remove('uzerinde'); });
    if (s) s.classList.add('uzerinde');
  });
  met.addEventListener('mouseleave', () => katman.querySelectorAll('.nd-mk.uzerinde').forEach(z => z.classList.remove('uzerinde')));
  /* seçili satırları madde yap / maddeden çıkar */
  const maddeYap = () => {
    const v0 = met.value, s = met.selectionStart, en = met.selectionEnd;
    const a = v0.lastIndexOf('\n', s - 1) + 1;
    let b = v0.indexOf('\n', en > s && v0[en - 1] === '\n' ? en - 1 : en); if (b < 0) b = v0.length;
    const sat = v0.slice(a, b).split('\n');
    const kaldir = sat.some(l => NOT_MADDE_RE.test(l)) && sat.every(l => NOT_MADDE_RE.test(l) || !l.trim());
    const yeni = sat.map(l => kaldir ? l.replace(NOT_MADDE_RE, '$1')
      : (NOT_MADDE_RE.test(l) || (!l.trim() && sat.length > 1)) ? l : l.replace(/^([ \t]*)/, '$1' + NOT_MADDE_ON)).join('\n');
    met.focus();
    met.setSelectionRange(a, b);
    document.execCommand('insertText', false, yeni);
    if (s === en && sat.length === 1) { const c = Math.max(a, s + yeni.length - (b - a)); met.setSelectionRange(c, c); }
    else met.setSelectionRange(a, a + yeni.length);
  };
  $('#notMadde').onclick = maddeYap;

  /* imlecin olduğu satır: alt çubukta kurlar ve ipucu */
  const satirBilgi = $('#notSatirBilgi');
  const imlecSatiri = () => met.value.slice(0, met.selectionStart).split('\n').length - 1;
  function satirBilgiGuncelle() {
    if (!satirBilgi) return;
    const r = nd.hesap !== false && document.activeElement === met ? sonSonuc[imlecSatiri()] : null;
    if (!r || !r.goster || r.tur === 'hata') { satirBilgi.textContent = ''; return; }
    const ipucu = r.yazili ? (r.eski ? (r.kur ? 'Kur değiştiği için yazdığın sonuç eskidi (üstü çizili) · ' : 'Yazdığın sonuç artık tutmuyor (üstü çizili) · ') + '→ ya da yanındaki değere tıkla: rakamı güncelle' : '⌘ + tık: kopyala')
      : '→ ya da sonuca tıkla: satıra yaz, sağına devam et · ⌘ + tık: kopyala';
    satirBilgi.textContent = (r.kur ? nhKurAciklama(r.ziynet).split('\n')[0] + ' · ' : '') + ipucu;
  }
  ['keyup', 'click', 'focus', 'blur'].forEach(ev => met.addEventListener(ev, satirBilgiGuncelle));
  met.addEventListener('beforeinput', () => { NH_ONCEKI = met.value; });
  met.addEventListener('input', (e) => {
    if (NH_BICIMDE) return;
    NH_BICIMDE = true;
    try {
      /* satır başında "[] " ya da "[ ] " → madde kutusu */
      if (e.inputType === 'insertText' && e.data === ' ') {
        const c = met.selectionStart, a = met.value.lastIndexOf('\n', c - 1) + 1, mm = /^(\s*)\[ ?\] $/.exec(met.value.slice(a, c));
        if (mm) { met.setSelectionRange(a + mm[1].length, c); document.execCommand('insertText', false, NOT_MADDE_ON); }
      }
      nhCanliBicim(met, e);
    } catch (_) {} finally { NH_BICIMDE = false; }
    degisti(); sayGuncelle(); katmanCiz();
  });
  const katmanPlanla = katmanCiz;
  $('#notHesapAc').onclick = () => { nd.hesap = nd.hesap === false; save(); render(); toast(nd.hesap ? 'Hesap sonuçları açık' : 'Hesap sonuçları kapalı', 'ok'); };
  $('#notBicimAc').onclick = () => { nd.otoBicim = nd.otoBicim === false; save(); render(); toast(nd.otoBicim ? 'Sayılar yazarken 1.000 biçimine girer' : 'Otomatik sayı biçimi kapalı', 'ok'); };
  $('#notYardim').onclick = notHesapYardim;
  bas.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); met.focus(); met.setSelectionRange(0, 0); } });
  met.addEventListener('keydown', e => {
    if ((e.key === 'l' || e.key === 'L') && e.metaKey && e.shiftKey) { e.preventDefault(); maddeYap(); return; }
    /* maddede Enter: yeni madde açar; boş maddede Enter maddeyi bitirir */
    if (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.altKey && !e.ctrlKey && !e.isComposing && met.selectionStart === met.selectionEnd) {
      const c = met.selectionStart, a = met.value.lastIndexOf('\n', c - 1) + 1;
      let b = met.value.indexOf('\n', c); if (b < 0) b = met.value.length;
      const l = met.value.slice(a, b), m = NOT_MADDE_RE.exec(l);
      if (m && c >= a + m[0].length) {
        e.preventDefault();
        if (!l.slice(m[0].length).trim()) { met.setSelectionRange(a, b); document.execCommand('insertText', false, m[1]); }
        else document.execCommand('insertText', false, '\n' + m[1] + NOT_MADDE_ON);
        return;
      }
    }
    const satirSonunda = met.selectionStart === met.selectionEnd && (met.value[met.selectionStart] === '\n' || met.selectionStart === met.value.length);
    if ((e.key === 'ArrowRight' || e.key === 'Tab') && !e.shiftKey && !e.metaKey && !e.altKey && satirSonunda && nd.hesap !== false) {
      if (sonucuYaz(imlecSatiri())) { e.preventDefault(); return; }   // sonucu satıra yaz
    }
    if (e.key === 'Tab') {   // sekme tuşu girinti yapsın, odak kaçmasın
      e.preventDefault();
      const s = met.selectionStart, en = met.selectionEnd;
      met.setRangeText('\t', s, en, 'end'); degisti(); katmanPlanla();
    }
  });
  $('#notSekme').onchange = (e) => {
    notHemenKaydet();
    secili.sekme = e.target.value;
    if (nd.aktif !== 'tumu') nd.aktif = secili.sekme;
    toast(`Not “${sekmeAd[secili.sekme].ad}” sekmesine taşındı`, 'ok'); touch();
  };
  $('#notSabit').onclick = () => { notHemenKaydet(); secili.sabit = !secili.sabit; touch(); };
  $('#notKopya').onclick = async () => {
    const t = [(secili.baslik || '').trim(), secili.metin || ''].filter(Boolean).join('\n\n');
    try { await navigator.clipboard.writeText(t); toast('Not panoya kopyalandı', 'ok'); } catch (_) { toast('Kopyalanamadı', 'err'); }
  };
  $('#notSil').onclick = async () => {
    const bos = !(secili.baslik || '').trim() && !(secili.metin || '').trim();
    if (!bos && !(await confirmDel(`“${notBaslik(secili)}” notu silinecek.`))) return;
    clearTimeout(notKayitT); notKayitT = null; delete NOT_BEKLEYEN[secili.id];
    const yedek = { ...secili };
    nd.notlar = nd.notlar.filter(n => n.id !== secili.id);
    UI.notSecili = null; touch();
    if (!bos) toastGeriAl('Not silindi', () => { notDefteri().notlar.push(yedek); UI.notSecili = yedek.id; touch(); });
  };

  // odak geri yükleme
  if (UI.notOdak) { const el = document.getElementById(UI.notOdak); UI.notOdak = null; if (el) el.focus(); }
  else if (odakId) {
    const el = document.getElementById(odakId);
    if (el) { el.focus(); if (secim) try { el.setSelectionRange(secim[0], secim[1]); } catch (_) {} }
  }
  if (metinKaydir) met.scrollTop = metinKaydir;
  katmanCiz();
}
