import { useEffect, useState } from 'react'
import { Search } from 'lucide-react'
import { Select, useApp } from '../ui'
import { Grid } from '../collection'
import { books } from './registry'
import { filterBook, initial, isbn, matches, type Filters } from './model'
import './catalog.css'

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
    [page, step] = useState(1)
  useEffect(() => {
    const timer = setTimeout(() => {
      step(1)
      apply({ ...input, term: input.term.trim() })
    }, 300)
    return () => clearTimeout(timer)
  }, [input])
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
  const all = readable
    .filter(b => !f.source || f.source === 'Library' ||
      b.editions.some(e => e.url.startsWith(f.source === 'Standard Ebooks'
        ? 'https://standardebooks.org/' : 'https://www.gutenberg.org/')))
    .flatMap(b => filterBook(b, {...f, source: '', status:'READ_NOW'}))
  if (f.sort === 'Title') all.sort((a, b) => a.title.localeCompare(b.title))
  const busy = input.term.trim() !== f.term
  const visible = all.slice(0, page * 24)
  const canLoad = all.length > visible.length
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
          ]}
          value={input.format}
          onChange={(s) => update('format', s)}
        />
        <Select
          label="Availability"
          options={[
            ['', 'All access'],
            ['READ_NOW', 'Read now'],
          ]}
          value={input.status}
          onChange={(s) => update('status', s)}
        />
      </div>
      <div className="providerNote">
        <p className="meta">
          Every edition here opens in the reading room.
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
      {f.field === 'ISBN' && !/^(?:\d{9}[0-9X]|\d{13})$/.test(isbn(f.term)) && (
        <p>Enter all 10 or 13 digits of the ISBN.</p>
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
      {canLoad && !busy && (
        <button className="line load" onClick={() => step(page + 1)}>Load more books</button>
      )}
    </div>
  )
}
