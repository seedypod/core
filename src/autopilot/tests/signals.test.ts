import { describe, expect, it } from 'vitest'
import { MemoryStore } from '../../store/memory'
import type { AnalysisRow } from '../../store/types'
import { backtest } from '../backtest'
import { liveSignals, podSignals, podSlotsIn, slope } from '../signals'

const hour = (h: number) => Date.UTC(2026, 0, 1, h)
const iso = (h: number) => new Date(hour(h)).toISOString()
const capture = (h: number, value: number, slot = 1): AnalysisRow => ({
  captureId: String(h), ts: iso(h), camera: 'upper', analyzer: 'green-threshold', version: 1,
  source: 'device', slot, metric: 'green_fraction', value, detail: null, artifact: null,
})

describe('Autopilot signals', () => {
  it('fits all captures, including the middle points, and rounds to four decimals', () => {
    expect(slope([0.2, 0.4])).toBeUndefined()
    expect(slope([0.5, 0.5, 0.5])).toBe(0)
    expect(slope([0.8, 0.9, 0.1234, 0.2])).toBe(-0.2577)
  })

  it('uses only the latest twelve captures per pod and keeps a measured zero distinct from missing data', () => {
    const store = new MemoryStore()
    store.analyses.add([
      capture(0, 1),
      ...Array.from({ length: 12 }, (_, i) => capture(i + 1, i / 20)),
      capture(12, 0, 30),
      { ...capture(13, 0.9), analyzer: 'exg-otsu' },
    ])
    expect(podSignals(store)).toEqual({ 'pod.1.green': 0.55, 'pod.1.trend': 0.05, 'pod.30.green': 0 })
    expect(podSlotsIn(['pod.30.green', 'pod.30.trend', 'sensor.ph', 'notpod.1.green'])).toEqual([30])
    expect(podSignals(store, [30])).toEqual({ 'pod.30.green': 0 })
  })

  it('omits suspect and stale sensors while retaining a good zero', () => {
    const reading = { ts: iso(0), unit: '%', value: 0 }
    const signals = liveSignals({
      online: true, system: null, actuators: {}, alerts: {}, devices: null,
      sensors: {
        humidity: { ...reading, quality: 'good' },
        water_level_pct: { ...reading, quality: 'suspect' },
        ec: { ...reading, unit: 'mS/cm', quality: 'stale' },
      },
    }, new MemoryStore(), new Date(hour(0)), [])
    expect(signals['sensor.humidity']).toBe(0)
    expect(signals['sensor.water_level_pct']).toBeUndefined()
    expect(signals['sensor.ec']).toBeUndefined()
  })

  it('replays only captures available at the tick and stops using green area after 36 hours', async () => {
    const store = new MemoryStore()
    store.analyses.add([capture(1, 0.1), capture(2, 0.3), capture(3, 0.5), capture(41, 0.9)])
    const result = await backtest(store, {
      fromMs: hour(0), toMs: hour(40), stepMin: 60,
      rule: {
        name: 'Growing', priority: 50, dryRun: false, cooldownMin: null, trigger: { kind: 'tick', everyMin: 60 },
        conditions: { kind: 'compare', op: '>', left: { kind: 'signal', signal: 'pod.1.trend' }, right: { kind: 'signal', signal: 'pod.1.green' } },
        actions: [{ kind: 'notify', message: 'Growing' }],
      },
    })
    const trace = (key: string) => result.traces.find(t => t.key === key)?.values
    expect(trace('pod.1.green')?.slice(0, 4)).toEqual([null, 0.1, 0.3, 0.5])
    expect(trace('pod.1.trend')?.slice(0, 4)).toEqual([null, null, null, 0.2])
    expect(trace('pod.1.green')?.slice(-2)).toEqual([0.5, null])
    expect(result.summary.unknownSteps).toBe(4)
  })
})
