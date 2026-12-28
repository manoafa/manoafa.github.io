// Song text: ChordPro in, ChordPro out, plus importing chords written above lyrics.
import {parseChord, parseKey, isMinor} from './chords.js'

const DIRECTIVE = /^\s*\{\s*([a-z_]+)\s*(?::\s*|\s+)?(.*?)\s*\}\s*$/i
const SECTION = /^\s*\[?\s*((?:pre-?|post-?)?(?:intro|verse|chorus|bridge|outro|solo|interlude|instrumental|refrain|hook|coda|ending|break|couplet|pont|strophe)\b[^\]|]{0,24}?)\s*[\]:]?\s*:?\s*$/i
const TAB = /^\s*[eEBbGDAd]\s*[|:].*--|^\s*[eEBbGDAd]?\s*\|?[-\dhpbrx~/\\|()\s]*-{3,}[-\dhpbrx~/\\|()\s]*\|?\s*$/
const FILLER = /^(\||\|\||\|:|:\||-|–|\/|%|\.|x\d+|\d+x|\(x?\d+x?\)|n\.?c\.?|\*+)$/i
const META = {t: 'title', title: 'title', st: 'artist', subtitle: 'artist', artist: 'artist', key: 'key', capo: 'capo'}

const tokens = line => [...line.matchAll(/\S+/g)].map(m => ({text: m[0], at: m.index}))
const bare = t => t.replace(/^[(|]+(?=[A-H])/, '').replace(/[|,]+$/, '').replace(/^([^(]*)\)$/, '$1')

export function isChordLine(line) {
  const all = tokens(line)
  const chords = all.filter(t => parseChord(bare(t.text)))
  return chords.length > 0 && all.every(t => parseChord(bare(t.text)) || FILLER.test(t.text))
}

const expandTabs = s => { let out = ''; for (const ch of s) out += ch === '\t' ? ' '.repeat(8 - out.length % 8) : ch; return out }

function placeChords(chordLine, lyric) {
  let out = '', from = 0
  for (const t of tokens(chordLine)) {
    if (FILLER.test(t.text) && !parseChord(bare(t.text))) continue
    if (t.at > lyric.length) lyric = lyric.padEnd(t.at)
    out += lyric.slice(from, t.at) + '[' + bare(t.text) + ']'
    from = t.at
  }
  return (out + lyric.slice(from)).trimEnd()
}

const chordsOnly = line => tokens(line).map(t => parseChord(bare(t.text)) ? '[' + bare(t.text) + ']' : t.text).join(' ')

/** Turns chords written above lyrics into inline [chords]. ChordPro text passes through. */
export function toInline(text) {
  const lines = text.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').split('\n').map(l => expandTabs(l).trimEnd())
  const out = []
  let inTab = false
  const closeTab = () => { if (inTab) { out.push('{eot}'); inTab = false } }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i], d = DIRECTIVE.exec(line)
    if (d) {
      const name = d[1].toLowerCase()
      if (/^(sot|start_of_tab)$/.test(name)) { // keep tab blocks exactly as written
        closeTab(); out.push(line)
        while (++i < lines.length) { out.push(lines[i]); if (/^\s*\{\s*(eot|end_of_tab)/i.test(lines[i])) break }
        continue
      }
      closeTab(); out.push(line); continue
    }
    if (TAB.test(line)) { if (!inTab) { out.push('{sot}'); inTab = true } out.push(line); continue }
    closeTab()
    const s = SECTION.exec(line)
    if (s) { out.push(`{c: ${s[1].trim()}}`); continue }
    if (isChordLine(line)) {
      const next = lines[i + 1] ?? ''
      const lyric = next.trim() && !isChordLine(next) && !SECTION.test(next) && !DIRECTIVE.test(next) && !TAB.test(next) && !/\[[A-H][^\]]*\]/.test(next)
      if (lyric) { out.push(placeChords(line, next)); i++ } else out.push(chordsOnly(line))
      continue
    }
    out.push(line)
  }
  closeTab()
  return out.join('\n')
}

// German and Slavic naming: H is B natural, and B then means B flat.
function fixH(body) {
  const names = [...body.matchAll(/\[([^\]]+)\]/g)].map(m => m[1])
  if (!names.some(n => parseChord(n) && /(^|\/)H/.test(n))) return body
  const swap = s => s.replace(/(^|\/)([BH])(?![b#])/g, (_, p, l) => p + (l === 'H' ? 'B' : 'Bb')).replace(/(^|\/)H/g, '$1B')
  return body.replace(/\[([^\]]+)\]/g, (all, n) => parseChord(n) ? `[${swap(n)}]` : all)
}

/** Reads pasted text or a song file into {title, artist, key, capo, body}. */
export function readSong(text, fileName = '') {
  const song = {title: '', artist: '', key: '', capo: 0, body: ''}
  const kept = []
  let seenBody = false
  for (const line of toInline(text.replace(/^\ufeff/, '')).split('\n')) {
    const d = DIRECTIVE.exec(line), field = d && META[d[1].toLowerCase()]
    if (field) {
      if (field === 'capo') song.capo = Math.min(11, parseInt(d[2]) || 0)
      else if (!song[field]) song[field] = d[2]
      continue
    }
    if (!seenBody && !d) {
      let m
      if ((m = /^\s*(.{1,80}?)\s+chords\s+(?:by|-)\s+(.{1,80})$/i.exec(line))) { song.title ||= m[1]; song.artist ||= m[2].trim(); continue }
      if ((m = /^\s*(title|artist|key)\s*:\s*(.+)$/i.exec(line))) { song[m[1].toLowerCase()] ||= m[2].trim(); continue }
      if ((m = /^\s*capo\s*:?\s*(?:on\s+)?(\d+)/i.exec(line))) { song.capo = Math.min(11, +m[1]); continue }
      if (/^\s*(tuning|capo)\s*:/i.test(line) && /standard|no capo|none/i.test(line)) continue
    }
    if (/\[[^\]]+\]/.test(line) || (d && !field)) seenBody = true
    kept.push(line)
  }
  song.body = fixH(kept.join('\n').replace(/\n{3,}/g, '\n\n').replace(/^\s*\n/, '').trimEnd())
  song.key = parseKey(song.key)?.name || ''
  if (!song.title && fileName) {
    const base = fileName.replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim(), at = base.indexOf(' - ')
    song.title = at > 0 ? base.slice(at + 3) : base
    if (at > 0) song.artist ||= base.slice(0, at)
  }
  return song
}

