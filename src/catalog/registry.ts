import { asset } from '../asset.ts'
import type { privateDelivery } from './private.ts'
const local = import.meta.env?.VITE_LOCAL_PREVIEW === 'true' || (typeof window === 'undefined' && !import.meta.env?.MODE)
let delivery: ReturnType<typeof privateDelivery> | undefined
import legacy from '../books.json' with { type: 'json' }
import approved from './approved.json' with { type: 'json' }
import pilotRows from '../../pilot/catalogue.json' with { type: 'json' }
import { normalize, type Book, type Edition } from './model.ts'

const index = new Map<string, { book: Book; edition: Edition }>()
export const pgURL = (n: string) => 'https://www.gutenberg.org/ebooks/' + n
export const seURL = (slug: string) =>
  'https://standardebooks.org/ebooks/' + slug
const catalogue: Book[] = [...legacy, ...approved].map(
  (b: (typeof legacy)[number] | (typeof approved)[number], i) => {
    const imported = 'hashes' in b
    const pg = imported ? b.pg : b.id,
      source = imported ? b.url : pgURL(pg)
    const notice =
      'English text edition · India, Copyright Act §22. Author died in ' +
      (imported ? b.death : [1817, 1855, 1898, 1888, 1851, 1930][i]) +
      '. ' +
      (imported && b.slug
        ? 'Adapted from Standard Ebooks, editorial contributions CC0.'
        : 'Adapted from the public-domain transcription listed by Project Gutenberg.') +
      ' This review covers the library text only.'
    const editions: Edition[] = ['EPUB', 'PDF'].map((format) => {
      const ext = format.toLowerCase() as 'epub' | 'pdf'
      const id = b.id + '.' + ext
      return {
        id,
        provider: 'Library',
        status: 'READ_NOW',
        url: source,
        format,
        language: 'en',
        asset: local ? (imported ? '/editions/' : '/books/') + id : undefined,
        digest: imported ? b.hashes[ext] : undefined,
        rights: {
          india: 'Reviewed',
          store: true,
          download: true,
          redistribute: true,
          notice,
        },
      }
    })
    const book: Book = {
      ...b,
      pg,
      cover: imported
        ? '/editions/cover' + (i - legacy.length) + '.webp'
        : '/books/cover' + i + '.webp',
      editions,
    }
    for (const edition of editions)
      if (local) index.set(edition.id, { book, edition })
    return book
  },
)
type Pilot = Pick<Book, 'id' | 'title' | 'author' | 'year' | 'genre' | 'chapters' | 'description'> & {
  pg: string; digest: string; notice: string; bytes: number
}
const previewPilot = import.meta.env?.MODE === 'pilot' && import.meta.env?.VITE_LOCAL_PREVIEW === 'true'
if (!local || previewPilot) {
  for (const row of pilotRows as Pilot[]) {
    if (!/^pilot[1-9]\d*$/.test(row.id) || row.id !== 'pilot' + row.pg ||
        !/^[a-f0-9]{64}$/.test(row.digest) || !row.chapters.length || !row.notice ||
        catalogue.some(b => b.id === row.id || b.pg === row.pg ||
          (normalize(b.title) === normalize(row.title) && normalize(b.author) === normalize(row.author)))) {
      throw Error('Invalid or duplicate pilot catalogue entry')
    }
    const id = row.id + '.epub'
    const edition: Edition = {
      id, format: 'EPUB', provider: 'Library', language: 'en', status: 'READ_NOW',
      url: pgURL(row.pg), asset: local ? '/pilot/' + id : undefined, digest: row.digest,
      rights: {india:'Reviewed', store:true, download:true, redistribute:true, notice:row.notice},
    }
    const book = {...row, editions:[edition]}
    catalogue.push(book)
    if (local) index.set(id, {book,edition})
  }
}
// The visible index belongs to one signed-in reader. No bytes or JWTs are cached.
export const books: Book[] = local ? catalogue : []
let refreshVersion = 0
export function bindDelivery(next?: typeof delivery) {
  refreshVersion++
  delivery?.close()
  delivery = next
  if (!local) {
    index.clear()
    books.length = 0
  }
}
export async function refreshBooks() {
  const source = delivery
  if (local || !source) return
  const version = ++refreshVersion
  let active: Set<string>
  try {
    active = await source.active()
  } catch (error) {
    if (source !== delivery || version !== refreshVersion) return
    // Remove stale reading actions if access can no longer be confirmed.
    index.clear()
    books.length = 0
    throw error
  }
  if (source !== delivery || version !== refreshVersion) return
  index.clear()
  books.length = 0
  for (const work of catalogue) {
    const editions = work.editions.filter(e => active.has(e.id))
    if (!editions.length) continue
    const book = { ...work, editions }
    books.push(book)
    for (const edition of editions) index.set(edition.id, {book, edition})
  }
}
export function resolve(id: string) {
  const row = index.get(id)
  if (!row) return
  const e = row.edition
  if (
    e.status !== 'READ_NOW' ||
    e.provider !== 'Library' ||
    e.rights.india !== 'Reviewed' ||
    !e.rights.store ||
    !e.rights.download ||
    !e.rights.redistribute ||
    (local && (!e.asset ||
    (!/^\/(?:books|editions)\/[a-z0-9]+\.(epub|pdf)$/.test(e.asset) &&
      !(previewPilot && /^\/pilot\/pilot[1-9]\d*\.epub$/.test(e.asset) && e.digest && /^[a-f0-9]{64}$/.test(e.digest) && e.rights.redistribute)) ||
    !e.asset.endsWith('/' + id))) ||
    !id.endsWith('.' + e.format.toLowerCase())
  )
    return
  return row
}
const unavailable: Book = {
  id: '',
  title: 'Edition unavailable',
  author: 'Unknown',
  year: 0,
  description:
    'This edition cannot be opened. Choose another book in the library.',
  genre: '',
  chapters: [],
  editions: [],
}
export const bookFor = (id: string) =>
  resolve(id)?.book || books.find((b) => b.id === id) || unavailable
export async function loadEdition(id: string, format: 'PDF' | 'EPUB') {
  const selected = resolve(id)?.edition
  if (!selected || selected.format !== format)
    throw Error('This edition is not approved for in-app reading.')
  if (!local) {
    if (!delivery) throw Error('Please sign in again.')
    return delivery.download(id, format)
  }
  if (!selected.asset) throw Error('Missing preview edition.')
  const res = await fetch(asset(selected.asset), {
    redirect: 'error',
    mode: 'same-origin',
    signal: AbortSignal.timeout(25000),
  })
  if (!res.ok)
    throw Error(
      'Edition unavailable. Check your connection and reopen the book.',
    )
  if (selected.asset.startsWith('/pilot/') && res.headers.get('content-type') !== 'application/epub+zip')
    throw Error('Invalid pilot response.')
  const bytes = await res.arrayBuffer()
  const prefix = String.fromCharCode(
    ...new Uint8Array(bytes, 0, Math.min(5, bytes.byteLength)),
  )
  if (!prefix.startsWith(format === 'PDF' ? '%PDF-' : 'PK\x03\x04'))
    throw Error('Incorrect file type. Choose another edition.')
  if (selected.digest) {
    const actual = Array.from(
      new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
      (v) => v.toString(16).padStart(2, '0'),
    ).join('')
    if (selected.digest !== actual)
      throw Error(
        'The file differs from the reviewed edition. It cannot be opened.',
      )
  }
  return bytes
}
