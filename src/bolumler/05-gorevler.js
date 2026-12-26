'use strict';
/* ============================================================
   GÖREVLER
   ============================================================ */
const PRIO = { kritik: ['red', 'Kritik'], yuksek: ['orange', 'Yüksek'], normal: ['blue', 'Normal'], dusuk: ['', 'Düşük'] };

/* ---- kategori: görev oluştururken serbestçe yazılır ("İş", "Günlük yaşam"…).
   Büyük/küçük harf ve boşluk farkı aynı kategori sayılır. Eski "etiket" alanı kategori olarak okunur. */
function gorevKategori(t) {
  const k = String((t.kategori !== undefined ? t.kategori : t.tag) || '').trim().replace(/\s+/g, ' ');
  return k.toLocaleLowerCase('tr-TR') === 'bir ara' ? '' : k;     // "Bir ara" = kategorisiz grup
}
const katAnahtar = (k) => String(k || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('tr-TR');
/* Kullanılan kategoriler — en çok görevi olan önce; yazım en son kullanılanınki */
function gorevKategorileri() {
  const m = new Map();
  for (const t of (D.tasks || [])) {
    const k = gorevKategori(t);
    if (!k) continue;
    const a = katAnahtar(k);
    const o = m.get(a) || { ad: k, adet: 0, son: 0 };
    o.adet++;
    if ((t.createdAt || 0) >= o.son) { o.son = t.createdAt || 0; o.ad = k; }
    m.set(a, o);
  }
  return [...m.entries()].map(([anahtar, o]) => ({ anahtar, ...o })).sort((a, b) => b.adet - a.adet || a.ad.localeCompare(b.ad, 'tr'));
}

/* ============================================================
   ALT GÖREVLER — isteğe bağlı
   t.alt    = [{ id, title, done, doneAt }]   boşsa görev eskisi gibi çalışır
   t.altOto = alt görevlerin hepsi bitince ana görev otomatik biter (varsayılan açık)
   Kurallar:
     ana görev biterse → bütün alt görevler biter (önceki durum saklanır)
     ana görev geri alınırsa → alt görevler önceki durumuna döner
     bir alt görev geri alınırsa / yeni alt görev eklenirse → ana görev yeniden açılır
   ============================================================ */
function altListe(t) { return Array.isArray(t && t.alt) ? t.alt : []; }
function altOzet(t) {
  const l = altListe(t), biten = l.filter(a => a.done).length;
  return { adet: l.length, biten, yuzde: l.length ? (biten / l.length) * 100 : 0 };
}

/* tekrar eden görev bitince bir sonrakini oluştur — alt görevler sıfırdan */
function gorevTekrarla(t) {
  if (!t.repeat || t.repeat === 'none' || !t.due) return;
  const nd = parseD(t.due);
  if (t.repeat === 'daily') nd.setDate(nd.getDate() + 1);
  else if (t.repeat === 'weekly') nd.setDate(nd.getDate() + 7);
  else if (t.repeat === 'monthly') nd.setMonth(nd.getMonth() + 1);
  else if (t.repeat === 'yearly') nd.setFullYear(nd.getFullYear() + 1);
  const yeni = { ...t, id: uid(), done: false, doneAt: null, due: toISO(nd), createdAt: Date.now(),
    alt: altListe(t).map(a => ({ id: uid(), title: a.title, done: false, doneAt: null })) };
  delete yeni.altOnceki;
  D.tasks.push(yeni);
  SON_TEKRAR_MESAJ = 'sıradaki ' + fmtShort(toISO(nd)) + ' için oluşturuldu';
}
let SON_TEKRAR_MESAJ = '';

function gorevBitir(t) {
  const l = altListe(t);
  if (l.length) {
    t.altOnceki = l.filter(a => a.done).map(a => a.id);
    l.forEach(a => { if (!a.done) { a.done = true; a.doneAt = Date.now(); } });
  }
  t.done = true; t.doneAt = Date.now();
  gorevTekrarla(t);
}
function gorevGeriAc(t) {
  t.done = false; t.doneAt = null;
  const l = altListe(t);
  if (l.length) {
    const once = Array.isArray(t.altOnceki) ? new Set(t.altOnceki) : null;
    if (once && once.size < l.length) {
      l.forEach(a => { if (!once.has(a.id)) { a.done = false; a.doneAt = null; } });
    } else if (t.altOto !== false && l.every(a => a.done)) {
      /* hepsi zaten bitmişti — en son biten alt görev açılır, yoksa görev hemen yine biterdi */
      const son = l.slice().sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0))[0];
      if (son) { son.done = false; son.doneAt = null; }
    }
  }
  delete t.altOnceki;
}
/* alt görev listesi değiştikten sonra ana görevi tutarlı hale getirir; mesaj döner */
function altTutarla(t) {
  const o = altOzet(t);
  if (!o.adet) return '';
  if (t.done && o.biten < o.adet) { t.done = false; t.doneAt = null; delete t.altOnceki; return `"${t.title}" yeniden açıldı`; }
  if (!t.done && o.biten === o.adet && t.altOto !== false) {
    t.altOnceki = altListe(t).map(a => a.id);
    t.done = true; t.doneAt = Date.now();
    gorevTekrarla(t);
    return `Bütün alt görevler bitti — "${t.title}" tamamlandı ✓`;
  }
  return '';
}

