'use strict';
/* ============================================================
   ⌘K — HER YERDE ARA
   Görevler, notlar, önemli günler, kart işlemleri, cüzdan, krediler, abonelikler,
   fiyat takibi, birikimler, gelirler, borç/alacak, mal varlıkları. Kasa (şifreli) aranmaz.
   Tutar da aranabilir: "1250" → 1.250 ₺ civarındaki kayıtlar.
   ↑↓ seç · Enter git · Esc kapat
   ============================================================ */
const ARAMA_TUR = {
  gorev: ['✓', 'Görev'], not: ['✎', 'Not'], gun: ['★', 'Önemli gün'], kart: ['▤', 'Kart işlemi'], nakit: ['₺', 'Cüzdan'],
  kredi: ['⌂', 'Kredi'], abonelik: ['↻', 'Abonelik'], fiyat: ['◎', 'Fiyat takibi'], birikim: ['◈', 'Birikim'],
  gelir: ['▲', 'Gelir'], borc: ['⇄', 'Borç / alacak'], mal: ['⌂', 'Mal varlığı'], bolum: ['→', 'Bölüm']
};
const aramaKucuk = (s) => String(s || '').toLocaleLowerCase('tr').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i');

function aramaKayitlari() {
  const out = [];
  const ekle = (tur, baslik, alt, git, tutar, at, ac) => out.push({ tur, baslik: String(baslik || '').trim() || ARAMA_TUR[tur][1], alt: alt || '', git, tutar: tutar == null ? null : Number(tutar), at: at || 0, ac });
  VIEWS.filter(x => x.k).forEach(x => ekle('bolum', x.t, 'bölüme git', x.k));
  for (const t of (D.tasks || [])) ekle('gorev', t.title, [t.done ? 'tamamlandı' : t.due ? 'son ' + fmtShort(t.due) : 'açık', t.note || ''].filter(Boolean).join(' · '), 'gorevler', null, t.createdAt);
  const nd = D.notDefteri || {};
  for (const n of (nd.notlar || [])) {
    const m = String(n.metin || '').replace(/\s+/g, ' ').trim();
    ekle('not', n.baslik || m.slice(0, 50), m.slice(0, 120), 'notlar', null, n.guncelleme, () => { nd.aktif = n.sekme || nd.aktif; UI.notSecili = n.id; UI.nq = ''; });
  }
  for (const e of (D.events || [])) ekle('gun', e.title, `${fmtShort(e.date)}${e.repeatYearly ? ' · her yıl' : ''}`, 'gunler');
  for (const c of (D.cards || [])) {
    for (const r of ((c.defter && c.defter.islemler) || [])) {
      if (!['harcama', 'iade', 'odeme', 'yukleme', 'avans'].includes(r.tur)) continue;
      ekle('kart', r.baslik || kartKayitAd(r), `${c.name || 'Kart'} · ${tarihSaat(r.at)}${r.tur === 'harcama' ? ' · ' + katEtiket(r.kategori) : ' · ' + (KART_TUR[r.tur] || ['', ''])[1]}${kAdet(r) > 1 ? ` · ${kAdet(r)} taksit` : ''}`, 'kart', r.tutar, r.at);
    }
  }
  for (const n of (D.nakitHarcamalar || [])) ekle('nakit', n.baslik || katEtiket(n.kategori), `${n.yon === 'giren' ? 'giren' : 'çıkan'} · ${tarihSaat(n.at)} · ${katEtiket(n.kategori)}`, 'nakit', n.tutar, n.at);
  for (const k of (D.krediler || [])) ekle('kredi', k.ad, [k.banka, (KREDI_TUR[k.tur] || {}).ad, ...(k.paylar || []).map(p => p.kisi + ' payı')].filter(Boolean).join(' · '), 'kredi', k.anapara, k.eklendi, () => { UI.krediAcik = null; });
  for (const s of (D.subs || [])) ekle('abonelik', s.name, `${CYCLE[s.cycle || 'monthly']}${s.active === false ? ' · iptal' : ''}${s.category ? ' · ' + s.category : ''}`, 'abonelik', s.amount);
  for (const w of (D.watches || [])) ekle('fiyat', w.name || w.title || w.url, `${w.currentPrice ? money(w.currentPrice) : ''} ${w.title && w.name ? '· ' + w.title : ''}`, 'fiyat', w.currentPrice, w.createdAt, () => setTimeout(() => ftDetayAc(w.id), 60));
  for (const s of (D.savings || [])) ekle('birikim', s.name, money(Number(s.amount) || 0, s.currency || 'TRY'), 'birikim', s.amount);
  for (const i of (D.incomes || [])) ekle('gelir', i.name, (INC_TYPE[i.type] || ['', ''])[1], 'gelir', i.amount);
  for (const b of (D.borclar || [])) ekle('borc', b.kisi, `${b.yon === 'borc' ? 'borcum' : 'alacağım'}${b.not ? ' · ' + b.not : ''}`, 'gelir', b.toplamTutar != null ? b.toplamTutar : b.aylik);
  for (const d of (D.depozitolar || [])) ekle('borc', depTamAd(d), `${d.yon === 'aldim' ? 'geri vereceğim' : 'geri alacağım'}${d.kisi ? ' · ' + d.kisi : ''}`, 'gelir', d.tutar);
  for (const m of (D.assets || [])) { let n = null; try { n = malNormal(m); } catch (_) {} ekle('mal', m.ad, m.kategori || '', 'mal', n ? n.guncelTRY : m.alisFiyati); }
  return out;
}

