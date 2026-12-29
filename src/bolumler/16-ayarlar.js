'use strict';
/* ============================================================
   YEDEKLEME
   ============================================================ */
async function doExport() {
  const r = await modal({
    title: 'Yedeği Dışa Aktar',
    desc: 'Tüm veriler tek dosyaya yazılır. Kasa zaten şifrelidir; istersen <b>dosyanın tamamını</b> ayrı bir şifreyle de koruyabilirsin.',
    fields: [{ k: 'pw', label: 'Yedek şifresi (boş bırakırsan şifresiz)', type: 'password', ph: 'isteğe bağlı' }],
    submit: 'Kaydet'
  });
  if (!r) return;
  const payload = { app: 'gunluk', version: 1, exportedAt: Date.now(), data: D };
  let content;
  if (r.pw) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const key = await deriveKey(r.pw, salt);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(payload)));
    content = JSON.stringify({ app: 'gunluk', encrypted: true, salt: b64.enc(salt), iv: b64.enc(iv), ct: b64.enc(ct) }, null, 2);
  } else {
    content = JSON.stringify(payload, null, 2);
  }
  const name = `gunluk-yedek-${toISO(new Date())}.json`;
  const res = await window.api.exportBackup(content, name);
  if (res.ok) toast('Yedek kaydedildi: ' + res.path.split('/').pop(), 'ok');
}

/* yedek dosyasının içeriği → { data, exportedAt }; şifreliyse şifresini sorar, olmazsa söyler ve null döner */
async function yedekCoz(icerik) {
  let payload;
  try { payload = JSON.parse(icerik); } catch (_) { toast('Dosya okunamadı', 'err'); return null; }
  if (!payload || typeof payload !== 'object') { toast('Bu bir Littera yedeği değil', 'err'); return null; }
  if (payload.encrypted) {
    const r = await modal({ title: 'Şifreli Yedek', desc: 'Bu yedek şifreli. Açmak için şifresini gir.', fields: [{ k: 'pw', label: 'Yedek şifresi', type: 'password' }] });
    if (!r) return null;
    try {
      const key = await deriveKey(r.pw, b64.dec(payload.salt));
      const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64.dec(payload.iv) }, key, b64.dec(payload.ct));
      payload = JSON.parse(new TextDecoder().decode(pt));
    } catch (_) { toast('Şifre yanlış veya dosya bozuk', 'err'); return null; }
  }
  // otomatik yedek klasörlerindeki ham veri.json kopyaları da geri yüklenebilsin
  if (!payload.app && payload.settings && payload.schemaVersion) payload = { app: 'gunluk', data: payload, exportedAt: null };
  if (payload.app !== 'gunluk' || !payload.data || !payload.data.settings) { toast('Bu bir Littera yedeği değil', 'err'); return null; }
  return payload;
}

async function doImport() {
  const f = await window.api.importBackup();
  if (!f.ok) return;
  const payload = await yedekCoz(f.content);
  if (!payload) return;
  const ok = await window.api.confirm({
    title: 'Yedeği Geri Yükle',
    message: 'Mevcut tüm veriler bu yedekle değiştirilecek.',
    detail: `Yedek tarihi: ${payload.exportedAt ? fmtDate(new Date(payload.exportedAt), { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'dosyada yazmıyor'}\nGörev: ${payload.data.tasks?.length || 0} · Gün: ${payload.data.events?.length || 0} · Takip: ${payload.data.watches?.length || 0}`,
    danger: true
  });
  if (!ok) return;
  try { await veriDegistir(payload.data); }
  catch (e) { return toast('Geri yüklenemedi: ' + e.message, 'err'); }
  VAULT = null; VAULT_KEY = null;
  render();
  toast('Yedek geri yüklendi — önceki hâlin yedekler/ klasörüne kondu', 'ok');
}

const WIN_MI = /Windows/i.test(navigator.userAgent || '');

