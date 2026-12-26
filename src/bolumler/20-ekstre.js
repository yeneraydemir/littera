'use strict';
/* ============================================================
   EKSTREDEN AKTAR — bankanın ekstresindeki harcamaları toplu ekle

   Kaynak: CSV / Excel'den kaydedilmiş dosya ya da PDF ekstreden kopyalanan metin.
   Her satırda bir TARİH ve bir TUTAR aranır; kalan yazı açıklamadır.
     • pozitif tutar  → harcama · eksi tutar → iade (açıklamada "ödeme" geçiyorsa ödeme)
     • "2/6", "TAKSİT 3/9" → taksit parçası. 1. taksit taksitli alışveriş olarak eklenir;
       sonraki parçalar önceki bir alışverişin parçasıdır, varsayılan olarak eklenmez.
     • aynı gün aynı tutarda kayıt zaten varsa "zaten var" — eklenmez.
     • kategori açıklamadaki işyeri adından tahmin edilir (MİGROS → Market…), değiştirilebilir.
   ============================================================ */

const EKSTRE_KAT_IPUCU = [
  ['market', /migros|carrefour|\bbim\b|\ba101\b|\bşok\b|\bsok market|file market|macro ?center|metro|happy center|onur market|kim market|market|bakkal|manav|kasap|getir|istegelsin/i],
  ['yakit', /shell|opet|\bbp\b|petrol ofisi|\bpo\b|total|aytemiz|lukoil|akaryak|petrol|\bgo\b akaryakıt/i],
  ['yemek', /yemeksepeti|trendyol ?yemek|getir ?yemek|restoran|restaurant|lokanta|kebap|döner|doner|burger|pizza|mcdonald|domino|köfte|kofte|cafe ?nero|sushi/i],
  ['kafe', /starbucks|kahve|coffee|espresso|cafe|kafe|simit|pastane|fırın|firin/i],
  ['ulasim', /uber|bitaksi|taksi|istanbulkart|metro ist|iett|thy|pegasus|ajet|obilet|otobüs|otobus|hgs|ogs|otopark|marti|martı|binbin/i],
  ['alisveris', /trendyol|hepsiburada|amazon|n11|zara|lc ?waikiki|defacto|koton|mavi|boyner|ikea|teknosa|mediamarkt|vatan|apple|decathlon|gratis|watsons/i],
  ['fatura', /turkcell|vodafone|türk ?telekom|turk ?telekom|superonline|enerjisa|ck enerji|igdaş|igdas|iski|aski|başkentgaz|elektrik|doğalgaz|dogalgaz|su idaresi|fatura/i],
  ['saglik', /eczane|hastane|hospital|klinik|medical|sağlık|saglik|diş|dis hek|optik/i],
  ['eglence', /netflix|spotify|youtube|disney|blutv|exxen|steam|playstation|sinema|cinema|biletix|passo|tiyatro|konser/i],
  ['kisisel', /kuaför|kuafor|berber|güzellik|guzellik|spa|sephora|kozmetik/i],
  ['egitim', /kitap|d&r|kırtasiye|kirtasiye|udemy|coursera|okul|kurs|üniversite|universite/i],
  ['ev', /koçtaş|koctas|bauhaus|tekzen|english home|madame coco|karaca|evidea|mobilya/i],
  ['bagis', /bağış|bagis|vakf|derne|kızılay|kizilay|afad|losev/i]
];
function ekstreKategoriTahmin(metin) {
  const ozel = katOzelBul(metin); if (ozel) return ozel;      // senin kategorilerin önce
  for (const [k, re] of EKSTRE_KAT_IPUCU) if (re.test(metin)) return k;
  return 'diger';
}

