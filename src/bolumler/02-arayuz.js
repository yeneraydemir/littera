'use strict';
/* ============================================================
   NAVİGASYON
   ============================================================ */
/* ---- ikon seti: tofu kutusu çıkmasın diye hepsi inline SVG ---- */
function ico(d, extra) {
  return `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor"
    stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}${extra || ''}</svg>`;
}
const IC = {
  panel: ico('<rect x="3" y="3" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2"/>'),
  gorev: ico('<path d="M9 5h10M9 12h10M9 19h10"/><path d="M3.5 5.2l1.4 1.4L7.6 3.9" stroke-width="2"/><path d="M3.5 12.2l1.4 1.4 2.7-2.7" stroke-width="2"/><circle cx="5" cy="19" r="1.6"/>'),
  gun: ico('<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/><path d="M12 13.2l1 2.1 2.3.3-1.7 1.6.4 2.3-2-1.1-2 1.1.4-2.3-1.7-1.6 2.3-.3z" stroke-width="1.3"/>'),
  kart: ico('<rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="M2.5 9.5h19" stroke-width="2.2"/><path d="M6 15h4"/>'),
  birikim: ico('<ellipse cx="12" cy="6.5" rx="7.5" ry="3"/><path d="M4.5 6.5v11c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-11"/><path d="M4.5 12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3"/>'),
  gelir: ico('<path d="M3 17.5l5.5-5.5 3.5 3.5L21 6" stroke-width="2"/><path d="M15.5 6H21v5.5"/>'),
  abonelik: ico('<path d="M20.5 12a8.5 8.5 0 0 1-14.6 5.9" stroke-width="1.9"/><path d="M3.5 12a8.5 8.5 0 0 1 14.6-5.9" stroke-width="1.9"/><path d="M3.5 7.5V12H8M20.5 16.5V12H16"/>'),
  fiyat: ico('<path d="M12 21a9 9 0 1 0-9-9" stroke-width="1.9"/><path d="M3 12l-.01 0"/><path d="M12 7.5v5l3 2" stroke-width="1.9"/><path d="M3 8.5V12h3.5"/>'),
  kasa: ico('<rect x="4" y="10.5" width="16" height="10.5" rx="3"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" stroke-width="1.9"/><circle cx="12" cy="15.5" r="1.5" fill="currentColor" stroke="none"/><path d="M12 17v1.8"/>'),
  nakit: ico('<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.6"/><path d="M6 9.5v5M18 9.5v5"/>'),
  ozet: ico('<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 16v-3M12 16V9M16 16v-5" stroke-width="1.8"/><path d="M8 6.5h8" opacity=".55"/>'),
  akis: ico('<path d="M7 20V9.5M12 20V4.5M17 20v-7"/><path d="M3 20h18"/><path d="M4.5 7.5 9 3l3.5 3.5L20 3" stroke-width="1.5" opacity=".55"/>'),
  ayar: ico('<path d="M4 7h10M18 7h2M4 12h2M10 12h10M4 17h8M16 17h4"/><circle cx="16" cy="7" r="2.2"/><circle cx="8" cy="12" r="2.2"/><circle cx="14" cy="17" r="2.2"/>'),
  mal: ico('<path d="M3 10.5 12 4l9 6.5"/><path d="M5 10v9.5h14V10"/><path d="M9.5 19.5V14h5v5.5"/>'),
  arac: ico('<path d="M3 13.5 5 8.2A2 2 0 0 1 6.9 7h10.2a2 2 0 0 1 1.9 1.2l2 5.3"/><path d="M3 13.5h18V18a1 1 0 0 1-1 1h-1.5a1 1 0 0 1-1-1v-1h-11v1a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><circle cx="7" cy="16" r="1" fill="currentColor" stroke="none"/><circle cx="17" cy="16" r="1" fill="currentColor" stroke="none"/>'),
  elektronik: ico('<rect x="6.5" y="2.5" width="11" height="19" rx="2.6"/><path d="M10.5 5.5h3"/><path d="M10.8 18.6h2.4"/>'),
  esya: ico('<path d="M4 11V7.5A1.5 1.5 0 0 1 5.5 6h13A1.5 1.5 0 0 1 20 7.5V11"/><path d="M3 11h18v5H3z"/><path d="M5 16v2.5M19 16v2.5"/>'),
  ekipman: ico('<path d="M14.5 5.5a4 4 0 0 0-5.3 5.3L4 16l4 4 5.2-5.2a4 4 0 0 0 5.3-5.3l-2.8 2.8-2.5-2.5z"/>'),
  taki: ico('<path d="M12 3.5 15.5 8l-3.5 12.5L8.5 8z"/><path d="M6 8h12"/><path d="M8.5 8 12 3.5 15.5 8"/>'),
  ev: ico('<path d="M3 10.5 12 4l9 6.5"/><path d="M5 10v9.5h14V10"/><path d="M9.5 19.5V14h5v5.5"/>'),
  koleksiyon: ico('<circle cx="12" cy="9" r="5"/><path d="M8.5 13.5 7 21l5-2.5L17 21l-1.5-7.5"/>'),
  diger: ico('<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9 12h6"/>'),
  kredi: ico('<path d="M3 10.5 12 5l9 5.5"/><path d="M5 10.5V18M9.7 10.5V18M14.3 10.5V18M19 10.5V18"/><path d="M3 20.5h18" stroke-width="2"/>'),
  not: ico('<path d="M14.5 3H7a2.5 2.5 0 0 0-2.5 2.5v13A2.5 2.5 0 0 0 7 21h10a2.5 2.5 0 0 0 2.5-2.5V8z"/><path d="M14.5 3v5h5"/><path d="M8.5 12.5h7M8.5 16.5h4.5"/>')
};
const NOT_PIN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 17v5"/><path d="M9 3h6l-1 6 3.5 3.5V15h-11v-2.5L10 9z" fill="currentColor" fill-opacity=".25"/></svg>';

