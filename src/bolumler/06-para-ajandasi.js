'use strict';
/* ============================================================
   PARA AJANDASI — vadelerin takvime düşmesi

   Kart son ödeme / hesap kesimi, abonelik yenileme, borç ve alacak
   vadeleri tek takvimde görünür. Hiçbir yeni veri istenmez.
   ============================================================ */

/* cardCalc 12 aylık takvim kuruyor; takvimde 42 hücre × kart kadar
   çağrılmasın diye render başına bir kez hesaplanır. */
let _kartNB = null, _kartNBTik = -1;
function kartlarHesapli() {
  if (_kartNBTik !== RENDER_TIK) { _kartNB = (D.cards || []).map(c => ({ c, x: cardCalc(c) })); _kartNBTik = RENDER_TIK; }
  return _kartNB;
}

/* bir aboneliğin tam o güne denk gelip gelmediği */
function abonelikGunuMu(s, iso) {
  if (s.active === false || !s.nextRenew) return false;
  const hedef = parseD(iso), d = parseD(s.nextRenew);
  if (!hedef || !d) return false;
  const c = s.cycle || 'monthly';
  let guard = 0;
  while (d < hedef && guard++ < 600) {
    if (c === 'weekly') d.setDate(d.getDate() + 7);
    else if (c === 'quarterly') d.setMonth(d.getMonth() + 3);
    else if (c === 'yearly') d.setFullYear(d.getFullYear() + 1);
    else d.setMonth(d.getMonth() + 1);
  }
  return toISO(d) === iso;
}

/* borç/alacak planının o güne düşen taksidi */
function borcGunuTutari(n, iso) {
  if (n.bitti || n.supheli || !n.baslangic) return 0;
  for (let j = n.odenen; j < n.adet; j++) {
    if (ayEkle(n.baslangic, j) !== iso) continue;
    const kur = n.aylik > 0 ? n.aylikTRY / n.aylik : 0;
    return (j === n.odenen ? Math.max(0, n.aylik - n.kismi) : n.aylik) * kur;
  }
  return 0;
}

const VADE_TUR = {
  kartOdeme: ['▤', 'Kart ödemesi', 'var(--red)', 'red'],
  kesim:     ['◷', 'Hesap kesimi', 'var(--accent)', 'blue'],
  abonelik:  ['↻', 'Abonelik', 'var(--purple)', 'purple'],
  kredi:     ['⌂', 'Kredi taksiti', 'var(--orange)', 'orange'],
  borc:      ['▼', 'Borç', 'var(--red)', 'red'],
  alacak:    ['▲', 'Alacak', 'var(--green)', 'green'],
  depozito:  ['⚿', 'Depozito iadesi', 'var(--accent)', 'blue']
};