/** Splits a file holding several ChordPro songs. */
export const splitSongs = text => text.split(/^\s*\{\s*(?:new_song|ns)\b[^}]*\}\s*$/im).filter(t => t.trim())

export function writeSong(s) {
  const head = [`{title: ${s.title}}`]
  if (s.artist) head.push(`{artist: ${s.artist}}`)
  if (s.key) head.push(`{key: ${s.key}}`)
  if (s.capo) head.push(`{capo: ${s.capo}}`)
  return head.join('\n') + '\n\n' + s.body + '\n'
}

export const chordsIn = body => [...body.matchAll(/\[([^\]*][^\]]*)\]/g)].map(m => m[1]).filter(parseChord)

/** The song's key: the stated one, or a guess from its first chord. */
export function keyOf(song) {
  const stated = parseKey(song.key)
  if (stated) return {...stated, guessed: false}
  const first = chordsIn(song.body)[0]
  if (!first) return {tonic: 0, minor: false, name: 'C', guessed: true}
  const m = /^([A-H][#b]?)/.exec(first)
  return {...parseKey(m[1] + (isMinor(parseChord(first).suffix) ? 'm' : '')), guessed: true}
}

function pieces(line) {
  const out = []
  let chord = '', from = 0
  for (const m of line.matchAll(/\[([^\]]+)\]/g)) {
    if (m.index > from || chord) out.push({chord, text: line.slice(from, m.index)})
    chord = m[1]; from = m.index + m[0].length
  }
  if (from < line.length || chord) out.push({chord, text: line.slice(from)})
  // A chord written over the gap before a word belongs to that word.
  for (let i = 1; i < out.length; i++) {
    const gap = out[i].chord && /^( {1,2})\S/.exec(out[i].text)
    if (gap && out[i - 1].text.trim()) { out[i - 1].text += gap[1]; out[i].text = out[i].text.slice(gap[1].length) }
  }
  return out
}

/** Groups a line into words so wrapping never separates a chord from its syllable. */
export function words(line) {
  const out = []
  let word = []
  for (const p of pieces(line)) {
    const parts = p.text.match(/\S+\s*|\s+/g) || ['']
    parts.forEach((text, i) => {
      word.push({chord: i ? '' : p.chord, text})
      if (/\s$/.test(text)) { out.push(word); word = [] }
    })
    if (!p.text) { out.push(word); word = [] }
  }
  if (word.length) out.push(word)
  return out
}

/** Song text to display blocks. */
export function parseBody(body) {
  const out = []
  let tab = null, chorus = false
  for (const line of body.split('\n')) {
    const d = DIRECTIVE.exec(line)
    if (d) {
      const n = d[1].toLowerCase(), v = d[2]
      if (tab !== null && /^(eot|end_of_tab)$/.test(n)) { out.push({type: 'tab', text: tab.join('\n')}); tab = null }
      else if (/^(sot|start_of_tab)$/.test(n)) tab = []
      else if (/^(soc|start_of_chorus)$/.test(n)) { chorus = true; out.push({type: 'section', text: v || 'Chorus'}) }
      else if (/^(eoc|end_of_chorus)$/.test(n)) chorus = false
      else if (/^(sov|start_of_verse|sob|start_of_bridge)$/.test(n)) out.push({type: 'section', text: v || (n.includes('b') && !n.includes('verse') ? 'Bridge' : 'Verse')})
      else if (n === 'chorus') out.push({type: 'section', text: v || 'Repeat chorus'})
      else if (/^(c|ci|cb|comment|comment_italic|comment_box|highlight)$/.test(n) && v) out.push({type: 'section', text: v})
      continue
    }
    if (tab !== null) { tab.push(line); continue }
    if (/^\s*#/.test(line)) continue
    if (!line.trim()) { if (out.length && out.at(-1).type !== 'blank') out.push({type: 'blank'}); continue }
    const w = words(line)
    out.push({type: 'line', chorus, words: w, hasChords: w.some(x => x.some(p => p.chord)), chordsOnly: !line.replace(/\[[^\]]+\]/g, '').trim()})
  }
  if (tab !== null) out.push({type: 'tab', text: tab.join('\n')})
  while (out.at(-1)?.type === 'blank') out.pop()
  return out
}
