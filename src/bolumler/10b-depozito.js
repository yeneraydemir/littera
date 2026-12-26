'use strict';
/* ============================================================
   DEPOZİTO — geri dönecek güvence parası (kira, elektrik, kiralık araç…)

   D.depozitolar = [{ id, yon: 'verdim' | 'aldim', ad, kisi, tutar, currency, tarih, iadeTarihi, hesap, bag, not,
                      iadeler: [{ id, at, tutar, kesinti, neden, hesap, bag }] }]
     verdim  para bende değil ama benim   → kalan kısmı net varlıkta VARLIK
     aldim   para bende ama benim değil   → kalan kısmı net varlıkta YÜKÜMLÜLÜK
   kalan = tutar − Σ(iade + kesinti). Depozito harcama ya da gelir SAYILMAZ; kategori, bütçe ve gelir
   geçmişine girmez. hesap: 'yok' (sadece kayıt) | 'cuzdan' | 'birikim:<id>'. Her hareket yaptığı değişikliği
   bag'de saklar; düzenlenince / silinince aynen geri alınır. Cüzdan kaydının etkisi 'depozito:<id>'dir.
   ============================================================ */
/* krediId'li kayıt = bankada bloke duran kredi parası. Tutarı ve tarihi krediden gelir, iadesi burada tutulur. */
const depKredi = (d) => d && d.krediId ? (D.krediler || []).find(z => z.id === d.krediId) || null : null;
const depKrediBlokesi = (k) => (D.depozitolar || []).find(z => z.krediId === k.id) || null;
const depTamAd = (d) => d.krediId ? d.ad : d.ad + ' depozitosu';
/* kredinin "bloke" alanını depozito kaydına yansıtır; hesap bakiyelerine dokunmaz */
function krediBlokeEsitle(k) {
  const d = depKrediBlokesi(k), tutar = yuvarla(k.bloke);
  if (!(tutar > 0)) { if (d) D.depozitolar = D.depozitolar.filter(z => z !== d); return null; }
  const y = d || { id: uid(), krediId: k.id, iadeler: [], bag: {}, hesap: 'yok', createdAt: Date.now(), not: '' };
  Object.assign(y, { yon: 'verdim', ad: (k.ad || 'Kredi') + ' blokesi', kisi: k.banka || 'Banka', tutar, currency: 'TRY', tarih: k.kullandirim || (d && d.tarih) || toISO(today0()), iadeTarihi: k.blokeTarih || null });
  if (!d) (D.depozitolar = D.depozitolar || []).push(y);
  return y;
}
/* kredi kartında / kapanan kredide gösterilen satır */
function krediBlokeSatiri(k) {
  const d = depKrediBlokesi(k); if (!d) return '';
  const n = depozitoNormal(d);
  return `<div class="kesim-not flexr" style="gap:10px;flex-wrap:wrap"><span>⚿ Bankada bloke <b>${money(n.bitti ? n.tutar : n.kalan)}</b> · ${n.bitti ? `<b class="pos">geri alındı ✓</b>${n.kesinti > 0.005 ? ` (${money(n.kesinti)} kesildi)` : ''}`
    : `${n.iadeTarihi ? `<span class="${n.gecikti ? 'neg' : ''}">${krTarih(n.iadeTarihi)} günü çözülecek · ${relDays(n.gun)}</span>` : ''}${n.iade > 0.005 ? ` · ${money(n.iade)} geri alındı` : ''}`}</span>
    ${n.bitti ? '' : `<button class="btn sm ${n.gun != null && n.gun <= 0 ? 'primary' : ''}" data-depiade="${d.id}">✓ Geri aldım</button>`}</div>`;
}
const depBul = (id) => (D.depozitolar || []).find(z => z.id === id) || null;

