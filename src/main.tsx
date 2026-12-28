import { privateDelivery } from './catalog/private'
import { bindDelivery, refreshBooks, books } from './catalog/registry'
import { routes, pageFor } from './routes'
import { useEffect, useRef, useState, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { House, LibraryBig, BookOpen, Bookmark, Settings2 } from 'lucide-react'
import '@fontsource-variable/cormorant-garamond'
import '@fontsource-variable/cormorant-garamond/wght-italic.css'
import '@fontsource-variable/literata'
import '@fontsource-variable/literata/wght-italic.css'
import '@fontsource-variable/inter'
import './style.css'
import {
  db,
  demo,
  read,
  write,
  subscribe,
  defaults,
  timestamp,
  resolve,
  type Book,
  type Position,
  type Data,
  type Profile,
} from './data'
import { Logo, Entrance, Login, Settings, Context, type Page } from './ui'
import { Home, Collection, Details, Shelf } from './collection'
const Room = lazy(() => import('./room'))
const tabs = [
  ['Home', House],
  ['Library', LibraryBig],
  ['Reading Room', BookOpen],
  ['Our Shelf', Bookmark],
  ['Settings', Settings2],
] as const
function App() {
  const [uid, auth] = useState<string | null>(
    demo ? sessionStorage.reader || '1' : db ? null : '',
  )
  useEffect(() => {
    if (!db) return
    const client = db
    let current = ''
    const { data } = client.auth.onAuthStateChange((_, s) => {
      const id = s?.user.id || ''
      if (id !== current) {
        current = id
        bindDelivery(id ? privateDelivery(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, async () => {
          const { data: { session } } = await client.auth.getSession()
          return session?.user.id === id ? session.access_token : undefined
        }) : undefined)
      }
      auth(id)
    })
    return () => {
      data.subscription.unsubscribe()
      bindDelivery()
    }
  }, [])
  function logout() {
    if (demo) {
      sessionStorage.reader = uid === '1' ? '2' : '1'
      auth(sessionStorage.reader)
    } else void db?.auth.signOut({ scope: 'local' })
  }
  return uid === null ? (
    <Entrance>
      <p>Opening your library…</p>
    </Entrance>
  ) : !uid ? (
    <Login />
  ) : (
    <Space key={uid} uid={uid} logout={logout} />
  )
}
function Space({ uid, logout }: { uid: string; logout: () => void }) {
  const [d, set] = useState<Data>(),
    [error, fail] = useState(''),
    [page, goto] = useState<Page>(() => pageFor(location.hash)),
    [selected, details] = useState<Book>(),
    [welcome, revisit] = useState(false),
    [toast, show] = useState(''),
    [limit, expand] = useState(100)
  const [target, choose] = useState<{
    edition: string
    position?: Position
    seq: number
  }>()
  const timer = useRef(0),
    last = useRef<string | null>(null)
  function notify(msg: string) {
    show(msg)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => show(''), 3500)
  }
  function tryWrite(p: Promise<unknown>, msg?: string) {
    p.then(() => {
      if (msg) notify(msg)
    }).catch((e) => {
      console.error(e)
      notify('Could not save. Check your connection and retry.')
    })
  }
  useEffect(() => {
    let stopped = false,
      busy = false,
      pending = false
    async function refresh() {
      if (busy) {
        pending = true
        return
      }
      busy = true
      try {
        const next = await read(uid, limit)
        if (stopped) return
        if (!demo) {
          try {
            await refreshBooks()
            fail('')
          } catch {
            fail('Could not refresh book access. Reconnect to retry.')
          }
        }
        if (stopped) return
        const me = next.profiles.find((p) => p.user_id === uid)
        if (!me) {
          set(undefined)
          fail('This account has no invitation to this library.')
          return
        }
        me.prefs = { ...defaults, ...me.prefs }
        const m = next.messages.at(-1)
        if (
          last.current !== null &&
          m &&
          m.id !== last.current &&
          m.user_id !== uid &&
          me.prefs.alerts
        )
          notify(
            'New message from ' +
              (next.profiles.find((p) => p.user_id === m.user_id)?.name ||
                'your friend'),
          )
        last.current = m?.id || ''
        set(next)
        if (demo) fail('')
      } catch {
        if (!stopped)
          fail('Could not refresh your library. Check your connection.')
      } finally {
        busy = false
        if (pending && !stopped) {
          pending = false
          void refresh()
        }
      }
    }
    const stop = subscribe(refresh)
    void refresh()
    return () => {
      stopped = true
      stop()
    }
  }, [uid, limit])
  const me = d?.profiles.find((p) => p.user_id === uid)
  const activity = useRef<{
    edition?: string
    position?: Position
    together?: boolean
  }>({})
  const ready = !!me && me.prefs.activity
  const beat = () =>
    write('reading_sessions', {
      user_id: uid,
      edition: null,
      position: null,
      together: false,
      ...(ready ? activity.current : {}),
      updated_at: ready ? timestamp() : new Date(0).toISOString(),
    })
  useEffect(() => {
    if (!me) return
    void beat().catch(() => fail('Could not update reading status.'))
    if (!ready) return
    const clock = setInterval(() => void beat().catch(() => {}), 20000)
    return () => clearInterval(clock)
  }, [ready, !!me])
  useEffect(() => {
    const navigate = () => go(pageFor(location.hash), false)
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  })
  if (!d || !me)
    return (
      <Entrance>
        <p>{error || 'Opening your library…'}</p>
        {error && (
          <>
            <button className="gold" onClick={() => location.reload()}>
              Retry
            </button>{' '}
            <button onClick={logout}>Sign out</button>
          </>
        )}
      </Entrance>
    )
  const friend = d.profiles.find((p) => p.user_id !== uid),
    live = d.reading_sessions.find((s) => s.user_id !== uid),
    online = !!live && Date.now() - Date.parse(live.updated_at) < 55000
  function save(patch: Partial<Profile>) {
    tryWrite(
      write('profiles', { user_id: uid, ...patch }),
      patch.name ? 'Name saved' : undefined,
    )
  }
  function go(p: Page, push = true) {
    if (push && location.hash !== routes[p]) {
      history.pushState(null, '', routes[p])
    }
    if (p !== 'Reading Room') {
      choose(undefined)
      if (activity.current.together) {
        activity.current.together = false
        if (ready) tryWrite(beat())
      }
    }
    goto(p)
    details(undefined)
    window.scrollTo(0, 0)
  }
  function open(edition: string, position?: Position) {
    if (!resolve(edition))
      return notify(
        'This edition is unavailable. Choose an authorised copy in Library.',
      )
    choose({ edition, position, seq: Date.now() })
    go('Reading Room')
  }
  const recent = d.reader_progress.filter(p => resolve(p.edition)).sort((a, b) =>
    b.updated_at.localeCompare(a.updated_at),
  )[0]
  const roomTarget = target || {
    edition: recent?.edition || (resolve('1342.epub') ? '1342.epub' : books[0]?.editions[0]?.id || ''),
    seq: 0,
  }
  const isWelcome = !me.welcomed || welcome
  return (
    <Context.Provider
      value={{
        me,
        d,
        friend,
        live,
        online,
        go,
        open,
        details,
        notify,
        save,
        tryWrite,
        more: () => expand((n) => n + 100),
        limit,
      }}
    >
      {isWelcome ? (
        <Entrance
          enter={() => {
            if (!me.welcomed) save({ welcomed: true })
            revisit(false)
          }}
        />
      ) : (
        <>
          <header className="bar">
            <button onClick={() => go('Home')}>
              <Logo />
            </button>
            <nav>
              {tabs.map(([p, Icon]) => (
                <button
                  key={p}
                  className={p === page ? 'current' : ''}
                  onClick={() => go(p)}
                >
                  <Icon size={19} />
                  {p}
                </button>
              ))}
            </nav>
            <button className="profile" onClick={() => go('Settings')}>
              {demo && <small>Local preview</small>}
              <span>{me.name[0]}</span>
            </button>
          </header>
          {page === 'Home' ? (
            <Home />
          ) : page === 'Library' ? (
            <Collection />
          ) : page === 'Our Shelf' ? (
            <Shelf />
          ) : page === 'Settings' ? (
            <Settings
              welcome={() => revisit(true)}
              logout={() => {
                void write('reading_sessions', {
                  user_id: uid,
                  edition: null,
                  position: null,
                  updated_at: new Date(0).toISOString(),
                  together: false,
                }).finally(logout)
              }}
            />
          ) : (
            <Suspense
              fallback={<div className="wrap">Opening the reading room…</div>}
            >
              <Room
                target={roomTarget}
                publish={(state) => {
                  activity.current = state
                  if (ready) tryWrite(beat())
                }}
              />
            </Suspense>
          )}
          {selected && (
            <Details b={selected} close={() => details(undefined)} />
          )}
        </>
      )}
      {(toast || error) && (
        <div className="toast" role="status">
          {toast || error}
        </div>
      )}
    </Context.Provider>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
