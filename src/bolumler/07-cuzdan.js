'use strict';
/* ============================================================
   CÜZDAN — fiziksel cüzdanındaki para

   Her kayıt bir yöne sahiptir:
     yon='giren'  cüzdana para girdi   (ATM, elden, karttan avans…)
     yon='cikan'  cüzdandan para çıktı (market, taksi…)   ← varsayılan

   etki, paranın NEREDEN geldiğini / NEREYE gittiğini söyler.
   Varsayılan 'yok' → yalnızca cüzdan oynar, kart ve birikim sabit kalır.

   ÇIKAN kayıtlar
     yok              cüzdandan harcadın                → cüzdan −
     kartaYukle:<id>  cüzdandan kartına para yükledin   → cüzdan −, kart bakiyesi +
     birikimKoy:<id>  cüzdandan birikime koydun         → cüzdan −, birikim +
     birikim:<id>     cüzdana hiç uğramadan birikimden  → birikim −            (eski kayıtlar)
     kart:<id>        cüzdana hiç uğramadan kartla      → kart harcaması +     (eski kayıtlar)

   GİREN kayıtlar
     yok              eline nakit geçti                 → cüzdan +
     birikimCek:<id>  birikimden / ATM'den çektin       → cüzdan +, birikim −
     kartAvans:<id>   karttan nakit avans çektin        → cüzdan +, kartın nakit avans borcu +
     kartCek:<id>     karttaki yüklü paranı çektin      → cüzdan +, kart bakiyesi − (yetmezse fazlası nakit avans)
   ============================================================ */

const CUZDAN_GIRIS_KAT = {
  atm: ['🏧', 'ATM / banka'], maasNakit: ['🏢', 'Maaş / ücret'], elden: ['🤝', 'Elden gelen'],
  avans: ['▤', 'Karttan avans'], satis: ['🏷', 'Satış'], iade: ['↩', 'İade'],
  hediyeGelen: ['🎁', 'Hediye / harçlık'], sayim: ['⚖', 'Sayım düzeltmesi'], digerGiris: ['◆', 'Diğer']
};
/* seçim kutusunda yalnız sık kullanılanlar; diğerleri kendiliğinden yazılır, eski kayıtta görünür */
const CUZDAN_GIRIS_SECIM = ['atm', 'maasNakit', 'elden', 'digerGiris'];
const katSecenekGiris = (secili) => Object.entries(CUZDAN_GIRIS_KAT).filter(([k]) => CUZDAN_GIRIS_SECIM.includes(k) || k === secili).map(([k, x]) => [k, x[0] + '  ' + x[1]]);
const katIkon = (k) => katHer(k)[0];
/* transfer kayıtlarında kategoriden çok hedefi gösteren ikon daha anlaşılır */
function hareketIkon(n) {
  const tur = String(n.etki || 'yok').split(':')[0];
  if (tur === 'kartaYukle' || tur === 'kartAvans' || tur === 'kartCek' || tur === 'kart') return '▤';
  if (tur === 'birikimKoy' || tur === 'birikimCek' || tur === 'birikim') return '◈';
  if (tur === 'depozito') return '⚿';
  return katIkon(n.kategori);
}
const katAd = (k) => katHer(k)[1];

/* bir kaydın cüzdan bakiyesine etkisi */
function cuzdanDelta(n) {
  const t = Math.max(0, Number(n.tutar) || 0);
  const tur = String(n.etki || 'yok').split(':')[0];
  if (n.yon === 'giren') return t;                       // giren kayıtların hepsi cüzdana girer
  if (tur === 'birikim' || tur === 'kart') return 0;      // cüzdana hiç uğramadı
  return -t;                                             // yok · kartaYukle · birikimKoy
}
/* transfer mi — harcama sayılmaz, bütçeye ve kategori dağılımına girmez */
function cuzdanTransfer(n) {
  if (n.yon === 'giren') return true;
  const tur = String(n.etki || 'yok').split(':')[0];
  return tur === 'kartaYukle' || tur === 'birikimKoy' || tur === 'depozito';
}
function cuzdanBakiye(liste) {
  const l = liste || D.nakitHarcamalar || [];
  return yuvarla((Number(D.settings.cuzdanBaslangic) || 0) + l.reduce((a, n) => a + cuzdanDelta(n), 0));
}

