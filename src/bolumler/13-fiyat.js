'use strict';
/* ============================================================
   FİYAT TAKİBİ
   - Geçmiş "basamak" olarak okunur: fiyat yalnızca değişince kaydedilir,
     arada kalan günler bir önceki fiyatla doldurulur.
   - Grafik süreye göre gün / hafta / ay kovalarına ayrılır (4 gün → günlük,
     40 gün → haftalık, aylarca → aylık). Her kovada kapanış + en düşük/en yüksek.
   - Şüpheli ölçümler (29.000 → 40 gibi) grafiğe ve istatistiğe girmez,
     kullanıcı "doğru" ya da "hatalı" diyene kadar ayrı gösterilir.
   ============================================================ */
const FT_ARALIK = [['7', '7G', 7], ['30', '30G', 30], ['90', '3A', 90], ['365', '1Y', 365], ['hepsi', 'Tümü', null]];
const FT_OLCEK = [['oto', 'Oto'], ['gun', 'Gün'], ['hafta', 'Hafta'], ['ay', 'Ay']];

/* ---- kontrol aralığı: istediğin saat, en sık 4 saatte bir (main.js de aynı sınırı uygular) ---- */
const FT_SAAT_MIN = 4, FT_SAAT_MAX = 168;
const FT_SAAT_SECENEK = [4, 6, 8, 12, 24, 48, 72, 168];
function ftKontrolSaati(v) {
  const n = Math.round(Number(v !== undefined ? v : D.settings.checkIntervalHours));
  return Math.min(FT_SAAT_MAX, Math.max(FT_SAAT_MIN, isFinite(n) && n > 0 ? n : 24));
}
function ftSaatAd(h) { return h === 168 ? 'haftada bir' : h === 24 ? 'günde bir' : h % 24 === 0 ? `${h / 24} günde bir` : `${h} saatte bir`; }
function ftSaatSecici() {
  const h = ftKontrolSaati();
  const liste = FT_SAAT_SECENEK.includes(h) ? FT_SAAT_SECENEK : FT_SAAT_SECENEK.concat(h).sort((a, b) => a - b);
  return `<select id="ftSaat" class="ft-saat" title="Fiyatlar ne sıklıkla kontrol edilsin? (en sık 4 saatte bir)">${liste.map(x =>
    `<option value="${x}" ${x === h ? 'selected' : ''}>⏱ ${ftSaatAd(x)}</option>`).join('')}</select>`;
}
function ftSaatAyarla(v) {
  const istenen = Number(String(v).replace(',', '.'));
  const h = ftKontrolSaati(istenen);
  D.settings.checkIntervalHours = h;
  save();
  if (isFinite(istenen) && istenen > 0 && istenen < FT_SAAT_MIN) toast(`En sık ${FT_SAAT_MIN} saatte bir kontrol edilebilir — ${FT_SAAT_MIN} saat yapıldı`, 'err');
  else toast(`Fiyatlar ${ftSaatAd(h)} kontrol edilecek`, 'ok');
  return h;
}
const FT_OLCEK_AD = { gun: 'Günlük', hafta: 'Haftalık', ay: 'Aylık' };
const FT_TT = new Map();          // grafik id → kovalar + yerleşim (hover için)

