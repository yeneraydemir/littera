'use strict';
/* ============================================================
   BİRİKİMLER
   ============================================================ */
/* DÖVİZ / ALTIN KÂR-ZARAR — ortalama alış kuruna göre (s.alisKuru: 1 birimin ₺ alış fiyatı) */
function birikimKar(s) {
  const cur = s.currency || 'TRY', a = Number(s.amount) || 0, kur = Number(s.alisKuru) || 0;
  if (cur === 'TRY' || !(kur > 0) || !(a > 0)) return null;
  const simdi = toTRY(a, cur);
  if (simdi == null) return null;
  const maliyet = a * kur;
  return { maliyet: yuvarla(maliyet), simdi: yuvarla(simdi), kar: yuvarla(simdi - maliyet), yuzde: (simdi - maliyet) / maliyet * 100, guncelKur: simdi / a };
}

/* HEDEF PLANI — hedef tarihine kadar ayda ne kadar gerekir, son aylardaki hızla ne zaman ulaşılır */
function birikimHedefPlan(s) {
  const a = Number(s.amount) || 0, goal = Number(s.goal) || 0;
  if (!(goal > 0)) return null;
  const kalan = goal - a;
  if (kalan <= 0.005) return { tamam: true };
  const AY = 30.44 * DAY, simdi = Date.now();
  const gun = s.goalDate ? daysTo(s.goalDate) : null;
  const ay = gun != null ? Math.max(0.5, gun / 30.44) : null;
  /* hız: son ~3 aydaki değişim (geçmiş kısaysa ilk kayıttan bu yana, en az 20 gün) */
  const h = (s.history || []).filter(x => x && x.t && x.a != null);
  let hiz = null;
  if (h.length) {
    const sinir = simdi - 92 * DAY;
    let ref = h.filter(x => x.t <= sinir).pop() || h[0];
    if (simdi - ref.t >= 20 * DAY) hiz = (a - Number(ref.a)) / ((simdi - ref.t) / AY);
  }
  const tahminAy = hiz && hiz > 0.005 ? kalan / hiz : null;
  const tahminTarih = tahminAy != null && tahminAy < 600 ? toISO(new Date(simdi + tahminAy * AY)) : null;
  return {
    tamam: false, kalan, ay, gerekli: ay ? kalan / ay : null, gecti: gun != null && gun < 0, hiz, tahminTarih,
    yetisir: tahminTarih && s.goalDate ? tahminTarih <= s.goalDate : null,
    fark: tahminTarih && s.goalDate ? Math.round((parseD(tahminTarih) - parseD(s.goalDate)) / AY) : null
  };
}
function birikimHedefMetni(s, p) {
  if (!p) return '';
  const c = s.currency || 'TRY';
  if (p.tamam) return '<span class="pos">Hedefe ulaştın ✓</span>';
  const parca = [];
  if (p.gerekli != null) parca.push(p.gecti ? `<span class="neg">hedef tarihi geçti</span> · ${money(p.kalan, c)} eksik` : `hedefe yetişmek için ayda <b class="hl">${money(p.gerekli, c)}</b>`);
  if (p.hiz != null) parca.push(p.hiz > 0.005 ? `son aylarda ayda ~${money(p.hiz, c)} ekledin` : 'son aylarda artmadı');
  if (p.tahminTarih) parca.push(`bu hızla <b>${fmtAy(p.tahminTarih)}</b>${p.yetisir == null ? '' : p.yetisir ? ' <span class="pos">— zamanında</span>' : ` <span class="neg">— ${p.fark} ay geç</span>`}`);
  return parca.join(' · ');
}