const VIEWS = [
  { sec: 'Genel' },
  { k: 'panel', ic: 'panel', t: 'Panel' },
  { k: 'ozet', ic: 'ozet', t: 'Ay Özeti' },
  { k: 'gorevler', ic: 'gorev', t: 'Görevler' },
  { k: 'gunler', ic: 'gun', t: 'Takvim' },
  { k: 'notlar', ic: 'not', t: 'Notlarım' },
  { sec: 'Para' },
  { k: 'kart', ic: 'kart', t: 'Kredi Kartı' },
  { k: 'kredi', ic: 'kredi', t: 'Krediler' },
  { k: 'birikim', ic: 'birikim', t: 'Birikimler' },
  { k: 'akis', ic: 'akis', t: 'Aylık Akış' },
  { k: 'nakit', ic: 'nakit', t: 'Cüzdan' },
  { k: 'mal', ic: 'mal', t: 'Mal Varlıkları' },
  { k: 'gelir', ic: 'gelir', t: 'Gelir & Borçlar' },
  { k: 'abonelik', ic: 'abonelik', t: 'Abonelikler' },
  { sec: 'Takip' },
  { k: 'fiyat', ic: 'fiyat', t: 'Fiyat Takibi' },
  { k: 'kasa', ic: 'kasa', t: 'Kasa' },
  { sec: '' },
  { k: 'ayar', ic: 'ayar', t: 'Ayarlar' }
];

