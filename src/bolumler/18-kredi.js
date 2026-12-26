'use strict';
/* ============================================================
   KREDİLER — ihtiyaç, konut, taşıt, ticari…
   Hesap motoru: src/kredi.js. Burada ekran, sihirbaz ve diğer
   bölümlerin (takvim, akış, net varlık, panel) kullandığı özetler var.
   ============================================================ */

/* render başına bir kez hesapla (takvim 42 hücre × kredi kadar çağırır) */
let _krediNB = null, _krediNBTik = -1;
function kredilerHesapli() {
  if (_krediNBTik !== RENDER_TIK || !_krediNB) {
    _krediNB = (D.krediler || []).map(k => ({ k, x: krediDurum(k, toISO(today0())) }));
    _krediNBTik = RENDER_TIK;
  }
  return _krediNB;
}
function krediOzet() {
  const liste = kredilerHesapli().filter(o => !o.x.bitti);
  const buAy = buAyKey();
  let buAyToplam = 0, buAyKalan = 0;
  for (const o of liste) for (const s of o.x.plan) if (s.tarih.slice(0, 7) === buAy) { buAyToplam += s.taksit; if (!s.odendi) buAyKalan += s.taksit; }
  const siradakiler = liste.filter(o => o.x.siradaki).map(o => ({ ...o, s: o.x.siradaki })).sort((a, b) => a.s.tarih.localeCompare(b.s.tarih));
  return {
    liste, aktif: liste.length,
    kalanAnapara: yuvarla(liste.reduce((a, o) => a + (o.x.kalanAnapara != null ? o.x.kalanAnapara : o.x.kalanTutar), 0)),
    kalanTutar: yuvarla(liste.reduce((a, o) => a + o.x.kalanTutar, 0)),
    kalanFaiz: yuvarla(liste.reduce((a, o) => a + o.x.kalanFaiz, 0)),
    buAyToplam: yuvarla(buAyToplam), buAyKalan: yuvarla(buAyKalan),
    benimKalan: yuvarla(liste.reduce((a, o) => a + o.x.benimKalan, 0)),
    payAlacak: yuvarla(kredilerHesapli().reduce((a, o) => a + o.x.payAlacak, 0)),
    payGecikmis: yuvarla(kredilerHesapli().reduce((a, o) => a + o.x.payGecikmis, 0)),
    geciken: liste.reduce((a, o) => a + o.x.geciken.length, 0),
    gecikenTutar: yuvarla(liste.reduce((a, o) => a + o.x.gecikenTutar, 0)),
    siradaki: siradakiler[0] || null, siradakiler
  };
}
/* akış: ay ay kredi taksitleri (i=0 bu ay — yalnız ödenmemişler) */
function krediAyToplami(ayKey, sadeceOdenmemis) {
  let t = 0; const kalemler = [];
  for (const o of kredilerHesapli()) {
    if (o.k.kapandi) continue;
    for (const s of o.x.plan) {
      if (s.tarih.slice(0, 7) !== ayKey || (sadeceOdenmemis && s.odendi)) continue;
      t += s.taksit; kalemler.push({ k: o.k, s, adet: o.x.adet });
    }
  }
  return { tutar: yuvarla(t), kalemler };
}
/* akış: ay ay kredi paylarından beklenen tahsilat (i=0 bu ay — yalnız henüz ödenmemiş kısım) */
function krediPayAyToplami(ayKey, sadeceKalan) {
  let t = 0; const kalemler = [];
  for (const o of kredilerHesapli()) for (const p of o.x.paylar) for (const s of p.sira) {
    if (s.tarih.slice(0, 7) !== ayKey) continue;
    const tut = sadeceKalan ? Math.max(0, s.beklenen - s.odenen) : s.beklenen;
    if (tut > 0.005) { t += tut; kalemler.push({ k: o.k, p: p.pay, s, tutar: yuvarla(tut) }); }
  }
  return { tutar: yuvarla(t), kalemler };
}
/* Ay Özeti: o ay tahsil edilen kredi payları */
function krediPayTahsilatlari(bas, son) {
  const out = [];
  for (const k of (D.krediler || [])) for (const p of (k.paylar || [])) for (const t of (p.tahsilatlar || []))
    if (t.at >= bas && t.at < son) out.push({ ad: `${p.kisi || 'Kişi'} — ${k.ad || 'kredi'} payı`, tutar: Number(t.tutar) || 0, at: t.at, nere: 'Kredi payı' });
  return out;
}

/* takvim: o güne düşen taksitler */
function krediVadeleri(iso) {
  const out = [];
  for (const o of kredilerHesapli()) {
    const s = o.k.kapandi ? null : o.x.plan.find(z => z.tarih === iso);
    if (s) out.push({ tur: 'kredi', ad: `${o.k.ad || 'Kredi'} · ${s.no}/${o.x.adet}. taksit`, tutar: s.taksit, yon: 'cikan',
      ipucu: s.odendi ? 'ödendi ✓' : s.gecikti ? 'gecikti — ödenmedi' : `${s.odemesiz ? 'ödemesiz dönem · yalnız faiz' : 'anapara ' + money(s.anapara)}${o.k.otomatik !== false ? ' · hesaptan otomatik' : ''}`,
      git: 'kredi' });
    for (const p of o.x.paylar) {
      const z = p.sira.find(y => y.tarih === iso);
      if (!z || z.beklenen <= 0.005) continue;
      const kalan = yuvarla(z.beklenen - z.odenen);
      out.push({ tur: 'alacak', ad: `${p.pay.kisi || 'Kişi'} — ${o.k.ad || 'kredi'} payı`, tutar: kalan > 0.005 ? kalan : z.beklenen, yon: kalan > 0.005 ? 'giren' : '',
        ipucu: kalan <= 0.005 ? 'ödedi ✓' : `%${fmtNum(p.oran * 100, 0)} pay${z.odenen > 0.005 ? ` · ${money(z.odenen)} ödedi` : ''}`, git: 'kredi' });
    }
  }
  return out;
}

/* ---------- taksit hangi hesaptan çıkıyor ----------
   k.odemeHesabi = 'birikim:<id>' · k.hesapBas = bağlandığı gün (önceki taksitler düşülmez)
   Ödendi sayılan her taksit bir kez düşülür (k.dusulen[no] = gerçekten düşen); ödendi geri alınırsa iade edilir. */
function krediHesapIsle() {
  const mesaj = [];
  let degisti = false;
  for (const k of (D.krediler || [])) {
    const [tur, id] = String(k.odemeHesabi || '').split(':');
    k.dusulen = k.dusulen || {};
    const b = tur === 'birikim' ? (D.savings || []).find(z => z.id === id) : null;
    const x = krediDurum(k, toISO(today0()));
    for (const s of x.plan) {
      const var1 = k.dusulen[s.no] != null;
      if (s.odendi && !var1 && b && !k.kapandi && s.tarih >= (k.hesapBas || '9999') && !(s.no <= (Number(k.acilisOdenen) || 0))) {
        const d = birikimOynat(b, -s.taksit);
        k.dusulen[s.no] = { b: b.id, d };
        degisti = true;
        mesaj.push(`${k.ad}: ${s.no}. taksit ${money(s.taksit)} ${b.name}'dan düşüldü`);
      } else if (!s.odendi && var1) {
        const z = k.dusulen[s.no];
        const bb = (D.savings || []).find(y => y.id === z.b);
        if (bb && z.d) birikimOynat(bb, -z.d);
        delete k.dusulen[s.no];
        degisti = true;
      }
    }
  }
  if (degisti) save();
  return mesaj;
}
function krediHesapSecenekleri() {
  return [['', 'Hiçbir hesaptan düşme (sadece takip)']].concat((D.savings || []).filter(z => (z.currency || 'TRY') === 'TRY').map(z => [`birikim:${z.id}`, `${z.name} — taksit buradan düşülsün`]));
}

