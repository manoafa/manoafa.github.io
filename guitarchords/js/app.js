import * as db from './store.js'
import {readSong, writeSong, splitSongs, parseBody, keyOf, chordsIn} from './song.js'
import {transposeChord, shiftKey, fingerings, parseKey} from './chords.js'
import {search, sameSongKey, sameText} from './search.js'
import {makeBackup, readBackup, merge} from './backup.js'
import {STARTER} from '../data/starter.js'

const $ = (s, root = document) => root.querySelector(s)
const app = $('#app'), sheet = $('#sheet'), toastBox = $('#toast'), picker = $('#picker')
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const uid = () => crypto.randomUUID()
const ICONS = {
  back: '<path d="M15 5l-7 7 7 7"/>', heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.300A4.300 4.300 0 0 1 19.500 10C19.500 15.400 12 20 12 20z"/>',
  more: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="4"/>', plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>',
  songs: '<path d="M9 18V6l10-2v12"/><circle cx="6.500" cy="18" r="2.500"/><circle cx="16.500" cy="16" r="2.500"/>', sets: '<path d="M4 7h10M4 12h10M4 17h6M17 11v7l4-3.500z"/>',
  gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  play: '<path d="M8 5l11 7-11 7z" fill="currentColor"/>', prev: '<path d="M18 6l-8 6 8 6zM6 6v12"/>', next: '<path d="M6 6l8 6-8 6zM18 6v12"/>',
  up: '<path d="M6 15l6-6 6 6"/>', down: '<path d="M6 9l6 6 6-6"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>',
}
const icon = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`

const S = {songs: [], sets: [], prefs: {theme: 'auto', size: 18, spelling: 'auto', sort: 'title'}, filter: 'all', query: '', changes: 0, scroll: {}}
const song = id => S.songs.find(s => s.id === id)
const setlist = id => S.sets.find(s => s.id === id)
const go = hash => { location.hash = hash }
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`

// ---------- saving ----------
let askedToPersist = false
async function save(kind, items, counts = true) {
  items = [items].flat()
  for (const i of items) { const at = S[kind].findIndex(x => x.id === i.id); at < 0 ? S[kind].push(i) : S[kind][at] = i }
  try {
    await db.put(kind, items)
    if (counts) { S.changes += items.length; await db.set('changes', S.changes) }
    if (counts && !askedToPersist) { askedToPersist = true; navigator.storage?.persist?.().catch(() => {}) }
    return true
  } catch (e) { console.error(e); toast('This could not be saved. Your phone may be low on space.'); return false }
}
const savePrefs = () => db.set('prefs', S.prefs)
async function remove(kind, item, message) {
  const at = S[kind].indexOf(item); S[kind].splice(at, 1)
  await db.del(kind, item.id)
  toast(message, 'Undo', async () => { await save(kind, item); render() })
}

let toastTimer
function toast(text, action, fn) {
  clearTimeout(toastTimer)
  toastBox.innerHTML = `<div><span>${esc(text)}</span>${action ? `<button>${esc(action)}</button>` : ''}</div>`
  if (action) $('button', toastBox).onclick = () => { toastBox.innerHTML = ''; fn() }
  toastTimer = setTimeout(() => { toastBox.innerHTML = '' }, action ? 9000 : 4000)
}

function openSheet(title, html, wire) {
  stopScroll()
  sheet.innerHTML = `<div class="head"><h2 id="sheet-title">${esc(title)}</h2><button class="icon" data-close aria-label="Close">${icon('close')}</button></div>${html}`
  $('[data-close]', sheet).onclick = () => sheet.close()
  wire?.(sheet)
  if (!sheet.open) sheet.showModal()
}
sheet.addEventListener('click', e => { if (e.target === sheet) sheet.close() })

