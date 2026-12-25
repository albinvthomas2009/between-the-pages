import { useEffect, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { Select, useApp } from '../ui'
import { Grid } from '../collection'
import { books } from './registry'
import {
  statuses,
  display,
  filterBook,
  initial,
  isbn,
  matches,
  mergeBooks,
  type Filters,
  type Book,
} from './model'
import { searchOpen, pageSize } from './openlibrary'
import { standard } from './providers'
import './catalog.css'

let thread: Worker | undefined
let request = 0
const languageOptions: [string, string][] = [
  ['', 'All languages'],
  ['en', 'English'],
  ['ml', 'Malayalam'],
  ['hi', 'Hindi'],
  ['ta', 'Tamil'],
  ['te', 'Telugu'],
  ['bn', 'Bengali'],
  ['fr', 'French'],
  ['de', 'German'],
  ['es', 'Spanish'],
  ['it', 'Italian'],
  ['fi', 'Finnish'],
  ['nl', 'Dutch'],
  ['pt', 'Portuguese'],
  ['zh', 'Chinese'],
  ['ja', 'Japanese'],
  ['ru', 'Russian'],
  ['ar', 'Arabic'],
  ['la', 'Latin'],
  ['hu', 'Hungarian'],
  ['el', 'Greek'],
  ['sv', 'Swedish'],
  ['pl', 'Polish'],
]
export function Collection() {
  const { d } = useApp()
  const [input, set] = useState(initial),
    [f, apply] = useState(initial),
    [page, step] = useState(1),
    [retry, again] = useState(0)
  const [pg, index] = useState<Book[]>([]),
    [ol, remote] = useState<Book[]>([]),
    [more, extra] = useState(false),
    [total, hits] = useState(0)
  const [pending, wait] = useState(false),
    [loading, spin] = useState(false),
    [pgError, err] = useState(false),
    [olError, fail] = useState(false)
  const current = useRef(0)
  useEffect(() => {
    if (input === f) return
    const timer = setTimeout(() => {
      step(1)
      index([])
      remote([])
      hits(0)
      extra(false)
      apply({ ...input, term: input.term.trim() })
    }, 380)
    return () => clearTimeout(timer)
  }, [input])
  const numeric = /^(?:\d{9}[0-9X]|\d{13})$/.test(isbn(f.term))
  const usePG =
    (!f.source || f.source === 'Project Gutenberg') &&
    (!f.status || f.status === 'EXTERNAL') &&
    f.format !== 'Provider' &&
    !numeric &&
    f.field !== 'ISBN'
  const useOL =
    (!f.source || f.source === 'Open Library') &&
    f.term.length >= 2 &&
    (!f.format || f.format === 'Provider') &&
    f.status !== 'READ_NOW' &&
    (f.field !== 'ISBN' || numeric)
  useEffect(() => {
    err(false)
    wait(usePG)
    if (!usePG) return
    const id = ++request
    const worker = (thread ??= new Worker(
      new URL('./catalog.worker.ts', import.meta.url),
      { type: 'module' },
    ))
    function onError() {
      err(true)
      wait(false)
      worker.terminate()
      thread = undefined
    }
    worker.onerror = onError
    worker.onmessage = ({ data }) => {
      if (data.id !== id) return
      if (data.error) return onError()
      index(data.out)
      extra(data.more)
      wait(false)
    }
    worker.postMessage({ id, filter: f, limit: page * 24 })
    return () => {
      worker.onmessage = null
      worker.onerror = null
    }
  }, [page, f, retry, usePG])
  useEffect(() => {
    const ac = new AbortController()
    const id = ++current.current
    fail(false)
    spin(useOL)
    if (!useOL) return
    async function run() {
      const out: Book[] = []
      for (let n = 1; n <= page; n++) {
        const { items, total } = await searchOpen(f, n, ac.signal)
        if (ac.signal.aborted) return
        out.push(...items)
        hits(total)
        if (n * pageSize >= total) break
      }
      remote(out)
    }
    run()
      .catch(() => {
        if (!ac.signal.aborted) fail(true)
      })
      .finally(() => {
        if (current.current === id) spin(false)
      })
    return () => ac.abort()
  }, [page, f, retry, useOL])
  function update<K extends keyof Filters>(key: K, v: Filters[K]) {
    set({ ...input, [key]: v })
  }
  const readable = books.filter((b) => matches(b, f))
  if (f.sort === 'Recently added') readable.reverse()
  if (f.sort === 'Popular') {
    const opens = (id: string) =>
      d.reader_progress.filter((p) => p.edition.startsWith(id + '.')).length +
      d.messages.filter((m) => m.edition?.startsWith(id + '.')).length
    readable.sort((a, b) => opens(b.id) - opens(a.id))
  }
  const se = standard.filter((b) => matches(b, f))
  const discovery: Book[] = []
  const rest = f.term ? [...ol, ...se] : se
  for (let i = 0; i < Math.max(rest.length, pg.length); i++) {
    if (rest[i]) discovery.push(rest[i])
    if (pg[i]) discovery.push(pg[i])
  }
  const all = mergeBooks([...readable, ...discovery]).flatMap((b) =>
    filterBook(b, f),
  )
  if (f.sort === 'Title') all.sort((a, b) => a.title.localeCompare(b.title))
  const busy = pending || loading
  const visible = all.slice(0, page * 24)
  const canLoad = all.length > visible.length || more || page * pageSize < total
  return (
    <div className="wrap discover">
      <h1>Library</h1>
      <div className="filters">
        <Select
          label="Search by"
          options={[
            'All fields',
            'Title',
            'Author',
            'ISBN',
            ['Subject', 'Subject or genre'],
          ]}
          value={input.field}
          onChange={(s) => update('field', s)}
        />
        <label className="search">
          <Search />
          <input
            aria-label="Search library"
            maxLength={120}
            type="search"
            placeholder="Title, author, ISBN or genre"
            value={input.term}
            onChange={(e) => update('term', e.target.value)}
          />
        </label>
        <Select
          label="Source"
          options={[
            ['', 'All sources'],
            ['Library', 'Our library'],
            'Project Gutenberg',
            'Standard Ebooks',
            'Open Library',
          ]}
          value={input.source}
          onChange={(s) => update('source', s)}
        />
        <Select
          label="Language"
          options={languageOptions}
          value={input.lang}
          onChange={(s) => update('lang', s)}
        />
        <Select
          label="Format"
          options={[
            ['', 'All formats'],
            'EPUB',
            'PDF',
            'HTML',
            'Text',
            ['Provider', 'Provider edition'],
          ]}
          value={input.format}
          onChange={(s) => update('format', s)}
        />
        <Select
          label="Availability"
          options={[
            ['', 'All access'],
            ...statuses.map((s) => [s, display(s)] as [string, string]),
          ]}
          value={input.status}
          onChange={(s) => update('status', s)}
        />
      </div>
      <div className="providerNote">
        <p className="meta">
          {!input.source || input.source === 'Open Library'
            ? 'Search terms may be sent to Open Library. '
            : ''}
          Choose Read now for editions that open here.
        </p>
        <button className="line" onClick={() => set({ ...initial })}>
          Reset filters
        </button>
      </div>
      <div className="sectionTitle">
        <h2>
          {f.term ? 'Search results' : f.source || 'Browse the collection'}
        </h2>
        <Select
          label="Sort"
          options={['Popular', 'Recently added', 'Title']}
          value={input.sort}
          onChange={(s) => update('sort', s)}
        />
      </div>
      {f.source === 'Open Library' && !useOL && (
        <p>
          Search by at least two characters. For Open Library, choose All
          formats or Provider edition and an external access type.
        </p>
      )}
      {f.field === 'ISBN' && !numeric && (
        <p>Enter all 10 or 13 digits of the ISBN.</p>
      )}
      {useOL && total > 0 && (
        <p className="meta">
          Open Library found {total.toLocaleString()}{' '}
          {total === 1 ? 'work' : 'works'} before filtering. Showing the best
          matching edition per work.
        </p>
      )}
      {(pgError || olError) && (
        <div role="alert" className="providerNote">
          <p>
            {[pgError ? 'Project Gutenberg' : '', olError ? 'Open Library' : '']
              .filter(Boolean)
              .join(' and ')}{' '}
            could not load. Other sources remain available.
          </p>
          <button className="line" onClick={() => again(retry + 1)}>
            Retry
          </button>
        </div>
      )}
      {visible.length > 0 && <Grid list={visible} format={f.format} />}
      {busy && (
        <div
          className="grid skeleton"
          role="status"
          aria-label="Searching catalogues"
        >
          {Array.from({ length: 6 }, (_, i) => (
            <span key={i} />
          ))}
        </div>
      )}
      {!busy && !visible.length && (
        <p className="empty">
          No matches in the editions loaded.{' '}
          {canLoad
            ? 'Load more or broaden your filters.'
            : 'Try a different title, language or source.'}
        </p>
      )}
      {canLoad &&
        !busy &&
        (!olError || more || all.length > visible.length) && (
          <button className="line load" onClick={() => step(page + 1)}>
            Load more books
          </button>
        )}
      <p className="meta">
        Catalogue metadata from{' '}
        <a
          href="https://www.gutenberg.org/ebooks/offline_catalogs.html"
          target="_blank"
          rel="noreferrer"
        >
          Project Gutenberg
        </a>
        ,{' '}
        <a
          href="https://standardebooks.org/feeds"
          target="_blank"
          rel="noreferrer"
        >
          Standard Ebooks
        </a>{' '}
        and{' '}
        <a href="https://openlibrary.org" target="_blank" rel="noreferrer">
          Open Library
        </a>
        . Availability is specific to each edition.
      </p>
    </div>
  )
}