/* Görevin tamamlanması / geri açılması geri alınabilir: işlemden önceki hâli
   saklanır, tekrar eden görevin yeni kopyası da geri alınca silinir. */
function gorevIslemGeriAlinir(t, islem, mesaj) {
  const once = JSON.parse(JSON.stringify(t));
  SON_TEKRAR_MESAJ = '';
  const onceIdler = new Set((D.tasks || []).map(x => x.id));
  const sonuc = islem();
  const yeniIdler = (D.tasks || []).filter(x => !onceIdler.has(x.id)).map(x => x.id);
  const m = typeof mesaj === 'function' ? mesaj(sonuc) : mesaj;
  if (!m) return sonuc;
  toastGeriAl(m, () => {
    D.tasks = (D.tasks || []).filter(x => !yeniIdler.includes(x.id));
    const i = D.tasks.findIndex(x => x.id === once.id);
    if (i >= 0) D.tasks[i] = once; else D.tasks.push(once);
    gorevYerindeCiz();
    toast(`"${once.title}" eski hâline döndü`, 'ok');
  });
  return sonuc;
}

function altHTML(t) {
  const l = altListe(t);
  const acik = l.length ? !(UI.altKapali || {})[t.id] && !(t.done && !(UI.altAcik || {})[t.id]) : !!(UI.altAcik || {})[t.id];
  if (!acik) return '';
  return `<div class="alt">
    ${l.map(a => `<div class="alt-satir ${a.done ? 'bitti' : ''}">
      <button type="button" class="alt-kutu ${a.done ? 'on' : ''}" data-altcheck="${t.id}|${a.id}"
        role="checkbox" aria-checked="${a.done ? 'true' : 'false'}" title="${a.done ? 'Bitmedi olarak işaretle' : 'Bitti olarak işaretle'}">
        <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.4 6.3l2.3 2.3 4.9-5"/></svg></button>
      <span class="alt-ad" data-altcheck="${t.id}|${a.id}" title="Tıkla: tik at / kaldır">${esc(a.title)}</span>
      <button type="button" class="alt-ufak" data-altad="${t.id}|${a.id}" title="Adını değiştir">✎</button>
      <button type="button" class="alt-ufak alt-sil" data-altsil="${t.id}|${a.id}" title="Alt görevi sil">×</button>
    </div>`).join('')}
    ${t.done ? '' : `<div class="alt-yeni"><span class="alt-arti">+</span><input type="text" data-altyeni="${t.id}" placeholder="Alt görev ekle — Enter" autocomplete="off"></div>`}
  </div>`;
}

function altSayac(t) {
  const o = altOzet(t);
  if (!o.adet) return '';
  const kapali = (UI.altKapali || {})[t.id] || (t.done && !(UI.altAcik || {})[t.id]);
  return `<span class="alt-sayac ${o.biten === o.adet ? 'pos' : ''}" data-altkat="${t.id}" title="${kapali ? 'Alt görevleri göster' : 'Alt görevleri gizle'}">
    ${kapali ? '▸' : '▾'} ${o.biten}/${o.adet} alt görev<span class="alt-cubuk"><i style="width:${o.yuzde}%"></i></span></span>`;
}

/* alt görev işlemlerinde ekran başa kaymasın, yazma kutusu odakta kalsın */
function gorevYerindeCiz(odakId) {
  const v = $('#view'), st = v ? v.scrollTop : 0;
  save(); render();
  const v2 = $('#view'); if (v2) v2.scrollTop = st;
  if (odakId) { const inp = document.querySelector(`[data-altyeni="${odakId}"]`); if (inp) inp.focus(); }
}