// ---------- files ----------
const safeName = s => s.replace(/[\\/:*?"<>|\n]+/g, ' ').trim().slice(0, 80) || 'GuitarChords'
/** Offers a file through the share sheet, or downloads it. Resolves false if the Player cancelled. */
async function giveFile(name, ext, body) {
  const make = x => new File([body], `${safeName(name)}.${x}`, {type: x === 'json' ? 'application/json' : 'text/plain'})
  for (const file of [make(ext), make('txt')]) {
    if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({files: [file]})) {
      try { await navigator.share({files: [file]}); return true } catch (e) { if (e.name === 'AbortError') return false }
    }
  }
  const a = document.createElement('a'), url = URL.createObjectURL(make(ext))
  a.href = url; a.download = make(ext).name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60000)
  return true
}
async function backUp() {
  if (!await giveFile(`GuitarChords backup ${new Date().toLocaleDateString('sv')}`, 'json', makeBackup(S.songs, S.sets))) return
  S.changes = 0; S.backedUp = Date.now()
  await db.set('changes', 0); await db.set('backedUp', S.backedUp)
  render(); toast('Backup made. Keep the file somewhere off this phone.')
}
function blank(over) {
  const now = Date.now()
  return {id: uid(), title: '', artist: '', key: '', capo: 0, body: '', shift: 0, speed: 3, fav: false, starter: false, created: now, updated: now, played: 0, ...over}
}
picker.onchange = async () => {
  const files = [...picker.files]; picker.value = ''
  const total = {added: 0, updated: 0, same: 0}, bad = []
  let last
  for (const f of files) {
    try {
      const text = await f.text()
      const incoming = /^\s*\{\s*"/.test(text) ? readBackup(text)
        : {sets: [], songs: splitSongs(text).map(t => readSong(t, f.name)).filter(s => s.body.trim()).map(s => blank({...s, title: s.title || 'Untitled'}))}
      if (!incoming.songs.length && !incoming.sets.length) throw new Error('empty')
      const {changed, count} = merge(S, incoming)
      if (changed.songs.length && !await save('songs', changed.songs)) return
      if (changed.sets.length) await save('sets', changed.sets)
      for (const k in total) total[k] += count[k]
      if (incoming.songs.length === 1 && changed.songs.length === 1) last = changed.songs[0].id
    } catch (e) { console.warn(e); bad.push(f.name) }
  }
  const parts = [total.added && `${plural(total.added, 'song')} added`, total.updated && `${plural(total.updated, 'song')} updated`, total.same && `${total.same} already here`].filter(Boolean)
  if (bad.length) parts.push(`could not read ${bad.join(', ')}`)
  if (files.length === 1 && last) go(`#/song/${last}`); else if (location.hash === '#/add') go('#/'); else render()
  if (parts.length) { const t = parts.join(', '); toast(t[0].toUpperCase() + t.slice(1) + '.') }
}

// ---------- lists ----------
const TABS = [['#/', 'songs', 'Songs'], ['#/sets', 'sets', 'Setlists'], ['#/settings', 'gear', 'Settings']]
const tabs = here => `<nav class="tabs" aria-label="Main"><div>${TABS.map(([h, i, t]) => `<a href="${h}" ${h === here ? 'aria-current="page"' : ''}>${icon(i)}${t}</a>`).join('')}</div></nav>`

function versionNames() {
  const groups = new Map()
  for (const s of S.songs) { const k = sameSongKey(s); groups.has(k) ? groups.get(k).push(s) : groups.set(k, [s]) }
  const out = new Map()
  for (const g of groups.values()) if (g.length > 1) g.sort((a, b) => a.created - b.created).forEach((s, i) => out.set(s.id, `Version ${i + 1} of ${g.length}`))
  return out
}
const by = (a, b) => (a || '\uffff').localeCompare(b || '\uffff', undefined, {sensitivity: 'base', numeric: true})
function visibleSongs() {
  let list = S.songs
  if (S.filter === 'fav') list = list.filter(s => s.fav)
  if (S.filter === 'recent') list = list.filter(s => s.played).sort((a, b) => b.played - a.played)
  else list = [...list].sort((a, b) => S.prefs.sort === 'artist' ? by(a.artist, b.artist) || by(a.title, b.title) : by(a.title, b.title))
  return search(list, S.query)
}
function songRows() {
  const list = visibleSongs(), v = versionNames()
  if (list.length) return `<ul class="list">${list.map(s => {
    const about = [s.artist, v.get(s.id)].filter(Boolean).join(', ')
    return `<li><a class="song" href="#/song/${s.id}"><b>${esc(s.title)}</b>${about ? `<small>${esc(about)}</small>` : ''}</a>
    <button class="icon fav" data-fav="${s.id}" aria-pressed="${s.fav}" aria-label="Favourite ${esc(s.title)}">${icon('heart')}</button></li>`
  }).join('')}</ul>`
  if (S.query.trim()) return `<div class="empty"><h2>Not in your songbook</h2><p>Look the song up, copy its chords and words, then paste them here.</p>
    <div class="row-btns"><a class="btn" href="#/add">Add a song</a><a class="btn quiet" target="_blank" rel="noopener noreferrer" href="https://www.ultimate-guitar.com/search.php?search_type=title&value=${encodeURIComponent(S.query.trim())}">Look on Ultimate Guitar</a></div></div>`
  if (S.filter === 'fav') return '<div class="empty"><h2>No favourites yet</h2><p>Tap the heart beside a song to keep it here.</p></div>'
  if (S.filter === 'recent') return '<div class="empty"><h2>Nothing played yet</h2><p>Songs you open appear here, latest first.</p></div>'
  return '<div class="empty"><h2>Your songbook is empty</h2><p>Paste a song, or open a file from your phone.</p><a class="btn" href="#/add">Add a song</a></div>'
}
function backupNote() {
  const own = S.songs.filter(s => !s.starter).length
  if (own < 3 || S.changes < 10 || S.noteHidden) return ''
  return `<div class="note"><p><strong>${S.backedUp ? 'Time for a new backup.' : 'Your songs are only on this phone.'}</strong> A backup file lets you get them back.</p><button class="btn quiet" data-do="backup">Make a backup</button> <button class="btn quiet" data-do="hide-note">Later</button></div>`
}
function songsPage() {
  const f = (id, t) => `<button data-filter="${id}" aria-pressed="${S.filter === id}">${t}</button>`
  app.innerHTML = `<main class="page"><div class="head"><h1>Songs</h1><a class="btn" href="#/add">${icon('plus')}Add</a></div>
    ${!isInstalled() && isApple() && !S.tipHidden ? `<div class="note"><p><strong>Put GuitarChords on your Home Screen</strong> before adding songs. In Safari, tap Share, then Add to Home Screen. Songs added here in Safari stay in Safari.</p><button class="btn quiet" data-do="hide-tip">Got it</button></div>` : ''}${backupNote()}
    <div class="search"><input type="search" id="q" placeholder="Title, artist or a line you remember" aria-label="Search songs" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search" value="${esc(S.query)}"></div>
    <div class="filters" role="group" aria-label="Show">${f('all', 'All')}${f('fav', 'Favourites')}${f('recent', 'Recent')}</div><div id="rows">${songRows()}</div></main>${tabs('#/')}`
  $('#q').oninput = e => { S.query = e.target.value; $('#rows').innerHTML = songRows() }
}

// ---------- add and edit ----------
function editPage(id) {
  const old = id && song(id)
  if (id && !old) return go('#/')
  const s = old || blank(), leave = old ? `#/song/${id}` : '#/'
  app.innerHTML = `<main class="page"><div class="head"><a class="icon" href="${leave}" aria-label="Back">${icon('back')}</a><button class="btn" id="save">Save song</button></div>
    <h1>${old ? 'Edit song' : 'Add a song'}</h1><p class="soft">Paste chords above the words, or put chords in [brackets] inside the words.</p>
    ${old ? '' : '<div class="row-btns"><button class="btn quiet" id="paste">Paste</button><button class="btn quiet" data-do="open-file">Open a file</button></div>'}
    <label class="field">Song<textarea id="body" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="G            C\nWords go under the chords">${esc(s.body)}</textarea></label>
    <label class="field">Title<input id="title" value="${esc(s.title)}" autocomplete="off"></label>
    <label class="field">Artist<input id="artist" value="${esc(s.artist)}" autocomplete="off"></label>
    <div class="pair"><label class="field">Key of the chords<input id="key" value="${esc(s.key)}" autocomplete="off" autocapitalize="characters" placeholder="Such as G or Em"></label>
    <label class="field">Capo<select id="capo">${Array.from({length: 12}, (_, i) => `<option value="${i}" ${i === s.capo ? 'selected' : ''}>${i ? 'Fret ' + i : 'None'}</option>`).join('')}</select></label></div>
    <section class="group"><h2>How it will look</h2><div class="sheet" id="preview" style="padding:14px 18px;margin:0 -18px"></div></section></main>`
  const box = $('#body'), dirty = () => box.value !== s.body || $('#title').value !== s.title || $('#artist').value !== s.artist
  const preview = () => { const r = readSong(box.value); $('#preview').innerHTML = r.body.trim() ? renderBody(r.body, x => x, false) : '<p class="soft">The song appears here as you type.</p>'; return r }
  const fill = () => { const r = preview(); for (const k of ['title', 'artist', 'key']) if (r[k] && !$('#' + k).value) $('#' + k).value = r[k]; if (r.capo && $('#capo').value === '0') $('#capo').value = r.capo }
  let timer; box.oninput = () => { clearTimeout(timer); timer = setTimeout(fill, 250) }
  preview()
  guard = () => !dirty() || confirm('Leave without saving this song?')
  if ($('#paste')) $('#paste').onclick = async () => {
    try { const t = await navigator.clipboard.readText(); if (!t.trim()) return toast('There is no text to paste. Copy a song first.'); box.value = t; fill() }
    catch { box.focus(); toast('Press and hold in the Song box, then choose Paste.') }
  }
  $('#save').onclick = async () => {
    const r = readSong(box.value), key = $('#key').value.trim()
    if (!r.body.trim()) { box.focus(); return toast('Add the words or chords first.') }
    const title = $('#title').value.trim() || r.title
    if (!title) { $('#title').focus(); return toast('Give the song a title.') }
    if (key && !parseKey(key)) { $('#key').focus(); return toast('Write the key like G, Bb or Em.') }
    const next = {...s, title, artist: $('#artist').value.trim() || r.artist, key: parseKey(key)?.name || r.key, capo: +$('#capo').value, body: r.body, starter: false, updated: Date.now()}
    const done = async (item, text) => { if (await save('songs', item)) { guard = null; if (location.hash === `#/song/${item.id}`) render(); else location.replace(`#/song/${item.id}`); toast(text) } }
    if (old) return done(next, 'Song saved.')
    const twins = S.songs.filter(x => sameSongKey(x) === sameSongKey(next)), same = twins.find(x => sameText(x, next))
    if (same) { guard = null; location.replace(`#/song/${same.id}`); return toast('You already have this version.') }
    if (!twins.length) return done(next, 'Song added.')
    openSheet('You already have this song', `<p>${esc(title)} is in your songbook with different words or chords.</p><div class="row-btns"><button class="btn" id="both">Keep both versions</button><button class="btn risk" id="swap">Replace ${twins.length > 1 ? 'the latest' : 'the old one'}</button></div>`, d => {
      $('#both', d).onclick = () => { d.close(); done(next, 'Added as another version.') }
      $('#swap', d).onclick = () => { d.close(); const t = twins.sort((a, b) => b.created - a.created)[0]; done({...t, title: next.title, artist: next.artist, key: next.key, capo: next.capo, body: next.body, shift: 0, starter: false, updated: Date.now()}, 'Song replaced.') }
    })
  }
}

// ---------- song ----------
function renderBody(body, tr, tappable = true) {
  const chord = c => { if (!c) return '<span class="c none"></span>'; const t = c[0] === '*' ? c.slice(1) : tr(c); return tappable && c[0] !== '*' ? `<button class="c" data-chord="${esc(t)}">${esc(t)}</button>` : `<span class="c">${esc(t)}</span>` }
  return parseBody(body).map(b => {
    if (b.type === 'blank') return '<div class="gap"></div>'
    if (b.type === 'section') return `<h3>${esc(b.text)}</h3>`
    if (b.type === 'tab') return `<pre tabindex="0">${esc(b.text)}</pre>`
    return `<div class="l${b.chorus ? ' chorus' : ''}${b.chordsOnly ? ' solo' : ''}">${b.words.map(w => `<span class="w">${w.map(p => `<span>${b.hasChords ? chord(p.chord) : ''}<i>${esc(p.text)}</i></span>`).join('')}</span>`).join('')}</div>`
  }).join('')
}

let scroller = 0, lock = null, wantLock = false
async function keepAwake(on) {
  wantLock = on
  try { if (on && !lock) { const l = await navigator.wakeLock?.request('screen'); if (!wantLock) return l?.release(); lock = l || null; l?.addEventListener('release', () => { lock = null }) } else if (!on) { await lock?.release(); lock = null } } catch { lock = null }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) stopScroll(); else if (wantLock) keepAwake(true) })
