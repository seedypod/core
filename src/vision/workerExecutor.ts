/**
 * Node-only executor that runs analysis on a worker thread. A JPEG decode
 * takes ~1 s on a Pi Zero 2 W; on the main thread that pauses the API, live
 * events and MQTT for the duration.
 */
import { Worker, type WorkerOptions } from 'node:worker_threads'
import type { AnalysisJob, Executor, JobResult } from './execute'
import type { LearnedSpec } from './podState'

export interface WorkerExecutor {
  run: Executor
  /** Change the learned analysers the worker runs (#186); jobs sent after this use them. */
  configure(learned: LearnedSpec[]): void
  close(): Promise<void>
}

/** `learned`: the learned analysers to run, as weights files' text. A worker that restarts gets the latest. */
export function createWorkerExecutor(script: URL, options?: WorkerOptions, learned: LearnedSpec[] = [], timeoutMs = 180_000): WorkerExecutor {
  let config = learned
  let active: ReturnType<typeof start> | undefined

  function start() {
    const worker = new Worker(script, { ...options, workerData: { learned: config } })
    // Keep callbacks local to this thread. Its exit can arrive after a replacement starts.
    const pending = new Map<number, (error?: Error, result?: JobResult) => void>()
    let seq = 0
    const retire = (error: Error) => {
      if (active?.worker === worker) active = undefined
      for (const finish of pending.values()) finish(error)
    }
    worker.on('message', (m: { id: number, out?: JobResult, error?: string }) => {
      pending.get(m.id)?.(m.error === undefined ? undefined : new Error(m.error), m.out)
    })
    worker.on('error', retire)
    worker.on('exit', code => retire(new Error(`vision worker exited with code ${code}`)))
    worker.unref()

    const run: Executor = (job: AnalysisJob) => new Promise<JobResult>((resolve, reject) => {
      const id = ++seq
      // Transfer a copy even when the camera supplied a Node Buffer.
      const bytes = new Uint8Array(job.bytes)
      worker.postMessage({ id, job: { ...job, bytes } }, [bytes.buffer])
      const timer = setTimeout(() => {
        retire(new Error(`vision worker timed out after ${timeoutMs} ms`))
        void worker.terminate()
      }, timeoutMs)
      pending.set(id, (error, result) => {
        clearTimeout(timer)
        pending.delete(id)
        if (error) reject(error)
        else resolve(result ?? null)
      })
    })
    return { worker, run, retire }
  }

  return {
    async run(job) {
      active ??= start()
      return active.run(job)
    },
    configure(next) {
      config = next
      active?.worker.postMessage({ configure: next })
    },
    async close() {
      const current = active
      if (!current) return
      current.retire(new Error('vision worker closed'))
      await current.worker.terminate()
    },
  }
}