function wireAltGorevler(root) {
  const bul = (deger) => {
    const [tid, aid] = String(deger).split('|');
    const t = (D.tasks || []).find(x => x.id === tid);
    return { t, a: t && altListe(t).find(x => x.id === aid) };
  };
  $$('[data-altcheck]', root).forEach(el => el.onclick = () => {
    const { t, a } = bul(el.dataset.altcheck); if (!a) return;
    const anaOnce = !!t.done;
    gorevIslemGeriAlinir(t, () => { a.done = !a.done; a.doneAt = a.done ? Date.now() : null; return altTutarla(t); }, (m) => {
      const ek = SON_TEKRAR_MESAJ ? ` · ${SON_TEKRAR_MESAJ}` : '';
      return (!anaOnce && t.done) ? m + ek : '';        // yalnızca ana görev kendiliğinden bittiyse
    });
    gorevYerindeCiz();
    if (anaOnce && !t.done) toast(`"${t.title}" yeniden açıldı`, 'ok');
  });
  $$('[data-altsil]', root).forEach(el => el.onclick = () => {
    const { t, a } = bul(el.dataset.altsil); if (!a) return;
    t.alt = altListe(t).filter(x => x.id !== a.id);
    const m = altTutarla(t);
    gorevYerindeCiz();
    toast(m || `"${a.title}" silindi`, 'ok');
  });
  $$('[data-altad]', root).forEach(el => el.onclick = async () => {
    const { t, a } = bul(el.dataset.altad); if (!a) return;
    const r = await modal({ title: 'Alt görev', desc: esc(t.title), submit: 'Kaydet',
      fields: [{ k: 'title', label: 'Alt görev', v: a.title }],
      onSubmit: (v) => { if (!v.title) { toast('Boş olamaz', 'err'); return false; } } });
    if (!r) return;
    a.title = r.title; gorevYerindeCiz();
  });
  $$('[data-altyeni]', root).forEach(el => el.onkeydown = (e) => {
    if (e.key === 'Escape') { el.value = ''; el.blur(); return; }
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    const t = (D.tasks || []).find(x => x.id === el.dataset.altyeni); if (!t) return;
    const ad = el.value.trim().replace(/\s+/g, ' ');
    if (!ad) return;
    t.alt = altListe(t).concat({ id: uid(), title: ad, done: false, doneAt: null });
    if (t.altOto === undefined) t.altOto = true;
    UI.altKapali = UI.altKapali || {}; delete UI.altKapali[t.id];
    const m = altTutarla(t);
    gorevYerindeCiz(t.id);
    if (m) toast(m, 'ok');
  });
  $$('[data-altkat]', root).forEach(el => el.onclick = () => {
    const t = (D.tasks || []).find(x => x.id === el.dataset.altkat); if (!t) return;
    UI.altKapali = UI.altKapali || {}; UI.altAcik = UI.altAcik || {};
    const kapali = UI.altKapali[t.id] || (t.done && !UI.altAcik[t.id]);
    if (kapali) { delete UI.altKapali[t.id]; UI.altAcik[t.id] = true; }
    else { UI.altKapali[t.id] = true; delete UI.altAcik[t.id]; }
    gorevYerindeCiz();
  });
  $$('[data-altac]', root).forEach(el => el.onclick = () => {
    const t = (D.tasks || []).find(x => x.id === el.dataset.altac); if (!t) return;
    UI.altAcik = UI.altAcik || {}; UI.altKapali = UI.altKapali || {};
    UI.altAcik[t.id] = true; delete UI.altKapali[t.id];
    if (t.done) { toast('Bitmiş göreve alt görev eklemek için önce geri al', ''); }
    gorevYerindeCiz(t.done ? null : t.id);
  });
}

/* düzenleme penceresindeki metinden alt görev listesi — aynı adlı olanların durumu korunur */
function altMetindenListe(t, metin) {
  const eski = altListe(t).slice();
  return String(metin || '').split('\n')
    .map(s => s.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, '').replace(/\s+/g, ' ').trim()).filter(Boolean)
    .map(ad => {
      const i = eski.findIndex(a => a.title.toLocaleLowerCase('tr-TR') === ad.toLocaleLowerCase('tr-TR'));
      if (i >= 0) { const a = eski.splice(i, 1)[0]; return { ...a, title: ad }; }
      return { id: uid(), title: ad, done: false, doneAt: null };
    });
}