function stopScroll() { cancelAnimationFrame(scroller); scroller = 0; document.body.classList.remove('playing') }
function startScroll(s) {
  let pos = scrollY, last = performance.now()
  document.body.classList.add('playing'); keepAwake(true)
  const tick = now => {
    const dt = Math.min(100, now - last); last = now
    if (Math.abs(scrollY - pos) > 3) pos = scrollY // the Player moved the page
    pos += (4 + s.speed * s.speed * 0.9 + s.speed * 4) * dt / 1000
    scrollTo(0, pos)
    if (scrollY + innerHeight >= document.documentElement.scrollHeight - 2) return stopScroll()
    scroller = requestAnimationFrame(tick)
  }
  scroller = requestAnimationFrame(tick)
}

function songPage(id, setId) {
  const s = song(id)
  if (!s) return go('#/')
  const set = setId && setlist(setId), ids = set ? set.songs.filter(song) : [], at = ids.indexOf(id)
  const key = keyOf(s), names = Array.from({length: 12}, (_, i) => shiftKey(key, i, S.prefs.spelling).name)
  const link = i => ids[i] ? `#/song/${ids[i]}/${setId}` : ''
  app.innerHTML = `<header class="songtop"><a class="icon" href="${set ? `#/set/${setId}` : '#/'}" aria-label="Back">${icon('back')}</a><div><h1>${esc(s.title)}</h1><small id="sub"></small></div>
    <button class="icon fav" data-fav="${id}" aria-pressed="${s.fav}" aria-label="Favourite">${icon('heart')}</button><button class="icon" id="menu" aria-label="Song options">${icon('more')}</button></header>
    <main class="sheet" id="lyrics"></main>
    <div class="dock"><div class="neck${key.minor ? ' minor' : ''}" id="neck">${names.map((n, i) => `<span data-f="${i}"><b>${esc(n)}</b></span>`).join('')}<input type="range" min="0" max="11" value="${s.shift}" aria-label="Key"></div>
    <div class="bar">${at >= 0 ? `<button class="icon" id="prev" aria-label="Previous song" ${link(at - 1) ? '' : 'disabled'}>${icon('prev')}</button>` : ''}
      <span class="step" role="group" aria-label="Scroll speed"><button class="icon" data-speed="-1" aria-label="Slower">${icon('minus')}</button><output id="speed">${s.speed}</output><button class="icon" data-speed="1" aria-label="Faster">${icon('plus')}</button></span>
      <button class="btn" id="play">${icon('play')}Scroll</button>${at >= 0 ? `<button class="icon" id="next" aria-label="Next song" ${link(at + 1) ? '' : 'disabled'}>${icon('next')}</button>` : ''}</div></div>`
  const neck = $('#neck'), range = $('input', neck), lyrics = $('#lyrics')
  const draw = () => {
    lyrics.innerHTML = renderBody(s.body, c => transposeChord(c, s.shift, key, S.prefs.spelling))
    neck.querySelectorAll('span').forEach((e, i) => e.classList.toggle('on', i === s.shift))
    range.value = s.shift; range.setAttribute('aria-valuetext', `${names[s.shift]}, ${s.shift ? plural(s.shift, 'semitone') + ' up' : 'original key'}`)
    $('#sub').textContent = [set && `${at + 1} of ${ids.length} in ${set.name}`, s.artist, s.capo && `Capo ${s.capo}, sounds in ${shiftKey(parseKey(names[s.shift]), s.capo).name}`].filter(Boolean).join('. ')
  }
  draw()
  let saveTimer
  const keep = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => { if (song(id) === s) save('songs', s, false) }, 400) }
  const shift = n => { if (n === s.shift) return; s.shift = n; draw(); keep() }
  const fromTouch = e => { const r = neck.getBoundingClientRect(); shift(Math.max(0, Math.min(11, Math.floor((e.clientX - r.left) / r.width * 12)))) }
  neck.onpointerdown = e => { neck.setPointerCapture(e.pointerId); fromTouch(e) }
  neck.onpointermove = e => { if (neck.hasPointerCapture(e.pointerId)) fromTouch(e) }
  range.oninput = () => shift(+range.value)
  app.querySelectorAll('[data-speed]').forEach(b => { b.onclick = () => { s.speed = Math.max(1, Math.min(10, s.speed + +b.dataset.speed)); $('#speed').textContent = s.speed; keep() } })
  $('#play').onclick = e => { e.stopPropagation(); if (document.documentElement.scrollHeight <= innerHeight + 2) return toast('The whole song fits on the screen.'); startScroll(s); if (!S.hinted) { S.hinted = true; toast('Tap the words to stop.') } }
  lyrics.onclick = e => { const c = e.target.closest('[data-chord]'); if (c) chordSheet(c.dataset.chord); else stopScroll() }
  if (at >= 0) { $('#prev').onclick = () => location.replace(link(at - 1)); $('#next').onclick = () => location.replace(link(at + 1)) }
  $('#menu').onclick = () => openSheet(s.title, `<div class="setting"><span>Text size</span><span class="step"><button class="icon" data-size="-2" aria-label="Smaller text">${icon('minus')}</button><output>${S.prefs.size}</output><button class="icon" data-size="2" aria-label="Larger text">${icon('plus')}</button></span></div>
    <div class="menu"><button id="m-chords">Chords in this song</button><button id="m-set">Add to a setlist</button><button id="m-edit">Edit song</button><button id="m-share">Share song</button><button id="m-del">Delete song</button></div>`, d => {
    d.querySelectorAll('[data-size]').forEach(b => { b.onclick = () => { S.prefs.size = Math.max(12, Math.min(36, S.prefs.size + +b.dataset.size)); $('output', d).textContent = S.prefs.size; applyPrefs(); savePrefs() } })
    $('#m-chords', d).onclick = () => chordSheet(...new Set(chordsIn(s.body).map(c => transposeChord(c, s.shift, key, S.prefs.spelling))))
    $('#m-set', d).onclick = () => pickSet(s)
    $('#m-edit', d).onclick = () => { d.close(); go(`#/edit/${id}`) }
    $('#m-share', d).onclick = async () => { d.close(); await giveFile([s.artist, s.title].filter(Boolean).join(' - '), 'cho', writeSong(s)) }
    $('#m-del', d).onclick = async () => { d.close(); clearTimeout(saveTimer); await remove('songs', s, `${s.title} deleted.`); go('#/') }
  })
  keepAwake(true)
  s.played = Date.now(); keep()
}

