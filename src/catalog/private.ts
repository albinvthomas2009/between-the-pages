import inventory from '../../book-manifest.json' with { type: 'json' }

export const project = 'https://emxueadnatxjtpnliaxb.supabase.co'
const pins = new Map(inventory.map(row => [row.id, row]))
type Mapping = {
  edition_id: string
  object_key: string
  active: boolean
  byte_count: number
  sha256: string
}

function check(row: Mapping) {
  const pin = pins.get(row?.edition_id)
  if (!pin || row.active !== true || row.byte_count !== pin.byte_count ||
      row.byte_count < 1 || row.byte_count > 2097152 || row.sha256 !== pin.sha256 ||
      row.object_key !== pin.object_key || row.object_key !== 'v1/' + pin.sha256 + '/' + pin.id)
    throw Error('Unavailable or unverified delivery mapping.')
  return pin
}

async function bounded(response: Response, limit: number, signal: AbortSignal) {
  const n = response.headers.get('content-length')
  if (!response.body || (n !== null && (!/^\d+$/.test(n) || Number(n) > limit)))
    throw Error('Unexpected response size.')
  const reader = response.body.getReader()
  const bytes = new Uint8Array(limit)
  let offset = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      signal.throwIfAborted()
      if (done) break
      if (offset + value.length > limit) throw Error('Unexpected response size.')
      bytes.set(value, offset)
      offset += value.length
    }
    return bytes.slice(0, offset)
  } finally {
    await reader.cancel().catch(() => {})
  }
}

export function privateDelivery(key: string, token: () => Promise<string | undefined>) {
  if (!/^sb_publishable_[\w-]+$/.test(key)) throw Error('Invalid public configuration.')
  const session = new AbortController()
  const deadline = () => AbortSignal.any([session.signal, AbortSignal.timeout(25000)])
  async function get(path: string, type: string, signal: AbortSignal) {
    signal.throwIfAborted()
    const bearer = await token()
    signal.throwIfAborted()
    if (!bearer) throw Error('Please sign in again.')
    const url = project + path
    const response = await fetch(url, {
      method: 'GET', redirect: 'error', credentials: 'omit', cache: 'no-store',
      referrerPolicy: 'no-referrer', signal,
      headers: { apikey: key, Authorization: 'Bearer ' + bearer, Accept: type },
    })
    if (response.status !== 200 || response.redirected || response.url !== url ||
        (type !== 'application/json' && response.headers.has('content-range')) ||
        response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== type)
      throw Error('Unexpected private library response.')
    return response
  }
  async function mappings(signal: AbortSignal, id?: string) {
    const path = '/rest/v1/edition_delivery?select=edition_id,active,object_key,sha256,byte_count&active=eq.true' +
      (id ? '&edition_id=eq.' + encodeURIComponent(id) : '')
    const res = await get(path, 'application/json', signal)
    const rows = JSON.parse(new TextDecoder().decode(await bounded(res, 65536, signal)))
    if (!Array.isArray(rows) || rows.length > pins.size) throw Error('Invalid delivery list.')
    const verified = new Map<string, Mapping>()
    for (const row of rows) {
      const pin = check(row)
      if (verified.has(pin.id)) throw Error('Duplicate delivery mapping.')
      verified.set(pin.id, row)
    }
    return verified
  }
  return {
    close() { session.abort() },
    active: async () => new Set((await mappings(deadline())).keys()),
    async download(id: string, format: 'EPUB' | 'PDF') {
      const pin = pins.get(id)
      if (!pin || pin.format.toUpperCase() !== format) throw Error('Edition not approved.')
      const signal = deadline()
      // A catalogue hit is never sufficient authorization for a new read.
      const rows = await mappings(signal, id)
      const mapping = rows.get(id)
      if (rows.size !== 1 || !mapping) throw Error('This edition is inactive.')
      const mime = format === 'PDF' ? 'application/pdf' : 'application/epub+zip'
      const res = await get('/storage/v1/object/authenticated/btp-books/' + mapping.object_key, mime, signal)
      const bytes = await bounded(res, mapping.byte_count, signal)
      if (bytes.length !== pin.byte_count) throw Error('Incomplete edition.')
      const prefix = String.fromCharCode(...bytes.subarray(0, 5))
      if (!prefix.startsWith(format === 'PDF' ? '%PDF-' : 'PK\x03\x04'))
        throw Error('Unexpected edition format.')
      const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
        v => v.toString(16).padStart(2, '0')).join('')
      signal.throwIfAborted()
      if (digest !== mapping.sha256) throw Error('Unverified edition bytes.')
      return bytes.buffer
    },
  }
}
