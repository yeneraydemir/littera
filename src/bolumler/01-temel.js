/* ============================================================
   Littera — arayüz katmanı
   Tüm veri yereldedir. İnternet yalnızca fiyat/kur için kullanılır.
   ============================================================ */
'use strict';

/* ------------------------- yardımcılar ------------------------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CUR = { TRY: '₺', USD: '$', EUR: '€', GBP: '£', GOLD: 'gr' };
const CUR_NAME = { TRY: 'Türk Lirası', USD: 'Dolar', EUR: 'Euro', GBP: 'Sterlin', GOLD: 'Gram Altın' };

function money(n, cur = 'TRY') {
  if (n == null || isNaN(n)) return '—';
  if (cur === 'GOLD') return fmtNum(n, 3) + ' gr';
  if (cur && cur !== 'TRY' && typeof KurKaynak !== 'undefined' && KurKaynak.kriptoMu(cur, typeof D !== 'undefined' && D ? D.rates : null)) return fmtNum(n, 8) + ' ' + cur;
  try {
    return new Intl.NumberFormat('tr-TR', { style: 'currency', currency: cur, maximumFractionDigits: n % 1 === 0 ? 0 : 2 }).format(n);
  } catch (_) { return fmtNum(n) + ' ' + (CUR[cur] || cur); }
}
function fmtNum(n, d = 2) {
  if (n == null || isNaN(n)) return '—';
  return new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: d }).format(n);
}
const DAY = 86400000;
const HOUR = 3600000;
function today0() { const d = new Date(); d.setHours(0, 0, 0, 0); return d; }
function parseD(s) { if (!s) return null; const d = new Date(s + 'T00:00:00'); return isNaN(d) ? null : d; }
function toISO(d) { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; }
function daysTo(dateStr) { const d = parseD(dateStr); if (!d) return null; return Math.round((d - today0()) / DAY); }
function fmtDate(s, opts) {
  const d = typeof s === 'string' ? parseD(s) : new Date(s);
  if (!d || isNaN(d)) return '—';
  return d.toLocaleDateString('tr-TR', opts || { day: 'numeric', month: 'long', year: 'numeric' });
}
function fmtShort(s) { const d = typeof s === 'string' ? parseD(s) : new Date(s); if (!d || isNaN(d)) return '—'; return d.toLocaleDateString('tr-TR', { day: '2-digit', month: 'short' }); }
function fmtAy(s) { const d = typeof s === 'string' ? parseD(s) : new Date(s); if (!d || isNaN(d)) return '—'; return d.toLocaleDateString('tr-TR', { month: 'short', year: 'numeric' }); }
function relDays(n) {
  if (n === null) return '';
  if (n === 0) return 'bugün';
  if (n === 1) return 'yarın';
  if (n === -1) return 'dün';
  if (n > 0) return n + ' gün sonra';
  return Math.abs(n) + ' gün gecikti';
}
function ago(ts) {
  if (!ts) return 'hiç';
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return 'az önce';
  if (s < 3600) return Math.floor(s / 60) + ' dk önce';
  if (s < 86400) return Math.floor(s / 3600) + ' sa önce';
  const d = Math.floor(s / 86400);
  return d === 1 ? 'dün' : d + ' gün önce';
}


/* ------------------------- türkçe para girişi -------------------------
   "105.000,50" gibi yazımı hem canlı biçimlendirir hem doğru okur.
   Eski hata: type=number alanında "105.000" → parseFloat → 105 oluyordu. */
function paraBicim(n) {
  if (n === null || n === undefined || n === '' || isNaN(n)) return '';
  const v = Number(n);
  // kuruşlu tutarlar iki hane gösterilir: 1.358,50 · tam sayılar kuruşsuz: 1.358
  const kurus = Math.abs(v % 1) > 1e-9 ? 2 : 0;
  return new Intl.NumberFormat('tr-TR', { minimumFractionDigits: kurus, maximumFractionDigits: 2 }).format(v);
}
/* Borç tutarlarını banka uygulaması gibi eksi işaretiyle göster.
   Ayarlar'dan kapatılabilir. Negatif tutar = kartta duran alacağın. */
function borcMoney(n, cur = 'TRY') {
  const v = Number(n) || 0;
  const eksiGoster = !D || !D.settings || D.settings.borcEksi !== false;
  if (v < 0) return '+' + money(-v, cur);          // alacak bakiye her zaman artı
  if (v > 0 && eksiGoster) return '−' + money(v, cur);
  return money(v, cur);
}
function borcRenk(n) { const v = Number(n) || 0; return v < 0 ? 'var(--green)' : v > 0 ? 'var(--txt)' : 'var(--txt)'; }

function paraOku(s) {
  if (s === null || s === undefined) return null;
  const t = String(s).trim();
  if (!t) return null;
  const n = parseFloat(t.replace(/\s/g, '').replace(/−/g, '-').replace(/\./g, '').replace(',', '.'));
  return isFinite(n) ? n : null;
}
function canliBicim(raw) {
  const ham = String(raw);
  const eksi = /^\s*[-−]/.test(ham);        // kart alacak bakiyesi için eksi değer girilebilir
  let s = ham.replace(/[^\d,]/g, '');
  const i = s.indexOf(',');
  let tam = i >= 0 ? s.slice(0, i) : s;
  let ond = i >= 0 ? s.slice(i + 1).replace(/,/g, '').slice(0, 2) : null;
  tam = tam.replace(/^0+(?=\d)/, '');
  const grup = tam.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const govde = ond === null ? grup : grup + ',' + ond;
  return (eksi ? '-' : '') + govde;
}
function paraAlanlariniBagla(kok) {
  $$('input.para', kok).forEach(el => {
    if (el.dataset.bagli) return;
    el.dataset.bagli = '1';
    el.addEventListener('input', () => {
      const imlec = el.selectionStart;
      const eski = el.value.length;
      el.value = canliBicim(el.value);
      const fark = el.value.length - eski;
      try { el.selectionStart = el.selectionEnd = Math.max(0, imlec + fark); } catch (_) {}
    });
    el.addEventListener('blur', () => { const n = paraOku(el.value); el.value = n === null ? '' : paraBicim(n); });
  });
}

/* ------------------------- durum ------------------------- */
let D = null;                 // tüm veri
let VIEW = 'panel';
let VAULT = null;             // açıksa çözülmüş kayıt dizisi
let VAULT_KEY = null;
let vaultTimer = null;
const UI = { taskFilter: 'acik', watchFilter: 'hepsi', q: '', vq: '', busy: {} };

/* ------------------------- kayıt (yama) -------------------------
   Eskiden her kayıtta TÜM veri ana sürece gönderilip üstüne yazılıyordu: arka planda fiyat
   taraması sürerken kaydedince tarama sonucu, tarama bitince de açık penceredeki düzenleme
   kaybolabiliyordu. Artık yalnızca değişen yerler gönderilir (senkron.js) ve dışarıdan gelen
   veri mevcut nesnelerin üzerine yerinde işlenir. */
let D_TABAN = null;              // ana süreçte olduğu bilinen son durum
let KAYIT_BEKLEYEN = 0, KAYIT_SAYAC = 0, TAZELE_GEREK = false;
function tabanAyarla() { D_TABAN = Senkron.kopya(D); }
async function save() {
  if (!D) return;
  let ops = null;
  try { ops = D_TABAN ? Senkron.fark(D_TABAN, D) : null; } catch (e) { console.error('[kayıt] fark çıkarılamadı', e); }
  if (ops && !ops.length) return;
  D_TABAN = Senkron.kopya(D);
  KAYIT_BEKLEYEN++; KAYIT_SAYAC++;
  try {
    let r = null;
    if (ops) { try { r = await window.api.patchData(ops); } catch (e) { r = { ok: false, error: e.message }; } }
    if (!r || !r.ok) {
      console.error('[kayıt] yama uygulanamadı, tam kayda düşülüyor', r && r.error);
      await window.api.setData(D);
    }
  } finally {
    KAYIT_BEKLEYEN--;
    if (!KAYIT_BEKLEYEN && TAZELE_GEREK) { TAZELE_GEREK = false; veriTazele().then(() => render()); }
  }
}
function touch() { save(); render(); }
/* Ana süreçten gelen veriyi mevcut D'ye işler: yalnızca orada değişenler uygulanır,
   henüz kaydedilmemiş yerel değişiklikler ve açık pencerelerin tuttuğu nesneler korunur. */