let shapesDb
async function chordSheet(...names) {
  try { shapesDb ||= await (await fetch('data/fingerings.json')).json() } catch { return toast('The chord shapes could not be opened.') }
  if (!names.length) return toast('This song has no chords.')
  const one = names.length === 1
  openSheet(one ? names[0] : 'Chords in this song', one ? shapeRow(names[0], 3) : `<div class="shapes" style="flex-wrap:wrap">${names.map(n => shapeRow(n, 1, true)).join('')}</div>`)
}
function shapeRow(name, max, inline) {
  const f = fingerings(name, shapesDb)
  if (!f) return inline ? `<figure><h3>${esc(name)}</h3><p class="soft">No shape found</p></figure>` : '<p>There is no shape for this chord yet.</p>'
  const figs = f.shapes.slice(0, max).map(x => `<figure>${inline ? `<h3>${esc(name)}</h3>` : ''}${diagram(name, x)}</figure>`).join('')
  const note = f.exactBass ? '' : `<p class="soft">${esc(name.split('/')[0])} without the ${esc(name.split('/').pop())} in the bass.</p>`
  return inline ? figs : `<div class="shapes">${figs}</div>${note}`
}
function diagram(name, [base, frets, barres]) {
  const x = i => 24 + i * 18, y = f => 26 + f * 22, rows = Math.max(4, ...frets)
  const said = frets.map(f => f < 0 ? 'muted' : f === 0 ? 'open' : `fret ${f + base - 1}`).join(', ')
  return `<svg viewBox="0 0 132 ${y(rows) + 10}" role="img" aria-label="${esc(name)}, low to high: ${said}"><g stroke="currentColor" stroke-width="1.500">${Array.from({length: rows + 1}, (_, i) => `<path d="M24 ${y(i)}H114" ${i === 0 && base === 1 ? 'stroke-width="5"' : ''}/>`).join('')}${[0, 1, 2, 3, 4, 5].map(i => `<path d="M${x(i)} 26V${y(rows)}"/>`).join('')}</g>
    ${base > 1 ? `<text x="4" y="${y(1) - 6}" font-size="13" fill="currentColor">${base}</text>` : ''}
    ${barres.map(b => { const on = frets.map((f, i) => f === b ? i : -1).filter(i => i >= 0); return `<path d="M${x(on[0])} ${y(b) - 11}H${x(on.at(-1))}" stroke="var(--chord)" stroke-width="13" stroke-linecap="round"/>` }).join('')}
    ${frets.map((f, i) => f > 0 ? `<circle cx="${x(i)}" cy="${y(f) - 11}" r="7.500" fill="var(--chord)"/>` : f === 0 ? `<circle cx="${x(i)}" cy="14" r="4.500" fill="none" stroke="currentColor" stroke-width="1.500"/>` : `<path d="M${x(i) - 4} 10l8 8m0-8l-8 8" stroke="currentColor" stroke-width="1.500"/>`).join('')}</svg>`
}