/* ---------- KREDİ ORTAĞI: krediden para verdiğin kişi, taksitlerin payını sana öder ---------- */
const krPayHedefleri = () => [['yok', 'Sadece kaydet (hiçbir hesaba ekleme)']].concat((D.savings || []).filter(z => (z.currency || 'TRY') === 'TRY').map(z => [`birikim:${z.id}`, `${z.name} hesabına — birikim artsın`]));
async function krediOrtakEkle() {
  const l = kredilerHesapli().filter(o => !o.x.bitti);
  if (!l.length) { toast('Önce krediyi ekle', 'err'); return; }
  if (l.length === 1) return krediPayDuzenle(l[0].k);
  const r = await modal({ title: 'Kredi ortağı', submit: 'İleri →', desc: 'Parayı hangi krediden verdin?',
    fields: [{ k: 'kid', label: 'Kredi', type: 'select', v: l[0].k.id, opts: l.map(o => [o.k.id, `${o.k.ad || 'Kredi'} · ${money(o.x.anapara)} · ${o.x.kalanAdet} taksit kaldı`]) }] });
  const o = r && l.find(z => z.k.id === r.kid);
  if (o) return krediPayDuzenle(o.k);
}
async function krediPayDuzenle(k, p) {
  const bugun = toISO(today0());
  const x = krediDurum(k, bugun);
  const isNew = !p, plan = x.payPlan;
  const ilkTarih = plan.length ? plan[0].tarih : '';
  const bas0 = p && p.bas && p.bas > ilkTarih ? p.bas : '';
  /* yüzde elle mi yazılmıştı? (eski kayıtta bilgi yoksa: hesapla aynı çıkmıyorsa elle say, değiştirme) */
  const elleOran = p ? (p.oranElle != null ? p.oranElle : Math.abs(p.oran - krediPayOrani(x, p.verilen, bas0)) > 1e-6) : false;
  const yuzde0 = elleOran ? yuvarla(p.oran * 100) : null;
  const oranOf = (v) => v.yuzde > 0 ? (v.yuzde === yuzde0 ? p.oran : v.yuzde / 100) : krediPayOrani(x, v.verilen, v.bas);
  const digerOran = x.payOran - (p ? Math.min(1, p.oran) : 0);
  const gecmisVar = isNew && plan.some(s => s.tarih < bugun);
  const r = await modal({
    title: isNew ? `${k.ad || 'Kredi'} — kredi ortağı ekle` : `${p.kisi} — ortaklığı düzenle`, submit: isNew ? 'Ortağı Ekle' : 'Kaydet',
    desc: `Bu krediden birine para verdiysen yaz; her ay sana ne ödeyeceğini <b class="hl">kredinin kendi faizi ve vergisiyle</b> hesaplarım. Hesabına geçen: ${money(x.eleGecen || x.anapara)}.`,
    fields: [
      { type: 'group', cols: 2, items: [
        { k: 'kisi', label: 'Kime verdin', v: p?.kisi, ph: 'Annem, Ali…' },
        { k: 'verilen', label: 'Ona verdiğin tutar', type: 'money', v: p?.verilen, ph: '50.000' }
      ] },
      { type: 'group', cols: 2, items: [
        { k: 'bas', label: 'Hangi taksitten itibaren ödeyecek', type: 'select', v: bas0,
          opts: plan.map((s, n) => [n ? s.tarih : '', `${s.no}. taksit · ${krTarih(s.tarih)}${n ? '' : ' — baştan beri ortak'}`]) },
        { k: 'yuzde', label: 'Payı (%) — boş bırak, tutardan bulunur', type: 'percent', v: yuzde0, ph: 'otomatik' }
      ] },
      ...(gecmisVar ? [{ k: 'gecmis', label: 'Tarihi geçmiş aylarını bana ödedi (hepsine tik koy)', type: 'checkbox', v: false }] : []),
      { k: 'hedef', label: 'Aya tik koyunca para nereye geçsin', type: 'select', v: p?.hedef || 'yok', opts: krPayHedefleri() },
      { k: 'not', label: 'Not', v: p?.not, ph: 'isteğe bağlı' }
    ],
    live: (v) => {
      const oran = oranOf(v);
      if (!(oran > 0)) return '';
      const sira = plan.filter(s => s.tarih >= (v.bas || '0000'));
      const ay = sira.map(s => yuvarla(s.taksit * oran)), top = yuvarla(ay.reduce((a, t) => a + t, 0));
      const tipik = ay.length > 1 ? ay[1] : ay[0];
      return `<div class="ml-baslik">${esc(v.kisi || 'Ortağın')} sana ödeyecek</div>
        ${kSat('Her ay', Math.abs(tipik - ay[ay.length - 1]) > 1 ? `${money(tipik)} → ${money(ay[ay.length - 1])}` : money(tipik))}
        ${ay.length > 1 && Math.abs(ay[0] - tipik) > 1 ? kSat('İlk ay', money(ay[0])) : ''}
        ${kSat('Toplam', `${money(top)} · ${sira.length} ay`)}
        ${v.verilen > 0 ? kSat('Bunun faiz + vergi payı', money(Math.max(0, top - v.verilen)), 'var(--orange)') : ''}
        ${kSat('Taksitteki payı', '%' + fmtNum(oran * 100, 2))}
        ${kSat('Sana kalan pay', '%' + fmtNum(Math.max(0, 1 - digerOran - oran) * 100, 2))}
        ${digerOran + oran > 1.00001 ? '<div class="ml-not" style="color:var(--red)">Payların toplamı %100\'ü geçiyor — verdiğin tutarı kontrol et.</div>'
          : v.bas && !(v.yuzde > 0) ? '<div class="ml-not">Sonradan ortak: payı, o tarihte kalan anaparaya göre bulundu; verdiğin para kalan taksitlerde faiziyle tamamen döner.</div>' : ''}`;
    },
    onSubmit: (v) => {
      if (!v.kisi) { toast('Kime verdiğini yaz', 'err'); return false; }
      const oran = oranOf(v);
      if (!(oran > 0)) { toast('Verdiğin tutarı ya da payı yaz', 'err'); return false; }
      if (digerOran + oran > 1.00001) { toast('Payların toplamı %100\'ü geçiyor', 'err'); return false; }
    }
  });
  if (!r) return;
  const oran = Math.min(1, oranOf(r));
  const kayit = { kisi: r.kisi, verilen: yuvarla(r.verilen || 0), oran, oranElle: r.yuzde > 0, bas: r.bas, hedef: r.hedef, not: r.not || '' };
  k.paylar = k.paylar || [];
  if (isNew) {
    const y = { id: uid(), ...kayit, tahsilatlar: [], eklendi: Date.now() };
    if (r.gecmis) for (const z of krediPayDurum(k, y, plan, bugun).sira) if (z.tarih < bugun && z.beklenen > 0.005)
      y.tahsilatlar.push({ id: uid(), at: zamanBirlestir(z.tarih, '12:00'), tutar: z.beklenen, hedef: 'yok', bag: {}, no: z.no });
    k.paylar.push(y);
  } else Object.assign(p, kayit);
  touch();
  toast(`${r.kisi}: taksitlerin %${fmtNum(oran * 100, 1)}'ini ödeyecek`, 'ok');
}
/* ay tiki: tikle → o ayın kalanı ödendi · tekrar tikle → geri al */
function krediPayTik(k, p, no) {
  const pd = krediDurum(k, toISO(today0())).paylar.find(z => z.pay.id === p.id);
  const z = pd && pd.sira.find(y => y.no === no);
  if (!z) return;
  if (z.odendi) {
    const l = (p.tahsilatlar || []).filter(t => t.no === no);
    if (!l.length) { toast('Bu ay, toplu girilen ödemeyle kapandı — aşağıdaki "Son ödemeler"den silebilirsin', 'err'); return; }
    l.forEach(t => krediPayTahsilSil(k, p, t.id));
    toast(`${p.kisi}: ${krTarih(z.tarih)} tiki kaldırıldı`);
    return;
  }
  const t = krediPayTahsilEkle(p, { at: Date.now(), tutar: z.kalan, hedef: p.hedef || 'yok', no });
  touch();
  toastGeriAl(`${p.kisi}: ${krTarih(z.tarih)} · ${money(t.tutar)} ödendi ✓`, () => krediPayTahsilSil(k, p, t.id));
}
function krediPayTahsilEkle(p, { at, tutar, hedef, no }) {
  const t = { id: uid(), at, tutar: yuvarla(tutar), hedef, bag: {} };
  if (no != null) t.no = no;
  const [tur, id] = String(hedef).split(':');
  if (tur === 'birikim') { const b = (D.savings || []).find(z => z.id === id); if (b) t.bag = { birikimId: b.id, delta: birikimOynat(b, t.tutar) }; }
  p.tahsilatlar = p.tahsilatlar || [];
  p.tahsilatlar.push(t);
  return t;
}

async function krediPayTahsil(k, p) {
  const x = krediDurum(k, toISO(today0()));
  const pd = x.paylar.find(z => z.pay.id === p.id);
  const oneri = pd.gecikmis > 0.005 ? pd.gecikmis : pd.siradaki ? yuvarla(pd.siradaki.beklenen - pd.siradaki.odenen) : 0;
  const r = await modal({
    title: `${p.kisi} ödedi`,
    desc: `${pd.gecikmis > 0.005 ? `<b class="neg">${money(pd.gecikmis)}</b> gecikmiş · ` : ''}${pd.siradaki ? `sıradaki pay ${krTarih(pd.siradaki.tarih)} · ${money(pd.siradaki.beklenen - pd.siradaki.odenen)} · ` : ''}toplam kalan ${money(pd.kalan)}`,
    fields: [
      { type: 'group', cols: 2, items: [
        { k: 'tutar', label: 'Ödediği tutar', type: 'money', v: oneri || null, ph: '4.000', oneriler: [pd.gecikmis, pd.siradaki ? pd.siradaki.beklenen - pd.siradaki.odenen : 0, pd.kalan].filter(z => z > 0.005).map(z => paraBicim(yuvarla(z))), oneriAd: [pd.gecikmis > 0.005 ? 'Gecikmiş' : 'Sıradaki', 'Sıradaki', 'Tamamı'].slice(pd.gecikmis > 0.005 ? 0 : 1) },
        { k: 'tarih', label: 'Tarih', type: 'date', v: toISO(today0()) }
      ] },
      { k: 'hedef', label: 'Para nereye geçti', type: 'select', v: p.hedef || k.odemeHesabi || 'yok', opts: krPayHedefleri() }
    ],
    onSubmit: (v) => { if (!(v.tutar > 0)) { toast('Tutarı yaz', 'err'); return false; } }
  });
  if (!r) return;
  const t = krediPayTahsilEkle(p, { at: zamanBirlestir(r.tarih, null, Date.now()), tutar: r.tutar, hedef: r.hedef });
  touch();
  const y = krediDurum(k, toISO(today0())).paylar.find(z => z.pay.id === p.id);
  toastGeriAl(`${p.kisi}: ${money(t.tutar)} alındı · kalan ${money(y.kalan)}${y.gecikmis > 0.005 ? ` · ${money(y.gecikmis)} gecikmiş` : ''}`, () => krediPayTahsilSil(k, p, t.id));
}
function krediPayTahsilSil(k, p, tid) {
  const t = (p.tahsilatlar || []).find(z => z.id === tid);
  if (!t) return;
  if (t.bag && t.bag.birikimId && t.bag.delta) birikimOynat((D.savings || []).find(z => z.id === t.bag.birikimId), -t.bag.delta);
  p.tahsilatlar = p.tahsilatlar.filter(z => z.id !== tid);
  touch();
}