async function editSaving(s) {
  const isNew = !s;
  const r = await modal({
    title: isNew ? 'Yeni Birikim' : 'Birikimi Düzenle',
    fields: [
      { k: 'name', label: 'Ne için / nerede', v: s?.name, ph: 'Vadeli hesap, nakit, altın…' },
      { type: 'group', cols: 2, items: [
        { k: 'amount', label: 'Tutar', type: 'money', sim: '', v: s?.amount, ph: '25.000' },
        { k: 'currency', label: 'Birim', type: 'select', v: s?.currency || 'TRY', opts: Object.entries(CUR_NAME).map(([k, n]) => [k, n]) }
      ] },
      { type: 'group', cols: 2, items: [
        { k: 'goal', label: 'Hedef tutar', type: 'money', sim: '', v: s?.goal, ph: 'isteğe bağlı' },
        { k: 'goalDate', label: 'Hedef tarihi', type: 'date', v: s?.goalDate }
      ] },
      { k: 'alisKuru', label: 'Döviz / altın için: ortalama alış kuru (1 birim kaç ₺\'ye alındı) — kâr/zarar hesaplanır', type: 'money', v: s?.alisKuru || null, ph: 'ör. dolar 34,20 · gram altın 2.950' },
      { k: 'note', label: 'Not', type: 'textarea', v: s?.note, ph: 'Banka, vade, faiz oranı…' }
    ],
    live: (v) => {
      if (!v.currency || v.currency === 'TRY' || !(v.alisKuru > 0) || !(v.amount > 0)) return '';
      const k = birikimKar({ amount: v.amount, currency: v.currency, alisKuru: v.alisKuru });
      return k ? `${kSat('Maliyet', money(k.maliyet))}${kSat('Bugünkü değer', money(k.simdi))}${kSat(k.kar >= 0 ? 'Kâr' : 'Zarar', `${k.kar >= 0 ? '+' : '−'}${money(Math.abs(k.kar))} · %${fmtNum(Math.abs(k.yuzde), 1)}`, k.kar >= 0 ? 'var(--green)' : 'var(--red)')}` : '<div class="ml-not">Kur henüz alınmadı.</div>';
    },
    onSubmit: (v) => { if (!v.name) { toast('İsim gerekli', 'err'); return false; } }
  });
  if (!r) return;
  if (isNew) D.savings.push({ id: uid(), ...r, updatedAt: Date.now(), history: [{ t: Date.now(), a: r.amount }] });
  else {
    if (Number(s.amount) !== Number(r.amount)) { s.history = s.history || []; s.history.push({ t: Date.now(), a: r.amount }); }
    Object.assign(s, r); s.updatedAt = Date.now();
  }
  touch(); toast(isNew ? 'Eklendi' : 'Güncellendi', 'ok');
}

