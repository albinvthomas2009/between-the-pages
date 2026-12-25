// Browser integration check. Serve through Vite in preview mode. Does not write progress.
import { createRoot } from 'react-dom/client'
import { useEffect, useRef, useState } from 'react'
import { EpubReader, PdfReader } from '../src/reader'
import { books, defaults } from '../src/data'
import '../src/style.css'
import '../src/textlayer.css'
const editions = books.flatMap((b) =>
  b.editions.filter((e) => e.status === 'READ_NOW'),
)
function Check() {
  const [results, set] = useState<string[]>([]),
    control = useRef(null),
    i = results.length,
    ed = editions[i]
  const Component = ed?.format === 'PDF' ? PdfReader : EpubReader
  const finish = (r: string) =>
    set((prev) => (prev.length === i ? [...prev, ed.id + ' ' + r] : prev))
  useEffect(() => {
    if (!ed) return
    const timer = setTimeout(() => finish('TIMEOUT'), 15000)
    return () => clearTimeout(timer)
  }, [ed])
  return (
    <>
      <h2>
        {i} of {editions.length} rendered
      </h2>
      <pre>{results.join('\n')}</pre>
      {ed && (
        <div style={{ width: 610, height: 560 }}>
          <Component
            key={ed.id}
            edition={ed.id}
            prefs={defaults}
            marks={[]}
            control={control}
            select={() => {}}
            report={(p, _i, n) => {
              if (n > 0 && p.loc)
                requestAnimationFrame(() =>
                  finish(
                    'OK · ' +
                      n +
                      ' ' +
                      (ed.format === 'PDF' ? 'pages' : 'sections'),
                  ),
                )
            }}
          />
        </div>
      )}
    </>
  )
}
createRoot(document.querySelector('#root')!).render(<Check />)
