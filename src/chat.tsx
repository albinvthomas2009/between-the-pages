import { asset } from './asset.ts'
import { useState, useEffect, useRef } from 'react'
import { Mic, Send, Reply, X, Square, Headphones, Trash2 } from 'lucide-react'
import { useApp } from './ui'
import {
  type Message,
  type Position,
  bookFor,
  time,
  storeVoice,
  voice,
  discardVoice,
  write,
} from './data'
export type Share = { edition: string; position: Position; body: string }
function Audio({ m }: { m: Message }) {
  const [url, set] = useState(''),
    [busy, wait] = useState(false),
    { notify } = useApp()
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url)
    },
    [url],
  )
  async function play() {
    wait(true)
    try {
      const b = await voice(m.audio_path!)
      set(URL.createObjectURL(b))
    } catch {
      notify('Voice message unavailable. Try again.')
    } finally {
      wait(false)
    }
  }
  return url ? (
    <audio autoPlay controls preload="metadata" src={url} />
  ) : (
    <button className="line" disabled={busy} onClick={play}>
      <Headphones size={17} />
      {busy ? 'Loading…' : 'Voice message · ' + m.duration + 's'}
    </button>
  )
}
export default function Chat({
  jump,
  close,
}: {
  jump: (ed: string, p: Position) => void
  close: () => void
}) {
  const { d, me, friend, online, notify, more, limit } = useApp()
  const [reply, to] = useState<Message>(),
    [text, type] = useState(''),
    [busy, wait] = useState(false),
    [recording, rec] = useState(false),
    [seconds, tick] = useState(0),
    [clip, hold] = useState<{ blob: Blob; duration: number }>()
  const list = useRef<HTMLDivElement>(null),
    recorder = useRef<MediaRecorder | null>(null),
    clock = useRef(0),
    alive = useRef(true)
  const messages = d.messages
  useEffect(() => {
    const el = list.current!
    el.scrollTop = el.scrollHeight
  }, [messages.at(-1)?.id])
  useEffect(
    () => () => {
      alive.current = false
      stop(true)
    },
    [],
  )
  function stop(cancel = false) {
    const r = recorder.current
    if (r) {
      if (cancel) r.onstop = null
      if (r.state !== 'inactive') r.stop()
      r.stream.getTracks().forEach((t) => t.stop())
      recorder.current = null
    }
    clearInterval(clock.current)
    if (alive.current) rec(false)
  }
  async function record() {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
      return notify('Voice recording needs a supported browser on HTTPS.')
    wait(true)
    let stream: MediaStream | undefined
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (!alive.current) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      const mimeType = [
        'audio/webm;codecs=opus',
        'audio/mp4',
        'audio/ogg;codecs=opus',
      ].find((t) => MediaRecorder.isTypeSupported(t))
      const r = new MediaRecorder(stream, {
          mimeType,
          audioBitsPerSecond: 64000,
        }),
        chunks: BlobPart[] = []
      const start = Date.now()
      recorder.current = r
      r.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data)
      }
      r.onerror = () => {
        stop(true)
        notify('Recording interrupted. Please try again.')
      }
      r.onstop = () => {
        if (!alive.current) return
        if (chunks.length)
          hold({
            blob: new Blob(chunks, { type: r.mimeType }),
            duration: Math.max(
              1,
              Math.min(180, Math.round((Date.now() - start) / 1000)),
            ),
          })
        else notify('No audio captured.')
        stop()
      }
      r.start(1000)
      tick(0)
      rec(true)
      clock.current = window.setInterval(() => {
        const s = Math.floor((Date.now() - start) / 1000)
        tick(s)
        if (s >= 180) stop()
      }, 250)
    } catch {
      stream?.getTracks().forEach((t) => t.stop())
      notify('Microphone unavailable. Allow microphone access to record.')
    } finally {
      wait(false)
    }
  }
  async function send() {
    if (busy || (!text.trim() && !clip)) return
    wait(true)
    const id = crypto.randomUUID(),
      user_id = me.user_id,
      path = user_id + '/' + id
    let uploaded = false
    try {
      if (clip) {
        await storeVoice(path, clip.blob)
        uploaded = true
      }
      await write('messages', {
        id,
        user_id,
        reply_to: reply?.id ?? null,
        ...(clip
          ? { duration: clip.duration, audio_path: path }
          : { body: text.trim() }),
      })
      if (clip) hold(undefined)
      else type('')
      to(undefined)
    } catch {
      if (uploaded) void discardVoice(path)
      notify('Message not sent. Please try again.')
    } finally {
      wait(false)
    }
  }
  return (
    <aside className="chat">
      <div className="chatHeader">
        <div>
          <h3>Conversation</h3>
          <small>
            <span className={'dot ' + (online ? 'on' : '')} />
            {friend?.name || 'Second reader'} · {online ? 'Online' : 'Offline'}
          </small>
        </div>
        <button
          className="icon"
          aria-label="Close conversation"
          onClick={close}
        >
          <X />
        </button>
      </div>
      <div ref={list} className="messages">
        {messages.length >= limit && (
          <button className="line" onClick={more}>
            Older messages
          </button>
        )}
        {!messages.length && (
          <div className="empty">
            <img src={asset('/mark.svg')} alt="" />
            <h3>Between you two</h3>
            <p>Send a thought, a voice note or a passage from your book.</p>
          </div>
        )}
        {messages.map((m) => {
          const mine = m.user_id === me.user_id,
            original = messages.find((v) => v.id === m.reply_to),
            b = m.edition ? bookFor(m.edition) : null
          return (
            <article
              key={m.id}
              id={'msg-' + m.id}
              className={mine ? 'mine' : ''}
            >
              <div className="bubble">
                {m.reply_to && (
                  <button
                    className="reply"
                    onClick={() =>
                      original
                        ? document
                            .getElementById('msg-' + original.id)
                            ?.scrollIntoView({ block: 'center' })
                        : more()
                    }
                  >
                    {original
                      ? original.body?.slice(0, 80) || 'Voice message'
                      : 'Load earlier reply'}
                  </button>
                )}
                {m.audio_path ? (
                  <Audio m={m} />
                ) : b ? (
                  <button
                    className="passage"
                    onClick={() => jump(m.edition!, m.position!)}
                  >
                    <em>“{m.body}”</em>
                    <b>{b.title}</b>
                    <small>
                      {b.author} · {m.position?.label}
                    </small>
                  </button>
                ) : (
                  m.body
                )}
              </div>
              <div className="stamp">
                <small>
                  {mine ? 'You' : friend?.name} · {time(m.created_at)}
                </small>
                <button aria-label="Reply" onClick={() => to(m)}>
                  <Reply size={15} />
                </button>
              </div>
            </article>
          )
        })}
      </div>
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault()
          void send()
        }}
      >
        {reply && (
          <div className="reply row">
            Replying to {reply.body?.slice(0, 45) || 'voice note'}
            <button
              type="button"
              aria-label="Cancel reply"
              onClick={() => to(undefined)}
            >
              <X size={16} />
            </button>
          </div>
        )}
        <div className="row">
          {recording || clip ? (
            <>
              <button
                type="button"
                aria-label="Discard"
                disabled={busy}
                onClick={() => {
                  stop(true)
                  hold(undefined)
                }}
              >
                <Trash2 size={18} />
              </button>
              <span>
                {recording
                  ? 'Recording · ' + seconds + 's / 180s'
                  : 'Voice note · ' + clip?.duration + 's'}
              </span>
              {recording && (
                <button
                  type="button"
                  className="icon"
                  aria-label="Stop recording"
                  onClick={() => stop()}
                >
                  <Square size={18} />
                </button>
              )}
            </>
          ) : (
            <>
              <input
                placeholder="Write a message…"
                aria-label="Message"
                disabled={busy}
                maxLength={6000}
                value={text}
                onChange={(e) => type(e.target.value)}
              />
              <button
                type="button"
                className="icon"
                disabled={busy}
                aria-label="Record voice message"
                onClick={record}
              >
                <Mic />
              </button>
            </>
          )}
          {!recording && (
            <button
              className="icon primary"
              aria-label="Send"
              disabled={busy || (!clip && !text.trim())}
            >
              <Send size={17} />
            </button>
          )}
        </div>
      </form>
    </aside>
  )
}
