// Ժամանակավոր ախտորոշիչ սկրիպտ (տե՛ս phone-check.html)։ Միայն չափում և ցույց է
// տալիս թվերը՝ ոչինչ չի ուղարկում և չի պահում։
;(function () {
  var out = document.getElementById('out')
  var sticky = document.getElementById('sticky')
  var fixedTop = document.getElementById('fixed-top')
  var fixedBottom = document.getElementById('fixed-bottom')

  // Քանոն՝ էջի վերևից ամեն 10px-ը մեկ գիծ. նկարում երևում է, թե քանի px է թաքնված
  var ruler = document.getElementById('ruler')
  for (var mark = 0; mark <= 300; mark += 10) {
    var line = document.createElement('div')
    line.textContent = String(mark)
    ruler.appendChild(line)
  }

  // CSS արժեքի չափում թաքնված տարրի բարձրությամբ
  var measure = function (value) {
    var probe = document.createElement('div')
    probe.className = 'probe'
    probe.style.height = value
    document.body.appendChild(probe)
    var height = probe.getBoundingClientRect().height
    probe.remove()
    return Math.round(height * 100) / 100
  }
  var round = function (value) {
    return typeof value === 'number' ? Math.round(value * 100) / 100 : value
  }

  var render = function () {
    var viewport = window.visualViewport
    var stickyRect = sticky.getBoundingClientRect()
    var lines = [
      'mode (meta)        ' + document.body.getAttribute('data-mode'),
      'standalone         ' + String(navigator.standalone) + ' / ' + window.matchMedia('(display-mode: standalone)').matches,
      'screen             ' + screen.width + ' x ' + screen.height + ' @' + window.devicePixelRatio,
      'inner              ' + window.innerWidth + ' x ' + window.innerHeight,
      'client             ' + document.documentElement.clientWidth + ' x ' + document.documentElement.clientHeight,
      'visualViewport     ' + (viewport ? round(viewport.width) + ' x ' + round(viewport.height) + ' offTop ' + round(viewport.offsetTop) + ' pageTop ' + round(viewport.pageTop) + ' scale ' + round(viewport.scale) : 'none'),
      'scrollY            ' + round(window.scrollY) + ' / max ' + round(document.documentElement.scrollHeight - window.innerHeight),
      'env top/bottom     ' + measure('env(safe-area-inset-top, 0px)') + ' / ' + measure('env(safe-area-inset-bottom, 0px)'),
      'env left/right     ' + measure('env(safe-area-inset-left, 0px)') + ' / ' + measure('env(safe-area-inset-right, 0px)'),
      '100vh              ' + measure('100vh'),
      '100dvh             ' + measure('100dvh'),
      '100svh             ' + measure('100svh'),
      '100lvh             ' + measure('100lvh'),
      'sticky rect top    ' + round(stickyRect.top),
      'fixed-top rect top ' + round(fixedTop.getBoundingClientRect().top),
      'fixed-bottom bottom ' + round(fixedBottom.getBoundingClientRect().bottom),
      '',
      navigator.userAgent,
    ]
    out.textContent = lines.join('\n')
  }

  render()
  window.addEventListener('scroll', render, { passive: true })
  window.addEventListener('resize', render)
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', render)
    window.visualViewport.addEventListener('scroll', render)
  }
})()
