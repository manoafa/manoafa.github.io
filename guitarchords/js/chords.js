// Chord names: reading, transposing and spelling.
const NAT = {C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11, H: 11}
const LETTERS = 'CDEFGAB'
const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']
const MAJOR = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
const MINOR = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B']
// Which scale letter each semitone above the tonic uses (b2, b3, #4, b6, b7).
const DEGREE = [0, 1, 1, 2, 2, 3, 3, 4, 5, 5, 6, 6]
const CHORD = /^([A-H])([#b]?)((?:maj|min|dim|aug|sus|add|alt|no|omit|ma|mi|m|M|\+|-|°|ø|o7|Δ|\d+|#|b|\(|\)|,|\/(?=\d))*)(?:\/([A-H])([#b]?))?$/
const mod = n => ((n % 12) + 12) % 12

const tidy = s => s.replace(/♯/g, '#').replace(/♭/g, 'b')
const pitch = (letter, acc) => mod(NAT[letter] + (acc === '#' ? 1 : acc === 'b' ? -1 : 0))

export function parseChord(name) {
  const m = CHORD.exec(tidy(name))
  if (!m) return null
  return {root: pitch(m[1], m[2]), suffix: m[3], bass: m[4] ? pitch(m[4], m[5]) : null, letter: m[1]}
}

export const isMinor = suffix => /^(m(?!aj|a)|min|mi|-)/.test(suffix)

/** "Bbm" -> {tonic: 10, minor: true, name: "Bbm"}; null when it is not a key. */
export function parseKey(name) {
  const m = /^([A-H])([#b]?)\s*(m|min|minor|maj|major)?$/.exec(tidy(name || '').trim())
  if (!m) return null
  const minor = /^m(in|$)/.test(m[3] || '')
  return {tonic: pitch(m[1], m[2]), minor, name: (m[1] === 'H' ? 'B' : m[1]) + m[2] + (minor ? 'm' : '')}
}

export function shiftKey(key, steps, prefer = 'auto') {
  if (mod(steps) === 0 && prefer === 'auto') return key
  const tonic = mod(key.tonic + steps)
  const table = prefer === 'sharp' ? SHARPS : prefer === 'flat' ? FLATS : key.minor ? MINOR : MAJOR
  return {tonic, minor: key.minor, name: table[tonic] + (key.minor ? 'm' : '')}
}

function spell(pc, key, prefer) {
  if (prefer === 'sharp') return SHARPS[pc]
  if (prefer === 'flat') return FLATS[pc]
  const letter = LETTERS[(LETTERS.indexOf(key.name[0]) + DEGREE[mod(pc - key.tonic)]) % 7]
  let acc = mod(pc - NAT[letter]); if (acc > 6) acc -= 12
  const name = letter + (acc === 1 ? '#' : acc === -1 ? 'b' : '')
  if (Math.abs(acc) > 1 || ['E#', 'B#', 'Cb', 'Fb'].includes(name)) return (key.name[1] === 'b' ? FLATS : SHARPS)[pc]
  return name
}

/** Transposes one chord. `key` is the song's original key. Text that is not a chord is returned as is. */
export function transposeChord(name, steps, key, prefer = 'auto') {
  if (mod(steps) === 0 && prefer === 'auto') return name
  const c = parseChord(name)
  if (!c) return name
  const to = shiftKey(key, steps, prefer)
  return spell(mod(c.root + steps), to, prefer) + c.suffix + (c.bass === null ? '' : '/' + spell(mod(c.bass + steps), to, prefer))
}

const SUFFIX = {'': 'major', m: 'minor', min: 'minor', mi: 'minor', '-': 'minor', M: 'major', maj: 'major', M7: 'maj7', ma7: 'maj7', Δ: 'maj7',
  min7: 'm7', mi7: 'm7', '-7': 'm7', '+': 'aug', '°': 'dim', '°7': 'dim7', o7: 'dim7', ø: 'm7b5', sus: 'sus4', '7sus': '7sus4', add2: 'add9', '2': 'sus2', '4': 'sus4', '6/9': '69', '6add9': '69', M9: 'maj9', mM7: 'mmaj7', mmaj7: 'mmaj7'}
const DB_KEYS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']

/** Finds fingerings. `exactBass` is false when only the chord without its bass note is known. */
export function fingerings(name, db) {
  const c = parseChord(name)
  if (!c) return null
  const suffix = c.suffix.replace(/[(),]/g, '')
  const list = db[DB_KEYS[c.root]] || {}
  const base = SUFFIX[suffix] ?? suffix
  if (c.bass !== null && (base === 'major' || base === 'minor')) {
    for (const b of [SHARPS[c.bass], FLATS[c.bass]]) {
      const hit = list[(base === 'minor' ? 'm' : '') + '/' + b]
      if (hit) return {shapes: hit, exactBass: true}
    }
  }
  return list[base] ? {shapes: list[base], exactBass: c.bass === null} : null
}
