// Sets data-theme (light or dark) on <html> before first paint, so there is no flash. A plain file because the CSP
// (vercel.json) allows no inline scripts. Same rules as src/lib/appearance.ts: keep the key and the two bar colours in step.
var dark = window.matchMedia('(prefers-color-scheme: dark)').matches
try {
  var a = localStorage.getItem('gb-appearance')
  if (a === 'light' || a === 'dark') dark = a === 'dark'
} catch {}
document.documentElement.dataset.theme = dark ? 'dark' : 'light'
document.querySelector('meta[name="theme-color"]').setAttribute('content', dark ? '#111d24' : '#ffffff')
