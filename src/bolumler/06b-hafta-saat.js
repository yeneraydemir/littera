'use strict';
/* ============================================================
   7 GÜN · SAAT SAAT — Takvim'in üçüncü görünümü
   Seçili gün (varsayılan bugün) ve sonraki 6 gün yan yana sütun, saatler satır.
   • saati olan görev/etkinlik o saate, süresi kadar boyla yerleşir (çakışanlar yan yana)
   • saati olmayanlar, tatiller ve para vadeleri üstteki "gün boyu" satırında
   • kırmızı yatay çizgi = şu an (her 30 sn'de bir ilerler)
   • boş bir saate tıkla → o gün ve saate görev ekle · bloğa tıkla → düzenle · ✓ → tamamla
   ============================================================ */
const HS_PX = 48;                  // bir saatin yüksekliği (px)
const HS_GUNLER = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
let HS_ZAMANLAYICI = null;

function saatDakika(s) { const m = /^(\d{1,2}):(\d{2})/.exec(s || ''); return m ? Math.min(1439, Number(m[1]) * 60 + Number(m[2])) : null; }
function dakikaSaat(d) { d = Math.max(0, Math.min(1439, Math.round(d))); return String(Math.floor(d / 60)).padStart(2, '0') + ':' + String(d % 60).padStart(2, '0'); }
function isoKaydir(iso, n) { const d = parseD(iso); d.setDate(d.getDate() + n); return toISO(d); }

/* tekrar eden açık görev bu güne de düşüyor mu (bitince sıradaki zaten oluşturulur — burada önizleme) */
function gorevTekrarGunu(t, iso) {
  if (!t.due || t.done || !t.repeat || t.repeat === 'none' || iso <= t.due) return false;
  const a = parseD(t.due), b = parseD(iso);
  if (t.repeat === 'daily') return true;
  if (t.repeat === 'weekly') return Math.round((b - a) / DAY) % 7 === 0;
  if (t.repeat === 'monthly') return a.getDate() === b.getDate();
  if (t.repeat === 'yearly') return a.getDate() === b.getDate() && a.getMonth() === b.getMonth();
  return false;
}

/* bir günün blokları: { saatli: [...], gunBoyu: [...] } */
function haftaSaatGunu(iso, bugunISO) {
  const { evs, tatiller, paralar } = gununKayitlari(iso);
  const saatli = [], gunBoyu = [];
  const ekle = (it) => (it.bas == null ? gunBoyu : saatli).push(it);
  for (const t of (D.tasks || [])) {
    const tekrar = gorevTekrarGunu(t, iso);
    const gecikti = iso === bugunISO && !t.done && t.due && t.due < iso && !tekrar;
    if (t.due !== iso && !tekrar && !gecikti) continue;
    ekle({ tur: 'gorev', id: t.id, ad: t.title, bas: gecikti ? null : saatDakika(t.time), sure: Number(t.sure) || 60,
      done: !!t.done && !tekrar, tekrar, gecikti, oncelik: t.priority || 'normal', kat: gorevKategori(t) });
  }
  for (const e of evs) {
    const ty = EV_TYPE[e.type] || EV_TYPE.diger;
    ekle({ tur: 'etkinlik', id: e.id, ad: e.title, bas: saatDakika(e.time), sure: Number(e.sure) || 60, done: !!e.done,
      oncelik: e.priority || 'normal', ikon: ty[0], yer: e.place || '' });
  }
  for (const t of tatiller) gunBoyu.push({ tur: 'tatil', ad: t.ad, renk: TATIL_TUR[t.tur][0] });
  if (UI.paraTakvim !== false) for (const k of paralar) gunBoyu.push({ tur: 'para', ad: k.ad, tutar: k.tutar, yon: k.yon, git: k.git || '', ikon: (VADE_TUR[k.tur] || VADE_TUR.borc)[0] });
  saatli.sort((a, z) => a.bas - z.bas || z.sure - a.sure);
  haftaSaatSeritle(saatli);
  return { saatli, gunBoyu };
}

/* çakışan blokları yan yana şeritlere dağıt */
function haftaSaatSeritle(liste) {
  let grup = [], grupSon = -1;
  const bitir = () => {
    const seritler = [];
    for (const it of grup) {
      let s = seritler.findIndex(son => son <= it.bas);
      if (s < 0) { s = seritler.length; seritler.push(0); }
      seritler[s] = it.bas + Math.max(it.sure, 20);
      it.serit = s;
    }
    grup.forEach(it => { it.seritSay = seritler.length; });
  };
  for (const it of liste) {
    if (grup.length && it.bas >= grupSon) { bitir(); grup = []; grupSon = -1; }
    grup.push(it); grupSon = Math.max(grupSon, it.bas + Math.max(it.sure, 20));
  }
  if (grup.length) bitir();
}