function depozitoNormal(d) {
  const cur = d.currency || 'TRY', kur = toTRY(1, cur);
  const iade = yuvarla((d.iadeler || []).reduce((a, z) => a + (Number(z.tutar) || 0), 0));
  const kesinti = yuvarla((d.iadeler || []).reduce((a, z) => a + (Number(z.kesinti) || 0), 0));
  const kalan = Math.max(0, yuvarla((Number(d.tutar) || 0) - iade - kesinti));
  let iadeTarihi = d.iadeTarihi || null;
  if (d.krediId && !iadeTarihi) { const o = kredilerHesapli().find(z => z.k.id === d.krediId); iadeTarihi = o ? o.x.blokeTarih : null; }
  const gun = iadeTarihi ? daysTo(iadeTarihi) : null, bitti = kalan <= 0.005;
  return { ...d, d, cur, iadeTarihi, tamAd: depTamAd(d), verdim: d.yon !== 'aldim', iade, kesinti, kalan, bitti, gun, gecikti: !bitti && gun != null && gun < 0,
    kalanTRY: kur == null ? null : kalan * kur };
}
function depozitoOzet() {
  const hepsi = (D.depozitolar || []).map(depozitoNormal), acik = hepsi.filter(n => !n.bitti);
  const top = (l) => yuvarla(l.reduce((a, n) => a + (n.kalanTRY || 0), 0));
  return { hepsi, acik, verilen: top(acik.filter(n => n.verdim)), alinan: top(acik.filter(n => !n.verdim)), kurYok: acik.some(n => n.kalanTRY == null) };
}

/* ---------- hesap etkisi ---------- */
const depHesapBirikim = (hesap) => { const [t, id] = String(hesap || '').split(':'); return t === 'birikim' ? (D.savings || []).find(z => z.id === id) || null : null; };
function depHesapSecenek() {
  return [['yok', 'Sadece kaydet — hiçbir hesap değişmesin'], ['cuzdan', '₺ Cüzdan (nakit)']]
    .concat((D.savings || []).map(b => [`birikim:${b.id}`, `◈ ${b.name} birikimi`]));
}
const depHesapEtiket = (hesap) => hesap === 'cuzdan' ? 'cüzdan' : String(hesap || 'yok') === 'yok' ? '' : (depHesapBirikim(hesap) || { name: 'silinmiş birikim' }).name;
/* isaret: +1 para hesaba girer, −1 çıkar → geri alınabilir bağ */
function depEtkiUygula(d, hesap, isaret, tutar, at, baslik) {
  tutar = yuvarla(tutar);
  if (!(tutar > 0)) return {};
  if (hesap === 'cuzdan') {
    const n = { id: uid(), createdAt: Date.now(), at, yon: isaret > 0 ? 'giren' : 'cikan', tutar, baslik, kategori: isaret > 0 ? 'iade' : 'diger', not: '', etki: 'depozito:' + d.id, bag: {} };
    (D.nakitHarcamalar = D.nakitHarcamalar || []).push(n);
    return { nakitId: n.id };
  }
  const b = depHesapBirikim(hesap);
  return b ? { birikimId: b.id, birikimDelta: birikimOynat(b, isaret * tutar) } : {};
}
function depEtkiGeriAl(bag) {
  if (!bag) return;
  if (bag.nakitId) D.nakitHarcamalar = (D.nakitHarcamalar || []).filter(z => z.id !== bag.nakitId);
  if (bag.birikimId && bag.birikimDelta) birikimOynat((D.savings || []).find(z => z.id === bag.birikimId), -bag.birikimDelta);
}
/* seçilen hesap bu tutarı kaldırır mı? eskiBag: düzenlemede geri alınacak etki */
function depHesapHata(hesap, cur, isaret, tutar, eskiBag) {
  if (hesap === 'cuzdan' && cur !== 'TRY') return 'Cüzdan ₺ tutar — döviz depozitoda birikim seç ya da "Sadece kaydet" de';
  const b = depHesapBirikim(hesap);
  if (!b) return null;
  const bc = b.currency || 'TRY';
  if (bc !== cur) return `${b.name} birikimi ${CUR_NAME[bc] || bc} — depozitonun birimiyle aynı olmalı`;
  const varOlan = yuvarla((Number(b.amount) || 0) - (eskiBag && eskiBag.birikimId === b.id ? Number(eskiBag.birikimDelta) || 0 : 0));
  return isaret < 0 && tutar > varOlan + 0.005 ? `${b.name} birikiminde ${money(varOlan, bc)} var, yetmiyor` : null;
}

