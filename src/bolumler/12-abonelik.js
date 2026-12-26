'use strict';
/* ============================================================
   ABONELİKLER
   ============================================================ */
const CYCLE = { monthly: 'Aylık', quarterly: '3 Aylık', yearly: 'Yıllık', weekly: 'Haftalık' };

async function editSub(s) {
  const isNew = !s;
  const r = await modal({
    title: isNew ? 'Yeni Abonelik' : 'Düzenle',
    fields: [
      { type: 'group', cols: 2, items: [
        { k: 'name', label: 'Servis', v: s?.name, ph: 'Netflix, hosting, domain…' },
        { k: 'category', label: 'Kategori', v: s?.category, ph: 'eğlence, iş, altyapı' }
      ] },
      { type: 'group', cols: 3, items: [
        { k: 'amount', label: 'Tutar', type: 'money', sim: '', v: s?.amount, ph: '149,99' },
        { k: 'currency', label: 'Birim', type: 'select', v: s?.currency || 'TRY', opts: Object.entries(CUR_NAME).filter(([k]) => k !== 'GOLD').map(([k, n]) => [k, n]) },
        { k: 'cycle', label: 'Periyot', type: 'select', v: s?.cycle || 'monthly', opts: Object.entries(CYCLE) }
      ] },
      { k: 'nextRenew', label: 'Sonraki yenileme tarihi', type: 'date', v: s?.nextRenew || toISO(today0()) },
      { k: 'hatirlat', label: 'Yenilemeden önce hatırlat (gün sayısı Ayarlar → Hatırlatmalar\'da)', type: 'checkbox', v: s ? s.hatirlat !== false : true },
      { k: 'kullanilmiyor', label: 'Bunu artık kullanmıyorum (iptal etmeyi düşünüyorum)', type: 'checkbox', v: !!s?.kullanilmiyor },
      { k: 'note', label: 'Not', type: 'textarea', v: s?.note, ph: 'Hangi kartla ödeniyor, iptal linki…' }
    ],
    onSubmit: (v) => { if (!v.name) { toast('Servis adı gerekli', 'err'); return false; } }
  });
  if (!r) return;
  if (isNew) D.subs.push({ id: uid(), ...r, active: true, createdAt: Date.now() });
  else Object.assign(s, r);
  touch(); toast(isNew ? 'Eklendi' : 'Güncellendi', 'ok');
}

/* Yenileme tarihi geçmişse abonelik kendiliğinden yenilenmiştir —
   tarihi bir sonraki döneme taşı. Gecikme değil, döngü. */
function abonelikleriIlerlet() {
  let degisti = false;
  for (const s of (D.subs || [])) {
    if (s.active === false || !s.nextRenew) continue;
    const yeni = advanceCycle(s.nextRenew, s.cycle);
    if (yeni !== s.nextRenew) { s.nextRenew = yeni; degisti = true; }
  }
  if (degisti) save();
  return degisti;
}

function monthlyOf(s) {
  const t = toTRY(Number(s.amount) || 0, s.currency || 'TRY');
  if (t == null) return 0;
  return s.cycle === 'yearly' ? t / 12 : s.cycle === 'quarterly' ? t / 3 : s.cycle === 'weekly' ? t * 4.33 : t;
}

