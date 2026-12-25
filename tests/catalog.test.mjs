import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import JSZip from 'jszip'
import {
  books,
  resolve,
  bookFor,
  loadEdition,
} from '../src/catalog/registry.ts'
import {
  mergeBooks,
  filterBook,
  initial,
  matches,
  languageName,
} from '../src/catalog/model.ts'
import { gutenberg, standard, pgSearch } from '../src/catalog/providers.ts'
import {
  access,
  searchOpen,
  searchURL,
  fromOpenLibrary,
  description,
} from '../src/catalog/openlibrary.ts'

const rows = JSON.parse(
  gunzipSync(readFileSync('public/catalog/gutenberg.bin')),
)
const doc = {
  key: '/works/OL66554W',
  title: 'Pride and Prejudice',
  author_name: ['Jane Austen'],
  first_publish_year: 1813,
  editions: {
    docs: [
      {
        key: '/books/OL3700132M',
        publisher: ['Penguin Books'],
        publish_date: ['2003'],
        isbn: ['9780141439518', '0141439513'],
        ebook_access: 'printdisabled',
        language: ['eng'],
        cover_i: 15261362,
      },
    ],
  },
}
test('All reviewed files resolve by exact ID, validate signatures and load the expected chapters', async (t) => {
  const list = books.flatMap((b) =>
    b.editions.filter((e) => e.status === 'READ_NOW'),
  )
  assert.equal(list.length, 24)
  t.mock.method(globalThis, 'fetch', async (path, init) => {
    assert.equal(init.redirect, 'error')
    assert.equal(init.mode, 'same-origin')
    return new Response(readFileSync('public' + path))
  })
  for (const e of list) {
    const bytes = await loadEdition(e.id, e.format)
    assert.ok(resolve(e.id).book.chapters.length)
    if (e.format === 'EPUB') {
      const z = await JSZip.loadAsync(bytes, { checkCRC32: true })
      assert.equal(
        Object.keys(z.files).filter((n) => /^c\d+\.xhtml$/.test(n)).length,
        bookFor(e.id).chapters.length,
      )
    } else assert.ok(bytes.byteLength > 100000)
  }
})
test('Untrusted IDs, spoofed format, restricted records and unknown targets cannot fetch any file', async (t) => {
  const spy = t.mock.method(globalThis, 'fetch', async () => {
    throw Error('Should not fetch')
  })
  for (const id of [
    'https://openlibrary.org/books/OL3700132M',
    '/books/OL3700132M',
    'pg:35:EPUB',
    '../1342.epub',
    '1342.epub?abc',
    '1342.epub/../bad',
    '35.epub',
    'pg43.epub.pdf',
    '1342',
    ...standard.map((b) => b.editions[0].id),
  ]) {
    assert.equal(resolve(id), undefined)
    await assert.rejects(loadEdition(id, 'EPUB'), /not approved/)
  }
  await assert.rejects(loadEdition('1342.pdf', 'EPUB'), /not approved/)
  assert.equal(spy.mock.callCount(), 0)
  assert.equal(bookFor('missing.epub').title, 'Edition unavailable')
})
test('Reader rejects HTML fallbacks, changed approved bytes and missing copies', async (t) => {
  let value = new Response('<html>login</html>')
  t.mock.method(globalThis, 'fetch', async () => value)
  await assert.rejects(loadEdition('1342.epub', 'EPUB'), /file type/)
  value = new Response('%PDF-edited')
  await assert.rejects(loadEdition('se35.pdf', 'PDF'), /differs/)
  value = new Response(null, { status: 404 })
  await assert.rejects(loadEdition('se35.pdf', 'PDF'), /unavailable/)
})
test('Open Library access is edition-specific and never implies in-app reading', () => {
  for (const [value, expected] of [
    ['public', 'EXTERNAL'],
    ['borrowable', 'BORROW'],
    ['preview', 'PREVIEW'],
    ['printdisabled', 'UNAVAILABLE'],
    ['no_ebook', 'UNAVAILABLE'],
    ['unrecognized', 'UNAVAILABLE'],
    [undefined, 'UNAVAILABLE'],
  ])
    assert.equal(access(value), expected)
  const [b] = fromOpenLibrary({
    ...doc,
    ebook_access: 'public',
    has_fulltext: true,
  })
  assert.equal(b.editions[0].status, 'UNAVAILABLE')
  assert.equal(b.editions[0].rights.download, false)
  assert.equal(languageName(b.editions[0].language), 'English')
  for (const lang of ['ml', 'ta', 'hi', 'te', 'bn', 'el', 'ar', 'fi', 'pl']) {
    const code = new URL(searchURL({ ...initial, term: 'a', lang }))
      .searchParams.get('q').split('language:')[1]
    const [record] = fromOpenLibrary({
      ...doc, editions: { docs: [{ ...doc.editions.docs[0], language: [code] }] },
    })
    assert.equal(filterBook(record, { ...initial, lang }).length, 1)
  }
  assert.ok(
    matches(b, { ...initial, term: '978-0-14-143951-8', field: 'ISBN' }),
  )
  assert.equal(
    fromOpenLibrary({ ...doc, key: 'https://example.org' }).length,
    0,
  )
  assert.equal(
    fromOpenLibrary({ ...doc, editions: { docs: [{ key: '//fake-host' }] } })[0]
      .editions[0].status,
    'UNAVAILABLE',
  )
})
test('Search request fields cover title, author, ISBN, subject, language and pagination', () => {
  for (const [field, term, prefix] of [
    ['Title', 'Jane Eyre', 'title'],
    ['Author', 'Jane Austen', 'author'],
    ['Subject', 'Science fiction', 'subject'],
    ['ISBN', '9780141439518', 'isbn'],
  ]) {
    const url = new URL(searchURL({ ...initial, term, field, lang: 'ml' }, 2))
    assert.equal(url.origin, 'https://openlibrary.org')
    assert.equal(
      url.searchParams.get('q'),
      prefix + ':"' + term + '" language:mal',
    )
    assert.equal(url.searchParams.get('page'), '2')
    assert.ok(url.searchParams.get('fields').includes('editions.ebook_access'))
  }
})
test('Open Library retries after failure and shares pending and cached calls', async (t) => {
  let n = 0
  const spy = t.mock.method(globalThis, 'fetch', async () =>
    ++n === 1
      ? new Response(null, { status: 503 })
      : Response.json({ numFound: 1, docs: [doc] }),
  )
  const search = () =>
    searchOpen(
      { ...initial, term: '9780141439518' },
      1,
      new AbortController().signal,
    )
  await assert.rejects(search(), /503/)
  const [a, b] = await Promise.all([search(), search()])
  assert.deepEqual(a, b)
  assert.deepEqual(a, await search())
  assert.equal(spy.mock.callCount(), 2)
  await assert.rejects(
    description('/works/../../x', new AbortController().signal),
    /Invalid/,
  )
})
test('Gutenberg index has unique identifiers, real formats and matching subjects', () => {
  const counts = JSON.parse(readFileSync('public/catalog/counts.json'))
  assert.equal(rows.length, counts.count)
  assert.ok(rows.length > 50000)
  assert.equal(new Set(rows.map((r) => r[0])).size, rows.length)
  const found = pgSearch(
    rows,
    {
      ...initial,
      term: 'time travel',
      field: 'Subject',
      format: 'EPUB',
      lang: 'en',
    },
    10,
  )
  assert.ok(found.more)
  assert.equal(found.out.length, 10)
  assert.ok(found.out.some((b) => b.pg === '35'))
  assert.ok(
    found.out.every((b) =>
      b.editions.every(
        (e) =>
          e.status === 'EXTERNAL' &&
          e.rights.india === 'Unverified' &&
          !e.asset,
      ),
    ),
  )
  const block = JSON.parse(
    gunzipSync(readFileSync('public/catalog/summary-0.bin')),
  )
  assert.ok(block[35].length > 20)
})
test('Standard Ebooks public feed entries link to the official provider only', () => {
  assert.ok(standard.length > 0)
  assert.equal(new Set(standard.map((b) => b.id)).size, standard.length)
  for (const b of standard) {
    const e = b.editions[0]
    assert.equal(e.format, 'EPUB')
    assert.equal(e.status, 'EXTERNAL')
    assert.equal(new URL(e.url).origin, 'https://standardebooks.org')
    assert.equal(resolve(e.id), undefined)
  }
})
test('Deduplication retains distinct provider editions and respects combined filters', () => {
  const pg = gutenberg(rows.find((r) => r[0] === 1342))
  const [ol] = fromOpenLibrary(doc)
  const list = mergeBooks([books[0], books[0], ol, ol, pg, pg])
  assert.equal(list.length, 1)
  assert.equal(list[0].id, '1342')
  assert.equal(
    new Set(list[0].editions.map((e) => e.id)).size,
    list[0].editions.length,
  )
  const [filtered] = filterBook(list[0], {
    ...initial,
    lang: 'en',
    format: 'PDF',
    status: 'READ_NOW',
  })
  assert.deepEqual(
    filtered.editions.map((e) => e.id),
    ['1342.pdf'],
  )
  assert.equal(
    filterBook(list[0], {
      ...initial,
      source: 'Open Library',
      status: 'READ_NOW',
    }).length,
    0,
  )
  assert.equal(
    mergeBooks([pg, { ...pg, id: 'other', pg: null, author: 'Another author' }])
      .length,
    2,
  )
})