/* ---------- kayıt ---------- */
function depozitoKaydet(v, d) {
  const isNew = !d;
  if (d) depEtkiGeriAl(d.bag); else d = { id: uid(), iadeler: [], createdAt: Date.now() };
  Object.assign(d, { yon: v.yon === 'aldim' ? 'aldim' : 'verdim', ad: v.ad || 'Depozito', kisi: v.kisi || '', tutar: yuvarla(v.tutar), currency: v.currency || 'TRY',
    tarih: v.tarih || toISO(today0()), iadeTarihi: v.iadeTarihi || null, hesap: v.hesap || 'yok', not: v.not || '' });
  d.bag = depEtkiUygula(d, d.hesap, d.yon === 'aldim' ? 1 : -1, d.tutar, zamanBirlestir(d.tarih, '12:00'), `${d.ad} depozitosu`);
  if (isNew) (D.depozitolar = D.depozitolar || []).push(d);
  return d;
}
function depozitoIadeEkle(d, v) {
  const z = { id: uid(), at: zamanBirlestir(v.tarih, '12:00'), tutar: yuvarla(v.tutar), kesinti: yuvarla(v.kesinti), neden: v.neden || '', hesap: v.hesap || 'yok' };
  z.bag = depEtkiUygula(d, z.hesap, d.yon === 'aldim' ? -1 : 1, z.tutar, z.at, `${depTamAd(d)} iadesi`);
  (d.iadeler = d.iadeler || []).push(z);
  return z;
}
function depozitoIadeSil(d, id) {
  const z = (d.iadeler || []).find(y => y.id === id);
  if (!z) return;
  depEtkiGeriAl(z.bag);
  d.iadeler = d.iadeler.filter(y => y.id !== id);
}
/* süren depozito yanlış girilmiştir: hesap etkileri geri alınır. Kapanan yalnız listeden kalkar, para hareketleri kalır. */
function depozitoSil(d) {
  if (!depozitoNormal(d).bitti) { for (const z of (d.iadeler || []).slice()) depozitoIadeSil(d, z.id); depEtkiGeriAl(d.bag); }
  D.depozitolar = (D.depozitolar || []).filter(z => z.id !== d.id);
}

