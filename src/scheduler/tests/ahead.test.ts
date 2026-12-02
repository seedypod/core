import { describe, expect, it } from 'vitest'
import { createApp } from '../../../server/app'
import type { AutomationRule } from '../../autopilot/types'
import { SimHal } from '../../hardware/sim'
import { createEventBus } from '../../lib/eventBus'
import { createCore } from '../../server/bootstrap'
import { MemoryStore } from '../../store/memory'
import type { LightSetpoint, Schedule } from '../../store/types'
import { scheduledAhead, type AheadInput } from '../ahead'

const EVERY_DAY = 127
const schedule = (id: string, kind: Schedule['kind'], spec: Schedule['spec'], days = EVERY_DAY): Schedule => ({ id, kind, name: id, enabled: true, days, spec, createdAt: '', updatedAt: '' })
const pump = (minute: number, days = EVERY_DAY) => schedule(`p${minute}`, 'pump', { minute, durationS: 360 }, days)
const light = (setpoints: LightSetpoint[]) => schedule('l', 'light', { setpoints })
/** On at 06:00, a step down to 40 % at 20:01, off at 22:01. */
const steps = light([{ minute: 0, level: 0 }, { minute: 359, level: 0 }, { minute: 360, level: 100 }, { minute: 1200, level: 100 }, { minute: 1201, level: 40 }, { minute: 1320, level: 40 }, { minute: 1321, level: 0 }])
/** A sunrise from 06:00 to 07:00. */
const sunrise = light([{ minute: 0, level: 0 }, { minute: 360, level: 0 }, { minute: 420, level: 100 }, { minute: 1439, level: 100 }])

// 2026-11-30 is a Monday.
const at = (hhmm: string, day = '2026-11-30') => new Date(`${day}T${hhmm}:20Z`)
const ahead = (o: Partial<AheadInput> & Pick<AheadInput, 'now'>) => scheduledAhead({ schedules: [], rules: [], autopilotOn: true, timezone: 'UTC', minutes: 10, ...o })

