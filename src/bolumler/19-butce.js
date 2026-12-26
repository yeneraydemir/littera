'use strict';
/* ============================================================
   KATEGORİ BÜTÇESİ + "HANGİ KARTLA ALAYIM?"

   Bütçe: D.settings.butceler = { market: 8000, yemek: 4000, … } (aylık, TL)
   Harcanan (takvim ayı, alışveriş tarihine göre — Ay Özeti ile aynı kural):
     kart harcaması (taksitlinin tamamı alındığı aya) − iade
     + cüzdandan / birikimden yapılan harcama (karta işlenen cüzdan kaydı kartta sayıldığı için atlanır,
       karta yükleme / birikime koyma transferdir)
   Uyarı: kategori %80'e ve %100'e gelince bir kez (ay başına) bildirim + uyarı.
   ============================================================ */

function butceHarcamalari(ay) {
  const { bas, son } = ozetAyAraligi(ay);
  const icinde = (at) => at && at >= bas && at < son;
  const kat = {};
  const ekle = (k, t) => { const a = katCoz(k); kat[a] = yuvarla((kat[a] || 0) + t); };
  for (const c of (D.cards || [])) {
    for (const r of (kartDefter(c).islemler || [])) {
      if (!icinde(r.at)) continue;
      if (r.tur === 'harcama') ekle(r.kategori, kSay(r.tutar));
      else if (r.tur === 'iade') ekle(r.kategori, -kSay(r.tutar));
    }
  }
  for (const n of (D.nakitHarcamalar || [])) {
    if (!icinde(n.at) || n.yon === 'giren' || cuzdanTransfer(n)) continue;
    if (String(n.etki || 'yok').split(':')[0] === 'kart') continue;    // kartta sayıldı
    ekle(n.kategori, Number(n.tutar) || 0);
  }
  return kat;
}

/* bütçeler — kaldırılmış kategorinin bütçesi, sayıldığı kategorinin kendi bütçesi varsa ona eklenir (yemek 2000 + kafe 500).
   Yoksa devre dışı kalır: 500₺'lik "kafe" sınırı bütün yemek harcamasına uygulanıp yanlış uyarı vermesin. */
function butceTablosu() {
  const out = {};
  const l = Object.entries((D.settings && D.settings.butceler) || {}).filter(([, t]) => Number(t) > 0);
  for (const [k, t] of l) if (katCoz(k) === k) out[k] = Number(t);
  for (const [k, t] of l) { const a = katCoz(k); if (a !== k && out[a]) out[a] = yuvarla(out[a] + Number(t)); }
  return out;
}
function butceDurum(ay) {
  ay = ay || buAyKey();
  const B = butceTablosu();
  const harc = butceHarcamalari(ay);
  const [y, m] = ay.split('-').map(Number);
  const gunSay = new Date(y, m, 0).getDate();
  const buAyMi = ay === buAyKey();
  const kalanGun = buAyMi ? Math.max(1, gunSay - today0().getDate() + 1) : 0;
  const satirlar = Object.entries(B).filter(([, l]) => Number(l) > 0).map(([k, l]) => {
    const limit = Number(l), harcanan = Math.max(0, harc[k] || 0);
    const yuzde = limit ? harcanan / limit * 100 : 0;
    const kalan = yuvarla(limit - harcanan);
    /* bu hızla giderse ay sonunda */
    const tahmin = buAyMi && today0().getDate() > 3 ? harcanan / today0().getDate() * gunSay : null;
    return { k, limit, harcanan: yuvarla(harcanan), yuzde, kalan, gunluk: buAyMi && kalan > 0 ? kalan / kalanGun : 0, tahmin,
      durum: yuzde >= 100 ? 'asti' : yuzde >= 80 ? 'yakin' : tahmin != null && tahmin > limit * 1.05 ? 'hizli' : 'iyi' };
  }).sort((a, b) => b.yuzde - a.yuzde);
  const limitTop = satirlar.reduce((a, s) => a + s.limit, 0), harcTop = satirlar.reduce((a, s) => a + s.harcanan, 0);
  const butcesiz = Object.entries(harc).filter(([k, t]) => t > 0.5 && !(Number(B[k]) > 0)).sort((a, b) => b[1] - a[1]);
  return { ay, satirlar, limitTop: yuvarla(limitTop), harcTop: yuvarla(harcTop), butcesiz, buAyMi, kalanGun };
}

