'use strict';
/* ============================================================
   İLK AÇILIŞ — hoş geldin · eski veriyi yükle · hızlı ayar · hazır

   Yalnız hiç veri yokken açılır (main.js: settings.tanitim = 'bekliyor').
   Bitene kadar ana süreç girişte başlatmayı ve ikinci yedek kopyasını açmaz: önce sorulur.
   ============================================================ */
const TN = { adim: 'hos', yedekler: null, nakit: '', secim: { giris: true, hatirlat: true, yedek: true } };
const tnWin = () => typeof WIN_MI !== 'undefined' && WIN_MI;
const tnBekliyor = () => !!(D && D.settings && D.settings.tanitim === 'bekliyor');

function tanitimAc() {
  Object.assign(TN, { adim: 'hos', yedekler: null, nakit: '' });
  let k = $('#tanitim');
  if (!k) { k = document.createElement('div'); k.id = 'tanitim'; document.body.appendChild(k); }
  tnCiz();
}
function tanitimKapat() { const k = $('#tanitim'); if (k) k.remove(); gncCiz(); }

function tnHTML() {
  const bulut = tnWin() ? 'OneDrive' : 'iCloud Drive';
  if (TN.adim === 'hos') return `<div class="tn-simge">◍</div><h1>Littera'ya hoş geldin</h1>
    <p>Kartların, kredilerin, harcamaların, görevlerin ve notların tek yerde. Hesap açman gerekmez; verilerin bir sunucuya gönderilmez, bilgisayarında durur.</p>
    <button class="tn-sec" data-tn="ayar"><b>Yeni başlıyorum</b><span>Boş bir Littera ile başla, birkaç küçük ayar yapalım</span></button>
    <button class="tn-sec" data-tn="yukle"><b>Daha önce kullandım</b><span>Yedeğimden verilerimi yükle</span></button>`;
  if (TN.adim === 'yukle') {
    const l = TN.yedekler;
    return `<h1>Verilerini yükle</h1><p>Bu bilgisayarda ve ${bulut}'da bulduğum yedekler. Listede yoksa dosyayı kendin seç; şifreli yedek de olur.</p>
      <div class="tn-liste">${l == null ? '<div class="muted">Yedekler aranıyor…</div>' : !l.length ? `<div class="muted">Kendiliğinden yedek bulunamadı. Eski bilgisayarında <b>Dosya → Yedeği Dışa Aktar</b> ile bir dosya oluşturup buradan seçebilirsin.</div>`
        : l.map((y, i) => `<button class="tn-sec" data-tnyedek="${i}"><b>${fmtDate(new Date(y.tarih), { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</b><span>${esc(y.yer)} · ${fmtNum(y.boyut / 1024, 0)} KB${i ? '' : ' · en yeni'}</span></button>`).join('')}</div>
      <div class="tn-alt"><button class="btn ghost" data-tn="hos">← Geri</button><button class="btn primary" id="tnDosya">Dosya seç…</button></div>`;
  }
  if (TN.adim === 'ayar') {
    const cb = (k, ad, alt) => `<label class="tn-cb"><input type="checkbox" data-tncb="${k}" ${TN.secim[k] ? 'checked' : ''}><span><b>${ad}</b><i>${alt}</i></span></label>`;
    return `<h1>Birkaç küçük ayar</h1><p>Hepsini sonra Ayarlar'dan değiştirebilirsin.</p>
      <div class="field"><label for="tnNakit">Cüzdanında şu an ne kadar nakit var? (isteğe bağlı)</label><div class="para-wrap"><span class="para-sim">₺</span><input type="text" inputmode="decimal" class="para" id="tnNakit" placeholder="0" autocomplete="off" value="${esc(TN.nakit)}"></div></div>
      ${cb('giris', `${tnWin() ? 'Windows' : 'Mac'} açılınca arka planda başlasın`, 'Pencere açılmaz; hatırlatmalar ve fiyat kontrolleri kaçmaz')}
      ${cb('hatirlat', 'Ödeme günlerini hatırlatsın', 'Kart, kredi, abonelik, depozito ve kritik görevler')}
      ${cb('yedek', `Yedeğin bir kopyası ${bulut}'da dursun`, 'Bilgisayar bozulursa verilerin kaybolmaz')}
      <div class="tn-alt"><button class="btn ghost" data-tn="hos">← Geri</button><button class="btn primary" id="tnAyarKaydet">Devam →</button></div>`;
  }
  return `<div class="tn-simge">✓</div><h1>Hazırsın</h1><p>İlk olarak kredi kartını ekleyebilir ya da doğrudan bir harcama yazabilirsin.</p>
    <ul class="tn-ipucu"><li><b>⌥⌘N</b> Her yerden hızlı harcama: "500 TL market" yaz, Enter'a bas</li><li><b>⌘K</b> Kayıtlarında ara</li>
      <li><b>${tnWin() ? 'Görev çubuğu' : 'Menü çubuğu'}</b> Pencereyi kapatsan da Littera burada çalışır</li></ul>
    <div class="tn-alt"><button class="btn" id="tnKart">Kredi kartı ekle</button><button class="btn primary" id="tnBitir">Littera'yı aç</button></div>`;
}
function tnCiz() {
  const k = $('#tanitim'); if (!k) return;
  const sira = { hos: 0, yukle: 1, ayar: 1, hazir: 2 }[TN.adim];
  k.innerHTML = `<div class="tn-kutu" role="dialog" aria-modal="true" aria-label="Littera ilk açılış">${tnHTML()}<div class="tn-nokta">${[0, 1, 2].map(i => `<i class="${i === sira ? 'on' : ''}"></i>`).join('')}</div></div>`;
  $$('[data-tn]', k).forEach(b => b.onclick = () => tnGit(b.dataset.tn));
  $$('[data-tncb]', k).forEach(c => c.onchange = () => { TN.secim[c.dataset.tncb] = c.checked; });
  $$('[data-tnyedek]', k).forEach(b => b.onclick = async () => {
    const r = await window.api.yedekOku(TN.yedekler[Number(b.dataset.tnyedek)].id);
    if (r && r.ok) tnYukle(r.content); else toast('Yedek okunamadı', 'err');
  });
  const bag = (id, f) => { const e = $('#' + id); if (e) e.onclick = f; };
  bag('tnDosya', async () => { const f = await window.api.importBackup(); if (f && f.ok) tnYukle(f.content); });
  bag('tnAyarKaydet', tnAyarKaydet);
  bag('tnBitir', tanitimKapat);
  bag('tnKart', () => { tanitimKapat(); VIEW = 'kart'; render(); kartSihirbaz(); });
  paraAlanlariniBagla(k);
}
async function tnGit(adim) {
  const n = $('#tnNakit'); if (n) TN.nakit = n.value;
  TN.adim = adim; tnCiz();
  if (adim !== 'yukle' || TN.yedekler) return;
  try { TN.yedekler = (await window.api.yedekBul()) || []; } catch (_) { TN.yedekler = []; }
  if (TN.adim === 'yukle') tnCiz();
}
async function tnYukle(icerik) {
  const p = await yedekCoz(icerik); if (!p) return;
  try { await veriDegistir(p.data); } catch (e) { return toast('Yüklenemedi: ' + e.message, 'err'); }
  VAULT = null; VAULT_KEY = null;
  D.settings.tanitim = 'bitti';
  touch();
  await window.api.flush();
  await window.api.girisUygula();
  tanitimKapat();
  toast(`Verilerin yüklendi · ${(D.cards || []).length} kart, ${(D.tasks || []).length} görev, ${(D.nakitHarcamalar || []).length} cüzdan hareketi`, 'ok');
}
async function tnAyarKaydet() {
  const s = D.settings, n = paraOku($('#tnNakit').value);
  if (n > 0) s.cuzdanBaslangic = yuvarla(n);
  s.giristeBaslat = TN.secim.giris; s.hatirlatAcik = TN.secim.hatirlat; s.yedekKopya = TN.secim.yedek;
  s.tanitim = 'bitti';
  touch();
  await window.api.flush();
  await window.api.girisUygula();
  TN.adim = 'hazir'; tnCiz();
}