describe('scheduledAhead', () => {
  it('finds a watering due in the window, and none just past it', () => {
    const schedules = [steps, pump(480), pump(840)]
    expect(ahead({ schedules, now: at('07:55') })).toEqual({ kind: 'pump', at: '2026-11-30T08:00:00.000Z', local: '08:00', inMin: 5, says: 'a watering is due at 08:00' })
    expect(ahead({ schedules, now: at('07:55'), minutes: 4 })).toBeNull()
    expect(ahead({ schedules, now: at('08:00') })?.inMin).toBe(0)
    expect(ahead({ schedules, now: at('08:01') })).toBeNull()
  })

  it('goes by the day each minute falls on, across midnight', () => {
    const tuesdays = [pump(2, 0b0000010)]
    expect(ahead({ schedules: tuesdays, now: at('23:55') })).toMatchObject({ kind: 'pump', local: '00:02', inMin: 7 })
    expect(ahead({ schedules: tuesdays, now: at('23:55', '2026-12-01') })).toBeNull()
    expect(ahead({ schedules: [{ ...pump(480), enabled: false }], now: at('07:55') })).toBeNull()
  })

  it('reads the hour in the unit\'s zone', () => {
    expect(ahead({ schedules: [pump(480)], now: new Date('2026-11-30T15:55:00Z'), timezone: 'America/Los_Angeles' })).toMatchObject({ local: '08:00', inMin: 5 })
  })

  it('names the light coming on, a dim step and the light going off', () => {
    expect(ahead({ schedules: [steps], now: at('05:55') })).toMatchObject({ kind: 'light', local: '06:00', inMin: 5, says: 'the lights come on at 06:00' })
    expect(ahead({ schedules: [steps], now: at('19:55') })).toMatchObject({ kind: 'light', local: '20:01', inMin: 6, says: 'the light dims to 40% at 20:01' })
    expect(ahead({ schedules: [steps], now: at('21:58') })).toMatchObject({ kind: 'light', inMin: 3, says: 'the lights go off at 22:01' })
    expect(ahead({ schedules: [steps], now: at('22:01') })).toMatchObject({ inMin: 0, says: 'the lights are going off' })
  })

  it('counts a ramp under way, and its start', () => {
    expect(ahead({ schedules: [sunrise], now: at('06:30') })).toMatchObject({ kind: 'light', inMin: 0, says: 'a light ramp is under way' })
    expect(ahead({ schedules: [sunrise], now: at('05:55') })).toMatchObject({ inMin: 6, says: 'the lights come on at 06:01' })
    expect(ahead({ schedules: [sunrise], now: at('07:01') })).toBeNull()
  })

  it('says nothing when nothing is due', () => {
    expect(ahead({ schedules: [steps, pump(480), pump(1200)], now: at('12:00') })).toBeNull()
    expect(ahead({ now: at('12:00') })).toBeNull()
  })

  it('counts an Autopilot rule that acts at a time of day, while it may still fire', () => {
    const rule: AutomationRule = { id: 1, name: 'feed', enabled: true, dryRun: false, priority: 50, cooldownMin: null, trigger: { kind: 'timeOfDay', at: '08:05' }, conditions: { kind: 'and', conditions: [] }, actions: [{ kind: 'notify', message: 'x' }, { kind: 'dose', doser: 'dose_1', durationS: { kind: 'literal', value: 5 } }] }
    expect(ahead({ rules: [rule], now: at('08:00') })).toMatchObject({ kind: 'dose', local: '08:05', inMin: 5, says: 'a dose from Autopilot\'s “feed” is due at 08:05' })
    // It may fire up to 10 minutes late.
    expect(ahead({ rules: [rule], now: at('08:12') })).toMatchObject({ kind: 'dose', inMin: 0 })
    expect(ahead({ rules: [rule], now: at('08:16') })).toBeNull()
    expect(ahead({ rules: [{ ...rule, dryRun: true }], now: at('08:00') })).toBeNull()
    expect(ahead({ rules: [rule], now: at('08:00'), autopilotOn: false })).toBeNull()
    expect(ahead({ rules: [{ ...rule, actions: [{ kind: 'notify', message: 'x' }] }], now: at('08:00') })).toBeNull()
    expect(ahead({ rules: [{ ...rule, trigger: { kind: 'tick', everyMin: 1 } }], now: at('08:00') })).toBeNull()
  })
})

describe('GET /api/system/schedule-ahead', () => {
  function unit(clockTrusted?: () => boolean) {
    const store = new MemoryStore()
    store.schedules.upsert({ id: 'p', kind: 'pump', name: 'morning', enabled: true, days: EVERY_DAY, spec: { minute: 480, durationS: 360 } })
    const core = createCore({ hal: new SimHal({ tickMs: 0 }), store, events: createEventBus(), version: 'test', now: () => at('07:55'), clockTrusted })
    return createApp({ ctx: core.ctx }).app
  }

  it('answers hald with the next event, over the window it asks about', async () => {
    const app = unit()
    expect(await (await app.request('/api/system/schedule-ahead?minutes=10')).json()).toEqual({ clockSet: true, next: { kind: 'pump', at: '2026-11-30T08:00:00.000Z', local: '08:00', inMin: 5, says: 'a watering is due at 08:00' } })
    expect(await (await app.request('/api/system/schedule-ahead?minutes=2')).json()).toEqual({ clockSet: true, next: null })
    expect((await (await app.request('/api/system/schedule-ahead')).json() as { next: unknown }).next).not.toBeNull()
  })

  it('says when its clock can\'t be believed yet', async () => {
    expect(await (await unit(() => false).request('/api/system/schedule-ahead?minutes=10')).json()).toMatchObject({ clockSet: false })
  })
})
