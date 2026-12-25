import { asset } from './asset.ts'
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  ReactNode,
} from 'react'
import { BookOpen, X, Moon, Sun, LockKeyhole, ChevronDown } from 'lucide-react'
import {
  type Data,
  type Profile,
  type Session,
  type Position,
  type Prefs,
  type Book,
  db,
  demo,
} from './data'
export type Page =
  | 'Home'
  | 'Library'
  | 'Reading Room'
  | 'Our Shelf'
  | 'Settings'
export type State = {
  d: Data
  me: Profile
  friend: Profile | undefined
  live?: Session
  online: boolean
  go: (page: Page) => void
  open: (edition: string, position?: Position) => void
  details: (b: Book) => void
  notify: (s: string) => void
  save: (p: Partial<Profile>) => void
  tryWrite: (p: Promise<unknown>, s?: string) => void
  more: () => void
  limit: number
}
export const Context = createContext<State>(null!)
export const useApp = () => useContext(Context)
export function Logo() {
  return (
    <span className="logo">
      <img src={asset('/mark.svg')} alt="" />
      between the pages<span>.</span>
    </span>
  )
}
export function Cover({ book }: { book: Book }) {
  const [broken, fail] = useState('')
  if (!book.cover || broken === book.cover) {
    const hue =
      Array.from(book.title).reduce((n, c) => n + c.charCodeAt(0), 0) % 5
    return (
      <span className={'cover cloth color' + hue} aria-hidden="true">
        <i>✦</i>
        <strong>{book.title}</strong>
        <em>{book.author}</em>
      </span>
    )
  }
  return (
    <img
      className="cover"
      alt={book.title}
      src={book.cover.startsWith('/') ? asset(book.cover) : book.cover}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => fail(book.cover!)}
    />
  )
}
export function Modal({
  children,
  close,
  title,
}: {
  children: ReactNode
  close: () => void
  title: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      aria-label={title}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialogBody">
        <button className="icon close" onClick={close} aria-label="Close">
          <X />
        </button>
        {children}
      </div>
    </dialog>
  )
}
export function Select({
  options,
  value,
  onChange,
  label,
}: {
  options: (string | [string, string])[]
  value: string
  onChange: (s: string) => void
  label: string
}) {
  return (
    <label className="select">
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((o) =>
          Array.isArray(o) ? (
            <option key={o[0]} value={o[0]}>
              {o[1]}
            </option>
          ) : (
            <option key={o}>{o}</option>
          ),
        )}
      </select>
      <ChevronDown size={15} />
    </label>
  )
}
export function Entrance({
  enter,
  children,
}: {
  enter?: () => void
  children?: ReactNode
}) {
  const [night, dim] = useState(false)
  return (
    <main className={'entrance ' + (night ? 'night' : '')}>
      <div className="wall" />
      <header>
        <Logo />
        <button
          aria-label={night ? 'Restore candlelight' : 'Dim lights'}
          title={night ? 'Restore candlelight' : 'Dim lights'}
          className="light"
          onClick={() => dim(!night)}
        >
          {night ? <Sun /> : <Moon />}
        </button>
      </header>
      <div className="letter">
        {children || (
          <>
            <h1>
              Welcome, <em>Dhwani.</em>
            </h1>
            <div className="subtitle">A little world made of words.</div>
            <div className="flourish" aria-hidden="true">
              <i />✦<i />
            </div>
            <div className="prose">
              <p>
                Some stories are meant to be read, and some become even more
                beautiful when shared.
              </p>
              <p>
                This little corner of the world is yours to explore. A place for
                wandering through stories, discovering new worlds, falling in
                love with words and sharing the thoughts that stay with you long
                after a page ends.
              </p>
              <p>
                So, make yourself comfortable. There's always another story
                waiting here.
              </p>
              <p>
                Welcome to <em>between the pages.</em>
              </p>
            </div>
            <button className="gold" onClick={enter}>
              <BookOpen size={21} />
              Enter your library
            </button>
          </>
        )}
      </div>
    </main>
  )
}
export function Login() {
  const [email, address] = useState(''),
    [code, token] = useState(''),
    [sent, stage] = useState(false),
    [error, fail] = useState(''),
    [busy, wait] = useState(false)
  async function submit() {
    if (!db) return
    fail('')
    wait(true)
    try {
      const result = sent
        ? await db.auth.verifyOtp({ email, token: code, type: 'email' })
        : await db.auth.signInWithOtp({
            email,
            options: { shouldCreateUser: false },
          })
      if (result.error) throw result.error
      stage(true)
    } catch {
      fail(
        sent
          ? 'That code could not be verified. Try a new code.'
          : 'Unable to send a code. Check your invitation and try again.',
      )
    } finally {
      wait(false)
    }
  }
  return (
    <Entrance>
      <h1>
        Your <em>library.</em>
      </h1>
      <div className="subtitle">A little world made of words.</div>
      {db ? (
        <form
          className="login"
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          <label>
            {sent
              ? 'Enter the code sent to ' + email
              : 'Your invited email address'}
            {sent ? (
              <input
                autoComplete="one-time-code"
                required
                inputMode="numeric"
                value={code}
                onChange={(e) => token(e.target.value.trim())}
              />
            ) : (
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => address(e.target.value.trim())}
              />
            )}
          </label>
          {error && <p role="alert">{error}</p>}
          <button className="gold" disabled={busy}>
            <LockKeyhole size={17} />
            {busy
              ? 'One moment…'
              : sent
                ? 'Enter your library'
                : 'Send a sign-in code'}
          </button>
          {sent && (
            <button
              type="button"
              onClick={() => {
                stage(false)
                token('')
                fail('')
              }}
            >
              Use another email or resend
            </button>
          )}
        </form>
      ) : (
        <p>
          This library is locked until Supabase is connected. See the setup
          guide included with the project.
        </p>
      )}
    </Entrance>
  )
}
export function Appearance({
  prefs,
  change,
  pdf = false,
}: {
  prefs: Prefs
  change: (p: Partial<Prefs>) => void
  pdf?: boolean
}) {
  return (
    <div className="appearance">
      <div className="seg">
        {['Light', 'Warm', 'Dark'].map((t) => (
          <button
            className={t === prefs.theme ? 'active' : ''}
            key={t}
            onClick={() => change({ theme: t })}
          >
            {t}
          </button>
        ))}
      </div>
      {!pdf && (
        <label>
          Typeface
          <Select
            label="Typeface"
            value={prefs.font}
            onChange={(font) => change({ font })}
            options={['Literata', 'Cormorant Garamond', 'Inter']}
          />
        </label>
      )}
      <label>
        {pdf ? 'Page zoom' : 'Text size'}
        <div className="row">
          <button
            onClick={() => change({ size: Math.max(14, prefs.size - 2) })}
          >
            −
          </button>
          {pdf ? Math.round((prefs.size / 18) * 100) + '%' : prefs.size + ' px'}
          <button
            onClick={() => change({ size: Math.min(32, prefs.size + 2) })}
          >
            +
          </button>
        </div>
      </label>
      <label>
        Page width
        <Select
          label="Page width"
          options={[
            ['520', 'Narrow'],
            ['720', 'Medium'],
            ['940', 'Wide'],
          ]}
          value={String(prefs.width)}
          onChange={(width) => change({ width: +width })}
        />
      </label>
    </div>
  )
}
export function Settings({
  welcome,
  logout,
}: {
  welcome: () => void
  logout: () => void
}) {
  const { me, save } = useApp()
  const [name, set] = useState(me.name)
  return (
    <div className="wrap">
      <h1>Settings</h1>
      <div className="columns">
        <section className="panel">
          <h2>Your account</h2>
          <p>
            {demo
              ? 'Local preview · data stays in this browser.'
              : 'Private library · invitation only'}
          </p>
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault()
              if (name.trim()) save({ name: name.trim() })
            }}
          >
            <input
              aria-label="Display name"
              maxLength={45}
              value={name}
              onChange={(e) => set(e.target.value)}
            />
            <button className="primary">Save</button>
          </form>
          <div className="stack">
            {(me.user_id === '1' || me.name === 'Dhwani' || !demo) && (
              <button className="line" onClick={welcome}>
                Revisit Dhwani’s welcome
              </button>
            )}
            <button className="line" onClick={logout}>
              {demo ? 'Switch preview reader' : 'Sign out'}
            </button>
          </div>
          {demo && (
            <p>
              Open the preview in another tab and switch readers there to try
              sharing passages.
            </p>
          )}
        </section>
        <section className="panel">
          <h2>Reading preferences</h2>
          <Appearance
            prefs={me.prefs}
            change={(patch) => save({ prefs: { ...me.prefs, ...patch } })}
          />
          <h2>Privacy & notifications</h2>
          {(['activity', 'alerts'] as const).map((k) => (
            <label className="check" key={k}>
              <input
                type="checkbox"
                checked={me.prefs[k]}
                onChange={(e) =>
                  save({ prefs: { ...me.prefs, [k]: e.target.checked } })
                }
              />
              {k === 'activity'
                ? 'Share online status and reading position'
                : 'In-app message notifications'}
            </label>
          ))}
        </section>
      </div>
    </div>
  )
}