async function editDepozito(d) {
  if (depKredi(d)) return editKredi(depKredi(d));
  const n = d ? depozitoNormal(d) : null, bagli = n ? yuvarla(n.iade + n.kesinti) : 0;
  const r = await modal({
    title: d ? 'Depozitoyu Düzenle' : 'Depozito Ekle', wide: true, submit: d ? 'Kaydet' : 'Ekle',
    desc: 'Ev sahibine, elektrik ya da araç kiralama şirketine verdiğin <b class="hl">geri alacağın</b> para; ya da kiracından aldığın <b class="hl">geri vereceğin</b> para. Harcama ya da gelir sayılmaz.',
    fields: [
      { type: 'group', cols: 3, items: [
        { k: 'yon', label: 'Yön', type: 'select', v: d ? d.yon : 'verdim', opts: [['verdim', 'Ben verdim — geri alacağım'], ['aldim', 'Ben aldım — geri vereceğim']] },
        { k: 'ad', label: 'Ne için', v: d ? d.ad : '', ph: 'Ev kirası, elektrik, araç…' },
        { k: 'kisi', label: 'Kişi / kurum', v: d ? d.kisi : '', ph: 'Ev sahibi, şirket…' }
      ] },
      { type: 'group', cols: 4, items: [
        { k: 'tutar', label: 'Tutar', type: 'money', sim: '', v: d ? d.tutar : null, ph: '30.000' },
        { k: 'currency', label: 'Birim', type: 'select', v: d ? d.currency || 'TRY' : 'TRY', opts: Object.entries(CUR_NAME).filter(([k]) => k !== 'GOLD') },
        { k: 'tarih', label: 'Verildiği tarih', type: 'date', v: d ? d.tarih : toISO(today0()) },
        { k: 'iadeTarihi', label: 'İade tarihi (belliyse)', type: 'date', v: d ? d.iadeTarihi || '' : '' }
      ] },
      { k: 'hesap', label: 'Para hangi hesaptan çıktı / hangi hesaba girdi', type: 'select', v: d ? d.hesap || 'yok' : 'yok', opts: depHesapSecenek() },
      { k: 'not', label: 'Not', v: d ? d.not : '', ph: 'Sözleşme no, iade koşulu…' }
    ],
    live: (v) => {
      if (!(v.tutar > 0)) return '';
      const b = depHesapBirikim(v.hesap), ver = v.yon !== 'aldim';
      return `<div class="ml-not">${v.hesap === 'yok' ? 'Eskiden verdiğin depozitoda böyle bırak: hiçbir bakiye değişmez.'
        : `${money(v.tutar, v.currency)} ${esc(v.hesap === 'cuzdan' ? 'cüzdan' : b ? b.name : '')} ${ver ? 'bakiyesinden düşer' : 'bakiyesine eklenir'}.`}
        Net varlıkta ${ver ? 'varlık' : 'yükümlülük'} olarak görünür.${v.iadeTarihi ? ' İade günü takvimde görünür, hatırlatırım.' : ''}</div>`;
    },
    onSubmit: (v) => {
      const cur = v.currency || 'TRY';
      if (!v.ad) { toast('Ne için olduğunu yaz', 'err'); return false; }
      if (!(v.tutar > 0)) { toast('Tutarı yaz', 'err'); return false; }
      if (n && bagli > 0 && (v.yon !== d.yon || cur !== n.cur)) { toast('İadesi başlamış depozitonun yönü ve birimi değişmez', 'err'); return false; }
      if (v.tutar < bagli - 0.005) { toast(`Tutar, iade edilen ${money(bagli, cur)}'den az olamaz`, 'err'); return false; }
      const h = depHesapHata(v.hesap, cur, v.yon === 'aldim' ? 1 : -1, v.tutar, d && d.bag);
      if (h) { toast(h, 'err'); return false; }
    }
  });
  if (!r) return;
  const y = depozitoKaydet(r, d);
  touch();
  toast(`${y.ad} depozitosu ${d ? 'güncellendi' : 'eklendi'} · ${money(y.tutar, y.currency)}`, 'ok');
}

