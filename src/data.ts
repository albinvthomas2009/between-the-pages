import { createClient } from '@supabase/supabase-js'
import { get, set, update, del } from 'idb-keyval'
export { books, bookFor, resolve } from './catalog/registry'
export type { Book } from './catalog/model'
export const demo =
  (import.meta.env.MODE === 'preview' || import.meta.env.MODE === 'pilot') &&
  import.meta.env.VITE_LOCAL_PREVIEW === 'true'
const url = import.meta.env.VITE_SUPABASE_URL,
  key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
export const db =
  !demo &&
  url?.startsWith('https://') &&
  key?.startsWith('sb_publishable_') &&
  !key.includes('REPLACE_ME')
    ? createClient(url, key)
    : null
export const defaults = {
  theme: 'Warm',
  size: 18,
  width: 720,
  font: 'Literata',
  activity: true,
  alerts: true,
}
export type Prefs = typeof defaults
export type Profile = {
  user_id: string
  name: string
  prefs: Prefs
  welcomed: boolean
}
export type Position = {
  loc: string
  label: string
  percent: number
  rects?: number[][]
}
export type Ref = { edition: string; position: Position }
export type Mark = Ref & {
  id: string
  user_id: string
  body?: string
  created_at: string
}
export type Message = Partial<Ref> & {
  id: string
  user_id: string
  created_at: string
  body?: string
  reply_to?: string
  audio_path?: string
  duration?: number
}
export type Session = {
  user_id: string
  updated_at: string
  together: boolean
  edition?: string
  position?: Position
}
export type Shelf = {
  user_id: string
  work_id: string
  kind: string
  created_at: string
}
export type Data = {
  profiles: Profile[]
  private_spaces: { id: number; edition: string | null }[]
  messages: Message[]
  reading_sessions: Session[]
  reader_progress: (Ref & { user_id: string; updated_at: string })[]
  bookmarks: Mark[]
  highlights: Mark[]
  shelf: Shelf[]
}
type Table = keyof Data
const seed: Data = {
  profiles: ['Dhwani', 'Reader'].map((name, i) => ({
    user_id: String(i + 1),
    name,
    welcomed: i === 1,
    prefs: defaults,
  })),
  private_spaces: [{ id: 1, edition: null }],
  messages: [],
  reading_sessions: [],
  reader_progress: [],
  bookmarks: [],
  highlights: [],
  shelf: [],
}
const localKey = import.meta.env.MODE === 'pilot' ? 'btp-pilot-v1' : 'btp-demo-v1'
const bus = demo ? new BroadcastChannel(localKey) : null
const keys: Record<Table, string[]> = {
  profiles: ['user_id'],
  private_spaces: ['id'],
  messages: ['id'],
  reading_sessions: ['user_id'],
  reader_progress: ['user_id', 'edition'],
  bookmarks: ['id'],
  highlights: ['id'],
  shelf: ['user_id', 'work_id', 'kind'],
}
const changed = new EventTarget()
function signal() {
  changed.dispatchEvent(new Event('change'))
}
export function subscribe(refresh: () => void) {
  changed.addEventListener('change', refresh)
  bus?.addEventListener('message', refresh)
  let channel = db?.channel('library', { config: { private: true } })
  for (const table of [
    'messages',
    'private_spaces',
    'profiles',
    'reading_sessions',
    'shelf',
  ]) {
    channel?.on(
      'postgres_changes',
      { schema: 'public', table, event: '*' },
      refresh,
    )
  }
  channel?.subscribe((status) => {
    if (status === 'SUBSCRIBED') refresh()
  })
  const timer = setInterval(refresh, 25000)
  window.addEventListener('online', refresh)
  return () => {
    changed.removeEventListener('change', refresh)
    bus?.removeEventListener('message', refresh)
    clearInterval(timer)
    window.removeEventListener('online', refresh)
    if (channel) void db?.removeChannel(channel)
  }
}
export async function read(uid: string, limit: number): Promise<Data> {
  if (demo) {
    const data: Data = (await get(localKey)) || structuredClone(seed)
    for (const t of [
      'reader_progress',
      'highlights',
      'bookmarks',
      'shelf',
    ] as const) {
      ;(data[t] as any[]) = data[t].filter(
        (r) => r.user_id === uid || ('kind' in r && r.kind === 'Together'),
      )
    }
    data.messages = data.messages.slice(-limit)
    return data
  }
  if (!db) throw Error('Supabase configuration missing.')
  const data = {} as Data
  await Promise.all(
    (Object.keys(seed) as Table[]).map(async (t) => {
      // Range queries also work when a conversation exceeds the Data API row cap.
      const rows: any[] = []
      const cap = t === 'messages' ? limit : Number.MAX_SAFE_INTEGER
      while (rows.length < cap) {
        const count = Math.min(500, cap - rows.length)
        let query = db!.from(t).select('*')
        if (['messages', 'bookmarks', 'highlights'].includes(t)) {
          query = query
            .order('created_at', { ascending: t !== 'messages' })
            .order('id')
        }
        const { data: batch, error } = await query.range(
          rows.length,
          rows.length + count - 1,
        )
        if (error) throw error
        rows.push(...batch)
        if (batch.length < count) break
      }
      ;(data[t] as any[]) = t === 'messages' ? rows.reverse() : rows
    }),
  )
  return data
}
export async function write(
  t: Table,
  row: Record<string, any>,
  remove = false,
) {
  const match = Object.fromEntries(keys[t].map((k) => [k, row[k]]))
  if (demo) {
    await update<Data>(localKey, (d = structuredClone(seed)) => {
      const list: any[] = d[t]
      const i = list.findIndex((r) => keys[t].every((k) => r[k] === row[k]))
      if (remove) {
        if (i >= 0) list.splice(i, 1)
      } else if (i === -1)
        list.push({ created_at: new Date().toISOString(), ...row })
      else Object.assign(list[i], row)
      return d
    })
    bus?.postMessage(t)
  } else {
    if (!db) throw Error('Sign in first.')
    const q = db.from(t)
    const patch = Object.fromEntries(
      Object.entries(row).filter(([k]) => !keys[t].includes(k)),
    )
    const { error } = await (remove
      ? q.delete().match(match)
      : ['profiles', 'private_spaces'].includes(t)
        ? q.update(patch).match(match)
        : ['messages', 'bookmarks', 'highlights', 'shelf'].includes(t)
          ? q.insert(row)
          : q.upsert(row))
    if (error) throw error
  }
  signal()
}
export async function storeVoice(path: string, blob: Blob) {
  if (demo) return set('voice:' + path, blob)
  const { error } = await db!.storage
    .from('voice')
    .upload(path, blob, { contentType: blob.type.split(';')[0] })
  if (error) throw error
}
export async function voice(path: string): Promise<Blob> {
  if (demo) return get('voice:' + path) as Promise<Blob>
  const { data, error } = await db!.storage.from('voice').download(path)
  if (error) throw error
  return data
}
export async function discardVoice(path: string) {
  if (demo) return del('voice:' + path)
  await db!.storage.from('voice').remove([path])
}
export const timestamp = () => new Date().toISOString()
export const time = (date: string) =>
  new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(date))