function vBirikim(v) {
  const list = D.savings || [];
  const byCur = {};
  let totalTRY = 0, missing = false;
  for (const s of list) {
    const a = Number(s.amount) || 0;
    byCur[s.currency || 'TRY'] = (byCur[s.currency || 'TRY'] || 0) + a;
    const t = toTRY(a, s.currency || 'TRY');
    if (t == null) missing = true; else totalTRY += t;
  }
  const g = goldGramTRY();
  const r = D.rates || {};
  const karlar = list.map(birikimKar).filter(Boolean);
  const karTop = karlar.reduce((a, k) => a + k.kar, 0), malTop = karlar.reduce((a, k) => a + k.maliyet, 0);

  head('Birikimler', list.length ? `${list.length} kalem · toplam ${money(totalTRY)}` : 'Birikimlerini buraya yaz',
    `<button class="btn primary sm" id="add">+ Birikim Ekle</button>`);

  v.innerHTML = `<div class="stack">
    <div class="grid g4">
      <div class="card stat green"><div class="lbl">Toplam (₺ karşılığı)</div>
        <div class="val">${money(totalTRY)} ${(() => {
          let eski = 0, yeni = 0, varMi = false;
          for (const s of list) {
            const tut = Number(s.amount) || 0;
            const k = s.currency && s.currency !== 'TRY' ? s.currency : null;
            const simdi = toTRY(tut, s.currency || 'TRY');
            if (simdi == null) continue;
            yeni += simdi;
            const d = k ? kurDegisim(k) : null;
            if (d && k) { const oran = kurTL(r, k); eski += oran ? tut * (oran - d.fark) : simdi; varMi = true; }
            else eski += simdi;
          }
          if (!varMi || eski === 0) return '';
          return okRozet(((yeni - eski) / eski) * 100, true);
        })()}</div>
        <div class="hint">${missing ? 'bazı kalemler için kur bekleniyor' : r.at ? 'kur ' + ago(r.at) : 'çevrimdışı'}</div></div>
      ${Object.entries(byCur).filter(([c]) => c !== 'TRY').slice(0, 3).map(([c, a]) => `
        <div class="card stat"><div class="lbl">${CUR_NAME[c] || c}</div>
          <div class="val">${money(a, c)}</div>
          <div class="hint">${toTRY(a, c) != null ? '≈ ' + money(toTRY(a, c)) : 'kur yok'}</div></div>`).join('')}
      ${byCur.TRY ? `<div class="card stat"><div class="lbl">Türk Lirası</div><div class="val">${money(byCur.TRY)}</div>
        <div class="hint">${g ? '≈ ' + fmtNum(byCur.TRY / g, 2) + ' gr altın' : ''}</div></div>` : ''}
      ${karlar.length ? `<div class="card stat ${karTop >= 0 ? 'green' : 'red'}"><div class="lbl">Döviz / altın kâr-zarar</div>
        <div class="val">${karTop >= 0 ? '+' : '−'}${money(Math.abs(karTop))}</div>
        <div class="hint">${malTop ? `%${fmtNum(Math.abs(karTop / malTop * 100), 1)} ${karTop >= 0 ? 'kâr' : 'zarar'} · ` : ''}${money(malTop)} maliyet · ${karlar.length} kalem</div></div>` : ''}
    </div>

    <div class="card"><h3>Kalemler</h3>
      ${!list.length ? empty('◈', 'Birikim eklemedin.<br>Nakit, vadeli hesap, döviz, altın — hepsi tek yerde.') :
      list.map(s => {
        const a = Number(s.amount) || 0, goal = Number(s.goal) || 0;
        const pct = goal ? Math.min(100, (a / goal) * 100) : 0;
        const trv = toTRY(a, s.currency || 'TRY');
        const prev = (s.history || []).length > 1 ? Number(s.history[s.history.length - 2].a) : null;
        const diff = prev != null && prev !== 0 ? a - prev : null;
        const diffPct = diff != null ? (diff / prev) * 100 : null;
        const kurAnahtar = s.currency && s.currency !== 'TRY' ? s.currency : null;
        const kd = kurAnahtar ? kurDegisim(kurAnahtar) : null;
        const kar = birikimKar(s), plan = birikimHedefPlan(s);
        return `<div class="item" style="flex-direction:column;align-items:stretch;gap:9px">
          <div class="flexr" style="align-items:flex-start">
            <div class="body">
              <div class="t">${esc(s.name)}<span class="tag">${CUR_NAME[s.currency] || s.currency}</span>
                ${diff ? `<span class="tag ${diff > 0 ? 'green' : 'red'}">${diff > 0 ? '+' : ''}${fmtNum(diff, 2)}</span>` : ''}
                ${diffPct != null && Math.abs(diffPct) >= 0.01 ? okRozet(diffPct) : ''}</div>
              <div class="m">${s.currency !== 'TRY' && trv != null ? `<span>≈ ${money(trv)} ${kd ? okRozet(kd.yuzde) : ''}</span>` : ''}
                ${kar ? `<span class="${kar.kar >= 0 ? 'pos' : 'neg'}">${kar.kar >= 0 ? 'kâr +' : 'zarar −'}${money(Math.abs(kar.kar))} (%${fmtNum(Math.abs(kar.yuzde), 1)}) · alış ₺${fmtNum(s.alisKuru, 2)} → ₺${fmtNum(kar.guncelKur, 2)}</span>` : ''}
                ${s.currency && s.currency !== 'TRY' && !kar ? `<span class="link muted" data-skur="${s.id}" title="Ortalama alış kurunu gir, kâr/zarar görünsün">alış kuru ekle</span>` : ''}
                <span>güncelleme ${ago(s.updatedAt)}</span>
                ${s.goalDate ? `<span>hedef ${fmtShort(s.goalDate)} · ${relDays(daysTo(s.goalDate))}</span>` : ''}</div>
              ${s.note ? `<div class="note">${esc(s.note)}</div>` : ''}
            </div>
            <div style="text-align:right;flex:0 0 auto">
              <div class="num" style="font-size:19px;font-weight:600">${money(a, s.currency)}</div>
            </div>
            <div class="acts" style="margin-left:8px">
              <button class="btn sm ghost" data-sedit="${s.id}">Düzenle</button>
              <button class="btn sm ghost" data-sdel="${s.id}" style="color:#ff8d85">Sil</button></div>
          </div>
          ${goal ? `<div><div class="bar"><i class="green" style="width:${pct}%"></i></div>
            <div class="muted" style="font-size:11.5px;margin-top:5px">Hedefe %${fmtNum(pct, 1)} — kalan ${money(Math.max(0, goal - a), s.currency)}${plan ? ' · ' + birikimHedefMetni(s, plan) : ''}</div></div>` : ''}
        </div>`;
      }).join('')}
    </div>

    <div class="card"><h3>Kur Bilgisi</h3>
      <div class="grid g4">
        ${KurKaynak.liste(D.settings).filter(e => e.goster || KurKaynak.CEKIRDEK.includes(e.kod)).map(e => [e, kurGosterim(e)])
          .map(([e, bi]) => { const k = e.kod, t = KurKaynak.tanim(e).ad + (bi === 'USD' ? '/$' : '/TL'); const x = kurDeger(r, k, bi); const d = kurDegisim(k, bi);
            return `<div><div class="muted" style="font-size:11px;text-transform:uppercase;letter-spacing:.3px">${t}</div>
            <div class="num" style="font-size:19px;font-weight:600;margin-top:4px">${x ? kurYaz(x, bi) : '—'}</div>
            ${d ? `<div style="margin-top:3px">${okRozet(d.yuzde)} <span class="muted" style="font-size:10.5px">son 24 saat</span></div>` : ''}</div>`; }).join('')}
      </div>
      <div class="muted" style="font-size:11.5px;margin-top:12px">${r.at ? 'Son güncelleme: ' + fmtDate(new Date(r.at), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) + ' · ' + ago(r.at) : 'Henüz kur alınamadı — internet bağlantısı gerekir.'}</div>
    </div>
  </div>`;

  $('#add').onclick = () => editSaving();
  $$('[data-sedit]', v).forEach(el => el.onclick = () => editSaving(D.savings.find(x => x.id === el.dataset.sedit)));
  $$('[data-skur]', v).forEach(el => el.onclick = () => editSaving(D.savings.find(x => x.id === el.dataset.skur)));
  $$('[data-sdel]', v).forEach(el => el.onclick = async () => {
    const s = D.savings.find(x => x.id === el.dataset.sdel);
    if (await confirmDel(`"${s.name}" silinecek.`)) { D.savings = D.savings.filter(x => x.id !== s.id); touch(); toast('Silindi'); }
  });
}