/* ---------- BANKAYLA EŞİTLE: hesap bankanınkinden farklı çıkıyorsa ---------- */
const krBankaSatir = (ad, bizim, banka) => `<div class="kr-bk-tr"><span>${ad}</span><b class="num">${money(bizim)}</b><b class="num">${money(banka)}</b>
  <b class="num" style="color:${Math.abs(bizim - banka) < 0.01 ? 'var(--green)' : 'var(--orange)'}">${Math.abs(bizim - banka) < 0.01 ? 'aynı ✓' : (bizim > banka ? '+' : '−') + money(Math.abs(bizim - banka))}</b></div>`;
function krBankaOzet(c, hedef) {
  if (c.hata) return `<div class="ml-not" style="color:var(--red)">${esc(c.hata)}</div>`;
  const a = c.ayar;
  return `<div class="kr-bk"><div class="kr-bk-tr kr-th"><span></span><span>Buradaki hesap</span><span>Banka</span><span>Fark</span></div>
    ${hedef.toplam > 0 ? krBankaSatir(a.kapsam === 'kalan' ? 'Kalan ödeme' : 'Toplam ödeme', c.once.toplam, a.toplam) : ''}
    ${a.taksit ? krBankaSatir('Aylık taksit', c.once.taksit, a.taksit) : ''}</div>
    <div class="ml-not"><b>${a.sebepBulundu ? 'Sebep' : 'Kesin sebep bulunamadı'}:</b> ${esc(a.neden)}.</div>
    ${kSat('Eşitleyince', `${money(c.sonra.taksit)} taksit · ${a.kapsam === 'kalan' ? 'kalan' : 'toplam'} ${money(c.sonra.toplam)}`, 'var(--green)')}`;
}
async function krediBankaEsitle(k) {
  const bugun = toISO(today0());
  const eski = k.bankaAyar || {};
  const taksitSor = (k.odemeTipi || 'esit') === 'esit' && !(k.araOdemeler || []).some(a => a.mod !== 'vade');
  const coz = (v) => krediBankaCoz(k, { toplam: v.toplam, taksit: v.taksit, kapsam: v.kapsam }, bugun);
  const r = await modal({
    title: `${k.ad || 'Kredi'} — bankayla eşitle`, submit: 'Bankaya eşitle',
    desc: 'Bankanın yazdığı rakamı gir. Farkın sebebini bulurum, sonra bütün ödeme planını <b class="hl">bankanın rakamına kuruşuna</b> eşitlerim. Girdiğin bilgiler silinmez, istersen geri alırsın.',
    fields: [
      { type: 'group', cols: 2, items: [
        { k: 'toplam', label: 'Bankanın yazdığı toplam ödeme', type: 'money', v: eski.toplam || null, ph: 'ör. 120.554,50' },
        { k: 'kapsam', label: 'Bu toplam neyi gösteriyor', type: 'select', v: eski.kapsam || 'tum', opts: [['tum', 'Baştan sona bütün taksitler'], ['kalan', 'Bugünden sonra kalan taksitler']] }
      ] },
      ...(taksitSor ? [{ k: 'taksit', label: 'Bankanın yazdığı aylık taksit (biliyorsan — daha kesin olur)', type: 'money', v: eski.taksit || null, ph: 'ör. 10.046,21' }] : [])
    ],
    live: (v) => v.toplam > 0 || v.taksit > 0 ? krBankaOzet(coz(v), v) : '<div class="ml-not">Toplamı ya da aylık taksiti yaz; ikisini de yazarsan en kesin sonucu verir.</div>',
    onSubmit: (v) => { const c = coz(v); if (c.hata) { toast(c.hata, 'err'); return false; } }
  });
  if (!r) return;
  const c = coz(r);
  if (c.hata) return;
  const once = k.bankaAyar || null;
  k.bankaAyar = { ...c.ayar, at: Date.now() };
  touch();
  toastGeriAl(`${k.ad || 'Kredi'} bankayla eşitlendi · ${c.ayar.kapsam === 'kalan' ? 'kalan' : 'toplam'} ${money(c.sonra.toplam)}`, () => { k.bankaAyar = once; touch(); });
}

/* ---------- faiz: aylık ya da yıllık yazılır ---------- */
const KR_FAIZ_TUR = [['ay', 'Aylık'], ['yil', 'Yıllık']];
const krFaizCift = (aylik) => `aylık %${fmtNum(aylik, 2)} · yıllık %${fmtNum(krS(aylik) * 12, 2)}`;
/* kayıttan gelen oran elle değiştirilmediyse tür değişince o da çevrilir (3,19 aylık → 38,28 yıllık);
   yeni yazdığın sayıya dokunulmaz, yalnız seçtiğin türde sayılır */
function krFaizTurIzle(tur, alanlar) {
  const son = {};
  return (v) => {
    if (v.faizTur === tur) return v;
    for (const a of alanlar) {
      const ilk = a.k in son ? son[a.k] : a.v;
      if (v[a.k] == null || ilk == null || Math.abs(v[a.k] - ilk) > 1e-9) continue;
      v[a.k] = son[a.k] = krediFaizYaz(krediFaizAylik(v[a.k], tur), v.faizTur);
      const el = $('#f_' + a.k); if (el) el.value = String(v[a.k]).replace('.', ',');
    }
    tur = v.faizTur;
    return v;
  };
}
/* yanlış tür seçilmiş gibi duruyorsa uyar */
const krFaizUyari = (oran, tur) => !(oran > 0) ? '' : tur === 'yil' && oran < 10 ? `<div class="ml-not" style="color:var(--orange)">Yıllık %${fmtNum(oran, 2)} çok düşük — bu aylık faiz olabilir.</div>`
  : tur !== 'yil' && oran >= 12 ? `<div class="ml-not" style="color:var(--orange)">Aylık %${fmtNum(oran, 2)} çok yüksek — bu yıllık faiz olabilir.</div>` : '';

/* ---------- teklifleri karşılaştır ---------- */
async function krediKarsilastir() {
  const teklif = (i) => ({ type: 'group', cols: 4, items: [
    { k: 'ad' + i, label: `${i}. teklif — banka`, v: '', ph: ['Ziraat', 'Garanti', 'İş Bankası'][i - 1] },
    { k: 'faiz' + i, label: 'Faiz (%)', type: 'percent', v: null, ph: ['3,19', '3,49', '2,99'][i - 1] },
    { k: 'kes' + i, label: 'Kesinti (masraf + sigorta)', type: 'money', v: null, ph: '0' },
    { k: 'ek' + i, label: 'Aylık ek (sigorta)', type: 'money', v: null, ph: '0' }
  ] });
  const hesap = (v) => {
    const out = [];
    for (let i = 1; i <= 3; i++) {
      if (!(v['faiz' + i] >= 0) || v['faiz' + i] == null || !(v.tutar > 0) || !(v.vade > 0)) continue;
      const vg = krediVergiOner(v.tur);
      const k = { anapara: v.tutar, vade: Math.round(v.vade), faiz: krediFaizAylik(v['faiz' + i], v.faizTur), faizTur: v.faizTur, kkdf: vg.kkdf, bsmv: vg.bsmv, odemeTipi: v.tip, otomatik: true, isGunu: false,
        ilkTaksit: ayEkle(toISO(today0()), 1), eleGecen: v['kes' + i] > 0 ? v.tutar - v['kes' + i] : 0, aylikEk: v['ek' + i] || 0 };
      const x = krediDurum(k, '0000-00-00');
      out.push({ i, ad: v['ad' + i] || `${i}. teklif`, k, x });
    }
    return out;
  };
  const r = await modal({
    title: 'Kredi tekliflerini karşılaştır', wide: true, submit: 'En ucuzuyla kredi ekle', vazgec: 'Kapat',
    desc: 'Bankaların tekliflerini yaz. Karşılaştırma <b class="hl">gerçek maliyete</b> göre: faiz, vergi, dosya masrafı, sigorta — hepsi dahil, eline geçen paraya göre.',
    fields: [
      { type: 'group', cols: 3, items: [
        { k: 'tutar', label: 'Kredi tutarı', type: 'money', v: null, ph: '300.000' },
        { k: 'vade', label: 'Vade (ay)', type: 'number', v: 36 },
        { k: 'faizTur', label: 'Yazdığın faizler', type: 'select', v: 'ay', opts: KR_FAIZ_TUR }
      ] },
      { type: 'group', cols: 2, items: [
        { k: 'tur', label: 'Tür', type: 'select', v: 'ihtiyac', opts: Object.entries(KREDI_TUR).map(([a, t]) => [a, t.ad]) },
        { k: 'tip', label: 'Ödeme', type: 'select', v: 'esit', opts: [['esit', 'Eşit taksit'], ['azalan', 'Azalan taksit']] }
      ] },
      teklif(1), teklif(2), teklif(3)
    ],
    live: (v) => {
      const l = hesap(v);
      if (!l.length) return '<div class="ml-not">Tutar, vade ve en az bir teklifin faizini yaz.</div>';
      const uyari = l.map(o => krFaizUyari(v['faiz' + o.i], v.faizTur)).find(Boolean) || '';
      const en = l.slice().sort((a, b) => a.x.gercekMaliyet - b.x.gercekMaliyet)[0];
      return `<div class="kr-kars"><div class="kr-kars-tr kr-th"><span>Teklif</span><span>Aylık taksit</span><span>Eline geçen</span><span>Toplam geri ödeme</span><span>Gerçek maliyet</span><span>Yıllık maliyet</span></div>
        ${l.map(o => `<div class="kr-kars-tr ${o === en && l.length > 1 ? 'en-iyi' : ''}"><b>${o === en && l.length > 1 ? '★ ' : ''}${esc(o.ad)}</b>
          <span class="num">${money(o.x.plan[0].taksit)}${o.x.azalan ? ' →' : ''}</span><span class="num">${money(o.x.eleGecen)}</span>
          <span class="num">${money(o.x.toplamOdeme)}</span><b class="num neg">${money(o.x.gercekMaliyet)}</b><span class="num">${o.x.ymo ? '%' + fmtNum(o.x.ymo.yillik, 1) : '—'}</span></div>`).join('')}</div>
        ${l.length > 1 ? `<div class="ml-not">${esc(en.ad)} en ucuzu — ${l.filter(o => o !== en).map(o => `${esc(o.ad)}'dan ${money(o.x.gercekMaliyet - en.x.gercekMaliyet)} daha az`).join(', ')}. Yıllık maliyet, kesintiler ve sigorta dahil gerçek faiz oranıdır.</div>` : ''}${uyari}`;
    },
    onSubmit: (v) => { if (!hesap(v).length) { toast('En az bir teklif gir', 'err'); return false; } }
  });
  if (!r) return;
  const l = hesap(r);
  const en = l.slice().sort((a, b) => a.x.gercekMaliyet - b.x.gercekMaliyet)[0];
  editKredi(null, { ...en.k, ad: `${en.ad} kredisi`, banka: en.ad, tur: r.tur, isGunu: true });
}

