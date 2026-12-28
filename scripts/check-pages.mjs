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
    for (let i=0;i<6;i++) assert.equal((await get(base + dir + '/cover' + i + '.webp')).toString('ascii',8,12),'WEBP')
  }
  if (target) {
    for (const path of ['books/1342.epub','editions/se35.pdf','pilot/pilot158.epub']) {
      const r = await fetch(new URL(base + path,target), {redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)})
      assert.equal(r.status,404,'Unexpected public book response for ' + path)
    }
  } else {
    for (const file of await readdir('dist',{recursive:true,withFileTypes:true})) {
      if (!file.isFile()) continue
      assert.doesNotMatch(file.name,/\.(pdf|epub|zip|sql|env|pem|key|map)$|^\.env/i)
      const data=await readFile(file.parentPath+'/'+file.name)
      assert.ok(!data.subarray(0,5).equals(Buffer.from('%PDF-')) && data.readUInt32LE(0)!==0x04034b50,file.name)
      if (file.name.endsWith('.js')) {
        assert.doesNotMatch(data.toString(),/sb_secret_[\w-]+|-----BEGIN [A-Z ]*PRIVATE KEY-----|local-fixture|btp-pilot-v1|btp-demo-v1|\/(?:books|editions|pilot)\/[a-z0-9]+\.(?:epub|pdf)/)
      }
    }
  }
  console.log('Verified Pages assets and absence of public editions at',target?.href || 'dist')
}
for (let attempt = 1; ; attempt++) {
  try { await check(); break }
  catch (err) {
    if (!target || attempt >= 6) throw err
    console.warn('Waiting for Pages propagation', err.message)
    await wait(10000)
  }
}