function haftaSaatBlok(it) {
  const top = it.bas * HS_PX / 60, h = Math.max(22, it.sure * HS_PX / 60 - 2);
  const w = 100 / (it.seritSay || 1), l = (it.serit || 0) * w;
  const kisa = h < 40;
  const renk = it.tur === 'etkinlik' ? 'etk' : 'gor';
  const pr = it.oncelik === 'kritik' ? ' kritik' : it.oncelik === 'yuksek' ? ' yuksek' : '';
  const veri = it.tur === 'gorev' ? `data-hsgorev="${it.id}"` : `data-hsetk="${it.id}"`;
  return `<div class="hs-blok ${renk}${pr}${it.done ? ' bitti' : ''}${it.tekrar ? ' tekrar' : ''}${kisa ? ' kisa' : ''}" ${veri}
      style="top:${top}px;height:${h}px;left:calc(${l}% + 2px);width:calc(${w}% - 4px)"
      title="${esc(`${dakikaSaat(it.bas)}–${dakikaSaat(it.bas + it.sure)} · ${it.ad}${it.tekrar ? ' (tekrar)' : ''}${it.yer ? ' · ' + it.yer : ''}`)}">
    ${it.tur === 'gorev' && !it.tekrar ? `<button class="hs-tik ${it.done ? 'on' : ''}" data-toggle="${it.id}" title="${it.done ? 'Yeniden aç' : 'Tamamlandı'}">${it.done ? '✓' : ''}</button>` : ''}
    <div class="hs-blok-ic">
      <b>${it.ikon ? it.ikon + ' ' : ''}${esc(it.ad)}</b>
      ${kisa ? '' : `<span>${dakikaSaat(it.bas)}–${dakikaSaat(it.bas + it.sure)}${it.tekrar ? ' · ↻' : ''}${it.yer ? ' · ' + esc(it.yer) : ''}</span>`}
    </div>
  </div>`;
}

function haftaSaatCip(it) {
  if (it.tur === 'tatil') return `<span class="hs-cip cip ${it.renk}">${esc(it.ad)}</span>`;
  if (it.tur === 'para') return `<span class="hs-cip cip para" ${it.git ? `data-vade="${it.git}"` : ''} title="${esc(it.ad)}">${it.ikon} ${it.tutar > 0.005 ? (it.yon === 'giren' ? '+' : '') + fmtNum(it.tutar, 0) + '₺' : esc(it.ad)}</span>`;
  const veri = it.tur === 'gorev' ? `data-hsgorev="${it.id}"` : `data-hsetk="${it.id}"`;
  return `<span class="hs-cip cip ${it.gecikti ? 'red' : it.done ? 'gri' : it.tur === 'etkinlik' ? 'blue' : ''}${it.done ? ' bitti' : ''}" ${veri} title="${esc(it.ad)}${it.gecikti ? ' — tarihi geçti' : ''}">
    ${it.tur === 'gorev' && !it.tekrar ? `<i class="hs-tik-k ${it.done ? 'on' : ''}" data-toggle="${it.id}">${it.done ? '✓' : ''}</i>` : ''}${it.ikon ? it.ikon + ' ' : ''}${it.gecikti ? '⚠ ' : ''}${esc(it.ad)}</span>`;
}

function haftaSaatKart() {
  const bugunISO = toISO(today0());
  const bas = UI.hsBas || bugunISO;
  const gunler = Array.from({ length: 7 }, (_, i) => isoKaydir(bas, i));
  const veri = gunler.map(iso => ({ iso, ...haftaSaatGunu(iso, bugunISO) }));
  const simdi = new Date(), simdiDk = simdi.getHours() * 60 + simdi.getMinutes();
  const bugunVar = gunler.includes(bugunISO);
  const son = gunler[6];
  const aralik = `${fmtDate(bas, { day: 'numeric', month: parseD(bas).getMonth() === parseD(son).getMonth() ? undefined : 'long' })} – ${fmtDate(son, { day: 'numeric', month: 'long', year: 'numeric' })}`;
  const saatliSay = veri.reduce((a, g) => a + g.saatli.length, 0);

  return `<div class="card hs-kart">
    <div class="takvim-ust">
      <div class="takvim-ay">${aralik}</div>
      <span class="muted hs-ozet">${saatliSay ? `${saatliSay} saatli kayıt` : 'saatli kayıt yok'} · boş bir saate tıkla → görev ekle</span>
      <div class="sp" style="flex:1"></div>
      <div class="ay-gez">
        <button class="btn ok-btn" id="hsOnceki" title="7 gün geri">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></button>
        <button class="btn" id="hsBugun">Bugün</button>
        <button class="btn ok-btn" id="hsSonraki" title="7 gün ileri">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg></button>
      </div>
      <button class="btn primary sm" id="hsGorev">+ Görev</button>
      <button class="btn sm" id="hsEtk">+ Etkinlik</button>
    </div>
    <div class="hs">
      <div class="hs-satir hs-bas">
        <div class="hs-kose"></div>
        ${veri.map(g => { const d = parseD(g.iso), hs = [0, 6].includes(d.getDay());
          return `<div class="hs-gun${g.iso === bugunISO ? ' bugun' : ''}${hs ? ' hafta-sonu' : ''}" data-hsgunbas="${g.iso}" title="Bu günü takvimde aç">
            <span>${HS_GUNLER[d.getDay()]}</span><b>${d.getDate()}</b>${g.iso === bugunISO ? '<i>bugün</i>' : ''}</div>`; }).join('')}
      </div>
      <div class="hs-satir hs-tumgun">
        <div class="hs-kose hs-etiket">gün<br>boyu</div>
        ${veri.map(g => `<div class="hs-tg${g.iso === bugunISO ? ' bugun' : ''}" data-hstg="${g.iso}" title="Saatsiz görev ekle">${g.gunBoyu.map(haftaSaatCip).join('')}</div>`).join('')}
      </div>
      <div class="hs-govde" id="hsGovde">
        <div class="hs-ic" style="height:${24 * HS_PX}px">
          <div class="hs-saatler">${Array.from({ length: 24 }, (_, h) => `<div style="top:${h * HS_PX}px">${h ? String(h).padStart(2, '0') + ':00' : ''}</div>`).join('')}</div>
          ${veri.map(g => `<div class="hs-sutun${g.iso === bugunISO ? ' bugun' : ''}${[0, 6].includes(parseD(g.iso).getDay()) ? ' hafta-sonu' : ''}" data-hssutun="${g.iso}">
            ${g.saatli.map(haftaSaatBlok).join('')}
            ${g.iso === bugunISO ? `<div class="hs-simdi" style="top:${simdiDk * HS_PX / 60}px"><i></i></div>` : ''}
          </div>`).join('')}
          ${bugunVar ? `<div class="hs-simdi-tum" style="top:${simdiDk * HS_PX / 60}px"><span>${dakikaSaat(simdiDk)}</span></div>` : ''}
        </div>
      </div>
    </div>
  </div>`;
}

