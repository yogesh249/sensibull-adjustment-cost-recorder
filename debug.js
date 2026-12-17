// Developer-only DevTools console snippet. NOT loaded by manifest.json.
// Paste into the DevTools console on a Sensibull page.
(() => {
  const words = ['Delta', 'Theta', 'Gamma', 'Vega'];
  const leaves = [...document.querySelectorAll('p, span, h1, h2, h3, h4, h5, h6')]
    .filter(el => el.children.length === 0 && el.textContent.trim() === 'Greeks');
  console.log('[ACR debug] "Greeks" leaf candidates:', leaves);
  leaves.forEach(leaf => {
    let n = leaf.parentElement;
    while (n && n !== document.body) {
      if (words.every(w => n.textContent.includes(w))) {
        console.log('[ACR debug] ancestor containing all Greeks words:', n);
        break;
      }
      n = n.parentElement;
    }
  });
  const fb = [...document.querySelectorAll('div, section')]
    .filter(el => ['Delta', 'Theta', 'Gamma', 'Vega', 'Decay'].every(w => el.textContent.includes(w)))
    .sort((a, b) => a.innerHTML.length - b.innerHTML.length)[0];
  console.log('[ACR debug] fallback (shortest innerHTML) candidate:', fb);
  const root = document.getElementById('acr-root');
  console.log('[ACR debug] root element injected?', !!root, root);
})();