/* "1.234,56" · "-1.234,56" · "1.234,56-" · "1,234.56" · "1234.56 TL" */
const EKSTRE_TUTAR_RE = /(-|−)?\s*(\d{1,3}(?:[.\s]\d{3})+(?:,\d{1,2})?|\d+,\d{1,2}|\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+\.\d{1,2})\s*(-|−|TL|TRY|₺)?/g;
function ekstreSatirlariOku(metin) {
  const out = [];
  for (const ham0 of String(metin || '').split(/\r?\n/)) {
    let ham = ham0.replace(/ /g, ' ').trim();
    if (!ham) continue;
    /* tarih: 15.11.2026 · 15/11/2026 · 2026-11-15 · 15.11.26 */
    let tarih = null, m;
    if ((m = ham.match(/(\d{4})-(\d{2})-(\d{2})/))) tarih = `${m[1]}-${m[2]}-${m[3]}`;
    else if ((m = ham.match(/\b(\d{1,2})[./](\d{1,2})[./](\d{4}|\d{2})\b/))) {
      const y = m[3].length === 2 ? '20' + m[3] : m[3];
      tarih = `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    }
    if (!tarih || !parseD(tarih)) continue;
    let govde = ham.replace(m[0], ' ');
    /* taksit parçası */
    let taksit = null;
    const tk = govde.match(/(?:taksit|tks|tak\.?)?\s*\b(\d{1,2})\s*\/\s*(\d{1,2})\b\s*(?:taksit|tks|tak\.?)?/i);
    if (tk && Number(tk[2]) >= 2 && Number(tk[2]) <= 48 && Number(tk[1]) >= 1 && Number(tk[1]) <= Number(tk[2])) {
      taksit = { no: Number(tk[1]), adet: Number(tk[2]) };
      govde = govde.replace(tk[0], ' ');
    }
    /* CSV: ayraçları boşluğa çevir ama tutarın içindeki virgülü koru */
    const hucreler = govde.split(/[;\t|]|,(?=\s*"?[^\d])|"/).map(z => z.trim()).filter(Boolean);
    const duz = hucreler.join('  ');
    const tutarlar = [...duz.matchAll(EKSTRE_TUTAR_RE)];
    if (!tutarlar.length) continue;
    /* son tutar genelde işlem tutarıdır (sonrasında bakiye/puan sütunu varsa kullanıcı düzeltir) */
    const t = tutarlar[tutarlar.length - 1];
    let tutar = krediSayiOku(t[2]);
    if (!(tutar > 0)) continue;
    const eksi = !!(t[1] || t[3] === '-' || t[3] === '−' || /\(\s*-\s*\)|\balacak\b|\(\+\)/i.test(duz));
    const aciklama = duz.replace(t[0], ' ').replace(EKSTRE_TUTAR_RE, ' ').replace(/\s{2,}/g, ' ').replace(/^[\s\-–:]+|[\s\-–:]+$/g, '').slice(0, 80);
    const odeme = /ödeme|odeme|tahsilat|payment|hesaptan|otomatik ödeme/i.test(aciklama);
    const iade = /\biade|refund|iptal/i.test(aciklama);
    out.push({ tarih, aciklama: aciklama || 'Ekstre kaydı', tutar: yuvarla(tutar), eksi: eksi || iade, iade, taksit, odeme });
  }
  return out;
}

/* satırları kayıtlarla karşılaştır: tür, kategori, "zaten var", varsayılan seçim */
function ekstreHazirla(c, satirlar, ters) {
  const islemler = kartDefter(c).islemler || [];
  return satirlar.map((s, i) => {
    const eksi = s.iade ? true : (ters ? !s.eksi : s.eksi);
    const tur = eksi ? (s.odeme ? 'odeme' : 'iade') : 'harcama';
    const at = new Date(s.tarih + 'T12:00:00').getTime();
    const gun = s.tarih;
    const var1 = islemler.some(r => {
      if (toISO(new Date(r.at)) !== gun) return false;
      const parca = r.tur === 'harcama' && kAdet(r) > 1 ? kSay(r.tutar) / kAdet(r) : kSay(r.tutar);
      return (r.tur === tur || (tur === 'harcama' && r.tur === 'avans')) && (Math.abs(kSay(r.tutar) - s.tutar) < 0.011 || Math.abs(parca - s.tutar) < 0.011);
    });
    const oncekiTaksit = s.taksit && s.taksit.no > 1;
    const sec = !var1 && !oncekiTaksit && tur !== 'odeme';
    const not = var1 ? 'zaten var' : oncekiTaksit ? `${s.taksit.no}/${s.taksit.adet}. taksit — önceki alışverişin parçası` : tur === 'odeme' ? 'kart ödemesi — Borç Öde ile girdiysen ekleme' : s.taksit ? `${s.taksit.adet} taksitli alışveriş (toplam ${money(s.tutar * s.taksit.adet)})` : '';
    return { i, ...s, tur, at, kategori: ekstreKategoriTahmin(s.aciklama), var1, sec, not };
  });
}

function ekstreKayitlariEkle(c, liste) {
  const eklenen = [];
  for (const s of liste) {
    const temel = { at: s.at, baslik: s.aciklama, not: 'Ekstreden aktarıldı', kaynak: { tur: 'ekstre' } };
    if (s.tur === 'harcama') {
      if (s.taksit) {
        const adet = s.taksit.adet, no = s.taksit.no;
        /* taksitin "no". parçası bu tarihin ekstresine düşsün: alışverişin ilk ekstresi (no−1) ay önce */
        const ekstreAy = ayKaydir(harcamaEkstreAyi(c, s.at), -(no - 1));
        eklenen.push(kartKayitEkle(c, { ...temel, tur: 'harcama', tutar: yuvarla(s.tutar * adet), adet, ekstreAy, atla: no - 1, kategori: s.kategori }));
      } else eklenen.push(kartKayitEkle(c, { ...temel, tur: 'harcama', tutar: s.tutar, adet: 1, kategori: s.kategori }));
    } else if (s.tur === 'iade') eklenen.push(kartKayitEkle(c, { ...temel, tur: 'iade', tutar: s.tutar, kategori: s.kategori }));
    else if (s.tur === 'odeme') eklenen.push(kartKayitEkle(c, { ...temel, tur: 'odeme', tutar: s.tutar, cikis: '' }));
  }
  return eklenen;
}

async function ekstreAktar(kartId) {
  const kartlar = D.cards || [];
  if (!kartlar.length) { toast('Önce bir kart ekle', 'err'); return; }
  /* 1) metin / dosya */
  const p1 = modal({
    title: 'Ekstreden aktar', submit: 'Satırları oku →', wide: true,
    desc: 'Bankanın ekstresini <b class="hl">CSV dosyası</b> olarak seç ya da PDF ekstreyi açıp işlem satırlarını <b class="hl">kopyalayıp yapıştır</b>. Her satırda tarih ve tutar olması yeter; sonraki adımda tek tek kontrol edersin, hiçbir şey kendiliğinden eklenmez.',
    fields: [
      { k: 'kart', label: 'Hangi kartın ekstresi?', type: 'select', v: kartId || kartlar[0].id, opts: kartlar.map(c => [c.id, c.name || 'Kart']) },
      { k: 'metin', label: 'Ekstre satırları', type: 'textarea', v: '', ph: '12.11.2026   MIGROS KADIKOY            1.245,90\n13.11.2026   SHELL ATASEHIR            2.100,00\n14.11.2026   TRENDYOL  2/6 TAKSIT        833,33\n15.11.2026   İADE ZARA                  -499,99' },
      { k: 'ters', label: 'Bu bankada harcamalar eksi (−) yazılıyor — işaretleri ters çevir', type: 'checkbox', v: false }
    ],
    extraHTML: '<div class="ek-dosya"><label class="btn sm">📄 CSV dosyası seç<input type="file" id="ekDosya" accept=".csv,.txt,.tsv,text/csv,text/plain" hidden></label><span class="muted" id="ekDosyaAd">ya da metni yukarı yapıştır</span></div>',
    live: (v) => { const n = ekstreSatirlariOku(v.metin).length; return v.metin ? `<div class="ml-not">${n ? `${n} işlem satırı bulundu` : 'Tarih + tutar içeren satır bulunamadı'}</div>` : ''; }
  });
  const dosya = document.getElementById('ekDosya');
  if (dosya) dosya.onchange = () => {
    const f = dosya.files && dosya.files[0]; if (!f) return;
    const oku = (enc) => new Promise(res => { const r = new FileReader(); r.onload = () => res(String(r.result || '')); r.onerror = () => res(''); r.readAsText(f, enc); });
    oku('utf-8').then(async t => {
      if (/�/.test(t)) t = await oku('windows-1254');          // Türkçe Excel CSV'leri
      const ta = document.getElementById('f_metin');
      if (ta) { ta.value = t; ta.dispatchEvent(new Event('input', { bubbles: true })); }
      const ad = document.getElementById('ekDosyaAd'); if (ad) ad.textContent = f.name;
    });
  };
  const r1 = await p1;
  if (!r1) return;
  const c = kartlar.find(z => z.id === r1.kart);
  const ham = ekstreSatirlariOku(r1.metin);
  if (!ham.length) { toast('Tarih ve tutar içeren satır bulunamadı', 'err'); return; }
  const liste = ekstreHazirla(c, ham, r1.ters);

  /* 2) kontrol */
  const satirHTML = liste.map(s => `<div class="ek-satir ${s.var1 ? 'var' : ''}">
      <input type="checkbox" data-eksec="${s.i}" ${s.sec ? 'checked' : ''}>
      <span class="ek-tarih">${fmtShort(s.tarih)}</span>
      <span class="ek-ad">${esc(s.aciklama)}${s.not ? `<i>${esc(s.not)}</i>` : ''}</span>
      <select data-ekkat="${s.i}" ${s.tur === 'odeme' ? 'disabled' : ''}>${katSecenek().map(([k, a]) => `<option value="${k}" ${k === katCoz(s.kategori) ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select>
      <b class="num ${s.tur === 'harcama' ? '' : 'pos'}">${s.tur === 'harcama' ? '' : '−'}${money(s.tutar)}</b>
      <span class="tag ${s.tur === 'harcama' ? '' : s.tur === 'iade' ? 'green' : 'blue'}">${s.tur === 'harcama' ? (s.taksit ? 'taksit' : 'harcama') : s.tur === 'iade' ? 'iade' : 'ödeme'}</span>
    </div>`).join('');
  const sayac = () => {
    const sec = liste.filter(s => { const el = document.querySelector(`[data-eksec="${s.i}"]`); return el && el.checked; });
    const h = sec.filter(s => s.tur === 'harcama').reduce((a, s) => a + s.tutar, 0);
    const el = document.getElementById('ekOzet');
    if (el) el.innerHTML = `${sec.length} satır seçili · harcama ${money(h)}${sec.some(s => s.tur !== 'harcama') ? ` · iade/ödeme ${money(sec.filter(s => s.tur !== 'harcama').reduce((a, s) => a + s.tutar, 0))}` : ''}`;
  };
  const p2 = modal({
    title: `${c.name || 'Kart'} — ${liste.length} satır`, submit: 'Seçilenleri ekle', wide: true,
    desc: `Eklenecekleri işaretle, kategorileri düzelt. <b class="hl">${liste.filter(s => s.var1).length}</b> satır zaten kayıtlarında var, <b class="hl">${liste.filter(s => s.taksit && s.taksit.no > 1).length}</b> satır önceki taksitli alışverişlerin parçası — bunlar seçili gelmez.`,
    fields: [],
    extraHTML: `<div class="ek-liste">${satirHTML}</div><div class="ml-not" id="ekOzet"></div>`,
    onSubmit: () => {
      liste.forEach(s => {
        const el = document.querySelector(`[data-eksec="${s.i}"]`); s.sec = !!(el && el.checked);
        const k = document.querySelector(`[data-ekkat="${s.i}"]`); if (k) s.kategori = katKoru(k.value, s.kategori);
      });
      if (!liste.some(s => s.sec)) { toast('Hiç satır seçmedin', 'err'); return false; }
    }
  });
  document.querySelectorAll('[data-eksec]').forEach(el => el.addEventListener('change', sayac));
  sayac();
  const r2 = await p2;
  if (!r2) return;
  const x0 = kartMotor(c);
  const eklenen = ekstreKayitlariEkle(c, liste.filter(s => s.sec));
  touch();
  const x1 = kartMotor(c);
  toastGeriAl(`${eklenen.length} kayıt eklendi · güncel borç ${money(x0.guncelBorc)} → ${money(x1.guncelBorc)}`, () => {
    for (const r of eklenen) kartKayitSil(c, r.id);
    touch();
  }, 10000);
}