// ---------- setlists ----------
function setsPage() {
  const list = [...S.sets].sort((a, b) => b.updated - a.updated)
  app.innerHTML = `<main class="page"><div class="head"><h1>Setlists</h1><button class="btn" data-do="new-set">${icon('plus')}New</button></div>${list.length
    ? `<ul class="list">${list.map(x => `<li><a class="song" href="#/set/${x.id}"><b>${esc(x.name)}</b><small>${plural(x.songs.filter(song).length, 'song')}</small></a></li>`).join('')}</ul>`
    : '<div class="empty"><h2>Plan what you will play</h2><p>A setlist puts songs in order, so the next one is a tap away.</p></div>'}</main>${tabs('#/sets')}`
}
function nameSet(title, value, done) {
  openSheet(title, `<label class="field">Name<input id="set-name" value="${esc(value)}" autocomplete="off" enterkeyhint="done"></label><button class="btn" id="set-ok">Save</button>`, d => {
    const ok = () => { const n = $('#set-name', d).value.trim(); if (!n) return $('#set-name', d).focus(); d.close(); done(n) }
    $('#set-ok', d).onclick = ok; $('#set-name', d).onkeydown = e => { if (e.key === 'Enter') ok() }
  })
  $('#set-name').focus()
}
const newSet = songs => nameSet('New setlist', '', async name => { const x = {id: uid(), name, songs, updated: Date.now()}; if (await save('sets', x)) go(`#/set/${x.id}`) })
function pickSet(s) {
  if (!S.sets.length) return newSet([s.id])
  openSheet('Add to a setlist', `<div class="menu">${S.sets.map(x => `<button data-id="${x.id}">${esc(x.name)}</button>`).join('')}<button id="fresh">${icon('plus')}New setlist</button></div>`, d => {
    d.querySelectorAll('[data-id]').forEach(b => { b.onclick = async () => { const x = setlist(b.dataset.id); d.close(); if (x.songs.includes(s.id)) return toast(`Already in ${x.name}.`); x.songs.push(s.id); x.updated = Date.now(); if (await save('sets', x)) toast(`Added to ${x.name}.`) } })
    $('#fresh', d).onclick = () => newSet([s.id])
  })
}
function setPage(id) {
  const x = setlist(id)
  if (!x) return go('#/sets')
  const list = x.songs.map(song).filter(Boolean)
  app.innerHTML = `<main class="page"><div class="head"><a class="icon" href="#/sets" aria-label="Back">${icon('back')}</a><button class="icon" id="set-menu" aria-label="Setlist options">${icon('more')}</button></div><h1>${esc(x.name)}</h1>
    <div class="row-btns">${list.length ? `<a class="btn" href="#/song/${list[0].id}/${id}">Start playing</a>` : ''}<button class="btn quiet" id="choose">Choose songs</button></div>
    ${list.length ? `<ol class="list">${list.map((s, i) => `<li><a class="song" href="#/song/${s.id}/${id}"><b>${esc(s.title)}</b><small>${esc(s.artist)}</small></a>
      <button class="icon" data-move="${i},-1" aria-label="Move ${esc(s.title)} up" ${i ? '' : 'disabled hidden'}>${icon('up')}</button><button class="icon" data-move="${i},1" aria-label="Move ${esc(s.title)} down" ${i < list.length - 1 ? '' : 'disabled hidden'}>${icon('down')}</button></li>`).join('')}</ol>` : '<p>No songs yet. Choose some from your songbook.</p>'}</main>${tabs('#/sets')}`
  const update = async ids => { x.songs = ids; x.updated = Date.now(); await save('sets', x); setPage(id) }
  app.querySelectorAll('[data-move]').forEach(b => { b.onclick = () => { const [i, d] = b.dataset.move.split(',').map(Number), ids = list.map(s => s.id); [ids[i], ids[i + d]] = [ids[i + d], ids[i]]; update(ids) } })
  $('#choose').onclick = () => openSheet('Choose songs', `<div class="menu">${[...S.songs].sort((a, b) => by(a.title, b.title)).map(s => `<label><input type="checkbox" value="${s.id}" ${x.songs.includes(s.id) ? 'checked' : ''}>${esc(s.title)}</label>`).join('')}</div><div class="row-btns"><button class="btn" id="done">Save setlist</button></div>`, d => {
    $('#done', d).onclick = () => { const on = [...d.querySelectorAll('input:checked')].map(i => i.value); d.close(); update([...x.songs.filter(i => on.includes(i)), ...on.filter(i => !x.songs.includes(i))]) }
  })
  $('#set-menu').onclick = () => openSheet(x.name, '<div class="menu"><button id="s-share">Share setlist and its songs</button><button id="s-name">Rename</button><button id="s-del">Delete setlist</button></div>', d => {
    $('#s-share', d).onclick = async () => { d.close(); await giveFile(x.name, 'json', makeBackup(list, [x])) }
    $('#s-name', d).onclick = () => nameSet('Rename setlist', x.name, async n => { x.name = n; x.updated = Date.now(); await save('sets', x); setPage(id) })
    $('#s-del', d).onclick = async () => { d.close(); await remove('sets', x, `${x.name} deleted. Its songs are still in your songbook.`); go('#/sets') }
  })
}