async function depozitoIade(d) {
  const n = depozitoNormal(d), ver = n.verdim, isaret = ver ? 1 : -1;
  const r = await modal({
    title: `${d.ad} — ${d.krediId ? 'parayı geri aldım' : ver ? 'depozitoyu geri aldım' : 'depozitoyu geri verdim'}`, submit: 'Kaydet',
    desc: `${d.krediId ? 'Bankada bloke duran' : 'Kalan depozito'} <b class="hl">${money(n.kalan, n.cur)}</b>. Kesinti yapıldıysa ayrıca yaz.`,
    fields: [
      { type: 'group', cols: 2, items: [
        { k: 'tutar', label: ver ? 'Geri aldığın tutar' : 'Geri verdiğin tutar', type: 'money', sim: CUR[n.cur] || '₺', v: n.kalan },
        { k: 'tarih', label: 'Tarih', type: 'date', v: toISO(today0()) }
      ] },
      { type: 'group', cols: 2, items: [
        { k: 'kesinti', label: 'Kesilen tutar (varsa)', type: 'money', sim: CUR[n.cur] || '₺', v: null, ph: '0' },
        { k: 'neden', label: 'Neden kesildi', v: '', ph: 'Boya, hasar, son fatura…' }
      ] },
      { k: 'hesap', label: ver ? 'Para nereye girdi' : 'Para nereden çıktı', type: 'select', v: d.hesap || 'yok', opts: depHesapSecenek() }
    ],
    live: (v) => {
      const k = yuvarla(n.kalan - (v.tutar || 0) - (v.kesinti || 0));
      if (k < -0.005) return `<div class="ml-not neg">Toplam, kalan depozitoyu ${money(-k, n.cur)} aşıyor.${v.kesinti > 0 ? ' Kesilen kadarını yukarıdaki tutardan düş.' : ''}</div>`;
      return kSat('Sonra kalan', k > 0.005 ? money(k, n.cur) : 'kapanıyor ✓', k > 0.005 ? 'var(--orange)' : 'var(--green)');
    },
    onSubmit: (v) => {
      const t = yuvarla(v.tutar), k = yuvarla(v.kesinti);
      if (t < 0 || k < 0 || !(t + k > 0)) { toast('Tutarı yaz', 'err'); return false; }
      if (t + k > n.kalan + 0.005) { toast(`Toplam, kalan ${money(n.kalan, n.cur)}'yi aşıyor`, 'err'); return false; }
      const h = t > 0 ? depHesapHata(v.hesap, n.cur, isaret, t) : null;
      if (h) { toast(h, 'err'); return false; }
    }
  });
  if (!r) return;
  const z = depozitoIadeEkle(d, r), y = depozitoNormal(d), nere = depHesapEtiket(z.hesap);
  touch();
  toastGeriAl(`${d.ad}: ${money(z.tutar, n.cur)} ${ver ? 'geri alındı' : 'geri verildi'}${nere && z.tutar > 0 ? ' · ' + nere : ''} · ${y.bitti ? 'kapandı ✓' : 'kalan ' + money(y.kalan, n.cur)}`,
    () => { depozitoIadeSil(d, z.id); touch(); });
}