function taskRow(t, forceOverdue, secenek = {}) {
  const n = daysTo(t.due);
  const od = !t.done && t.due && n < 0;
  const cls = t.done ? 'done' : t.priority === 'kritik' ? 'crit' : t.priority === 'yuksek' ? 'high' : (od || forceOverdue) ? 'overdue' : '';
  const p = PRIO[t.priority] || PRIO.normal;
  const kat = gorevKategori(t);
  return `<div class="item gorev ${cls}" data-task="${t.id}">
    <button class="check ${t.done ? 'on' : ''}" data-toggle="${t.id}">${t.done ? '✓' : ''}</button>
    <div class="body">
      <div class="t">${esc(t.title)}
        ${t.priority && t.priority !== 'normal' ? `<span class="tag ${p[0]}">${p[1]}</span>` : ''}
        ${kat && !secenek.kategoriGizle ? `<span class="tag">${esc(kat)}</span>` : ''}
        ${t.repeat && t.repeat !== 'none' ? `<span class="tag" title="Tekrar eden görev">↻ ${{ daily: 'her gün', weekly: 'her hafta', monthly: 'her ay', yearly: 'her yıl' }[t.repeat] || ''}</span>` : ''}</div>
      <div class="m">
        ${t.due ? `<span class="${od ? 'neg' : ''}">${fmtDate(t.due, { day: 'numeric', month: 'short' })}${t.time ? ' ' + esc(t.time) : ''} · ${relDays(n)}</span>` : '<span class="tag">bir ara</span>'}
        ${t.done && t.doneAt ? `<span class="pos">✓ ${ago(t.doneAt)} tamamlandı</span>` : ''}
        ${altSayac(t)}
      </div>
      ${t.note ? `<div class="note">${esc(t.note)}</div>` : ''}
      ${altHTML(t)}
    </div>
    <div class="acts">
      ${altListe(t).length || t.done ? '' : `<button class="btn sm ghost" data-altac="${t.id}" title="Bu göreve alt görev ekle">+ Alt görev</button>`}
      <button class="btn sm ghost" data-gkat="${t.id}" title="Kategorisini değiştir">Kategori</button>
      <button class="btn sm ghost" data-note="${t.id}" title="Not ekle/düzenle">✎</button>
      <button class="btn sm ghost" data-edit="${t.id}">Düzenle</button>
      <button class="btn sm ghost" data-del="${t.id}" style="color:#ff8d85">Sil</button>
    </div>
  </div>`;
}

function wireTaskRows(root) {
  $$('[data-toggle]', root).forEach(el => el.onclick = () => {
    const t = D.tasks.find(x => x.id === el.dataset.toggle); if (!t) return;
    const o = altOzet(t);
    gorevIslemGeriAlinir(t, () => { if (t.done) gorevGeriAc(t); else gorevBitir(t); }, () => {
      const ek = SON_TEKRAR_MESAJ ? ` · ${SON_TEKRAR_MESAJ}` : '';
      if (!t.done) return `"${t.title}" yeniden açıldı`;
      return `"${t.title}" tamamlandı` + (o.adet && o.biten < o.adet ? ` · ${o.adet - o.biten} alt görev de bitti` : '') + ek;
    });
    gorevYerindeCiz();
  });
  wireAltGorevler(root);
  $$('[data-edit]', root).forEach(el => el.onclick = () => editTask(D.tasks.find(x => x.id === el.dataset.edit)));
  $$('[data-gkat]', root).forEach(el => el.onclick = async () => {
    const t = D.tasks.find(x => x.id === el.dataset.gkat); if (!t) return;
    const r = await modal({ title: 'Kategori', desc: esc(t.title), submit: 'Taşı',
      fields: [{ k: 'kategori', label: 'Kategori — istediğini yaz, boş = Bir ara', v: gorevKategori(t), ph: 'İş, Günlük yaşam…', oneriler: gorevKategorileri().map(k => k.ad) }] });
    if (!r) return;
    let kat = String(r.kategori || '').trim().replace(/\s+/g, ' ');
    const var0 = gorevKategorileri().find(k => k.anahtar === katAnahtar(kat));
    if (var0) kat = var0.ad;
    t.kategori = kat;
    if (kat && D.settings.gorevKapali) delete D.settings.gorevKapali[katAnahtar(kat)];
    touch(); toast(`→ ${kat || 'Bir ara'}`, 'ok');
  });
  $$('[data-note]', root).forEach(el => el.onclick = async () => {
    const t = D.tasks.find(x => x.id === el.dataset.note); if (!t) return;
    const r = await modal({ title: 'Not', desc: esc(t.title), fields: [{ k: 'note', label: 'Notun', type: 'textarea', v: t.note, ph: 'Aklında kalanlar…' }] });
    if (r) { t.note = r.note; touch(); }
  });
  $$('[data-del]', root).forEach(el => el.onclick = async () => {
    const t = D.tasks.find(x => x.id === el.dataset.del); if (!t) return;
    if (await confirmDel(`"${t.title}" görevi silinecek.`)) { D.tasks = D.tasks.filter(x => x.id !== t.id); touch(); toast('Görev silindi'); }
  });
}

/* görev/etkinlik süresi (dakika) — 7 gün · saat saat görünümünde bloğun boyu */
const SURE_SECENEK = [[15, '15 dk'], [30, '30 dk'], [45, '45 dk'], [60, '1 saat'], [90, '1,5 saat'], [120, '2 saat'], [180, '3 saat'], [240, '4 saat'], [480, '8 saat']].map(([d, a]) => [String(d), a]);