function ftEsik() {
  const s = D.settings || {};
  return {
    acik: s.fiyatKoruma !== false,
    dus: Math.min(95, Math.max(5, Number(s.fiyatEsikDusus) || 50)),
    art: Math.max(10, Number(s.fiyatEsikArtis) || 100)
  };
}
function ftMedyan(a) {
  if (!a.length) return null;
  const s = a.slice().sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
function ftAd(w) { return w.name || w.title || 'İsimsiz ürün'; }
function ftYuzde(a, b) { return a != null && b ? ((a - b) / b) * 100 : null; }

/* Geçmişi sıralar, hatalı görünen ölçümleri işaretler.
   Ölçüm, önceki onaylı ölçümlerin medyanından eşik kadar saparsa şüphelidir.
   Ortadaki bir ölçüm 3 günden uzun sürdüyse ya da art arda 3 tutarlı ölçüm
   geldiyse gerçek fiyat değişimidir. "Doğru" denen ölçüm (ok) hiç işaretlenmez. */
function ftGecmis(w) {
  const e = ftEsik();
  const out = (w.history || []).filter(x => x && x.p > 0 && x.t).map(x => ({ t: x.t, p: x.p, ok: !!x.ok, hatali: false }))
    .sort((a, b) => a.t - b.t);
  if (!e.acik || out.length < 2) return out;
  const sapar = (p, ref) => { const y = (p - ref) / ref * 100; return y <= -e.dus || y >= e.art; };
  if (out.length >= 4 && !out[0].ok && sapar(out[0].p, ftMedyan(out.slice(1, 4).map(x => x.p)))) out[0].hatali = true;
  let kabul = out[0].hatali ? [] : [out[0].p];
  let bekleyen = [];
  for (let i = 1; i < out.length; i++) {
    const x = out[i];
    if (x.ok) { kabul = [x.p]; bekleyen = []; continue; }                       // "doğru" denen yeni seviye
    if (!kabul.length || !sapar(x.p, ftMedyan(kabul.slice(-3)))) { kabul.push(x.p); bekleyen = []; continue; }
    const sonraki = out[i + 1];
    if (sonraki && sonraki.t - x.t >= 3 * DAY) { kabul = [x.p]; bekleyen = []; continue; }   // günlerce sürdü → gerçek
    x.hatali = true; bekleyen.push(x);
    if (bekleyen.length >= 3) {
      const m = ftMedyan(bekleyen.map(b => b.p));
      if (bekleyen.every(b => Math.abs(b.p - m) / m < 0.1)) { bekleyen.forEach(b => { b.hatali = false; }); kabul = bekleyen.map(b => b.p); bekleyen = []; }
    }
  }
  return out;
}
const ftSeri = (w) => ftGecmis(w).filter(x => !x.hatali);
function ftFiyatAn(seri, t) { let p = null; for (const x of seri) { if (x.t <= t) p = x.p; else break; } return p; }

/* Kontrol bekleyen şüpheli fiyatlar: arka planda yakalanan (w.supheli) ya da
   eski sürümde geçmişe yazılmış ve son ölçüm olarak duran hatalı değerler. */
function ftBekleyen(w) {
  if (w.supheli && w.supheli.p > 0) return { kaynak: 'yeni', p: w.supheli.p, ref: w.supheli.ref, t: w.supheli.t, son: w.supheli.son || w.supheli.t,
    yuzde: w.supheli.yuzde, say: w.supheli.say || 1, ikinciAyni: !!w.supheli.ikinciAyni };
  const g = ftGecmis(w);
  const son = g[g.length - 1];
  if (son && son.hatali) {
    const temiz = g.filter(x => !x.hatali);
    const ref = temiz.length ? temiz[temiz.length - 1].p : null;
    return { kaynak: 'gecmis', p: son.p, ref, t: son.t, son: son.t, yuzde: ftYuzde(son.p, ref), say: 1, ikinciAyni: false };
  }
  return null;
}

/* Kart, filtre ve panel için tek seferde hesaplanan özet */
function ftOzet(w) {
  const g = ftGecmis(w);
  const seri = g.filter(x => !x.hatali);
  const simdi = Date.now();
  const cur = seri.length ? seri[seri.length - 1].p : (w.currentPrice ?? null);
  const ilk = seri[0] || null;
  let low = null, high = null;
  seri.forEach(x => { if (!low || x.p < low.p) low = x; if (!high || x.p > high.p) high = x; });
  // zaman ağırlıklı ortalama (fiyatın kaç gün o seviyede kaldığına göre)
  let ort = null;
  if (seri.length) {
    let top = 0, sure = 0;
    for (let i = 0; i < seri.length; i++) {
      const d = ((seri[i + 1] ? seri[i + 1].t : simdi) - seri[i].t);
      top += seri[i].p * Math.max(d, 1); sure += Math.max(d, 1);
    }
    ort = top / sure;
  }
  const once = (gun) => { if (!ilk) return null; const t = simdi - gun * DAY; return t < ilk.t ? null : ftFiyatAn(seri, t); };
  const son = seri[seri.length - 1], onceki = seri[seri.length - 2];
  return {
    g, seri, cur, ilk, low, high, ort,
    gunSayisi: ilk ? Math.max(0, Math.floor((simdi - ilk.t) / DAY)) : 0,
    d7: once(7), d30: once(30),
    sonDegisim: son && onceki ? { fark: son.p - onceki.p, t: son.t, onceki: onceki.p } : null,
    sabitGun: son ? Math.floor((simdi - son.t) / DAY) : 0,
    degisim30: seri.filter(x => x.t >= simdi - 30 * DAY).length - (seri.some(x => x.t < simdi - 30 * DAY) ? 0 : 1),
    hataliSay: g.filter(x => x.hatali).length,
    bekleyen: ftBekleyen(w),
    hedefte: w.targetPrice != null && cur != null && cur <= w.targetPrice
  };
}

/* ---- kovalar ---- */
function ftOtoOlcek(gun) { return gun <= 21 ? 'gun' : gun <= 180 ? 'hafta' : 'ay'; }
function ftKovaBas(t, olcek) {
  const d = new Date(t); d.setHours(0, 0, 0, 0);
  if (olcek === 'hafta') d.setDate(d.getDate() - ((d.getDay() + 6) % 7));   // pazartesi
  else if (olcek === 'ay') d.setDate(1);
  return d.getTime();
}
function ftIleri(t, olcek) {
  const d = new Date(t);
  if (olcek === 'gun') d.setDate(d.getDate() + 1);
  else if (olcek === 'hafta') d.setDate(d.getDate() + 7);
  else d.setMonth(d.getMonth() + 1);
  return d.getTime();
}
function ftKovalar(seri, bas, son, olcek) {
  const out = [];
  if (!seri.length) return out;
  let i0 = 0;
  for (let k = ftKovaBas(bas, olcek), guv = 0; k <= son && guv < 2000; k = ftIleri(k, olcek), guv++) {
    const e = ftIleri(k, olcek);
    const a0 = Math.max(k, bas), a1 = Math.min(e, son + 1);
    const acilis = ftFiyatAn(seri, a0);
    while (i0 < seri.length && seri[i0].t < a0) i0++;
    const ic = [];
    for (let j = i0; j < seri.length && seri[j].t < a1; j++) ic.push(seri[j]);
    const vals = [acilis, ...ic.map(x => x.p)].filter(v => v != null);
    if (!vals.length) continue;
    out.push({ bas: k, bit: e, acilis: acilis ?? ic[0].p, kapanis: ic.length ? ic[ic.length - 1].p : acilis,
      min: Math.min(...vals), max: Math.max(...vals), degisim: ic.length, suruyor: e > son });
  }
  return out;
}
function ftAralikHesap(seri, aralik, olcek) {
  const simdi = Date.now();
  if (!seri.length) return { kovalar: [], olcek: 'gun', bas: simdi, son: simdi };
  const gun = (FT_ARALIK.find(a => a[0] === aralik) || [])[2];
  const bas = gun ? Math.max(seri[0].t, simdi - gun * DAY) : seri[0].t;
  const o = olcek && olcek !== 'oto' ? olcek : ftOtoOlcek((simdi - bas) / DAY);
  return { kovalar: ftKovalar(seri, bas, simdi, o), olcek: o, bas, son: simdi };
}

/* ---- biçimler ---- */
const FT_AY = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
function ftKovaEtiket(k, olcek, uzun) {
  const d = new Date(k.bas);
  if (olcek === 'ay') return uzun ? d.toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' }) : FT_AY[d.getMonth()] + (d.getMonth() === 0 ? ' ’' + String(d.getFullYear()).slice(2) : '');
  if (olcek === 'hafta') {
    if (!uzun) return d.getDate() + ' ' + FT_AY[d.getMonth()];
    const s = new Date(k.bit - DAY);
    return d.getMonth() === s.getMonth() ? `${d.getDate()}–${s.getDate()} ${FT_AY[s.getMonth()]}` : `${d.getDate()} ${FT_AY[d.getMonth()]} – ${s.getDate()} ${FT_AY[s.getMonth()]}`;
  }
  return uzun ? d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'long' }) : d.getDate() + ' ' + FT_AY[d.getMonth()];
}
function ftEksen(v) {
  if (v >= 1e6) return fmtNum(v / 1e6, 2) + ' Mn';
  if (v >= 1e5) return fmtNum(v / 1e3, 1) + ' B';
  return fmtNum(v, v < 100 ? 2 : 0);
}
function ftAdim(span, n) {
  const ham = span / n, us = Math.pow(10, Math.floor(Math.log10(ham))), o = ham / us;
  return (o <= 1 ? 1 : o <= 2 ? 2 : o <= 2.5 ? 2.5 : o <= 5 ? 5 : 10) * us;
}
function ftDegisimRozet(fark, yuzde, ek) {
  if (fark == null || Math.abs(fark) < 0.009) return `<span class="tag">→ değişmedi${ek ? ' · ' + ek : ''}</span>`;
  return `<span class="tag ${fark < 0 ? 'green' : 'red'}">${fark < 0 ? '↓' : '↑'} ${money(Math.abs(fark))}${yuzde != null ? ` · %${fmtNum(Math.abs(yuzde), 1)}` : ''}${ek ? ' · ' + ek : ''}</span>`;
}

/* ---- grafik ----
   kapanış çizgisi (düşüş yeşil / artış kırmızı), kova içi en düşük–en yüksek bandı,
   hedef fiyat çizgisi, en düşük nokta işareti, üzerine gelince ayrıntı */