/* ---- yedeklerin ikinci kopyası (iCloud Drive / seçilen klasör) ---- */
async function yedek2Ciz() {
  const el = $('#yedek2'); if (!el) return;
  let d; try { d = await window.api.yedek2Durum(); } catch (_) { el.innerHTML = ''; return; }
  const s = D.settings;
  const yer = !d.klasor ? '' : d.ozel ? d.klasor : (d.bulutAd || 'iCloud Drive') + ' › Littera Yedekleri';
  el.innerHTML = `
    <label class="flexr" style="gap:7px;font-size:12.5px;cursor:pointer"><input type="checkbox" id="y2acik" ${d.acik ? 'checked' : ''} style="width:auto">
      <span>Yedeklerin ikinci kopyasını <b class="hl">bu diskin dışında</b> da tut</span></label>
    ${d.acik ? `<div class="yedek2-satir">
      <div style="flex:1;min-width:0">
        <div class="mono" style="font-size:11.5px;color:var(--txt-2);user-select:text;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(d.klasor || '')}">${esc(yer || '—')}</div>
        <div class="muted" style="font-size:11px;margin-top:3px">${d.hata ? `<span class="neg">⚠ ${esc(d.hata)}</span>` : d.son ? `son kopya ${ago(d.son)} · ${d.sayi} günlük kopya (son 30 gün tutulur, en fazla saatte bir güncellenir)` : 'henüz kopya yok'}</div>
      </div>
      <button class="btn sm" id="y2simdi" ${d.klasor ? '' : 'disabled'}>Şimdi kopyala</button>
      <button class="btn sm ghost" id="y2ac" ${d.klasor ? '' : 'disabled'}>Aç</button>
      <button class="btn sm ghost" id="y2sec">Klasör seç…</button>
      ${d.ozel && d.icloud ? `<button class="btn sm ghost" id="y2icloud">${esc((d.bulutAd || 'iCloud Drive').replace(' Drive', ''))}'a dön</button>` : ''}
    </div>
    <div class="muted" style="font-size:11px;margin-top:6px;line-height:1.6">Bu kopyalar ham veri dosyasıdır; geri yüklemek için <b class="hl">Yedekten Geri Yükle</b> ile seçmen yeterli. Kasa zaten şifreli olarak saklanır.</div>` : ''}`;
  const yenile = () => yedek2Ciz();
  $('#y2acik').onchange = async (e) => { s.yedekKopya = e.target.checked; await save(); if (s.yedekKopya) await window.api.yedek2Simdi(); yenile(); };
  const simdi = $('#y2simdi'); if (simdi) simdi.onclick = async () => { simdi.disabled = true; const r = await window.api.yedek2Simdi(); toast(r.hata ? 'Kopyalanamadı: ' + r.hata : 'İkinci kopya alındı', r.hata ? 'err' : 'ok'); yenile(); };
  const ac = $('#y2ac'); if (ac) ac.onclick = () => window.api.yedek2Ac();
  const sec = $('#y2sec'); if (sec) sec.onclick = async () => {
    const r = await window.api.yedek2Sec(); if (!r.ok) return;
    s.yedekKlasor = r.klasor; await save();
    const d2 = await window.api.yedek2Simdi();
    toast(d2.hata ? 'Kopyalanamadı: ' + d2.hata : 'İkinci kopya artık burada: ' + r.klasor, d2.hata ? 'err' : 'ok'); yenile();
  };
  const ic = $('#y2icloud'); if (ic) ic.onclick = async () => { s.yedekKlasor = null; await save(); await window.api.yedek2Simdi(); yenile(); };
}

/* ============================================================
   AYARLAR
   ============================================================ */
/* ---------------- Ayarlar: döviz, altın ve kripto ----------------
   Kenar çubuğunda hangileri, hangi sırayla görünsün; yeni para birimi ekle / kaldır.
   Listede olan her birim notlarda da tanınır (100¥, 0,5 btc, 1.000 TL kaç yen…). */
