'use strict';
/* ============================================================
   HATIRLATMALAR — kart son ödeme, kredi taksiti, abonelik yenileme

   Arayüz önümüzdeki 45 günün hatırlatmalarını hesaplayıp D.hatirlatPlan'a yazar
   ([{ key, at, baslik, govde, git }]). Ana süreç (main.js) birkaç dakikada bir
   bakar; zamanı gelen ve henüz gönderilmemiş olanı macOS bildirimi olarak gönderir,
   D.hatirlatGiden[key]'e işaretler — pencere kapalıyken de çalışır.
   Borç ödenince / asgari kapanınca plan yeniden hesaplanır, hatırlatma kendiliğinden düşer.
   ============================================================ */

function hatirlatAyar() {
  const s = D.settings || {};
  return {
    acik: s.hatirlatAcik !== false,
    gun: Math.max(1, Math.min(10, Math.round(Number(s.hatirlatGun) || 3))),
    kart: s.hatirlatKart !== false, kredi: s.hatirlatKredi !== false, abonelik: s.hatirlatAbonelik !== false,
    gorev: s.hatirlatGorev !== false, depozito: s.hatirlatDepozito !== false
  };
}
/* görevin bitiş anı: tarih + saat; saat yoksa o günün sonu (23:59) */
function gorevBitisAni(t) {
  const d = parseD(t && t.due); if (!d) return null;
  const dk = typeof saatDakika === 'function' ? saatDakika(t.time) : null;
  return dk == null ? new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59).getTime()
    : new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(dk / 60), dk % 60).getTime();
}
/* 'YYYY-MM-DD' günün saat:dk'sı (yerel) */
function hatirlatZaman(iso, gunOnce, saat, dk) {
  const d = parseD(iso); if (!d) return null;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - gunOnce, saat, dk || 0).getTime();
}

