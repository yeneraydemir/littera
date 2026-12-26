'use strict';
/* ============================================================
   YIL ÖZETİ — Ay Özeti'nin "Yıl" görünümü
   Her ay Ay Özeti'nin kendi hesabıyla (ozetToplam) toplanır; kategoriler bütçeyle
   aynı kuraldan (butceHarcamalari). Kart faizi = kayıtlardaki faiz/ücret satırları,
   kredi faizi = o yıl ödenen taksitlerin faiz + vergi kısmı. PDF olarak kaydedilebilir.
   ============================================================ */

function yilOzeti(yil) {
  const buAy = buAyKey();
  const aylar = [];
  for (let m = 1; m <= 12; m++) {
    const ay = `${yil}-${String(m).padStart(2, '0')}`;
    if (ayFarki(buAy, ay) > 0) break;                       // gelecek ay yok
    const T = ozetGuvenli(() => ozetToplam(ay), null);
    if (!T) continue;
    aylar.push({ ay, m, gelir: T.gelir.toplam, harcama: T.harcama, kart: T.kartHarcama, cuzdan: T.cuzdanHarcama, kartOdeme: T.kartOdeme,
      net: yuvarla(T.gelir.toplam - T.harcama), kat: ozetGuvenli(() => butceHarcamalari(ay), {}) });
  }
  const top = (f) => yuvarla(aylar.reduce((a, x) => a + (x[f] || 0), 0));
  const kat = {};
  aylar.forEach(x => Object.entries(x.kat).forEach(([k, t]) => { kat[k] = yuvarla((kat[k] || 0) + t); }));
  const kategoriler = Object.entries(kat).filter(([, t]) => t > 0.5).sort((a, b) => b[1] - a[1]);
  const harcayanAylar = aylar.filter(x => x.harcama > 0.5);
  const enCok = harcayanAylar.slice().sort((a, b) => b.harcama - a.harcama)[0] || null;
  const enAz = harcayanAylar.slice().sort((a, b) => a.harcama - b.harcama)[0] || null;

  /* kart: yıl içindeki faiz/ücret kayıtları + ekstre tutarlarının seyri */
  let kartFaiz = 0;
  const kartSeyir = (D.cards || []).map(c => {
    let x; try { x = kartMotor(c); } catch (_) { return null; }
    for (const r of (kartDefter(c).islemler || [])) if (r.tur === 'faiz' && new Date(r.at).getFullYear() === yil) kartFaiz += kSay(r.tutar);
    const seri = aylar.map(a => { const e = x.ekstreler.find(z => z.ay === a.ay); return e ? Math.max(0, e.donem) : null; });
    return { c, seri };
  }).filter(Boolean);

  /* krediler: bu yıl ödenen taksitler */
  let krTaksit = 0, krAnapara = 0, krFaiz = 0;
  for (const o of ozetGuvenli(() => kredilerHesapli(), [])) {
    for (const s of o.x.plan) {
      if (!s.odendi || Number(s.tarih.slice(0, 4)) !== yil) continue;
      krTaksit += s.taksit; krAnapara += s.anapara; krFaiz += s.faiz + s.kkdf + s.bsmv;
    }
    for (const a of (o.k.araOdemeler || [])) if (Number(String(a.tarih).slice(0, 4)) === yil) { krTaksit += Number(a.tutar) || 0; krAnapara += Number(a.tutar) || 0; krFaiz += Number(a.ucret) || 0; }
  }
  const abonelikYillik = ozetGuvenli(() => ozetAbonelik().toplam * 12, 0);

  return {
    yil, aylar, ayAdet: aylar.length,
    gelir: top('gelir'), harcama: top('harcama'), kart: top('kart'), cuzdan: top('cuzdan'), kartOdeme: top('kartOdeme'),
    net: yuvarla(top('gelir') - top('harcama')), ortalama: harcayanAylar.length ? yuvarla(top('harcama') / harcayanAylar.length) : 0,
    kategoriler, enCok, enAz, kartFaiz: yuvarla(kartFaiz), kartSeyir,
    kredi: { taksit: yuvarla(krTaksit), anapara: yuvarla(krAnapara), faiz: yuvarla(krFaiz) },
    toplamFaiz: yuvarla(kartFaiz + krFaiz), abonelikYillik: yuvarla(abonelikYillik)
  };
}

