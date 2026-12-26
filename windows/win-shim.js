/* Littera — Windows arayüz uyumu (yalnız Windows paketinde yüklenir) */
(() => {
  if (window.__litteraWin) return;
  window.__litteraWin = true;
  document.documentElement.classList.add('win');

  /* ⌘ (Cmd) kısayolları Windows'ta Ctrl ile: metaKey, Ctrl basılıyken de "true" döner */
  for (const P of [KeyboardEvent.prototype, MouseEvent.prototype]) {
    const meta = Object.getOwnPropertyDescriptor(P, 'metaKey'), ctrl = Object.getOwnPropertyDescriptor(P, 'ctrlKey');
    if (meta && ctrl && meta.get && ctrl.get) {
      Object.defineProperty(P, 'metaKey', { configurable: true, enumerable: true, get() { return ctrl.get.call(this) || meta.get.call(this); } });
    }
  }

  /* Görünüm: Mac'in pencere düğmeleri için bırakılan boşluk ve Windows yazı tipi */
  const st = document.createElement('style');
  st.textContent = `
    html.win body{font-family:"Segoe UI Variable Text","Segoe UI",system-ui,sans-serif}
    html.win .drag{height:12px;flex-basis:12px}
    html.win ::-webkit-scrollbar{width:10px;height:10px}
    html.win ::-webkit-scrollbar-thumb{background:rgba(255,255,255,.14);border-radius:10px;border:2px solid transparent;background-clip:padding-box}
    html.win ::-webkit-scrollbar-track{background:transparent}`;
  document.head.appendChild(st);

  /* Ekrandaki ⌘ yazıları → Ctrl (notların içeriğine dokunulmaz) */
  const cevir = (s) => s.replace(/⌘\s*⇧\s*/g, 'Ctrl+Shift+').replace(/⌘\s*\+\s*/g, 'Ctrl + ').replace(/⌘\s*/g, 'Ctrl+').replace(/⇧\s*/g, 'Shift+').replace(/⌥\s*/g, 'Alt+');
  const dokunma = (el) => !el || el.closest('textarea, input, [contenteditable], .not-katman, .not-liste');
  const metinDugum = (n) => {
    if (!n.nodeValue || !/[⌘⇧⌥]/.test(n.nodeValue) || dokunma(n.parentElement)) return;
    const y = cevir(n.nodeValue); if (y !== n.nodeValue) n.nodeValue = y;
  };
  const oznitelik = (el) => {
    if (dokunma(el.parentElement || el) && el.tagName !== 'TEXTAREA' && el.tagName !== 'INPUT') return;
    for (const a of ['title', 'placeholder', 'aria-label']) {
      const v = el.getAttribute && el.getAttribute(a);
      if (v && /[⌘⇧⌥]/.test(v)) el.setAttribute(a, cevir(v));
    }
  };
  const tara = (kok) => {
    if (kok.nodeType === 3) { metinDugum(kok); return; }
    if (kok.nodeType !== 1) return;
    oznitelik(kok);
    const w = document.createTreeWalker(kok, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let n; while ((n = w.nextNode())) { if (n.nodeType === 3) metinDugum(n); else oznitelik(n); }
  };
  tara(document.body);
  new MutationObserver((ms) => {
    for (const m of ms) {
      if (m.type === 'childList') m.addedNodes.forEach(tara);
      else if (m.type === 'characterData') metinDugum(m.target);
      else if (m.type === 'attributes') oznitelik(m.target);
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['title', 'placeholder', 'aria-label'] });
})();