function butceSatiri(s) {
  const renk = s.durum === 'asti' ? 'red' : s.durum === 'yakin' ? 'orange' : s.durum === 'hizli' ? 'orange' : 'green';
  return `<div class="bt-satir">
    <div class="bt-ust"><span>${esc(katEtiket(s.k))}</span>
      <span class="num"><b class="${s.durum === 'asti' ? 'neg' : ''}">${money(s.harcanan)}</b> <i class="muted">/ ${money(s.limit)}</i></span></div>
    <div class="bar"><i class="${renk}" style="width:${Math.min(100, s.yuzde)}%"></i></div>
    <div class="bt-alt muted">${s.durum === 'asti' ? `<span class="neg">${money(-s.kalan)} aştın</span>`
      : `<span>${money(s.kalan)} kaldı${s.gunluk ? ` · günde ${money(s.gunluk)}` : ''}</span>`}
      ${s.durum === 'hizli' ? `<span class="turuncu">bu hızla ay sonu ~${money(s.tahmin)}</span>` : `<span>%${fmtNum(s.yuzde, 0)}</span>`}</div>
  </div>`;
}

/* Ay Özeti ve Panel için kart */
function butceKarti(ay, kompakt) {
  const b = butceDurum(ay);
  if (!b.satirlar.length) {
    if (kompakt) return '';
    return `<div class="card"><h3>Kategori bütçesi<span class="sp"></span><button class="btn sm" data-butce>Bütçe belirle</button></h3>
      <div class="muted" style="font-size:12px;line-height:1.6">Market, yemek, yakıt gibi kategorilere aylık sınır koy; %80'e gelince ve aşınca uyarayım.
      ${b.butcesiz.length ? `<br>Bu ay en çok: ${b.butcesiz.slice(0, 3).map(([k, t]) => `${esc(katEtiket(k))} ${money(t)}`).join(' · ')}` : ''}</div></div>`;
  }
  const liste = kompakt ? b.satirlar.slice(0, 4) : b.satirlar;
  return `<div class="card"><h3>Kategori bütçesi<span class="sp"></span>
      <span class="muted" style="font-weight:450">${money(b.harcTop)} / ${money(b.limitTop)}</span>
      <button class="btn sm ghost" data-butce style="margin-left:8px">Düzenle</button></h3>
    <div class="bt-liste">${liste.map(butceSatiri).join('')}</div>
    ${kompakt && b.satirlar.length > 4 ? `<div class="muted" style="font-size:11px;margin-top:6px">+${b.satirlar.length - 4} kategori daha · Ay Özeti'nde</div>` : ''}
    ${!kompakt && b.butcesiz.length ? `<div class="ml-not">Bütçesi olmayan harcamalar: ${b.butcesiz.slice(0, 5).map(([k, t]) => `${esc(katEtiket(k))} ${money(t)}`).join(' · ')}</div>` : ''}
  </div>`;
}
function butceBagla() { $$('[data-butce]').forEach(b => b.onclick = () => butceDuzenle()); }

async function butceDuzenle() {
  const B = butceTablosu();
  /* son 3 ayın ortalaması öneri olarak */
  const ort = {};
  for (let j = 1; j <= 3; j++) for (const [k, t] of Object.entries(butceHarcamalari(ayKaydir(buAyKey(), -j)))) ort[k] = (ort[k] || 0) + t / 3;
  const katlar = harcamaKatlari().map(z => z[0]);
  const alanlar = katlar.map(k => ({ k: 'b_' + k, label: katEtiket(k), type: 'money', v: Number(B[k]) > 0 ? Number(B[k]) : null,
    ph: ort[k] > 1 ? 'ort. ' + paraBicim(Math.round(ort[k])) : 'bütçe yok',
    oneriler: ort[k] > 1 ? [paraBicim(Math.ceil(ort[k] / 100) * 100)] : [], oneriAd: ['Son 3 ay'] }));
  const gruplar = [];
  for (let i = 0; i < alanlar.length; i += 3) gruplar.push({ type: 'group', cols: 3, items: alanlar.slice(i, i + 3) });
  const r = await modal({
    title: 'Aylık kategori bütçesi', wide: true, submit: 'Kaydet',
    desc: 'Her kategori için ay başına harcamak istediğin en fazla tutarı yaz; boş bırakılana bütçe konmaz. Kart ve cüzdan birlikte sayılır. %80\'e gelince ve aşınca bildirim gelir.',
    fields: gruplar,
    live: (v) => { const t = katlar.reduce((a, k) => a + (Number(v['b_' + k]) || 0), 0); return t ? kSat('Aylık toplam bütçe', money(t)) : ''; }
  });
  if (!r) return;
  const yeni = {};
  for (const k of katlar) { const t = Number(r['b_' + k]); if (t > 0) yeni[k] = yuvarla(t); }
  D.settings.butceler = yeni;
  touch();
  toast(Object.keys(yeni).length ? `${Object.keys(yeni).length} kategoriye bütçe konuldu` : 'Bütçeler kaldırıldı', 'ok');
}

/* %80 ve %100 uyarısı — ay başına kategori başına bir kez */
function butceKontrol() {
  if (!D || !D.settings || !D.settings.butceler || !Object.keys(D.settings.butceler).length) return;
  const b = butceDurum(buAyKey());
  D.butceUyari = D.butceUyari || {};
  let degisti = false;
  for (const s of b.satirlar) {
    const esik = s.yuzde >= 100 ? 100 : s.yuzde >= 80 ? 80 : 0;
    if (!esik) continue;
    const anahtar = b.ay + ':' + s.k;
    if ((D.butceUyari[anahtar] || 0) >= esik) continue;
    D.butceUyari[anahtar] = esik; degisti = true;
    const baslik = esik === 100 ? `${katEtiket(s.k)} bütçesi aşıldı` : `${katEtiket(s.k)} bütçesinin %${fmtNum(s.yuzde, 0)}'i harcandı`;
    const govde = esik === 100 ? `Bu ay ${money(s.harcanan)} — bütçe ${money(s.limit)} (${money(-s.kalan)} fazla)` : `${money(s.harcanan)} / ${money(s.limit)} · ${money(s.kalan)} kaldı${s.gunluk ? `, günde ${money(s.gunluk)}` : ''}`;
    toast(`${baslik} · ${govde}`, esik === 100 ? 'err' : 'warn');
    try { window.api.notify(baslik, govde); } catch (_) {}
  }
  /* eski ayların kayıtlarını temizle */
  for (const k of Object.keys(D.butceUyari)) if (k.slice(0, 7) < ayKaydir(buAyKey(), -2)) { delete D.butceUyari[k]; degisti = true; }
  if (degisti) save();
}