function vYilOzeti(v) {
  const buYil = today0().getFullYear();
  if (!UI.ozetYil || UI.ozetYil > buYil) UI.ozetYil = buYil;
  const Y = yilOzeti(UI.ozetYil);
  const suruyor = UI.ozetYil === buYil;
  head('Yıl Özeti', `${Y.yil}${suruyor ? ` · ${AY_KISA[today0().getMonth()]} sonuna kadar` : ''}`,
    `<div class="seg"><button id="ozModAy">Ay</button><button class="on">Yıl</button></div>
     <div class="seg"><button id="yGeri">‹</button><button class="on" style="min-width:70px">${Y.yil}</button><button id="yIleri" ${suruyor ? 'disabled style="opacity:.35"' : ''}>›</button></div>
     <button class="btn sm" id="yPdf">PDF olarak kaydet</button>`);

  const enBuyuk = Math.max(1, ...Y.aylar.map(a => Math.max(a.gelir, a.harcama)));
  const katEn = Y.kategoriler.length ? Y.kategoriler[0][1] : 1;
  const katTop = Y.kategoriler.reduce((a, k) => a + k[1], 0) || 1;
  const satir = (ad, tutar, renk, ek) => `<div class="oz-satir"><span class="oz-ad">${ad}</span>${ek ? `<span class="muted oz-ek">${ek}</span>` : ''}<b class="num ${renk || ''}">${tutar}</b></div>`;

  v.innerHTML = `<div class="stack yil-ozeti">
    <div class="grid g4">
      <div class="card stat green"><div class="lbl">Eline geçen</div><div class="val">${money(Y.gelir)}</div><div class="hint">${Y.ayAdet} ay</div></div>
      <div class="card stat red"><div class="lbl">Harcadığın</div><div class="val">${money(Y.harcama)}</div><div class="hint">kart ${money(Y.kart)} · elden ${money(Y.cuzdan)}</div></div>
      <div class="card stat ${Y.net >= 0 ? 'green' : 'orange'}"><div class="lbl">Gelir − harcama</div><div class="val">${Y.net < 0 ? '−' : ''}${money(Math.abs(Y.net))}</div><div class="hint">aylık ortalama harcama ${money(Y.ortalama)}</div></div>
      <div class="card stat ${Y.toplamFaiz > 0.5 ? 'red' : 'green'}"><div class="lbl">Ödenen faiz</div><div class="val">${money(Y.toplamFaiz)}</div><div class="hint">kart ${money(Y.kartFaiz)} · kredi ${money(Y.kredi.faiz)}</div></div>
    </div>

    <div class="card"><h3>Ay ay<span class="sp"></span><span class="muted" style="font-weight:450"><i class="yo-lej gir"></i>giren <i class="yo-lej cik"></i>harcanan</span></h3>
      <div class="yo-grafik">${Y.aylar.map(a => `<div class="yo-ay" title="${ayEtiketi(a.ay)}\ngiren ${money(a.gelir)}\nharcanan ${money(a.harcama)}\nnet ${money(a.net)}">
        <div class="yo-cubuklar"><i class="gir" style="height:${a.gelir / enBuyuk * 100}%"></i><i class="cik" style="height:${a.harcama / enBuyuk * 100}%"></i></div>
        <span>${AY_KISA[a.m - 1]}</span><b class="num ${a.net >= 0 ? 'pos' : 'neg'}">${a.net >= 0 ? '+' : '−'}${fmtNum(Math.abs(a.net) / 1000, 1)}b</b></div>`).join('')}</div>
      <div class="muted" style="font-size:11.5px;margin-top:10px">${Y.enCok ? `En çok harcadığın ay <b class="hl">${ayEtiketi(Y.enCok.ay)}</b> (${money(Y.enCok.harcama)})` : ''}${Y.enAz && Y.enAz !== Y.enCok ? ` · en az <b class="hl">${ayEtiketi(Y.enAz.ay)}</b> (${money(Y.enAz.harcama)})` : ''}</div>
    </div>

    <div class="grid g2">
      <div class="card"><h3>Kategoriler<span class="sp"></span><span class="muted" style="font-weight:450">kart + cüzdan</span></h3>
        ${!Y.kategoriler.length ? '<div class="muted" style="font-size:12px">Bu yıl kategorili harcama yok.</div>' : `<div class="oz-kategoriler">${Y.kategoriler.slice(0, 10).map(([k, t]) => `
          <div class="oz-kat"><span>${esc(katEtiket(k))}</span><i style="width:${Math.max(4, t / katEn * 100)}%"></i><b class="num">${money(t)} <span class="muted">%${fmtNum(t / katTop * 100, 0)}</span></b></div>`).join('')}</div>`}
      </div>
      <div class="stack">
        <div class="card"><h3>Borçlar ve faiz</h3>
          ${satir('Kart borcuna ödediğin', money(Y.kartOdeme))}
          ${satir('Kart faizi / ücretleri', money(Y.kartFaiz), Y.kartFaiz > 0.5 ? 'neg' : 'pos', Y.kartFaiz > 0.5 ? 'kayıtlardaki faiz satırları' : 'hiç faiz ödemedin')}
          ${Y.kredi.taksit > 0.5 ? `${satir('Kredi taksitleri', money(Y.kredi.taksit))}${satir('— anapara', money(Y.kredi.anapara), '', 'borcundan düşen')}${satir('— faiz + vergi', money(Y.kredi.faiz), 'neg')}` : satir('Kredi taksitleri', '—', '', 'bu yıl ödenen yok')}
          ${satir('Aboneliklerin yıllık yükü', money(Y.abonelikYillik), '', 'bugünkü aboneliklerle')}
        </div>
        ${Y.kartSeyir.some(s => s.seri.some(z => z != null)) ? `<div class="card"><h3>Kart ekstrelerinin seyri</h3>
          ${Y.kartSeyir.map(s => { const enC = Math.max(1, ...s.seri.filter(z => z != null)); return `<div class="yo-kart"><span>${esc(s.c.name || 'Kart')}</span>
            <div class="yo-mini">${s.seri.map((z, i) => `<i style="height:${z == null ? 0 : Math.max(3, z / enC * 100)}%" title="${ayEtiketi(Y.aylar[i].ay)}: ${z == null ? '—' : money(z)}"></i>`).join('')}</div></div>`; }).join('')}
          <div class="muted" style="font-size:11px;margin-top:6px">Her çubuk o ay kesilen ekstrenin dönem borcu.</div></div>` : ''}
      </div>
    </div>
  </div>`;

  $('#ozModAy').onclick = () => { UI.ozetMod = 'ay'; render(); };
  $('#yGeri').onclick = () => { UI.ozetYil = Y.yil - 1; render(); };
  const il = $('#yIleri'); if (il && !suruyor) il.onclick = () => { UI.ozetYil = Y.yil + 1; render(); };
  $('#yPdf').onclick = async () => {
    const r = await window.api.pdfKaydet(`Littera ${Y.yil} yıl özeti.pdf`);
    if (r && r.ok) toast('PDF kaydedildi', 'ok'); else if (r && r.error) toast('PDF oluşturulamadı: ' + r.error, 'err');
  };
}
