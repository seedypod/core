import { randomUUID } from 'node:crypto'
import { open, statfs, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import type { DatasetFiles } from '../store/types'

const active = new Set<string>()
const RESERVE = 128 * 1024 * 1024
const CHUNK = 64 * 1024

/** Tar needs byte lengths up front. Unlink immediately so even a crash frees the file. */
export async function stage(dir: string, analyses: Iterable<unknown>, telemetry: Iterable<unknown>, signal?: AbortSignal): Promise<DatasetFiles> {
  if (active.has(dir)) throw new Error('A dataset export is already in progress')
  active.add(dir)
  try {
    const files = await spool(dir, analyses, telemetry, signal)
    return { ...files, close: async () => {
      try {
        await files.close()
      }
      finally { active.delete(dir) }
    } }
  }
  catch (error) {
    active.delete(dir)
    throw error
  }
}

async function spool(dir: string, analyses: Iterable<unknown>, telemetry: Iterable<unknown>, signal?: AbortSignal): Promise<DatasetFiles> {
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
      const { bavail, bsize } = await statfs(dir)
      if (bavail * bsize - data.length < RESERVE) throw new Error('Not enough space to export while reserving 128 MiB for the database')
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
