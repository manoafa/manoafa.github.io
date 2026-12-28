// One file format for backups and for sharing songs or setlists between Players.
import {sameSongKey, sameText} from './search.js'

export const makeBackup = (songs, sets, now = Date.now()) => JSON.stringify({app: 'guitarchords', version: 1, made: new Date(now).toISOString(), songs, sets}, null, 1)

const text = (v, max = 200) => typeof v === 'string' ? v.slice(0, max) : ''
const num = (v, lo, hi, d) => Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d
const id = v => typeof v === 'string' && /^[\w-]{1,64}$/.test(v)

export function cleanSong(s) {
  if (!s || !id(s.id) || typeof s.body !== 'string') return null
  return {id: s.id, title: text(s.title) || 'Untitled', artist: text(s.artist), key: text(s.key, 8), capo: num(s.capo, 0, 11, 0), body: s.body.slice(0, 200000),
    shift: num(s.shift, 0, 11, 0), speed: num(s.speed, 1, 10, 3), fav: s.fav === true, starter: s.starter === true, created: num(s.created, 0, 1e14, 0), updated: num(s.updated, 0, 1e14, 0), played: num(s.played, 0, 1e14, 0)}
}

export function readBackup(json) {
  const d = JSON.parse(json)
  if (d?.app !== 'guitarchords' || !Array.isArray(d.songs)) throw new Error('not a GuitarChords file')
  return {songs: d.songs.map(cleanSong).filter(Boolean),
    sets: (Array.isArray(d.sets) ? d.sets : []).filter(s => s && id(s.id)).map(s => ({id: s.id, name: text(s.name) || 'Setlist', songs: (Array.isArray(s.songs) ? s.songs : []).filter(id), updated: num(s.updated, 0, 1e14, 0)}))}
}

/** Merges incoming songs without ever losing one. The newer edit of the same song wins; a different text becomes another version. */
export function merge(have, incoming) {
  const songs = new Map(have.songs.map(s => [s.id, s])), sets = new Map(have.sets.map(s => [s.id, s]))
  const alias = new Map(), changed = {songs: [], sets: []}, count = {added: 0, updated: 0, same: 0}
  for (const s of incoming.songs) {
    const mine = songs.get(s.id)
    if (mine) {
      if (s.updated > mine.updated) { songs.set(s.id, s); changed.songs.push(s); count.updated++ } else count.same++
      continue
    }
    const twin = [...songs.values()].find(x => sameSongKey(x) === sameSongKey(s) && sameText(x, s))
    if (twin) { alias.set(s.id, twin.id); count.same++; continue }
    songs.set(s.id, s); changed.songs.push(s); count.added++
  }
  for (const s of incoming.sets) {
    const mine = sets.get(s.id)
    if (mine && mine.updated >= s.updated) continue
    const next = {...s, songs: s.songs.map(x => alias.get(x) || x).filter(x => songs.has(x))}
    sets.set(s.id, next); changed.sets.push(next)
  }
  return {changed, count}
}