function veriBirlestir(yeni) {
  if (!yeni) return;
  if (!D || !D_TABAN) { D = yeni; tabanAyarla(); return; }
  Senkron.uygula(D, Senkron.fark(D_TABAN, yeni));
  D_TABAN = Senkron.kopya(yeni);
}
async function veriTazele() {
  if (KAYIT_BEKLEYEN) { TAZELE_GEREK = true; return D; }
  const sayac = KAYIT_SAYAC;
  const yeni = await window.api.getData();
  if (sayac !== KAYIT_SAYAC || KAYIT_BEKLEYEN) { TAZELE_GEREK = true; if (!KAYIT_BEKLEYEN) { TAZELE_GEREK = false; return veriTazele(); } return D; }
  veriBirlestir(yeni);
  return D;
}
/* Yedekten dönüş / içe aktarma: bilerek tümüyle değiştir */
async function veriDegistir(yeni) {
  const r = await window.api.replaceData(yeni);   // ana süreç önce mevcut veriyi yedekler/ klasörüne kopyalar
  if (!r || !r.ok) throw new Error((r && r.error) || 'Veri değiştirilemedi');
  D = r.data;
  tabanAyarla();
}

/* ------------------------- toast ------------------------- */
function toast(msg, kind = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.innerHTML = `<span>${kind === 'ok' ? '✓' : kind === 'err' ? '✕' : kind === 'warn' ? '!' : '•'}</span><span>${esc(msg)}</span>`;
  $('#toasts').appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .3s'; setTimeout(() => el.remove(), 320); }, 3400);
}

/* ------------------------- geri alınabilir bildirim -------------------------
   Sağ altta "Geri al" butonlu bildirim. Üzerine gelince süre durur; ⌘Z de çalışır. */
let SON_GERI_AL = null;
function toastGeriAl(msg, geriAl, sure = 7000) {
  const kutu = $('#toasts');
  if (!kutu) return;
  const el = document.createElement('div');
  el.className = 'toast ok geri';
  el.innerHTML = `<span>✓</span><span class="toast-metin">${esc(msg)}</span>
    <button type="button" class="toast-geri">↶ Geri al</button><i class="toast-sure"></i>`;
  kutu.appendChild(el);
  const cubuk = el.querySelector('.toast-sure');
  let kalan = sure, bas = Date.now(), zaman = null, bitti = false;
  const kapat = () => {
    if (bitti) return; bitti = true; clearTimeout(zaman);
    if (SON_GERI_AL && SON_GERI_AL.el === el) SON_GERI_AL = null;
    el.style.transition = 'opacity .3s'; el.style.opacity = '0'; setTimeout(() => el.remove(), 320);
  };
  const baslat = () => {
    bas = Date.now(); zaman = setTimeout(kapat, kalan);
    cubuk.style.transition = `transform ${kalan}ms linear`; cubuk.style.transform = 'scaleX(0)';
  };
  const durdur = () => {
    clearTimeout(zaman); kalan = Math.max(400, kalan - (Date.now() - bas));
    const oran = getComputedStyle(cubuk).transform;
    cubuk.style.transition = 'none'; cubuk.style.transform = oran === 'none' ? 'scaleX(1)' : oran;
  };
  const uygula = () => { if (bitti) return; kapat(); geriAl(); };
  el.querySelector('.toast-geri').onclick = uygula;
  el.addEventListener('mouseenter', durdur);
  el.addEventListener('mouseleave', baslat);
  if (SON_GERI_AL && SON_GERI_AL.kapat) SON_GERI_AL.kapat();
  SON_GERI_AL = { el, uygula, kapat };
  cubuk.style.transform = 'scaleX(1)';
  requestAnimationFrame(() => requestAnimationFrame(baslat));
}
document.addEventListener('keydown', (e) => {
  if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.key.toLowerCase() !== 'z' || !SON_GERI_AL) return;
  const a = document.activeElement;
  if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA') || $('.overlay')) return;   // yazı alanında normal geri al
  e.preventDefault(); SON_GERI_AL.uygula();
});

/* ------------------------- güncelleme hazır -------------------------
   Kod dosyaları değişince sağ altta kalıcı bildirim: tek tıkla yeniden başlat. */
function guncellemeHazir() {
  if ($('#guncellemeBildirim')) return;
  const el = document.createElement('div');
  el.className = 'toast ok geri';
  el.id = 'guncellemeBildirim';
  el.innerHTML = `<span>↻</span><span class="toast-metin">Yeni sürüm hazır — uygulamak için yeniden başlat</span>
    <button type="button" class="toast-geri">Yeniden başlat</button><button type="button" class="toast-kapat" title="Sonra">×</button>`;
  $('#toasts').appendChild(el);
  el.querySelector('.toast-geri').onclick = async () => { try { await window.api.flush(); } catch (_) {} window.api.relaunch(); };
  el.querySelector('.toast-kapat').onclick = () => el.remove();
}