/* şimdi çizgisini her 30 sn'de ilerlet; görünüm değişince kendini kapatır */
function haftaSaatZamanlayici() {
  clearInterval(HS_ZAMANLAYICI);
  HS_ZAMANLAYICI = setInterval(() => {
    const cizgiler = document.querySelectorAll('.hs-simdi, .hs-simdi-tum');
    if (!cizgiler.length) { clearInterval(HS_ZAMANLAYICI); HS_ZAMANLAYICI = null; return; }
    const n = new Date(), dk = n.getHours() * 60 + n.getMinutes();
    if (dk === 0 && document.querySelector('.hs-simdi')) { render(); return; }    // gece yarısı: bugün değişti
    cizgiler.forEach(el => { el.style.top = (dk * HS_PX / 60) + 'px'; });
    const etiket = document.querySelector('.hs-simdi-tum span'); if (etiket) etiket.textContent = dakikaSaat(dk);
  }, 30000);
}

function haftaSaatBagla(v) {
  const bugunISO = toISO(today0());
  const bas = UI.hsBas || bugunISO;
  $('#hsOnceki').onclick = () => { UI.hsBas = isoKaydir(bas, -7); render(); };
  $('#hsSonraki').onclick = () => { UI.hsBas = isoKaydir(bas, 7); render(); };
  $('#hsBugun').onclick = () => { UI.hsBas = bugunISO; UI.hsScroll = null; render(); };
  $('#hsGorev').onclick = () => editTask(null, null, { due: bas });
  $('#hsEtk').onclick = () => editEvent(null, bas);
  const govde = $('#hsGovde');
  if (govde) {
    const n = new Date();
    govde.scrollTop = UI.hsScroll != null ? UI.hsScroll
      : Math.max(0, ((UI.hsBas || bugunISO) <= bugunISO && isoKaydir(bas, 6) >= bugunISO ? n.getHours() - 2 : 7) * HS_PX);
    govde.onscroll = () => { UI.hsScroll = govde.scrollTop; };
  }
  /* boş saate tıkla → o gün + saate görev (yarım saate yuvarlanır) */
  $$('[data-hssutun]', v).forEach(el => el.onclick = (ev) => {
    if (ev.target !== el) return;
    const dk = Math.floor((ev.offsetY / HS_PX * 60) / 30) * 30;
    editTask(null, null, { due: el.dataset.hssutun, time: dakikaSaat(dk) });
  });
  $$('[data-hstg]', v).forEach(el => el.onclick = (ev) => { if (ev.target === el) editTask(null, null, { due: el.dataset.hstg }); });
  $$('[data-hsgunbas]', v).forEach(el => el.onclick = () => {
    const d = parseD(el.dataset.hsgunbas);
    UI.secilenGun = el.dataset.hsgunbas; UI.takvimAy = { y: d.getFullYear(), m: d.getMonth() }; UI.gunGorunum = 'takvim'; render();
  });
  $$('[data-hsgorev]', v).forEach(el => el.onclick = (ev) => {
    if (ev.target.closest('[data-toggle]')) return;
    const t = (D.tasks || []).find(x => x.id === el.dataset.hsgorev); if (t) editTask(t);
  });
  $$('[data-hsetk]', v).forEach(el => el.onclick = () => {
    const e = (D.events || []).find(x => x.id === el.dataset.hsetk); if (e) editEvent(e);
  });
  $$('[data-vade]', v).forEach(el => el.onclick = () => { if (el.dataset.vade) { VIEW = el.dataset.vade; UI.q = ''; render(); } });
  haftaSaatZamanlayici();
}
