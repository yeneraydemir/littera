'use strict';
/* ============================================================
   BAŞLAT
   ============================================================ */
(async function init() {
  D = await window.api.getData();
  tabanAyarla();
  abonelikleriIlerlet();
  kartGocHepsi();
  kartKesimBildirimleri().forEach((m, i) => setTimeout(() => toast(m, 'ok'), 700 + i * 900));
  window.api.onDataChanged(d => {
    // kayıt yolda iken gelen veri eski olabilir: kayıtlar bitince taze veri çekilir
    if (KAYIT_BEKLEYEN) { TAZELE_GEREK = true; return; }
    veriBirlestir(d); kartGocHepsi(); notBekleyenUygula(); render(); if (UI.ftd) ftDetayCiz();
  });
  window.api.onMenu(a => {
    if (a === 'export') doExport();
    else if (a === 'import') doImport();
    else if (a === 'lock') { if (VAULT) { lockVault(); toast('Kasa kilitlendi', 'ok'); } }
    else if (a === 'guncelleme-hazir') guncellemeHazir();
    else if (a === 'guncelleme-denetle') gncDenetle();
    else if (typeof a === 'string' && a.startsWith('git:')) { const g = a.slice(4); if (VIEWS.some(x => x.k === g)) { VIEW = g; UI.q = ''; render(); } }
  });
  document.addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey) {
      if (e.key === 'k' && !e.shiftKey && !e.altKey) { e.preventDefault(); if (!$('.overlay')) aramaAc(); return; }
      const map = { '1': 'panel', '2': 'gorevler', '3': 'gunler', '4': 'kart', '5': 'birikim', '6': 'gelir', '7': 'abonelik', '8': 'fiyat', '9': 'kasa' };
      if (map[e.key] && !$('.overlay')) { e.preventDefault(); VIEW = map[e.key]; UI.q = ''; render(); }
      if (e.key === 'n' && !$('.overlay')) {
        e.preventDefault();
        ({ notlar: yeniNot, gorevler: editTask, mal: editMal, gunler: editEvent, kart: () => { const c = (D.cards || [])[0]; c ? kartIslemDuzenle(c.id) : kartSihirbaz(); }, birikim: editSaving, gelir: editIncome, nakit: () => nakitDuzenle(), abonelik: editSub, kredi: () => editKredi(), fiyat: editWatch, panel: editTask }[VIEW] || (() => {}))();
      }
    }
  });
  // kasa açıkken etkinlik olursa kilit sayacını sıfırla
  ['click', 'keydown'].forEach(ev => document.addEventListener(ev, () => { if (VAULT) armVaultTimer(); }, true));
  window.addEventListener('beforeunload', () => window.api.flush());
  render();
  if (tnBekliyor()) tanitimAc();
  gncBasla();
})();