function nakitEtkiSecenekleri(kisa, yon) {
  if (yon === 'giren') {
    return [['yok', kisa ? 'Sadece cüzdana girdi' : 'Sadece cüzdana girdi — başka hiçbir yer değişmesin']]
      .concat(tlBirikimleri().map(z => [`birikimCek:${z.id}`, kisa ? `${z.name}'dan çektim` : `${z.name} biriikiminden çektim — birikim azalsın`]))
      .concat((D.cards || []).map(c => [`kartCek:${c.id}`, kisa ? `${c.name}'dan çektim` : `${c.name} kartındaki yüklü paramı çektim — kart bakiyesi azalsın`]))
      .concat((D.cards || []).map(c => [`kartAvans:${c.id}`, kisa ? `${c.name} avans` : `${c.name} kartından nakit avans çektim — kart borcu artsın`]));
  }
  return [['yok', kisa ? 'Cüzdandan harcadım' : 'Cüzdandan harcadım — başka hiçbir yer değişmesin']]
    .concat((D.cards || []).map(c => [`kartaYukle:${c.id}`, kisa ? `${c.name}'a yükledim` : `${c.name} kartına para yükledim — kart bakiyesi artsın`]))
    .concat(tlBirikimleri().map(z => [`birikimKoy:${z.id}`, kisa ? `${z.name}'a koydum` : `${z.name} birikimine koydum — birikim artsın`]))
    .concat(tlBirikimleri().map(z => [`birikim:${z.id}`, kisa ? `− ${z.name} (cüzdansız)` : `Cüzdana uğramadan ${z.name} biriikiminden çıktı`]))
    .concat((D.cards || []).map(c => [`kart:${c.id}`, kisa ? `${c.name} ile ödedim` : `Cüzdana uğramadan ${c.name} kartıyla ödedim`]));
}

function nakitEtkiEtiket(etki) {
  const [tur, id] = String(etki || 'yok').split(':');
  const b = () => (D.savings || []).find(z => z.id === id);
  const c = () => (D.cards || []).find(z => z.id === id);
  if (tur === 'birikim') { const x = b(); return x ? `${x.name}'dan düşüldü · cüzdansız` : 'silinmiş birikim'; }
  if (tur === 'birikimKoy') { const x = b(); return x ? `${x.name} birikimine kondu` : 'silinmiş birikim'; }
  if (tur === 'birikimCek') { const x = b(); return x ? `${x.name}'dan çekildi` : 'silinmiş birikim'; }
  if (tur === 'kart') { const x = c(); return x ? `${x.name} kartına işlendi · cüzdansız` : 'silinmiş kart'; }
  if (tur === 'kartaYukle') { const x = c(); return x ? `${x.name} kartına yüklendi` : 'silinmiş kart'; }
  if (tur === 'kartAvans') { const x = c(); return x ? `${x.name} nakit avans` : 'silinmiş kart'; }
  if (tur === 'kartCek') { const x = c(); return x ? `${x.name} kartından çekildi` : 'silinmiş kart'; }
  if (tur === 'depozito') return depBul(id) ? 'depozito' : 'silinmiş depozito';
  return '';
}
/* etiket rengi */
function nakitEtkiRenk(etki) {
  const tur = String(etki || 'yok').split(':')[0];
  if (tur === 'kart' || tur === 'kartaYukle' || tur === 'kartAvans' || tur === 'kartCek') return 'blue';
  if (tur.startsWith('birikim')) return 'teal';
  return '';
}