// ---------- settings ----------
function settingsPage() {
  const pick = (k, opts) => `<select data-pref="${k}">${opts.map(([v, t]) => `<option value="${v}" ${String(S.prefs[k]) === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`
  app.innerHTML = `<main class="page"><div class="head"><h1>Settings</h1></div>
    <section class="group"><h2>Backup</h2><p>${S.backedUp ? `Last backup: ${esc(new Date(S.backedUp).toLocaleDateString(undefined, {dateStyle: 'long'}))}.` : 'No backup yet.'} Your songs are stored on this device only. Use a backup file to keep them safe or move to another phone.</p>
      <div class="row-btns"><button class="btn" data-do="backup">Make a backup</button><button class="btn quiet" data-do="open-file">Open a backup or song</button></div><p class="soft">Opening a backup adds to your songbook. It never removes songs.</p></section>
    <section class="group"><h2>Reading</h2><label class="setting">Colours${pick('theme', [['auto', 'Same as phone'], ['light', 'Light'], ['dark', 'Dark']])}</label>
      <label class="setting">Text size${pick('size', [14, 16, 18, 20, 22, 24, 28, 32].concat([14, 16, 18, 20, 22, 24, 28, 32].includes(S.prefs.size) ? [] : [S.prefs.size]).sort((a, b) => a - b).map(n => [String(n), String(n)]))}</label>
      <label class="setting">Sharps and flats${pick('spelling', [['auto', 'Fit the key'], ['sharp', 'Always sharps'], ['flat', 'Always flats']])}</label>
      <label class="setting">Order songs by${pick('sort', [['title', 'Title'], ['artist', 'Artist']])}</label></section>
    <section class="group"><h2>About</h2><p>The songs that come with GuitarChords are in the public domain in the EU and US. Chord shapes come from chords-db by David Rubert (<a href="data/fingerings-LICENSE.txt">MIT licence</a>).</p></section></main>${tabs('#/settings')}`
  app.querySelectorAll('[data-pref]').forEach(e => { e.onchange = () => { S.prefs[e.dataset.pref] = e.dataset.pref === 'size' ? +e.value : e.value; applyPrefs(); savePrefs() } })
}
function applyPrefs() {
  const r = document.documentElement
  r.style.setProperty('--size', S.prefs.size + 'px')
  if (S.prefs.theme === 'auto') delete r.dataset.theme; else r.dataset.theme = S.prefs.theme
}
const isInstalled = () => navigator.standalone === true || matchMedia('(display-mode:standalone)').matches
const isApple = () => /iPhone|iPad/.test(navigator.userAgent)

// ---------- routes ----------
let guard = null, here = null
function render() {
  const [, page = '', a, b] = location.hash.split('/')
  stopScroll(); if (page !== 'song') keepAwake(false)
  if (sheet.open) sheet.close()
  ;({song: () => songPage(a, b), add: () => editPage(), edit: () => editPage(a), sets: setsPage, set: () => setPage(a), settings: settingsPage}[page] || songsPage)()
}
addEventListener('hashchange', () => {
  if (guard && !guard()) { const f = guard; guard = null; history.replaceState(null, '', here); guard = f; return }
  guard = null
  S.scroll[here] = lastY; here = location.hash; render()
  scrollTo(0, /^#?\/?$/.test(here) || here.startsWith('#/set/') ? S.scroll[here] || 0 : 0)
})
let lastY = 0
addEventListener('scroll', () => { lastY = scrollY }, {passive: true})
document.addEventListener('click', async e => {
  const fav = e.target.closest('[data-fav]'), f = e.target.closest('[data-filter]'), act = e.target.closest('[data-do]')?.dataset.do
  if (fav) { const s = song(fav.dataset.fav); s.fav = !s.fav; fav.setAttribute('aria-pressed', s.fav); save('songs', s, false) }
  if (f) { S.filter = f.dataset.filter; document.querySelectorAll('[data-filter]').forEach(x => x.setAttribute('aria-pressed', x === f)); $('#rows').innerHTML = songRows() }
  if (act === 'backup') backUp()
  if (act === 'open-file') picker.click()
  if (act === 'new-set') newSet([])
  if (act === 'hide-note') { S.noteHidden = true; songsPage() }
  if (act === 'hide-tip') { S.tipHidden = true; songsPage() }
})

async function start() {
  try {
    const [songs, sets, prefs, changes, backedUp, seeded] = await Promise.all([db.all('songs'), db.all('sets'), db.get('prefs'), db.get('changes'), db.get('backedUp'), db.get('seeded')])
    Object.assign(S, {songs, sets, prefs: {...S.prefs, ...prefs}, changes: changes || 0, backedUp})
    if (!seeded) {
      await save('songs', STARTER.filter(x => !song(x.id)).map(x => { const {id, text} = x; return blank({...readSong(text), id, starter: true, created: 0, updated: 0}) }), false)
      await db.set('seeded', 1)
    }
  } catch (e) {
    console.error(e)
    app.innerHTML = '<main class="page"><h1>Your songbook could not be opened</h1><p>GuitarChords cannot store songs here. If you are in a private window, open it in a normal one, then try again.</p></main>'
    return
  }
  applyPrefs(); here = location.hash; render()
  if ('serviceWorker' in navigator) {
    const had = !!navigator.serviceWorker.controller
    const offer = w => toast('A new version is ready.', 'Update', () => { navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), {once: true}); w.postMessage('update') })
    navigator.serviceWorker.register('sw.js').then(r => {
      if (r.waiting && had) offer(r.waiting)
      r.addEventListener('updatefound', () => { const w = r.installing; w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w) }) })
    }).catch(e => console.warn('Offline use is not available here.', e))
  }
}
start()
