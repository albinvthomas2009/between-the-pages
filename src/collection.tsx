import { useState, useEffect } from 'react'
import { display, languageName, type Edition } from './catalog/model'
import { resolve } from './catalog/registry'
import { summary } from './catalog/providers'
import { description } from './catalog/openlibrary'
export { Collection } from './catalog/Discovery'
import {
  Bookmark,
  Heart,
  BookOpen,
  Users,
  ExternalLink,
  MessageCircle,
} from 'lucide-react'
import { books, bookFor, write, type Book, time } from './data'
import { useApp, Modal, Cover, Select } from './ui'
export function Grid({ list, format }: { list: Book[]; format?: string }) {
  const { details, d } = useApp()
  return list.length ? (
    <div className="grid">
      {list.map((b) => {
        const p = d.reader_progress.find(
          (p) =>
            bookFor(p.edition).id === b.id &&
            (!format || p.edition.endsWith(format.toLowerCase())),
        )
        return (
          <button className="card" key={b.id} onClick={() => details(b)}>
            <Cover book={b} />
            <h3>{b.title}</h3>
            <span>{b.author}</span>
            <small>
              {[...new Set(b.editions.map((e) => display(e.status)))].join(
                ' · ',
              ) || 'UNAVAILABLE'}
            </small>
            {p && b.editions.some((e) => e.id === p.edition) && (
              <span className="readProgress">{p.position.percent}% read</span>
            )}
          </button>
        )
      })}
    </div>
  ) : (
    <p className="empty">
      No books here yet. Try another filter or visit the library.
    </p>
  )
}
export function Home() {
  const { me, friend, d, go, open, live, online } = useApp()
  const recent = d.reader_progress[0],
    b = bookFor(recent?.edition || '1342')
  const quote = d.messages
    .slice()
    .reverse()
    .find((m) => m.edition && m.body)
  return (
    <div className="wrap">
      <section className="banner">
        <div className="eyebrow">Your private library</div>
        <h1>
          Welcome back, <em>{me.name}.</em>
        </h1>
        <button className="gold" onClick={() => go('Reading Room')}>
          <BookOpen size={18} />
          Open reading room
        </button>
      </section>
      <div className="homeRow">
        <section className="currentBook panel">
          <Cover book={b} />
          <div>
            <div className="eyebrow">
              {recent ? 'Continue reading' : 'A place to begin'}
            </div>
            <h2>{b.title}</h2>
            <p>{b.author}</p>
            {recent && (
              <>
                <progress value={recent.position.percent} max="100" />
                <p>
                  {recent.position.label} · {recent.position.percent}%
                </p>
              </>
            )}
            <button
              className="primary"
              onClick={() => open(recent?.edition || b.id + '.epub')}
            >
              {recent ? 'Resume reading' : 'Start reading'}
            </button>
          </div>
        </section>
        <section className="panel conversation">
          <div className="row">
            <span className={'dot ' + (online ? 'on' : '')} />
            <b>{friend?.name || 'Second reader'}</b>
            <small>{online ? 'Online' : 'Offline'}</small>
          </div>
          <p>
            {live?.edition
              ? (online ? 'Reading ' : 'Last read ') +
                bookFor(live.edition).title +
                ' · ' +
                (live.position?.label || 'Opening')
              : 'No reading activity shared yet.'}
          </p>
          <hr />
          <div className="eyebrow">Recently shared</div>
          {quote ? (
            <button
              className="quote"
              onClick={() => open(quote.edition!, quote.position)}
            >
              “{quote.body?.slice(0, 130)}”
              <small>{bookFor(quote.edition!).title}</small>
            </button>
          ) : (
            <p>Select a passage in the reading room to share it here.</p>
          )}
          <button className="line" onClick={() => go('Reading Room')}>
            <MessageCircle size={17} />
            Reading room
          </button>
        </section>
      </div>
      <div className="sectionTitle">
        <h2>{recent ? 'Recently read' : 'From the library'}</h2>
        <button className="line" onClick={() => go('Library')}>
          View library
        </button>
      </div>
      <Grid
        list={
          recent
            ? [...new Set(d.reader_progress.map((p) => bookFor(p.edition)))]
            : books.slice(0, 6)
        }
      />
    </div>
  )
}
export function Details({ b, close }: { b: Book; close: () => void }) {
  const { d, me, open, tryWrite } = useApp()
  const [desc, setDesc] = useState(b.description),
    [failure, error] = useState(false),
    [attempt, retry] = useState(0)
  useEffect(() => {
    const ac = new AbortController()
    if (b.description) return
    error(false)
    async function get() {
      const text = b.pg
        ? await summary(b.pg)
        : b.workKey
          ? await description(b.workKey, ac.signal)
          : ''
      if (!ac.signal.aborted)
        setDesc(text || b.genre || 'No description supplied by the provider.')
    }
    get().catch(() => {
      if (!ac.signal.aborted) error(true)
    })
    return () => ac.abort()
  }, [b, attempt])
  return (
    <Modal close={close} title={b.title}>
      <div className="details">
        <Cover book={b} />
        <div>
          <div className="eyebrow">
            {[b.genre.split('; ').slice(0, 2).join(' · '), b.year || '']
              .filter(Boolean)
              .join(' · ')}
          </div>
          <h2>{b.title}</h2>
          <p>
            {b.author} ·{' '}
            {[...new Set(b.editions.map((e) => languageName(e.language)))].join(
              ', ',
            )}
          </p>
          {b.pg && !b.description && desc && (
            <small>Project Gutenberg catalogue summary</small>
          )}
          <div className="description">
            {failure ? (
              <button className="line" onClick={() => retry(attempt + 1)}>
                Retry description
              </button>
            ) : (
              desc || 'Loading description…'
            )}
          </div>
        </div>
      </div>
      {books.some((book) => book.id === b.id) && (
        <div className="row actions">
          {(['Saved', 'Favourites', 'Together'] as const).map((kind, i) => {
            const val = d.shelf.some(
                (r) =>
                  r.work_id === b.id &&
                  r.user_id === me.user_id &&
                  r.kind === kind,
              ),
              Icon = [Bookmark, Heart, Users][i]
            return (
              <button
                key={kind}
                aria-pressed={val}
                className={val ? 'primary' : 'line'}
                onClick={() =>
                  tryWrite(
                    write(
                      'shelf',
                      { user_id: me.user_id, work_id: b.id, kind },
                      val,
                    ),
                  )
                }
              >
                <Icon size={16} />
                {['Save', 'Favourite', 'Read together'][i]}
              </button>
            )
          })}
        </div>
      )}
      <hr />
      <div className="eyebrow">Editions & access</div>
      {b.editions.map((e) => (
        <div key={e.id} className="edition">
          <div>
            <strong>
              {e.provider} ·{' '}
              {e.format === 'Provider' ? 'Provider edition' : e.format}
            </strong>
            <small>
              {display(e.status)} · {languageName(e.language)}
            </small>
            {e.info && <p className="meta">{e.info}</p>}
          </div>
          {resolve(e.id) && e.status === 'READ_NOW' ? (
            <button className="primary" onClick={() => open(e.id)}>
              {d.reader_progress.some((p) => p.edition === e.id)
                ? 'Resume'
                : 'Read'}{' '}
              {e.format}
            </button>
          ) : (
            <a className="out" href={e.url} target="_blank" rel="noreferrer">
              {action(e)} <ExternalLink />
            </a>
          )}
          <details>
            <summary>Source and rights</summary>
            <p className="meta">{e.rights.notice}</p>
            <p className="meta">
              India · {e.rights.india}.{' '}
              Download {e.rights.download ? 'permitted' : 'unverified'} · storage{' '}
              {e.rights.store ? 'permitted' : 'unverified'} · redistribution{' '}
              {e.rights.redistribute ? 'permitted' : 'unverified'}.
            </p>
            <a href={e.url} target="_blank" rel="noreferrer">
              {new URL(e.url).hostname} <ExternalLink />
            </a>
          </details>
        </div>
      ))}
      <p className="meta">
        External access may vary by region, account and edition. Provider
        metadata does not grant permission to copy a book.
      </p>
    </Modal>
  )
}
function action(e: Edition) {
  return e.status === 'BORROW'
    ? 'Check borrowing'
    : e.status === 'PREVIEW'
      ? 'View preview'
      : e.status === 'EXTERNAL'
        ? 'Open provider'
        : 'View record'
}
export function Shelf() {
  const { d, me, open, tryWrite, friend } = useApp(),
    [tab, set] = useState('Saved')
  const list = books.filter((b) =>
    d.shelf.some((s) => s.kind === tab && s.work_id === b.id),
  )
  return (
    <div className="wrap">
      <h1>Our shelf</h1>
      <div className="seg shelf">
        {[
          'Saved',
          'Favourites',
          'Together',
          'History',
          'Bookmarks',
          'Passages',
        ].map((t) => (
          <button
            className={tab === t ? 'active' : ''}
            onClick={() => set(t)}
            key={t}
          >
            {t}
          </button>
        ))}
      </div>
      {['Saved', 'Favourites', 'Together'].includes(tab) ? (
        <>
          {tab === 'Together' && (
            <p>
              Books added to your shared reading list by you or{' '}
              {friend?.name || 'your friend'}.
            </p>
          )}
          <Grid list={list} />
        </>
      ) : (
        <>
          {(tab === 'History'
            ? d.reader_progress
            : tab === 'Bookmarks'
              ? [...d.bookmarks].reverse()
              : [...d.highlights].reverse()
          ).map((m) => (
            <div key={'id' in m ? m.id : m.edition} className="panel entry">
              <button onClick={() => open(m.edition, m.position)}>
                <h3>{bookFor(m.edition).title}</h3>
                {'body' in m && <p>“{m.body}”</p>}
                <small>
                  {m.edition.split('.')[1].toUpperCase()} · {m.position.label} ·{' '}
                  {time('created_at' in m ? m.created_at : m.updated_at)}
                </small>
              </button>
              {'id' in m && (
                <button
                  className="line"
                  onClick={() =>
                    tryWrite(
                      write(
                        m.body ? 'highlights' : 'bookmarks',
                        { id: m.id, user_id: me.user_id },
                        true,
                      ),
                    )
                  }
                >
                  Remove
                </button>
              )}
            </div>
          ))}
          {!(
            tab === 'History'
              ? d.reader_progress
              : tab === 'Bookmarks'
                ? d.bookmarks
                : d.highlights
          ).length && (
            <p className="empty">
              Your {tab.toLowerCase()} will appear here as you read.
            </p>
          )}
        </>
      )}
    </div>
  )
}