function nakitUygula(n) {
  n.bag = {};
  const [tur, id] = String(n.etki || 'yok').split(':');
  const bul = (liste) => (liste || []).find(z => z.id === id);
  if (tur === 'birikim' || tur === 'birikimKoy' || tur === 'birikimCek') {
    const b = bul(D.savings);
    if (!b) { n.etki = 'yok'; return; }
    const isaret = (tur === 'birikimKoy') ? 1 : -1;
    n.bag = { birikimId: b.id, birikimDelta: birikimOynat(b, isaret * n.tutar) };   // birikim eksiye inmez
  } else if (tur === 'kart') {
    const c = bul(D.cards);
    if (!c) { n.etki = 'yok'; return; }
    const k = kartHarcamaEkle(c, { tutar: n.tutar, at: n.at, baslik: n.baslik, kategori: n.kategori, not: n.not, kaynak: { tur: 'nakit', id: n.id } });
    n.bag = { kartId: c.id, kartHarcamaId: k.id };
  } else if (tur === 'kartaYukle') {
    const c = bul(D.cards);
    if (!c) { n.etki = 'yok'; return; }
    const y = kartYuklemeEkle(c, { tutar: n.tutar, at: n.at, not: n.not || 'Cüzdandan', kaynak: { tur: 'nakit', id: n.id } });
    n.bag = { kartId: c.id, kartYuklemeId: y.id };
  } else if (tur === 'kartAvans') {
    const c = bul(D.cards);
    if (!c) { n.etki = 'yok'; return; }
    const a = kartAvansEkle(c, { tutar: n.tutar, at: n.at, not: n.not || 'Cüzdana nakit avans', kaynak: { tur: 'nakit', id: n.id } });
    n.bag = { kartId: c.id, kartAvansId: a.id };
  } else if (tur === 'kartCek') {
    const c = bul(D.cards);
    if (!c) { n.etki = 'yok'; return; }
    const k = kartCekimEkle(c, { tutar: n.tutar, at: n.at, not: n.not || 'Cüzdana çekildi', kaynak: { tur: 'nakit', id: n.id } });
    n.bag = { kartId: c.id, kartCekimId: k.cekim ? k.cekim.id : null, kartAvansId: k.avans ? k.avans.id : null };
  }
}

function nakitGeriAl(n) {
  const bag = n.bag || {};
  if (bag.birikimId && bag.birikimDelta) birikimOynat((D.savings || []).find(z => z.id === bag.birikimId), -bag.birikimDelta);
  if (bag.kartId) {
    const c = (D.cards || []).find(z => z.id === bag.kartId);
    if (c) {
      if (bag.kartHarcamaId) kartHarcamaSil(c, bag.kartHarcamaId);
      if (bag.kartYuklemeId) kartKayitSil(c, bag.kartYuklemeId);
      if (bag.kartAvansId) kartKayitSil(c, bag.kartAvansId);
      if (bag.kartCekimId) kartKayitSil(c, bag.kartCekimId);
      /* geçişten önceki kayıtlar: açılış bakiyesinden düşülür */
      if (bag.yuklemeTutar) kartEskiYuklemeGeriAl(c, bag.yuklemeTutar);
      if (bag.avansTutar) kartEskiAvansGeriAl(c, bag.avansTutar);
    }
  }
  n.bag = {};
}

/* kartla ödenen harcama / nakit avans / çekimin avans kısmı kart limitini aşamaz */
function nakitKartLimit(v, eski) {
  const [tur, id] = String(v.etki || 'yok').split(':');
  if (!['kart', 'kartAvans', 'kartCek'].includes(tur)) return null;
  const c = (D.cards || []).find(z => z.id === id);
  if (!c) return null;
  const bag = eski && eski.bag && eski.bag.kartId === c.id ? eski.bag : {};
  const t = yuvarla(Number(v.tutar) || 0);
  if (!(t > 0)) return null;
  if (tur === 'kart') return kartLimitAsimi(c, [{ tur: 'harcama', tutar: t, adet: 1 }], bag.kartHarcamaId);
  if (tur === 'kartAvans') return kartLimitAsimi(c, [{ tur: 'avans', tutar: t }], bag.kartAvansId);
  const p = kartCekimOnizleme(c, t);
  return p.avanstan > 0.005 ? kartLimitAsimi(c, p.ek, bag.kartAvansId) : null;
}

