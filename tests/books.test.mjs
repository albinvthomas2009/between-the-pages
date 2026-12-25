import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import JSZip from 'jszip'
const books = JSON.parse(readFileSync('src/books.json'))
const catalog = readFileSync('supabase/catalog.sql', 'utf8')
for (const [i, b] of books.entries())
  test(b.title + ' has a cover, two editions and every chapter', async () => {
    const file = 'public/books/' + b.id
    const epub = await JSZip.loadAsync(readFileSync(file + '.epub'), {
      checkCRC32: true,
    })
    assert.equal(
      await epub.file('mimetype').async('string'),
      'application/epub+zip',
    )
    assert.match(readFileSync(file + '.pdf', 'latin1').slice(0, 10), /^%PDF-/)
    assert.equal(
      readFileSync('public/books/cover' + i + '.webp', 'latin1').slice(8, 12),
      'WEBP',
    )
    for (const ext of ['epub', 'pdf'])
      assert.ok(catalog.includes("'" + b.id + '.' + ext + "'"))
    for (const [j, title] of b.chapters.entries()) {
      const html = await epub.file('c' + j + '.xhtml').async('string')
      assert.ok(
        html.includes(title) &&
          html.includes('<p>') &&
          !html.includes('<p>]</p>'),
      )
    }
  })
