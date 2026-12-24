import { readFileSync } from 'node:fs'
import { encode } from 'jpeg-js'
import { describe, expect, it } from 'vitest'
import { createWorkerExecutor } from '../workerExecutor'
import { jpeg } from './fixtures'

// Runs the real worker entry through tsx, the way `node server/dist/visionWorker.js` runs it on a unit.
const script = new URL('../visionWorker.ts', import.meta.url)

describe('worker executor', () => {
  it('scores stills off the main thread and leaves the caller\'s buffer intact', async () => {
    const w = createWorkerExecutor(script, { execArgv: ['--import', 'tsx'] })
    try {
      const bytes = jpeg(90, 75, true)
      const out = await w.run({ bytes, camera: 'upper', analyzers: ['green-threshold', 'exg-otsu'], opts: { artifacts: true } })
      if (!Array.isArray(out)) throw new Error('should have scored it')
      expect(out.map(o => o.analyzer)).toEqual(['green-threshold', 'exg-otsu'])
      expect(out[1]?.artifacts?.[0]?.bytes.byteLength).toBeGreaterThan(0)
      expect(bytes.byteLength).toBeGreaterThan(0)
      expect(await w.run({ bytes: new Uint8Array([1]), camera: 'lower', analyzers: ['exg-otsu'], opts: { artifacts: false } })).toBeNull()
      const data = new Uint8Array(64 * 64 * 4)
      for (let i = 0; i < data.length; i += 4) data.set([0, 135, 0, 255], i)
      const torn = new Uint8Array(encode({ data, width: 64, height: 64 }, 85).data)
      expect(await w.run({ bytes: torn, camera: 'upper', analyzers: ['exg-otsu'], opts: { artifacts: false } })).toBe('damaged')
    }
    finally {
      await w.close()
    }
  }, 20_000)

  it('runs the learned analyser from the weights core passes it', async () => {
    const text = readFileSync(new URL('../../../models/pod-state.json', import.meta.url), 'utf8')
    const w = createWorkerExecutor(script, { execArgv: ['--import', 'tsx'] }, [{ id: 'pod-state', label: 'Pod state', text }])
    const job = (analyzers: string[]) => ({ bytes: jpeg(320, 240, true), camera: 'lower' as const, analyzers, opts: { artifacts: false } })
    try {
      const out = await w.run(job(['pod-state']))
      if (!Array.isArray(out)) throw new Error('should have scored it')
      expect(out[0]?.analyzer).toBe('pod-state')
      expect(out[0]?.results.filter(r => r.metric === 'pod_state').map(r => r.slot)).toEqual(Array.from({ length: 15 }, (_, i) => 16 + i))
      // A revision enabled later runs as its own analyser; one switched off stops.
      w.configure([{ id: 'pod-state-v2', label: 'Pod state: v2', text }])
      const next = await w.run(job(['pod-state', 'pod-state-v2']))
      expect(Array.isArray(next) && next.map(o => o.analyzer)).toEqual(['pod-state-v2'])
      w.configure([{ id: 'pod-state', label: 'Pod state', text: null }])
      expect(await w.run(job(['pod-state']))).toEqual([])
    }
    finally {
      await w.close()
    }
  }, 20_000)

  it('releases queued jobs on timeout and restarts with the latest configuration', async () => {
    const source = `
      import { parentPort, workerData } from 'node:worker_threads'
      parentPort.on('message', ({ id }) => {
        if (workerData.learned[0]?.id === 'replacement') parentPort.postMessage({ id, out: [] })
      })
    `
    const w = createWorkerExecutor(new URL(`data:text/javascript,${encodeURIComponent(source)}`), undefined, [], 1000)
    const job = { bytes: new Uint8Array(1), camera: 'upper' as const, analyzers: [], opts: { artifacts: false } }
    try {
      const results = Promise.allSettled([w.run(job), w.run(job)])
      w.configure([{ id: 'replacement', label: 'New model', text: null }])
      for (const result of await results) {
        expect(result).toMatchObject({ status: 'rejected', reason: expect.objectContaining({ message: expect.stringContaining('timed out') }) })
      }
      await expect(w.run(job)).resolves.toEqual([])
    }
    finally {
      await w.close()
    }
  })

  it('fails in-flight jobs when the worker cannot start', async () => {
    const broken = createWorkerExecutor(new URL('./does-not-exist.js', import.meta.url))
    await expect(broken.run({ bytes: jpeg(10, 10, false), camera: 'upper', analyzers: [], opts: { artifacts: false } })).rejects.toThrow()
    await broken.close()
  }, 20_000)
})