async function editTask(t, hazirKategori, hazir = {}) {
  const isNew = !t;
  const kat0 = t ? gorevKategori(t) : (hazirKategori != null ? hazirKategori : (UI.sonGorevKategori || ''));
  const oneriler = gorevKategorileri().map(k => k.ad);
  const r = await modal({
    title: isNew ? 'Yeni Görev' : 'Görevi Düzenle',
    fields: [
      { k: 'title', label: 'Görev', v: t?.title, ph: 'Ne yapılacak?' },
      { k: 'kategori', label: 'Kategori — istediğini yaz', v: kat0, ph: 'İş, Günlük yaşam, Okul, Ev…', oneriler },
      { type: 'group', cols: 3, items: [
        { k: 'due', label: 'Tarih (boş = bir ara)', type: 'date', v: t?.due || hazir.due || '' },
        { k: 'time', label: 'Saat (boş = gün içinde)', type: 'time', v: t?.time || hazir.time || '' },
        { k: 'sure', label: 'Süre', type: 'select', v: String(t?.sure || hazir.sure || 60), opts: SURE_SECENEK }
      ] },
      { type: 'group', cols: 2, items: [
        { k: 'priority', label: 'Öncelik', type: 'select', v: t?.priority || 'normal', opts: [['kritik', 'Kritik'], ['yuksek', 'Yüksek'], ['normal', 'Normal'], ['dusuk', 'Düşük']] },
        { k: 'repeat', label: 'Tekrar', type: 'select', v: t?.repeat || 'none', opts: [['none', 'Tekrar yok'], ['daily', 'Her gün'], ['weekly', 'Her hafta'], ['monthly', 'Her ay'], ['yearly', 'Her yıl']] }
      ] },
      { k: 'note', label: 'Not', type: 'textarea', v: t?.note, ph: 'İstersen detay ekle…' },
      { k: 'altMetin', label: 'Alt görevler — isteğe bağlı, her satıra bir tane', type: 'textarea',
        v: altListe(t).map(a => a.title).join('\n'), ph: 'Malzemeleri al\nTaslağı hazırla\nGönder' },
      { k: 'altOto', label: 'Alt görevlerin hepsi bitince görevi otomatik tamamla', type: 'checkbox', v: t ? t.altOto !== false : true }
    ],
    onSubmit: (v) => { if (!v.title) { toast('Görev adı boş olamaz', 'err'); return false; } }
  });
  if (!r) return;
  // aynı kategori farklı yazılırsa (iş / İş) mevcut yazım kullanılır
  let kat = String(r.kategori || '').trim().replace(/\s+/g, ' ');
  const var0 = gorevKategorileri().find(k => k.anahtar === katAnahtar(kat));
  if (var0) kat = var0.ad;
  const { altMetin, ...gerisi } = r;
  const kayit = { ...gerisi, kategori: kat, alt: altMetindenListe(t, altMetin), time: r.time || '', sure: Number(r.sure) || 60 };
  let hedef = t;
  if (isNew) { hedef = { id: uid(), ...kayit, done: false, createdAt: Date.now() }; D.tasks.push(hedef); }
  else Object.assign(t, kayit);
  const altMesaj = isNew ? '' : altTutarla(hedef);
  if (altMesaj) setTimeout(() => toast(altMesaj, 'ok'), 250);
  UI.sonGorevKategori = kat;
  // eklenen görevin kategorisi küçültülmüşse aç ki görünsün
  if (kat && D.settings.gorevKapali) delete D.settings.gorevKapali[katAnahtar(kat)];
  touch(); toast((isNew ? 'Görev eklendi' : 'Görev güncellendi') + (kat ? ` · ${kat}` : ''), 'ok');
}

async function kategoriYenidenAdlandir(anahtar, eskiAd) {
  const r = await modal({ title: 'Kategoriyi yeniden adlandır', desc: `"${esc(eskiAd)}" kategorisindeki bütün görevler yeni ada taşınır. Var olan bir kategorinin adını yazarsan ikisi birleşir.`,
    fields: [{ k: 'ad', label: 'Yeni ad', v: eskiAd }], submit: 'Kaydet' });
  if (!r) return;
  const yeni = String(r.ad || '').trim().replace(/\s+/g, ' ');
  const hedef = gorevKategorileri().find(k => k.anahtar === katAnahtar(yeni) && k.anahtar !== anahtar);
  const ad = hedef ? hedef.ad : yeni;
  for (const t of (D.tasks || [])) if (katAnahtar(gorevKategori(t)) === anahtar) t.kategori = ad;
  const kapali = D.settings.gorevKapali || {};
  if (kapali[anahtar]) { delete kapali[anahtar]; if (ad) kapali[katAnahtar(ad)] = true; }
  touch(); toast(ad ? `Kategori: ${ad}` : 'Kategori kaldırıldı', 'ok');
}