function hatirlatPlaniHesapla() {
  const A = hatirlatAyar();
  if (!A.acik) return [];
  const simdi = Date.now(), ufuk = simdi + 45 * DAY, gecmis = simdi - 36 * 3600 * 1000;
  const plan = [];
  const ekle = (key, at, baslik, govde, git, son) => { if (at && at >= gecmis && at <= ufuk) plan.push(son ? { key, at, baslik, govde, git, son } : { key, at, baslik, govde, git }); };

  /* --- kritik görevler: bitişe 4 saat (ya da daha az) kala ve son 1 saat kala ---
     "son" = bitiş anı; ana süreç bitiş geçtiyse göndermez (Mac uykudan geç uyanırsa eski bildirim gelmesin).
     Görev eklendiğinde 1 saatten az kaldıysa yalnız "son 1 saat" gelir (ikisi birden yağmasın). */
  if (A.gorev) for (const t of (D.tasks || [])) {
    if (t.done || t.priority !== 'kritik' || !t.due) continue;
    const bitis = gorevBitisAni(t);
    if (!bitis || bitis <= simdi) continue;
    const ne = t.time ? `${fmtShort(t.due)} ${t.time}` : `${fmtShort(t.due)} gün sonu`;
    const kat = typeof gorevKategori === 'function' && gorevKategori(t) ? ` · ${gorevKategori(t)}` : '';
    if (bitis - HOUR > simdi)
      ekle(`gorev:${t.id}:${bitis}:4`, Math.max(bitis - 4 * HOUR, gecmis + 60000), `⚠ Kritik görev: ${t.title}`,
        `Bitişe 4 saatten az kaldı — ${ne}${kat}`, 'gorevler', bitis);
    ekle(`gorev:${t.id}:${bitis}:1`, bitis - HOUR, `⏰ Son 1 saat: ${t.title}`, `Kritik görevin ${ne} bitiyor${kat}`, 'gorevler', bitis);
  }

  /* --- kredi kartı: asgari ödenmediyse N gün önce ve son gün sabahı --- */
  if (A.kart) for (const c of (D.cards || [])) {
    let x; try { x = kartMotor(c); } catch (_) { continue; }
    for (const e of x.ekstreler) {
      if (!e.kesildi || e.kalanAsgari <= 0.005 || !e.sonOdeme) continue;
      const ad = c.name || 'Kredi kartı';
      const g = `kalan asgari ${money(e.kalanAsgari)} · dönem borcu ${money(Math.max(0, e.kalan))}`;
      ekle(`kart:${c.id}:${e.ay}:${A.gun}`, hatirlatZaman(e.sonOdeme, A.gun, 10), `${ad}: son ödemeye ${A.gun} gün`, `${fmtShort(e.sonOdeme)} son gün — ${g}`, 'kart');
      ekle(`kart:${c.id}:${e.ay}:0`, hatirlatZaman(e.sonOdeme, 0, 9, 30), `${ad}: bugün son ödeme günü`, `${g}. Asgariyi ödemezsen gecikme faizi işler.`, 'kart');
    }
  }

  /* --- krediler: otomatik çekimde 1 gün önce (bakiye yetsin), elle ödemede N gün önce + o gün --- */
  if (A.kredi) for (const o of kredilerHesapli()) {
    if (!o.k.kapandi) for (const s of o.x.plan) {
      if (s.odendi && o.k.otomatik === false) continue;
      if (o.k.otomatik !== false && s.tarih < toISO(today0())) continue;
      const ad = o.k.ad || 'Kredi', no = `${s.no}/${o.x.adet}. taksit`;
      if (o.k.otomatik !== false) {
        ekle(`kredi:${o.k.id}:${s.no}:1`, hatirlatZaman(s.tarih, 1, 10), `${ad}: yarın ${money(s.taksit)} çekilecek`, `${no} hesabından otomatik çekilir — bakiyen yeterli olsun.`, 'kredi');
      } else {
        ekle(`kredi:${o.k.id}:${s.no}:${A.gun}`, hatirlatZaman(s.tarih, A.gun, 10), `${ad}: taksite ${A.gun} gün`, `${no} · ${money(s.taksit)} · ${fmtShort(s.tarih)}`, 'kredi');
        ekle(`kredi:${o.k.id}:${s.no}:0`, hatirlatZaman(s.tarih, 0, 9, 30), `${ad}: bugün taksit günü`, `${no} · ${money(s.taksit)} — ödeyince Littera'da "ödedim" de.`, 'kredi');
      }
    }
    /* pay verdiğin kişi: taksit günü öğlen, payını ödemediyse */
    for (const p of o.x.paylar) for (const z of p.sira) {
      const kalan = z.beklenen - z.odenen;
      if (kalan <= 0.005 || z.tarih < toISO(new Date(Date.now() - 2 * DAY))) continue;
      ekle(`kredipay:${o.k.id}:${p.pay.id}:${z.no}`, hatirlatZaman(z.tarih, 0, 12), `${p.pay.kisi}: ${o.k.ad || 'kredi'} payı bugün`,
        `${money(kalan)} ödemesi gerekiyor${p.gecikmis > 0.005 ? ` · önceden ${money(p.gecikmis)} gecikmiş` : ''}. Alınca Krediler → Kredi Ortakları'nda o aya tik koy.`, 'kredi');
    }
  }

  /* --- abonelikler: yenilemeden N gün önce (iptal etmek istersen vakit olsun) --- */
  if (A.abonelik) for (const s of (D.subs || [])) {
    if (s.active === false || !s.nextRenew || s.hatirlat === false) continue;
    const t = toTRY(Number(s.amount) || 0, s.currency || 'TRY');
    const kul = s.kullanilmiyor ? ' Kullanmıyorum diye işaretlemiştin — iptal etmek için son fırsat.' : ' Kullanmıyorsan şimdi iptal edebilirsin.';
    ekle(`abonelik:${s.id}:${s.nextRenew}`, hatirlatZaman(s.nextRenew, A.gun, 10), `${s.name || 'Abonelik'} ${A.gun} gün sonra yenilenecek`,
      `${fmtShort(s.nextRenew)} · ${money(Number(s.amount) || 0, s.currency || 'TRY')}${t != null && (s.currency || 'TRY') !== 'TRY' ? ` (~${money(t)})` : ''} · ${CYCLE[s.cycle || 'monthly']}.${kul}`, 'abonelik');
  }
  /* --- depozito iadesi: N gün önce ve o gün --- */
  if (A.depozito) for (const n of depozitoOzet().acik) {
    if (!n.iadeTarihi) continue;
    const g = `${money(n.kalan, n.cur)}${n.kisi ? ' · ' + n.kisi : ''}`, ne = n.verdim ? 'geri alacaksın' : 'geri vereceksin';
    ekle(`depozito:${n.id}:${n.iadeTarihi}:${A.gun}`, hatirlatZaman(n.iadeTarihi, A.gun, 10), `${n.tamAd}: iadeye ${A.gun} gün`, `${fmtShort(n.iadeTarihi)} · ${g} ${ne}`, 'gelir');
    ekle(`depozito:${n.id}:${n.iadeTarihi}:0`, hatirlatZaman(n.iadeTarihi, 0, 9, 30), `${n.tamAd}: iade günü`, `${g} — bugün ${ne}`, 'gelir');
  }
  plan.sort((a, b) => a.at - b.at);
  return plan;
}

