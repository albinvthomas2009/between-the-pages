import { loadEdition } from './catalog/registry'
import { useEffect, useRef, useState, type MutableRefObject } from 'react'
import { bookFor, type Position, type Mark, type Prefs } from './data'
import pdfWorker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import literata from '@fontsource-variable/literata/files/literata-latin-wght-normal.woff2?url'
import cormorant from '@fontsource-variable/cormorant-garamond/files/cormorant-garamond-latin-wght-normal.woff2?url'
import inter from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url'
export type Selection = { body: string; position: Position }
export type Controls = {
  move: (by: number) => void
  jump: (loc: string) => void
}
export type EngineProps = {
  edition: string
  start?: Position
  prefs: Prefs
  marks: Mark[]
  control: MutableRefObject<Controls | null>
  select: (s?: Selection) => void
  report: (p: Position, index: number, max: number) => void
}
const fonts: Record<string, string> = {
  Literata: literata,
  'Cormorant Garamond': cormorant,
  Inter: inter,
}
export function EpubReader(props: EngineProps) {
  const { edition, prefs, control, start, marks } = props,
    host = useRef<HTMLDivElement>(null),
    latest = useRef(props),
    pos = useRef(start),
    paint = useRef<() => void>(() => {})
  latest.current = props
  const [status, set] = useState('Opening chapter…')
  const locations = marks.map((m) => m.position.loc).join('|')
  useEffect(() => {
    paint.current()
  }, [locations])
  useEffect(() => {
    let closed = false,
      book: any,
      reader: any,
      observer: ResizeObserver | undefined
    const chapters = bookFor(edition).chapters,
      view = host.current!,
      applied = new Set<string>()
    const fail = () => {
      if (!closed) set('Could not open this chapter. Reopen the book to retry.')
    }
    async function mount() {
      const [{ default: epub }, bytes] = await Promise.all([
        import('epubjs'),
        loadEdition(edition, 'EPUB'),
      ])

      if (closed) return
      book = epub(bytes)
      await book.ready
      if (closed) return
      reader = book.renderTo(view, {
        width: '100%',
        height: '100%',
        spread: 'none',
        flow: 'paginated',
        allowScriptedContent: false,
      })
      const ink = getComputedStyle(view).color
      const src = new URL(fonts[prefs.font] || literata, location.href).href
      reader.hooks.content.register(async (c: any) => {
        const style = c.document.createElementNS(
          'http://www.w3.org/1999/xhtml',
          'style',
        )
        style.textContent = `@font-face{font-family:Reading;src:url("${src}")}body,p,h2{font-family:Reading,Georgia,serif!important;color:${ink}!important;font-size:${prefs.size}px!important;line-height:1.78!important;text-align:left!important}p{margin:0 0 0.96em!important;line-height:1.78!important;orphans:1;widows:1}h2{font-size:1.55em!important;font-weight:500;line-height:1.25!important;margin:.45em 0 1.1em;text-align:center}::selection{background:#dfab6175}`
        c.document.head.appendChild(style)
        await c.document.fonts.load(prefs.size + 'px Reading').catch(() => {})
      })
      const clearSelection = () =>
        reader
          .getContents()
          .forEach((c: any) => c.window.getSelection()?.removeAllRanges())
      reader.on('selected', (loc: string, c: any) => {
        const body = c.window.getSelection()?.toString().trim()
        if (!closed && body && pos.current)
          latest.current.select({ body, position: { ...pos.current, loc } })
      })
      reader.on('relocated', (l: any) => {
        if (closed || !l?.start) return
        const { index, cfi, displayed } = l.start
        const percent = l.atEnd
          ? 100
          : Math.min(
              99,
              Math.round(
                (100 * (index + (displayed.page - 1) / displayed.total)) /
                  chapters.length,
              ),
            )
        const at = { loc: cfi, label: chapters[index], percent }
        pos.current = at
        set('')
        latest.current.report(at, index, chapters.length)
      })
      const jump = (loc: string) => {
        clearSelection()
        if (loc.startsWith('epubcfi(') || /^c\d+\.xhtml$/.test(loc))
          reader.display(loc).catch(fail)
      }
      control.current = {
        move: (by) => {
          clearSelection()
          if (by > 0) reader.next()
          else reader.prev()
        },
        jump,
      }
      const initial = pos.current?.loc
      await reader.display(
        initial?.startsWith('epubcfi(') ? initial : undefined,
      )
      if (closed) return
      observer = new ResizeObserver(() => {
        if (!closed && view.clientWidth > 0)
          reader.resize(view.clientWidth, view.clientHeight)
      })
      observer.observe(view)
      paint.current = () => {
        const desired = new Set(latest.current.marks.map((m) => m.position.loc))
        if (start?.loc.includes(',')) desired.add(start.loc)
        for (const cfi of applied)
          if (!desired.has(cfi)) {
            reader.annotations.remove(cfi, 'highlight')
            applied.delete(cfi)
          }
        for (const cfi of desired)
          if (!applied.has(cfi) && cfi.startsWith('epubcfi(')) {
            reader.annotations.highlight(cfi, {}, null, 'highlight', {
              fill: '#db982c',
              'fill-opacity': '0.38',
              'mix-blend-mode': 'normal',
            })
            applied.add(cfi)
          }
      }
      paint.current()
    }
    void mount().catch(fail)
    return () => {
      closed = true
      observer?.disconnect()
      control.current = null
      paint.current = () => {}
      if (book?.isOpen) book.destroy()
      view.replaceChildren()
    }
  }, [edition, prefs.size, prefs.font, prefs.theme, prefs.width])
  return (
    <div className="engine">
      <div className="epub" ref={host} />
      {status && <p className="status">{status}</p>}
    </div>
  )
}
export function PdfReader(props: EngineProps) {
  const { edition, prefs, control, start, marks } = props,
    host = useRef<HTMLDivElement>(null),
    sheet = useRef<HTMLDivElement>(null),
    latest = useRef(props)
  latest.current = props
  const [doc, setDoc] = useState<any>(),
    [page, change] = useState(Number(start?.loc) || 1),
    [width, resize] = useState(0),
    [status, set] = useState('Opening PDF…')
  useEffect(() => {
    let task: any,
      closed = false
    const ob = new ResizeObserver(([e]) =>
      resize(Math.floor(e.contentRect.width)),
    )
    ob.observe(host.current!)
    void import('pdfjs-dist/legacy/build/pdf.mjs')
      .then(async (pdf) => {
        if (closed) return
        pdf.GlobalWorkerOptions.workerSrc = pdfWorker
        const data = await loadEdition(edition, 'PDF')
        if (closed) return
        task = pdf.getDocument({ data })
        const file = await task.promise
        if (!closed) setDoc({ pdf, file })
      })
      .catch(() => {
        if (!closed) set('Unable to load PDF. Reopen the book to retry.')
      })
    return () => {
      closed = true
      ob.disconnect()
      task?.destroy()
    }
  }, [edition])
  useEffect(() => {
    if (!doc || width < 1) return
    const max = doc.file.numPages
    const jump = (loc: string) => {
      if (Number.isInteger(+loc)) change(Math.max(1, Math.min(max, +loc)))
    }
    control.current = { jump, move: (by) => jump(String(page + by)) }
    let closed = false,
      render: any,
      layer: any
    const root = sheet.current!,
      outer = host.current!
    const position = {
      loc: String(page),
      percent: Math.round((100 * page) / max),
      label: 'Page ' + page,
    }
    async function draw() {
      const p = await doc.file.getPage(page)
      if (closed) return
      const scale =
        (((width - 4) / p.getViewport({ scale: 1 }).width) * prefs.size) / 18
      const viewport = p.getViewport({ scale }),
        ratio = Math.min(window.devicePixelRatio, 2)
      const canvas = document.createElement('canvas'),
        text = document.createElement('div')
      text.className = 'textLayer'
      root.replaceChildren(canvas, text)
      root.style.width = viewport.width + 'px'
      root.style.height = viewport.height + 'px'
      root.style.setProperty('--total-scale-factor', String(scale))
      canvas.width = Math.ceil(viewport.width * ratio)
      canvas.height = Math.ceil(viewport.height * ratio)
      render = p.render({
        canvasContext: canvas.getContext('2d'),
        viewport,
        transform: [ratio, 0, 0, ratio, 0, 0],
      })
      layer = new doc.pdf.TextLayer({
        textContentSource: p.streamTextContent(),
        container: text,
        viewport,
      })
      await Promise.all([render.promise, layer.render()])
      if (closed) return
      set('')
      latest.current.report(position, page - 1, max)
      outer.scrollTo(
        0,
        start?.loc === String(page) && start.rects
          ? Math.max(0, start.rects[0][1] * viewport.height - 70)
          : 0,
      )
    }
    void draw().catch(() => {
      if (!closed) set('Unable to display this page.')
    })
    function select() {
      const sel = window.getSelection(),
        body = sel?.toString().trim()
      if (
        !body ||
        !sel?.rangeCount ||
        !root.contains(sel.anchorNode) ||
        !root.contains(sel.focusNode)
      )
        return
      const b = root.getBoundingClientRect()
      const rects = Array.from(sel.getRangeAt(0).getClientRects())
        .filter((r) => r.width > 0)
        .map((r) => [
          (r.x - b.x) / b.width,
          (r.y - b.y) / b.height,
          r.width / b.width,
          r.height / b.height,
        ])
      if (rects.length)
        latest.current.select({ body, position: { ...position, rects } })
    }
    document.addEventListener('selectionchange', select)
    return () => {
      closed = true
      render?.cancel()
      layer?.cancel()
      document.removeEventListener('selectionchange', select)
      control.current = null
    }
  }, [page, width, doc, prefs.size])
  return (
    <div className="engine pdf" ref={host}>
      <div className="paper">
        <div ref={sheet} />
        {[...marks.map((m) => m.position), start]
          .filter((p) => p?.loc === String(page))
          .flatMap((p) => p?.rects || [])
          .map(([x, y, w, h], i) => (
            <i
              key={i}
              style={{
                left: x * 100 + '%',
                top: y * 100 + '%',
                width: w * 100 + '%',
                height: h * 100 + '%',
              }}
            />
          ))}
      </div>
      {status && <p className="status">{status}</p>}
    </div>
  )
}