/* plan tarihleri: bu yıl değilse yıl da yazılsın (120 aylık planda şart) */
function krTarih(iso) { const y = Number(String(iso).slice(0, 4)); return fmtShort(iso) + (y !== today0().getFullYear() ? ' ' + y : ''); }
const krTurAd = (k) => (KREDI_TUR[k.tur] || KREDI_TUR.ihtiyac).ad;
const krTipAd = (k) => (KREDI_ODEME[k.odemeTipi] || KREDI_ODEME.esit)[0];

/* taksit biliniyor, faiz bilinmiyor → eşit taksitli kredide aylık faizi bul */
function krediFaizBul(A, n, P, kkdf, bsmv) {
  if (!(A > 0 && n > 0 && P > 0) || P * n <= A) return 0;
  const vergi = 1 + (kkdf || 0) / 100 + (bsmv || 0) / 100;
  let lo = 0, hi = 0.5;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (krediAnnuite(A, mid * vergi, n) > P) hi = mid; else lo = mid;
  }
  return Math.round(((lo + hi) / 2) * 100 * 10000) / 10000;
}

/* ---------------- sihirbaz: 1) ne krediyi 2) rakamlar ---------------- */
async function editKredi(k, onDolgu) {
  const isNew = !k;
  const st = k ? { ...k, elleMetin: (k.elleTablo || []).map(s => `${s.tarih ? fmtShort(s.tarih) + '  ' : ''}${paraBicim(s.tutar)}${s.anapara ? '  ' + paraBicim(s.anapara) : ''}`).join('\n') }
    : { tur: 'ihtiyac', odemeTipi: 'esit', otomatik: true, isGunu: true, ilkTaksit: ayEkle(toISO(today0()), 1), kullandirim: toISO(today0()), ...krediVergiOner('ihtiyac'), ...(onDolgu || {}) };
  let adim = 1;
  for (;;) {
    if (adim === 1) {
      const r = await modal({
        title: isNew ? 'Yeni Kredi' : 'Krediyi Düzenle', adim: [1, 2], submit: 'İleri →',
        desc: 'Hangi kredi, nasıl ödeniyor? Türü seçince vergiler (KKDF/BSMV) kendiliğinden gelir.',
        fields: [
          { type: 'group', cols: 2, items: [
            { k: 'ad', label: 'Kredinin adı', v: st.ad, ph: 'Ev kredisi, araba…' },
            { k: 'banka', label: 'Banka', v: st.banka, ph: 'İş Bankası, Ziraat…' }
          ] },
          { type: 'group', cols: 2, items: [
            { k: 'tur', label: 'Kredi türü', type: 'select', v: st.tur, opts: Object.entries(KREDI_TUR).map(([a, t]) => [a, t.ad]) },
            { k: 'odemeTipi', label: 'Ödeme şekli', type: 'select', v: st.odemeTipi, opts: Object.entries(KREDI_ODEME).map(([a, t]) => [a, t[0] + ' — ' + t[1]]) }
          ] }
        ],
        onSubmit: (v) => { if (!v.ad) { toast('Kredinin adını yaz', 'err'); return false; } }
      });
      if (!r) return;
      if (r.tur !== st.tur) Object.assign(st, krediVergiOner(r.tur));
      Object.assign(st, r);
      adim = 2; continue;
    }
    const elle = st.odemeTipi === 'elle';
    const faizTur0 = st.faizTur === 'yil' ? 'yil' : 'ay', faizG0 = st.faizG !== undefined ? st.faizG : krediFaizYaz(st.faiz, faizTur0);
    const faizIzle = krFaizTurIzle(faizTur0, [{ k: 'faizG', v: faizG0 }]);
    const bankaTum = krediBankaGecerli(st) && st.bankaAyar.kapsam !== 'kalan' ? st.bankaAyar : null;
    const fields = [
      { type: 'group', cols: elle ? 3 : 4, items: [
        { k: 'anapara', label: elle ? 'Çekilen tutar (biliyorsan)' : 'Çekilen tutar (anapara)', type: 'money', v: st.anapara, ph: '250.000' },
        ...(elle ? [] : [
          { k: 'vade', label: 'Vade (ay)', type: 'number', v: st.vade, ph: '36' },
          { k: 'faizG', label: 'Faiz (%)', type: 'percent', v: faizG0, ph: faizTur0 === 'yil' ? '38,28' : '3,19' },
          { k: 'faizTur', label: 'Bu faiz', type: 'select', v: faizTur0, opts: KR_FAIZ_TUR }
        ])
      ] },
      ...(elle ? [] : [{ type: 'group', cols: 2, items: [
        { k: 'kkdf', label: 'KKDF (%)', type: 'percent', v: st.kkdf, ph: '15' },
        { k: 'bsmv', label: 'BSMV (%)', type: 'percent', v: st.bsmv, ph: '15' }
      ] },
      { type: 'group', cols: 2, items: [
        ...(st.odemeTipi === 'esit' ? [{ k: 'taksitBiliniyor', label: 'Bankanın yazdığı aylık taksit (faiz boşsa bundan bulunur)', type: 'money', v: st.taksitBiliniyor !== undefined ? st.taksitBiliniyor : bankaTum ? bankaTum.taksit : null, ph: 'varsa yaz' }] : []),
        { k: 'bankaToplam', label: 'Bankanın yazdığı toplam geri ödeme', type: 'money', v: st.bankaToplam !== undefined ? st.bankaToplam : bankaTum ? bankaTum.toplam : null, ph: 'varsa yaz — hesap buna eşitlenir' }
      ] }]),
      { type: 'group', cols: 3, items: [
        { k: 'kullandirim', label: 'Kredinin hesaba geçtiği gün', type: 'date', v: st.kullandirim || '' },
        { k: 'ilkTaksit', label: 'İlk taksit tarihi', type: 'date', v: st.ilkTaksit },
        elle ? { k: 'eleGecen', label: 'Hesabına geçen (kesintiler sonrası, bloke dahil)', type: 'money', v: st.eleGecen || null, ph: 'ör. 96.000' }
          : { k: 'odemesizAy', label: 'Ödemesiz dönem (ay)', type: 'number', v: st.odemesizAy || null, ph: '0 — yalnız faiz ödenir' }
      ] },
      ...(elle ? [] : [{ type: 'group', cols: 3, items: [
        { k: 'eleGecen', label: 'Hesabına geçen (kesintiler sonrası, bloke dahil)', type: 'money', v: st.eleGecen || null, ph: '100.000 çektiysen ör. 96.000' },
        { k: 'aylikEk', label: 'Taksite eklenen aylık sigorta / ücret', type: 'money', v: st.aylikEk || null, ph: '0' },
        st.odemeTipi === 'balon'
          ? { k: 'balon', label: 'Son taksitteki balon tutar', type: 'money', v: st.balon, ph: '100.000' }
          : { k: 'masraf', label: 'Cepten ödenen masraf (tek sefer)', type: 'money', v: st.masraf || null, ph: 'kesinti yoksa' }
      ] }]),
      ...(elle ? [{ k: 'elleMetin', label: 'Bankanın ödeme planı — her satıra bir taksit (tarih, tutar, varsa anapara)', type: 'textarea', v: st.elleMetin,
        ph: '15.12.2026  12.450,00\n15.01.2027  12.380,00\n…\nBanka uygulamasındaki tabloyu kopyalayıp yapıştırabilirsin.' }] : []),
      { type: 'group', cols: 2, items: [
        { k: 'bloke', label: 'Bankada bloke duran tutar (geri alacaksın)', type: 'money', v: st.bloke || null, ph: 'yoksa boş bırak' },
        { k: 'blokeTarih', label: 'Bloke ne zaman çözülecek (boş = son taksitte)', type: 'date', v: st.blokeTarih || '' }
      ] },
      { k: 'otomatik', label: 'Taksitler hesabımdan otomatik çekiliyor (tarihi gelen taksit ödendi sayılsın)', type: 'checkbox', v: st.otomatik !== false },
      { k: 'isGunu', label: 'Taksit günü hafta sonu / resmî tatile denk gelirse ilk iş gününe kaysın (bankalar böyle yapar)', type: 'checkbox', v: st.isGunu !== false },
      { k: 'odemeHesabi', label: 'Taksit hangi hesaptan çıkıyor', type: 'select', v: st.odemeHesabi || '', opts: krediHesapSecenekleri() },
      { type: 'group', cols: 2, items: [
        { k: 'acilisOdenen', label: 'Uygulamaya girmeden önce ödenen taksit sayısı', type: 'number', v: st.acilisOdenen || null, ph: 'otomatik çekimde gerekmez' },
        { k: 'not', label: 'Not', v: st.not, ph: 'hesap no, şube…' }
      ] }
    ];
    const taslak = (v) => {
      const t = { ...st, ...v, anapara: v.anapara, vade: v.vade != null ? Math.round(v.vade) : st.vade };
      if (elle) t.elleTablo = krediTabloOku(v.elleMetin);
      else t.faiz = krediFaizAylik(v.faizG, v.faizTur);
      if (!elle && (t.faiz == null || t.faiz === '') && v.taksitBiliniyor > 0) t.faiz = krediFaizBul(t.anapara, t.vade, v.taksitBiliniyor - (Number(v.aylikEk) || 0), t.kkdf, t.bsmv);
      if (!t.kullandirim) t.kullandirim = null;
      /* bankanın rakamı yazıldıysa hesap ona eşitlenir (k.bankaAyar) */
      const hedef = { toplam: v.bankaToplam, taksit: v.taksitBiliniyor, kapsam: 'tum' };
      if (elle) t.bankaAyar = null;
      else if (hedef.toplam > 0 || hedef.taksit > 0) {
        if (t.faiz == null || t.faiz === '') {
          const c0 = krediBankaCoz({ ...t, faiz: 0 }, hedef, toISO(today0()));
          if (!c0.hata) t.faiz = Math.round((c0.ayar.degis.faiz || 0) * 1e4) / 1e4;
        }
        const c = krediBankaCoz(t, hedef, toISO(today0()));
        t.bankaAyar = c.hata ? null : { ...c.ayar, at: Date.now() };
        t.bankaSonuc = c; t.bankaHedef = hedef;
      } else if (!(krediBankaGecerli(t) && t.bankaAyar.kapsam === 'kalan')) t.bankaAyar = null;
      return t;
    };
    const r = await modal({
      title: st.ad || 'Kredi', adim: [2, 2], geri: '← Geri', submit: isNew ? 'Krediyi Ekle' : 'Kaydet', wide: true,
      desc: `${krTurAd(st)} · <b class="hl">${krTipAd(st)}</b>. ${elle ? 'Bankanın tablosunu yapıştır; tarih yoksa ilk taksit tarihinden ay ay sıralanır.'
        : 'Faizi bankanın yazdığı gibi gir: <b class="hl">aylık ya da yıllık</b> (yıllık akdi faiz = aylık × 12). "Yıllık maliyet oranı" bu değildir, onu yazma. Bankanın yazdığı taksiti ya da toplamı da girersen hesap bankayla birebir aynı olur.'}`,
      fields, live: (v) => {
        if (!elle) faizIzle(v);
        const t = taslak(v);
        if (!(krS(t.anapara) > 0 || (elle && (t.elleTablo || []).length)) || (!elle && !(t.vade > 0))) return '<div class="ml-not">Tutar ve vade girince ödeme planı burada görünür.</div>';
        const x = krediDurum(t, toISO(today0()));
        if (!x.adet) return '';
        const ilk = x.plan.find(s => !s.odemesiz) || x.plan[0], son = x.plan[x.plan.length - 1];
        return `<div class="ml-baslik">Özet</div>
          ${elle ? '' : krFaizUyari(v.faizG, v.faizTur)}
          ${!elle && t.faiz ? kSat(v.faizG == null ? 'Bulunan faiz' : 'Faiz', krFaizCift(t.faiz)) : ''}
          ${t.bankaSonuc && (v.faizG != null || t.bankaSonuc.hata) ? krBankaOzet(t.bankaSonuc, t.bankaHedef) : ''}
          ${x.azalan || (ilk && son && Math.abs(ilk.taksit - son.taksit) > 1)
            ? kSat('Aylık taksit', `${money(ilk.taksit)} → ${money(son.taksit)}${t.odemeTipi === 'balon' ? ' (balon dahil)' : ''}`)
            : kSat('Aylık taksit', money(ilk.taksit))}
          ${x.plan.some(s => s.odemesiz) ? kSat('Ödemesiz dönemde', money(x.plan[0].taksit) + ' (yalnız faiz)') : ''}
          ${x.plan[0] && x.plan[0].ilkGun && x.plan[0].ilkGun !== 30 && !x.plan[0].odemesiz ? kSat('İlk taksit', `${money(x.plan[0].taksit)} — ${x.plan[0].ilkGun} günlük faiz`) : ''}
          ${kSat('Taksit sayısı', `${x.adet} · ${krTarih(x.ilkTaksit)} → ${krTarih(x.sonTaksit)}`)}
          ${x.kaydi ? kSat('Tatile denk gelen', `${x.kaydi} taksit ilk iş gününe kayıyor`) : ''}
          ${x.kesinti > 0.005 ? kSat(krS(t.eleGecen) > 0 ? 'Kesinti (masraf + sigorta)' : 'Cepten masraf', money(x.kesinti), 'var(--orange)') : ''}
          ${x.kesinti > 0.005 ? kSat('Eline geçen', money(x.eleGecen)) : ''}
          ${x.bloke > 0.005 ? kSat('Bankada bloke (geri alacaksın)', `${money(x.bloke)} · ${krTarih(x.blokeTarih)}`) + kSat('Şimdi kullanabildiğin', money(x.eleGecen - x.bloke), 'var(--green)') : ''}
          ${kSat('Toplam geri ödeme', money(x.toplamOdeme))}
          ${x.toplamFaiz > 0.005 ? kSat('Toplam faiz + vergi', money(x.toplamFaiz), 'var(--red)') : ''}
          ${x.ekToplam > 0.005 ? kSat('Toplam aylık sigorta / ücret', money(x.ekToplam), 'var(--red)') : ''}
          ${x.gercekMaliyet != null && x.gercekMaliyet > 0.005 ? kSat('Gerçek maliyet (her şey dahil)', `${money(x.gercekMaliyet)}${x.ymo ? ` · yıllık %${fmtNum(x.ymo.yillik, 1)}` : ''}`, 'var(--red)') : ''}
          ${x.odenenAdet ? kSat('Bugüne kadar ödenmiş', `${x.odenenAdet} taksit · kalan ${money(x.kalanTutar)}`, 'var(--green)') : ''}`;
      }
    });
    if (!r) return;
    if (r.__geri) { Object.assign(st, r); delete st.__geri; adim = 1; continue; }
    const t = taslak(r);
    if (!elle && !(krS(t.anapara) > 0)) { toast('Çekilen tutarı yaz', 'err'); Object.assign(st, r); continue; }
    if (!elle && !(t.vade > 0)) { toast('Vadeyi (ay) yaz', 'err'); Object.assign(st, r); continue; }
    if (!elle && (t.faiz == null || t.faiz === '')) { toast('Faizi ya da aylık taksiti yaz', 'err'); Object.assign(st, r); continue; }
    if (elle && !(t.elleTablo || []).length) { toast('Ödeme planından en az bir satır yapıştır', 'err'); Object.assign(st, r); continue; }
    if (t.bankaSonuc && t.bankaSonuc.hata) { toast(t.bankaSonuc.hata, 'err'); Object.assign(st, r); continue; }
    if (!t.ilkTaksit) { toast('İlk taksit tarihini seç', 'err'); Object.assign(st, r); continue; }
    const blk = yuvarla(krS(r.bloke)), eskiBlk = k ? depKrediBlokesi(k) : null, donen = eskiBlk ? yuvarla(depozitoNormal(eskiBlk).iade + depozitoNormal(eskiBlk).kesinti) : 0;
    const enCok = krS(r.eleGecen) || krS(t.anapara);
    if (blk < 0 || (enCok > 0 && blk >= enCok)) { toast(`Bloke tutar, hesabına geçen ${money(enCok)}'den az olmalı`, 'err'); Object.assign(st, r); continue; }
    if (blk < donen - 0.005) { toast(`Blokenin ${money(donen)} kısmını geri aldın — tutar bundan az olamaz`, 'err'); Object.assign(st, r); continue; }
    const hesapYeni = r.odemeHesabi || '';
    const kayit = {
      kullandirim: r.kullandirim || null, isGunu: !!r.isGunu, eleGecen: yuvarla(krS(r.eleGecen)) || null, aylikEk: elle ? 0 : yuvarla(krS(r.aylikEk)),
      bloke: blk || 0, blokeTarih: blk ? r.blokeTarih || null : null,
      odemeHesabi: hesapYeni, hesapBas: hesapYeni && hesapYeni !== (k && k.odemeHesabi) ? toISO(today0()) : (k ? k.hesapBas : null),
      ad: t.ad, banka: t.banka || '', tur: t.tur, odemeTipi: t.odemeTipi,
      anapara: yuvarla(krS(t.anapara)), vade: elle ? (t.elleTablo || []).length : Math.round(t.vade), faiz: elle ? null : Number(t.faiz), faizTur: t.faizTur === 'yil' ? 'yil' : 'ay',
      kkdf: elle ? 0 : krS(t.kkdf), bsmv: elle ? 0 : krS(t.bsmv), ilkTaksit: t.ilkTaksit,
      odemesizAy: elle ? 0 : Math.max(0, Math.round(krS(t.odemesizAy))), balon: t.odemeTipi === 'balon' ? yuvarla(krS(t.balon)) : 0,
      masraf: t.odemeTipi === 'balon' ? (k ? k.masraf || 0 : 0) : yuvarla(krS(t.masraf)),
      elleTablo: elle ? t.elleTablo : [], bankaAyar: null, otomatik: !!r.otomatik, acilisOdenen: Math.max(0, Math.round(krS(r.acilisOdenen))), not: r.not || ''
    };
    if (t.bankaAyar) kayit.bankaAyar = { ...t.bankaAyar, anahtar: krediBankaAnahtar(kayit) };
    D.krediler = D.krediler || [];
    if (isNew) D.krediler.push({ id: uid(), ...kayit, odenen: {}, araOdemeler: [], paylar: [], dusulen: {}, eklendi: Date.now() });
    else Object.assign(k, kayit);
    krediBlokeEsitle(isNew ? D.krediler[D.krediler.length - 1] : k);
    touch();
    const x = krediDurum(isNew ? D.krediler[D.krediler.length - 1] : k, toISO(today0()));
    toast(`${kayit.ad} ${isNew ? 'eklendi' : 'güncellendi'} · ${x.kalanAdet} taksit kaldı · ${money(x.kalanTutar)}`, 'ok');
    return;
  }
}