function aramaSonuc(q) {
  const s = q.trim();
  if (!s) return [];
  const kelimeler = aramaKucuk(s).split(/\s+/).filter(Boolean);
  const sayi = /^[\d.,\s₺tl]+$/i.test(s) ? paraOku(s.replace(/[₺tl\s]/gi, '')) : null;
  const sonuc = [];
  for (const r of aramaKayitlari()) {
    let puan = 0;
    const b = aramaKucuk(r.baslik), a = aramaKucuk(r.alt);
    if (sayi != null && sayi > 0) {
      if (r.tutar == null || !(r.tutar > 0)) continue;
      const fark = Math.abs(r.tutar - sayi) / sayi;
      if (fark > 0.02) continue;
      puan = 50 - fark * 1000;
    } else {
      if (!kelimeler.every(k => b.includes(k) || a.includes(k))) continue;
      /* başlıkta > kelime başında > kelime içinde */
      const basta = (metin, k) => new RegExp('(^|[\\s·,(/-])' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(metin);
      const tam = (metin, k) => new RegExp('(^|[\\s·,(/-])' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[\\s·,)/-])').test(metin);
      puan = kelimeler.reduce((p, k) => p + (b.startsWith(k) ? 30 : basta(b, k) ? 22 : b.includes(k) ? 15 : basta(a, k) ? 9 : 3) + (tam(b, k) || tam(a, k) ? 6 : 0), 0) + (r.tur === 'bolum' ? 20 : 0);
    }
    puan += r.at ? Math.max(0, 3 - (Date.now() - r.at) / (30 * DAY)) : 0;    // eşitlikte yeniler önce
    sonuc.push({ ...r, puan });
  }
  return sonuc.sort((x, y) => y.puan - x.puan).slice(0, 40);
}

function aramaAc() {
  if ($('#aramaKutu')) return;
  const kok = document.createElement('div');
  kok.className = 'overlay arama-overlay'; kok.id = 'aramaKutu';
  kok.innerHTML = `<div class="arama">
    <input id="aramaGir" placeholder="Ara — görev, not, harcama, kredi, ürün… ya da tutar (1250)" autocomplete="off" spellcheck="false">
    <div class="arama-liste" id="aramaListe"><div class="arama-ipucu">Her şeyde arar · ↑↓ seç · Enter git · Esc kapat</div></div></div>`;
  document.body.appendChild(kok);
  let liste = [], sec = 0;
  const kapat = () => { kok.remove(); document.removeEventListener('keydown', tus, true); };
  const git = (r) => {
    if (!r) return;
    kapat();
    if (r.ac) try { r.ac(); } catch (_) {}
    VIEW = r.git; if (r.tur !== 'not') UI.q = '';
    render();
  };
  const ciz = () => {
    const el = $('#aramaListe');
    if (!liste.length) { el.innerHTML = `<div class="arama-ipucu">${$('#aramaGir').value.trim() ? 'Sonuç yok' : 'Her şeyde arar · ↑↓ seç · Enter git · Esc kapat'}</div>`; return; }
    el.innerHTML = liste.map((r, i) => `<div class="arama-sat ${i === sec ? 'on' : ''}" data-i="${i}">
      <span class="arama-ik">${ARAMA_TUR[r.tur][0]}</span>
      <div class="arama-g"><b>${esc(r.baslik)}</b><span>${esc(r.alt)}</span></div>
      ${r.tutar != null && r.tutar > 0 && r.tur !== 'bolum' ? `<span class="num arama-t">${money(r.tutar)}</span>` : ''}
      <span class="tag">${ARAMA_TUR[r.tur][1]}</span></div>`).join('');
    $$('.arama-sat', el).forEach(d => { d.onclick = () => git(liste[Number(d.dataset.i)]); d.onmouseenter = () => { sec = Number(d.dataset.i); $$('.arama-sat', el).forEach(z => z.classList.toggle('on', z === d)); }; });
    const on = el.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' });
  };
  const tus = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); kapat(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); sec = Math.min(liste.length - 1, sec + 1); ciz(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sec = Math.max(0, sec - 1); ciz(); }
    else if (e.key === 'Enter') { e.preventDefault(); git(liste[sec]); }
  };
  document.addEventListener('keydown', tus, true);
  kok.onclick = (e) => { if (e.target === kok) kapat(); };
  const gir = $('#aramaGir');
  let zaman = null;
  gir.oninput = () => { clearTimeout(zaman); zaman = setTimeout(() => { liste = aramaSonuc(gir.value); sec = 0; ciz(); }, 90); };
  setTimeout(() => gir.focus(), 20);
}
