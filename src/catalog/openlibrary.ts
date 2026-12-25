import { type Book, type Filters, type Status, unknown, isbn } from './model.ts'
const base = 'https://openlibrary.org'
export const pageSize = 12
const fields =
  'key,title,author_name,cover_i,first_publish_year,editions,editions.key,editions.title,editions.ebook_access,editions.language,editions.isbn,editions.publish_date,editions.publisher,editions.cover_i'
export function searchURL(f: Filters, page = 1) {
  const lang: Record<string, string> = {
    en: 'eng',
    fr: 'fre',
    de: 'ger',
    es: 'spa',
    it: 'ita',
    nl: 'dut',
    pt: 'por',
    ru: 'rus',
    ml: 'mal',
    hi: 'hin',
    ta: 'tam',
    ja: 'jpn',
    zh: 'chi',
    fi: 'fin',
    sv: 'swe',
    pl: 'pol',
    te: 'tel',
    ar: 'ara',
    hu: 'hun',
    la: 'lat',
    el: 'gre',
    bn: 'ben',
  }
  const raw = f.term.trim()
  const byISBN = f.field === 'ISBN' || /^(?:\d{9}[\dX]|\d{13})$/.test(isbn(raw))
  const field = byISBN
    ? 'isbn'
    : (
        { Title: 'title', Author: 'author', Subject: 'subject' } as Record<
          string,
          string
        >
      )[f.field]
  const text = byISBN
    ? isbn(raw)
    : raw.replace(/[^\p{L}\p{N}’' ]/gu, ' ').trim()
  const term = field ? field + ':"' + text + '"' : text
  const query = term + (f.lang ? ' language:' + (lang[f.lang] || f.lang) : '')
  return (
    base +
    '/search.json?' +
    new URLSearchParams({
      q: query,
      fields,
      limit: String(pageSize),
      page: String(page),
    })
  )
}
export function access(value?: string): Status {
  switch (value) {
    case 'public':
      return 'EXTERNAL'
    case 'borrowable':
      return 'BORROW'
    case 'preview':
      return 'PREVIEW'
    default:
      return 'UNAVAILABLE'
  }
}
type Match = {
  key: string
  title: string
  cover_i?: number
  language?: string[]
  publish_date?: string[]
  publisher?: string[]
  isbn?: string[]
  ebook_access?: string
}
type Doc = {
  key: string
  title: string
  author_name?: string[]
  first_publish_year?: number
  cover_i?: number
  editions?: { docs: Match[]; numFound: number }
}
export function fromOpenLibrary(d: Doc): Book[] {
  if (!/^\/works\/OL\d+W$/.test(d.key) || !d.title) return []
  const matches =
    d.editions?.docs?.filter((e) => /^\/books\/OL\d+M$/.test(e.key)) || []
  const cover = matches[0]?.cover_i || d.cover_i
  const records: Match[] = matches.length
    ? matches
    : [{ key: d.key, title: d.title }]
  return [
    {
      id: d.key,
      workKey: d.key,
      title: d.title,
      author: d.author_name?.join(', ') || 'Unknown',
      year: d.first_publish_year || 0,
      genre: '',
      description: '',
      chapters: [],
      cover: Number.isSafeInteger(cover)
        ? 'https://covers.openlibrary.org/b/id/' +
          cover +
          '-M.jpg?default=false'
        : undefined,
      editions: records.map((e) => ({
        id: e.key,
        format: 'Provider',
        status: access(e.ebook_access),
        language: e.language?.join(',') || 'und',
        isbn: e.isbn?.map(isbn),
        info: [
          e.title,
          e.publisher?.[0],
          e.publish_date?.[0],
          e.isbn?.[0] ? 'ISBN ' + e.isbn[0] : '',
          e.key.split('/').pop(),
        ]
          .filter(Boolean)
          .join(' · '),
        provider: 'Open Library',
        url: base + e.key,
        rights: unknown(
          'Provider terms apply. Lending, accessible formats and previews depend on your account and location.',
        ),
      })),
    },
  ]
}
// Cache metadata only. Throttle all requests, including descriptions, through one queue.
const memory = new Map<string, { expires: number; value: any }>(),
  pending = new Map<string, Promise<any>>()
let queue = Promise.resolve(),
  next = 0
function cached(url: string, signal: AbortSignal) {
  const key = 'btp:ol:v2:' + url
  let hit = memory.get(key)
  try {
    hit ??= JSON.parse(sessionStorage.getItem(key) || 'null')
  } catch {}
  if (hit && hit.expires > Date.now()) return Promise.resolve(hit.value)
  if (pending.has(key)) return pending.get(key)!
  const job = queue
    .then(async () => {
      signal.throwIfAborted()
      if (next - Date.now() > 3000) throw Error('Open Library rate limit')
      await new Promise((r) => setTimeout(r, Math.max(0, next - Date.now())))
      signal.throwIfAborted()
      next = Date.now() + 1200
      const res = await fetch(url, {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(14000),
      })
      if (res.status === 429) {
        const retry = res.headers.get('retry-after') || ''
        next = Math.max(
          Date.now() + 60000,
          Number(retry)
            ? Date.now() + Number(retry) * 1000
            : Date.parse(retry) || 0,
        )
      }
      if (!res.ok) throw Error('Open Library ' + res.status)
      const value = await res.json()
      if (
        !value ||
        typeof value !== 'object' ||
        (url.includes('/search.json') && !Array.isArray(value.docs))
      )
        throw Error('Invalid provider response')
      const item = { value, expires: Date.now() + 3600000 }
      if (memory.size >= 80) memory.delete(memory.keys().next().value!)
      memory.set(key, item)
      try {
        sessionStorage.setItem(key, JSON.stringify(item))
      } catch {}
      return value
    })
    .finally(() => pending.delete(key))
  queue = job.then(
    () => {},
    () => {},
  )
  pending.set(key, job)
  return job
}
export async function searchOpen(
  f: Filters,
  page: number,
  signal: AbortSignal,
) {
  const data = await cached(searchURL(f, page), signal)
  return {
    items: (data.docs as Doc[]).flatMap(fromOpenLibrary),
    total: Number(data.numFound || 0),
  }
}
export async function description(key: string, signal: AbortSignal) {
  if (!/^\/works\/OL\d+W$/.test(key)) throw Error('Invalid work')
  const data = await cached(base + key + '.json', signal)
  const value = data.description?.value ?? data.description
  return typeof value === 'string' ? value : ''
}