/* ============================================================
   GELİRLER & BURSLAR
   ============================================================ */
const INC_TYPE = { burs: ['🎓', 'Burs'], freelance: ['💼', 'Freelance / Proje'], maas: ['🏢', 'Maaş'], kira: ['🏠', 'Kira'], destek: ['🤝', 'Destek / Aile'], diger: ['◆', 'Diğer'] };
const FREQ = { monthly: 'Aylık', yearly: 'Yıllık', once: 'Tek seferlik' };

/* ============================================================
   GELİR TAHSİLATI — "tahsil edildi"
   Para nereye gitti:
     cuzdan          Cüzdana nakit giriş (etkisiz giriş — gelir eğilimine sayılır)
     kart:<id>       karta para yükleme (yüklü bakiye)
     kartOde:<id>    kart borcuna ödeme (asgari + dönem borcundan düşer)
     birikim:<id>    birikime ekle
     yok             sadece kaydet
   Aylık/yıllık gelirde sonraki ödeme tarihi ileri alınır; tek seferlikte gelir kapanır.
   Her şey kaydedilir, geri alınca birebir döner.
   ============================================================ */
function gelirHedefSecenekleri(cur) {
  const sav = (D.savings || []).filter(z => (z.currency || 'TRY') === (cur || 'TRY'));
  const tl = (cur || 'TRY') === 'TRY' ? '' : ' (₺ karşılığı)';
  return [['cuzdan', 'Cüzdana ekle — elime nakit geçti' + tl]]
    .concat((D.cards || []).map(c => [`kartOde:${c.id}`, `${c.name} borcuna öde — asgari ve dönem borcundan düşsün` + tl]))
    .concat((D.cards || []).map(c => [`kart:${c.id}`, `${c.name}'a yükle — kartta yüklü para olarak dursun` + tl]))
    .concat(sav.map(z => [`birikim:${z.id}`, `${z.name} birikimine ekle`]))
    .concat([['yok', 'Sadece kaydet — hiçbir yere ekleme']]);
}
function gelirHedefEtiket(h) {
  const [tur, id] = String(h || 'yok').split(':');
  if (tur === 'cuzdan') return 'Cüzdan';
  if (tur === 'kart' || tur === 'kartOde') { const c = (D.cards || []).find(z => z.id === id); return (c ? c.name : 'silinmiş kart') + (tur === 'kartOde' ? ' · borca ödendi' : ' · karta yüklendi'); }
  if (tur === 'birikim') { const b = (D.savings || []).find(z => z.id === id); return b ? b.name : 'silinmiş birikim'; }
  return '';
}
function gelirSonrakiTarih(inc) {
  const f = inc.frequency || 'monthly';
  if (!inc.nextDate) return null;
  if (f === 'monthly') return ayEkle(inc.nextDate, 1);
  if (f === 'yearly') return ayEkle(inc.nextDate, 12);
  return null;
}
async function gelirTahsilEt(inc) {
  if (!inc) return;
  const cur = inc.currency || 'TRY';
  const kur = toTRY(1, cur);
  const tek = (inc.frequency || 'monthly') === 'once';
  const sonraki = gelirSonrakiTarih(inc);
  const varsayilan = inc.sonHedef || 'cuzdan';
  const r = await modal({
    title: `${inc.name} · Tahsil edildi`,
    wide: true,
    desc: `Parayı aldıysan tutarı ve nereye gittiğini seç. ${tek ? 'Tek seferlik gelir, kaydedince <b class="hl">tahsil edildi</b> olarak kapanır.' : `Sonraki ödeme tarihi <b class="hl">${sonraki ? fmtShort(sonraki) : '—'}</b> olarak ileri alınır.`}`,
    fields: [
      { type: 'group', cols: 3, items: [
        { k: 'tutar', label: `Alınan tutar${cur !== 'TRY' ? ' (' + cur + ')' : ''}`, type: 'money', sim: cur === 'TRY' ? '₺' : '', v: Number(inc.amount) || null, ph: '3.000' },
        { k: 'tarih', label: 'Tarih', type: 'date', v: toISO(today0()) },
        { k: 'saat', label: 'Saat', type: 'time', v: saatISO(Date.now()) }
      ] },
      { k: 'hedef', label: 'Para nereye gitti', type: 'select', v: gelirHedefSecenekleri(cur).some(o => o[0] === varsayilan) ? varsayilan : 'cuzdan', opts: gelirHedefSecenekleri(cur) },
      { k: 'not', label: 'Not', v: '', ph: 'Ekim bursu, X projesi 2. ödeme…' }
    ],
    submit: 'Tahsil Edildi',
    live: (v) => {
      const t = Math.max(0, Number(v.tutar) || 0);
      if (!t) return '<div class="ml-bos">Aldığın tutarı gir.</div>';
      const tl = kur == null ? null : yuvarla(t * kur);
      const [tur, id] = String(v.hedef || 'yok').split(':');
      let h = '';
      if ((tur === 'cuzdan' || tur.startsWith('kart')) && tl == null) return '<div class="ml-not neg">Bu birimin kuru henüz alınamadı; ₺ karşılığı hesaplanamıyor.</div>';
      if (tur === 'cuzdan') h += kSat('Cüzdan', `${money(cuzdanBakiye())} → ${money(cuzdanBakiye() + tl)}`, 'var(--green)');
      if (tur === 'kart' || tur === 'kartOde') {
        const c = (D.cards || []).find(z => z.id === id);
        if (c) {
          const x0 = kartMotor(c);
          const ek = tur === 'kart' ? { id: 'onizleme', tur: 'yukleme', tutar: tl, at: Date.now() } : { id: 'onizleme', tur: 'odeme', tutar: Math.min(tl, Math.max(0, x0.guncelBorc)), at: Date.now(), cikis: '' };
          h += `<div class="ml-baslik">${esc(c.name)}</div>` + kartFarkSatirlari(x0, kartMotor(c, { ek: [ek] }), tur === 'kart' ? ['kartBakiye', 'toplamBorc', 'kullanilabilir'] : ['kalanAsgari', 'kalanDonem', 'guncelBorc', 'kullanilabilir', 'faiz']);
          if (tur === 'kartOde' && tl > x0.guncelBorc + 0.5) h += `<div class="ml-not">Güncel borç ${money(x0.guncelBorc)}; fazlası (${money(tl - x0.guncelBorc)}) kartta yüklü para olarak kalır.</div>`;
        }
      }
      if (tur === 'birikim') { const b = (D.savings || []).find(z => z.id === id); if (b) h += kSat(esc(b.name), `${money(Number(b.amount) || 0, cur)} → ${money((Number(b.amount) || 0) + t, cur)}`, 'var(--green)'); }
      if (tur === 'yok') h += '<div class="ml-not">Yalnızca tahsilat kaydı tutulur, hiçbir bakiye değişmez.</div>';
      h += `<div class="ml-ayirac"></div>` + kSat(tek ? 'Gelir' : 'Sonraki ödeme', tek ? 'tahsil edildi · kapanır' : (sonraki ? fmtShort(sonraki) : '—'));
      return h;
    },
    onSubmit: (v) => { if (!v.tutar || v.tutar <= 0) { toast('Tutar gerekli', 'err'); return false; } }
  });
  if (!r) return;
  const once = JSON.parse(JSON.stringify(inc));
  const t = yuvarla(r.tutar), tl = kur == null ? 0 : yuvarla(t * kur);
  const at = zamanBirlestir(r.tarih, r.saat, Date.now());
  const [tur, id] = String(r.hedef || 'yok').split(':');
  const kayit = { id: uid(), at, tutar: t, cur, hedef: r.hedef || 'yok', not: r.not || '', bag: {} };
  const kaynak = { tur: 'gelir', gelirId: inc.id, kisi: inc.name };
  if (tur === 'cuzdan') {
    const n = nakitKaydet({ yon: 'giren', tutar: tl, tarih: toISO(new Date(at)), saat: saatISO(at), baslik: inc.name,
      kategori: inc.type === 'maas' ? 'maasNakit' : 'elden', not: r.not || `${inc.name} tahsilatı`, etki: 'yok' });
    n.kaynakGelir = { gelirId: inc.id, tahsilatId: kayit.id };
    kayit.bag.nakitId = n.id;
  } else if (tur === 'kart' || tur === 'kartOde') {
    const c = (D.cards || []).find(z => z.id === id);
    if (c) {
      const x0 = kartMotor(c);
      const odenecek = tur === 'kartOde' ? Math.min(tl, Math.max(0, x0.guncelBorc)) : 0;
      if (odenecek > 0.005) kayit.bag.kartOdemeId = kartKayitEkle(c, { tur: 'odeme', tutar: odenecek, at, cikis: '', not: `${inc.name} tahsilatından`, kaynak, eklendi: Date.now() }).id;
      const yukle = yuvarla(tl - odenecek);
      if (yukle > 0.005) kayit.bag.kartYuklemeId = kartYuklemeEkle(c, { tutar: yukle, at, not: `${inc.name} tahsilatı`, kaynak }).id;
      kayit.bag.kartId = c.id;
    }
  } else if (tur === 'birikim') {
    const b = (D.savings || []).find(z => z.id === id);
    if (b) { kayit.bag.birikimId = b.id; kayit.bag.birikimDelta = birikimOynat(b, t); }
  }
  inc.tahsilatlar = (inc.tahsilatlar || []).concat(kayit);
  inc.sonHedef = r.hedef;
  if (tek) { inc.status = 'bitti'; inc.tahsilEdildi = true; }
  else {
    if (sonraki) inc.nextDate = sonraki;
    if (inc.status === 'bekleyen') inc.status = 'aktif';
  }
  touch();
  const nereye = gelirHedefEtiket(r.hedef);
  toastGeriAl(`${inc.name}: ${money(t, cur)} tahsil edildi${nereye ? ' → ' + nereye : ''}${!tek && sonraki ? ' · sonraki ' + fmtShort(sonraki) : ''}`, () => {
    gelirTahsilatEtkiGeriAl(kayit);
    for (const k of Object.keys(inc)) delete inc[k];
    Object.assign(inc, once);
    touch(); toast('Tahsilat geri alındı', 'ok');
  });
}
function gelirTahsilatEtkiGeriAl(k) {
  const bag = k.bag || {};
  if (bag.nakitId) {
    const n = (D.nakitHarcamalar || []).find(z => z.id === bag.nakitId);
    if (n) { nakitGeriAl(n); D.nakitHarcamalar = D.nakitHarcamalar.filter(z => z.id !== n.id); }
  }
  const c = bag.kartId ? (D.cards || []).find(z => z.id === bag.kartId) : null;
  if (c && bag.kartOdemeId) kartKayitSil(c, bag.kartOdemeId);
  if (c && bag.kartYuklemeId) kartKayitSil(c, bag.kartYuklemeId);
  if (bag.birikimId && bag.birikimDelta) birikimOynat((D.savings || []).find(z => z.id === bag.birikimId), -bag.birikimDelta);
}
/* listeden bir tahsilatı geri al (tarihi geri almaz; yalnızca kaydı ve etkisini siler) */
function gelirTahsilatSil(inc, kid) {
  const k = (inc.tahsilatlar || []).find(z => z.id === kid);
  if (!k) return;
  gelirTahsilatEtkiGeriAl(k);
  inc.tahsilatlar = inc.tahsilatlar.filter(z => z.id !== kid);
  if (inc.tahsilEdildi && !inc.tahsilatlar.length) { inc.tahsilEdildi = false; inc.status = 'bekleyen'; }
}