function nakitKaydet(v, eski) {
  D.nakitHarcamalar = D.nakitHarcamalar || [];
  const at = zamanBirlestir(v.tarih, v.saat, eski ? eski.at : null);
  if (eski) nakitGeriAl(eski);
  const n = eski || { id: uid(), createdAt: Date.now() };
  /* karttan çekme / avans / birikimden çekme her zaman cüzdana GİRİŞtir */
  const girisEtkisi = /^(kartCek|kartAvans|birikimCek):/.test(String(v.etki || ''));
  const yon = v.yon === 'giren' || girisEtkisi ? 'giren' : 'cikan';
  const varsKat = yon === 'giren' ? 'digerGiris' : 'diger';
  Object.assign(n, { at, yon, tutar: yuvarla(v.tutar), baslik: v.baslik || '',
                     kategori: v.kategori ? katKoru(v.kategori, eski && eski.kategori) : varsKat, not: v.not || '', etki: v.etki || 'yok' });
  if (eski) n.duzenlendi = Date.now();
  nakitUygula(n);
  if (!eski) D.nakitHarcamalar.push(n);
  if (yon === 'cikan') UI.nakitSonKat = n.kategori; else UI.nakitSonKatGiris = n.kategori;
  return n;
}

async function nakitDuzenle(n, kopya, varsayilanYon) {
  if (depozitoyaGit(n)) return;
  const isNew = !n || kopya;
  const k = n || {};
  const yon0 = varsayilanYon || k.yon || 'cikan';
  const bak0 = cuzdanBakiye();
  /* düzenlemede kendi eski etkisini geri sayalım ki önizleme doğru olsun */
  const kendiDelta = (!isNew && n) ? cuzdanDelta(n) : 0;

  const r = await modal({
    title: kopya ? 'Hareketi Tekrarla' : isNew ? (yon0 === 'giren' ? 'Cüzdana Para Girişi' : 'Cüzdandan Harcama') : 'Cüzdan Hareketini Düzenle',
    desc: `Fiziksel cüzdanındaki para. <b class="hl">Varsayılan olarak yalnızca cüzdanın oynar</b> — kartın ve birikimlerin aynı kalır.
      İstersen aşağıdan <b class="hl">karta para yükleme</b> ya da <b class="hl">karttan nakit avans</b> seçebilirsin.
      Cüzdanda şu an <b class="hl">${money(bak0)}</b> var.`,
    fields: [
      { k: 'yon', label: 'Yön', type: 'select', v: yon0,
        opts: [['cikan', '↓  Cüzdandan çıktı — harcama, yükleme'], ['giren', '↑  Cüzdana girdi — ATM, elden, avans']] },
      { type: 'group', cols: 21, items: [
        { k: 'baslik', label: 'Ne için', v: k.baslik || '', ph: 'Simit, taksi, pazar, ATM…' },
        { k: 'tutar', label: 'Tutar', type: 'money', v: k.tutar, ph: '150' }
      ] },
      { type: 'group', cols: 3, items: [
        { k: 'kategori', label: 'Kategori', type: 'select', v: yon0 === 'giren' ? k.kategori || UI.nakitSonKatGiris || 'digerGiris' : katGoster(k.kategori || UI.nakitSonKat || 'diger'), opts: katSecenek().concat(katSecenekGiris(k.kategori || UI.nakitSonKatGiris)) },
        { k: 'tarih', label: 'Tarih', type: 'date', v: toISO(new Date(kopya || !k.at ? Date.now() : k.at)) },
        { k: 'saat', label: 'Saat', type: 'time', v: saatISO(kopya || !k.at ? Date.now() : k.at) }
      ] },
      { k: 'etki', label: 'Kart ya da birikim de etkilensin mi?', type: 'select', v: kopya ? 'yok' : (k.etki || 'yok'),
        opts: nakitEtkiSecenekleri(false, 'cikan').concat(nakitEtkiSecenekleri(false, 'giren').filter(o => o[0] !== 'yok')) },
      { k: 'not', label: 'Not', type: 'textarea', v: k.not || '', ph: 'Kiminle, nerede, neden…' }
    ],
    live: (v) => {
      const t = Math.max(0, Number(v.tutar) || 0);
      const sahte = { tutar: t, yon: v.yon, etki: v.etki };
      const d = cuzdanDelta(sahte);
      const yeniBak = bak0 - kendiDelta + d;
      const [tur, id] = String(v.etki || 'yok').split(':');
      const sat = (a, b, renk) => `<div class="ml-satir"><span>${a}</span><b class="num"${renk ? ` style="color:${renk}"` : ''}>${b}</b></div>`;
      let ek = '';
      if (tur === 'birikim' || tur === 'birikimKoy' || tur === 'birikimCek') {
        const b = (D.savings || []).find(z => z.id === id);
        if (b) {
          const geri = (!isNew && k.bag && k.bag.birikimId === b.id) ? -(Number(k.bag.birikimDelta) || 0) : 0;
          const m = (Number(b.amount) || 0) + geri;
          const isaret = tur === 'birikimKoy' ? 1 : -1;
          const son = Math.max(0, m + isaret * t);
          ek = sat(esc(b.name), `${money(m)} → ${money(son)}`, isaret > 0 ? 'var(--green)' : 'var(--orange)')
             + (isaret < 0 && t > m ? `<div class="ml-not neg">Birikim yetmiyor: yalnızca ${money(m)} düşülüp 0'a inecek.</div>` : '');
        }
      } else if (tur === 'kart' || tur === 'kartaYukle' || tur === 'kartAvans' || tur === 'kartCek') {
        const c = (D.cards || []).find(z => z.id === id);
        if (c) {
          const x = cardCalc(c);
          if (tur === 'kart') ek = sat(`${esc(c.name)} · güncel borç`, `${money(x.guncelBorc)} → ${money(x.guncelBorc + t)}`, 'var(--orange)');
          if (tur === 'kartaYukle') ek = sat(`${esc(c.name)} · kart bakiyesi`, `${money(x.kartBakiye)} → ${money(x.kartBakiye + t)}`, 'var(--green)')
            + sat('Net borcun', `${borcMoney(x.toplamBorc)} → ${borcMoney(Math.max(0, x.toplamBorc - t))}`, 'var(--accent-2)');
          if (tur === 'kartCek') {
            /* düzenlemede kendi eski çekimini saymadan */
            const eski = (!isNew && k.bag && k.bag.kartId === c.id) ? [k.bag.kartCekimId, k.bag.kartAvansId].filter(Boolean) : [];
            const temiz = eski.length ? { ...c, defter: { ...kartDefter(c), islemler: kartDefter(c).islemler.filter(z => !eski.includes(z.id)) } } : c;
            const p = kartCekimOnizleme(temiz, t);
            ek = sat(`${esc(c.name)} · yüklü para`, `${money(p.bakiye)} → ${money(Math.max(0, p.bakiye - p.yukluden))}`, 'var(--orange)')
              + (p.avanstan > 0.005 ? sat('Fazlası nakit avans', money(p.avanstan), 'var(--red)') + `<div class="ml-not neg">Yüklü paran ${money(p.bakiye)}; fazlası nakit avans olur, faiz işler (%${fmtNum(x.nakitPct, 2)}).</div>` : '<div class="ml-not">Yüklü paradan çekiliyor — faiz işlemez.</div>');
          }
          if (tur === 'kartAvans') ek = sat(`${esc(c.name)} · nakit avans borcu`, `${money(x.NA)} → ${money(x.NA + t)}`, 'var(--red)')
            + `<div class="ml-not neg">Nakit avansa faiz çekildiği günden itibaren işler (%${fmtNum(x.nakitPct, 2)}).</div>`;
          if (tur !== 'kartaYukle') {
            const asim = nakitKartLimit({ etki: v.etki, tutar: t }, isNew ? null : k);
            ek += asim ? `<div class="ml-not neg">⛔ ${kartLimitMesaj(asim)}</div>` : sat('Kullanılabilir limit', money(x.kullanilabilir), 'var(--green)');
          }
        }
      }
      return `
        <div class="ml-baslik">Cüzdanın</div>
        ${sat('Şu an', money(bak0))}
        ${sat(d === 0 ? 'Değişmiyor' : d > 0 ? `Girecek +${money(d)}` : `Çıkacak ${money(-d)}`,
              `${money(bak0 - kendiDelta)} → ${money(yeniBak)}`, yeniBak < 0 ? 'var(--red)' : d > 0 ? 'var(--green)' : 'var(--orange)')}
        ${yeniBak < 0 ? `<div class="ml-not neg">Cüzdan eksiye düşüyor — ya tutar fazla, ya kaydetmediğin bir giriş var.</div>` : ''}
        ${d === 0 ? '<div class="ml-not">Bu para cüzdana hiç uğramıyor; yalnızca seçtiğin hesap oynuyor.</div>' : ''}
        ${ek ? `<div class="ml-ayirac"></div><div class="ml-baslik">Etkilenen hesap</div>${ek}` : ''}`;
    },
    submit: isNew ? 'Ekle' : 'Kaydet',
    onSubmit: (v) => {
      if (!v.tutar || v.tutar <= 0) { toast('Tutar gerekli', 'err'); return false; }
      const a = nakitKartLimit(v, kopya ? null : n);
      if (a) { toast(kartLimitMesaj(a), 'err'); return false; }
    }
  });
  if (!r) return;
  const yeni = nakitKaydet(r, kopya ? null : n);
  touch();
  const et = nakitEtkiEtiket(yeni.etki);
  toast(`${yeni.yon === 'giren' ? '+' : '−'}${money(yeni.tutar)} ${isNew ? 'kaydedildi' : 'güncellendi'} · cüzdan ${money(cuzdanBakiye())}${et ? ' · ' + et : ''}`, 'ok');
}

