'use strict';
/* GÜNCELLEME (arayüz) — sağ altta "Yeni sürüm çıktı", Ayarlar'da denetleme. İş ana süreçte: src/guncelle-ana.js */
let GNC = null, GNC_KAPALI = '', GNC_SOR = false;
const gncAyarAcik = () => !(D && D.settings && D.settings.guncellemeBak === false);

function gncMetin(g) {
  return g.durum === 'var' ? `Littera ${g.surum} çıktı` : g.durum === 'iniyor' ? `İndiriliyor… %${g.yuzde || 0}` : g.durum === 'kuruluyor' ? 'Kuruluyor — Littera kapanıp yeniden açılacak'
    : g.durum === 'hata' ? `Güncellenemedi: ${g.hata}` : '';
}
function gncGeldi(g) {
  const once = GNC; GNC = g;
  if (g.durum === 'kuruldu') { if (!once || once.durum !== 'kuruldu') toast(`Littera ${g.simdiki} sürümüne güncellendi`, 'ok'); }
  if (GNC_SOR && ['guncel', 'bakilamadi'].includes(g.durum)) { GNC_SOR = false; toast(g.durum === 'guncel' ? `En yeni sürümü kullanıyorsun (${g.simdiki})` : `Denetlenemedi: ${g.hata}`, g.durum === 'guncel' ? 'ok' : 'warn'); }
  if (g.durum === 'var' && GNC_SOR) { GNC_SOR = false; GNC_KAPALI = ''; }
  gncCiz();
}
function gncCiz() {
  const g = GNC; let el = $('#gncBildirim');
  const goster = g && (['iniyor', 'kuruluyor', 'hata'].includes(g.durum) || (g.durum === 'var' && !tnBekliyor())) && GNC_KAPALI !== g.durum + g.surum;
  const a = $('#gncAyar'); if (a) a.textContent = gncAyarMetni();
  if (!goster) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'gncBildirim'; $('#toasts').appendChild(el); }
  /* indirme sırasında yalnız yüzde değişir */
  if (el.dataset.durum === g.durum) { el.querySelector('.toast-metin').textContent = gncMetin(g); return; }
  el.dataset.durum = g.durum;
  el.className = 'toast geri ' + (g.durum === 'hata' ? 'err' : 'ok');
  el.innerHTML = `<span>${g.durum === 'hata' ? '!' : '⇩'}</span><span class="toast-metin">${esc(gncMetin(g))}</span>
    ${g.durum === 'var' ? '<button type="button" class="toast-geri" data-g="kur">Güncelle</button>' : g.durum === 'hata' ? '<button type="button" class="toast-geri" data-g="elle">Elle indir</button>' : ''}
    ${['var', 'hata'].includes(g.durum) ? '<button type="button" class="toast-kapat" title="Sonra" aria-label="Sonra">×</button>' : ''}`;
  const kur = el.querySelector('[data-g=kur]'), elle = el.querySelector('[data-g=elle]'), kapat = el.querySelector('.toast-kapat');
  if (kur) kur.onclick = gncKur;
  if (elle) elle.onclick = () => window.api.openExternal(g.sayfa);
  if (kapat) kapat.onclick = () => { GNC_KAPALI = g.durum + g.surum; gncCiz(); };
}
async function gncKur() { await window.api.flush(); window.api.guncelleKur(); }
function gncDenetle() {
  if (GNC && !GNC.desteklenir) return toast('Bu cihazda Littera kod klasöründen çalışıyor; güncelleme GitHub\'dan alınmaz', 'warn');
  GNC_SOR = true; window.api.guncelleDenetle();
}
function gncAyarMetni() {
  const g = GNC; if (!g) return '';
  if (!g.desteklenir) return 'Bu cihazda kod klasöründen çalışıyor.';
  return g.durum === 'var' ? `Littera ${g.surum} hazır.` : g.durum === 'bakiliyor' ? 'Denetleniyor…' : gncMetin(g) || (g.bakildi ? `Güncel · son denetleme ${ago(g.bakildi)}` : '');
}
function gncBasla() {
  window.api.onGuncelleme(gncGeldi);
  window.api.guncelleDurum().then(g => { if (g) gncGeldi(g); }).catch(() => {});
}
