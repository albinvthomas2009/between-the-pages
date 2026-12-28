import { readdirSync, readFileSync } from 'node:fs'

// Production exports only the reviewed static assets. Demo books stay local.
export function pagesAssets() {
  return {
    name: 'pages-public-allowlist',
    apply: 'build',
    buildStart() {
      const paths = ['mark.svg', 'room.webp', '_headers']
      for (const dir of ['licenses','catalog','books','editions']) {
        const allowed = dir === 'licenses' ? /^[\w.-]+\.txt$/ :
          dir === 'catalog' ? /^(?:counts\.json|gutenberg\.bin|summary-\d+\.bin)$/ :
          /^cover[0-5]\.webp$/
        for (const entry of readdirSync('public/' + dir, {withFileTypes:true}))
          if (entry.isFile() && allowed.test(entry.name)) paths.push(dir + '/' + entry.name)
      }
      for (const fileName of paths)
        this.emitFile({type:'asset', fileName, source:readFileSync('public/' + fileName)})
    },
  }
}
