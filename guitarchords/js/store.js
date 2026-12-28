// Everything a Player keeps, stored on the device in IndexedDB.
const open = new Promise((ok, no) => {
  const r = indexedDB.open('guitarchords', 1)
  r.onupgradeneeded = () => { for (const n of ['songs', 'sets']) r.result.createObjectStore(n, {keyPath: 'id'}); r.result.createObjectStore('kv') }
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error)
})
async function run(names, mode, fn) {
  const db = await open
  return new Promise((ok, no) => {
    const t = db.transaction(names, mode), req = fn(t)
    t.oncomplete = () => ok(req?.result); t.onerror = t.onabort = () => no(t.error)
  })
}
export const all = name => run([name], 'readonly', t => t.objectStore(name).getAll())
export const put = (name, items) => run([name], 'readwrite', t => { for (const i of [items].flat()) t.objectStore(name).put(i) })
export const del = (name, id) => run([name], 'readwrite', t => t.objectStore(name).delete(id))
export const get = key => run(['kv'], 'readonly', t => t.objectStore('kv').get(key))
export const set = (key, value) => run(['kv'], 'readwrite', t => t.objectStore('kv').put(value, key))