/* ---------- ekran ---------- */
function depozitoSatiri(n) {
  return `<div class="item borc ha ${n.bitti ? 'bitmis' : ''}" style="flex-wrap:wrap">
    <div class="yon-ok ${n.verdim ? 'al' : 'bo'}" style="font-size:14px">⚿</div>
    <div class="body">
      <div class="t">${esc(n.ad)}<span class="tag ${n.verdim ? 'green' : 'orange'}">${n.krediId ? 'bankada bloke' : n.verdim ? 'geri alacağım' : 'geri vereceğim'}</span>
        ${n.bitti ? '<span class="tag green">kapandı</span>' : n.gecikti ? '<span class="tag red">iade tarihi geçti</span>' : ''}</div>
      <div class="m">${n.kisi ? `<span>${esc(n.kisi)}</span>` : ''}<span>${n.verdim ? 'verildi' : 'alındı'} ${fmtDate(n.tarih, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
        ${!n.bitti && n.iadeTarihi ? `<span class="${n.gecikti ? 'neg' : ''}">iade ${fmtDate(n.iadeTarihi, { day: 'numeric', month: 'short', year: 'numeric' })} · ${relDays(n.gun)}</span>` : ''}
        ${n.iade > 0.005 && !n.bitti ? `<span>toplam ${money(n.tutar, n.cur)}</span>` : ''}
        ${n.kesinti > 0.005 ? `<span class="${n.verdim ? 'neg' : ''}">kesilen ${money(n.kesinti, n.cur)}</span>` : ''}</div>
      ${n.not ? `<div class="note">${esc(n.not)}</div>` : ''}
    </div>
    <div class="borc-tutar"><div class="num" style="font-size:17px;font-weight:600;color:${n.verdim ? 'var(--green)' : 'var(--orange)'}">${money(n.bitti ? n.tutar : n.kalan, n.cur)}</div>
      ${n.bitti ? '' : `<button class="btn sm ${n.gun != null && n.gun <= 0 ? 'primary' : ''} borc-hizli" data-depiade="${n.id}">✓ ${n.verdim ? 'Geri aldım' : 'Geri verdim'}</button>`}</div>
    <div class="acts"><button class="btn sm ghost" data-depduz="${n.id}">Düzenle</button>${depKredi(n) ? '' : `<button class="btn sm ghost" data-depsil="${n.id}" style="color:#ff8d85">Sil</button>`}</div>
    ${(n.iadeler || []).length ? `<div class="borc-hareketler">${n.iadeler.map(z => `<div class="bh-satir"><span class="bh-tarih">${fmtDate(toISO(new Date(z.at)), { day: 'numeric', month: 'short', year: 'numeric' })}</span>
      <b class="num">${money(z.tutar, n.cur)}</b><span class="bh-hedef">${n.verdim ? 'geri alındı' : 'geri verildi'}${depHesapEtiket(z.hesap) && z.tutar > 0 ? ' · ' + esc(depHesapEtiket(z.hesap)) : ''}${z.kesinti > 0 ? ` · ${money(z.kesinti, n.cur)} kesildi${z.neden ? ': ' + esc(z.neden) : ''}` : ''}</span><span class="sp"></span>
      <button class="btn sm ghost" data-depgeri="${n.id}|${z.id}" style="color:#ff8d85">Geri al</button></div>`).join('')}</div>` : ''}
  </div>`;
}
function depozitoKarti() {
  const o = depozitoOzet();
  const sira = (l) => l.slice().sort((a, b) => (a.gun ?? 9e9) - (b.gun ?? 9e9));
  return `<div class="card" id="depKart"><h3>Depozitolar<span class="sp"></span>
      <span class="muted" style="font-weight:450">${[o.verilen ? `geri alacağın ${money(o.verilen)}` : '', o.alinan ? `geri vereceğin ${money(o.alinan)}` : ''].filter(Boolean).join(' · ')}</span>
      <button class="btn sm" data-depekle style="margin-left:8px">+ Depozito</button></h3>
    ${o.hepsi.length ? sira(o.acik).concat(o.hepsi.filter(n => n.bitti)).map(depozitoSatiri).join('')
      : empty('⚿', 'Depozito yok.<br>Ev, elektrik, kiralık araç için verdiğin ya da kiracından aldığın depozitoyu ekle; iadesini unutma.')}
  </div>`;
}
function depozitoBagla(v) {
  $$('[data-depekle]').forEach(el => el.onclick = () => editDepozito());
  const bag = (ad, f) => $$(`[data-${ad}]`, v).forEach(el => el.onclick = () => { const d = depBul(el.dataset[ad].split('|')[0]); if (d) f(d, el); });
  bag('depiade', depozitoIade);
  bag('depduz', editDepozito);
  bag('depgeri', async (d, el) => {
    const z = (d.iadeler || []).find(y => y.id === el.dataset.depgeri.split('|')[1]); if (!z) return;
    if (!await window.api.confirm({ title: 'İade geri alınsın mı?', message: `${d.ad} · ${money(z.tutar, d.currency)}`, detail: depHesapEtiket(z.hesap) ? `Etkisi de geri alınır: ${depHesapEtiket(z.hesap)}.` : 'Kalan depozito yeniden hesaplanır.' })) return;
    depozitoIadeSil(d, z.id); touch(); toast('İade geri alındı', 'ok');
  });
  bag('depsil', async (d) => {
    const n = depozitoNormal(d), etkili = !n.bitti && [d, ...(d.iadeler || [])].some(z => z.bag && (z.bag.nakitId || z.bag.birikimId));
    if (!await confirmDel(`"${d.ad}" depozitosu silinecek.${etkili ? ' Cüzdan / birikimde yaptığı değişiklik de geri alınır.' : ' Hesap bakiyelerin değişmez.'}`)) return;
    depozitoSil(d); touch(); toast('Depozito silindi');
  });
}
/* cüzdandaki depozito kaydı oradan değiştirilemez; depozitonun kendisine götürür */
function depozitoyaGit(n) {
  const [t, id] = String((n && n.etki) || '').split(':');
  if (t !== 'depozito' || !depBul(id)) return false;
  VIEW = 'gelir'; render();
  const k = $('#depKart'); if (k) k.scrollIntoView({ block: 'center' });
  toast('Bu kayıt bir depozitoya bağlı — buradan düzenle', 'ok');
  return true;
}
