export const statuses = [
  'READ_NOW',
  'BORROW',
  'PREVIEW',
  'EXTERNAL',
  'UNAVAILABLE',
] as const
export type Status = (typeof statuses)[number]
export type Provider =
  | 'Library'
  | 'Project Gutenberg'
  | 'Standard Ebooks'
  | 'Open Library'
export type Rights = {
  india: 'Reviewed' | 'Unverified'
  download: boolean
  store: boolean
  redistribute: boolean
  notice: string
}
export type Edition = {
  id: string
  provider: Provider
  format: string
  language: string
  status: Status
  url: string
  rights: Rights
  info?: string
  isbn?: string[]
  asset?: string
  digest?: string
}
export type Book = {
  id: string
  title: string
  author: string
  year: number
  genre: string
  description: string
  chapters: string[]
  cover?: string
  editions: Edition[]
  workKey?: string
  pg?: string
  issued?: string
}
export const unknown = (notice: string): Rights => ({
  india: 'Unverified',
  download: false,
  store: false,
  redistribute: false,
  notice,
})
export const display = (status: Status) => status.replace('_', ' ')
export const language = (code: string) => {
  const map: Record<string, string> = {
    eng: 'en',
    fre: 'fr',
    fra: 'fr',
    ger: 'de',
    deu: 'de',
    ita: 'it',
    spa: 'es',
    rus: 'ru',
    mal: 'ml',
    hin: 'hi',
    tam: 'ta',
    por: 'pt',
    chi: 'zh',
    dut: 'nl',
    jpn: 'ja',
    fin: 'fi',
    swe: 'sv',
    pol: 'pl',
    tel: 'te',
    ara: 'ar',
    hun: 'hu',
    lat: 'la',
    gre: 'el',
    ell: 'el',
    ben: 'bn',
    zho: 'zh',
    nld: 'nl',
  }
  return map[code] || code
}
const languages = new Intl.DisplayNames(['en'], { type: 'language' })
export function languageName(c: string) {
  try {
    return c
      .split(',')
      .map((v) => languages.of(language(v)) || v)
      .join(', ')
  } catch {
    return 'Unspecified'
  }
}
export const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Mark}/gu, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
export const isbn = (s: string) => s.replace(/[\s-]/g, '').toUpperCase()
export type Filters = {
  term: string
  field: string
  lang: string
  format: string
  status: string
  source: string
  sort: string
}
export const initial: Filters = {
  term: '',
  field: 'All fields',
  lang: '',
  format: '',
  status: '',
  source: '',
  sort: 'Popular',
}
export function matches(b: Book, f: Filters) {
  const { term, field } = f
  if (!term) return true
  if (field === 'ISBN' || /^(?:\d{9}[0-9X]|\d{13})$/.test(isbn(term)))
    return b.editions.some((e) => e.isbn?.includes(isbn(term)))
  const t = normalize(
    field === 'Title'
      ? b.title
      : field === 'Author'
        ? b.author
        : field === 'Subject'
          ? b.genre
          : [
              b.title,
              b.author,
              b.genre,
              ...b.editions.map((e) => languageName(e.language)),
            ].join(' '),
  )
  return normalize(term)
    .split(' ')
    .every((w) => t.includes(w))
}
export function filterBook(b: Book, f: Filters): Book[] {
  const editions = b.editions.filter(
    (e) =>
      (!f.source || f.source === e.provider) &&
      (!f.format || e.format === f.format) &&
      (!f.status || f.status === e.status) &&
      (!f.lang || e.language.split(',').map(language).includes(f.lang)),
  )
  return editions.length ? [{ ...b, editions }] : []
}
export function mergeBooks(items: Book[]) {
  const result: Book[] = [],
    index = new Map<string, Book>()
  for (const b of items) {
    const author = normalize(b.author)
    const keys = [
      'id:' + b.id,
      ...(b.workKey ? ['ol:' + b.workKey] : []),
      ...(b.pg ? ['pg:' + b.pg] : []),
    ]
    if (author && author !== 'unknown' && author !== 'anonymous')
      keys.push('ta:' + normalize(b.title) + '|' + author)
    const found = keys.map((k) => index.get(k)).find(Boolean)
    const item = found || { ...b, editions: [] as Edition[] }
    if (!found) result.push(item)
    item.cover ||= b.cover
    item.description ||= b.description
    item.workKey ||= b.workKey
    item.pg ||= b.pg
    for (const e of b.editions)
      if (
        !item.editions.some(
          (x) =>
            x.id === e.id ||
            (x.provider === e.provider &&
              x.format === e.format &&
              x.url === e.url),
        )
      )
        item.editions.push(e)
    for (const k of keys) index.set(k, item)
  }
  return result
}
