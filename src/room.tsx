import { useEffect, useRef, useState } from 'react'
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  Users,
  SlidersHorizontal,
  Share2,
  X,
  Highlighter,
  BookOpen,
} from 'lucide-react'
import Chat from './chat'
import { PdfReader, EpubReader, type Controls, type Selection } from './reader'
import { useApp, Modal, Select, Appearance } from './ui'
import {
  books,
  bookFor,
  resolve,
  type Position,
  type Session,
  write,
  timestamp,
} from './data'
import './textlayer.css'
type Target = { edition: string; position?: Position; seq: number }
export default function Room({
  target,
  publish,
}: {
  target: Target
  publish: (v: Partial<Session>) => void
}) {
  const { me, d, live, online, friend, tryWrite, save, notify } = useApp()
  const [together, mode] = useState(false),
    [follow, sync] = useState(false),
    [chat, talk] = useState(() => window.innerWidth >= 960),
    [style, settings] = useState(false)
  const [current, choose] = useState(target),
    [sel, select] = useState<Selection>(),
    [pos, place] = useState<Position>(),
    [index, idx] = useState(0),
    [max, total] = useState(0)
  const control = useRef<Controls | null>(null),
    pending = useRef(Promise.resolve()),
    last = useRef(''),
    external = useRef(target.seq)
  const shared = d.private_spaces[0].edition
  const edition = current.edition,
    b = bookFor(edition),
    pdf = resolve(edition)?.edition.format === 'PDF',
    prefs = me.prefs
  const same = live?.edition === edition
  const start = useRef(
    current.position ||
      d.reader_progress.find((p) => p.edition === edition)?.position,
  )
  const marks = d.highlights.filter((h) => h.edition === edition),
    bookmark = d.bookmarks.find(
      (h) => h.edition === edition && h.position.loc === pos?.loc,
    )
  function change(ed: string, p?: Position) {
    if (!resolve(ed)) return notify('Edition unavailable.')
    start.current =
      p || d.reader_progress.find((r) => r.edition === ed)?.position
    last.current = ''
    place(undefined)
    total(0)
    idx(0)
    select(undefined)
    sync(false)
    choose({ edition: ed, position: p, seq: Date.now() })
  }
  function jump(ed: string, p?: Position) {
    if (together && ed !== shared) mode(false)
    change(ed, p)
    if (innerWidth < 960) talk(false)
  }
  useEffect(() => {
    if (external.current !== target.seq) {
      external.current = target.seq
      jump(target.edition, target.position)
    }
  }, [target.seq])
  useEffect(() => {
    if (together && shared && shared !== edition) change(shared)
  }, [together, shared])
  useEffect(() => {
    if (
      follow &&
      online &&
      same &&
      live?.position?.loc &&
      live.position.loc !== pos?.loc
    )
      control.current?.jump(live.position.loc)
  }, [live?.position?.loc, follow, online, same])
  useEffect(() => {
    if (!pos) return
    const timer = window.setTimeout(
      () => publish({ edition, position: pos, together }),
      100,
    )
    return () => clearTimeout(timer)
  }, [edition, pos?.loc, together])
  function report(p: Position, i: number, n: number) {
    idx(i)
    total(n)
    place(p)
    const key = edition + p.loc
    if (last.current === key) return
    last.current = key
    pending.current = pending.current
      .then(() =>
        write('reader_progress', {
          edition,
          position: p,
          updated_at: timestamp(),
          user_id: me.user_id,
        }),
      )
      .catch(() => {
        last.current = ''
        notify('Progress could not be saved. Check your connection.')
      })
  }
  async function pick(ed: string) {
    if (!resolve(ed)) return notify('Choose a readable edition.')
    if (together) {
      try {
        await write('private_spaces', { id: 1, edition: ed })
      } catch {
        return notify('Could not change the shared book.')
      }
    }
    change(ed)
  }
  async function join() {
    const ed =
      online && live?.together && live.edition
        ? shared || live.edition
        : edition
    if (!resolve(ed)) return notify('The shared edition is unavailable.')
    try {
      if (ed !== shared) await write('private_spaces', { id: 1, edition: ed })
      mode(true)
      if (ed !== edition) change(ed)
    } catch {
      notify('Could not join. Please retry.')
    }
  }
  function manual() {
    sync(false)
    select(undefined)
  }
  function mark(kind: 'bookmarks' | 'highlights' | 'messages', s?: Selection) {
    const position = s?.position || pos
    if (!position) return
    if (s && s.body.length > 6000)
      return notify('Select a shorter passage (up to 6,000 characters).')
    const remove = kind === 'bookmarks' && !!bookmark
    const row = {
      id: remove ? bookmark!.id : crypto.randomUUID(),
      user_id: me.user_id,
      edition,
      position,
      ...(s
        ? { body: s.body }
        : kind === 'messages'
          ? { body: 'Meet me here' }
          : {}),
    }
    tryWrite(
      write(kind, row, remove),
      remove
        ? 'Bookmark removed'
        : kind === 'messages'
          ? 'Shared in conversation'
          : kind === 'bookmarks'
            ? 'Bookmark saved'
            : 'Passage saved',
    )
    if (kind === 'messages') talk(true)
    select(undefined)
  }
  const Reader = pdf ? PdfReader : EpubReader
  return (
    <main className={'room ' + prefs.theme + (chat ? ' chatting' : '')}>
      <div className="roomTop">
        <div className="row picker">
          <BookOpen size={19} />
          <Select
            label="Change book"
            options={books.map((v) => [v.id, v.title])}
            value={b.id}
            onChange={(id) => {
              const opts = bookFor(id).editions.filter((e) => resolve(e.id))
              const match =
                opts.find((e) => e.format === (pdf ? 'PDF' : 'EPUB')) || opts[0]
              if (match) void pick(match.id)
            }}
          />
          <Select
            label="Edition"
            options={b.editions
              .filter((e) => resolve(e.id))
              .map((e) => e.format)}
            value={pdf ? 'PDF' : 'EPUB'}
            onChange={(f) => {
              const match = b.editions.find(
                (e) => e.format === f && resolve(e.id),
              )
              if (match) void pick(match.id)
            }}
          />
        </div>
        <div className="seg">
          <button
            className={!together ? 'active' : ''}
            onClick={() => {
              mode(false)
              sync(false)
            }}
          >
            Independently
          </button>
          <button className={together ? 'active' : ''} onClick={join}>
            <Users size={16} />
            Together
          </button>
        </div>
        <div className="row tools">
          <button
            title="Appearance"
            aria-label="Appearance"
            className="icon"
            onClick={() => settings(true)}
          >
            <SlidersHorizontal />
          </button>
          <button
            title="Bookmark"
            aria-label="Bookmark"
            disabled={!pos}
            className="icon"
            onClick={() => mark('bookmarks')}
          >
            <Bookmark fill={bookmark ? 'currentColor' : 'none'} />
          </button>
          <button
            title="Share this location"
            aria-label="Share this location"
            disabled={!pos}
            className="icon"
            onClick={() => mark('messages')}
          >
            <Share2 />
          </button>
          <button
            className="icon"
            aria-label="Conversation"
            onClick={() => talk(!chat)}
          >
            <MessageCircle />
          </button>
        </div>
      </div>
      <div className="workspace">
        <section className="reading">
          {(together || (online && live?.together)) && (
            <div className="presence">
              {online && live?.edition
                ? friend?.name +
                  ' · ' +
                  bookFor(live.edition).title +
                  ' · ' +
                  (live.position?.label || 'Opening')
                : 'Waiting for your friend'}
              {together && same && online && (
                <label>
                  <input
                    type="checkbox"
                    checked={follow}
                    onChange={(e) => sync(e.target.checked)}
                  />{' '}
                  Follow friend
                </label>
              )}
              {!together && online && (
                <button className="line" onClick={join}>
                  Join
                </button>
              )}
            </div>
          )}
          <div className="pageBox" style={{ maxWidth: prefs.width }}>
            {!resolve(edition) ? (
              <p role="alert">
                Edition unavailable. Choose another book above.
              </p>
            ) : (
              <Reader
                key={edition + current.seq}
                {...{
                  edition,
                  prefs,
                  start: start.current,
                  marks,
                  control,
                  select,
                  report,
                }}
              />
            )}
          </div>
          {sel && (
            <div className="selection">
              <button onClick={() => mark('highlights', sel)}>
                <Highlighter size={16} />
                Highlight
              </button>
              <button onClick={() => mark('messages', sel)}>
                <Share2 size={16} />
                Share with friend
              </button>
              <button
                aria-label="Close selection"
                onClick={() => select(undefined)}
              >
                <X size={16} />
              </button>
            </div>
          )}
          <footer>
            <button
              className="icon"
              aria-label="Previous page"
              onClick={() => {
                manual()
                control.current?.move(-1)
              }}
            >
              <ChevronLeft />
            </button>
            {pdf ? (
              <form
                key={index}
                onSubmit={(e) => {
                  e.preventDefault()
                  manual()
                  control.current?.jump(
                    String(new FormData(e.currentTarget).get('p')),
                  )
                }}
              >
                Page{' '}
                <input
                  aria-label="Page"
                  name="p"
                  type="number"
                  min="1"
                  max={max || 1}
                  defaultValue={index + 1}
                />{' '}
                of {max}
              </form>
            ) : (
              <Select
                label="Chapter"
                value={String(index)}
                options={b.chapters.map((c, i) => [String(i), c])}
                onChange={(n) => {
                  manual()
                  control.current?.jump('c' + n + '.xhtml')
                }}
              />
            )}
            <small>{pos?.percent || 0}%</small>
            <button
              className="icon"
              aria-label="Next page"
              onClick={() => {
                manual()
                control.current?.move(1)
              }}
            >
              <ChevronRight />
            </button>
          </footer>
        </section>
        <Chat jump={jump} close={() => talk(false)} />
      </div>
      {style && (
        <Modal close={() => settings(false)} title="Appearance">
          <h2>Appearance</h2>
          <Appearance
            prefs={prefs}
            change={(patch) => save({ prefs: { ...prefs, ...patch } })}
            pdf={pdf}
          />
          {pdf && (
            <p>
              PDFs keep their printed typeface. Switch to EPUB to change fonts.
            </p>
          )}
        </Modal>
      )}
    </main>
  )
}