/* ---------------- ara ödeme / erken kapama ---------------- */
async function krediAraOdeme(k) {
  const x0 = krediDurum(k, toISO(today0()));
  const r = await modal({
    title: 'Ara ödeme — ' + (k.ad || 'Kredi'),
    desc: `Kalan anapara <b class="hl">${x0.kalanAnapara != null ? money(x0.kalanAnapara) : '—'}</b>. Ara ödeme anaparadan düşer; ister vade kısalsın ister taksit azalsın. Bankanın erken ödeme ücreti varsa yaz (ihtiyaç kredisinde en çok %2).`,
    fields: [
      { type: 'group', cols: 2, items: [
        { k: 'tutar', label: 'Ödediğin tutar', type: 'money', v: null, ph: '20.000', oneriler: x0.kalanAnapara ? [paraBicim(x0.kalanAnapara)] : [], oneriAd: ['Tamamını kapat'] },
        { k: 'tarih', label: 'Tarih', type: 'date', v: toISO(today0()) }
      ] },
      { type: 'group', cols: 2, items: [
        { k: 'mod', label: 'Sonra ne olsun?', type: 'select', v: 'vade', opts: [['vade', 'Taksit aynı kalsın, vade kısalsın'], ['taksit', 'Vade aynı kalsın, taksit azalsın']] },
        { k: 'ucret', label: 'Erken ödeme ücreti', type: 'money', v: null, ph: '0' }
      ] }
    ],
    live: (v) => {
      if (!(v.tutar > 0)) return '';
      const x1 = krediDurum({ ...k, araOdemeler: (k.araOdemeler || []).concat({ id: 'on', tarih: v.tarih, tutar: v.tutar, mod: v.mod, ucret: v.ucret }) }, toISO(today0()));
      const s0 = x0.siradaki, s1 = x1.plan.find(s => !s.odendi && s.tarih > v.tarih);
      return `<div class="ml-baslik">Sonuç</div>
        ${x1.bitti || !s1 ? kSat('Kredi', 'kapanıyor ✓', 'var(--green)') : kSat('Sonraki taksit', `${s0 ? money(s0.taksit) + ' → ' : ''}${money(s1.taksit)}`)}
        ${kSat('Kalan taksit', `${x0.kalanAdet} → ${x1.kalanAdet}`)}
        ${kSat('Bitiş', `${krTarih(x0.sonTaksit)} → ${krTarih(x1.sonTaksit)}`)}
        ${kSat('Faizden kazancın', money(Math.max(0, x0.toplamFaiz - x1.toplamFaiz) - (v.ucret || 0)), 'var(--green)')}`;
    },
    onSubmit: (v) => { if (!(v.tutar > 0)) { toast('Tutarı yaz', 'err'); return false; } }
  });
  if (!r) return;
  k.araOdemeler = k.araOdemeler || [];
  const a = { id: uid(), tarih: r.tarih, tutar: yuvarla(r.tutar), mod: r.mod, ucret: yuvarla(r.ucret || 0), eklendi: Date.now() };
  k.araOdemeler.push(a);
  const x = krediDurum(k, toISO(today0()));
  if (x.kalanAnapara != null && x.kalanAnapara <= 0.005) k.kapandi = { tarih: r.tarih };
  touch();
  toastGeriAl(`${money(a.tutar)} ara ödeme işlendi${k.kapandi ? ' · kredi kapandı' : ` · ${x.kalanAdet} taksit, ${money(x.kalanTutar)} kaldı`}`, () => {
    k.araOdemeler = k.araOdemeler.filter(z => z.id !== a.id); if (k.kapandi && k.kapandi.tarih === r.tarih) k.kapandi = null; touch();
  });
}