function badges() {
  const t0 = today0();
  const openTasks = (D.tasks || []).filter(x => !x.done);
  const overdue = openTasks.filter(x => x.due && parseD(x.due) < t0).length;
  const todayTasks = openTasks.filter(x => x.due && toISO(parseD(x.due)) === toISO(t0)).length;
  const look = D.settings.eventLookaheadDays || 30;
  const evSoon = (D.events || []).filter(e => { const n = daysTo(nextOccurrence(e.date, e.repeatYearly)); return n !== null && n >= 0 && n <= look; }).length;
  // rozet yalnızca gerçekten ilgilenmen gereken şeyi gösterir: zamanı geçip tamamlanmamış etkinlikler, yoksa bugünküler
  const evGecik = (D.events || []).filter(etkinlikGecikti).length;
  const evBugun = (D.events || []).filter(e => !e.done && daysTo(nextOccurrence(e.date, e.repeatYearly)) === 0).length;
  const drops = (D.watches || []).filter(w => w.active !== false && w.targetPrice != null && w.currentPrice != null && w.currentPrice <= w.targetPrice).length;
  const subsSoon = (D.subs || []).filter(s => { if (s.active === false) return false; const n = daysTo(s.nextRenew); return n != null && n >= 0 && n <= 7; }).length;
  let krGec = 0, krYakin = 0;
  try { for (const o of kredilerHesapli()) { krGec += o.x.geciken.length; const s = o.x.siradaki; if (s && !s.gecikti) { const n = daysTo(s.tarih); if (n != null && n >= 0 && n <= 3) krYakin++; } } } catch (_) {}
  return { openTasks: openTasks.length, overdue, todayTasks, evSoon, evGecik, evBugun, drops, subsSoon, krGec, krYakin };
}

function renderNav() {
  const b = badges();
  // abonelikler bilerek rozetsiz: yapılacak bir işlem yok, sadece bilgi
  const bad = { gorevler: b.overdue ? ['alert', b.overdue, `${b.overdue} görevin tarihi geçti`] : (b.openTasks ? ['', b.openTasks, `${b.openTasks} açık görev`] : null),
                gunler: b.evGecik ? ['alert', b.evGecik, `${b.evGecik} etkinliğin zamanı geçti, tamamlanmadı`] : b.evBugun ? ['warn', b.evBugun, `Bugün ${b.evBugun} etkinlik var`] : null,
                kredi: b.krGec ? ['alert', b.krGec, `${b.krGec} kredi taksiti gecikti`] : b.krYakin ? ['warn', b.krYakin, `${b.krYakin} kredi taksiti 3 gün içinde`] : null,
                fiyat: b.drops ? ['good', b.drops, `${b.drops} ürün hedef fiyatın altında`] : null };

  $('#nav').innerHTML = VIEWS.map(v => {
    if (v.sec !== undefined) return v.sec ? `<div class="sec">${v.sec}</div>` : '<div style="height:10px"></div>';
    const bd = bad[v.k];
    return `<button data-v="${v.k}" class="${VIEW === v.k ? 'on' : ''}"><span class="ic">${IC[v.ic] || ''}</span><span>${v.t}</span>${bd ? `<span class="badge ${bd[0]}" title="${esc(bd[2] || '')}">${bd[1]}</span>` : ''}</button>`;
  }).join('');
  $$('#nav button').forEach(el => el.onclick = async () => {
    VIEW = el.dataset.v; UI.q = ''; render();
  });

  /* "Söyle, kaydedeyim": Hızlı Harcama penceresini açar (yazı/ses kutusu orada) */
  const sb = $('#soyleBtn');
  if (sb) {
    const mac = /Mac/i.test(navigator.platform || '');
    sb.innerHTML = `<span class="sb-ic">🎙</span><span class="sb-yazi"><b>Söyle, kaydedeyim</b><small>yaz ya da konuş</small></span><kbd>${mac ? '⌥⌘N' : 'Ctrl+Alt+N'}</kbd>`;
    sb.title = 'Yaz ya da ' + (mac ? 'fn tuşuna iki kez basıp' : 'Win + H ile') + ' konuş, Enter\'a bas.\nÖrnek: "kredi kartı borcu ödedim 14000₺, 500₺ market alışverişi yaptım"';
    sb.onclick = () => (window.api && window.api.hizliAc) ? window.api.hizliAc() : toast('Bu pencere yalnızca uygulamada açılır', 'warn');
  }

  const r = D.rates || {};
  /* Ayarlar → "Döviz, altın ve kripto"da seçtiklerin, o sırayla */
  const satir = (e) => {
    const t = KurKaynak.tanim(e), b = kurGosterim(e), v2 = kurDeger(r, e.kod, b), d = kurDegisim(e.kod, b);
    const tl = kurTL(r, e.kod), usd = kurDeger(r, e.kod, 'USD'), degisir = e.kod !== 'USD';
    const ipucu = `1 ${t.ad}${t.sembol ? ' (' + t.sembol + ')' : ''} = ${tl ? '₺' + fmtNum(tl, 6) : 'kur yok'}${degisir && usd ? ' · $' + fmtNum(usd, 6) : ''}${degisir ? `\nTıkla: ${b === 'USD' ? 'TL' : 'dolar'} olarak göster` : ''}`;
    return `<div class="rate-chip ${degisir ? 'degisir' : ''}" ${degisir ? `data-kurbirim="${esc(e.kod)}"` : ''} title="${esc(ipucu)}"><span>${esc(t.ad)}</span>
      <span class="rate-sag">${d ? okRozet(d.yuzde) : ''}<b>${v2 ? kurYaz(v2, b) : '—'}</b></span></div>`;
  };
  $('#sideFoot').innerHTML =
    KurKaynak.liste(D.settings).filter(e => e.goster).map(satir).join('') +
    `<div class="rate-chip" style="margin-top:4px;font-size:10px"><span>${r.at ? 'güncelleme ' + ago(r.at) : 'çevrimdışı'}</span><span class="link" id="refreshRates">yenile</span></div>`;
  $$('[data-kurbirim]', $('#sideFoot')).forEach(el => el.onclick = () => kurBirimDegistir(el.dataset.kurbirim));
  const rr = $('#refreshRates');
  if (rr) rr.onclick = async () => { toast('Kurlar alınıyor…'); const x = await window.api.fetchRates(); await veriTazele(); render(); toast(x.ok ? 'Kurlar güncellendi' : 'İnternet yok, son bilinen kur kullanılıyor', x.ok ? 'ok' : 'warn'); };
}

