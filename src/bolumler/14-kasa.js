'use strict';
/* ============================================================
   KASA  —  AES-256-GCM + PBKDF2(SHA-256, 310.000 tur)
   Ana şifre hiçbir yere yazılmaz; sadece şifreli blob diske gider.
   ============================================================ */
const b64 = {
  enc: (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))),
  dec: (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0))
};

async function deriveKey(pass, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 310000, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function vaultEncrypt(entries, key, saltB64) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(entries)));
  return { salt: saltB64, iv: b64.enc(iv), ct: b64.enc(ct), v: 1, updatedAt: Date.now() };
}
async function vaultDecrypt(blob, key) {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64.dec(blob.iv) }, key, b64.dec(blob.ct));
  return JSON.parse(new TextDecoder().decode(pt));
}
async function persistVault() {
  D.vault = await vaultEncrypt(VAULT, VAULT_KEY, D.vault.salt);
  await save();
}
function armVaultTimer() {
  clearTimeout(vaultTimer);
  const m = Number(D.settings.vaultLockMinutes) || 0;
  if (m > 0) vaultTimer = setTimeout(() => { lockVault(true); }, m * 60000);
}
function lockVault(auto) {
  VAULT = null; VAULT_KEY = null; clearTimeout(vaultTimer);
  if (VIEW === 'kasa') render();
  if (auto) toast('Kasa otomatik kilitlendi', 'warn');
}