function krediOdendiIsaretle(k, no, odendi) {
  k.odenen = k.odenen || {};
  if (odendi) k.odenen[no] = Date.now(); else delete k.odenen[no];
  touch();
}

/* ---------------- ekran ---------------- */
function krediKarti(o) {
  const { k, x } = o;
  const acik = UI.krediAcik === k.id;
  const s = x.siradaki;
  const n = s ? daysTo(s.tarih) : null;
  /* ilk taksit gün sayısı yüzünden farklıysa "aylık taksit" ikinciden okunur, ilki ayrıca yazılır */
  const ilkFarkli = x.plan[0] && ((x.plan[0].ilkGun && x.plan[0].ilkGun !== 30) || x.plan[0].ilkFark) && !x.plan[0].odemesiz && x.plan.length > 1;
  const ilk = (ilkFarkli ? x.plan.slice(1) : x.plan).find(z => !z.odemesiz) || x.plan[0];
  const sonS = x.plan[x.plan.length - 1];
  const taksitMetni = !ilk ? '—' : (x.azalan || (sonS && Math.abs(ilk.taksit - sonS.taksit) > 1))
    ? `${money(ilk.taksit)} → ${money(sonS.taksit)}` : money(ilk.taksit);
  const tablo = acik ? `<div class="kr-tablo">
      <div class="kr-tr kr-th"><span>#</span><span>Tarih</span><span>Taksit</span><span>Anapara</span><span>Faiz + vergi${x.ekToplam > 0.005 ? ' + sigorta' : ''}</span><span>Kalan anapara</span><span></span></div>
      ${x.plan.map(z => `<div class="kr-tr ${z.odendi ? 'odendi' : z.gecikti ? 'gecikti' : z === s ? 'sirada' : ''}">
        <span>${z.no}</span><span ${z.kaydi ? `title="Sözleşmede ${krTarih(z.vade)} — tatil/hafta sonu, ilk iş gününe kaydı"` : ''}>${krTarih(z.tarih)}${z.kaydi ? ' <i class="muted">↷</i>' : ''}</span><b class="num" ${z.ilkGun && z.ilkGun !== 30 ? `title="${z.ilkGun} günlük faiz"` : ''}>${money(z.taksit)}</b>
        <span class="num">${z.odemesiz ? '<i class="muted">ödemesiz</i>' : money(z.anapara)}</span>
        <span class="num">${money(z.faiz + z.kkdf + z.bsmv + (z.ek || 0))}</span><span class="num">${z.kalan != null ? money(z.taksitSonrasi != null ? z.taksitSonrasi : z.kalan) : '—'}</span>
        <span>${z.odendi ? (k.otomatik !== false && !z.odenmeAt ? '<i class="pos">✓</i>' : `<span class="link" data-krgeri="${k.id}|${z.no}" title="Ödenmedi olarak işaretle">✓ geri al</span>`)
          : `<span class="link" data-krode="${k.id}|${z.no}">${z.gecikti ? '<b class="neg">ödendi işaretle</b>' : 'ödendi'}</span>`}</span>
      </div>${z.ara.map(a => `<div class="kr-tr kr-ara"><span></span><span>${krTarih(a.tarih)}</span><b class="num pos">−${money(a.dusen)}</b>
        <span>ara ödeme · ${a.mod === 'vade' ? 'vade kısaldı' : 'taksit azaldı'}${a.ucret ? ` · ücret ${money(a.ucret)}` : ''}</span><span></span><span class="num">${money(z.kalan)}</span>
        <span class="link" data-krarasil="${k.id}|${a.id}">sil</span></div>`).join('')}`).join('')}
    </div>` : '';
  return `<div class="card kr-kart ${x.bitti ? 'kr-bitti' : ''}">
    <div class="kr-ust">
      <div class="kr-ik">${(KREDI_TUR[k.tur] || KREDI_TUR.ihtiyac).ik}</div>
      <div class="body">
        <div class="t">${esc(k.ad || 'Kredi')}<span class="tag blue">${esc(krTurAd(k))}</span><span class="tag ${k.odemeTipi === 'azalan' ? 'green' : k.odemeTipi === 'balon' ? 'orange' : k.odemeTipi === 'elle' ? 'purple' : ''}">${esc(krTipAd(k))}</span>
          ${x.bitti ? '<span class="tag green">bitti ✓</span>' : ''}${x.geciken.length ? `<span class="tag red">${x.geciken.length} taksit gecikti</span>` : ''}</div>
        <div class="m"><span>${esc(k.banka || '')}${k.banka ? ' · ' : ''}${k.faiz != null && k.odemeTipi !== 'elle' ? `${k.faizTur === 'yil' ? 'yıllık' : 'aylık'} %${fmtNum(krediFaizYaz(k.faiz, k.faizTur), 2)} · ` : ''}${x.adet} taksit · ${krTarih(x.ilkTaksit)} → ${krTarih(x.sonTaksit)}</span>
          ${k.otomatik !== false ? '<span>hesaptan otomatik</span>' : ''}</div>
      </div>
      <div class="kr-sag">
        <div class="klbl">${s ? 'Sıradaki taksit' : 'Durum'}</div>
        <div class="num kr-tutar">${s ? money(s.taksit) : x.bitti ? 'Kapandı' : '—'}</div>
        <div class="khint">${s ? `${fmtShort(s.tarih)} · ${relDays(n)}${s.gecikti ? ' · <b class="neg">gecikti</b>' : ''}` : ''}</div>
      </div>
    </div>
    <div class="bar" style="height:7px;margin:14px 0 8px"><i class="green" style="width:${x.yuzde}%"></i></div>
    <div class="kr-rakamlar">
      <div><span>Ödenen</span><b class="num">${x.odenenAdet}/${x.adet} taksit</b><i>${money(x.odenenTutar)} · %${fmtNum(x.yuzde, 0)}</i></div>
      <div><span>Kalan ödeme</span><b class="num">${money(x.kalanTutar)}</b><i>${x.kalanAdet} taksit</i></div>
      <div><span>Kalan anapara</span><b class="num">${x.kalanAnapara != null ? money(x.kalanAnapara) : '—'}</b><i>${x.kalanAnapara != null ? 'şimdi kapatsan yaklaşık' : 'tabloda anapara yok'}</i></div>
      <div><span>Aylık taksit</span><b class="num">${taksitMetni}</b><i>${x.azalan ? 'aydan aya azalıyor' : k.odemeTipi === 'balon' ? 'sonda balon ' + money(k.balon) : x.plan.some(z => z.odemesiz) ? 'ödemesiz dönem var' : 'sabit'}${ilkFarkli ? ` · ilk taksit ${money(x.plan[0].taksit)}${x.plan[0].ilkGun ? ` (${x.plan[0].ilkGun} gün)` : ''}` : ''}</i></div>
      <div><span>Kalan faiz + vergi</span><b class="num neg">${money(x.kalanFaiz)}</b><i>toplam ${money(x.toplamFaiz)}</i></div>
    </div>
    ${(() => {
      const parca = [];
      if (x.kesinti > 0.005) parca.push(`${k.eleGecen ? 'hesaba geçen' : 'cepten masraf'} <b>${k.eleGecen ? money(x.eleGecen) : money(x.kesinti)}</b>${k.eleGecen ? ` (${money(x.kesinti)} kesinti)` : ''}`);
      if (k.aylikEk && x.ekToplam > 0.005) parca.push(`her taksitte ${money(k.aylikEk)} sigorta/ücret`);
      if (x.ymo) parca.push(`gerçek yıllık maliyet <b>%${fmtNum(x.ymo.yillik, 1)}</b>`);
      if (x.kaydi) parca.push(`${x.kaydi} taksit tatile denk geliyor, ilk iş gününe kayıyor`);
      const hb = String(k.odemeHesabi || '').startsWith('birikim:') ? (D.savings || []).find(z => 'birikim:' + z.id === k.odemeHesabi) : null;
      if (hb) parca.push(`taksitler <b>${esc(hb.name)}</b> hesabından düşülüyor`);
      return parca.length ? `<div class="kesim-not">${parca.join(' · ')}</div>` : '';
    })()}
    ${x.banka ? `<div class="kesim-not"><b class="pos">✓ Bankayla eşit</b> · ${x.banka.toplam ? `${x.banka.kapsam === 'kalan' ? 'kalan' : 'toplam'} ${money(x.banka.toplam)}` : `taksit ${money(x.banka.taksit)}`} · ${esc(x.banka.neden)} · <span class="link" data-krbankasil="${k.id}">eşitlemeyi kaldır</span></div>`
      : k.bankaAyar && k.odemeTipi !== 'elle' ? `<div class="kesim-not"><b class="neg">Kredi bilgileri değişti, banka eşitlemesi devrede değil.</b> <span class="link" data-krbanka="${k.id}">Yeniden eşitle</span></div>` : ''}
    ${x.paylar.length ? `<div class="kesim-not">Ortak: ${x.paylar.map(p => `<b>${esc(p.pay.kisi)}</b> %${fmtNum(p.oran * 100, 1)}`).join(', ')} · senin kalan ödemen ${money(x.benimKalan)}</div>` : ''}
    ${krediBlokeSatiri(k)}
    ${k.not ? `<div class="kesim-not">${esc(k.not)}</div>` : ''}
    <div class="kr-alt">
      <button class="btn sm" data-krplan="${k.id}">${acik ? 'Planı gizle' : 'Ödeme planı'}</button>
      ${!x.bitti && s && k.otomatik === false ? `<button class="btn sm primary" data-krode="${k.id}|${s.no}">✓ ${s.no}. taksiti ödedim</button>` : ''}
      ${!x.bitti ? `<button class="btn sm" data-krara="${k.id}">Ara ödeme / kapat</button>` : ''}
      ${k.odemeTipi !== 'elle' && !x.bitti ? `<button class="btn sm" data-krbanka="${k.id}" title="Toplam ya da taksit bankadakinden farklı çıkıyorsa">Bankayla eşitle</button>` : ''}
      ${!x.bitti ? `<button class="btn sm" data-krpay="${k.id}" title="Krediden birine para verdiysen, o kişi taksitlerin payını sana öder">+ Kredi ortağı</button>` : ''}
      <span style="flex:1"></span>
      <button class="btn sm ghost" data-krduz="${k.id}">Düzenle</button>
      <button class="btn sm ghost" data-krsil="${k.id}" style="color:#ff8d85">Sil</button>
    </div>
    ${tablo}
  </div>`;
}