function vAbonelik(v) {
  abonelikleriIlerlet();
  const list = (D.subs || []);
  const aktif = list.filter(s => s.active !== false);
  const monthly = aktif.reduce((a, s) => a + monthlyOf(s), 0);
  const byCat = {};
  aktif.forEach(s => { const c = s.category || 'diğer'; byCat[c] = (byCat[c] || 0) + monthlyOf(s); });
  const sorted = [...aktif].sort((a, b) => (daysTo(a.nextRenew) ?? 999) - (daysTo(b.nextRenew) ?? 999));
  const kullanilmayan = aktif.filter(s => s.kullanilmiyor);
  const tasarruf = kullanilmayan.reduce((a, s) => a + monthlyOf(s) * 12, 0);

  head('Abonelikler', aktif.length ? `${aktif.length} aktif · aylık ${money(monthly)} · yıllık ${money(monthly * 12)}` : 'Tekrarlayan ödemelerini takip et',
    `<button class="btn primary sm" id="add">+ Abonelik Ekle</button>`);

  v.innerHTML = `<div class="stack">
    <div class="grid g4">
      <div class="card stat red"><div class="lbl">Aylık Toplam</div><div class="val">${money(monthly)}</div><div class="hint">${aktif.length} aktif abonelik</div></div>
      <div class="card stat orange"><div class="lbl">Yıllık Yük</div><div class="val">${money(monthly * 12)}</div><div class="hint">bu hızla devam ederse</div></div>
      <div class="card stat"><div class="lbl">7 Gün İçinde Yenilenecek</div>
        <div class="val">${aktif.filter(s => { const n = daysTo(s.nextRenew); return n != null && n >= 0 && n <= 7; }).length}</div>
        <div class="hint">${(() => { const y = aktif.map(s => daysTo(s.nextRenew)).filter(n => n != null && n >= 0).sort((p, r) => p - r)[0];
          return y == null ? 'yenileme tarihi girilmemiş' : 'en yakını ' + relDays(y); })()}</div></div>
      <div class="card stat ${kullanilmayan.length ? 'orange' : 'green'}"><div class="lbl">Kullanmadıkların</div>
        <div class="val">${kullanilmayan.length ? money(tasarruf) : '0'}</div>
        <div class="hint">${kullanilmayan.length ? `${kullanilmayan.length} abonelik · iptal edersen yılda bu kadar kalır` : 'hepsini kullanıyorsun'}</div></div>
    </div>
    ${kullanilmayan.length ? `<div class="card ab-kullanma"><h3>Kullanmadığın abonelikler<span class="sp"></span><span class="muted" style="font-weight:450">yılda ${money(tasarruf)} · ayda ${money(tasarruf / 12)}</span></h3>
      ${kullanilmayan.map(s => `<div class="item"><div class="body"><div class="t">${esc(s.name)}<span class="tag orange">kullanmıyorum</span></div>
        <div class="m"><span>${s.nextRenew ? `${fmtShort(s.nextRenew)} yenilenecek · ${relDays(daysTo(s.nextRenew))}` : ''}</span><span>yılda ${money(monthlyOf(s) * 12)}</span></div></div>
        <button class="btn sm" data-uiptal="${s.id}">İptal ettim</button><button class="btn sm ghost" data-ukul="${s.id}">Kullanıyorum</button></div>`).join('')}
    </div>` : ''}

    ${Object.keys(byCat).length > 1 ? `<div class="card"><h3>Kategori Dağılımı</h3>
      ${Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([c, a]) => `
        <div style="margin-bottom:10px">
          <div class="flexr" style="justify-content:space-between;margin-bottom:5px;font-size:12.5px">
            <span>${esc(c)}</span><span class="num muted">${money(a)} /ay · %${fmtNum((a / monthly) * 100, 0)}</span></div>
          <div class="bar"><i style="width:${(a / monthly) * 100}%"></i></div></div>`).join('')}
    </div>` : ''}

    <div class="card"><h3>Abonelikler</h3>
      ${!sorted.length ? empty('↻', 'Abonelik eklemedin.<br>Netflix, Spotify, hosting, domain…') : sorted.map(s => {
        const n = daysTo(s.nextRenew);
        return `<div class="item">
          <div class="body">
            <div class="t">${esc(s.name)}<span class="tag">${CYCLE[s.cycle]}</span>${s.category ? `<span class="tag blue">${esc(s.category)}</span>` : ''}${s.kullanilmiyor ? '<span class="tag orange">kullanmıyorum</span>' : ''}${s.hatirlat === false ? '<span class="tag" title="Yenileme hatırlatması kapalı">🔕</span>' : ''}
              ${n != null && n >= 0 && n <= 3 ? `<span class="tag">${relDays(n)}</span>` : ''}</div>
            <div class="m">
              <span>${n != null ? `yenileme ${fmtShort(s.nextRenew)} · ${relDays(n)}` : 'yenileme tarihi girilmemiş'}</span>
              <span>aylık karşılığı ${money(monthlyOf(s))}</span>
              <span>yılda <b class="hl">${money(monthlyOf(s) * 12)}</b></span>
            </div>
            ${s.note ? `<div class="note">${esc(s.note)}</div>` : ''}
          </div>
          <div style="text-align:right"><div class="num" style="font-size:17px;font-weight:600">${money(Number(s.amount) || 0, s.currency)}</div></div>
          <div class="acts" style="margin-left:8px">
            <button class="btn sm ghost" data-ukul="${s.id}" title="${s.kullanilmiyor ? 'Kullanıyorum' : 'Kullanmıyorum olarak işaretle'}">${s.kullanilmiyor ? 'Kullanıyorum' : 'Kullanmıyorum'}</button>
            <button class="btn sm ghost" data-uiptal="${s.id}">İptal ettim</button>
            <button class="btn sm ghost" data-uedit="${s.id}">Düzenle</button>
            <button class="btn sm ghost" data-udel="${s.id}" style="color:#ff8d85">Sil</button></div>
        </div>`;
      }).join('')}
    </div>
    ${list.filter(s => s.active === false).length ? `<div class="card" style="opacity:.6"><h3>İptal Edilenler</h3>
      ${list.filter(s => s.active === false).map(s => `<div class="item"><div class="body"><div class="t">${esc(s.name)}</div>
        <div class="m"><span>${s.iptalAt ? fmtShort(toISO(new Date(s.iptalAt))) + ' iptal edildi · ' : ''}yılda ${money(monthlyOf(s) * 12)} tasarruf</span></div></div>
        <button class="btn sm ghost" data-ugeri="${s.id}">Geri al</button>
        <button class="btn sm ghost" data-udel="${s.id}" style="color:#ff8d85">Sil</button></div>`).join('')}</div>` : ''}
  </div>`;

  $('#add').onclick = () => editSub();
  $$('[data-uedit]', v).forEach(el => el.onclick = () => editSub(D.subs.find(x => x.id === el.dataset.uedit)));
  $$('[data-ukul]', v).forEach(el => el.onclick = () => { const s = D.subs.find(x => x.id === el.dataset.ukul); if (!s) return; s.kullanilmiyor = !s.kullanilmiyor; touch(); });
  $$('[data-uiptal]', v).forEach(el => el.onclick = () => {
    const s = D.subs.find(x => x.id === el.dataset.uiptal); if (!s) return;
    s.active = false; s.iptalAt = Date.now(); touch();
    toastGeriAl(`${s.name} iptal edildi · yılda ${money(monthlyOf(s) * 12)} tasarruf`, () => { s.active = true; delete s.iptalAt; touch(); });
  });
  $$('[data-ugeri]', v).forEach(el => el.onclick = () => { const s = D.subs.find(x => x.id === el.dataset.ugeri); if (!s) return; s.active = true; delete s.iptalAt; touch(); });
  $$('[data-udel]', v).forEach(el => el.onclick = async () => {
    const s = D.subs.find(x => x.id === el.dataset.udel);
    if (await confirmDel(`"${s.name}" aboneliği silinecek.`)) { D.subs = D.subs.filter(x => x.id !== s.id); touch(); toast('Silindi'); }
  });
}
