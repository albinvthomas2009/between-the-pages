import { pgSearch, unpack, type Row } from './providers'
let loaded: Promise<Row[]> | undefined
let sort = ''
let latest = 0
self.onmessage = async ({ data: { id, filter, limit } }) => {
  latest = id
  try {
    const rows: Row[] = await (loaded ??= unpack('gutenberg'))
    if (latest !== id) return
    if (sort !== filter.sort) {
      sort = filter.sort
      if (sort === 'Title') rows.sort((a, b) => a[1].localeCompare(b[1]))
      else if (sort === 'Recently added')
        rows.sort((a, b) => b[7].localeCompare(a[7]))
      else rows.sort((a, b) => b[6] - a[6])
    }
    self.postMessage({ id, ...pgSearch(rows, filter, limit) })
  } catch {
    loaded = undefined
    sort = ''
    self.postMessage({ id, error: true })
  }
}