/* Kredi Ortakları bölümü: kişi başına özet + her ay için bir tik */
function krediOrtaklarKarti() {
  const hepsi = kredilerHesapli();
  const l = hepsi.flatMap(o => o.x.paylar.map(p => ({ k: o.k, x: o.x, p })));
  if (!l.length && !hepsi.some(o => !o.x.bitti)) return '';
  const buAy = buAyKey();
  let bek = 0, al = 0;
  for (const { p } of l) for (const z of p.sira) if (z.tarih.slice(0, 7) === buAy) { bek += z.beklenen; al += z.odenen; }
  return `<div class="card" id="krOrtaklar"><h3>Kredi Ortakları<span class="sp"></span>
      ${bek > 0.005 ? `<span class="muted" style="font-weight:450">bu ay ${money(al)} / ${money(bek)} alındı</span>` : ''}
      <button class="btn sm" id="krOrtak" ${hepsi.some(o => !o.x.bitti) ? '' : 'disabled'}>+ Ortak ekle</button></h3>
    ${!l.length ? '<div class="muted" style="font-size:12.5px;line-height:1.6">Çektiğin krediden annene, kardeşine, arkadaşına para verdiysen ekle: her ay sana ne ödeyeceği kredinin faiziyle hesaplanır, ödediği aya tik koyarsın.</div>' : ''}
    ${l.map(({ k, p }) => { const id = `${k.id}|${p.pay.id}`; const tipik = p.sira.length > 1 ? p.sira[1].beklenen : p.sira.length ? p.sira[0].beklenen : 0;
      const son = (p.pay.tahsilatlar || []).slice().sort((a, b) => b.at - a.at).filter(t => t.no == null).slice(0, 4);
      return `<div class="kr-pay">
      <div class="kr-pay-ust"><b>${esc(p.pay.kisi)}</b><span class="tag blue">${esc(k.ad || 'Kredi')}</span><span class="tag teal">%${fmtNum(p.oran * 100, 1)} pay</span>${p.gecikmis > 0.005 ? `<span class="tag red">${money(p.gecikmis)} bekleniyor</span>` : p.bitti ? '<span class="tag green">borcu bitti ✓</span>' : ''}
        <span class="sp"></span>${!p.bitti ? `<button class="btn sm" data-krpayode="${id}" title="Taksitten farklı bir tutar ödediyse">Farklı tutar ödedi</button>` : ''}
        <button class="btn sm ghost" data-krpayduz="${id}">Düzenle</button><button class="btn sm ghost" data-krpaysil="${id}" style="color:#ff8d85">Sil</button></div>
      <div class="kr-rakamlar kr-ortak-r">
        <div><span>Verdiğin</span><b class="num">${p.pay.verilen ? money(p.pay.verilen) : '—'}</b><i>${p.pay.verilen ? `faiz payı ${money(Math.max(0, p.toplam - p.pay.verilen))}` : 'yüzdeyle girildi'}</i></div>
        <div><span>Her ay ödeyecek</span><b class="num">${money(tipik)}</b><i>${p.sira.length} ay · toplam ${money(p.toplam)}</i></div>
        <div><span>Ödediği</span><b class="num pos">${money(p.tahsil)}</b><i>${p.odenenAy}/${p.sira.length} ay${p.fazla > 0.005 ? ` · ${money(p.fazla)} fazla` : ''}</i></div>
        <div><span>Kalan borcu</span><b class="num">${money(p.kalan)}</b><i>${p.siradaki ? `sıradaki ${krTarih(p.siradaki.tarih)}` : 'bitti'}</i></div>
      </div>
      <div class="kr-tikler">${p.sira.map(z => `<button type="button" class="kr-tik ${z.odendi ? 'on' : z.gecikti ? 'gec' : z === p.siradaki ? 'sirada' : ''}" data-krtik="${id}|${z.no}" aria-pressed="${z.odendi}"
        title="${z.odendi ? 'Ödendi — tiki kaldırmak için tıkla' : 'Ödediyse tıkla'}"><i>${z.odendi ? '✓' : ''}</i><span>${krTarih(z.tarih)}</span><b class="num">${money(z.odendi ? z.beklenen : z.kalan)}</b>${!z.odendi && z.odenen > 0.005 ? `<em>${money(z.odenen)} ödedi</em>` : z.gecikti ? '<em>ödemedi</em>' : ''}</button>`).join('')}</div>
      ${son.length ? `<div class="kr-pay-m"><span>Son ödemeler:</span>${son.map(t => `<span>${fmtShort(toISO(new Date(t.at)))} ${money(t.tutar)} <span class="link" data-krpaytsil="${id}|${t.id}">sil</span></span>`).join('')}</div>` : ''}
      ${p.pay.not ? `<div class="kr-pay-m"><span>${esc(p.pay.not)}</span></div>` : ''}
    </div>`; }).join('')}
  </div>`;
}