/* Verilen güne düşen tüm para vadeleri */
function paraVadeleri(iso) {
  const out = [];
  const d = parseD(iso);
  if (!d) return out;
  const gun = d.getDate();
  const sonGun = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  const i = ayFarki(buAyKey(), ayAnahtar(d));          // 0 = bu ay
  const ayninGunu = (tarih) => {
    const t = parseD(tarih);
    return t ? Math.min(t.getDate(), sonGun) === gun : false;
  };

  for (const { c, x } of kartlarHesapli()) {
    for (const e of x.ekstreler) {
      if (e.sonOdeme !== iso) continue;
      const tutar = e.kesildi ? Math.max(0, e.kalan) : Math.max(0, e.yeni);
      if (tutar <= 0.005 && !e.kesildi) continue;
      out.push({ tur: 'kartOdeme', ad: `${c.name || 'Kredi kartı'} · ${ayEtiketi(e.ay)} ekstresi son ödeme`, tutar, yon: 'cikan',
        ipucu: e.kesildi ? (e.kalan <= 0.005 ? 'ödendi ✓' : e.kalanAsgari > 0.005 ? `kalan asgari ${money(e.kalanAsgari)}` : 'asgari ödendi')
          : `tahmini · ${e.taksit > 0.005 ? money(e.taksit) + ' taksit' : 'taksit yok'}${e.tek > 0.005 ? ' + ' + money(e.tek) + ' harcama' : ''}`,
        git: 'kart' });
    }
    if (c.statementDate && ayninGunu(c.statementDate) && i >= 0) {
      out.push({ tur: 'kesim', ad: (c.name || 'Kredi kartı') + ' hesap kesimi', tutar: 0, yon: '',
        ipucu: x.otoTaksitAcik ? 'taksitler ekstreye yazılır' : 'yeni dönem başlar', git: 'kart' });
    }
  }

  for (const s of (D.subs || [])) {
    if (!abonelikGunuMu(s, iso)) continue;
    out.push({ tur: 'abonelik', ad: s.name || 'Abonelik', yon: 'cikan',
      tutar: toTRY(Number(s.amount) || 0, s.currency || 'TRY') || 0,
      ipucu: CYCLE[s.cycle || 'monthly'], git: 'abonelik' });
  }

  for (const b of (D.borclar || [])) {
    const n = borcNormal(b);
    const t = borcGunuTutari(n, iso);
    if (t <= 0.005) continue;
    out.push({ tur: n.alacakMi ? 'alacak' : 'borc', yon: n.alacakMi ? 'giren' : 'cikan', tutar: t,
      ad: (n.kisi || (n.alacakMi ? 'Alacak' : 'Borç')) + (n.alacakMi ? ' — tahsilat' : ' — ödeme'),
      ipucu: n.adet > 1 ? `${n.odenen + 1}/${n.adet}. taksit` : 'tek seferlik', git: 'gelir' });
  }

  for (const n of depozitoOzet().acik) if (n.iadeTarihi === iso) out.push({ tur: 'depozito', yon: n.verdim ? 'giren' : 'cikan', tutar: n.kalanTRY || 0,
    ad: n.krediId ? `${n.ad} çözülüyor` : `${n.ad} — depozito iadesi`, ipucu: n.kisi || (n.verdim ? 'geri alacaksın' : 'geri vereceksin'), git: 'gelir' });

  try { out.push(...krediVadeleri(iso)); } catch (e) { console.error('[takvim] kredi', e); }

  out.sort((a, z) => z.tutar - a.tutar);
  return out;
}

function vadeSatiri(k, kompakt = false) {
  const tr = VADE_TUR[k.tur] || VADE_TUR.borc;
  return `<div class="item vade${kompakt ? ' kompakt' : ''}" data-vade="${k.git || ''}">
    <div class="vade-ikon" style="color:${tr[2]}">${tr[0]}</div>
    <div class="body">
      <div class="t">${esc(k.ad)}<span class="tag ${tr[3]}">${tr[1]}</span></div>
      ${k.ipucu ? `<div class="m"><span>${esc(k.ipucu)}</span></div>` : ''}
    </div>
    ${k.tutar > 0.005 ? `<div class="num vade-t" style="color:${k.yon === 'giren' ? 'var(--green)' : ''}">${k.yon === 'giren' ? '+' : '−'}${money(k.tutar)}</div>` : ''}
  </div>`;
}

/* Önümüzdeki N günün vade listesi — boş günler atlanır */
function paraAjandasi(gunSayisi = 30) {
  const bas = today0();
  const gunler = [];
  let giren = 0, cikan = 0;
  for (let i = 0; i < gunSayisi; i++) {
    const d = new Date(bas.getFullYear(), bas.getMonth(), bas.getDate() + i);
    const iso = toISO(d);
    const kalemler = paraVadeleri(iso);
    if (!kalemler.length) continue;
    kalemler.forEach(k => { if (k.yon === 'giren') giren += k.tutar; else if (k.yon === 'cikan') cikan += k.tutar; });
    gunler.push({ iso, gun: i, kalemler });
  }
  return { gunler, giren, cikan, net: giren - cikan };
}

function gununKayitlari(iso) {
  const evs = (D.events || []).map(e => ({ ...e, _n: nextOccurrence(e.date, e.repeatYearly) })).filter(e => e._n === iso);
  const gorevler = (D.tasks || []).filter(t => t.due === iso);
  const tatiller = tatilleriBul(iso);
  const paralar = paraVadeleri(iso);
  return { evs, gorevler, tatiller, paralar };
}