function vGorevler(v) {
  const all = D.tasks || [];
  const t0 = today0();
  const q = UI.q.toLocaleLowerCase('tr-TR');
  let list = all.filter(x => !q || (x.title + ' ' + (x.note || '') + ' ' + gorevKategori(x) + ' ' + altListe(x).map(a => a.title).join(' ')).toLocaleLowerCase('tr-TR').includes(q));
  if (UI.taskFilter === 'acik') list = list.filter(x => !x.done);
  else if (UI.taskFilter === 'bugun') list = list.filter(x => !x.done && x.due && toISO(parseD(x.due)) === toISO(t0));
  else if (UI.taskFilter === 'geciken') list = list.filter(x => !x.done && x.due && parseD(x.due) < t0);
  else if (UI.taskFilter === 'biten') list = list.filter(x => x.done);
  else if (UI.taskFilter === 'tarihsiz') list = list.filter(x => !x.done && !x.due);

  const sira = ['kritik', 'yuksek', 'normal', 'dusuk'];
  list.sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    const pa = sira.indexOf(a.priority || 'normal'), pb = sira.indexOf(b.priority || 'normal');
    if (!a.due && !b.due) return pa - pb;
    if (!a.due) return 1; if (!b.due) return -1;
    if (a.due !== b.due) return a.due.localeCompare(b.due);
    return pa - pb;
  });

  /* kategorilere ayır — sıra: alfabetik, kategorisizler en sonda */
  const gruplar = new Map();
  for (const t of list) {
    const ad = gorevKategori(t), a = katAnahtar(ad);
    if (!gruplar.has(a)) gruplar.set(a, { anahtar: a, ad: ad || 'Bir ara', liste: [] });
    gruplar.get(a).liste.push(t);
  }
  // her grubun görünen adı, o kategorinin en güncel yazımı olsun
  for (const k of gorevKategorileri()) if (gruplar.has(k.anahtar)) gruplar.get(k.anahtar).ad = k.ad;
  const grupListe = [...gruplar.values()].sort((a, b) => (!a.anahtar) - (!b.anahtar) || a.ad.localeCompare(b.ad, 'tr'));
  const kapali = D.settings.gorevKapali || {};
  const ANAHTAR_YOK = '__kategorisiz';
  const kapaliMi = (g) => !!kapali[g.anahtar || ANAHTAR_YOK];

  const done = all.filter(x => x.done).length;
  const tarihsizSayi = all.filter(t => !t.done && !t.due).length;
  const katSayi = gorevKategorileri().length;
  head('Görevler', `${all.length - done} açık${tarihsizSayi ? ` · ${tarihsizSayi} tanesi tarihsiz` : ''} · ${done} tamamlandı${katSayi ? ` · ${katSayi} kategori` : ''}`,
    `<div class="search"><input id="q" placeholder="Ara…" value="${esc(UI.q)}"></div><button class="btn primary sm" id="add">+ Yeni Görev</button>`);

  const grupHTML = (g) => {
    const kpl = kapaliMi(g);
    const acik = g.liste.filter(t => !t.done);
    const geciken = acik.filter(t => t.due && daysTo(t.due) < 0).length;
    const bugun = acik.filter(t => t.due && daysTo(t.due) === 0).length;
    const siradaki = acik.find(t => t.due) || acik[0];
    const tarihli = g.liste.filter(t => t.due || t.done), tarihsiz = g.liste.filter(t => !t.due && !t.done);
    const govde = UI.taskFilter === 'acik' && tarihli.length && tarihsiz.length
      ? `${tarihli.map(t => taskRow(t, false, { kategoriGizle: true })).join('')}
         <div class="gk-ara">Tarihsiz · ${tarihsiz.length}</div>${tarihsiz.map(t => taskRow(t, false, { kategoriGizle: true })).join('')}`
      : g.liste.map(t => taskRow(t, false, { kategoriGizle: true })).join('');
    return `<div class="card gk ${kpl ? 'kapali' : ''}" data-gk="${esc(g.anahtar || ANAHTAR_YOK)}">
      <div class="gk-bas" data-gkac="${esc(g.anahtar || ANAHTAR_YOK)}" title="${kpl ? 'Aç' : 'Küçült'}">
        <span class="gk-ok">${kpl ? '▸' : '▾'}</span>
        <span class="gk-ad">${esc(g.ad)}</span>
        <span class="kd-say">${g.liste.length}</span>
        ${geciken ? `<span class="tag red">${geciken} geciken</span>` : ''}
        ${bugun ? `<span class="tag orange">${bugun} bugün</span>` : ''}
        ${kpl && siradaki ? `<span class="gk-ozet">sıradaki: ${esc(siradaki.title)}${siradaki.due ? ` · ${relDays(daysTo(siradaki.due))}` : ''}</span>` : ''}
        <span class="sp"></span>
        <span class="gk-eylem">
          ${g.anahtar ? `<button class="btn sm ghost" data-gkad="${esc(g.anahtar)}" title="Kategoriyi yeniden adlandır">✎</button>` : ''}
          <button class="btn sm ghost" data-gkekle="${esc(g.anahtar ? g.ad : '')}" title="Bu kategoriye görev ekle">+ Görev</button>
        </span>
      </div>
      ${kpl ? '' : `<div class="gk-govde">${govde}</div>`}
    </div>`;
  };

  const hepsiKapali = grupListe.length > 0 && grupListe.every(kapaliMi);
  v.innerHTML = `<div class="stack">
    <div class="flexr wrap">
      <div class="seg" id="filt">
        ${[['acik', 'Açık'], ['bugun', 'Bugün'], ['geciken', 'Geciken'], ['tarihsiz', 'Bir ara'], ['biten', 'Tamamlanan'], ['hepsi', 'Hepsi']]
          .map(o => `<button data-f="${o[0]}" class="${UI.taskFilter === o[0] ? 'on' : ''}">${o[1]}</button>`).join('')}
      </div>
      <div class="sp" style="flex:1"></div>
      ${grupListe.length > 1 ? `<button class="btn sm ghost" id="gkHepsi">${hepsiKapali ? '▾ Hepsini aç' : '▸ Hepsini küçült'}</button>` : ''}
      ${done ? `<button class="btn sm ghost" id="clearDone">Tamamlananları temizle (${done})</button>` : ''}
    </div>
    ${!list.length ? `<div class="card">${empty('✓', q ? 'Aramanla eşleşen görev yok.' : 'Bu listede görev yok.')}</div>` : grupListe.map(grupHTML).join('')}
  </div>`;

  wireTaskRows(v);
  $('#add').onclick = () => editTask();
  wireSearch('q', 'q');
  $$('#filt button').forEach(el => el.onclick = () => { UI.taskFilter = el.dataset.f; render(); });
  $$('[data-gkac]', v).forEach(el => el.onclick = (e) => {
    if (e.target.closest('.gk-eylem')) return;
    const k = el.dataset.gkac;
    D.settings.gorevKapali = D.settings.gorevKapali || {};
    if (D.settings.gorevKapali[k]) delete D.settings.gorevKapali[k]; else D.settings.gorevKapali[k] = true;
    touch();
  });
  const gh = $('#gkHepsi');
  if (gh) gh.onclick = () => {
    D.settings.gorevKapali = D.settings.gorevKapali || {};
    grupListe.forEach(g => { const k = g.anahtar || ANAHTAR_YOK; if (hepsiKapali) delete D.settings.gorevKapali[k]; else D.settings.gorevKapali[k] = true; });
    touch();
  };
  $$('[data-gkekle]', v).forEach(el => el.onclick = () => editTask(null, el.dataset.gkekle));
  $$('[data-gkad]', v).forEach(el => el.onclick = () => {
    const g = grupListe.find(z => z.anahtar === el.dataset.gkad);
    if (g) kategoriYenidenAdlandir(g.anahtar, g.ad);
  });
  const cd = $('#clearDone');
  if (cd) cd.onclick = async () => { if (await confirmDel(`${done} tamamlanmış görev silinecek.`)) { D.tasks = D.tasks.filter(x => !x.done); touch(); toast('Temizlendi', 'ok'); } };
}