function kurAyarHTML() {
  const r = D.rates || {};
  const l = KurKaynak.liste(D.settings);
  const kullanilan = new Set(KurKaynak.izlenecekler({ ...D, settings: { kurlar: [] } }));
  return `<div class="kur-liste">${l.map((e, i) => {
    const t = KurKaynak.tanim(e), b = kurGosterim(e), v = kurDeger(r, e.kod, b);
    const kelime = t.kelime.filter(w => w !== e.kod.toLowerCase()).slice(0, 4);
    return `<div class="kur-satir ${e.goster ? '' : 'gizli'}">
      <span class="kur-sembol">${esc(t.sembol || (e.kod === 'GOLD' ? 'gr' : e.kod.slice(0, 3)))}</span>
      <span class="kur-ad"><b>${esc(t.ad)}</b><i>${e.kod === 'GOLD' ? 'gram altın' : e.kod}${t.tur === 'kripto' ? ' · kripto' : ''} · notlarda: ${esc([t.sembol, ...kelime].filter(Boolean).join(', ') || e.kod.toLowerCase())}</i></span>
      <span class="kur-deger num">${v ? kurYaz(v, b) : '<span class="muted">kur yok</span>'}</span>
      ${e.kod === 'USD' ? '<span></span>' : `<span class="kur-birim" title="Kur hangi birimle gösterilsin">
        <button type="button" class="${b === 'TRY' ? 'on' : ''}" data-kurbirimsec="${e.kod}|TRY">₺</button><button type="button" class="${b === 'USD' ? 'on' : ''}" data-kurbirimsec="${e.kod}|USD">$</button></span>`}
      <label class="kur-goster" title="Sol altta göster"><input type="checkbox" data-kurgoster="${e.kod}" ${e.goster ? 'checked' : ''}> sol altta</label>
      <span class="kur-btn">
        <button class="btn sm ghost" data-kursira="${e.kod}|-1" ${i === 0 ? 'disabled' : ''} title="Yukarı">↑</button>
        <button class="btn sm ghost" data-kursira="${e.kod}|1" ${i === l.length - 1 ? 'disabled' : ''} title="Aşağı">↓</button>
        ${t.cekirdek ? '<span class="kur-sabit" title="Uygulamanın temel birimi — gizleyebilirsin, silinmez">temel</span>'
          : `<button class="btn sm ghost" data-kursil="${e.kod}" style="color:#ff9d95" ${kullanilan.has(e.kod) ? 'title="Bir kayıtta kullanılıyor — silersen kuru yine güncellenir ama listede görünmez"' : ''}>Kaldır</button>`}
      </span></div>`;
  }).join('')}</div>`;
}
/* bir birimin kurunu ₺ ya da $ olarak göster (yeni değer verilmezse ikisi arasında değişir) */
function kurBirimDegistir(kod, yeni) {
  const s = D.settings, l = KurKaynak.liste(s), e = l.find(z => z.kod === kod);
  if (!e || kod === 'USD') return;
  const b = yeni || (kurGosterim(e) === 'USD' ? 'TRY' : 'USD');
  if (b === 'USD') e.birim = 'USD'; else delete e.birim;
  kurListeYaz(l);
}
function kurListeYaz(l) {
  D.settings.kurlar = l.map(e => { const o = { kod: e.kod, goster: e.goster !== false }; for (const k of ['ad', 'sembol', 'kelime', 'birim']) if (e[k] != null && e[k] !== '' && !(Array.isArray(e[k]) && !e[k].length)) o[k] = e[k]; return o; });
  save(); render();
}
function kurAyarBagla(kok) {
  const s = D.settings;
  const yaz = kurListeYaz;
  $$('[data-kurbirimsec]', kok).forEach(el => el.onclick = () => { const [kod, b] = el.dataset.kurbirimsec.split('|'); kurBirimDegistir(kod, b); });
  $$('[data-kurgoster]', kok).forEach(el => el.onchange = () => { const l = KurKaynak.liste(s); const e = l.find(z => z.kod === el.dataset.kurgoster); if (e) e.goster = el.checked; yaz(l); });
  $$('[data-kursira]', kok).forEach(el => el.onclick = () => {
    const [kod, yon] = el.dataset.kursira.split('|'); const l = KurKaynak.liste(s); const i = l.findIndex(z => z.kod === kod), j = i + Number(yon);
    if (i < 0 || j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; yaz(l);
  });
  $$('[data-kursil]', kok).forEach(el => el.onclick = () => {
    const kod = el.dataset.kursil, l = KurKaynak.liste(s), once = JSON.parse(JSON.stringify(l)), e = l.find(z => z.kod === kod);
    yaz(l.filter(z => z.kod !== kod));
    toastGeriAl(`${e ? KurKaynak.tanim(e).ad : kod} listeden kaldırıldı`, () => yaz(once));
  });
  const ek = $('#kurEkle', kok) || $('#kurEkle'); if (ek) ek.onclick = kurEkle;
  const yen = $('#kurYenile', kok) || $('#kurYenile'); if (yen) yen.onclick = async () => { toast('Kurlar alınıyor…'); const x = await window.api.fetchRates(); await veriTazele(); render(); toast(x.ok ? 'Kurlar güncellendi' : 'İnternet yok, son bilinen kur kullanılıyor', x.ok ? 'ok' : 'warn'); };
}
async function kurEkle() {
  const s = D.settings, l0 = KurKaynak.liste(s), var0 = new Set(l0.map(e => e.kod));
  const oneriler = Object.keys(KurKaynak.KATALOG).filter(k => !var0.has(k));
  const res = await modal({
    title: 'Para birimi ekle', wide: true, submit: 'Ekle',
    desc: 'Döviz için 3 harfli kodu (JPY, CHF, AZN…), kripto için sembolü (SOL, DOGE, PEPE…) yaz. Bilinenlerin adı ve sembolü kendiliğinden gelir; bilinmeyen bir kodu da eklersen kuru internetten aranır (dövizlerde open.er-api, kriptoda Binance).',
    fields: [
      { k: 'kod', label: 'Kod', v: '', ph: 'JPY · CHF · SOL · DOGE…', oneriler },
      { type: 'group', cols: 3, items: [
        { k: 'ad', label: 'Adı (isteğe bağlı)', v: '', ph: 'Japon yeni' },
        { k: 'sembol', label: 'Sembol (isteğe bağlı)', v: '', ph: '¥' },
        { k: 'kelime', label: 'Notlarda tanınacak kelimeler', v: '', ph: 'yen, japon yeni' }
      ] }
    ],
    live: (v) => {
      const kod = KurKaynak.kodNormal(v.kod);
      if (!kod) return '<div class="ml-bos">Bir kod yaz ya da öneriye tıkla.</div>';
      if (var0.has(kod)) return `<div class="ml-not neg">${kod} zaten listede.</div>`;
      const t = KurKaynak.tanim({ kod, ad: v.ad, sembol: v.sembol, kelime: String(v.kelime || '').split(',').map(x => x.trim()).filter(Boolean) });
      const kur = kurTL(D.rates || {}, kod);
      const ornek = t.sembol ? `100${t.sembol}` : `100 ${t.kelime[0] || kod.toLowerCase()}`;
      return kSat('Adı', esc(t.ad)) + kSat('Tür', t.tur === 'kripto' ? 'Kripto para' : t.tur === 'fiat' ? 'Döviz' : 'Eklenince aranacak (döviz ya da kripto)')
        + kSat('Notlarda', esc([t.sembol, ...t.kelime].filter(Boolean).join(', ')))
        + (kur ? kSat(`${ornek} =`, '₺' + fmtNum(kur * 100, 2)) : '')
        + (!t.katalogda ? '<div class="ml-not">Bu kod uygulamada kayıtlı değil — eklenince kuru internetten aranır; bulunamazsa söylerim.</div>' : '');
    },
    onSubmit: (v) => {
      const kod = KurKaynak.kodNormal(v.kod);
      if (!/^[A-Z0-9]{2,12}$/.test(kod)) { toast('Geçerli bir kod yaz (ör. JPY, SOL)', 'err'); return false; }
      if (kod === 'TRY') { toast('Türk lirası zaten temel birim', 'err'); return false; }
      if (var0.has(kod)) { toast(kod + ' zaten listede', 'err'); return false; }
    }
  });
  if (!res) return;
  const kod = KurKaynak.kodNormal(res.kod);
  const giris = { kod, goster: true };
  if (res.ad && res.ad.trim()) giris.ad = res.ad.trim();
  if (res.sembol && res.sembol.trim()) giris.sembol = res.sembol.trim();
  const kel = String(res.kelime || '').split(',').map(x => x.trim()).filter(Boolean);
  if (kel.length) giris.kelime = kel;
  s.kurlar = [...KurKaynak.liste(s).map(e => { const o = { kod: e.kod, goster: e.goster }; for (const k of ['ad', 'sembol', 'kelime']) if (e[k] != null) o[k] = e[k]; return o; }), giris];
  await save();
  render();
  toast(`${KurKaynak.tanim(giris).ad} eklendi — kuru alınıyor…`);
  try { await window.api.fetchRates(); await veriTazele(); } catch (_) {}
  render();
  const v = kurTL(D.rates || {}, kod);
  if (v) toast(`1 ${KurKaynak.tanim(giris).sembol || kod} = ₺${fmtNum(v, KurKaynak.ondalik(v))} · notlarda da tanınıyor`, 'ok');
  else toast(`${kod} için kur bulunamadı — internet yoksa sonra kendiliğinden gelir; kod yanlışsa Ayarlar'dan kaldır`, 'warn');
}

async function vAyar(v) {
  const s = D.settings;
  const path = await window.api.dataPath();
  const counts = { tasks: D.tasks?.length || 0, events: D.events?.length || 0, savings: D.savings?.length || 0, assets: D.assets?.length || 0, cards: D.cards?.length || 0, incomes: D.incomes?.length || 0, borclar: D.borclar?.length || 0, dep: D.depozitolar?.length || 0, nakit: D.nakitHarcamalar?.length || 0, subs: D.subs?.length || 0, watches: D.watches?.length || 0, vault: D.vault ? (VAULT ? VAULT.length : '🔒') : 0 };

  head('Ayarlar', 'Uygulama davranışı, faiz oranları ve yedekleme', '');
  window.api.sysInfo().then(b => { const s2 = $('#vSub'); if (s2 && b.kod) s2.textContent = `Uygulama davranışı, faiz oranları ve yedekleme · kod ${b.kod}`; }).catch(() => {});

  v.innerHTML = `<div class="stack">
    <div class="card"><h3>Fiyat Takibi</h3>
      <div class="row c2">
        <div class="field"><label>Kontrol aralığı (saat · en az 4, en fazla 168)</label><input type="number" id="s_int" value="${ftKontrolSaati()}" min="4" max="168" step="1"></div>
        <div class="field"><label>Önemli günler kaç gün önceden görünsün</label><input type="number" id="s_look" value="${s.eventLookaheadDays}" min="1" max="365"></div>
      </div>
      <div class="flexr" style="margin-top:14px;gap:18px;flex-wrap:wrap">
        <label class="flexr" style="gap:7px;font-size:12.5px;cursor:pointer"><input type="checkbox" id="s_notify" ${s.notifyOnDrop ? 'checked' : ''} style="width:auto"> Fiyat düşünce macOS bildirimi gönder</label>
        <label class="flexr" style="gap:7px;font-size:12.5px;cursor:pointer"><input type="checkbox" id="s_launch" ${s.autoCheckOnLaunch ? 'checked' : ''} style="width:auto"> Uygulama açılınca vadesi gelenleri kontrol et</label>
        <label class="flexr" style="gap:7px;font-size:12.5px;cursor:pointer"><input type="checkbox" id="s_giris" ${s.giristeBaslat !== false ? 'checked' : ''} style="width:auto"> <span>${WIN_MI ? 'Windows' : 'Mac'} açılınca arka planda başlat <span class="muted">(pencere açılmaz, ${WIN_MI ? 'görev çubuğunun sağında' : 'menü çubuğunda'} çalışır — fiyat kontrolleri kaçmaz)</span></span></label>
        <label class="flexr" style="gap:7px;font-size:12.5px;cursor:pointer"><input type="checkbox" id="s_trans" ${s.transparency !== false ? 'checked' : ''} style="width:auto"> Şeffaflık efekti (kapatırsan daha akıcı çalışır)</label>
        <label class="flexr" style="gap:7px;font-size:12.5px;cursor:pointer;margin-top:9px"><input type="checkbox" id="s_eksi" ${s.borcEksi !== false ? 'checked' : ''} style="width:auto"> Borçları eksi işaretiyle göster (banka uygulaması gibi: −24.000₺)</label>
        <label class="flexr" style="gap:7px;font-size:12.5px;cursor:pointer;margin-top:9px"><input type="checkbox" id="s_mal" ${s.malNete !== false ? 'checked' : ''} style="width:auto"> Mal varlıklarını net varlığa dahil et (araç, elektronik, takı…)</label>
      </div>
      <div class="row c2" style="margin-top:14px">
        <div class="field"><label>Şüpheli sayılacak düşüş (%)</label><input type="number" id="s_fdus" value="${s.fiyatEsikDusus ?? 50}" min="5" max="95"></div>
        <div class="field"><label>Şüpheli sayılacak artış (%)</label><input type="number" id="s_fart" value="${s.fiyatEsikArtis ?? 100}" min="10" max="1000"></div>
      </div>
      <label class="flexr" style="gap:7px;font-size:12.5px;cursor:pointer;margin-top:12px"><input type="checkbox" id="s_fkoru" ${s.fiyatKoruma !== false ? 'checked' : ''} style="width:auto"> Şüpheli fiyat koruması — fiyat bir anda eşikten fazla oynarsa (ör. 29.000 → 40) iki kez oku, yine tutmazsa grafiğe yazmadan bana sor</label>
      <div class="muted" style="font-size:11.5px;margin-top:12px;line-height:1.6">
        Kontroller yalnızca uygulama açıkken ve internet varken yapılır. Uygulama kapalıyken kaçan kontroller, bir sonraki açılışta telafi edilir.
        Mac uykudan uyandığında da tarama tetiklenir.</div>
    </div>

    ${hatirlatAyarHTML()}

    ${katAyarHTML()}

    <div class="card" id="kurKart"><h3>Döviz, Altın ve Kripto<span class="sp"></span>
        <button class="btn sm ghost" id="kurYenile">Kurları yenile</button><button class="btn sm primary" id="kurEkle">+ Para birimi ekle</button></h3>
      <div class="muted" style="font-size:11.5px;margin-bottom:12px;line-height:1.6">Sol alttaki kur listesi. İşaretlediklerin orada, bu sırayla görünür.
        Listedeki her birim <b class="hl">notlarda da tanınır</b>: <code>100¥</code>, <code>0,5 btc</code>, <code>10.000 TL kaç yen</code> gibi yazınca TL karşılığı çıkar.
        Birikim ve gelir eklerken de bu birimleri seçebilirsin.</div>
      ${kurAyarHTML()}
      <div class="muted" style="font-size:11px;margin-top:10px">${(D.rates || {}).at ? 'Son güncelleme ' + ago(D.rates.at) : 'Henüz kur alınmadı'} · döviz: ECB / open.er-api · altın: gold-api · kripto: Binance (yedek CoinGecko) · 6 saatte bir yenilenir</div>
    </div>

    <div class="card"><h3>Kredi Kartı Faiz Parametreleri</h3>
      <div class="muted" style="font-size:11.5px;margin-bottom:14px;line-height:1.7">
        Oranlar <b class="hl">kartın bankasına ve tarihe göre</b> kendiliğinden seçilir (aylık, vergiler hariç).<br>
        <b class="hl">İş Bankası bireysel</b> (TCMB azami oranları) — hesap özeti borcu <b class="hl">40.000₺ altı %3,08</b> · <b class="hl">40.000–200.000₺ %3,58</b> · <b class="hl">200.000₺ üstü %4,08</b>
        (1 Ocak 2027'den itibaren; Aralık 2026'da sınırlar 30.000 ve 180.000₺). Gecikme akdi + %0,30, nakit avans %4,08 (gecikmede %4,38). KKDF ve BSMV eklenir.<br>
        <b class="hl">Paraf Esnaf</b> (ticari) — borca bakılmadan <b class="hl">%4,08</b>, gecikme <b class="hl">%4,38</b>, nakit avans %4,08. KKDF yok, yalnız BSMV %5.
        Asgari hep %20, son ödeme kesimden 5 gün sonra. Karttan fatura ödemesine de %4,08 faiz işler.<br>
        Bireysel kartta asgari ödeme (<b class="hl">21 Kasım 2026'dan itibaren</b>, müşteri limitine göre): <b class="hl">100.000₺ ve altı %20</b> · <b class="hl">100.000–200.000₺ %30</b> · <b class="hl">200.000₺ üstü %40</b>.
        Müşteri limiti = o bankadaki bütün kartlarının toplam limiti; kart ayarlarında girmezsen kart limiti kullanılır.
        Son ödeme günü hafta sonuna ya da resmî tatile denk gelirse bir önceki iş gününe alınır.<br>
        Aşağıdaki akdi/gecikme oranları yalnızca kartı <b class="hl">"Oranları kendim gireceğim"</b> moduna alırsan kullanılır; KKDF, BSMV ve asgari oranları Paraf Esnaf'ı etkilemez.</div>
      <div class="row c4" style="grid-template-columns:repeat(4,1fr)">
        <div class="field"><label>Aylık akdi faiz %</label><input type="number" step="0.01" id="s_akdi" value="${s.akdiRate}"></div>
        <div class="field"><label>Aylık gecikme faizi %</label><input type="number" step="0.01" id="s_gec" value="${s.gecikmeRate}"></div>
        <div class="field"><label>KKDF %</label><input type="number" step="1" id="s_kkdf" value="${s.kkdf}"></div>
        <div class="field"><label>BSMV %</label><input type="number" step="1" id="s_bsmv" value="${s.bsmv}"></div>
      </div>
      <div class="row c3" style="margin-top:12px">
        <div class="field"><label>Asgari oran — düşük limit %</label><input type="number" id="s_min1" value="${s.minRatio ?? 20}"></div>
        <div class="field"><label>Asgari oran — orta limit %</label><input type="number" id="s_minM" value="${s.minRatioMid ?? 30}"></div>
        <div class="field"><label>Asgari oran — yüksek limit %</label><input type="number" id="s_min2" value="${s.minRatioHigh ?? 40}"></div>
      </div>
      <div class="row c2" style="margin-top:12px">
        <div class="field"><label>1. limit eşiği (₺) — altı düşük oran</label><input type="number" id="s_minT" value="${s.minRatioThreshold ?? 100000}"></div>
        <div class="field"><label>2. limit eşiği (₺) — üstü yüksek oran</label><input type="number" id="s_minT2" value="${s.minRatioThreshold2 ?? 200000}"></div>
      </div>
    </div>

    <div class="card"><h3>Kasa</h3>
      <div class="row c2">
        <div class="field"><label>Otomatik kilitlenme (dakika, 0 = kapalı)</label><input type="number" id="s_lock" value="${s.vaultLockMinutes}" min="0" max="240"></div>
        <div class="field"><label>Durum</label><input type="text" value="${D.vault ? (VAULT ? 'Açık' : 'Kurulu ve kilitli') : 'Henüz kurulmadı'}" disabled></div>
      </div>
    </div>

    <div class="card"><h3>Yedekleme ve Veri</h3>
      <div class="flexr wrap" style="gap:9px;margin-bottom:16px">
        <button class="btn" id="exp">↓ Yedeği Dışa Aktar</button>
        <button class="btn" id="imp">↑ Yedekten Geri Yükle</button>
        <button class="btn" id="klasor">📂 Veri Klasörünü Aç</button>
      </div>
      <div id="yerelYedek" class="muted" style="font-size:11.5px;margin-bottom:16px">Otomatik yedekler okunuyor…</div>
      <div id="yedek2" class="yedek2"><span class="muted" style="font-size:11.5px">İkinci kopya durumu okunuyor…</span></div>
      <div class="grid g4" style="gap:10px">
        ${Object.entries({ Görev: counts.tasks, 'Önemli gün': counts.events, Birikim: counts.savings, 'Mal varlığı': counts.assets, Kart: counts.cards, Gelir: counts.incomes, 'Borç / Alacak': counts.borclar, Depozito: counts.dep, 'Nakit harcama': counts.nakit, Abonelik: counts.subs, 'Fiyat takibi': counts.watches, 'Kasa kaydı': counts.vault })
          .map(([k, n]) => `<div><div class="muted" style="font-size:11px">${k}</div><div class="num" style="font-size:18px;font-weight:600;margin-top:2px">${n}</div></div>`).join('')}
      </div>
      <div class="sep"></div>
      <div class="muted" style="font-size:11.5px;line-height:1.7">
        Verilerin şurada, tamamen bu Mac'te tutuluyor:<br>
        <span class="mono" style="font-size:11px;color:var(--txt-2);user-select:text">${esc(path)}</span><br>
        Bu klasör uygulamanın <b class="hl">dışındadır</b> — uygulamayı güncellesen, silip yeniden kursan bile verilerin burada kalır.<br>
        Her yazımda anlık yedek (<span class="mono">veri.yedek.json</span>), her gün bir kez de tarihli yedek
        (<span class="mono">yedekler/</span> klasörü, son 30 gün) alınır. Veri şeması sürümü: <b class="hl">v${D.schemaVersion || 1}</b> —
        yeni sürümde alan adları değişirse verin otomatik taşınır, hiçbir kayıt silinmez.
      </div>
    </div>

    <div class="card"><h3>Sürüm ve Güncelleme</h3>
      <div id="surumBilgi" class="surum-grid"><span class="muted">okunuyor…</span></div>
      <div class="sep"></div>
      <div class="muted" style="font-size:11.5px;line-height:1.75;margin-bottom:14px">
        <b class="hl">Güncelleme nasıl işler:</b> <span id="kodYolu">uygulama ve verilerin ayrı yerlerde durur.</span> Yeni sürümde yalnız uygulama değişir;
        görevlerin, kartın, birikimlerin, kasan <b class="hl">olduğu gibi kalır</b>.
        Alan adları değişirse veri şeması göçü devreye girer ve kaydın otomatik taşınır — hiçbir satır silinmez.
      </div>
      <label class="flexr" style="gap:7px;font-size:12.5px;cursor:pointer;margin-bottom:12px"><input type="checkbox" id="s_gnc" ${gncAyarAcik() ? 'checked' : ''} style="width:auto"> Yeni sürüm çıkınca haber ver <span class="muted" id="gncAyar">${esc(gncAyarMetni())}</span></label>
      <div class="flexr wrap" style="gap:9px">
        <button class="btn" id="yenidenBaslat">↻ Uygulamayı Yeniden Başlat</button>
        <button class="btn primary" id="yeniSurum">⇩ Güncellemeyi denetle</button>
        <button class="btn" id="neDegisti">Neler değişti</button>
        <button class="btn" id="yedekKlasor">📂 Otomatik Yedekler</button>
      </div>
    </div>

    <div class="card"><h3>Hakkında</h3>
      <div class="muted" style="font-size:12px;line-height:1.8">
        <b class="hl">Littera</b> — kişisel takip merkezi. Tüm veriler yereldir, hiçbir sunucuya gönderilmez.<br>
        İnternet yalnızca üç şey için kullanılır: takip ettiğin ürünlerin fiyat sayfaları, döviz/altın kuru ve yeni sürüm denetimi (GitHub).<br>
        Kasa AES-256-GCM ile şifrelenir; ana şifre hiçbir yerde saklanmaz.<br>
        <span style="font-size:11px">Kısayollar: ⌘K her yerde ara · ⌥⌘N hızlı harcama (her uygulamadayken) · ⌘1–⌘9 bölümler · ⌘N yeni kayıt · ⌘⇧P fiyatları kontrol et · ⌘L kasayı kilitle · ⌘⇧E yedek al · ⌘R yenile</span>
      </div>
    </div>
  </div>`;

  const bind = (id, key, num = true) => {
    const el = $('#' + id); if (!el) return;
    el.onchange = () => { s[key] = num ? (parseFloat(el.value.replace(',', '.')) || 0) : el.value; save(); toast('Kaydedildi', 'ok'); if (key === 'eventLookaheadDays') render(); };
  };
  $('#s_int').onchange = e => { e.target.value = ftSaatAyarla(e.target.value); };   /* 4 saatin altına inmez */
  bind('s_look', 'eventLookaheadDays');
  bind('s_fdus', 'fiyatEsikDusus'); bind('s_fart', 'fiyatEsikArtis');
  $('#s_fkoru').onchange = e => { s.fiyatKoruma = e.target.checked; save(); toast(e.target.checked ? 'Şüpheli fiyat koruması açık' : 'Şüpheli fiyat koruması kapalı', 'ok'); };
  bind('s_akdi', 'akdiRate'); bind('s_gec', 'gecikmeRate'); bind('s_kkdf', 'kkdf'); bind('s_bsmv', 'bsmv');
  bind('s_min1', 'minRatio'); bind('s_min2', 'minRatioHigh'); bind('s_minT', 'minRatioThreshold'); bind('s_minM', 'minRatioMid'); bind('s_minT2', 'minRatioThreshold2');
  bind('s_lock', 'vaultLockMinutes');
  $('#s_notify').onchange = e => { s.notifyOnDrop = e.target.checked; save(); };
  $('#s_launch').onchange = e => { s.autoCheckOnLaunch = e.target.checked; save(); };
  hatirlatAyarBagla();
  katAyarBagla(v);
  $('#s_giris').onchange = async e => {
    s.giristeBaslat = e.target.checked; await save();
    const r = await window.api.girisUygula();
    if (s.giristeBaslat && !r.acik) toast(r.hata ? 'Ayarlanamadı: ' + r.hata : 'Littera, Uygulamalar klasöründe bulunamadı', 'warn');
    else toast(s.giristeBaslat ? `${WIN_MI ? 'Windows' : 'Mac'} açılınca arka planda başlayacak` : `${WIN_MI ? 'Windows' : 'Mac'} açılınca başlamayacak`, 'ok');
  };
  kurAyarBagla(v);
  yedek2Ciz();
  $('#s_trans').onchange = e => { s.transparency = e.target.checked; save(); render(); toast(e.target.checked ? 'Şeffaflık açık' : 'Şeffaflık kapalı — daha akıcı', 'ok'); };
  $('#s_eksi').onchange = e => { s.borcEksi = e.target.checked; save(); render(); toast(e.target.checked ? 'Borçlar eksi işaretiyle gösterilecek' : 'Borçlar işaretsiz gösterilecek', 'ok'); };
  $('#s_mal').onchange = e => { s.malNete = e.target.checked; save(); render(); toast(e.target.checked ? 'Mal varlıkları net varlığa dahil' : 'Mal varlıkları net varlığın dışında', 'ok'); };
  $('#exp').onclick = doExport;
  $('#imp').onclick = doImport;
  $('#klasor').onclick = () => window.api.openDataFolder();
  $('#yedekKlasor').onclick = () => window.api.openBackupFolder();
  $('#yeniSurum').onclick = () => gncDenetle();
  $('#neDegisti').onclick = () => window.api.openExternal('https://github.com/yeneraydemir/littera/releases');
  $('#s_gnc').onchange = e => { s.guncellemeBak = e.target.checked; save(); toast(e.target.checked ? 'Yeni sürüm çıkınca haber verilecek' : 'Yeni sürüm kendiliğinden denetlenmeyecek', 'ok'); };
  $('#yenidenBaslat').onclick = async () => { await window.api.flush(); window.api.relaunch(); };

  window.api.sysInfo().then(b => {
    const el = $('#surumBilgi'); if (!el) return;
    const ky = $('#kodYolu'); if (ky) ky.textContent = b.paketli ? 'yeni sürüm çıkınca "Güncelle" demen yeter; önce verin yedeklenir, sonra Littera yenisiyle açılır.' : `uygulamanın kodu ${b.kodYolu} klasöründen okunur, verilerin ayrı yerde durur.`;
    el.innerHTML = [
      ['Kod sürümü', b.kod || '—'],
      ['Uygulama', 'v' + b.uygulama],
      ['Veri şeması', 'v' + b.sema],
      ['Electron', b.electron],
      ['Chrome', b.chrome],
      ['Node', b.node],
      ['Sistem', b.platform]
    ].map(([k, v2]) => `<div><div class="muted" style="font-size:11px">${k}</div><div class="num" style="font-size:13px;font-weight:550;margin-top:2px">${esc(v2)}</div></div>`).join('');
  }).catch(() => { const el = $('#surumBilgi'); if (el) el.innerHTML = '<span class="muted">sürüm bilgisi alınamadı</span>'; });

  // otomatik yedekleri listele
  window.api.localBackups().then(list => {
    const el = $('#yerelYedek');
    if (!el) return;
    if (!list.length) { el.textContent = 'Henüz otomatik yedek yok — ilk yedek bugünün sonunda oluşacak.'; return; }
    el.innerHTML = `<div style="margin-bottom:7px">Otomatik yedekler (${list.length}) — tıklayınca o güne dönersin:</div>
      <div class="flexr wrap" style="gap:6px">${list.slice(0, 12).map(y =>
        `<button class="btn sm" data-yedek="${esc(y.ad)}" title="${fmtDate(new Date(y.tarih), { day:'numeric', month:'long', hour:'2-digit', minute:'2-digit' })} · ${fmtNum(y.boyut / 1024, 1)} KB">${esc(y.ad.replace('veri-', '').replace('.json', ''))}</button>`
      ).join('')}</div>`;
    $$('[data-yedek]', el).forEach(b => b.onclick = async () => {
      const ad = b.dataset.yedek;
      const ok = await window.api.confirm({ title: 'Yedeğe Dön', message: ad.replace('veri-', '').replace('.json', '') + ' tarihli yedeğe dönülecek.',
        detail: 'Şu anki veriler bu yedekle değiştirilir. İşlem öncesi bugünün yedeği zaten alınmış olur.', danger: true });
      if (!ok) return;
      const r = await window.api.restoreLocal(ad);
      if (r.ok) { D = r.data; tabanAyarla(); VAULT = null; VAULT_KEY = null; render(); toast('Yedeğe dönüldü', 'ok'); }
      else toast('Geri yüklenemedi: ' + (r.error || ''), 'err');
    });
  }).catch(() => {});
}
