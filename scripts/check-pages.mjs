import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { setTimeout as wait } from 'node:timers/promises'

const base = '/between-the-pages/'
const target = process.argv[2] && new URL(process.argv[2])
if (target) assert.equal(target.pathname, base)
async function get(path) {
  assert.ok(path.startsWith(base), 'Asset escaped project path: ' + path)
  const file = path.slice(base.length) || 'index.html'
  if (!target) return readFile('dist/' + file)
  const response = await fetch(new URL(path, target), {
    cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(30000),
  })
  assert.equal(response.status, 200, path)
  const bytes = Buffer.from(await response.arrayBuffer())
  assert.ok(bytes.length > 0, path)
  if (file !== 'index.html') assert.doesNotMatch(response.headers.get('content-type') || '', /text\/html/)
  return bytes
}
async function check() {
  const html = (await get(base)).toString()
  assert.match(html, /<title>between the pages\.<\/title>/)
  const refs = [...html.matchAll(/(?:href|src)="([^"]+)"/g)].map(m => m[1])
  assert.ok(refs.some(x => x.endsWith('.js')))
  for (const path of refs) {
    const bytes = await get(path)
    if (path.endsWith('.css')) {
      assert.ok(bytes.includes(base + 'room.webp'))
      if (!target) for (const m of bytes.toString().matchAll(/url\(['"]?(\/[^)'"]+)/g)) await get(m[1])
    }
  }
  const counts = JSON.parse(await get(base + 'catalog/counts.json'))
  assert.ok(counts.count > 50000)
  assert.equal((await get(base + 'catalog/gutenberg.bin')).readUInt16BE(), 0x1f8b)
  for (const dir of ['books', 'editions']) {
    const files = target ? [dir === 'books' ? '1342.epub' : 'se35.pdf'] : await readdir('dist/' + dir)
    for (const file of files) {
      const data = await get(base + dir + '/' + file)
      if (file.endsWith('.epub')) assert.equal(data.toString('ascii', 0, 2), 'PK')
      if (file.endsWith('.pdf')) assert.equal(data.toString('ascii', 0, 5), '%PDF-')
    }
  }
  console.log('Verified HTML, assets, catalogue and reader files at', target?.href || 'dist')
}
for (let attempt = 1; ; attempt++) {
  try { await check(); break }
  catch (err) {
    if (!target || attempt >= 6) throw err
    console.warn('Waiting for Pages propagation', err.message)
    await wait(10000)
  }
}