/* ============================================================
   HANGİ KARTLA ALAYIM?
   Bugün yapılan harcama hangi ekstreye yazılır → o ekstrenin son ödeme günü.
   En geç ödenen (en uzun faizsiz süre veren) kart en iyisidir; limiti yetmeyen elenir.
   ============================================================ */
function kartOnerileri(tutar, tarih) {
  const t = Number(tutar) || 0;
  const bugun = tarih ? new Date(tarih) : new Date();
  return (D.cards || []).map(c => {
    const x = kartMotor(c);
    const ekstre = harcamaEkstreAyi(c, bugun.getTime());
    const sonOdeme = sonOdemeTarihi(c, ekstre);
    const kesim = kesimTarihiAy(c, ekstre);
    const gun = Math.round((parseD(sonOdeme) - new Date(bugun.getFullYear(), bugun.getMonth(), bugun.getDate())) / DAY);
    const yeter = !x.L || x.kullanilabilir + 0.005 >= t;
    return { c, x, ekstre, sonOdeme, kesim, gun, yeter, kesimeGun: Math.round((parseD(kesim) - new Date(bugun.getFullYear(), bugun.getMonth(), bugun.getDate())) / DAY) };
  }).sort((a, b) => (b.yeter - a.yeter) || (b.gun - a.gun));
}

async function kartOneriPenceresi() {
  if (!(D.cards || []).length) { toast('Önce bir kart ekle', 'err'); return; }
  await modal({
    title: 'Hangi kartla alayım?', submit: 'Tamam', vazgec: 'Kapat',
    desc: 'Bugün yapacağın harcama hangi ekstreye yazılır, ne zaman ödersin? En geç ödeyeceğin kart en uzun <b class="hl">faizsiz süreyi</b> verir. Limiti yetmeyen kart sona düşer.',
    fields: [{ k: 'tutar', label: 'Harcama tutarı (isteğe bağlı — limit kontrolü için)', type: 'money', v: null, ph: '5.000' }],
    live: (v) => {
      const l = kartOnerileri(v.tutar || 0);
      return l.map((o, i) => `<div class="ko-oneri ${i === 0 && o.yeter ? 'en-iyi' : ''} ${o.yeter ? '' : 'yetmez'}">
        <div class="ko-sira">${i === 0 && o.yeter ? '★' : i + 1}</div>
        <div class="body"><b>${esc(o.c.name || 'Kart')}</b>
          <div class="muted">${ayEtiketi(o.ekstre)} ekstresine yazılır (kesim ${fmtShort(o.kesim)}${o.kesimeGun <= 2 ? ` · <span class="turuncu">${o.kesimeGun <= 0 ? 'bugün kesim' : relDays(o.kesimeGun)}</span>` : ''}) · son ödeme <b>${fmtShort(o.sonOdeme)}</b></div>
          ${o.yeter ? '' : `<div class="neg">Kullanılabilir limit ${money(o.x.kullanilabilir)} — yetmiyor</div>`}</div>
        <div class="ko-gun"><b class="num">${o.gun}</b><span>gün faizsiz</span></div>
      </div>`).join('') + (l.length > 1 && l[0].yeter ? `<div class="ml-not">${esc(l[0].c.name)} ile alırsan ödemeyi ${l[0].gun - l[l.length - 1].gun > 0 ? `${l[0].gun - l[l.length - 1].gun} gün daha geç` : 'aynı sürede'} yaparsın. Kesim günü harcaması bir sonraki ekstreye yazılır — kesimden hemen sonra alışveriş en uzun süreyi verir.</div>` : '');
    }
  });
}

