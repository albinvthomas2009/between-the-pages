import { asset } from '../asset.ts'
import {
  type Book,
  type Filters,
  normalize,
  languageName,
  unknown,
} from './model.ts'
import releases from './releases.json' with { type: 'json' }
export const standard: Book[] = releases.map((item) => ({
  id: 'se:' + item.url.split('/ebooks/')[1],
  title: item.title,
  author: item.author,
  year: 0,
  genre: item.genre,
  description: item.description,
  issued: item.issued,
  chapters: [],
  editions: [
    {
      id: 'se:' + item.url.split('/ebooks/')[1],
      format: 'EPUB',
      provider: 'Standard Ebooks',
      status: 'EXTERNAL',
      language: 'en',
      url: item.url,
      info: 'New releases · ' + item.issued,
      rights: unknown(item.rights),
    },
  ],
}))
export type Row = [
  number,
  string,
  string,
  string,
  string,
  string,
  number,
  string,
]
export function gutenberg([
  n,
  title,
  author,
  lang,
  subjects,
  formats,
  ,
  issued,
]: Row): Book {
  return {
    id: 'pg:' + n,
    pg: String(n),
    title,
    author,
    year: 0,
    issued,
    genre: subjects,
    description: '',
    chapters: [],
    editions: formats
      .split(',')
      .map((format) => ({
        id: 'pg:' + n + ':' + format,
        format,
        language: lang,
        status: 'EXTERNAL',
        url: 'https://www.gutenberg.org/ebooks/' + n,
        provider: 'Project Gutenberg',
        info: 'Ebook #' + n + ' · ' + issued,
        rights: unknown(
          'Listed as public domain in the US. Check Indian rights for this particular edition before use.',
        ),
      })),
  }
}
export function pgSearch(rows: Row[], f: Filters, limit: number) {
  const out: Book[] = []
  const words = normalize(f.term).split(' ').filter(Boolean)
  if (f.field === 'ISBN' && words.length) return { out, more: false }
  const langs = new Map<string, string>()
  for (const row of rows) {
    const [, title, author, lang, genre, formats] = row
    if (
      (f.lang && !lang.split(',').includes(f.lang)) ||
      (f.format && !formats.split(',').includes(f.format))
    )
      continue
    if (words.length) {
      if (!langs.has(lang)) langs.set(lang, languageName(lang))
      const str = normalize(
        f.field === 'Title'
          ? title
          : f.field === 'Author'
            ? author
            : f.field === 'Subject'
              ? genre
              : [title, author, genre, langs.get(lang)].join(' '),
      )
      if (!words.every((w) => str.includes(w))) continue
    }
    if (out.length === limit) return { out, more: true }
    out.push(gutenberg(row))
  }
  return { out, more: false }
}
export async function unpack(file: string) {
  const res = await fetch(asset('/catalog/' + file + '.bin'), {
    mode: 'same-origin',
    redirect: 'error',
    signal: AbortSignal.timeout(45000),
  })
  if (!res.ok || !res.body) throw Error('Catalogue unavailable')
  return new Response(
    res.body.pipeThrough(new DecompressionStream('gzip')),
  ).json()
}
const summaries = new Map<number, Record<string, string>>()
export async function summary(id: string) {
  if (!/^\d+$/.test(id)) return ''
  const block = Math.floor(+id / 1000)
  const data = summaries.get(block) || (await unpack('summary-' + block))
  if (summaries.size >= 4 && !summaries.has(block))
    summaries.delete(summaries.keys().next().value!)
  summaries.set(block, data)
  return data[id] || ''
}