async function editIncome(i) {
  const isNew = !i;
  const r = await modal({
    title: isNew ? 'Yeni Gelir Kaynağı' : 'Düzenle',
    fields: [
      { type: 'group', cols: 2, items: [
        { k: 'name', label: 'Kaynak', v: i?.name, ph: 'KYK bursu, X projesi…' },
        { k: 'type', label: 'Tür', type: 'select', v: i?.type || 'burs', opts: Object.entries(INC_TYPE).map(([k, x]) => [k, x[0] + ' ' + x[1]]) }
      ] },
      { type: 'group', cols: 3, items: [
        { k: 'amount', label: 'Tutar', type: 'money', sim: '', v: i?.amount, ph: '3.000' },
        { k: 'currency', label: 'Birim', type: 'select', v: i?.currency || 'TRY', opts: Object.entries(CUR_NAME).filter(([k]) => k !== 'GOLD').map(([k, n]) => [k, n]) },
        { k: 'frequency', label: 'Sıklık', type: 'select', v: i?.frequency || 'monthly', opts: Object.entries(FREQ) }
      ] },
      { type: 'group', cols: 2, items: [
        { k: 'nextDate', label: 'Bir sonraki ödeme', type: 'date', v: i?.nextDate },
        { k: 'status', label: 'Durum', type: 'select', v: i?.status || 'aktif', opts: [['aktif', 'Aktif — düzenli alıyorum'], ['bekleyen', 'Onaylandı, ödemesi gelecek'], ['basvuru', 'Başvuru yaptım, bekliyorum'], ['planlanan', 'Başvurmayı düşünüyorum'], ['bitti', 'Sona erdi / tahsil edildi']] }
      ] },
      { k: 'note', label: 'Not', type: 'textarea', v: i?.note, ph: 'Başvuru linki, şartlar, son başvuru tarihi…' }
    ],
    onSubmit: (v) => { if (!v.name) { toast('Kaynak adı gerekli', 'err'); return false; } }
  });
  if (!r) return;
  if (isNew) D.incomes.push({ id: uid(), ...r, createdAt: Date.now() });
  else Object.assign(i, r);
  touch(); toast(isNew ? 'Eklendi' : 'Güncellendi', 'ok');
}