/* ---- şifre üretici ---- */
const PWG_NET = { buyuk: 'ABCDEFGHJKLMNPQRSTUVWXYZ', kucuk: 'abcdefghijkmnopqrstuvwxyz', rakam: '23456789', sembol: '!@#$%^&*-_=+?' };
const PWG_TAM = { buyuk: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', kucuk: 'abcdefghijklmnopqrstuvwxyz', rakam: '0123456789', sembol: '!@#$%^&*-_=+?.,:;()[]{}<>/|~' };
const PWG_VARSAYILAN = { uzunluk: 20, buyuk: true, kucuk: true, rakam: true, sembol: true, netKarakter: true };

function pwgAyar() {
  D.settings.pwGen = { ...PWG_VARSAYILAN, ...(D.settings.pwGen || {}) };
  return D.settings.pwGen;
}
function pwgHavuz(o) {
  const kaynak = o.netKarakter ? PWG_NET : PWG_TAM;
  return ['buyuk', 'kucuk', 'rakam', 'sembol'].filter(k => o[k]).map(k => kaynak[k]);
}
function rastgeleSec(dizi) {
  const u = new Uint32Array(1);
  const sinir = Math.floor(4294967296 / dizi.length) * dizi.length;
  let n; do { crypto.getRandomValues(u); n = u[0]; } while (n >= sinir);
  return dizi[n % dizi.length];
}
function genPassword(uzunlukVeyaAyar, eski) {
  // eski imza: genPassword(20, {noSymbols:true})
  let o;
  if (typeof uzunlukVeyaAyar === 'object' && uzunlukVeyaAyar) o = { ...PWG_VARSAYILAN, ...uzunlukVeyaAyar };
  else o = { ...PWG_VARSAYILAN, uzunluk: uzunlukVeyaAyar || 20, sembol: !(eski && eski.noSymbols) };
  const kumeler = pwgHavuz(o);
  if (!kumeler.length) return '';
  const havuz = kumeler.join('');
  const n = Math.max(4, Math.min(128, o.uzunluk));
  // her seçili kümeden en az bir karakter garanti
  const cikti = kumeler.slice(0, n).map(k => rastgeleSec(k));
  while (cikti.length < n) cikti.push(rastgeleSec(havuz));
  for (let i = cikti.length - 1; i > 0; i--) {   // Fisher-Yates, kripto rastgeleliğiyle
    const u = new Uint32Array(1); crypto.getRandomValues(u);
    const j = u[0] % (i + 1);
    [cikti[i], cikti[j]] = [cikti[j], cikti[i]];
  }
  return cikti.join('');
}
function pwgEntropi(o) {
  const havuz = pwgHavuz(o).join('').length;
  if (!havuz) return 0;
  return Math.round(Math.max(4, Math.min(128, o.uzunluk)) * Math.log2(havuz));
}
function entropiYorum(bit) {
  if (bit < 40) return ['zayıf', 'red', 'saniyeler içinde kırılır'];
  if (bit < 60) return ['orta', 'orange', 'günler sürer'];
  if (bit < 80) return ['güçlü', 'green', 'yıllar sürer'];
  if (bit < 100) return ['çok güçlü', 'green', 'pratikte kırılamaz'];
  return ['aşırı güçlü', 'green', 'pratikte kırılamaz'];
}
/* Segmentli güç çubuğu */
function gucCubugu(oran, renk, parca = 5) {
  const dolu = Math.round(Math.max(0, Math.min(1, oran)) * parca);
  return `<div class="guc-bar">${Array.from({ length: parca }, (_, i) =>
    `<i class="${i < dolu ? 'dolu ' + renk : ''}"></i>`).join('')}</div>`;
}
function strength(p) {
  if (!p) return [0, 'yok', ''];
  let s = Math.min(40, p.length * 3);
  if (/[a-z]/.test(p)) s += 10; if (/[A-Z]/.test(p)) s += 12;
  if (/\d/.test(p)) s += 12; if (/[^\w]/.test(p)) s += 18;
  if (p.length >= 16) s += 12;
  if (/^(.)\1+$/.test(p) || /123|abc|qwe|sifre|password/i.test(p)) s = Math.min(s, 25);
  s = Math.min(100, s);
  return [s, s < 35 ? 'zayıf' : s < 60 ? 'orta' : s < 82 ? 'güçlü' : 'çok güçlü', s < 35 ? 'red' : s < 60 ? 'orange' : 'green'];
}

async function copy(text, what) {
  try { await navigator.clipboard.writeText(text); toast((what || 'Kopyalandı') + ' panoya kopyalandı', 'ok'); }
  catch (_) { toast('Kopyalanamadı', 'err'); }
}

async function editVaultEntry(e, hazirSifre) {
  const isNew = !e;
  const cats = [...new Set((VAULT || []).map(x => x.category).filter(Boolean))];
  const r = await modal({
    title: isNew ? 'Yeni Kayıt' : 'Kaydı Düzenle',
    wide: true,
    fields: [
      { type: 'group', cols: 2, items: [
        { k: 'title', label: 'Başlık', v: e?.title, ph: 'GitHub, Ziraat İnternet Şube…' },
        { k: 'category', label: 'Bölüm', v: e?.category, ph: cats.length ? cats.join(', ') : 'Bankalar, Sosyal Medya, Hosting…' }
      ] },
      { type: 'group', cols: 2, items: [
        { k: 'username', label: 'Kullanıcı adı', v: e?.username, ph: 'e-posta da olabilir' },
        { k: 'password', label: 'Şifre', v: e?.password || hazirSifre || '' }
      ] },
      { k: 'url', label: 'Adres', v: e?.url, ph: 'https://…' },
      { k: 'note', label: 'Not, kurtarma kodları, güvenlik soruları', type: 'textarea', v: e?.note }
    ],
    extraHTML: `<div style="margin-top:12px;display:flex;gap:8px;align-items:center">
      <button class="btn sm" id="genPw" type="button">Güçlü şifre üret</button>
      <button class="btn sm" id="genPw2" type="button">Sembolsüz üret</button>
      <span class="muted" style="font-size:11px">Kasa ekranındaki üretici ayarların kullanılır</span></div>`,
    onSubmit: (v) => { if (!v.title) { toast('Başlık gerekli', 'err'); return false; } }
  });
  setTimeout(() => {}, 0);
  if (!r) return;
  if (isNew) VAULT.push({ id: uid(), ...r, createdAt: Date.now(), updatedAt: Date.now() });
  else { Object.assign(e, r); e.updatedAt = Date.now(); }
  await persistVault(); render(); armVaultTimer();
  toast(isNew ? 'Kasaya eklendi' : 'Güncellendi', 'ok');
}
// şifre üretici düğmeleri (modal açıldıktan sonra bağlanır)
document.addEventListener('click', (ev) => {
  if (ev.target.id === 'genPw' || ev.target.id === 'genPw2') {
    const el = $('#f_password');
    if (el) {
      const o = { ...pwgAyar() };
      if (ev.target.id === 'genPw2') o.sembol = false;
      el.value = genPassword(o); el.type = 'text'; el.focus();
    }
  }
});

function vKasa(v) {
  // --- kasa hiç kurulmadıysa
  if (!D.vault) {
    head('Kasa', 'Şifreli yerel kasa — kurulum gerekli', '');
    v.innerHTML = `<div class="lock-screen"><div class="card lock-box">
      <div class="ico">${IC.kasa}</div><h3>Kasayı Kur</h3>
      <p>Hesapların ve şifrelerin <b>AES-256-GCM</b> ile şifrelenip yalnızca bu Mac'te saklanır.<br>
      Ana şifreni hiçbir yere yazmam — <b>unutursan içerik kurtarılamaz.</b></p>
      <div class="fields" style="text-align:left;display:flex;flex-direction:column;gap:12px">
        <div class="field"><label>Ana şifre</label><input type="password" id="p1" placeholder="en az 8 karakter"></div>
        <div class="field"><label>Tekrar</label><input type="password" id="p2"></div>
        <div class="bar" style="margin-top:2px"><i id="sBar" style="width:0%"></i></div>
        <div class="muted" id="sTxt" style="font-size:11.5px;text-align:left">Güç: —</div>
      </div>
      <button class="btn primary" id="setup" style="width:100%;justify-content:center;margin-top:18px;padding:9px">Kasayı Oluştur</button>
    </div></div>`;
    const upd = () => { const [s, t, c] = strength($('#p1').value); const b = $('#sBar'); b.style.width = s + '%'; b.className = c; $('#sTxt').textContent = 'Güç: ' + t; };
    $('#p1').oninput = upd;
    $('#setup').onclick = async () => {
      const a = $('#p1').value, b = $('#p2').value;
      if (a.length < 8) return toast('Ana şifre en az 8 karakter olmalı', 'err');
      if (a !== b) return toast('Şifreler eşleşmiyor', 'err');
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const saltB64 = b64.enc(salt);
      VAULT_KEY = await deriveKey(a, salt);
      VAULT = [];
      D.vault = await vaultEncrypt(VAULT, VAULT_KEY, saltB64);
      await save(); armVaultTimer(); render();
      toast('Kasa oluşturuldu', 'ok');
    };
    $('#p2').onkeydown = e => { if (e.key === 'Enter') $('#setup').click(); };
    return;
  }

  // --- kilitli
  if (!VAULT) {
    head('Kasa', 'Kilitli', '');
    v.innerHTML = `<div class="lock-screen"><div class="card lock-box">
      <div class="ico">${IC.kasa}</div><h3>Kasa Kilitli</h3>
      <p>Devam etmek için ana şifreni gir.<br><span style="font-size:11px">Son güncelleme: ${D.vault.updatedAt ? ago(D.vault.updatedAt) : '—'}</span></p>
      <div class="field" style="text-align:left"><label>Ana şifre</label><input type="password" id="pw" autofocus></div>
      <button class="btn primary" id="unlock" style="width:100%;justify-content:center;margin-top:16px;padding:9px">Kilidi Aç</button>
    </div></div>`;
    const go = async () => {
      const p = $('#pw').value;
      if (!p) return;
      $('#unlock').disabled = true; $('#unlock').innerHTML = '<span class="spin">◌</span> açılıyor';
      try {
        const key = await deriveKey(p, b64.dec(D.vault.salt));
        VAULT = await vaultDecrypt(D.vault, key);
        VAULT_KEY = key;
        armVaultTimer(); render(); toast('Kasa açıldı', 'ok');
      } catch (_) {
        $('#unlock').disabled = false; $('#unlock').textContent = 'Kilidi Aç';
        $('#pw').value = ''; $('#pw').focus();
        toast('Ana şifre yanlış', 'err');
      }
    };
    $('#unlock').onclick = go;
    $('#pw').onkeydown = e => { if (e.key === 'Enter') go(); };
    setTimeout(() => $('#pw')?.focus(), 80);
    return;
  }

  // --- açık
  armVaultTimer();
  const q = UI.vq.toLowerCase();
  const list = VAULT.filter(e => !q || (e.title + ' ' + (e.username || '') + ' ' + (e.category || '') + ' ' + (e.url || '') + ' ' + (e.note || '')).toLowerCase().includes(q));
  const cats = {};
  list.forEach(e => { const c = e.category || 'Diğer'; (cats[c] = cats[c] || []).push(e); });
  const catNames = Object.keys(cats).sort((a, b) => a.localeCompare(b, 'tr'));

  head('Kasa', `${VAULT.length} kayıt · ${Object.keys(cats).length} bölüm · ${D.settings.vaultLockMinutes} dk sonra otomatik kilit`,
    `<div class="search"><input id="vq" placeholder="Ara: başlık, kullanıcı, site, not…" value="${esc(UI.vq)}"></div>
     <button class="btn sm" id="lock">🔒 Kilitle</button>
     <button class="btn primary sm" id="addv">+ Yeni Kayıt</button>`);

  v.innerHTML = `<div class="stack">
    ${!list.length ? `<div class="card">${empty('⚿', q ? 'Eşleşen kayıt yok.' : 'Kasan boş.<br>Hesaplarını bölümlere ayırarak ekle — arama her şeyi bulur.')}</div>` :
    catNames.map(cn => `<div class="vault-cat">
      <div class="cat-h">${esc(cn)} <span style="opacity:.6">${cats[cn].length}</span></div>
      ${cats[cn].sort((a, b) => a.title.localeCompare(b.title, 'tr')).map(e => {
        const [s, st, sc] = strength(e.password);
        return `<div class="item" data-vrow="${e.id}">
          <div class="body">
            <div class="t">${esc(e.title)}${e.password ? `<span class="tag ${sc}">${st}</span>` : ''}</div>
            <div class="m" style="gap:14px;align-items:center;margin-top:6px">
              ${e.username ? `<span>👤 <span class="secret">${esc(e.username)}</span> <span class="link" data-cu="${e.id}">kopyala</span></span>` : ''}
              ${e.password ? `<span>🔑 <span class="secret" data-pw="${e.id}">••••••••••</span>
                <span class="link" data-tp="${e.id}">göster</span> <span class="link" data-cp="${e.id}">kopyala</span></span>` : ''}
              ${e.url ? `<span class="url-grup">🔗 <span class="secret url-metin" title="${esc(e.url)}">${esc(e.url.replace(/^https?:\/\//, '').slice(0, 42))}${e.url.replace(/^https?:\/\//, '').length > 42 ? '…' : ''}</span>
                <span class="link" data-cw="${e.id}">kopyala</span> <span class="link" data-vu="${e.id}">↗ aç</span></span>` : ''}
            </div>
            ${e.note ? `<div class="note">${esc(e.note)}</div>` : ''}
          </div>
          <div class="acts">
            <button class="btn sm ghost" data-vedit2="${e.id}">Düzenle</button>
            <button class="btn sm ghost" data-vdel="${e.id}" style="color:#ff8d85">Sil</button></div>
        </div>`;
      }).join('')}
    </div>`).join('')}

    <div class="card uretici"><h3>Şifre Üretici<span class="sp"></span>
        <span class="muted" style="font-weight:450" id="uEntropi"></span></h3>

      <div class="u-cikti">
        <code class="u-sifre" id="uSifre">—</code>
        <div class="u-eylem">
          <button class="btn ok-btn" id="uYenile" title="Yeni üret">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 0 0-13.7-5.7L3 8"/><path d="M4 13a8 8 0 0 0 13.7 5.7L21 16"/><path d="M3 4v4h4M21 20v-4h-4"/></svg></button>
          <button class="btn primary" id="uKopyala">Kopyala</button>
        </div>
      </div>

      <div class="u-guc">
        <div id="uBar"></div>
        <span id="uEtiket" class="u-etiket"></span>
      </div>

      <div class="u-satir">
        <label for="uUzunluk">Uzunluk</label>
        <input type="range" id="uUzunluk" min="8" max="64" step="1">
        <output id="uUzunlukDeger" class="u-deger">20</output>
      </div>

      <div class="u-secenekler" id="uSecenekler">
        ${[['buyuk','Büyük harf','A-Z'],['kucuk','Küçük harf','a-z'],['rakam','Rakam','0-9'],['sembol','Sembol','!@#'],['netKarakter','Karışan harfleri çıkar','0 O l I']]
          .map(([k, ad, ornek]) => `<button class="u-cip" data-opt="${k}"><span class="u-cip-ad">${ad}</span><span class="u-cip-ornek">${ornek}</span></button>`).join('')}
      </div>

      <div class="sep"></div>
      <div class="flexr wrap" style="gap:9px">
        <button class="btn sm" id="chpw">Ana şifreyi değiştir</button>
        <button class="btn sm" id="uYeniKayit">Bu şifreyle yeni kayıt</button>
        <span class="muted" style="font-size:11.5px;margin-left:auto">AES-256-GCM · PBKDF2-SHA256, 310.000 tur</span>
      </div>
    </div>
  </div>`;

  $('#addv').onclick = () => editVaultEntry();
  $('#lock').onclick = () => lockVault();
  wireSearch('vq', 'vq');
  $$('[data-vedit2]', v).forEach(el => el.onclick = () => editVaultEntry(VAULT.find(x => x.id === el.dataset.vedit2)));
  $$('[data-cu]', v).forEach(el => el.onclick = () => copy(VAULT.find(x => x.id === el.dataset.cu).username, 'Kullanıcı adı'));
  $$('[data-cp]', v).forEach(el => el.onclick = () => copy(VAULT.find(x => x.id === el.dataset.cp).password, 'Şifre'));
  $$('[data-vu]', v).forEach(el => el.onclick = () => window.api.openExternal(VAULT.find(x => x.id === el.dataset.vu).url));
  $$('[data-cw]', v).forEach(el => el.onclick = () => copy(VAULT.find(x => x.id === el.dataset.cw).url, 'Adres'));
  $$('[data-tp]', v).forEach(el => el.onclick = () => {
    const id = el.dataset.tp, box = $(`[data-pw="${id}"]`, v), e = VAULT.find(x => x.id === id);
    const shown = box.dataset.shown === '1';
    box.textContent = shown ? '••••••••••' : e.password;
    box.dataset.shown = shown ? '0' : '1';
    el.textContent = shown ? 'göster' : 'gizle';
    if (!shown) setTimeout(() => { if (box.isConnected && box.dataset.shown === '1') { box.textContent = '••••••••••'; box.dataset.shown = '0'; el.textContent = 'göster'; } }, 20000);
  });
  $$('[data-vdel]', v).forEach(el => el.onclick = async () => {
    const e = VAULT.find(x => x.id === el.dataset.vdel);
    if (await confirmDel(`"${e.title}" kaydı kasadan silinecek.`)) { VAULT = VAULT.filter(x => x.id !== e.id); await persistVault(); render(); toast('Silindi'); }
  });
  /* ---- şifre üretici paneli ---- */
  (() => {
    const o = pwgAyar();
    const sifreEl = $('#uSifre'), barEl = $('#uBar'), etiketEl = $('#uEtiket'),
          entropiEl = $('#uEntropi'), uzunlukEl = $('#uUzunluk'), degerEl = $('#uUzunlukDeger');
    if (!sifreEl) return;
    let suanki = '';
    let kayitZaman = null;
    const kaydet = () => { clearTimeout(kayitZaman); kayitZaman = setTimeout(() => save(), 400); };

    const cipleriCiz = () => $$('[data-opt]').forEach(b => b.classList.toggle('acik', !!o[b.dataset.opt]));

    const tazele = (yeniUret = true) => {
      const secili = ['buyuk', 'kucuk', 'rakam', 'sembol'].filter(k => o[k]);
      if (!secili.length) { o.kucuk = true; cipleriCiz(); }
      if (yeniUret) suanki = genPassword(o);
      sifreEl.textContent = suanki || '—';
      const bit = pwgEntropi(o);
      const [ad, renk, sure] = entropiYorum(bit);
      barEl.innerHTML = gucCubugu(bit / 110, renk);
      etiketEl.innerHTML = `<b style="color:var(--${renk === 'red' ? 'red' : renk === 'orange' ? 'orange' : 'green'})">${ad}</b> <span class="muted">· ${sure}</span>`;
      entropiEl.textContent = `${bit} bit entropi · ${pwgHavuz(o).join('').length} karakterlik havuz`;
      degerEl.textContent = o.uzunluk;
      uzunlukEl.value = o.uzunluk;
      uzunlukEl.style.setProperty('--dolu', ((o.uzunluk - 8) / 56 * 100) + '%');
    };

    cipleriCiz();
    tazele();

    uzunlukEl.oninput = () => { o.uzunluk = Number(uzunlukEl.value); tazele(); kaydet(); };
    $$('[data-opt]').forEach(b => b.onclick = () => {
      const k = b.dataset.opt;
      const secili = ['buyuk', 'kucuk', 'rakam', 'sembol'].filter(x => o[x]);
      if (k !== 'netKarakter' && o[k] && secili.length === 1) { toast('En az bir karakter türü seçili kalmalı', 'warn'); return; }
      o[k] = !o[k]; cipleriCiz(); tazele(); kaydet();
    });
    $('#uYenile').onclick = () => tazele();
    $('#uKopyala').onclick = () => copy(suanki, 'Şifre');
    $('#uYeniKayit').onclick = () => editVaultEntry(null, suanki);
  })();
  $('#chpw').onclick = async () => {
    const r = await modal({ title: 'Ana Şifreyi Değiştir', desc: 'Kasa yeni şifreyle baştan şifrelenir.', fields: [
      { k: 'old', label: 'Mevcut ana şifre', type: 'password' },
      { k: 'n1', label: 'Yeni ana şifre', type: 'password' },
      { k: 'n2', label: 'Yeni şifre tekrar', type: 'password' }] });
    if (!r) return;
    if (r.n1.length < 8) return toast('Yeni şifre en az 8 karakter olmalı', 'err');
    if (r.n1 !== r.n2) return toast('Yeni şifreler eşleşmiyor', 'err');
    try { await vaultDecrypt(D.vault, await deriveKey(r.old, b64.dec(D.vault.salt))); }
    catch (_) { return toast('Mevcut şifre yanlış', 'err'); }
    const salt = crypto.getRandomValues(new Uint8Array(16));
    VAULT_KEY = await deriveKey(r.n1, salt);
    D.vault = await vaultEncrypt(VAULT, VAULT_KEY, b64.enc(salt));
    await save(); toast('Ana şifre değiştirildi', 'ok');
  };
}
