// Մութ թեման կիրառվում է մինչև React-ի բեռնումը, որպեսզի էջը չթարթի։
// Առանձին ֆայլ է, ոչ թե inline, որպեսզի Content-Security-Policy-ն կարողանա
// արգելել ցանկացած inline սկրիպտ (XSS-ի դեմ պաշտպանության հիմնական կետը)։
try {
  var rawTheme = localStorage.getItem('asue.theme')
  var theme = null
  if (rawTheme) {
    try {
      theme = JSON.parse(rawTheme)
    } catch (parseError) {
      theme = rawTheme
    }
  }
  var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches
  if (theme === 'dark' || (!theme && prefersDark)) document.documentElement.classList.add('dark')
} catch (e) {}