function ftGrafik(id, kovalar, olcek, { W = 520, H = 160, hedef = null, kompakt = false } = {}) {
  if (!kovalar.length) return `<div class="ftg-bos">Grafik için ölçüm bekleniyor</div>`;
  const L = kompakt ? 44 : 54, R = 12, T = 14, B = 24;
  const iw = W - L - R, ih = H - T - B;
  let lo = Math.min(...kovalar.map(k => k.min)), hi = Math.max(...kovalar.map(k => k.max));
  if (hedef != null && hedef >= lo * 0.8 && hedef <= hi * 1.25) { lo = Math.min(lo, hedef); hi = Math.max(hi, hedef); }
  if (hi - lo < hi * 0.01) { const m = (hi + lo) / 2; lo = m * 0.97; hi = m * 1.03; }
  const adim = ftAdim(hi - lo, kompakt ? 3 : 4);
  lo = Math.floor(lo / adim) * adim; hi = Math.ceil(hi / adim) * adim;
  if (lo < 0) lo = 0;
  const y = (v) => T + ih - ((v - lo) / (hi - lo || 1)) * ih;
  const n = kovalar.length, bw = iw / n;
  const x = (i) => L + (i + 0.5) * bw;

  let s = '';
  // ızgara + y etiketleri
  for (let v = lo; v <= hi + adim / 2; v += adim) {
    s += `<line class="ftg-izgara" x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/>
      <text class="ftg-y" x="${L - 8}" y="${(y(v) + 3.5).toFixed(1)}" text-anchor="end">${ftEksen(v)}</text>`;
  }
  // x etiketleri (sığdığı kadar)
  const enFazla = kompakt ? 4 : 7, atla = Math.max(1, Math.ceil(n / enFazla));
  kovalar.forEach((k, i) => {
    if ((n - 1 - i) % atla) return;
    const etk = k.suruyor ? (olcek === 'gun' ? 'bugün' : olcek === 'hafta' ? 'bu hafta' : 'bu ay') : ftKovaEtiket(k, olcek, false);
    s += `<text class="ftg-x" x="${x(i).toFixed(1)}" y="${H - 6}" text-anchor="middle">${etk}</text>`;
  });
  // hedef
  if (hedef != null && hedef >= lo && hedef <= hi) {
    s += `<line class="ftg-hedef" x1="${L}" x2="${W - R}" y1="${y(hedef).toFixed(1)}" y2="${y(hedef).toFixed(1)}"/>
      <text class="ftg-hedef-t" x="${L + 4}" y="${(y(hedef) - 5).toFixed(1)}" text-anchor="start">hedef ${ftEksen(hedef)}</text>`;
  }
  // kova bantları (en düşük–en yüksek)
  const bandG = Math.min(10, Math.max(3, bw * 0.34));
  kovalar.forEach((k, i) => {
    if (k.max - k.min < 0.009) return;
    s += `<rect class="ftg-bant" x="${(x(i) - bandG / 2).toFixed(1)}" y="${y(k.max).toFixed(1)}" width="${bandG.toFixed(1)}" height="${Math.max(2, y(k.min) - y(k.max)).toFixed(1)}" rx="${(bandG / 2).toFixed(1)}"/>`;
  });
  // alan
  const pts = kovalar.map((k, i) => [x(i), y(k.kapanis)]);
  if (n > 1) {
    s += `<path class="ftg-alan" d="M${pts[0][0].toFixed(1)} ${(T + ih).toFixed(1)} ${pts.map(p => 'L' + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ')} L${pts[n - 1][0].toFixed(1)} ${(T + ih).toFixed(1)} Z" fill="url(#${id}_gr)"/>`;
  }
  // yön renkli çizgi parçaları
  for (let i = 1; i < n; i++) {
    const f = kovalar[i].kapanis - kovalar[i - 1].kapanis;
    const c = Math.abs(f) < 0.009 ? 'duz' : f < 0 ? 'dus' : 'art';
    s += `<line class="ftg-cizgi ${c}" x1="${pts[i - 1][0].toFixed(1)}" y1="${pts[i - 1][1].toFixed(1)}" x2="${pts[i][0].toFixed(1)}" y2="${pts[i][1].toFixed(1)}"/>`;
  }
  // noktalar
  const noktaHepsi = n <= (kompakt ? 16 : 31);
  let minI = 0; kovalar.forEach((k, i) => { if (k.kapanis < kovalar[minI].kapanis) minI = i; });
  kovalar.forEach((k, i) => {
    const son = i === n - 1;
    if (!noktaHepsi && !son && i !== minI) return;
    const f = i ? k.kapanis - kovalar[i - 1].kapanis : 0;
    const c = !i || Math.abs(f) < 0.009 ? 'duz' : f < 0 ? 'dus' : 'art';
    s += `<circle class="ftg-nokta ${c}${son ? ' son' : ''}" cx="${pts[i][0].toFixed(1)}" cy="${pts[i][1].toFixed(1)}" r="${son ? 4 : n > 20 ? 2.2 : 3}"/>`;
  });
  // değer etiketleri (az kova varken)
  if (!kompakt && n <= 9) {
    kovalar.forEach((k, i) => {
      s += `<text class="ftg-deger" x="${pts[i][0].toFixed(1)}" y="${(pts[i][1] - 9).toFixed(1)}" text-anchor="middle">${ftEksen(k.kapanis)}</text>`;
    });
  } else if (n > 2 && minI !== n - 1) {
    s += `<text class="ftg-dip" x="${pts[minI][0].toFixed(1)}" y="${(pts[minI][1] - 9).toFixed(1)}" text-anchor="middle">en düşük ${ftEksen(kovalar[minI].kapanis)}</text>`;
  }
  FT_TT.set(id, { kovalar, olcek, W, H, L, bw, x: pts.map(p => p[0]), y: pts.map(p => p[1]), T, ih });
  return `<div class="ftg" data-ftg="${id}">
    <svg viewBox="0 0 ${W} ${H}" class="ftg-svg">
      <defs><linearGradient id="${id}_gr" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#fff" stop-opacity=".10"/><stop offset="100%" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
      ${s}
      <line class="ftg-imlec" x1="0" x2="0" y1="${T}" y2="${T + ih}" style="opacity:0"/>
    </svg>
    <div class="ftg-ipucu"></div>
  </div>`;
}

function ftGrafikBagla(kok) {
  $$('[data-ftg]', kok).forEach(el => {
    const v = FT_TT.get(el.dataset.ftg);
    if (!v) return;
    const svg = el.querySelector('svg'), ip = el.querySelector('.ftg-ipucu'), im = el.querySelector('.ftg-imlec');
    const gizle = () => { ip.classList.remove('on'); im.style.opacity = 0; };
    el.addEventListener('mouseleave', gizle);
    el.addEventListener('mousemove', (e) => {
      const r = svg.getBoundingClientRect();
      const vx = (e.clientX - r.left) / r.width * v.W;
      const i = Math.max(0, Math.min(v.kovalar.length - 1, Math.floor((vx - v.L) / v.bw)));
      if (vx < v.L - 4) return gizle();
      const k = v.kovalar[i], once = v.kovalar[i - 1];
      const fark = once ? k.kapanis - once.kapanis : null;
      const birim = { gun: 'önceki güne', hafta: 'önceki haftaya', ay: 'önceki aya' }[v.olcek];
      ip.innerHTML = `<div class="ftg-ip-baslik">${esc(ftKovaEtiket(k, v.olcek, true))}${k.suruyor ? ' · sürüyor' : ''}</div>
        <div class="ftg-ip-fiyat">${money(k.kapanis)}</div>
        ${fark != null ? `<div class="${Math.abs(fark) < 0.009 ? 'muted' : fark < 0 ? 'pos' : 'neg'}">${Math.abs(fark) < 0.009 ? '→ ' + birim + ' göre aynı' : (fark < 0 ? '↓ ' : '↑ ') + money(Math.abs(fark)) + ' (%' + fmtNum(Math.abs(fark / once.kapanis * 100), 1) + ') ' + birim + ' göre'}</div>` : ''}
        ${k.max - k.min > 0.009 ? `<div class="muted">aralık ${money(k.min)} – ${money(k.max)}</div>` : ''}
        <div class="muted">${k.degisim ? k.degisim + ' fiyat değişimi' : 'bu dönemde fiyat sabit'}</div>`;
      im.setAttribute('x1', v.x[i]); im.setAttribute('x2', v.x[i]); im.style.opacity = 1;
      const px = v.x[i] / v.W * r.width;
      ip.style.left = Math.max(70, Math.min(r.width - 70, px)) + 'px';
      const py = v.y[i] / v.H * r.height;
      ip.style.top = py + 'px';
      ip.classList.toggle('alt', py < r.height * 0.45);
      ip.classList.add('on');
    });
  });
}

