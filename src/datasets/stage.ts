import { randomUUID } from 'node:crypto'
import { open, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import type { DatasetFiles } from '../store/types'

const CHUNK = 64 * 1024

/** Tar needs byte lengths up front. Unlink immediately so even a crash frees the file. */
export async function stage(dir: string, analyses: Iterable<unknown>, telemetry: Iterable<unknown>, signal?: AbortSignal): Promise<DatasetFiles> {
  const path = join(dir, `.export-${randomUUID()}`)
  const file = await open(path, 'wx+', 0o600)
  let offset = 0
  async function write(rows: Iterable<unknown>) {
    const start = offset
    let count = 0
    let batch = ''
    const flush = async () => {
      signal?.throwIfAborted()
      const data = Buffer.from(batch)
      await file.writeFile(data)
      offset += data.length
      batch = ''
    }
    for (const row of rows) {
      batch += JSON.stringify(row) + '\n'
      count++
      if (batch.length >= CHUNK) await flush()
    }
    if (batch) await flush()
    const size = offset - start
    async function* read() {
      for (let pos = start; pos < start + size;) {
        const buf = Buffer.alloc(Math.min(CHUNK, start + size - pos))
        const { bytesRead } = await file.read(buf, 0, buf.length, pos)
        if (!bytesRead) throw new Error('Incomplete dataset file')
        yield buf.subarray(0, bytesRead)
        pos += bytesRead
      }
    }
    return { size, count, chunks: read() }
  }
  try {
    await unlink(path)
    return { analyses: await write(analyses), telemetry: await write(telemetry), close: () => file.close() }
  }
  catch (error) {
    await file.close()
    throw error
  }
}