/* planı yalnız değiştiyse kaydet (her çizimde çağrılır) */
let _hatirlatSon = '';
function hatirlatPlaniGuncelle() {
  if (!D) return;
  let plan;
  try { plan = hatirlatPlaniHesapla(); } catch (e) { console.error('[hatırlatma]', e); return; }
  const s = JSON.stringify(plan);
  if (s === _hatirlatSon) return;
  _hatirlatSon = s;
  if (JSON.stringify(D.hatirlatPlan || []) === s) return;
  D.hatirlatPlan = plan;
  save();
}

/* Ayarlar kartı */
function hatirlatAyarHTML() {
  const A = hatirlatAyar();
  const plan = (D.hatirlatPlan || []).filter(p => p.at >= Date.now()).slice(0, 4);
  const cb = (id, on, metin) => `<label class="flexr" style="gap:7px;font-size:12.5px;cursor:pointer"><input type="checkbox" id="${id}" ${on ? 'checked' : ''} style="width:auto"> ${metin}</label>`;
  return `<div class="card"><h3>Hatırlatmalar<span class="sp"></span><button class="btn sm ghost" id="hDene">Deneme bildirimi</button></h3>
    <div class="muted" style="font-size:11.5px;margin-bottom:12px;line-height:1.6">macOS bildirimi olarak gelir; uygulama menü çubuğunda çalıştığı sürece pencere kapalıyken de. Ödeme yapınca o hatırlatma kendiliğinden düşer.</div>
    <div class="flexr" style="gap:18px;flex-wrap:wrap">
      ${cb('h_acik', A.acik, '<b>Hatırlatmalar açık</b>')}
      ${cb('h_kart', A.kart, 'Kart son ödeme günü <span class="muted">(asgari ödenmediyse)</span>')}
      ${cb('h_kredi', A.kredi, 'Kredi taksitleri')}
      ${cb('h_abone', A.abonelik, 'Abonelik yenilemeleri')}
      ${cb('h_dep', A.depozito, 'Depozito iadeleri')}
      ${cb('h_gorev', A.gorev, 'Kritik görevler <span class="muted">(4 saat ve son 1 saat kala)</span>')}
    </div>
    <div class="row c2" style="margin-top:14px">
      <div class="field"><label>Kaç gün önce hatırlatılsın</label><input type="number" id="h_gun" value="${A.gun}" min="1" max="10"></div>
      <div class="field"><label>Sıradaki hatırlatmalar</label><div class="muted" style="font-size:11.5px;line-height:1.7;padding-top:4px">${plan.length
        ? plan.map(p => `${new Date(p.at).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} — ${esc(p.baslik)}`).join('<br>')
        : 'Önümüzdeki günlerde hatırlatma yok.'}</div></div>
    </div>
  </div>`;
}
function hatirlatAyarBagla() {
  const s = D.settings;
  const bag = (id, k) => { const el = $('#' + id); if (el) el.onchange = () => { s[k] = el.checked; save(); hatirlatPlaniGuncelle(); render(); }; };
  bag('h_acik', 'hatirlatAcik'); bag('h_kart', 'hatirlatKart'); bag('h_kredi', 'hatirlatKredi'); bag('h_abone', 'hatirlatAbonelik'); bag('h_gorev', 'hatirlatGorev'); bag('h_dep', 'hatirlatDepozito');
  const g = $('#h_gun'); if (g) g.onchange = () => { s.hatirlatGun = Math.max(1, Math.min(10, Math.round(Number(g.value) || 3))); g.value = s.hatirlatGun; save(); hatirlatPlaniGuncelle(); toast('Kaydedildi', 'ok'); };
  const d = $('#hDene'); if (d) d.onclick = () => { window.api.notify('Littera hatırlatma', 'Bildirimler çalışıyor ✓'); toast('Bildirim gönderildi — gelmediyse Sistem Ayarları → Bildirimler → Littera', 'ok'); };
}