/* ---- yorumlar: "bu fiyat iyi mi?" ---- */
function ftYorumlar(w, o) {
  const out = [];
  const { cur, seri, low, ort, gunSayisi } = o;
  if (!seri.length) return [{ tip: 'bilgi', m: 'Henüz ölçüm yok — ilk kontrolden sonra burada yorum görünür.' }];
  if (seri.length === 1 || gunSayisi < 2) out.push({ tip: 'bilgi', m: 'Takip yeni başladı; grafik birkaç gün içinde anlam kazanır.' });
  // en düşük
  const s30 = Date.now() - 30 * DAY;
  const min30 = Math.min(...seri.filter(x => x.t >= s30).map(x => x.p), ftFiyatAn(seri, s30) ?? Infinity);
  if (seri.length > 1 && low && cur <= low.p + 0.009 && gunSayisi >= 3) {
    out.push({ tip: 'iyi', m: `Takip ettiğin ${gunSayisi} gündeki en düşük fiyat.` });
  } else if (gunSayisi > 45 && cur <= min30 + 0.009) {
    out.push({ tip: 'iyi', m: `Son 30 günün en düşük fiyatı (takip boyunca en düşük ${money(low.p)}).` });
  } else if (low && cur > low.p && (cur - low.p) / low.p <= 0.03) {
    out.push({ tip: 'iyi', m: `En düşük fiyata çok yakın (en düşük ${money(low.p)}, ${fmtShort(low.t)}).` });
  }
  // ortalama
  const sapma = ftYuzde(cur, ort);
  if (sapma != null && seri.length > 1 && gunSayisi >= 3) {
    if (sapma <= -3) out.push({ tip: 'iyi', m: `Ortalamanın %${fmtNum(-sapma, 1)} altında (ortalama ${money(Math.round(ort))}).` });
    else if (sapma >= 3) out.push({ tip: 'uyari', m: `Ortalamanın %${fmtNum(sapma, 1)} üstünde (ortalama ${money(Math.round(ort))}) — acele etmeyebilirsin.` });
  }
  // sahte indirim: düşüşten önceki 30 günde fiyat şişirilmiş mi?
  const sd = o.sonDegisim;
  if (sd && sd.fark < 0 && seri[0].t <= sd.t - 30 * DAY) {
    const once30 = ftFiyatAn(seri, sd.t - 30 * DAY);
    const tepe = Math.max(...seri.filter(x => x.t >= sd.t - 30 * DAY && x.t < sd.t).map(x => x.p), once30);
    if (once30 && tepe >= once30 * 1.05 && cur >= once30 * 0.97) {
      const gercek = ftYuzde(cur, once30);
      out.push({ tip: 'uyari', m: `Dikkat: bu indirimden önce fiyat ${money(once30)} → ${money(tepe)} çıkarılmış. 30 gün önceki fiyata göre ${Math.abs(gercek) < 0.5 ? 'gerçekte değişiklik yok' : gercek < 0 ? `gerçek indirim %${fmtNum(-gercek, 1)}` : `aslında %${fmtNum(gercek, 1)} daha pahalı`}.` });
    }
  }
  // sabitlik / oynaklık
  if (o.sabitGun >= 7) out.push({ tip: 'bilgi', m: `${o.sabitGun} gündür fiyat değişmedi.` });
  if (o.degisim30 >= 5) out.push({ tip: 'bilgi', m: `Son 30 günde ${o.degisim30} kez değişti — fiyat oynak${w.targetPrice == null ? ', hedef fiyat koymak işe yarar' : ''}.` });
  // hedef
  if (w.targetPrice != null && cur != null) {
    if (cur <= w.targetPrice) out.push({ tip: 'iyi', m: `Hedef fiyatın (${money(w.targetPrice)}) altında.` });
    else {
      const uzak = ftYuzde(cur, w.targetPrice);
      out.push({ tip: 'bilgi', m: `Hedefe ${money(cur - w.targetPrice)} (%${fmtNum(uzak, 1)}) var.${low && w.targetPrice < low.p && seri.length > 2 ? ` Bu fiyat takip süresince hiç görülmedi (en düşük ${money(low.p)}).` : ''}` });
    }
  }
  return out;
}
function ftYorumHTML(liste, sinir) {
  const l = sinir ? liste.filter(x => x.tip !== 'bilgi' || liste.length <= sinir).slice(0, sinir) : liste;
  if (!l.length) return '';
  return `<div class="ft-yorumlar">${l.map(x => `<div class="ft-yorum ft-y-${x.tip}"><i></i><span>${esc(x.m)}</span></div>`).join('')}</div>`;
}

/* ---- değişiklikler ---- */
function ftKopya(w) { return JSON.parse(JSON.stringify(w)); }
function ftGeriAlinabilir(w, mesaj) {
  const yedek = ftKopya(w);
  return () => toastGeriAl(mesaj, () => {
    const i = D.watches.findIndex(x => x.id === yedek.id);
    if (i > -1) D.watches[i] = yedek; else D.watches.push(yedek);
    save(); render(); if (UI.ftd) ftDetayCiz();
  });
}
/* Geçmiş değişince türetilmiş alanları temiz seriden yeniden kur */
function ftYenidenHesapla(w) {
  const seri = ftSeri(w);
  if (seri.length) {
    w.currentPrice = seri[seri.length - 1].p;
    let lo = seri[0], hi = seri[0];
    seri.forEach(x => { if (x.p < lo.p) lo = x; if (x.p > hi.p) hi = x; });
    w.lowestPrice = lo.p; w.lowestAt = lo.t; w.highestPrice = hi.p;
  }
}
function ftHataliEkle(w, p) {
  w.hataliDegerler = [...(w.hataliDegerler || []).filter(h => Math.abs(h - p) / h >= 0.005), p].slice(-12);
}
function ftBekleyenKabul(w) {
  const b = ftBekleyen(w); if (!b) return;
  const geri = ftGeriAlinabilir(w, `${money(b.p)} doğru kabul edildi`);
  w.history = w.history || [];
  if (b.kaynak === 'yeni') {
    w.history.push({ t: b.son || Date.now(), p: b.p, ok: true });
    w.supheli = null;
  } else {
    const h = w.history.find(x => x.t === b.t && x.p === b.p); if (h) h.ok = true;
  }
  w.hataliDegerler = (w.hataliDegerler || []).filter(h => Math.abs(h - b.p) / h >= 0.005);
  ftYenidenHesapla(w); w.currentPrice = b.p;
  save(); render(); if (UI.ftd) ftDetayCiz(); geri();
}
function ftBekleyenRed(w) {
  const b = ftBekleyen(w); if (!b) return;
  const geri = ftGeriAlinabilir(w, `${money(b.p)} hatalı sayıldı — bir daha seçilmeyecek`);
  ftHataliEkle(w, b.p);
  if (b.kaynak === 'yeni') w.supheli = null;
  else w.history = (w.history || []).filter(x => !(x.t === b.t && x.p === b.p));
  ftYenidenHesapla(w);
  save(); render(); if (UI.ftd) ftDetayCiz(); geri();
}
function ftOlcumSil(w, t, hatali) {
  const h = (w.history || []).find(x => x.t === t); if (!h) return;
  const geri = ftGeriAlinabilir(w, `${money(h.p)} ölçümü silindi`);
  if (hatali) ftHataliEkle(w, h.p);
  w.history = w.history.filter(x => x.t !== t);
  ftYenidenHesapla(w);
  save(); render(); if (UI.ftd) ftDetayCiz(); geri();
}
function ftOlcumDogru(w, t) {
  const h = (w.history || []).find(x => x.t === t); if (!h) return;
  h.ok = true; ftYenidenHesapla(w);
  save(); render(); if (UI.ftd) ftDetayCiz(); toast(`${money(h.p)} doğru olarak işaretlendi`, 'ok');
}
function ftTumHatalilariSil(w) {
  const g = ftGecmis(w).filter(x => x.hatali);
  if (!g.length) return;
  const geri = ftGeriAlinabilir(w, `${g.length} hatalı ölçüm temizlendi`);
  g.forEach(x => ftHataliEkle(w, x.p));
  w.history = (w.history || []).filter(h => !g.some(x => x.t === h.t && x.p === h.p));
  ftYenidenHesapla(w);
  save(); render(); if (UI.ftd) ftDetayCiz(); geri();
}

/* ---- bekleyen şüpheli satırı (bölüm başı ve detay) ---- */
function ftBekleyenSatir(w, b) {
  const yon = b.yuzde != null && b.yuzde < 0 ? 'düşüş' : 'artış';
  const not = b.ikinciAyni ? 'iki kez okundu, aynı geldi' : b.say > 1 ? `${b.say} kontrolde aynı geldi — gerçek olabilir` : b.kaynak === 'gecmis' ? 'eski bir ölçümde kaydedilmiş' : 'tek okuma';
  return `<div class="ft-supheli">
    <div class="ft-supheli-ust"><b>${esc(ftAd(w))}</b><span class="muted">${ago(b.son || b.t)}</span></div>
    <div class="ft-supheli-orta">
      <span class="num muted">${money(b.ref)}</span><span class="muted">→</span><span class="num ft-supheli-deger">${money(b.p)}</span>
      ${b.yuzde != null ? `<span class="tag orange">%${fmtNum(Math.abs(b.yuzde), 1)} ${yon}</span>` : ''}
      <span class="muted" style="font-size:11px">${not}</span>
    </div>
    <div class="ft-supheli-alt">
      <button class="btn sm" data-wkabul="${w.id}">Doğru, kabul et</button>
      <button class="btn sm ghost" data-wred="${w.id}">Hatalı okuma</button>
      <button class="btn sm ghost" data-wcheck="${w.id}">${UI.busy[w.id] ? '<span class="spin">◌</span>' : '↻ Tekrar oku'}</button>
      <span class="link" data-wopen="${w.id}" style="font-size:11.5px;margin-left:auto">sayfada bak ↗</span>
    </div>
  </div>`;
}

