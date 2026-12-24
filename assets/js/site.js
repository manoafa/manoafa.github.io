/* Page behaviour: theme, language, scroll-driven layout, reveals, counters, copy.
   Everything reads the scroll in one rAF loop and writes CSS variables, so nothing re-lays out. */
(() => {
  const root = document.documentElement
  root.classList.add('js')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const clamp01 = (x) => Math.min(1, Math.max(0, x))
  const smooth = (x) => { const k = clamp01(x); return k * k * (3 - 2 * k) }

  // Theme: saved choice, else the browser's, else dark (set before paint in <head>).
  // Follow the system live until the visitor picks one.
  const themeBtn = document.getElementById('theme')
  const applyTheme = (t) => { root.classList.toggle('dark', t === 'dark'); window.dispatchEvent(new Event('themechange')) }
  themeBtn?.addEventListener('click', () => {
    const t = root.classList.contains('dark') ? 'light' : 'dark'
    try { localStorage.setItem('theme', t) } catch (e) {}
    applyTheme(t)
  })
  matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', (e) => {
    let saved = null
    try { saved = localStorage.getItem('theme') } catch (err) {}
    if (saved !== 'light' && saved !== 'dark') applyTheme(e.matches ? 'light' : 'dark')
  })

  // Language: remember an explicit choice; close the menu on outside click or Esc.
  const lang = document.getElementById('lang')
  lang?.querySelectorAll('a[data-lang]').forEach((a) => a.addEventListener('click', () => {
    try { localStorage.setItem('lang', a.dataset.lang) } catch (e) {}
  }))
  document.addEventListener('click', (e) => { if (lang && !lang.contains(e.target)) lang.open = false })
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && lang) lang.open = false })

  // Reveal on scroll.
  const io = new IntersectionObserver((entries) => entries.forEach((en) => {
    if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target) }
  }), { threshold: 0.15, rootMargin: '0px 0px -6% 0px' })
  document.querySelectorAll('.reveal').forEach((el) => io.observe(el))

  // Counters: count up once, when the numbers come into view.
  const counters = document.querySelectorAll('[data-count]:not([data-static])')
  const cio = new IntersectionObserver((entries) => entries.forEach((en) => {
    if (!en.isIntersecting) return
    cio.unobserve(en.target)
    const el = en.target, to = parseFloat(el.dataset.count), suffix = el.dataset.count.replace(/^[\d.]+/, '')
    if (reduced || !isFinite(to)) return
    const t0 = performance.now()
    const step = (now) => {
      const k = clamp01((now - t0) / 1400)
      el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))) + suffix
      if (k < 1) requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  }), { threshold: 0.6 })
  counters.forEach((el) => cio.observe(el))

  // Scroll-driven parts.
  const hero = document.querySelector('.hero')
  const stage = document.querySelector('.hero__stage')
  const work = document.getElementById('work')
  const track = document.getElementById('track')
  const bar = document.getElementById('workbar')
  const jline = document.getElementById('jline')
  const jitems = jline ? [...jline.querySelectorAll('.jitem')] : []
  const contact = document.getElementById('contact')
  const state = { hero: 0, contact: 0 } // read by dots.js
  window.__scrollState = state

  // The work section is as tall as its track is wide, so sideways = downwards.
  let travel = 0
  const sizeWork = () => {
    if (!work || !track) return
    travel = Math.max(0, track.scrollWidth - window.innerWidth)
    work.style.height = reduced ? '' : `${travel + window.innerHeight}px`
  }
  if (reduced && track) { track.parentElement.style.overflowX = 'auto' }

  let raf = 0
  const frame = () => {
    raf = 0
    const vh = window.innerHeight
    if (hero && stage) {
      const r = hero.getBoundingClientRect()
      const h = clamp01(-r.top / Math.max(1, r.height - vh))
      state.hero = h
      stage.style.setProperty('--h', h.toFixed(4))
      const story = smooth((h - 0.5) / 0.3) * (1 - smooth((h - 0.92) / 0.08))
      stage.style.setProperty('--s', story.toFixed(4))
    }
    if (work && track && !reduced) {
      const r = work.getBoundingClientRect()
      const k = clamp01(-r.top / Math.max(1, r.height - vh))
      track.style.transform = `translate3d(${(-k * travel).toFixed(1)}px,0,0)`
      bar?.style.setProperty('--w', k.toFixed(4))
    }
    if (jline) {
      const r = jline.getBoundingClientRect()
      const p = clamp01((vh * 0.55 - r.top) / Math.max(1, r.height))
      jline.style.setProperty('--p', p.toFixed(4))
      const y = r.top + p * r.height
      jitems.forEach((it) => it.classList.toggle('past', it.getBoundingClientRect().top < y + 4))
    }
    if (contact) {
      const r = contact.getBoundingClientRect()
      state.contact = clamp01((vh - r.top) / (vh * 0.85))
    }
  }
  const request = () => { if (!raf) raf = requestAnimationFrame(frame) }
  window.addEventListener('scroll', request, { passive: true })
  window.addEventListener('resize', () => { sizeWork(); request() })
  window.addEventListener('load', () => { sizeWork(); request() })
  sizeWork(); frame()

  // Gentle 3D tilt on the project cards (mouse only).
  if (!reduced && matchMedia('(hover: hover) and (pointer: fine)').matches) {
    document.querySelectorAll('[data-tilt]').forEach((card) => {
      card.addEventListener('mousemove', (e) => {
        const r = card.getBoundingClientRect()
        const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5
        card.style.transform = `perspective(1100px) rotateY(${x * 8}deg) rotateX(${-y * 6}deg) translateZ(0)`
      })
      card.addEventListener('mouseleave', () => { card.style.transform = '' })
    })
  }

  // Copy the email address.
  const copy = document.getElementById('copy')
  copy?.addEventListener('click', async () => {
    const label = copy.textContent
    try { await navigator.clipboard.writeText(copy.dataset.email); copy.textContent = copy.dataset.done }
    catch (e) { location.href = 'mailto:' + copy.dataset.email; return }
    setTimeout(() => { copy.textContent = label }, 1800)
  })

  const y = document.getElementById('year')
  if (y) y.textContent = String(new Date().getFullYear())
})()