/* ------------------------- modal ------------------------- */
function modal({ title, desc, fields, submit = 'Kaydet', wide = false, onSubmit, extraHTML = '', live = null, geri = null, vazgec = 'Vazgeç', adim = null }) {
  return new Promise(resolve => {
    const root = $('#modalRoot');
    const alan = (f) => {
      const id = 'f_' + f.k;
      const lbl = `<label for="${id}">${esc(f.label)}</label>`;
      if (f.type === 'textarea') return `<div class="field">${lbl}<textarea id="${id}" placeholder="${esc(f.ph || '')}">${esc(f.v ?? '')}</textarea></div>`;
      if (f.type === 'select') return `<div class="field">${lbl}<select id="${id}">${f.opts.map(o => `<option value="${esc(o[0])}" ${String(f.v) === String(o[0]) ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}</select></div>`;
      if (f.type === 'checkbox') return `<div class="field"><label class="flexr" style="text-transform:none;font-size:12.5px;color:var(--txt-2);cursor:pointer"><input type="checkbox" id="${id}" ${f.v ? 'checked' : ''} style="width:auto;margin-right:2px"> ${esc(f.label)}</label></div>`;
      if (f.type === 'money') return `<div class="field">${lbl}<div class="para-wrap"><span class="para-sim">${esc(f.sim || '₺')}</span>
        <input type="text" inputmode="decimal" class="para" id="${id}" value="${esc(paraBicim(f.v))}" placeholder="${esc(f.ph || '')}" autocomplete="off" spellcheck="false"></div>${Array.isArray(f.oneriler) && f.oneriler.length
          ? `<div class="oneri-cipler">${f.oneriler.map((o, i) => `<button type="button" class="oneri-cip" data-oneri-alan="${id}" data-oneri="${esc(o)}">${esc(f.oneriAd && f.oneriAd[i] ? f.oneriAd[i] + ' · ' + o : o)}</button>`).join('')}</div>` : ''}</div>`;
      if (f.type === 'percent') return `<div class="field">${lbl}<div class="para-wrap son"><span class="para-sim">%</span>
        <input type="text" inputmode="decimal" id="${id}" value="${esc(String(f.v ?? '').replace('.', ','))}" placeholder="${esc(f.ph || '')}" autocomplete="off"></div></div>`;
      const oneri = Array.isArray(f.oneriler) && f.oneriler.length
        ? `<div class="oneri-cipler">${f.oneriler.map(o => `<button type="button" class="oneri-cip" data-oneri-alan="${id}" data-oneri="${esc(o)}">${esc(o)}</button>`).join('')}</div>` : '';
      return `<div class="field">${lbl}<input type="${f.type || 'text'}" id="${id}" value="${esc(f.v ?? '')}" placeholder="${esc(f.ph || '')}" ${f.step ? `step="${f.step}"` : ''} autocomplete="off">${oneri}</div>`;
    };
    const html = fields.map(f => f.type === 'group'
      ? `<div class="row c${f.cols || 2}">${f.items.map(alan).join('')}</div>`
      : alan(f)).join('');

    root.innerHTML = `<div class="overlay"><div class="modal ${wide ? 'wide' : ''}">
      ${adim ? `<div class="sihirbaz-adim">${Array.from({ length: adim[1] }, (_, i) => `<i class="${i < adim[0] ? 'on' : ''}"></i>`).join('')}<span>Adım ${adim[0]} / ${adim[1]}</span></div>` : ''}
      <h3>${esc(title)}</h3>${desc ? `<div class="desc">${desc}</div>` : '<div style="height:12px"></div>'}
      <div class="fields">${html}</div>${live ? '<div class="modal-live" id="modalLive"></div>' : ''}${extraHTML}
      <div class="foot">${geri ? `<button class="btn ghost" data-geri>${esc(geri)}</button><span style="flex:1"></span>` : ''}<button class="btn" data-x>${esc(vazgec)}</button><button class="btn primary" data-ok>${esc(submit)}</button></div>
    </div></div>`;

    const flat = [];
    fields.forEach(f => f.type === 'group' ? f.items.forEach(g => flat.push(g)) : flat.push(f));
    const close = (v) => { root.innerHTML = ''; document.removeEventListener('keydown', key); resolve(v); };
    const collect = () => {
      const o = {};
      for (const f of flat) {
        const el = $('#f_' + f.k);
        if (!el) continue;
        if (f.type === 'checkbox') o[f.k] = el.checked;
        else if (f.type === 'money') o[f.k] = paraOku(el.value);
        else if (f.type === 'percent' || f.type === 'number') { const t = el.value.trim().replace(',', '.'); o[f.k] = t === '' ? null : (isFinite(parseFloat(t)) ? parseFloat(t) : null); }
        else o[f.k] = el.value.trim();
      }
      return o;
    };
    const ok = async () => {
      const v = collect();
      if (onSubmit) { const r = await onSubmit(v); if (r === false) return; }
      close(v);
    };
    const key = (e) => { if (e.key === 'Escape') close(null); else if (e.key === 'Enter' && e.metaKey) ok(); };
    document.addEventListener('keydown', key);
    root.querySelector('[data-x]').onclick = () => close(null);
    const gb = root.querySelector('[data-geri]');
    if (gb) gb.onclick = () => close({ ...collect(), __geri: true });
    root.querySelector('[data-ok]').onclick = ok;
    root.querySelector('.overlay').onclick = e => { if (e.target.classList.contains('overlay')) close(null); };
    paraAlanlariniBagla(root);
    $$('[data-oneri]', root).forEach(b => b.onclick = () => {
      const inp = document.getElementById(b.dataset.oneriAlan);
      if (!inp) return;
      inp.value = b.dataset.oneri;
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      $$(`[data-oneri-alan="${b.dataset.oneriAlan}"]`, root).forEach(z => z.classList.toggle('on', z === b));
      inp.focus();
    });
    if (live) {
      const kutu = $('#modalLive');
      const tazele = () => { try { kutu.innerHTML = live(collect()) || ''; } catch (_) { kutu.innerHTML = ''; } };
      root.addEventListener('input', tazele);
      root.addEventListener('change', tazele);
      tazele();
    }
    setTimeout(() => { const first = root.querySelector('input,textarea,select'); first?.focus(); if (first?.select) first.select(); }, 60);
  });
}

async function confirmDel(what) {
  return window.api.confirm({ title: 'Silinsin mi?', message: what, detail: 'Bu işlem geri alınamaz.', danger: true });
}

/* ------------------------- kur ------------------------- */
function goldGramTRY() {
  const r = D.rates || {};
  if (!r.goldUsdOz || !r.usdTry) return null;
  return (r.goldUsdOz / 31.1034768) * r.usdTry;
}
function toTRY(amount, cur) {
  if (amount == null) return null;
  if (!cur || cur === 'TRY') return amount;
  const k = kurTL(D.rates || {}, cur);          // dolar, euro, altın, eklediğin her döviz ve kripto
  return k == null ? null : amount * k;
}
/* Ayarlar'daki para birimleri seçim listelerine (birikim, gelir…) eklenir; kayıtlarda kullanılan da kalır */
function kurBirimleriniGuncelle() {
  if (typeof KurKaynak === 'undefined' || !D || !D.settings) return;
  const kullanilan = new Set(KurKaynak.izlenecekler(D));
  const liste = KurKaynak.liste(D.settings), listede = new Set(liste.map(e => e.kod));
  for (const e of liste) {
    if (KurKaynak.CEKIRDEK.includes(e.kod)) continue;
    const t = KurKaynak.tanim(e);
    CUR_NAME[e.kod] = t.ad; CUR[e.kod] = t.sembol || e.kod;
  }
  for (const k of Object.keys(CUR_NAME)) if (k !== 'TRY' && !KurKaynak.CEKIRDEK.includes(k) && !listede.has(k) && !kullanilan.has(k)) { delete CUR_NAME[k]; delete CUR[k]; }
}


/* ============================================================
   RESMİ TATİLLER VE OKUL TAKVİMİ  (gömülü, kullanıcı verisi değil)
   Kaynaklar: MEB 2026-2027 çalışma takvimi · resmi tatil listeleri
   ============================================================ */
const TATIL_TAKVIMI = [
  // ---- 2026 resmi/dini tatiller
  { ad: 'Yılbaşı', bas: '2026-01-01', bit: '2026-01-01', tur: 'resmi' },
  { ad: 'Ramazan Bayramı', bas: '2026-03-19', bit: '2026-03-22', tur: 'dini', not: '19 Mart arife, öğleden sonra' },
  { ad: 'Ulusal Egemenlik ve Çocuk Bayramı', bas: '2026-04-23', bit: '2026-04-23', tur: 'resmi' },
  { ad: 'Emek ve Dayanışma Günü', bas: '2026-05-01', bit: '2026-05-01', tur: 'resmi' },
  { ad: 'Gençlik ve Spor Bayramı', bas: '2026-05-19', bit: '2026-05-19', tur: 'resmi' },
  { ad: 'Kurban Bayramı', bas: '2026-05-26', bit: '2026-05-30', tur: 'dini', not: '26 Mayıs arife, öğleden sonra' },
  { ad: 'Demokrasi ve Milli Birlik Günü', bas: '2026-07-15', bit: '2026-07-15', tur: 'resmi' },
  { ad: 'Zafer Bayramı', bas: '2026-08-30', bit: '2026-08-30', tur: 'resmi' },
  { ad: 'Cumhuriyet Bayramı', bas: '2026-10-28', bit: '2026-10-29', tur: 'resmi', not: '28 Ekim öğleden sonra' },
  // ---- 2027 resmi/dini tatiller
  { ad: 'Yılbaşı', bas: '2027-01-01', bit: '2027-01-01', tur: 'resmi' },
  { ad: 'Ramazan Bayramı', bas: '2027-03-08', bit: '2027-03-11', tur: 'dini', not: '8 Mart arife, öğleden sonra' },
  { ad: 'Ulusal Egemenlik ve Çocuk Bayramı', bas: '2027-04-23', bit: '2027-04-23', tur: 'resmi' },
  { ad: 'Emek ve Dayanışma Günü', bas: '2027-05-01', bit: '2027-05-01', tur: 'resmi' },
  { ad: 'Kurban Bayramı', bas: '2027-05-15', bit: '2027-05-19', tur: 'dini', not: '15 Mayıs arife · 19 Mayıs aynı zamanda Gençlik ve Spor Bayramı' },
  { ad: 'Demokrasi ve Milli Birlik Günü', bas: '2027-07-15', bit: '2027-07-15', tur: 'resmi' },
  { ad: 'Zafer Bayramı', bas: '2027-08-30', bit: '2027-08-30', tur: 'resmi' },
  { ad: 'Cumhuriyet Bayramı', bas: '2027-10-28', bit: '2027-10-29', tur: 'resmi', not: '28 Ekim öğleden sonra' },
  // ---- MEB 2026-2027 okul takvimi
  { ad: 'Okullar açılıyor', bas: '2026-09-14', bit: '2026-09-14', tur: 'okul' },
  { ad: '1. Ara Tatil', bas: '2026-11-16', bit: '2026-11-20', tur: 'okul' },
  { ad: 'Yarıyıl (sömestr) tatili', bas: '2027-01-25', bit: '2027-02-05', tur: 'okul' },
  { ad: '2. dönem başlıyor', bas: '2027-02-08', bit: '2027-02-08', tur: 'okul' },
  { ad: '2. Ara Tatil', bas: '2027-03-08', bit: '2027-03-12', tur: 'okul' },
  { ad: 'Okullar kapanıyor — yaz tatili', bas: '2027-06-25', bit: '2027-06-25', tur: 'okul' }
];
const TATIL_TUR = { resmi: ['red', 'Resmî tatil'], dini: ['green', 'Dini bayram'], okul: ['teal', 'Okul takvimi'] };

/* Belirli bir güne denk gelen tatilleri döndürür */
function tatilleriBul(isoGun) {
  return TATIL_TAKVIMI.filter(t => isoGun >= t.bas && isoGun <= t.bit);
}
/* Bir ay aralığındaki tatiller */
function ayinTatilleri(yil, ay) {
  const bas = toISO(new Date(yil, ay, 1));
  const bit = toISO(new Date(yil, ay + 1, 0));
  return TATIL_TAKVIMI.filter(t => !(t.bit < bas || t.bas > bit));
}
/* Bugünden sonraki ilk N tatil */
function yaklasanTatiller(gunSayisi) {
  const bugun = toISO(today0());
  const sinir = toISO(new Date(Date.now() + gunSayisi * DAY));
  return TATIL_TAKVIMI.filter(t => t.bit >= bugun && t.bas <= sinir)
    .sort((x, y) => x.bas.localeCompare(y.bas));
}

/* ------------------------- kur değişimi ------------------------- */
/* 1 birimin TL karşılığı — 'usd' 'eur' 'gbp' 'gold' ya da kod ('JPY', 'BTC'…); hesap src/kur-kaynak.js'te */
function kurTL(r, anahtar) { return KurKaynak.kurTL(r, anahtar); }
/* Kurun gösterileceği birim — Ayarlar'da her birim için ₺ ya da $ seçilir (e.birim: 'USD').
   Doların kendisi her zaman ₺ ile gösterilir. */
function kurGosterim(e) { return e && e.birim === 'USD' && KurKaynak.kodNormal(e.kod) !== 'USD' ? 'USD' : 'TRY'; }
/* 1 birimin seçilen birimdeki karşılığı (TRY → ₺, USD → $) */
function kurDeger(r, anahtar, birim) {
  const tl = kurTL(r, anahtar);
  if (tl == null || birim !== 'USD') return tl;
  const usd = kurTL(r, 'USD');
  return usd ? tl / usd : null;
}
function kurYaz(v, birim) { return (birim === 'USD' ? '$' : '₺') + fmtNum(v, KurKaynak.ondalik(v)); }
/* Şimdiki kur ile ~24 saat öncekini karşılaştırır (birim verilirse o birim cinsinden) */
function kurDegisim(anahtar, birim) {
  const r = D.rates || {};
  const simdi = kurDeger(r, anahtar, birim);
  const g = Array.isArray(r.gecmis) ? r.gecmis : [];
  if (simdi == null || g.length < 2) return null;
  const esik = Date.now() - 20 * 3600 * 1000;
  let ref = null;
  for (let i = g.length - 1; i >= 0; i--) { if (g[i].t <= esik) { ref = g[i]; break; } }
  if (!ref) ref = g[0];
  const onceki = kurDeger(ref, anahtar, birim);
  if (onceki == null || onceki === 0 || onceki === simdi) return null;
  const fark = simdi - onceki;
  return { fark, yuzde: (fark / onceki) * 100, sure: Date.now() - ref.t };
}
/* Yükseliş/düşüş oku — yeşil yukarı, kırmızı aşağı */
function okRozet(yuzde, buyuk) {
  if (yuzde == null || !isFinite(yuzde) || Math.abs(yuzde) < 0.005) return '';
  const yukari = yuzde > 0;
  const renk = yukari ? 'var(--green)' : 'var(--red)';
  const ok = yukari
    ? '<path d="M7 3.2 L11.4 8.4 H8.9 V11.6 H5.1 V8.4 H2.6 Z"/>'
    : '<path d="M7 11.6 L2.6 6.4 H5.1 V3.2 H8.9 V6.4 H11.4 Z"/>';
  return `<span class="ok-rozet${buyuk ? ' buyuk' : ''}" style="color:${renk}">
    <svg viewBox="0 0 14 14" width="${buyuk ? 11 : 9}" height="${buyuk ? 11 : 9}" fill="currentColor">${ok}</svg>
    ${fmtNum(Math.abs(yuzde), 2)}%</span>`;
}

/* ------------------------- kredi kartı matematiği -------------------------
   Kademeli akdi faiz (hesap özeti borcuna göre) — TCMB azami oranları; İş Bankası da bunları uygular:
   1 Ocak 2027'den itibaren: <40.000 %3,08 | 40.000–200.000 %3,58 | >200.000 %4,08   (Resmî Gazete 18.12.2026, Tebliğ 2026/14)
   1 Aralık 2026'dan itibaren: <30.000 %3,08 | 30.000–180.000 %3,58 | >180.000 %4,08
     ikisinde de gecikme = akdi + %0,30 · nakit avans akdi %4,08, gecikme %4,38
   Öncesi: <30.000 %3,25 | 30.000–180.000 %3,75 | >180.000 %4,25 · nakit %4,25
   Paraf Esnaf (ticari kart, Halkbank ücret tablosu 01.12.2026): borca bakılmadan akdi ve nakit avans %4,08, gecikme %4,38;
     KKDF yok, yalnız BSMV %5 · asgari limitten bağımsız %20 · son ödeme kesimden 5 gün sonra.
   Oranlar aylıktır, vergiler hariçtir (faizin üstüne eklenir; bireysel kartta KKDF %15 + BSMV %15, çarpan 1,30).
   Her dönem "bas" tarihinden itibaren geçerlidir; faiz, ödenmeyen borcun son ödeme tarihine göre seçilir. */
const FAIZ_2026_12 = { bas: '2026-12-01',
  kademe: [{ ust: 30000, oran: 3.08 }, { ust: 180000, oran: 3.58 }, { ust: null, oran: 4.08 }], nakit: 4.08, gecikmeEk: 0.30, nakitGecikme: 4.38 };
const FAIZ_2027_01 = { ...FAIZ_2026_12, bas: '2027-01-01',
  kademe: [{ ust: 40000, oran: 3.08 }, { ust: 200000, oran: 3.58 }, { ust: null, oran: 4.08 }] };
const FAIZ_ONCE = { bas: null,
  kademe: [{ ust: 30000, oran: 3.25 }, { ust: 180000, oran: 3.75 }, { ust: null, oran: 4.25 }], nakit: 4.25, gecikmeEk: 0, nakitGecikme: 4.25 };
/* kkdf / bsmv / asgari / sonOdemeGun yazılı değilse genel ayarlar ve bireysel kart kuralları geçerlidir */
const BANKA = {
  isbank: { ad: 'İş Bankası · Maximum', secenek: 'İş Bankası — Maximum (kademeli)', donemler: [FAIZ_2027_01, FAIZ_2026_12, FAIZ_ONCE] },
  parafesnaf: { ad: 'Halkbank · Paraf Esnaf', secenek: 'Halkbank — Paraf Esnaf (ticari)', kkdf: 0, bsmv: 5, asgari: 20, sonOdemeGun: 5, donemler: [
    { bas: '2026-12-01', kademe: [{ ust: null, oran: 4.08 }], nakit: 4.08, gecikmeEk: 0.30, nakitGecikme: 4.38 },
    { bas: null, kademe: [{ ust: null, oran: 4.25 }], nakit: 4.25, gecikmeEk: 0.30, nakitGecikme: 4.55 }] },
  tcmb: { ad: 'TCMB azami oran', secenek: 'TCMB azami oran', donemler: [FAIZ_2027_01, FAIZ_2026_12, { bas: null, kademe: [{ ust: null, oran: 3.25 }], nakit: 3.25, gecikmeEk: 0, nakitGecikme: 3.25 }] },
  manuel: { ad: 'Elle girilen oranlar', secenek: 'Oranları kendim gireceğim', kademe: null, nakit: null, gecikmeEk: 0 }
};
const BANKA_SECENEK = Object.entries(BANKA).map(([k, b]) => [k, b.secenek]);

/* kartın faiz şeması, verilen tarihte geçerli oranlarla (tarih yoksa bugün) */
function semaOf(c, iso) {
  const b = BANKA[c && c.bank] || BANKA.isbank;
  if (!b.donemler) return b;
  const t = iso || (typeof toISO === 'function' ? toISO(today0()) : '9999-12-31');
  const d = b.donemler.find(z => z.bas == null || t >= z.bas) || b.donemler[b.donemler.length - 1];
  return { ...b, ...d };
}
/* faizin üstüne eklenen vergiler: ticari kartta şemadan, bireyselde genel ayarlardan */
function kartVergi(c) {
  const b = BANKA[c && c.bank] || BANKA.isbank, s = D.settings || {};
  const kkdf = b.kkdf != null ? b.kkdf : Number(s.kkdf) || 0, bsmv = b.bsmv != null ? b.bsmv : Number(s.bsmv) || 0;
  return { kkdf, bsmv, carpan: 1 + (kkdf + bsmv) / 100 };
}

function akdiOraniBul(c, borc, iso) {
  if (c && c.akdiRate != null && c.akdiRate !== '') return Number(c.akdiRate);
  const sema = semaOf(c, iso);
  if (!sema.kademe) return Number(D.settings.akdiRate) || 3.08;
  for (const k of sema.kademe) if (k.ust === null || borc < k.ust) return k.oran;
  return sema.kademe[sema.kademe.length - 1].oran;
}

/* Bir taksit planını normalize eder.
   Kullanıcı "toplam tutar + taksit sayısı + ödenen taksit" girer;
   aylık tutar ve kalan buradan çıkar. */

/* ---- ay anahtarı (YYYY-MM) yardımcıları: taksit/ödeme ayı çapası ---- */
function ayAnahtar(d) {
  const x = (typeof d === 'string') ? new Date((d.length === 7 ? d + '-01' : d) + 'T00:00:00') : new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`;
}
function buAyKey() { return ayAnahtar(today0()); }
function ayKaydir(k, n) { const [y, m] = String(k).split('-').map(Number); return ayAnahtar(new Date(y, (m - 1) + n, 1)); }
function ayFarki(a, b) {
  const [ay, am] = String(a).split('-').map(Number), [by, bm] = String(b).split('-').map(Number);
  return (by - ay) * 12 + (bm - am);
}
function ayEtiketi(k) { const [y, m] = String(k).split('-').map(Number); return `${AY_KISA[m - 1]} ${y}`; }
/* seçim kutusu için ay listesi: geriye ve ileriye */
function aySecenekleri(ref, geri = 6, ileri = 36) {
  const simdi = ref || buAyKey(), out = [];
  for (let i = -geri; i <= ileri; i++) {
    const k = ayKaydir(simdi, i);
    out.push([k, ayEtiketi(k) + (i === 0 ? '  ·  bu ekstre' : i === 1 ? '  ·  gelecek ekstre' : i < 0 ? '  ·  geçmiş' : '')]);
  }
  return out;
}

/* Taksit iki şekilde girilebilir:
   giris='aylik'  → tutar = her ay ödenen taksit (ekstrende yazan rakam)
   giris='toplam' → tutar = alışverişin toplam tutarı
   Eski kayıtlarda yalnızca 'toplam' alanı vardı; o da desteklenir.

   sonrakiAy (YYYY-MM) = henüz ÖDENMEMİŞ ilk taksidin düştüğü ay.
   Bu ayınkini zaten ödediysen sonrakiAy gelecek aydır ve taksit bu
   dönem borcuna yazılmaz. Geçmiş bir ay seçilirse taksit gecikmiştir
   ve bu döneme düşer. */
function taksitNormal(t, refAy) {
  const adet = Math.max(1, Math.round(Number(t.adet) || 1));
  const odenen = Math.min(adet, Math.max(0, Math.round(Number(t.odenen) || 0)));
  let aylik, toplam;
  if (t.giris === 'aylik') {
    aylik = Math.max(0, Number(t.tutar != null ? t.tutar : t.aylik) || 0);
    toplam = aylik * adet;
  } else {
    toplam = Math.max(0, Number(t.toplam != null ? t.toplam : t.tutar) || 0);
    aylik = toplam / adet;
  }
  const kalanAdet = adet - odenen;
  const bitti = kalanAdet === 0;

  const simdi = refAy || buAyKey();          // kartın açık ekstre dönemi (yoksa içinde bulunduğumuz ay)
  const sonrakiAy = t.sonrakiAy || simdi;
  const ofset = ayFarki(simdi, sonrakiAy);        // 0 = bu ay · 1 = gelecek ay · <0 = gecikmiş
  const gecikmis = !bitti && ofset < 0;

  /* Kalan taksitleri önümüzdeki 12 aya dağıt. Tarihi geçmiş taksitler
     bu aya yığılır — gecikmişsen bu dönem birden fazla taksit ödersin. */
  const dagilim = new Array(12).fill(0);
  let tasan = 0;
  for (let j = 0; j < kalanAdet; j++) {
    const k = Math.max(0, ofset + j);
    if (k < 12) dagilim[k]++; else tasan++;
  }
  const buAyAdet = bitti ? 0 : dagilim[0];
  const buAy = aylik * buAyAdet;
  const sonIndeks = bitti ? null : Math.max(0, ofset + kalanAdet - 1);

  return {
    ...t, toplam, adet, odenen, aylik, kalanAdet, bitti,
    odenenTutar: aylik * odenen,
    kalanTutar: aylik * kalanAdet,
    buAy, buAyAdet, sonrakiAy, ofset, gecikmis, dagilim, tasan,
    gecikmisAdet: gecikmis ? Math.min(kalanAdet, -ofset) : 0,
    /* son taksidin düştüğü ay */
    sonAy: bitti ? null : ayKaydir(simdi, sonIndeks)
  };
}

/* ============================================================
   BORÇ & ALACAK — çok aylık plan modeli
   "3 ay boyunca 500₺ alacağım" / "6 ay boyunca 500₺ ödeyeceğim"
   ============================================================ */
const AY_KISA = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];

/* aynı gün, n ay sonrası — ayın son gününü taşırmaz (31 Ocak + 1 ay = 28/29 Şubat) */
function ayEkle(iso, n) {
  const d = parseD(iso);
  if (!d) return null;
  const gun = d.getDate();
  const x = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const sonGun = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate();
  x.setDate(Math.min(gun, sonGun));
  return toISO(x);
}

/* Borç / alacak — tutar bazlı hareket defteri.
   toplam  = aylık × ay sayısı  (ya da doğrudan girilen toplam tutar)
   tahsil  = Σ hareketler  (kısmi tahsilat/ödeme serbest: 30.000'in 15.000'i gibi)
   kalan   = toplam − tahsil
   Takvim, tahsil edilen tutarı aylara sırayla dağıtır; yarım kalan ay "kısmi" görünür. */
function borcNormalHam(b) {
  const adet = Math.max(1, Math.round(Number(b.adet) || 1));
  const aylik = b.giris === 'toplam'
    ? Math.max(0, Number(b.toplamTutar) || 0) / adet
    : Math.max(0, Number(b.aylik) || 0);
  const toplam = aylik * adet;
  const hareketler = Array.isArray(b.hareketler)
    ? b.hareketler.slice().sort((x, y) => (y.at || 0) - (x.at || 0)) : [];
  const tahsil = Array.isArray(b.hareketler)
    ? hareketler.reduce((a, h) => a + (Number(h.tutar) || 0), 0)
    : aylik * Math.max(0, Math.round(Number(b.odenen) || 0));
  const kalanTutar = Math.max(0, toplam - tahsil);
  const fazla = Math.max(0, tahsil - toplam);
  const bitti = kalanTutar <= 0.005;
  const tamAy = aylik > 0 ? Math.min(adet, Math.floor((tahsil + 0.005) / aylik)) : adet;
  const odenen = bitti ? adet : tamAy;                        // tamamen karşılanan ay sayısı
  const kismi = bitti ? 0 : Math.max(0, tahsil - tamAy * aylik); // sıradaki aya yatan kısım
  const kalanAdet = adet - odenen;
  const siradakiKalan = bitti ? 0 : Math.min(kalanTutar, aylik - kismi);
  const cur = b.currency || 'TRY';
  const sonrakiTarih = (!bitti && b.baslangic) ? ayEkle(b.baslangic, odenen) : null;
  const bitisTarihi = b.baslangic ? ayEkle(b.baslangic, adet - 1) : null;
  const gun = sonrakiTarih ? daysTo(sonrakiTarih) : null;
  const kur = toTRY(1, cur);
  /* Aylık plan (fatura, taksit…): toplamın hepsi değil, yalnızca VADESİ GELEN aylar borç/alacak sayılır.
     vadeAdet = bu ay dahil vadesi gelmiş taksit sayısı. Geçmiş ayı ödemediysen o da eklenir.
     Tek seferlik kayıtta tutarın tamamı sayılır. */
  const planMi = adet > 1;
  let vadeAdet, gecikenAdet;
  if (!planMi) { vadeAdet = 1; gecikenAdet = (b.baslangic && daysTo(b.baslangic) < 0) ? 1 : 0; }
  else if (b.baslangic) {
    vadeAdet = Math.max(0, Math.min(adet, ayFarki(ayAnahtar(b.baslangic), buAyKey()) + 1));
    gecikenAdet = 0;
    for (let j = 0; j < adet; j++) { if (daysTo(ayEkle(b.baslangic, j)) < 0) gecikenAdet++; else break; }
  } else { vadeAdet = Math.min(adet, tamAy + 1); gecikenAdet = 0; }
  const buAyKalan = bitti ? 0 : Math.max(0, aylik * vadeAdet - tahsil);       // şu an ödenmesi gereken
  const gecikenTutar = bitti ? 0 : Math.max(0, aylik * gecikenAdet - tahsil); // tarihi geçmiş kısım
  const gelecekTutar = Math.max(0, kalanTutar - buAyKalan);                   // sonraki aylara düşen
  const buAyTamam = planMi && !bitti && buAyKalan <= 0.005;
  return {
    ...b, aylik, adet, odenen, kalanAdet, bitti, currency: cur, hareketler,
    toplam, tahsil, kalanTutar, fazla, kismi, siradakiKalan,
    planMi, vadeAdet, buAyKalan, gecikenTutar, gelecekTutar, buAyTamam,
    vadeliTRY: kur == null ? 0 : buAyKalan * kur,
    gelecekTRY: kur == null ? 0 : gelecekTutar * kur,
    odenenTutar: tahsil,
    yuzde: toplam > 0 ? Math.min(100, (tahsil / toplam) * 100) : 100,
    aylikTRY: kur == null ? 0 : aylik * kur,
    kalanTRY: kur == null ? 0 : kalanTutar * kur,
    siradakiTRY: kur == null ? 0 : siradakiKalan * kur,
    sonrakiTarih, bitisTarihi, gun,
    gecikmis: !bitti && gecikenTutar > 0.005,
    alacakMi: b.yon !== 'borc'
  };
}

/* ============================================================
   ALACAK DURUMU — tarihi gelse bile alamayabilirsin
   b.durum (yalnızca alacaklarda):
     'normal'     bekleniyor — vadesi gelince hesaplara katılır (varsayılan)
     'supheli'    alamayabilirim — kayıt açık kalır ama net varlık, aylık akış,
                  takvim ve "bu ay alacak" toplamlarına KATILMAZ
     'vazgecildi' alamadım — kapanır, kalan tutar "tahsil edilemedi" sayılır
   b.ertelemeler = [{ at, eski, yeni, not }] — vade ileri alındıkça kaydedilir
   ============================================================ */
function borcNormal(b) {
  const n = borcNormalHam(b);
  if (!n.alacakMi || n.bitti) return { ...n, ertelemeSay: (b.ertelemeler || []).length };
  const durum = b.durum || 'normal';
  const ek = { ertelemeSay: (b.ertelemeler || []).length, durum };
  if (durum === 'vazgecildi') {
    return { ...n, ...ek, vazgecildi: true, tahsilEdilemeyen: n.kalanTutar, bitti: true, gecikmis: false,
      buAyKalan: 0, gecikenTutar: 0, gelecekTutar: 0, vadeliTRY: 0, gelecekTRY: 0, siradakiTRY: 0,
      buAyTamam: false, sonrakiTarih: null, gun: null };
  }
  if (durum === 'supheli') {
    return { ...n, ...ek, supheli: true, gecikmisAsil: n.gecikmis, gecikmis: false, vadeliTRY: 0, gelecekTRY: 0 };
  }
  return { ...n, ...ek };
}
/* vadesi geldi mi (bugün ya da geçmiş) — tahsil bekleyen */
function alacakVadesiGeldi(n) {
  if (n.bitti || n.supheli || !n.alacakMi) return false;
  if (n.gecikmis) return true;
  return !!(n.sonrakiTarih && daysTo(n.sonrakiTarih) <= 0);
}
/* şu an tahsil edilmesi beklenen tutar */
function alacakBeklenen(n) {
  if (n.bitti) return 0;
  if (n.planMi) return n.buAyKalan > 0.005 ? n.buAyKalan : (n.siradakiKalan || n.kalanTutar);
  return n.kalanTutar;
}

async function alacakErtele(b) {
  const n = borcNormal(b);
  const eski = n.sonrakiTarih || b.baslangic || toISO(today0());
  const varsayilan = toISO(new Date(Math.max(today0().getTime(), parseD(eski) ? parseD(eski).getTime() : 0) + 7 * 864e5));
  const r = await modal({
    title: `${b.kisi || 'Alacak'} · Ertele`,
    desc: `${n.planMi ? 'Sıradaki taksit' : 'Vade'} şu an <b class="hl">${fmtShort(eski)}</b>${n.gecikmis ? ' (tarihi geçti)' : ''}. Yeni tarihi seç${n.planMi ? '; sonraki aylar da aynı aralıkla kayar' : ''}. Tutar değişmez.`,
    fields: [
      { k: 'yeni', label: 'Yeni tarih', type: 'date', v: varsayilan },
      { k: 'not', label: 'Not', v: '', ph: 'Ay sonunda verecekmiş, maaşı yatınca…' }
    ],
    submit: 'Ertele',
    onSubmit: (v) => { if (!v.yeni) { toast('Tarih gerekli', 'err'); return false; } }
  });
  if (!r) return;
  const onceki = { baslangic: b.baslangic, ertelemeler: (b.ertelemeler || []).slice() };
  b.baslangic = n.planMi ? ayEkle(r.yeni, -n.odenen) : r.yeni;
  b.ertelemeler = (b.ertelemeler || []).concat({ at: Date.now(), eski, yeni: r.yeni, not: r.not || '' });
  touch();
  toastGeriAl(`${b.kisi || 'Alacak'} → ${fmtShort(r.yeni)} tarihine ertelendi`, () => {
    b.baslangic = onceki.baslangic; b.ertelemeler = onceki.ertelemeler; touch(); toast('Erteleme geri alındı', 'ok');
  });
}

async function alacakDurum(b) {
  const n = borcNormal(b);
  const kalan = money(n.kalanTutar, n.currency);
  const r = await modal({
    title: `${b.kisi || 'Alacak'} · Durum`,
    desc: `Kalan alacak <b class="hl">${kalan}</b>${n.tahsil > 0.005 ? ` (şimdiye kadar ${money(n.tahsil, n.currency)} alındı)` : ''}. Tarihi gelse bile alamayacağını düşünüyorsan buradan işaretle — hesapların gerçekçi kalsın.`,
    fields: [
      { k: 'durum', label: 'Durum', type: 'select', v: b.durum || 'normal', opts: [
        ['normal', 'Bekliyorum — vadesi gelince hesaplara katılsın'],
        ['supheli', 'Alamayabilirim — açık kalsın ama hesaplarıma katma'],
        ['vazgecildi', 'Alamadım — kapat, kalanı tahsil edilemedi say']] },
      { k: 'not', label: 'Not', v: b.durumNot || '', ph: 'Neden, ne zaman konuşuldu…' }
    ],
    submit: 'Kaydet',
    live: (v) => {
      if (v.durum === 'supheli') return `<div class="ml-not">Net varlıkta, aylık akışta, takvimde ve “bu ay alacak” toplamında ${kalan} sayılmaz. Para gelirse yine “Tahsil ettim” ile işlersin.</div>`;
      if (v.durum === 'vazgecildi') return `<div class="ml-not neg">Kayıt kapanır; ${kalan} “tahsil edilemedi” olarak Kapananlar'da kalır. İstersen sonra yeniden açabilirsin.</div>`;
      return '<div class="ml-not">Normal alacak: vadesi gelince “bu ay alacak” ve net varlığa katılır.</div>';
    }
  });
  if (!r) return;
  const onceki = { durum: b.durum, durumNot: b.durumNot, durumAt: b.durumAt };
  b.durum = r.durum === 'normal' ? undefined : r.durum;
  b.durumNot = r.not || '';
  b.durumAt = Date.now();
  touch();
  const msj = r.durum === 'supheli' ? `${b.kisi}: şüpheli — ${kalan} hesaplara katılmıyor`
    : r.durum === 'vazgecildi' ? `${b.kisi}: kapatıldı — ${kalan} tahsil edilemedi`
    : `${b.kisi}: yeniden bekleniyor`;
  toastGeriAl(msj, () => { Object.assign(b, onceki); if (!onceki.durum) delete b.durum; touch(); toast('Geri alındı', 'ok'); });
}

/* tek tıkla "tahsil ettim": beklenen tutarın tamamı, varsayılan hedefe */
function alacakTahsilEttim(b) {
  const n = borcNormal(b);
  const tutar = yuvarla(alacakBeklenen(n));
  if (tutar <= 0.005) return;
  const simdi = new Date();
  const h = borcHareketUygula(b, { tutar, tarih: toISO(simdi), saat: saatISO(simdi.getTime()),
    hedef: b.varsayilanHedef || 'yok', kalanHedef: b.varsayilanKalanHedef || 'yok',
    not: n.planMi ? `${ayEtiketi(buAyKey())} tahsilatı${n.gecikenTutar > 0.005 ? ' (gecikmiş dahil)' : ''}` : 'Tahsil edildi' });
  if (b.durum === 'supheli') b.durum = undefined;          // para geldiyse artık şüpheli değil
  touch();
  const y = borcNormal(b), nereye = borcHedefEtiket(b.varsayilanHedef);
  toastGeriAl(`${b.kisi}: ${money(tutar, n.currency)} tahsil edildi${nereye ? ' → ' + nereye : ''} · ${y.bitti ? 'alacak kapandı ✓' : 'kalan ' + money(y.kalanTutar, y.currency)}`, () => {
    borcHareketGeriAl(b, h); touch(); toast('Tahsilat geri alındı', 'ok');
  });
}

/* bütün alacaklardan yapılan tahsilatlar — "Tahsil Ettiklerim" */
function tahsilatGecmisi() {
  const out = [];
  for (const inc of (D.incomes || [])) {
    const kur0 = toTRY(1, inc.currency || 'TRY');
    for (const k of (inc.tahsilatlar || [])) out.push({ gelir: inc, b: { kisi: inc.name, id: inc.id }, h: { ...k, hedefEtiket: gelirHedefEtiket(k.hedef) }, cur: k.cur || 'TRY', tl: kur0 == null ? null : (Number(k.tutar) || 0) * kur0 });
  }
  for (const b of (D.borclar || [])) {
    if (b.yon === 'borc') continue;
    const cur = b.currency || 'TRY', kur = toTRY(1, cur);
    for (const h of (b.hareketler || [])) out.push({ b, h, cur, tl: kur == null ? null : (Number(h.tutar) || 0) * kur });
  }
  return out.sort((a, z) => (z.h.at || 0) - (a.h.at || 0));
}
function tahsilatKarti() {
  const l = tahsilatGecmisi();
  if (!l.length) return '';
  const tum = !!UI.tahsilTum;
  const goster = tum ? l : l.slice(0, 10);
  const ayK = (x) => ayAnahtar(new Date(x.h.at || Date.now()));
  const buAy = l.filter(x => ayK(x) === buAyKey());
  const top = (arr) => arr.reduce((a, x) => a + (x.tl || 0), 0);
  const gruplar = [];
  for (const x of goster) { const k = ayK(x); let g = gruplar[gruplar.length - 1]; if (!g || g.k !== k) gruplar.push(g = { k, l: [] }); g.l.push(x); }
  const ayAdi = (k) => { const [y, m] = k.split('-').map(Number);
    const s = new Date(y, m - 1, 1).toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' });
    return s.charAt(0).toLocaleUpperCase('tr-TR') + s.slice(1); };
  return `<div class="card">
    <h3>Tahsil Ettiklerim<span class="sp"></span>
      <span class="muted" style="font-weight:450">bu ay ${money(top(buAy))} · toplam ${money(top(l))}</span></h3>
    ${gruplar.map(g => { const hepsi = l.filter(x => ayK(x) === g.k);
      return `<div class="kh-ay"><span>${ayAdi(g.k)}</span><span class="num">${hepsi.length} tahsilat · ${money(top(hepsi))}</span></div>
      ${g.l.map(({ b, h, cur, gelir }) => { const et = gelir ? h.hedefEtiket : borcHedefEtiket(h.hedef);
        return `<div class="item tahsil-satir">
          <div class="yon-ok al"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg></div>
          <div class="body">
            <div class="t">${esc(b.kisi || 'Alacak')}${gelir ? '<span class="tag green">gelir</span>' : '<span class="tag">alacak</span>'}${h.eski ? '<span class="tag">eski kayıt</span>' : ''}${h.etkiKayip ? '<span class="tag orange">para hareketi yok</span>' : ''}</div>
            <div class="m"><span>${tarihSaat(h.at)}</span><span>${et ? '→ ' + esc(et) : 'sadece kayıt'}</span>${h.not ? `<span>${esc(h.not)}</span>` : ''}</div>
          </div>
          <div class="num" style="font-size:15px;font-weight:600;color:var(--green)">+${money(h.tutar, cur)}</div>
          <div class="acts">${gelir ? `<button class="btn sm ghost" data-gtsil="${b.id}|${h.id}" style="color:#ff8d85">Sil</button>` : `<button class="btn sm ghost" data-bhedit="${b.id}|${h.id}">Düzenle</button>
            <button class="btn sm ghost" data-bhdel="${b.id}|${h.id}" style="color:#ff8d85">Sil</button>`}</div>
        </div>`; }).join('')}`; }).join('')}
    ${l.length > 10 ? `<button type="button" class="btn sm ghost kh-tum" id="tahsilTum">${tum ? 'Daha az göster' : `Tümünü göster (${l.length})`}</button>` : ''}
  </div>`;
}

/* Önümüzdeki N ayın borç/alacak yükü. Geciken taksitler bu aya düşer.
   Kısmen tahsil edilmiş ay yalnızca kalan kısmıyla sayılır. */
function borcTakvimi(kayitlar, aySayisi = 12) {
  const bugun = today0();
  const kova = [];
  for (let i = 0; i < aySayisi; i++) {
    const d = new Date(bugun.getFullYear(), bugun.getMonth() + i, 1);
    kova.push({ ay: AY_KISA[d.getMonth()], yil: d.getFullYear(), y: d.getFullYear(), m: d.getMonth(), alacak: 0, borc: 0, adet: 0, simdi: i === 0 });
  }
  for (const n of kayitlar) {
    if (n.bitti || n.supheli) continue;            // şüpheli alacak hesaba katılmaz
    const kur = n.aylik > 0 ? n.aylikTRY / n.aylik : 0;
    for (let j = n.odenen; j < n.adet; j++) {
      const tutar = (j === n.odenen ? n.aylik - n.kismi : n.aylik) * kur;
      if (tutar <= 0.005) continue;
      let k;
      if (n.baslangic) {
        const d = parseD(ayEkle(n.baslangic, j));
        k = (d.getFullYear() - bugun.getFullYear()) * 12 + (d.getMonth() - bugun.getMonth());
      } else {
        k = j - n.odenen;      // tarih yoksa bu aydan itibaren sırala
      }
      if (k < 0) k = 0;        // geçmişte kalan ödenmemiş taksit → bu ay
      if (k >= kova.length) continue;
      kova[k][n.alacakMi ? 'alacak' : 'borc'] += tutar;
      kova[k].adet++;
    }
  }
  for (const k of kova) k.net = k.alacak - k.borc;
  return kova;
}

/* Gelir görünümü ve panel için tek noktadan özet */
function borcOzet() {
  const hepsi = (D.borclar || []).map(borcNormal);
  const acik = hepsi.filter(b => !b.bitti);
  const takvim = borcTakvimi(acik, 12);
  const buAy = takvim[0] || { alacak: 0, borc: 0, net: 0 };
  return {
    hepsi, acik,
    alacaklar: hepsi.filter(b => b.alacakMi && !b.bitti),
    borclar: hepsi.filter(b => !b.alacakMi && !b.bitti),
    kapanan: hepsi.filter(b => b.bitti),
    takvim,
    buAyAlacak: buAy.alacak,
    buAyBorc: buAy.borc,
    buAyNet: buAy.net,
    // aylık planlarda yalnızca vadesi gelen kısım — 12 aylık faturanın tamamı bugünkü borç sayılmaz
    toplamAlacak: acik.filter(b => b.alacakMi).reduce((a, b) => a + b.vadeliTRY, 0),
    toplamBorc: acik.filter(b => !b.alacakMi).reduce((a, b) => a + b.vadeliTRY, 0),
    gelecekAlacak: acik.filter(b => b.alacakMi).reduce((a, b) => a + b.gelecekTRY, 0),
    gelecekBorc: acik.filter(b => !b.alacakMi).reduce((a, b) => a + b.gelecekTRY, 0),
    gecikmis: acik.filter(b => b.gecikmis)
  };
}

/* ============================================================
   KART VERİ DÜZELTMESİ (tek sefer)
   Eski sürüm "güncel nakit borcu"nu sabit bir rakam olarak saklıyordu. Ödeme
   "Eksik Alanı Doldur" ile sonradan girildiğinde bu rakam güncellenmiyor, aradaki
   fark hayali bir "kesim sonrası harcama"ya dönüşüyor ve toplam borç düşmüyordu.
   Artık nakit borcu hesaplanıyor; burada eski kayıtlar yeni modele taşınır.
   ============================================================ */
function odemeKatki(p) {
  if (p.tur === 'karta') return { odenen: 0, karta: Number(p.tutar) || 0 };
  const o = p.uygulanan && p.uygulanan.odenen != null ? Number(p.uygulanan.odenen) : Number(p.tutar);
  return { odenen: Number(o) || 0, karta: 0 };
}
function borcGocu(b) {
  b.hareketler = [];
  const aylik = Math.max(0, Number(b.aylik) || 0);
  const ay = Math.max(0, Math.round(Number(b.odenen) || 0));
  if (ay > 0 && aylik > 0) {
    b.hareketler.push({ id: uid(), at: b.createdAt || Date.now(), tutar: yuvarla(aylik * ay),
      not: `Önceden tamamlanan ${ay} ay`, hedef: 'yok', bag: {}, eski: true });
  }
  b.odenenEski = b.odenen;
  b.odenen = 0;
}

/* ------------------------- tarih + saat ------------------------- */
function saatISO(ms) { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; }
function zamanBirlestir(tarih, saat, yedek) {
  const t = tarih || toISO(yedek != null ? new Date(yedek) : new Date());
  const s = /^\d{1,2}:\d{2}$/.test(saat || '') ? saat : (yedek != null ? saatISO(yedek) : saatISO(Date.now()));
  const d = new Date(`${t}T${s.padStart(5, '0')}:00`);
  return isNaN(d) ? Date.now() : d.getTime();
}
function tarihSaat(ms) {
  const d = new Date(ms);
  return d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' }) + ' · ' + saatISO(ms);
}

/* ============================================================
   KREDİ KARTI — ortak yardımcılar (kart mantığı src/kart.js içinde)
   ============================================================ */
function kartSayi(v) { return (v == null || v === '' || !isFinite(v)) ? null : Number(v); }

const yuvarla = (n) => Math.round((Number(n) || 0) * 100) / 100;

/* harcama kategorileri: 01b-kategori.js */


function nextOccurrence(dateStr, yearly) {
  const d = parseD(dateStr);
  if (!d) return null;
  if (!yearly) return dateStr;
  const t = today0();
  const n = new Date(t.getFullYear(), d.getMonth(), d.getDate());
  if (n < t) n.setFullYear(n.getFullYear() + 1);
  return toISO(n);
}
function advanceCycle(dateStr, cycle) {
  let d = parseD(dateStr); if (!d) return dateStr;
  const t = today0(); let guard = 0;
  while (d < t && guard++ < 120) {
    if (cycle === 'yearly') d.setFullYear(d.getFullYear() + 1);
    else if (cycle === 'weekly') d.setDate(d.getDate() + 7);
    else if (cycle === 'quarterly') d.setMonth(d.getMonth() + 3);
    else d.setMonth(d.getMonth() + 1);
  }
  return toISO(d);
}
