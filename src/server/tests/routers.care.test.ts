import { expect, it } from 'vitest'
import { SimHal } from '../../hardware/sim'
import { MemoryStore } from '../../store/memory'
import { createCore } from '../bootstrap'
import { appRouter } from '../routers/app'
import { createCallerFactory } from '../trpc'

it('shows no EC target for an empty tower and follows the crop and growth stage once planted', async () => {
  const store = new MemoryStore()
  const { ctx } = createCore({ hal: new SimHal({ tickMs: 0 }), store, version: 'test' })
  const caller = createCallerFactory(appRouter)(ctx)
  const now = '2026-11-09T12:00:00Z'
  expect(await caller.care.ecTarget()).toBeNull()
  store.pods.update(1, { plant: 'Banana Pepper', status: 'growing' }, now)
  expect(await caller.care.ecTarget()).toEqual({ min: 2, max: 3.5 })
  store.grow.start(now)
  expect(await caller.care.ecTarget()).toEqual({ min: 0.8, max: 1.2 })
})