function vGunler(v) {
  if (!UI.takvimAy) { const b = today0(); UI.takvimAy = { y: b.getFullYear(), m: b.getMonth() }; }
  if (!UI.gunGorunum) UI.gunGorunum = 'takvim';
  if (!UI.secilenGun) UI.secilenGun = toISO(today0());

  const AYLAR = ['Ocak','Şubat','Mart','Nisan','Mayıs','Haziran','Temmuz','Ağustos','Eylül','Ekim','Kasım','Aralık'];
  const { y, m } = UI.takvimAy;
  const bugunISO = toISO(today0());

  const q = UI.q.toLowerCase();
  const tumEvs = (D.events || []).map(e => { const nx = nextOccurrence(e.date, e.repeatYearly); return { ...e, _n: nx, _d: daysTo(nx) }; })
    .filter(e => !q || (e.title + ' ' + (e.note || '') + ' ' + (e.place || '')).toLowerCase().includes(q));
  const upcoming = tumEvs.filter(e => e._d >= 0).sort((p, r) => p._d - r._d);
  const past = tumEvs.filter(e => e._d < 0 && !etkinlikGecikti(e)).sort((p, r) => r._d - p._d);
  const geciken = tumEvs.filter(etkinlikGecikti).sort((p, r) => r._d - p._d);

  head('Takvim & Önemli Günler', `${geciken.length ? geciken.length + ' etkinliğin zamanı geçti · ' : ''}${upcoming.length} yaklaşan · kart, abonelik ve borç vadeleri takvimde · resmî tatiller gömülü`,
    `<div class="seg" id="gorunum">
       <button data-g="takvim" class="${UI.gunGorunum === 'takvim' ? 'on' : ''}">Takvim</button>
       <button data-g="saat" class="${UI.gunGorunum === 'saat' ? 'on' : ''}" title="Bugün ve sonraki 6 gün, saat saat">🕘 7 gün · saat saat</button>
       <button data-g="liste" class="${UI.gunGorunum === 'liste' ? 'on' : ''}">Liste</button>
     </div>
     <button class="btn sm ${UI.paraTakvim === false ? 'ghost' : ''}" id="paraTakvim" title="Kart, abonelik ve borç vadelerini takvimde göster">${UI.paraTakvim === false ? '○' : '●'} Para vadeleri</button>
     <div class="search"><input id="q" placeholder="Ara…" value="${esc(UI.q)}"></div>
     <button class="btn primary sm" id="add">+ Yeni</button>`);

  const gecikenKart = geciken.length ? `<div class="card ev-geciken">
      <h3 style="color:#ff9d95">Zamanı geçenler<span class="sp"></span><span class="muted" style="font-weight:450">tamamlandıysa işaretle, değilse yeni tarih ver</span></h3>
      <div class="timeline">${geciken.map(e => eventRow(e)).join('')}</div></div>` : '';

  /* ---------------- 7 GÜN · SAAT SAAT (06b-hafta-saat.js) ---------------- */
  if (UI.gunGorunum === 'saat') {
    v.innerHTML = `<div class="stack">${gecikenKart}${haftaSaatKart()}</div>`;
    haftaSaatBagla(v);
    const pt = $('#paraTakvim');
    if (pt) pt.onclick = () => { UI.paraTakvim = UI.paraTakvim === false; render(); };
  }
  /* ---------------- TAKVİM GÖRÜNÜMÜ ---------------- */
  else if (UI.gunGorunum === 'takvim') {
    const ilk = new Date(y, m, 1);
    const kaydir = (ilk.getDay() + 6) % 7;          // pazartesi = 0
    const gunSayisi = new Date(y, m + 1, 0).getDate();
    const toplamHucre = Math.ceil((kaydir + gunSayisi) / 7) * 7;

    let hucreler = '';
    for (let i = 0; i < toplamHucre; i++) {
      const gunNo = i - kaydir + 1;
      const tarih = new Date(y, m, gunNo);
      const iso = toISO(tarih);
      const ayDisi = gunNo < 1 || gunNo > gunSayisi;
      const { evs, gorevler, tatiller, paralar } = gununKayitlari(iso);
      const haftaSonu = [0, 6].includes(tarih.getDay());
      const tatilTuru = tatiller.length ? tatiller[0].tur : null;
      const secili = iso === UI.secilenGun;
      const bugun = iso === bugunISO;
      const paraGoster = UI.paraTakvim !== false ? paralar : [];

      const cipler = [
        ...tatiller.map(t => `<span class="cip ${TATIL_TUR[t.tur][0]}">${esc(t.ad)}</span>`),
        ...paraGoster.slice(0, 2).map(k => {
          const tr = VADE_TUR[k.tur];
          return `<span class="cip para ${tr[3]}">${tr[0]} ${k.tutar > 0.005 ? fmtNum(k.tutar, 0) + '₺' : esc(k.ad.split(' ').slice(-2).join(' '))}</span>`;
        }),
        ...evs.slice(0, 2).map(e => `<span class="cip ${e.done ? 'gri' : etkinlikGecikti(e) ? 'red' : ((EV_PRIO[e.priority] || EV_PRIO.normal)[0] || 'gri')}">${e.done ? '✓ ' : ''}${esc(e.title)}</span>`),
        ...gorevler.slice(0, 1).map(t => `<span class="cip gri">${t.done ? '✓ ' : ''}${esc(t.title)}</span>`)
      ];
      const fazla = (evs.length > 2 ? evs.length - 2 : 0) + (gorevler.length > 1 ? gorevler.length - 1 : 0)
                  + (paraGoster.length > 2 ? paraGoster.length - 2 : 0);

      hucreler += `<div class="hucre${ayDisi ? ' disi' : ''}${haftaSonu ? ' hafta-sonu' : ''}${tatilTuru ? ' tatil-' + tatilTuru : ''}${secili ? ' secili' : ''}" data-gun="${iso}">
        <div class="hucre-no${bugun ? ' bugun' : ''}">${tarih.getDate()}</div>
        <div class="cipler">${cipler.join('')}${fazla > 0 ? `<span class="cip gri">+${fazla}</span>` : ''}</div>
      </div>`;
    }

    const sec = gununKayitlari(UI.secilenGun);
    const secTarih = fmtDate(UI.secilenGun, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

    v.innerHTML = `<div class="stack">
      ${gecikenKart}
      <div class="card">
        <div class="takvim-ust">
          <div class="takvim-ay">${AYLAR[m]} <span class="muted">${y}</span></div>
          <div class="sp" style="flex:1"></div>
          <div class="ay-gez">
            <button class="btn ok-btn" id="onceki" title="Önceki ay">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></button>
            <button class="btn" id="bugunBtn">Bugün</button>
            <button class="btn ok-btn" id="sonraki" title="Sonraki ay">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg></button>
          </div>
        </div>
        <div class="takvim-baslik">${['Pzt','Sal','Çar','Per','Cum','Cmt','Paz'].map(g => `<div>${g}</div>`).join('')}</div>
        <div class="takvim">${hucreler}</div>
        <div class="takvim-lejant">
          <span><i class="nokta resmi"></i> Resmî tatil</span>
          <span><i class="nokta dini"></i> Dini bayram</span>
          <span><i class="nokta okul"></i> Okul takvimi</span>
          <span class="muted">Bir güne tıkla → o güne kayıt ekle</span>
        </div>
      </div>

      <div class="card">
        <h3>${esc(secTarih)}<span class="sp"></span>
          <button class="btn primary sm" id="gunEkle">+ Bu güne ekle</button></h3>
        ${sec.tatiller.map(t => `<div class="item ${t.tur === 'resmi' ? 'crit' : t.tur === 'dini' ? 'high' : ''}">
          <div class="body"><div class="t">${esc(t.ad)}<span class="tag ${TATIL_TUR[t.tur][0]}">${TATIL_TUR[t.tur][1]}</span></div>
          <div class="m"><span>${t.bas === t.bit ? fmtDate(t.bas) : fmtDate(t.bas, { day:'numeric', month:'long' }) + ' – ' + fmtDate(t.bit)}</span>
          ${t.not ? `<span>${esc(t.not)}</span>` : ''}</div></div></div>`).join('')}
        ${sec.paralar.map(k => vadeSatiri(k)).join('')}
        ${sec.evs.map(e => eventRow({ ...e, _d: daysTo(e._n) })).join('')}
        ${sec.gorevler.map(t => taskRow(t)).join('')}
        ${!sec.tatiller.length && !sec.evs.length && !sec.gorevler.length && !sec.paralar.length
          ? `<div class="empty" style="padding:22px"><p class="muted">Bu güne kayıtlı bir şey yok.</p></div>` : ''}
      </div>

      ${(() => {
        const aj = paraAjandasi(30);
        if (!aj.gunler.length) return '';
        return `<div class="card">
          <h3>Para Ajandası<span class="sp"></span>
            <span class="muted" style="font-weight:450">önümüzdeki 30 gün · ${aj.giren ? `+${fmtNum(aj.giren, 0)}₺ giren · ` : ''}−${fmtNum(aj.cikan, 0)}₺ çıkan</span></h3>
          ${aj.gunler.map(g => `<div class="aj-gun">
            <div class="aj-tarih">
              <div class="aj-g">${fmtDate(g.iso, { day: 'numeric' })}</div>
              <div class="aj-a">${fmtDate(g.iso, { month: 'short' })}</div>
              <div class="aj-k">${g.gun === 0 ? 'bugün' : g.gun === 1 ? 'yarın' : g.gun + ' gün'}</div>
            </div>
            <div class="aj-kalemler">${g.kalemler.map(k => vadeSatiri(k, true)).join('')}</div>
          </div>`).join('')}
          <div class="kesim-not">Bu liste kart son ödeme ve hesap kesimi tarihlerinden, abonelik yenilemelerinden ve borç/alacak vadelerinden otomatik çıkar. Kaleme tıklayınca ilgili bölüme gidersin.</div>
        </div>`;
      })()}

      ${yaklasanTatiller(120).length ? `<div class="card"><h3>Yaklaşan Tatiller<span class="sp"></span><span class="muted" style="font-weight:450">önümüzdeki 120 gün</span></h3>
        ${yaklasanTatiller(120).map(t => {
          const n = daysTo(t.bas);
          const gun = Math.round((parseD(t.bit) - parseD(t.bas)) / DAY) + 1;
          return `<div class="item">
            <div class="body"><div class="t">${esc(t.ad)}<span class="tag ${TATIL_TUR[t.tur][0]}">${TATIL_TUR[t.tur][1]}</span>${gun > 1 ? `<span class="tag">${gun} gün</span>` : ''}</div>
            <div class="m"><span>${t.bas === t.bit ? fmtDate(t.bas, { weekday:'short', day:'numeric', month:'long' }) : fmtDate(t.bas, { day:'numeric', month:'long' }) + ' – ' + fmtDate(t.bit, { weekday:'short', day:'numeric', month:'long' })}</span>
            <span class="${n <= 7 ? 'pos' : ''}">${relDays(n)}</span>${t.not ? `<span>${esc(t.not)}</span>` : ''}</div></div></div>`;
        }).join('')}
        <div class="muted" style="font-size:11px;margin-top:10px;line-height:1.6">
          Okul tarihleri MEB 2026-2027 çalışma takvimine göredir. Üniversiteler kendi akademik takvimlerini uygular —
          kendi okulunun tarihlerini "+ Yeni" ile ekleyebilirsin.</div>
      </div>` : ''}
    </div>`;

    $('#onceki').onclick = () => { const d = new Date(y, m - 1, 1); UI.takvimAy = { y: d.getFullYear(), m: d.getMonth() }; render(); };
    $('#sonraki').onclick = () => { const d = new Date(y, m + 1, 1); UI.takvimAy = { y: d.getFullYear(), m: d.getMonth() }; render(); };
    $('#bugunBtn').onclick = () => { const b = today0(); UI.takvimAy = { y: b.getFullYear(), m: b.getMonth() }; UI.secilenGun = toISO(b); render(); };
    $('#gunEkle').onclick = () => editEvent(null, UI.secilenGun);
    $$('.hucre', v).forEach(el => {
      el.onclick = () => { UI.secilenGun = el.dataset.gun; render(); };
      el.ondblclick = () => { UI.secilenGun = el.dataset.gun; editEvent(null, el.dataset.gun); };
    });
    const pt = $('#paraTakvim');
    if (pt) pt.onclick = () => { UI.paraTakvim = UI.paraTakvim === false; render(); };
    $$('[data-vade]', v).forEach(el => el.onclick = () => {
      const hedef = el.dataset.vade;
      if (hedef) { VIEW = hedef; UI.q = ''; render(); }
    });
  } else {
    /* ---------------- LİSTE GÖRÜNÜMÜ ---------------- */
    const groups = [
      ['Bu hafta', upcoming.filter(e => e._d <= 7)],
      ['Bu ay', upcoming.filter(e => e._d > 7 && e._d <= 31)],
      ['Sonra', upcoming.filter(e => e._d > 31)]
    ].filter(g => g[1].length);

    v.innerHTML = `<div class="stack">
      ${gecikenKart}
      ${upcoming.filter(e => e._d <= 3).length ? `<div class="card" style="border-color:rgba(255,159,10,.3)">
        <h3 style="color:var(--orange)">Hemen Önünde</h3>
        <div class="timeline">${upcoming.filter(e => e._d <= 3).map(e => eventRow(e)).join('')}</div></div>` : ''}
      ${groups.map(([t, arr]) => `<div class="card"><h3>${t}<span class="sp"></span><span class="muted" style="font-weight:450">${arr.length}</span></h3>
        <div class="timeline">${arr.map(e => eventRow(e)).join('')}</div></div>`).join('')}
      ${!upcoming.length ? `<div class="card">${empty('★', q ? 'Eşleşen kayıt yok.' : 'Henüz önemli gün eklemedin.<br>Doğum günleri, toplantılar, tatiller…')}</div>` : ''}
      ${past.length ? `<div class="card"><h3>Geçmiş<span class="sp"></span><span class="muted" style="font-weight:450">${past.length}</span></h3>
        <div class="timeline" style="opacity:.55">${past.slice(0, 12).map(e => eventRow(e)).join('')}</div></div>` : ''}
    </div>`;
  }

  $('#add').onclick = () => UI.gunGorunum === 'saat' ? editTask(null, null, { due: UI.hsBas || toISO(today0()) })
    : editEvent(null, UI.gunGorunum === 'takvim' ? UI.secilenGun : null);
  wireSearch('q', 'q');
  $$('#gorunum button').forEach(el => el.onclick = () => {
    /* saat görünümü takvimde seçtiğin günden başlar (seçmediysen bugünden) */
    if (el.dataset.g === 'saat' && UI.gunGorunum !== 'saat') { UI.hsBas = UI.secilenGun && UI.secilenGun >= toISO(today0()) ? UI.secilenGun : toISO(today0()); UI.hsScroll = null; }
    UI.gunGorunum = el.dataset.g; render();
  });
  wireEventRows(v);
  wireTaskRows(v);
}

function wireEventRows(v) {
  $$('[data-evedit]', v).forEach(el => el.onclick = () => editEvent(D.events.find(x => x.id === el.dataset.evedit)));
  $$('[data-evdone]', v).forEach(el => el.onclick = () => {
    const e = D.events.find(x => x.id === el.dataset.evdone); if (!e) return;
    e.done = !e.done; e.doneAt = e.done ? Date.now() : null;
    touch(); toast(e.done ? `"${e.title}" tamamlandı ✓` : 'Geri alındı', 'ok');
  });
  $$('[data-evdel]', v).forEach(el => el.onclick = async () => {
    const e = D.events.find(x => x.id === el.dataset.evdel); if (!e) return;
    if (await confirmDel(`"${e.title}" silinecek.`)) { D.events = D.events.filter(x => x.id !== e.id); touch(); toast('Silindi'); }
  });
}

/* ============================================================
   KART ÖDEMESİ — "borcumu ödedim" akışı
   Ödeme önce peşin harcama borcunu kapatır, artanla ay ay
   taksitleri kapatır. İstenirse tutar bir birikim kaleminden
   (genelde "Nakit") düşülür; birikim asla eksiye inmez.
   ============================================================ */

/* Adı nakit/cash/elden/cepte geçen ilk ₺ birikim kalemi */
function nakitBirikimi() {
  return (D.savings || []).find(s => (s.currency || 'TRY') === 'TRY' && /nakit|cash|elden|cepte/i.test(s.name || '')) || null;
}
function tlBirikimleri() {
  return (D.savings || []).filter(s => (s.currency || 'TRY') === 'TRY');
}

/* Ödemenin ekstreye etkisi — hiçbir şeyi değiştirmez */
function birikimOynat(b, delta) {
  if (!b || !delta) return 0;
  const mevcut = Number(b.amount) || 0;
  const gercek = delta < 0 ? -Math.min(Math.max(0, mevcut), -delta) : delta;
  if (!gercek) return 0;
  b.amount = yuvarla(mevcut + gercek);
  b.history = b.history || [];
  b.history.push({ t: Date.now(), a: b.amount });
  b.updatedAt = Date.now();
  return gercek;
}

function netVarlik() {
  let birikim = 0, eksikKur = false;
  for (const s of (D.savings || [])) {
    const t = toTRY(Number(s.amount) || 0, s.currency || 'TRY');
    if (t == null) eksikKur = true; else birikim += t;
  }
  const bo = borcOzet();
  const kartlar = (D.cards || []).map(c => ({ c, x: cardCalc(c) }));
  const donemBorcu = kartlar.reduce((a, o) => a + Math.max(0, o.x.kalanDonem), 0);
  const kartAlacak = kartlar.reduce((a, o) => a + o.x.alacakBakiye + Math.max(0, -o.x.spendNet), 0);
  const yeniHarcama = kartlar.reduce((a, o) => a + Math.max(0, o.x.spendNet), 0);
  const taksitBorcu = kartlar.reduce((a, o) => a + o.x.gelecekTaksit, 0);
  const faiz = kartlar.reduce((a, o) => a + o.x.plan.faiz, 0);

  const mal = malOzet();
  const malDahil = D.settings.malNete !== false;
  const malDeger = malDahil ? mal.toplam : 0;
  let krediBorcu = 0, krediAdet = 0, krediPayAlacak = 0;
  try { const kz = krediOzet(); krediBorcu = kz.kalanAnapara; krediAdet = kz.aktif; krediPayAlacak = kz.payAlacak; } catch (_) {}
  const dep = depozitoOzet();
  const varlik = birikim + bo.toplamAlacak + kartAlacak + malDeger + krediPayAlacak + dep.verilen;
  const yukumTaksitsiz = donemBorcu + yeniHarcama + bo.toplamBorc + krediBorcu + dep.alinan;
  const yukum = yukumTaksitsiz + taksitBorcu;
  const netTaksitHaric = varlik - yukumTaksitsiz;
  const net = varlik - yukum;

  return {
    birikim, alacak: bo.toplamAlacak, kartAlacak, malDeger, malDahil, malKalem: mal.hepsi.length,
    eksikKur: eksikKur || mal.kurYok || dep.kurYok, depVerilen: dep.verilen, depAlinan: dep.alinan,
    donemBorcu, yeniHarcama, taksitBorcu, kisiselBorc: bo.toplamBorc, faiz, krediBorcu, krediAdet, krediPayAlacak,
    kartToplam: donemBorcu + yeniHarcama + taksitBorcu,
    varlik, yukum, yukumTaksitsiz, net, netTaksitHaric,
    /* birikimler tüm borcu kaç kere karşılıyor */
    karsilama: yukum > 0 ? varlik / yukum : null,
    kartlar
  };
}

function netVarlikKarti() {
  const n = netVarlik();
  if (!n.varlik && !n.yukum) return '';
  const satir = (ad, tutar, ipucu, renk) => tutar ? `<div class="nv-satir">
      <div class="nv-ad">${ad}${ipucu ? `<span class="nv-ipucu">${ipucu}</span>` : ''}</div>
      <div class="num nv-t"${renk ? ` style="color:${renk}"` : ''}>${money(tutar)}</div></div>` : '';
  const enBuyuk = Math.max(n.varlik, n.yukum, 1);
  return `<div class="card">
    <h3>Net Varlık<span class="sp"></span>
      <span class="muted" style="font-weight:450">${n.eksikKur ? 'bazı kalemlerde kur bekleniyor' : 'birikim, alacak, kart ve borçların tamamı'}</span></h3>

    <div class="nv-ozet">
      <div class="nv-buyuk ${n.net >= 0 ? 'arti' : 'eksi'}">
        <div class="klbl">Net Varlık</div>
        <div class="nv-deger num">${money(n.net)}</div>
        <div class="khint">her şey dahil · taksit borcu düşülmüş</div>
      </div>
      <div class="nv-buyuk ${n.netTaksitHaric >= 0 ? 'arti' : 'eksi'}">
        <div class="klbl">Taksit Hariç Net Varlık</div>
        <div class="nv-deger num">${money(n.netTaksitHaric)}</div>
        <div class="khint">${n.taksitBorcu ? money(n.taksitBorcu) + ' gelecek taksit sayılmadı' : 'gelecek taksit yok'}</div>
      </div>
    </div>

    <div class="nv-cubuk">
      <div class="nv-yari">
        <div class="nv-etiket"><span>Varlıklar</span><b class="num pos">${money(n.varlik)}</b></div>
        <div class="bar" style="height:9px"><i class="green" style="width:${(n.varlik / enBuyuk) * 100}%"></i></div>
      </div>
      <div class="nv-yari">
        <div class="nv-etiket"><span>Yükümlülükler</span><b class="num neg">${money(n.yukum)}</b></div>
        <div class="bar" style="height:9px"><i class="red" style="width:${(n.yukum / enBuyuk) * 100}%"></i></div>
      </div>
    </div>

    <div class="grid g2" style="margin-top:14px">
      <div class="nv-kutu">
        <div class="nv-baslik pos">Varlıklar</div>
        ${satir('Birikimler', n.birikim, (D.savings || []).length + ' kalem')}
        ${satir('Alacaklarım', n.alacak, 'vadesi gelen')}
        ${satir('Kartta alacak bakiyen', n.kartAlacak, 'kartta duran paran')}
        ${satir('Mal varlıkların', n.malDeger, n.malKalem + ' kalem · tahmini değer')}
        ${satir('Kredi paylarından alacağın', n.krediPayAlacak, 'krediden verdiğin kişilerin kalan payı')}
        ${satir('Verdiğin depozitolar', n.depVerilen, 'bankada bloke dahil · geri alacağın')}
        ${!n.varlik ? '<div class="nv-bos">Henüz birikim veya alacak yok.</div>' : ''}
        <div class="nv-toplam"><span>Toplam</span><b class="num pos">${money(n.varlik)}</b></div>
      </div>
      <div class="nv-kutu">
        <div class="nv-baslik neg">Yükümlülükler</div>
        ${satir('Kalan hesap özeti borcu', n.donemBorcu, 'bu dönem ödenecek')}
        ${satir('Kesim sonrası harcama', n.yeniHarcama, 'gelecek ekstreye')}
        ${satir('Kalan taksit borcu', n.taksitBorcu, 'sonraki aylara yayılı')}
        ${satir('Kişisel borçlarım', n.kisiselBorc, 'vadesi gelen')}
        ${satir('Kredilerin kalan anaparası', n.krediBorcu, n.krediAdet + ' kredi · bugün kapatsan')}
        ${satir('Aldığın depozitolar', n.depAlinan, 'geri vereceğin')}
        ${!n.yukum ? '<div class="nv-bos">Hiç borcun yok.</div>' : ''}
        <div class="nv-toplam"><span>Toplam</span><b class="num neg">${money(n.yukum)}</b></div>
      </div>
    </div>

    <div class="nv-not">
      ${n.net >= 0
        ? `Birikimlerin tüm borcunu karşılıyor${n.karsilama ? ` (${fmtNum(n.karsilama, 2)} katı)` : ''}. Kalan hesap özeti borcunu tam ödersen faiz işlemez.`
        : `Borcun varlığını ${money(-n.net)} aşıyor. Taksitler faizsiz olduğu için asıl bakılacak rakam ${money(n.netTaksitHaric)} — taksit hariç net varlığın.`}
      ${n.faiz > 0 ? ` Planlanan ödemeyle bu ay ${money(n.faiz)} faiz işleyecek; kalan hesap özeti borcunu kapatırsan bu sıfırlanır.` : ''}
      ${n.eksikKur ? ' Bazı birikim kalemlerinin kuru henüz çekilmedi, tutar eksik olabilir.' : ''}
    </div>
  </div>`;
}
