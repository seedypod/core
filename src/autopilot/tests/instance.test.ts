import { describe, expect, it, vi } from 'vitest'
import { LightArbiter } from '../../control/light'
import { SimHal } from '../../hardware/sim'
import { createEventBus } from '../../lib/eventBus'
import { MemoryStore } from '../../store/memory'
import { createAutopilot } from '../instance'

const ts = '2026-12-01T12:00:00Z'

function setup() {
  const store = new MemoryStore()
  const hal = new SimHal({ tickMs: 0 })
  const light = new LightArbiter({ hal })
  const events = createEventBus()
  const changed: string[] = []
  events.subscribe((e) => {
    if (e.kind === 'mutation') changed.push(e.path)
  })
  const engine = createAutopilot({ store, hal, light, events, now: () => new Date(ts) })
  const rule = store.automations.create({
    name: 'Water', enabled: true, dryRun: false, priority: 50, cooldownMin: null,
    trigger: { kind: 'tick', everyMin: 1 }, conditions: { kind: 'and', conditions: [] },
    actions: [{ kind: 'runPump', durationS: { kind: 'literal', value: 30 }, level: 20 }],
  }, ts)
  const runs = () => store.automations.runs({ automationId: rule.id, limit: 5 })
  return { engine, hal, changed, runs }
}

describe('Autopilot pump commands', () => {
  it('sends the bounded run through the HAL and announces the change', async () => {
    const { engine, hal, changed, runs } = setup()
    await engine.tick()
    expect(hal.snapshot().actuators.pump).toMatchObject({ on: true, level: 20, remainingS: 30 })
    expect(changed).toContain('actuators.pump')
    expect(runs()).toMatchObject([{ outcome: 'fired' }])
    hal.tick(30)
    expect(hal.snapshot().actuators.pump?.on).toBe(false)
  })

  it.each([
    ['fault', 'dry-run'],
    ['off', 'pump stayed off (refused by the hardware guard)'],
    ['exception', 'HAL unavailable'],
  ])('records a refusal without retrying or announcing a pump change on %s', async (mode, reason) => {
    const { engine, hal, changed, runs } = setup()
    const command = vi.spyOn(hal, 'setActuator')
    if (mode === 'exception') command.mockRejectedValue(new Error(reason))
    else command.mockResolvedValue({ on: false, level: 0, since: ts, remainingS: null, fault: mode === 'fault' ? reason : null })
    await engine.tick()
    expect(command).toHaveBeenCalledExactlyOnceWith('pump', { on: true, durationS: 30, level: 20 })
    expect(runs()).toMatchObject([{ outcome: 'refused', detail: { actions: [{ kind: 'runPump', refused: reason }] } }])
    expect(changed).not.toContain('actuators.pump')
  })
})
