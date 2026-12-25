import { asset } from '../asset.ts'
import legacy from '../books.json' with { type: 'json' }
import approved from './approved.json' with { type: 'json' }
import { unknown, type Book, type Edition } from './model.ts'

const index = new Map<string, { book: Book; edition: Edition }>()
export const pgURL = (n: string) => 'https://www.gutenberg.org/ebooks/' + n
export const seURL = (slug: string) =>
  'https://standardebooks.org/ebooks/' + slug
export const books: Book[] = [...legacy, ...approved].map(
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
        asset: (imported ? '/editions/' : '/books/') + id,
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
    // These references never grant the reader access to an external file.
    if (b.slug)
      editions.push({
        id: 'se:' + b.slug,
        provider: 'Standard Ebooks',
        language: 'en',
        url: seURL(b.slug),
        status: 'EXTERNAL',
        format: 'EPUB',
        rights: unknown(
          'Standard Ebooks contributions are CC0. Check the underlying text and artwork in your country.',
        ),
      })
    if (!imported || !b.slug)
      editions.push({
        id: 'pg:' + pg + ':EPUB',
        provider: 'Project Gutenberg',
        language: 'en',
        url: pgURL(pg),
        status: 'EXTERNAL',
        format: 'EPUB',
        rights: unknown(
          'US public domain. Local rights may differ for this provider edition.',
        ),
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
      if (edition.asset) index.set(edition.id, { book, edition })
    return book
  },
)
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
    !e.asset ||
    !/^\/(?:books|editions)\/[a-z0-9]+\.(epub|pdf)$/.test(e.asset) ||
    !e.asset.endsWith('/' + id) ||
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
  if (!selected?.asset || selected.format !== format)
    throw Error('This edition is not approved for in-app reading.')
  const res = await fetch(asset(selected.asset), {
    redirect: 'error',
    mode: 'same-origin',
    signal: AbortSignal.timeout(25000),
  })
  if (!res.ok)
    throw Error(
      'Edition unavailable. Check your connection and reopen the book.',
    )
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
