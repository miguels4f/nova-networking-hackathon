// Search animation "A Baraja" (Mario's pick, 13 Dec): the whole screen while the agent looks for people to talk to
// (/api/mentors in rtShowMentors, routes.js). The cards are the real paths of /api/caminos: job, company type,
// bridge job and years; no name, no face, every line blurred except the one the text is about. No one is picked at
// the end: it loops until stop() is called, and stop() removes it at once.
// The React copy is caminos/web-app/src/components/SearchShuffle.tsx (Spanish); styles in shuffle.css.
// rtShuffle(routes, { lang: 'en' | 'es', assets: 'assets/' }) -> stop(). Put the chosen route first: its people are dealt first.
function rtShuffle(routes, opts = {}) {
  const T = {
    en: {
      title: ['Finding people who took ', 'your route'],
      lines: ['Searching real career paths…', 'Searching alumni from your university…', 'Checking where they work today…', 'Comparing bridge jobs…', 'Counting the years it took them…'],
      years: (n) => (n < 1 ? 'Got there in under a year' : `Got there in ${Math.round(n)} year${Math.round(n) === 1 ? '' : 's'}`),
      direct: 'Straight there',
      via: 'Via ',
    },
    es: {
      title: ['Buscando a quién hizo ', 'tu camino'],
      lines: ['Buscando entre trayectorias reales…', 'Buscando entre alumni de tu universidad…', 'Mirando en qué empresas están hoy…', 'Comparando los puestos puente…', 'Contando los años que tardaron en llegar…'],
      years: (n) => (n < 1 ? 'Llegó en menos de un año' : `Llegó en ${Math.round(n)} año${Math.round(n) === 1 ? '' : 's'}`),
      direct: 'Salto directo',
      via: 'Pasó por ',
    },
  }[opts.lang || 'en']
  const assets = opts.assets ?? 'assets/'
  // Which card line each line of text is about: job (career paths, alumni), company, bridge, years.
  const LINE_KEY = [0, 0, 1, 2, 3]
  const rm = matchMedia('(prefers-reduced-motion: reduce)').matches

  const el = (tag, cls, text) => {
    const e = document.createElement(tag)
    if (cls) e.className = cls
    if (text != null) e.textContent = text
    return e
  }
  const root = el('div', 'ssh')
  root.setAttribute('aria-busy', 'true')
  root.style.setProperty('--ssh-hill', `url(${assets}hill-green.jpg)`)
  const aurora = el('div', 'ssh-aurora')
  aurora.append(el('i'), el('i'), el('i'))
  const field = el('div')
  const head = el('div', 'ssh-head')
  const kicker = el('span', 'ssh-kicker')
  const logo = el('span', 'ssh-logo')
  const img = el('img')
  img.src = assets + 'routes-green.png' // the design system's one logo, transparent
  img.alt = ''
  logo.append(img)
  kicker.append(logo, 'Routes')
  const h = el('h2', 'ssh-title', T.title[0])
  h.append(el('em', null, T.title[1]))
  const status = el('p', 'ssh-status')
  status.setAttribute('role', 'status')
  status.setAttribute('aria-live', 'polite')
  const statusText = el('span')
  status.append(statusText)
  head.append(kicker, h, status)
  const light = [aurora, el('div', 'ssh-orb'), el('div', 'ssh-hill'), field]
  for (const x of light) x.setAttribute('aria-hidden', 'true')
  root.append(...light, head)

  // Real paths only. Few paths: the same people are dealt more than once; none: only the header and the line.
  const paths = (routes || []).flatMap((r) => r.paths || []).filter((p) => p.steps && p.steps.length)
  const phone = innerWidth < 600
  const want = phone ? 14 : 22
  const en = (t) => (typeof rtEn === 'function' ? rtEn(t) : t) // routes.js: the profiles' Spanish in English, when it has it
  const cards = []
  for (let i = 0; paths.length && i < want; i++) {
    const p = paths[i % paths.length]
    const s = p.steps
    const c = el('div', 'ssh-card')
    c.dataset.p = i % paths.length // the person: never twice in the middle at once
    c.append(
      el('b', null, en(s[s.length - 1])),
      el('b', null, en(p.companyKind) || '—'),
      el('b', null, s.length > 2 ? T.via + en(s[s.length - 2]) : T.direct),
      el('b', null, T.years(p.yearsToMove)),
      el('i'),
    )
    field.append(c)
    cards.push(c)
  }
  document.body.append(root)

  const cw = phone ? 150 : 188
  const ch = phone ? 108 : 120
  const top0 = phone ? 150 : 170 // below the header
  const W = () => innerWidth
  const H = () => innerHeight
  const rnd = (a, b) => a + Math.random() * (b - a)
  const place = (c, x, y, r, s, o, z) => {
    c.style.transform = `translate(${x}px,${y}px) rotate(${r}deg) scale(${s})`
    c.style.opacity = o
    c.style.zIndex = z
  }
  const grid = (i) => {
    const cols = Math.max(2, Math.min(6, Math.floor((W() - 16) / (cw + 14))))
    const gx = (W() - cols * (cw + 14) + 14) / 2
    return [gx + (i % cols) * (cw + 14), top0 + 10 + Math.floor(i / cols) * (ch + 12)]
  }
  const scatter = (c) => place(c, rnd(-cw * 0.3, W() - cw * 0.7), rnd(top0 + 10, H() - ch * 0.6), rnd(-12, 12), 0.9, 0.5, 1)
  const shuffled = (a) => a.map((x) => [Math.random(), x]).sort((m, n) => m[0] - n[0]).map((x) => x[1])

  let n = 0
  let swapT = 0
  function phase() {
    const k = n++ % T.lines.length
    status.classList.add('swap')
    clearTimeout(swapT)
    swapT = setTimeout(() => {
      statusText.textContent = T.lines[k]
      status.classList.remove('swap')
    }, n === 1 ? 0 : 300)
    const people = new Set()
    const on = new Set(shuffled(cards).filter((c) => !people.has(c.dataset.p) && people.add(c.dataset.p)).slice(0, phone ? 3 : 5))
    const cx = W() / 2
    const cy = top0 + (H() - top0) * (phone ? 0.48 : 0.5)
    const rot = rnd(0, Math.PI * 2)
    let j = 0
    cards.forEach((c, i) => {
      c.classList.toggle('on', on.has(c))
      ;[...c.querySelectorAll('b')].forEach((b, li) => b.classList.toggle('hl', li === LINE_KEY[k]))
      if (rm) {
        const [x, y] = grid(i)
        return place(c, x, y, 0, 1, on.has(c) ? 1 : 0.55, on.has(c) ? 3 : 1)
      }
      if (!on.has(c)) return scatter(c)
      // The cards in the middle sit evenly on an ellipse, so their readable lines do not cover each other.
      const a = (j++ / on.size) * Math.PI * 2 + rot
      const rx = phone ? 70 : 250
      const ry = phone ? 150 : 120
      place(c, cx - cw / 2 + Math.cos(a) * rx * rnd(0.8, 1), cy - ch / 2 + Math.sin(a) * ry * rnd(0.8, 1), rnd(-4, 4), 1.06, 1, 4)
    })
  }

  // Dealt from the bottom, then a new line and a new deal every 2.4 s, and small reshuffles at the edges.
  cards.forEach((c, i) => {
    if (rm) {
      const [x, y] = grid(i)
      place(c, x, y, 0, 1, 0, 1)
    } else place(c, W() / 2 - cw / 2, H() + 40, rnd(-20, 20), 0.9, 0, 1)
  })
  let raf = requestAnimationFrame(() => (raf = requestAnimationFrame(phase)))
  const timer = setInterval(phase, 2400)
  const sub = rm ? 0 : setInterval(() => shuffled(cards.filter((c) => !c.classList.contains('on'))).slice(0, 4).forEach(scatter), 1200)

  return function stop() {
    cancelAnimationFrame(raf)
    clearInterval(timer)
    clearInterval(sub)
    clearTimeout(swapT)
    root.remove()
  }
}