/* ============================================================
   ÖNEMLİ GÜNLER
   ============================================================ */
const EV_TYPE = { dogumgunu: ['🎂', 'Doğum günü'], toplanti: ['📍', 'Toplantı'], tatil: ['🏖', 'Tatil'], odeme: ['💳', 'Ödeme'], yildonumu: ['🎉', 'Yıldönümü'], diger: ['◆', 'Diğer'] };
const EV_PRIO = { kritik: ['red', 'Kritik', '#ff453a'], yuksek: ['orange', 'Yüksek', '#ff9f0a'], normal: ['blue', 'Normal', '#0a84ff'], dusuk: ['', 'Düşük', 'rgba(255,255,255,.3)'] };

/* Tekrar etmeyen, tarihi geçmiş ve "tamamlandı" işaretlenmemiş etkinlik */
function etkinlikGecikti(e) { return !e.repeatYearly && !e.done && e.date && daysTo(e.date) < 0; }

function eventRow(e) {
  const p = EV_PRIO[e.priority] || EV_PRIO.normal;
  const gecikti = etkinlikGecikti(e);
  const ty = EV_TYPE[e.type] || EV_TYPE.diger;
  const n = e._d ?? daysTo(nextOccurrence(e.date, e.repeatYearly));
  const soon = n !== null && n >= 0 && n <= 3 && !e.done;
  const cls = e.done ? 'done' : gecikti ? 'overdue' : e.priority === 'kritik' ? 'crit' : e.priority === 'yuksek' ? 'high' : '';
  let age = '';
  if (e.type === 'dogumgunu' && e.repeatYearly) {
    const b = parseD(e.date); const nx = parseD(nextOccurrence(e.date, true));
    if (b && nx) { const y = nx.getFullYear() - b.getFullYear(); if (y > 0 && y < 130) age = `${y}. yaşı`; }
  }
  return `<div class="item ${cls}" data-ev="${e.id}" style="position:relative">
    <span class="dot" style="background:${p[2]};left:-20px"></span>
    <div style="font-size:16px;width:22px;text-align:center;flex:0 0 22px">${ty[0]}</div>
    <div class="body">
      <div class="t">${esc(e.title)}
        ${e.priority && e.priority !== 'normal' ? `<span class="tag ${p[0]}">${p[1]}</span>` : ''}
        ${soon ? `<span class="tag ${n === 0 ? 'red' : 'yellow'}">${relDays(n)}</span>` : ''}
        ${gecikti ? `<span class="tag red">zamanı geçti · ${Math.abs(n)} gün</span>` : ''}
        ${e.done ? '<span class="tag green">✓ tamamlandı</span>' : ''}
        ${e.repeatYearly ? '<span class="tag">yıllık</span>' : ''}</div>
      <div class="m">
        <span>${fmtDate(nextOccurrence(e.date, e.repeatYearly), { weekday: 'short', day: 'numeric', month: 'long' })}${e.time ? ' · ' + e.time : ''}</span>
        ${!soon && !gecikti && !e.done ? `<span>${relDays(n)}</span>` : ''}
        ${age ? `<span>${age}</span>` : ''}
        ${e.place ? `<span>📍 ${esc(e.place)}</span>` : ''}
      </div>
      ${e.note ? `<div class="note">${esc(e.note)}</div>` : ''}
    </div>
    <div class="acts">
      ${!e.repeatYearly ? `<button class="btn sm ${gecikti ? 'primary' : 'ghost'}" data-evdone="${e.id}">${e.done ? '↶ Geri al' : '✓ Tamamlandı'}</button>` : ''}
      <button class="btn sm ghost" data-evedit="${e.id}">Düzenle</button>
      <button class="btn sm ghost" data-evdel="${e.id}" style="color:#ff8d85">Sil</button>
    </div>
  </div>`;
}