/* Cüzdanı say — gerçek tutarı gir, farkı düzeltme kaydı olarak yaz */
async function cuzdanSay() {
  const bak = cuzdanBakiye();
  const r = await modal({
    title: 'Cüzdanı Say',
    desc: `Cüzdanındaki parayı say ve buraya yaz. Uygulamanın bildiği tutar <b class="hl">${money(bak)}</b>.
      Fark varsa <b class="hl">sayım düzeltmesi</b> olarak kaydedilir — eski kayıtların bozulmaz.`,
    fields: [
      { k: 'gercek', label: 'Cüzdanda gerçekte ne kadar var', type: 'money', v: bak, ph: '1.250' },
      { k: 'not', label: 'Not', v: '', ph: 'Unuttuğum bir harcama olabilir…' }
    ],
    live: (v) => {
      const g = Number(v.gercek);
      if (g == null || !isFinite(g)) return '<div class="ml-bos">Saydığın tutarı yaz.</div>';
      const fark = yuvarla(g - bak);
      if (Math.abs(fark) < 0.005) return '<div class="ml-not">Tutuyor — düzeltme kaydı oluşturulmayacak.</div>';
      return `<div class="ml-satir"><span>Fark</span><b class="num" style="color:${fark > 0 ? 'var(--green)' : 'var(--orange)'}">${fark > 0 ? '+' : '−'}${money(Math.abs(fark))}</b></div>
        <div class="ml-not">${fark > 0 ? 'Cüzdanda beklenenden fazla var — giriş kaydı yazılacak.' : 'Cüzdanda beklenenden az var — çıkış kaydı yazılacak.'}</div>`;
    },
    submit: 'Düzelt'
  });
  if (!r) return;
  const fark = yuvarla((Number(r.gercek) || 0) - bak);
  if (Math.abs(fark) < 0.005) { toast('Tutuyor — düzeltmeye gerek yok', 'ok'); return; }
  nakitKaydet({ tutar: Math.abs(fark), yon: fark > 0 ? 'giren' : 'cikan',
    kategori: fark > 0 ? 'sayim' : 'diger', baslik: 'Sayım düzeltmesi',
    not: r.not || '', etki: 'yok', tarih: toISO(today0()), saat: saatISO(Date.now()) });
  touch();
  toast(`Cüzdan ${money(cuzdanBakiye())} olarak düzeltildi`, 'ok');
}

