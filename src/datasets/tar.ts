/**
 * Minimal streaming ustar writer: enough for a dataset bundle (regular files,
 * names under 100 bytes) without holding the archive in memory. A unit has
 * hundreds of megabytes of stills and a Pi has 512 MB of RAM.
 */

export interface TarEntry {
  name: string
  bytes: Uint8Array
  /** Seconds since the epoch. */
  mtime?: number
}

const BLOCK = 512
const enc = new TextEncoder()

function field(buf: Uint8Array, offset: number, length: number, value: string) {
  const b = enc.encode(value)
  if (b.length > length) throw new Error(`tar field too long: ${value}`)
  buf.set(b, offset)
}

const octal = (n: number, width: number) => `${n.toString(8).padStart(width - 1, '0')}\0`

export function header(name: string, size: number, mtime: number): Uint8Array {
  if (enc.encode(name).length > 100) throw new Error(`tar name over 100 bytes: ${name}`)
  const h = new Uint8Array(BLOCK)
  field(h, 0, 100, name)
  field(h, 100, 8, octal(0o644, 8))
  field(h, 108, 8, octal(0, 8))
  field(h, 116, 8, octal(0, 8))
  field(h, 124, 12, octal(size, 12))
  field(h, 136, 12, octal(Math.floor(mtime), 12))
  field(h, 148, 8, '        ')
  field(h, 156, 1, '0')
  field(h, 257, 6, 'ustar\0')
  field(h, 263, 2, '00')
  let sum = 0
  for (const b of h) sum += b
  field(h, 148, 8, `${sum.toString(8).padStart(6, '0')}\0 `)
  return h
}

/** Header, data and padding for one file. */
export function entryChunks(e: TarEntry): Uint8Array[] {
  const pad = (BLOCK - (e.bytes.length % BLOCK)) % BLOCK
  return [header(e.name, e.bytes.length, e.mtime ?? Date.now() / 1000), e.bytes, new Uint8Array(pad)]
}

export type StreamEntry = TarEntry | { name: string, mtime: number, size: number, chunks: AsyncIterable<Uint8Array> }

async function* blocks(entries: AsyncIterable<StreamEntry>) {
  for await (const entry of entries) {
    if ('bytes' in entry) {
      yield* entryChunks(entry)
      continue
    }
    yield header(entry.name, entry.size, entry.mtime)
    let left = entry.size
    for await (const chunk of entry.chunks) {
      left -= chunk.length
      if (left < 0) throw new Error('Tar entry exceeded declared length')
      yield chunk
    }
    if (left) throw new Error('Short tar entry')
    if (entry.size % BLOCK) yield new Uint8Array(BLOCK - entry.size % BLOCK)
  }
  yield new Uint8Array(BLOCK * 2)
}

export function tarStream(entries: AsyncIterable<StreamEntry>): ReadableStream<Uint8Array> {
  const it = blocks(entries)
  let done = false
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (done) return
      const next = await it.next()
      if (next.done) {
        done = true
        controller.close()
        return
      }
      if (!done) controller.enqueue(next.value)
    },
    async cancel() {
      done = true
      await it.return(undefined)
    },
  })
}