function head(title, sub, tools) {
  $('#vTitle').textContent = title;
  $('#vSub').textContent = sub || '';
  $('#vTools').innerHTML = tools || '';
}

let RENDER_TIK = 0;
function render() {
  RENDER_TIK++;
  try { kurBirimleriniGuncelle(); } catch (_) {}
  document.body.classList.toggle('opak', D.settings.transparency === false);
  renderNav();
  const v = $('#view');
  const fn = { panel: vPanel, ozet: vOzet, notlar: vNotlar, mal: vMal, gorevler: vGorevler, gunler: vGunler, kart: vKart, kredi: vKredi, birikim: vBirikim, nakit: vNakit, akis: vAkis,
               gelir: vGelir, abonelik: vAbonelik, fiyat: vFiyat, kasa: vKasa, ayar: vAyar }[VIEW];
  v.scrollTop = 0;
  fn(v);
  try { butceKontrol(); } catch (e) { console.error('[bütçe]', e); }
  try { krediHesapIsle().forEach((m, i) => setTimeout(() => toast(m, 'ok'), 400 + i * 900)); } catch (e) { console.error('[kredi hesap]', e); }
  try { hatirlatPlaniGuncelle(); } catch (e) { console.error('[hatırlatma]', e); }
}


/* arama kutusu: her tuşta tüm ekranı yeniden çizmek takılmaya yol açıyordu — geciktirmeli */
function wireSearch(id, key) {
  const el = document.getElementById(id);
  if (!el) return;
  let t = null;
  el.addEventListener('input', () => {
    UI[key] = el.value;
    const pos = el.selectionStart;
    clearTimeout(t);
    t = setTimeout(() => {
      render();
      const yeni = document.getElementById(id);
      if (yeni) { yeni.focus(); try { yeni.setSelectionRange(pos, pos); } catch (_) {} }
    }, 150);
  });
}

function empty(key, text) {
  const map = { '✓': 'gorev', '★': 'gun', '▤': 'kart', '◈': 'birikim', '↗': 'gelir', '↻': 'abonelik', '◎': 'fiyat', '⚿': 'kasa' };
  const svg = IC[map[key] || key] || IC.panel;
  return `<div class="empty"><div class="ico">${svg}</div><p>${text}</p></div>`;
}
