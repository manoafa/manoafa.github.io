// Forgiving search over a Songbook, and matching versions of the same song.
export const plain = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/** Edit distance where swapping two neighbouring letters counts once. */
export function distance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1
  let older = [], prev = Array.from({length: b.length + 1}, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] !== b[j - 1]))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], older[j - 2] + 1)
    }
    older = prev; prev = row
  }
  return prev[b.length]
}

function wordScore(q, w, many) {
  if (w === q) return 10
  if (w.startsWith(q)) return 8
  if (q.length > 2 && w.includes(q)) return 5
  const slack = q.length >= 7 ? 2 : q.length >= 4 || (many && q.length === 3) ? 1 : 0 // short words only bend inside a longer query
  if (!slack) return 0
  const d = Math.min(distance(q, w, slack), w.length > q.length ? distance(q, w.slice(0, q.length), slack) : 99)
  return d <= slack ? 4 - d : 0
}

const lyricCache = new WeakMap()
const lyrics = s => { if (!lyricCache.has(s)) lyricCache.set(s, plain(s.body.replace(/\{[^}]*\}/g, ' ').replace(/\[[^\]]*\]/g, ''))); return lyricCache.get(s) }

export function search(songs, query) {
  const q = plain(query)
  if (!q) return songs
  const qs = q.split(' '), hits = []
  for (const s of songs) {
    const title = plain(s.title), tw = title.split(' '), aw = plain(s.artist).split(' ')
    let score = title === q ? 50 : title.startsWith(q) ? 25 : 0, all = true
    for (const part of qs) {
      const best = Math.max(...tw.map(w => wordScore(part, w, qs.length > 1) * 1.5), ...aw.map(w => wordScore(part, w, qs.length > 1)))
      if (!best) { all = false; break }
      score += best
    }
    if (!all) score = q.length > 3 && lyrics(s).includes(q) ? 1 : 0
    if (score) hits.push({s, score})
  }
  return hits.sort((a, b) => b.score - a.score || a.s.title.localeCompare(b.s.title)).map(h => h.s)
}

export const sameSongKey = s => plain(s.title).replace(/^(the|a|an) /, '') + '|' + plain(s.artist).replace(/^the /, '')
export const sameText = (a, b) => a.body.replace(/\s+/g, ' ').trim() === b.body.replace(/\s+/g, ' ').trim()
