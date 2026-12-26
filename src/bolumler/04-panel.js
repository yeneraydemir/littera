'use strict';
/* ============================================================
   PANEL
   ============================================================ */
function vPanel(v) {
  const t0 = today0();
  const b = badges();
  const openTasks = (D.tasks || []).filter(x => !x.done);
  const overdue = openTasks.filter(x => x.due && parseD(x.due) < t0).sort((a, c) => a.due.localeCompare(c.due));
  const todayList = openTasks.filter(x => x.due && toISO(parseD(x.due)) === toISO(t0));
  const soonList = openTasks.filter(x => { const n = daysTo(x.due); return n !== null && n > 0 && n <= 7; }).sort((a, c) => a.due.localeCompare(c.due));

  const look = D.settings.eventLookaheadDays || 30;
  const evs = (D.events || []).map(e => ({ ...e, _n: nextOccurrence(e.date, e.repeatYearly) }))
    .map(e => ({ ...e, _d: daysTo(e._n) }))
    .filter(e => (e._d !== null && e._d >= 0 && e._d <= look) || etkinlikGecikti(e))
    .sort((a, c) => a._d - c._d);

  // birikim toplamı
  let totalTRY = 0, missing = false;
  for (const s of (D.savings || [])) { const t = toTRY(Number(s.amount) || 0, s.currency || 'TRY'); if (t == null) missing = true; else totalTRY += t; }

  // kart
  const cards = (D.cards || []).map(c => ({ c, x: cardCalc(c) }));
  const totalDebt = cards.reduce((a, o) => a + o.x.kalanDonem - o.x.alacakBakiye, 0);
  const totalInterest = cards.reduce((a, o) => a + o.x.plan.faiz, 0);
  const nextDue = cards.map(o => o.x.dueIn).filter(n => n != null && n >= 0).sort((a, c) => a - c)[0];

  // gelir
  const monthlyIncome = (D.incomes || []).filter(i => i.active !== false).reduce((a, i) => {
    const t = toTRY(Number(i.amount) || 0, i.currency || 'TRY') || 0;
    return a + (i.frequency === 'monthly' ? t : i.frequency === 'yearly' ? t / 12 : 0);
  }, 0);
  const monthlySubs = (D.subs || []).filter(s => s.active !== false).reduce((a, s) => {
    const t = toTRY(Number(s.amount) || 0, s.currency || 'TRY') || 0;
    return a + (s.cycle === 'yearly' ? t / 12 : s.cycle === 'quarterly' ? t / 3 : s.cycle === 'weekly' ? t * 4.33 : t);
  }, 0);

  // borç & alacak — bu ayın nakit etkisi
  const bo = borcOzet();
  let kz = { aktif: 0, buAyToplam: 0, liste: [] };
  try { kz = krediOzet(); } catch (_) {}
  const krAy = kz.buAyToplam || 0;

  // şüpheli/hatalı ölçümler ayıklanmış seri üzerinden (29.000 → 40 gibi okuma hataları "düştü" sayılmasın)
  const ftOz = (D.watches || []).map(w => ({ w, o: ftOzet(w) }));
  const drops = ftOz.filter(x => x.o.sonDegisim && x.o.sonDegisim.fark < 0)
    .map(x => ({ w: x.w, prev: x.o.sonDegisim.onceki, diff: -x.o.sonDegisim.fark, cur: x.o.cur }))
    .sort((a, c) => c.diff - a.diff).slice(0, 4);
  const hitTargets = ftOz.filter(x => x.o.hedefte).map(x => x.w);
  const ftSupheliSay = ftOz.filter(x => x.o.bekleyen).length;

  head('Panel', new Date().toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
    `<button class="btn sm" id="qTask">+ Görev</button><button class="btn sm" id="qEvent">+ Gün</button>`);

  v.innerHTML = `
  <div class="stack">
    <div class="grid g4">
      <div class="card stat ${b.overdue ? 'red' : 'accent'}">
        <div class="lbl">Açık Görev</div><div class="val">${b.openTasks}</div>
        <div class="hint">${b.overdue ? `<span class="neg">${b.overdue} tanesi gecikmiş</span>` : b.todayTasks ? `${b.todayTasks} tanesi bugün` : 'gecikme yok'}</div>
      </div>
      <div class="card stat ${!cards.length ? '' : totalDebt > 0 ? 'red' : 'green'}">
        <div class="lbl">${totalDebt < 0 ? 'Kart Alacağın' : 'Kart Borcu'}</div><div class="val">${cards.length ? borcMoney(totalDebt) : '—'}</div>
        <div class="hint">${cards.length ? (totalInterest > 0 ? `planlanan faiz ${money(totalInterest)}` : 'faiz yok, tam ödeme') + (nextDue != null ? ` · son ödeme ${relDays(nextDue)}` : '') : 'kart eklenmedi'}</div>
      </div>
      <div class="card stat ${(D.savings || []).length ? 'green' : ''}">
        <div class="lbl">Toplam Birikim</div><div class="val">${(D.savings || []).length ? money(totalTRY) : '—'}</div>
        <div class="hint">${(D.savings || []).length ? (D.savings.length + ' kalem' + (missing ? ' · kur bekleniyor' : '')) : 'birikim eklenmedi'}</div>
      </div>
      <div class="card stat ${monthlyIncome || monthlySubs || bo.acik.length || krAy ? ((monthlyIncome + bo.buAyAlacak - monthlySubs - bo.buAyBorc - krAy) < 0 ? 'red' : 'purple') : ''}">
        <div class="lbl">Aylık Net Akış</div><div class="val">${money(monthlyIncome + bo.buAyAlacak - monthlySubs - bo.buAyBorc - krAy)}</div>
        <div class="hint">+${fmtNum(monthlyIncome, 0)}₺ gelir${bo.buAyAlacak ? ` · +${fmtNum(bo.buAyAlacak, 0)}₺ alacak` : ''} · −${fmtNum(monthlySubs, 0)}₺ abonelik${bo.buAyBorc ? ` · −${fmtNum(bo.buAyBorc, 0)}₺ borç` : ''}${krAy ? ` · −${fmtNum(krAy, 0)}₺ kredi` : ''}</div>
      </div>
    </div>


    ${netVarlikKarti()}
    ${(() => { try { return butceKarti(buAyKey(), true); } catch (_) { return ''; } })()}
    <div class="grid g2">
      <div class="card">
        <h3>Bugün ve Gecikenler<span class="sp"></span><span class="muted" style="font-weight:450">${overdue.length + todayList.length} kayıt</span></h3>
        ${(overdue.length + todayList.length + soonList.length) === 0 ? empty('✓', 'Bekleyen bir şey yok. Temiz.') : `
          ${overdue.map(t => taskRow(t, true)).join('')}
          ${todayList.map(t => taskRow(t)).join('')}
          ${soonList.length ? `<div class="sep"></div><div class="muted" style="font-size:11px;text-transform:uppercase;letter-spacing:.7px;margin-bottom:8px">Bu hafta</div>${soonList.map(t => taskRow(t)).join('')}` : ''}
        `}
      </div>

      <div class="card">
        <h3>Yaklaşan Önemli Günler<span class="sp"></span><span class="muted" style="font-weight:450">${look} gün</span></h3>
        ${!evs.length ? empty('★', 'Önümüzdeki ' + look + ' günde kayıtlı bir şey yok.') : `<div class="timeline">${evs.map(e => eventRow(e)).join('')}</div>`}
      </div>
    </div>

    <div class="grid g2">
      <div class="card">
        <h3>Fiyat Hareketleri<span class="sp"></span><button class="btn sm ghost" id="pAll">tümünü kontrol et</button></h3>
        ${!(D.watches || []).length ? empty('◎', 'Takip ettiğin ürün yok.<br>Fiyat Takibi sekmesinden ekleyebilirsin.') : `
          ${ftSupheliSay ? `<div class="item" id="pSupheli" style="cursor:pointer;border-color:rgba(255,159,10,.45);background:linear-gradient(90deg,rgba(255,159,10,.12),rgba(255,255,255,.028))">
              <div class="body"><div class="t">⚠ ${ftSupheliSay} üründe şüpheli fiyat</div>
              <div class="m"><span>Hatalı okuma olabilir — doğru mu, kontrol et →</span></div></div></div>` : ''}
          ${hitTargets.length ? hitTargets.map(w => `<div class="item" style="border-color:rgba(48,209,88,.4);background:linear-gradient(90deg,rgba(48,209,88,.1),rgba(255,255,255,.028))">
              <div class="body"><div class="t">🎯 ${esc(w.name || w.title || w.url)}</div>
              <div class="m"><span class="pos">Hedef fiyatın altında — ${money(ftOzet(w).cur)}</span><span>hedef ${money(w.targetPrice)}</span></div></div></div>`).join('') : ''}
          ${drops.length ? drops.map(o => `<div class="item"><div class="body"><div class="t">${esc(o.w.name || o.w.title || o.w.url)}</div>
              <div class="m"><span class="pos">↓ ${money(o.diff)} düştü</span><span>${money(o.prev)} → <b class="hl">${money(o.cur)}</b></span><span>${ago(o.w.lastChecked)}</span></div></div></div>`).join('')
            : (hitTargets.length ? '' : `<div class="empty" style="padding:22px"><p class="muted">Son kontrollerde düşüş yok.<br><span style="font-size:11px">Son tarama: ${ago(D.settings.lastPriceSweep)}</span></p></div>`)}
        `}
      </div>

      <div class="card">
        <h3>Finans Özeti${(D.nakitHarcamalar || []).length ? `<span class="sp"></span><span class="muted" style="font-weight:450">bu ay elden ${money(nakitOzet(D.nakitHarcamalar, buAyKey()).ayElden)}</span>` : ''}</h3>
        ${cards.length ? cards.map(({ c, x }) => `
          <div style="margin-bottom:14px">
            <div class="flexr" style="justify-content:space-between;margin-bottom:6px">
              <span style="font-size:13px;font-weight:500">${esc(c.name || 'Kredi Kartı')}</span>
              <span class="num muted" style="font-size:12px">${money(x.kullanilan)} / ${money(x.L)}</span>
            </div>
            <div class="bar"><i class="${x.doluluk > 85 ? 'red' : x.doluluk > 60 ? 'orange' : ''}" style="width:${x.doluluk}%"></i></div>
            <div class="m muted" style="font-size:11.5px;margin-top:6px;display:flex;gap:12px;flex-wrap:wrap">
              <span>${x.asgariTamam ? '<span class="pos">asgari ödendi</span>' : `kalan asgari <b class="hl">${money(x.kalanAsgari)}</b>`}</span>
              <span>kullanılabilir <b class="hl">${money(x.kullanilabilir)}</b></span>
              ${x.plan.faiz > 0 ? `<span class="neg">faiz ${money(x.plan.faiz)}</span>` : '<span class="pos">faizsiz</span>'}
            </div>
          </div>`).join('') : ''}
        ${kz.liste.map(({ k, x }) => `<div style="margin-bottom:14px;cursor:pointer" data-pkredi>
            <div class="flexr" style="justify-content:space-between;margin-bottom:6px">
              <span style="font-size:13px;font-weight:500">⌂ ${esc(k.ad || 'Kredi')}</span>
              <span class="num muted" style="font-size:12px">${x.odenenAdet}/${x.adet} taksit</span></div>
            <div class="bar"><i class="green" style="width:${x.yuzde}%"></i></div>
            <div class="m muted" style="font-size:11.5px;margin-top:6px;display:flex;gap:12px;flex-wrap:wrap">
              ${x.siradaki ? `<span>sıradaki <b class="hl">${money(x.siradaki.taksit)}</b> · ${fmtShort(x.siradaki.tarih)}${x.siradaki.gecikti ? ' <b class="neg">gecikti</b>' : ''}</span>` : ''}
              <span>kalan <b class="hl">${money(x.kalanTutar)}</b></span></div>
          </div>`).join('')}
        ${(D.savings || []).filter(s => s.goal).slice(0, 3).map(s => {
          const cur = Number(s.amount) || 0, goal = Number(s.goal) || 0;
          const pct = goal ? Math.min(100, (cur / goal) * 100) : 0;
          return `<div style="margin-bottom:12px">
            <div class="flexr" style="justify-content:space-between;margin-bottom:6px">
              <span style="font-size:13px;font-weight:500">◈ ${esc(s.name)}</span>
              <span class="num muted" style="font-size:12px">%${fmtNum(pct, 0)}</span></div>
            <div class="bar"><i class="green" style="width:${pct}%"></i></div>
            <div class="muted" style="font-size:11.5px;margin-top:5px">${money(cur, s.currency)} / ${money(goal, s.currency)} hedef${(() => { const p = birikimHedefPlan(s); return p && !p.tamam && p.gerekli != null && !p.gecti ? ` · ayda ${money(p.gerekli, s.currency)} gerekli` : ''; })()}</div>
          </div>`;
        }).join('')}
        ${!cards.length && !kz.liste.length && !(D.savings || []).some(s => s.goal) ? empty('▤', 'Kredi kartı veya hedefli birikim ekleyince<br>özet burada görünür.') : ''}
      </div>
    </div>
  </div>`;

  butceBagla(v);
  wireTaskRows(v);
  wireEventRows(v);
  $('#qTask').onclick = () => editTask();
  $('#qEvent').onclick = () => editEvent();
  const pa = $('#pAll'); if (pa) pa.onclick = checkAllPrices;
  $$('[data-pkredi]', v).forEach(el => el.onclick = () => { VIEW = 'kredi'; render(); });
  const ps = $('#pSupheli'); if (ps) ps.onclick = () => { VIEW = 'fiyat'; UI.q = ''; UI.watchFilter = 'hepsi'; render(); };
}