function nakitOzet(liste, ay) {
  const bugun = today0();
  const gunBas = bugun.getTime(), gunSon = gunBas + DAY;
  const hafBas = gunBas - ((bugun.getDay() + 6) % 7) * DAY;       // pazartesi
  const [y, m] = ay.split('-').map(Number);
  const ayBas = new Date(y, m - 1, 1).getTime(), aySon = new Date(y, m, 1).getTime();
  const tut = (n) => Number(n.tutar) || 0;
  /* HARCAMA = cüzdandan ya da doğrudan çıkan, transfer olmayan kayıt.
     Karta yükleme / birikime koyma transferdir; bütçeye ve kategori dağılımına girmez. */
  const harcamaMi = (n) => n.yon !== 'giren' && !cuzdanTransfer(n);
  const top = (f) => liste.filter(n => harcamaMi(n) && f(n)).reduce((a, n) => a + tut(n), 0);
  const ayListe = liste.filter(n => n.at >= ayBas && n.at < aySon);
  const buAyMi = ay === buAyKey();
  const gunSayisi = buAyMi ? bugun.getDate() : new Date(y, m, 0).getDate();

  const ayHarcama = ayListe.filter(harcamaMi).reduce((a, n) => a + tut(n), 0);
  const ayGiren = ayListe.filter(n => n.yon === 'giren').reduce((a, n) => a + tut(n), 0);
  const ayCikan = ayListe.filter(n => n.yon !== 'giren').reduce((a, n) => a + tut(n), 0);
  const ayTransfer = ayListe.filter(n => n.yon !== 'giren' && cuzdanTransfer(n)).reduce((a, n) => a + tut(n), 0);
  const ayCuzdanNet = ayListe.reduce((a, n) => a + cuzdanDelta(n), 0);

  const kat = {}, katGiris = {};
  ayListe.forEach(n => {
    const k = katGoster(n.kategori || (n.yon === 'giren' ? 'digerGiris' : 'diger'));
    if (n.yon === 'giren') katGiris[k] = (katGiris[k] || 0) + tut(n);
    else if (harcamaMi(n)) kat[k] = (kat[k] || 0) + tut(n);
  });
  const [py, pm] = ayKaydir(ay, -1).split('-').map(Number);
  const oncekiAy = (n) => n.at >= new Date(py, pm - 1, 1).getTime() && n.at < new Date(py, pm, 1).getTime();
  const oncekiToplam = top(oncekiAy);

  /* "Cüzdana uğramadan kartla ödedim" kayıtları kartta da harcama olarak durur.
     Cüzdan sayfası girdiğin her şeyi gösterir (ayHarcama), ama kartla birlikte toplanan yerlerde
     (Ay Özeti, Yıl Özeti, Aylık Akış, Panel) iki kez sayılmasın diye "elden" rakamları ayrıca verilir. */
  const kartlaMi = (n) => String(n.etki || 'yok').split(':')[0] === 'kart';
  const eldenMi = (n) => harcamaMi(n) && !kartlaMi(n);
  const ayKartla = ayListe.filter(n => harcamaMi(n) && kartlaMi(n)).reduce((a, n) => a + tut(n), 0);
  const ayElden = ayHarcama - ayKartla;
  const katElden = {};
  ayListe.forEach(n => { if (eldenMi(n)) { const k = katGoster(n.kategori); katElden[k] = (katElden[k] || 0) + tut(n); } });
  const oncekiElden = liste.filter(n => eldenMi(n) && oncekiAy(n)).reduce((a, n) => a + tut(n), 0);
  const ayGunu = new Date(y, m, 0).getDate();
  return {
    bugun: top(n => n.at >= gunBas && n.at < gunSon), hafta: top(n => n.at >= hafBas && n.at < gunSon),
    bugunGiren: ayListe.filter(n => n.yon === 'giren' && n.at >= gunBas && n.at < gunSon).reduce((a, n) => a + tut(n), 0),
    ayListe, ayToplam: ayHarcama, ayHarcama, ayGiren, ayCikan, ayTransfer, ayCuzdanNet,
    gunlukOrt: gunSayisi ? ayHarcama / gunSayisi : 0, oncekiToplam,
    kategoriler: Object.entries(kat).sort((a, b) => b[1] - a[1]),
    girisKategorileri: Object.entries(katGiris).sort((a, b) => b[1] - a[1]), buAyMi,
    tahmin: buAyMi && gunSayisi ? (ayHarcama / gunSayisi) * ayGunu : null,
    /* kartta sayılanlar hariç */
    ayElden, ayKartla, oncekiElden,
    kategorilerElden: Object.entries(katElden).sort((a, b) => b[1] - a[1]),
    tahminElden: buAyMi && gunSayisi ? (ayElden / gunSayisi) * ayGunu : null
  };
}