/* ---- düzenleme ---- */
async function editWatch(w) {
  const isNew = !w;
  const r = await modal({
    title: isNew ? 'Yeni Fiyat Takibi' : 'Takibi Düzenle',
    desc: 'Ürün sayfasının linkini yapıştır. Uygulama açıkken ve internet varken ' + ftSaatAd(ftKontrolSaati()) + ' kontrol edilir (sıklığı Fiyat Takibi sayfasının üstünden değiştirebilirsin); fiyat düşerse macOS bildirimi gelir.<br><b class="hl">Hedef fiyat</b> girersen o fiyatın altına inince ayrıca haber verilir. Fiyat bir anda çok oynarsa (ör. 29.000 → 40) hatalı okuma sayılır ve sana sorulur.',
    fields: [
      { k: 'url', label: 'Ürün linki', type: 'url', v: w?.url, ph: 'https://www.trendyol.com/...' },
      { type: 'group', cols: 2, items: [
        { k: 'name', label: 'Kısa ad', v: w?.name, ph: 'Kulaklık, monitör…' },
        { k: 'targetPrice', label: 'Hedef fiyat', type: 'money', v: w?.targetPrice, ph: '4.500' }
      ] },
      { type: 'group', cols: 2, items: [
        { k: 'alarmYuzde', label: 'Yüzde alarmı — bu kadar düşerse haber ver', type: 'percent', v: w?.alarmYuzde || null, ph: '15', oneriler: ['10', '15', '25'] },
        { k: 'stokBildir', label: 'Tükenince ve tekrar stoğa girince haber ver', type: 'checkbox', v: w ? w.stokBildir !== false : true }
      ] },
      { k: 'note', label: 'Not', type: 'textarea', v: w?.note, ph: 'Hangi renk/model, alternatifler…' }
    ],
    onSubmit: (v) => {
      if (!v.url || !/^https?:\/\//i.test(v.url)) { toast('Geçerli bir http(s) linki gir', 'err'); return false; }
    }
  });
  if (!r) return;
  let item;
  r.alarmYuzde = r.alarmYuzde > 0 ? Math.min(90, r.alarmYuzde) : null;
  const alarmDegisti = !w || (w.alarmYuzde || null) !== r.alarmYuzde;
  if (isNew) { item = { id: uid(), ...r, active: true, history: [], createdAt: Date.now() }; D.watches.push(item); }
  else { Object.assign(w, r); item = w; }
  /* alarm, kurulduğu andaki fiyata göre işler (henüz fiyat yoksa ilk okumada kurulur) */
  if (alarmDegisti) { item.alarmRef = item.alarmYuzde ? (item.currentPrice || null) : null; item.alarmBildirildi = null; }
  await save(); render();
  toast('Fiyat okunuyor…');
  const res = await window.api.checkPrice(item.id);
  await veriTazele(); render();
  toast(!res.ok ? 'Fiyat okunamadı: ' + (res.error || '') : res.supheli ? 'Şüpheli fiyat okundu (' + money(res.price) + ') — kontrol et' : 'Şu anki fiyat: ' + money(res.price),
    !res.ok ? 'err' : res.supheli ? 'warn' : 'ok');
}

async function checkAllPrices() {
  const n = (D.watches || []).filter(w => w.active !== false).length;
  if (!n) { toast('Takip edilen ürün yok', 'warn'); return; }
  toast(`${n} ürün kontrol ediliyor…`);
  UI.busy.all = true; render();
  const r = await window.api.checkAllPrices();
  await veriTazele();
  UI.busy.all = false; render();
  const sonuc = r.results || [];
  const fails = sonuc.filter(x => !x.ok).length;
  const drops = sonuc.filter(x => x.dropped).length;
  const sup = sonuc.filter(x => x.supheli).length;
  toast(`${r.checked} kontrol edildi${drops ? ` · ${drops} üründe düşüş` : ''}${sup ? ` · ${sup} şüpheli fiyat` : ''}${fails ? ` · ${fails} okunamadı` : ''}`,
    sup || fails ? 'warn' : drops ? 'ok' : '');
}
async function ftTekKontrol(id) {
  UI.busy[id] = true; render(); if (UI.ftd) ftDetayCiz();
  const r = await window.api.checkPrice(id);
  await veriTazele(); UI.busy[id] = false; render(); if (UI.ftd) ftDetayCiz();
  toast(!r.ok ? 'Okunamadı: ' + (r.error || '') : r.supheli ? `Şüpheli fiyat: ${money(r.price)} — doğru mu?` : r.dropped ? `Düştü! ${money(r.prev)} → ${money(r.price)}` : 'Güncel fiyat ' + money(r.price),
    !r.ok ? 'err' : r.supheli ? 'warn' : 'ok');
}

/* ---- ana görünüm ---- */
function vFiyat(v) {
  const all = D.watches || [];
  const q = UI.q.toLowerCase();
  const ozet = new Map(all.map(w => [w.id, ftOzet(w)]));
  const dustu = (w) => { const o = ozet.get(w.id); const ref = o.d30 ?? (o.ilk && o.ilk.p); return o.cur != null && ref != null && o.cur < ref - 0.009; };
  let list = all.filter(w => !q || ((w.name || '') + (w.title || '') + w.url).toLowerCase().includes(q));
  if (UI.watchFilter === 'dusenler') list = list.filter(dustu);
  else if (UI.watchFilter === 'hedef') list = list.filter(w => ozet.get(w.id).hedefte);
  else if (UI.watchFilter === 'supheli') list = list.filter(w => ozet.get(w.id).bekleyen || ozet.get(w.id).hataliSay);
  else if (UI.watchFilter === 'hata') list = list.filter(w => w.lastError);

  const sira = UI.watchSort || 'hareket';
  const yuzde7 = (w) => { const o = ozet.get(w.id); return ftYuzde(o.cur, o.d7 ?? (o.ilk && o.ilk.p)) ?? 0; };
  const hedefYakin = (w) => { const o = ozet.get(w.id); return w.targetPrice != null && o.cur ? (o.cur - w.targetPrice) / w.targetPrice : Infinity; };
  list = list.slice().sort((a, b) =>
    sira === 'dusen' ? yuzde7(a) - yuzde7(b)
    : sira === 'hedef' ? hedefYakin(a) - hedefYakin(b)
    : sira === 'ad' ? ftAd(a).localeCompare(ftAd(b), 'tr')
    : ((ozet.get(b.id).sonDegisim || {}).t || 0) - ((ozet.get(a.id).sonDegisim || {}).t || 0));

  const bekleyenler = all.map(w => ({ w, b: ozet.get(w.id).bekleyen })).filter(x => x.b);
  const dusen7 = all.filter(w => { const o = ozet.get(w.id); return o.cur != null && o.d7 != null && o.cur < o.d7 - 0.009; }).length;
  const hedefSay = all.filter(w => ozet.get(w.id).hedefte).length;
  const hataSay = all.filter(w => w.lastError).length;

  const hours = ftKontrolSaati();
  head('Fiyat Takibi', all.length ? `${all.length} ürün · ${ftSaatAd(hours)} kontrol · son tarama ${ago(D.settings.lastPriceSweep)}` : 'Beğendiğin ürünlerin fiyatını takip et',
    `<div class="search"><input id="q" placeholder="Ara…" value="${esc(UI.q)}"></div>
     ${ftSaatSecici()}
     <button class="btn sm" id="pAll" ${UI.busy.all ? 'disabled' : ''}>${UI.busy.all ? '<span class="spin">◌</span> kontrol ediliyor' : '↻ Hepsini Kontrol Et'}</button>
     <button class="btn primary sm" id="add">+ Ürün Ekle</button>`);

  v.innerHTML = `<div class="stack">
    ${all.length ? `<div class="grid g4">
      <div class="card stat"><div class="lbl">Takipte</div><div class="val">${all.length}</div><div class="hint">${all.filter(w => w.active !== false).length} aktif ürün</div></div>
      <div class="card stat ${dusen7 ? 'green' : ''}"><div class="lbl">Son 7 günde düşen</div><div class="val">${dusen7}</div><div class="hint">${dusen7 ? 'fiyatı bir hafta öncesinden ucuz' : 'bu hafta düşüş yok'}</div></div>
      <div class="card stat ${hedefSay ? 'green' : ''}"><div class="lbl">Hedefte</div><div class="val">${hedefSay}</div><div class="hint">${all.filter(w => w.targetPrice != null).length} üründe hedef var</div></div>
      <div class="card stat ${bekleyenler.length ? 'orange' : hataSay ? 'red' : ''}"><div class="lbl">Kontrol bekleyen</div><div class="val">${bekleyenler.length + hataSay}</div>
        <div class="hint">${bekleyenler.length ? bekleyenler.length + ' şüpheli fiyat' : ''}${bekleyenler.length && hataSay ? ' · ' : ''}${hataSay ? hataSay + ' okunamadı' : ''}${!bekleyenler.length && !hataSay ? 'her şey yolunda' : ''}</div></div>
    </div>` : ''}

    ${bekleyenler.length ? `<div class="card ft-supheli-kart">
      <h3><span class="ft-uyari-ik">!</span> Şüpheli fiyat — kontrol et<span class="sp"></span>
        <span class="muted" style="font-weight:450;font-size:11.5px">%${ftEsik().dus}'den fazla düşüş ya da %${ftEsik().art}'den fazla artış · Ayarlar'dan değişir</span></h3>
      <div class="muted" style="font-size:12px;margin:-6px 0 12px;line-height:1.6">Bu fiyatlar grafiğe ve bildirimlere işlenmedi. Sayfada gerçekten bu fiyat varsa <b class="hl">Doğru</b> de; taksit tutarı, kargo ya da indirim miktarı okunmuşsa <b class="hl">Hatalı</b> de — o değer bir daha seçilmez.</div>
      ${bekleyenler.map(x => ftBekleyenSatir(x.w, x.b)).join('')}
    </div>` : ''}

    <div class="flexr wrap" style="justify-content:space-between">
      <div class="seg" id="wfilt">
        ${[['hepsi', 'Hepsi'], ['dusenler', 'Fiyatı Düşenler'], ['hedef', 'Hedefe Ulaşanlar'], ['supheli', 'Şüpheli'], ['hata', 'Okunamayanlar']]
          .map(o => `<button data-f="${o[0]}" class="${UI.watchFilter === o[0] ? 'on' : ''}">${o[1]}</button>`).join('')}
      </div>
      <div class="seg" id="wsira" title="Sıralama">
        ${[['hareket', 'Son hareket'], ['dusen', 'En çok düşen'], ['hedef', 'Hedefe yakın'], ['ad', 'Ad']]
          .map(o => `<button data-s="${o[0]}" class="${sira === o[0] ? 'on' : ''}">${o[1]}</button>`).join('')}
      </div>
    </div>

    ${!list.length ? `<div class="card">${empty('◎', all.length ? 'Bu filtrede ürün yok.' : 'Takip listesi boş.<br>Trendyol, Amazon veya başka bir mağazanın ürün linkini ekle.')}</div>` : `
    <div class="grid g2">${list.map(w => ftKart(w, ozet.get(w.id))).join('')}</div>`}
  </div>`;

  $('#add').onclick = () => editWatch();
  $('#pAll').onclick = checkAllPrices;
  const ftSaat = $('#ftSaat');
  if (ftSaat) ftSaat.onchange = () => { ftSaatAyarla(ftSaat.value); render(); };
  wireSearch('q', 'q');
  $$('#wfilt button').forEach(el => el.onclick = () => { UI.watchFilter = el.dataset.f; render(); });
  $$('#wsira button').forEach(el => el.onclick = () => { UI.watchSort = el.dataset.s; render(); });
  ftOlaylariBagla(v);
  ftGrafikBagla(v);
}

function ftKart(w, o) {
  const { kovalar, olcek } = ftAralikHesap(o.seri, 'hepsi', 'oto');
  const sd = o.sonDegisim;
  const toplamY = o.ilk ? ftYuzde(o.cur, o.ilk.p) : null;
  const y7 = ftYuzde(o.cur, o.d7), y30 = ftYuzde(o.cur, o.d30);
  const yorum = ftYorumlar(w, o).filter(x => x.tip !== 'bilgi' || /gündür|oynak|yeni başladı/.test(x.m));
  const kenar = o.bekleyen ? 'border-color:rgba(255,159,10,.45)' : o.hedefte ? 'border-color:rgba(48,209,88,.4)' : '';
  const kisa = (y, et) => y == null ? '' : `<span class="ft-mini ${Math.abs(y) < 0.05 ? '' : y < 0 ? 'pos' : 'neg'}">${et} ${Math.abs(y) < 0.05 ? 'sabit' : (y < 0 ? '↓' : '↑') + '%' + fmtNum(Math.abs(y), 1)}</span>`;
  return `<div class="card ft-kart" style="${kenar}">
    <h3 style="align-items:flex-start;margin-bottom:10px">
      <span class="ft-ad" data-wdetay="${w.id}">${esc(ftAd(w))}</span>
      <button class="btn sm ghost" data-wcheck="${w.id}" title="Şimdi kontrol et">${UI.busy[w.id] ? '<span class="spin">◌</span>' : '↻'}</button>
      <button class="btn sm ghost" data-wedit="${w.id}" title="Düzenle">✎</button>
      <button class="btn sm ghost" data-wdel="${w.id}" style="color:#ff8d85" title="Sil">✕</button>
    </h3>
    <div class="flexr wrap" style="align-items:baseline;gap:8px 10px;margin-bottom:6px">
      <span class="num" style="font-size:26px;font-weight:600;letter-spacing:-.8px">${money(o.cur)}</span>
      ${sd ? ftDegisimRozet(sd.fark, ftYuzde(o.cur, sd.onceki), ago(sd.t)) : ''}
      ${o.hedefte ? '<span class="tag green">🎯 hedefte</span>' : ''}
      ${w.stok === false ? '<span class="tag red">stokta yok</span>' : ''}
      ${w.alarmYuzde ? `<span class="tag ${w.alarmBildirildi ? 'green' : ''}" title="${w.alarmRef ? money(w.alarmRef) + ' fiyatından %' + w.alarmYuzde + ' düşünce (' + money(w.alarmRef * (1 - w.alarmYuzde / 100)) + ') haber verilir' : 'ilk okumada kurulur'}">📉 %${fmtNum(w.alarmYuzde, 0)}${w.alarmBildirildi ? ' ✓' : ''}</span>` : ''}
    </div>
    <div class="flexr wrap" style="gap:4px 12px;margin-bottom:10px;font-size:11.5px">
      ${kisa(y7, '7 gün')}${kisa(y30, '30 gün')}${kisa(toplamY, 'takipten beri')}
      ${o.ilk ? `<span class="muted">${o.gunSayisi ? o.gunSayisi + ' gündür takipte' : 'bugün eklendi'}</span>` : ''}
    </div>
    ${o.bekleyen ? `<div class="ft-kart-uyari"><span class="ft-uyari-ik">!</span><span>Son okunan <b>${money(o.bekleyen.p)}</b> şüpheli — grafiğe işlenmedi.</span>
      <span class="link" data-wkabul="${w.id}">doğru</span><span class="link" data-wred="${w.id}">hatalı</span></div>` : ''}
    <div class="ft-grafik-kutu" data-wdetay="${w.id}" title="Ayrıntılı grafik">
      ${o.seri.length >= 1 ? ftGrafik('ftk_' + w.id, kovalar, olcek, { W: 520, H: 150, hedef: w.targetPrice, kompakt: true }) : '<div class="ftg-bos">Grafik için ölçüm bekleniyor</div>'}
      ${kovalar.length ? `<div class="ft-grafik-alt"><span>${FT_OLCEK_AD[olcek]} · ${kovalar.length} ${olcek === 'gun' ? 'gün' : olcek === 'hafta' ? 'hafta' : 'ay'}</span>
        ${o.hataliSay && !o.bekleyen ? `<span class="ft-hatali-not">${o.hataliSay} hatalı ölçüm grafiğe alınmadı</span>` : ''}<span class="link">ayrıntı →</span></div>` : ''}
    </div>
    <div class="ft-uclu">
      <div><span>En düşük</span><b class="pos num">${o.low ? money(o.low.p) : '—'}</b><i>${o.low ? fmtShort(o.low.t) : ''}</i></div>
      <div><span>Ortalama</span><b class="num">${o.ort ? money(Math.round(o.ort)) : '—'}</b><i>${o.ort && o.cur ? (Math.abs(ftYuzde(o.cur, o.ort)) < 0.5 ? 'ortalamada' : '%' + fmtNum(Math.abs(ftYuzde(o.cur, o.ort)), 1) + (o.cur < o.ort ? ' altında' : ' üstünde')) : ''}</i></div>
      <div><span>${w.targetPrice != null ? 'Hedef' : 'En yüksek'}</span><b class="num ${w.targetPrice != null ? 'hl' : 'neg'}">${w.targetPrice != null ? money(w.targetPrice) : o.high ? money(o.high.p) : '—'}</b>
        <i>${w.targetPrice != null ? (o.hedefte ? 'ulaşıldı' : o.cur ? money(o.cur - w.targetPrice) + ' kaldı' : '') : o.high ? fmtShort(o.high.t) : ''}</i></div>
    </div>
    ${ftYorumHTML(yorum, 2)}
    ${w.note ? `<div class="note" style="margin-top:10px">${esc(w.note)}</div>` : ''}
    <div class="sep" style="margin:12px 0 10px"></div>
    <div class="flexr" style="justify-content:space-between;font-size:11px">
      <span class="muted">${w.lastError
        ? `<span class="neg">⚠ ${esc(w.lastError)}</span> <span class="muted">· sonraki taramada tekrar denenecek</span> <span class="link" data-wsolve="${w.id}">tarayıcıda aç</span> <span class="link" data-wdebug="${w.id}">teşhis oluştur</span>`
        : 'kontrol ' + ago(w.lastChecked) + (w.lastMethod === 'tarayıcı' ? ' · tarayıcıyla' : '')}</span>
      <span class="link" data-wopen="${w.id}">sayfayı aç ↗</span>
    </div>
  </div>`;
}

function ftOlaylariBagla(kok) {
  const bul = (id) => D.watches.find(x => x.id === id);
  $$('[data-wedit]', kok).forEach(el => el.onclick = () => editWatch(bul(el.dataset.wedit)));
  $$('[data-wopen]', kok).forEach(el => el.onclick = () => window.api.openExternal(bul(el.dataset.wopen).url));
  $$('[data-wdetay]', kok).forEach(el => el.onclick = () => ftDetayAc(el.dataset.wdetay));
  $$('[data-wkabul]', kok).forEach(el => el.onclick = (e) => { e.stopPropagation(); ftBekleyenKabul(bul(el.dataset.wkabul)); });
  $$('[data-wred]', kok).forEach(el => el.onclick = (e) => { e.stopPropagation(); ftBekleyenRed(bul(el.dataset.wred)); });
  $$('[data-wcheck]', kok).forEach(el => el.onclick = () => ftTekKontrol(el.dataset.wcheck));
  $$('[data-wdebug]', kok).forEach(el => el.onclick = async () => {
    toast('Sayfa inceleniyor, ~15 saniye…');
    const r = await window.api.debugPrice(el.dataset.wdebug);
    toast(r.ok ? 'Teşhis dosyası yazıldı: ' + r.path : 'Teşhis başarısız: ' + (r.error || ''), r.ok ? 'ok' : 'err');
  });
  $$('[data-wsolve]', kok).forEach(el => el.onclick = async () => {
    await window.api.solveCheck(bul(el.dataset.wsolve).url);
    toast('Sayfa yüklenip fiyatı görünce pencereyi kapat, sonra ↻ ile tekrar dene', 'warn');
  });
  $$('[data-wdel]', kok).forEach(el => el.onclick = async () => {
    const w = bul(el.dataset.wdel);
    if (await confirmDel(`"${ftAd(w)}" takipten çıkarılacak.`)) {
      D.watches = D.watches.filter(x => x.id !== w.id);
      if (UI.ftd && UI.ftd.id === w.id) ftDetayKapat();
      touch(); toast('Silindi');
    }
  });
}

/* ---- ayrıntı penceresi ---- */
function ftDetayAc(id) {
  UI.ftd = { id, aralik: (UI.ftdTercih && UI.ftdTercih.aralik) || 'hepsi', olcek: (UI.ftdTercih && UI.ftdTercih.olcek) || 'oto', olcumAcik: false, tabloHepsi: false };
  document.addEventListener('keydown', ftDetayTus);
  ftDetayCiz();
}
function ftDetayKapat() {
  UI.ftd = null; document.removeEventListener('keydown', ftDetayTus);
  const r = $('#modalRoot'); if (r) r.innerHTML = '';
}
function ftDetayTus(e) { if (e.key === 'Escape' && UI.ftd) ftDetayKapat(); }

function ftDetayCiz() {
  const st = UI.ftd; if (!st) return;
  const w = (D.watches || []).find(x => x.id === st.id);
  if (!w) return ftDetayKapat();
  const o = ftOzet(w);
  const { kovalar, olcek, bas } = ftAralikHesap(o.seri, st.aralik, st.olcek);
  const aralikSeri = o.seri.filter(x => x.t >= bas);
  const aralikIlk = ftFiyatAn(o.seri, bas);
  const aMin = kovalar.length ? Math.min(...kovalar.map(k => k.min)) : null;
  const aMax = kovalar.length ? Math.max(...kovalar.map(k => k.max)) : null;
  const aYuzde = ftYuzde(o.cur, aralikIlk);
  const birim = olcek === 'gun' ? 'Gün' : olcek === 'hafta' ? 'Hafta' : 'Ay';
  const tablo = kovalar.map((k, i) => ({ k, fark: i ? k.kapanis - kovalar[i - 1].kapanis : null, onceki: i ? kovalar[i - 1].kapanis : null })).reverse();
  const tabloGoster = st.tabloHepsi ? tablo : tablo.slice(0, 8);
  const host = (() => { try { return new URL(w.url).hostname.replace(/^www\./, ''); } catch (_) { return ''; } })();
  const olcumler = o.g.slice().reverse();

  $('#modalRoot').innerHTML = `<div class="overlay" id="ftdOverlay"><div class="modal wide ft-detay">
    <div class="ft-detay-bas">
      <div style="flex:1;min-width:0">
        <h3 style="margin-bottom:3px">${esc(ftAd(w))}</h3>
        <div class="muted" style="font-size:11.5px">${esc(host)} · ${o.ilk ? fmtDate(o.ilk.t) + "'den beri takipte" : 'henüz ölçüm yok'} · kontrol ${ago(w.lastChecked)}</div>
      </div>
      <button class="btn sm ghost" data-wcheck="${w.id}" title="Şimdi kontrol et">${UI.busy[w.id] ? '<span class="spin">◌</span>' : '↻'}</button>
      <button class="btn sm ghost" data-wedit="${w.id}">✎</button>
      <button class="btn sm ghost" id="ftdKapat" title="Kapat (Esc)">✕</button>
    </div>

    <div class="flexr wrap" style="align-items:baseline;gap:8px 12px;margin:14px 0 4px">
      <span class="num" style="font-size:32px;font-weight:650;letter-spacing:-1px">${money(o.cur)}</span>
      ${aralikIlk != null ? ftDegisimRozet(o.cur - aralikIlk, aYuzde, ({ hepsi: 'takipten beri', 7: 'son 7 gün', 30: 'son 30 gün', 90: 'son 3 ay', 365: 'son 1 yıl' })[st.aralik]) : ''}
      ${o.hedefte ? '<span class="tag green">🎯 hedefte</span>' : ''}
    </div>

    ${o.bekleyen ? ftBekleyenSatir(w, o.bekleyen) : ''}

    <div class="flexr wrap" style="justify-content:space-between;margin:14px 0 8px">
      <div class="seg" id="ftdAralik">${FT_ARALIK.map(a => `<button data-a="${a[0]}" class="${st.aralik === a[0] ? 'on' : ''}">${a[1]}</button>`).join('')}</div>
      <div class="seg" id="ftdOlcek">${FT_OLCEK.map(a => `<button data-o="${a[0]}" class="${st.olcek === a[0] ? 'on' : ''}">${a[0] === 'oto' && st.olcek === 'oto' ? 'Oto · ' + FT_OLCEK_AD[olcek] : a[1]}</button>`).join('')}</div>
    </div>
    <div class="ft-detay-grafik">${ftGrafik('ftd_' + w.id, kovalar, olcek, { W: 860, H: 270, hedef: w.targetPrice })}</div>
    <div class="ft-lejant"><span><i class="dus"></i>düştü</span><span><i class="art"></i>arttı</span><span><i class="bant"></i>dönem içi en düşük–en yüksek</span>${w.targetPrice != null ? '<span><i class="hedef"></i>hedef</span>' : ''}${o.hataliSay ? `<span class="ft-hatali-not">${o.hataliSay} hatalı ölçüm grafikte yok</span>` : ''}</div>

    <div class="grid g4" style="margin-top:16px;gap:10px">
      <div class="ft-kutu"><span>Bu aralıkta en düşük</span><b class="pos num">${money(aMin)}</b></div>
      <div class="ft-kutu"><span>Bu aralıkta en yüksek</span><b class="neg num">${money(aMax)}</b></div>
      <div class="ft-kutu"><span>Ortalama (tüm takip)</span><b class="num">${o.ort ? money(Math.round(o.ort)) : '—'}</b></div>
      <div class="ft-kutu"><span>Fiyat değişimi</span><b class="num">${aralikSeri.length}</b><i>${o.sabitGun ? o.sabitGun + ' gündür sabit' : 'bugün değişti'}</i></div>
    </div>

    <div class="ft-bolum-baslik">Ne anlama geliyor?</div>
    ${ftYorumHTML(ftYorumlar(w, o))}

    ${tablo.length ? `<div class="ft-bolum-baslik">${FT_OLCEK_AD[olcek]} döküm</div>
    <div class="ft-tablo">
      <div class="ft-tr ft-th"><span>${birim}</span><span>Kapanış</span><span>Değişim</span><span>En düşük – en yüksek</span></div>
      ${tabloGoster.map(r => `<div class="ft-tr">
        <span>${esc(ftKovaEtiket(r.k, olcek, true))}${r.k.suruyor ? ' <i class="muted">· sürüyor</i>' : ''}</span>
        <span class="num">${money(r.k.kapanis)}</span>
        <span class="num ${r.fark == null || Math.abs(r.fark) < 0.009 ? 'muted' : r.fark < 0 ? 'pos' : 'neg'}">${r.fark == null ? '—' : Math.abs(r.fark) < 0.009 ? 'aynı' : (r.fark < 0 ? '↓ ' : '↑ ') + money(Math.abs(r.fark)) + ' · %' + fmtNum(Math.abs(r.fark / r.onceki * 100), 1)}</span>
        <span class="num muted">${r.k.max - r.k.min > 0.009 ? money(r.k.min) + ' – ' + money(r.k.max) : 'sabit'}</span>
      </div>`).join('')}
      ${tablo.length > 8 ? `<div class="ft-tablo-alt"><span class="link" id="ftdTablo">${st.tabloHepsi ? 'daha az göster' : 'tümünü göster (' + tablo.length + ')'}</span></div>` : ''}
    </div>` : ''}

    <div class="ft-bolum-baslik ft-acilir" id="ftdOlcum">${st.olcumAcik ? '▾' : '▸'} Tüm ölçümler <span class="muted">(${o.g.length}${o.hataliSay ? ` · <span style="color:var(--orange)">${o.hataliSay} şüpheli</span>` : ''})</span>
      ${o.hataliSay ? `<span class="sp"></span><button class="btn sm ghost" id="ftdTemizle">Hatalıların hepsini sil</button>` : ''}</div>
    ${st.olcumAcik ? `<div class="ft-olcumler">${olcumler.map((x, i) => {
      const once = olcumler.slice(i + 1).find(y => !y.hatali);
      const f = once && !x.hatali ? x.p - once.p : null;
      return `<div class="ft-olcum ${x.hatali ? 'hatali' : ''}">
        <span class="muted">${new Date(x.t).toLocaleString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
        <span class="num"><b>${money(x.p)}</b></span>
        <span class="num ${f == null || Math.abs(f) < 0.009 ? 'muted' : f < 0 ? 'pos' : 'neg'}">${x.hatali ? '<span class="tag orange">hatalı görünüyor</span>' : f == null ? 'ilk ölçüm' : (f < 0 ? '↓ ' : '↑ ') + money(Math.abs(f))}${x.ok ? ' <span class="tag">onaylı</span>' : ''}</span>
        <span class="ft-olcum-is">${x.hatali ? `<span class="link" data-odogru="${x.t}">doğru</span>` : ''}<span class="link neg" data-osil="${x.t}" data-ohatali="${x.hatali ? 1 : ''}">sil</span></span>
      </div>`; }).join('')}</div>` : ''}

    <div class="muted" style="font-size:11px;margin-top:16px;line-height:1.6">Şüpheli fiyat eşiği: %${ftEsik().dus} düşüş / %${ftEsik().art} artış${ftEsik().acik ? '' : ' (koruma kapalı)'} — Ayarlar → Fiyat Takibi'nden değiştirebilirsin. Hatalı denen değerler (${(w.hataliDegerler || []).length ? (w.hataliDegerler || []).map(h => money(h)).join(', ') : 'yok'}) bir daha seçilmez.</div>
  </div></div>`;

  const kok = $('#modalRoot');
  $('#ftdOverlay').onclick = (e) => { if (e.target.id === 'ftdOverlay') ftDetayKapat(); };
  $('#ftdKapat').onclick = ftDetayKapat;
  const tercih = () => { UI.ftdTercih = { aralik: st.aralik, olcek: st.olcek }; };
  $$('#ftdAralik button', kok).forEach(b => b.onclick = () => { st.aralik = b.dataset.a; tercih(); ftDetayCiz(); });
  $$('#ftdOlcek button', kok).forEach(b => b.onclick = () => { st.olcek = b.dataset.o; tercih(); ftDetayCiz(); });
  const tb = $('#ftdTablo'); if (tb) tb.onclick = () => { st.tabloHepsi = !st.tabloHepsi; ftDetayCiz(); };
  $('#ftdOlcum').onclick = (e) => { if (e.target.closest('#ftdTemizle')) return; st.olcumAcik = !st.olcumAcik; ftDetayCiz(); };
  const tm = $('#ftdTemizle'); if (tm) tm.onclick = (e) => { e.stopPropagation(); ftTumHatalilariSil(w); };
  $$('[data-osil]', kok).forEach(el => el.onclick = () => ftOlcumSil(w, Number(el.dataset.osil), !!el.dataset.ohatali));
  $$('[data-odogru]', kok).forEach(el => el.onclick = () => ftOlcumDogru(w, Number(el.dataset.odogru)));
  ftOlaylariBagla(kok);
  // detaydaki ✎: önce detayı kapat ki modal üst üste binmesin
  $$('[data-wedit]', kok).forEach(el => el.onclick = () => { ftDetayKapat(); editWatch(w); });
  ftGrafikBagla(kok);
}
