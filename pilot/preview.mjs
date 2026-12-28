import { readFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'

// Available only in the local, opt-in Vite preview. No file paths from requests.
export function localPilot() {
  const base = '/between-the-pages/pilot/'
  const directory = resolve('.pilot/editions')
  const manifest = JSON.parse(readFileSync('pilot/catalogue.json','utf8'))
  const byPath = new Map(manifest.map(b => [base + b.id + '.epub', b]))
  for (const b of manifest) {
    if (!/^pilot[1-9][0-9]+$/.test(b.id)) throw Error('Invalid pilot key')
    const file = resolve(directory, b.id + '.epub')
    if (!existsSync(file) || createHash('sha256').update(readFileSync(file)).digest('hex') !== b.digest)
      throw Error('Missing or changed pilot file for ' + b.id)
  }
  function mount(server) {
    server.middlewares.use((req,res,next)=>{
      if (!req.url?.startsWith(base) || req.url.split('?')[0] === base + 'catalogue.json') return next()
      const b = byPath.get(req.url)
      if (!b || req.method !== 'GET' ||
          !/^127\.0\.0\.1:\d+$/.test(req.headers.host || '') ||
          !['127.0.0.1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress) ||
          (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) {
        res.writeHead(404).end()
        return
      }
      try {
        const bytes = readFileSync(resolve(directory,b.id+'.epub'))
        if (createHash('sha256').update(bytes).digest('hex') !== b.digest) throw Error()
        res.writeHead(200,{'Content-Type':'application/epub+zip','X-Content-Type-Options':'nosniff',
          'Cache-Control':'private, no-store','Cross-Origin-Resource-Policy':'same-origin'})
        res.end(bytes)
      } catch { res.writeHead(503).end() }
    })
  }
  return {name:'local-pilot', configureServer:mount, configurePreviewServer:mount}
}