async function editEvent(e, varsayilanTarih, hazir = {}) {
  const isNew = !e;
  const r = await modal({
    title: isNew ? 'Yeni Önemli Gün' : 'Düzenle',
    fields: [
      { k: 'title', label: 'Başlık', v: e?.title, ph: 'Ali’nin doğum günü / Müşteri toplantısı…' },
      { type: 'group', cols: 3, items: [
        { k: 'date', label: 'Tarih', type: 'date', v: e?.date || varsayilanTarih || toISO(today0()) },
        { k: 'time', label: 'Saat', type: 'time', v: e?.time || hazir.time || '' },
        { k: 'type', label: 'Tür', type: 'select', v: e?.type || 'diger', opts: Object.entries(EV_TYPE).map(([k, x]) => [k, x[0] + ' ' + x[1]]) }
      ] },
      { type: 'group', cols: 3, items: [
        { k: 'priority', label: 'Öncelik', type: 'select', v: e?.priority || 'normal', opts: Object.entries(EV_PRIO).map(([k, x]) => [k, x[1]]) },
        { k: 'place', label: 'Yer', v: e?.place, ph: 'Kadıköy ofis, Zoom…' },
        { k: 'sure', label: 'Süre (saat verilirse)', type: 'select', v: String(e?.sure || hazir.sure || 60), opts: SURE_SECENEK }
      ] },
      { k: 'repeatYearly', label: 'Her yıl tekrarlansın (doğum günü, yıldönümü)', type: 'checkbox', v: e ? !!e.repeatYearly : false },
      { k: 'note', label: 'Not', type: 'textarea', v: e?.note, ph: 'Hediye fikri, gündem maddeleri…' }
    ],
    onSubmit: (v) => { if (!v.title) { toast('Başlık boş olamaz', 'err'); return false; } if (!v.date) { toast('Tarih seçmelisin', 'err'); return false; } }
  });
  if (!r) return;
  r.sure = Number(r.sure) || 60;
  if (isNew) D.events.push({ id: uid(), ...r, createdAt: Date.now() });
  else {
    if (e.done && r.date !== e.date && daysTo(r.date) >= 0) { e.done = false; e.doneAt = null; }   // yeni tarih verildi
    Object.assign(e, r);
  }
  touch(); toast(isNew ? 'Eklendi' : 'Güncellendi', 'ok');
}