function vKredi(v) {
  const oz = krediOzet();
  const hepsi = kredilerHesapli();
  const bitenler = hepsi.filter(o => o.x.bitti);
  head('Krediler', oz.aktif ? `${oz.aktif} kredi · kalan ${money(oz.kalanTutar)} · bu ay ${money(oz.buAyToplam)}` : 'İhtiyaç, konut, taşıt kredilerini ve ödeme planını takip et',
    '<button class="btn sm" id="krKars">Teklifleri karşılaştır</button><button class="btn primary sm" id="krEkle">+ Kredi Ekle</button>');

  /* önümüzdeki 6 ay: ay ay toplam taksit */
  const aylar = [];
  for (let i = 0; i < 6; i++) { const a = ayKaydir(buAyKey(), i); aylar.push({ a, ...krediAyToplami(a, i === 0) }); }
  const enCok = Math.max(1, ...aylar.map(m => m.tutar));

  v.innerHTML = `<div class="stack">
    ${oz.aktif ? `<div class="grid g4">
      <div class="card stat red"><div class="lbl">Kalan Toplam Ödeme</div><div class="val">${money(oz.kalanTutar)}</div><div class="hint">anapara ${money(oz.kalanAnapara)} + faiz ${money(oz.kalanFaiz)}${oz.payAlacak > 0.005 ? `<br>${money(oz.payAlacak)}'sini başkaları ödeyecek${oz.payGecikmis > 0.005 ? ` · <span class="neg">${money(oz.payGecikmis)} gecikmiş</span>` : ''}` : ''}</div></div>
      <div class="card stat orange"><div class="lbl">Bu Ay</div><div class="val">${money(oz.buAyToplam)}</div><div class="hint">${oz.buAyKalan > 0.005 ? money(oz.buAyKalan) + ' henüz ödenmedi' : 'bu ayın taksitleri ödendi ✓'}</div></div>
      <div class="card stat ${oz.siradaki && daysTo(oz.siradaki.s.tarih) <= 3 ? 'red' : 'accent'}"><div class="lbl">Sıradaki Taksit</div>
        <div class="val">${oz.siradaki ? money(oz.siradaki.s.taksit) : '—'}</div>
        <div class="hint">${oz.siradaki ? `${esc(oz.siradaki.k.ad)} · ${fmtShort(oz.siradaki.s.tarih)} · ${relDays(daysTo(oz.siradaki.s.tarih))}` : ''}</div></div>
      <div class="card stat ${oz.geciken ? 'red' : 'green'}"><div class="lbl">Geciken</div><div class="val">${oz.geciken || '0'}</div>
        <div class="hint">${oz.geciken ? money(oz.gecikenTutar) + ' ödenmedi' : 'gecikme yok'}</div></div>
    </div>

    <div class="card"><h3>Önümüzdeki 6 ay<span class="sp"></span><span class="muted" style="font-weight:450">ay ay kredi taksitleri</span></h3>
      <div class="kr-aylar">${aylar.map(m => `<div class="kr-ay" title="${m.kalemler.map(z => `${z.k.ad}: ${money(z.s.taksit)} (${fmtShort(z.s.tarih)})`).join('\n')}">
        <div class="kr-ay-cubuk"><i style="height:${(m.tutar / enCok) * 100}%"></i></div>
        <b class="num">${m.tutar > 0.005 ? fmtNum(m.tutar, 0) : '—'}</b><span>${ayEtiketi(m.a)}</span>
        <em>${m.a === buAyKey() && m.tutar > 0.005 ? 'kalan · ' : ''}${m.kalemler.map(z => fmtShort(z.s.tarih).split(' ')[0]).join(' · ')}</em></div>`).join('')}</div>
    </div>` : ''}

    ${!hepsi.length ? `<div class="card">${empty('kredi', 'Kredi eklemedin.<br>Kredinin tutarını, faizini ve vadesini gir; ödeme planı, kalan borç ve taksit tarihleri hesaplanır.')}</div>` : ''}
    ${krediOrtaklarKarti()}
    ${oz.liste.map(krediKarti).join('')}
    ${bitenler.length ? `<div class="card" style="opacity:.7"><h3>Kapanan krediler</h3>${bitenler.map(o => `<div class="item"><div class="body"><div class="t">${esc(o.k.ad)}<span class="tag green">bitti ✓</span></div>
      <div class="m"><span>${o.x.adet} taksit · toplam ${money(o.x.toplamOdeme)} ödendi · faiz ${money(o.x.toplamFaiz)}</span></div>${krediBlokeSatiri(o.k)}</div>
      <button class="btn sm ghost" data-krduz="${o.k.id}">Düzenle</button><button class="btn sm ghost" data-krsil="${o.k.id}" style="color:#ff8d85">Sil</button></div>`).join('')}</div>` : ''}
  </div>`;

  depozitoBagla(v);
  const bul = (id) => (D.krediler || []).find(z => z.id === id);
  $('#krEkle').onclick = () => editKredi();
  $('#krKars').onclick = () => krediKarsilastir();
  const payBul = (s) => { const [kid, pid, tid] = s.split('|'); const k = bul(kid); return { k, p: k && (k.paylar || []).find(z => z.id === pid), tid }; };
  const ob = $('#krOrtak'); if (ob) ob.onclick = () => krediOrtakEkle();
  $$('[data-krtik]', v).forEach(b => b.onclick = () => { const { k, p, tid } = payBul(b.dataset.krtik); if (p) krediPayTik(k, p, Number(tid)); });
  $$('[data-krbanka]', v).forEach(b => b.onclick = () => { const k = bul(b.dataset.krbanka); if (k) krediBankaEsitle(k); });
  $$('[data-krbankasil]', v).forEach(b => b.onclick = () => {
    const k = bul(b.dataset.krbankasil); if (!k) return;
    const eski = k.bankaAyar; k.bankaAyar = null; touch();
    toastGeriAl('Banka eşitlemesi kaldırıldı — plan girdiğin bilgilerle hesaplanıyor', () => { k.bankaAyar = eski; touch(); });
  });
  $$('[data-krpay]', v).forEach(b => b.onclick = () => krediPayDuzenle(bul(b.dataset.krpay)));
  $$('[data-krpayode]', v).forEach(b => b.onclick = () => { const { k, p } = payBul(b.dataset.krpayode); if (p) krediPayTahsil(k, p); });
  $$('[data-krpayduz]', v).forEach(b => b.onclick = () => { const { k, p } = payBul(b.dataset.krpayduz); if (p) krediPayDuzenle(k, p); });
  $$('[data-krpaytsil]', v).forEach(b => b.onclick = async () => { const { k, p, tid } = payBul(b.dataset.krpaytsil); if (p && await confirmDel('Bu tahsilat silinecek.')) krediPayTahsilSil(k, p, tid); });
  $$('[data-krpaysil]', v).forEach(b => b.onclick = async () => {
    const { k, p } = payBul(b.dataset.krpaysil); if (!p) return;
    if (!(await confirmDel(`${p.kisi} payı ve tahsilatları silinecek (hesaplara yapılan eklemeler geri alınır).`))) return;
    for (const t of (p.tahsilatlar || [])) if (t.bag && t.bag.birikimId && t.bag.delta) birikimOynat((D.savings || []).find(z => z.id === t.bag.birikimId), -t.bag.delta);
    k.paylar = k.paylar.filter(z => z.id !== p.id); touch();
  });
  $$('[data-krplan]', v).forEach(b => b.onclick = () => { UI.krediAcik = UI.krediAcik === b.dataset.krplan ? null : b.dataset.krplan; render(); });
  $$('[data-krduz]', v).forEach(b => b.onclick = () => editKredi(bul(b.dataset.krduz)));
  $$('[data-krara]', v).forEach(b => b.onclick = () => krediAraOdeme(bul(b.dataset.krara)));
  $$('[data-krode]', v).forEach(b => b.onclick = () => { const [id, no] = b.dataset.krode.split('|'); const k = bul(id); if (k) { krediOdendiIsaretle(k, Number(no), true); toast(`${no}. taksit ödendi ✓`, 'ok'); } });
  $$('[data-krgeri]', v).forEach(b => b.onclick = () => { const [id, no] = b.dataset.krgeri.split('|'); const k = bul(id); if (k) krediOdendiIsaretle(k, Number(no), false); });
  $$('[data-krarasil]', v).forEach(b => b.onclick = async () => {
    const [id, aid] = b.dataset.krarasil.split('|'); const k = bul(id); if (!k) return;
    if (!(await confirmDel('Bu ara ödeme silinecek; plan eski haline döner.'))) return;
    k.araOdemeler = (k.araOdemeler || []).filter(a => a.id !== aid); k.kapandi = null; touch();
  });
  $$('[data-krsil]', v).forEach(b => b.onclick = async () => {
    const k = bul(b.dataset.krsil); if (!k) return;
    if (await confirmDel(`"${k.ad}" kredisi ve ödeme planı silinecek.`)) { D.krediler = D.krediler.filter(z => z.id !== k.id); D.depozitolar = (D.depozitolar || []).filter(z => z.krediId !== k.id); touch(); toast('Silindi'); }
  });
}
