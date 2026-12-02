/**
 * What the schedules will do in the next few minutes: a watering, a dose, or a
 * change of the light. hald's USB recovery (hal/crates/hald/src/usb.rs) asks
 * before it reboots for a missing camera hub, so a reboot doesn't land on one.
 * It steps minute by minute through the scheduler's and Autopilot's own
 * functions, so it can't disagree with what they will do.
 */
import { timeOfDayOpen } from '../autopilot/engine'
import { DAYS } from '../autopilot/instance'
import type { AutomationRule } from '../autopilot/types'
import type { Schedule } from '../store/types'
import { curveTarget, pumpsDue, runningOn } from './scheduler'
import { localTime, minuteToHHMM } from './time'

export type AheadKind = 'pump' | 'dose' | 'light'

export interface Ahead {
  kind: AheadKind
  /** The start of the minute it's due. */
  at: string
  /** That minute on the unit's clock, "08:00". */
  local: string
  /** Minutes from now; 0 is under way. */
  inMin: number
  /** In plain words, for hald's log: "a watering is due at 08:00". */
  says: string
}

export interface AheadInput {
  schedules: Schedule[]
  rules: AutomationRule[]
  /** Autopilot's kill switch: off, no rule acts. */
  autopilotOn: boolean
  timezone: string
  now: Date
  minutes: number
}

const RULE_KINDS: Array<[AutomationRule['actions'][number]['kind'], AheadKind, string]> = [['runPump', 'pump', 'a watering'], ['dose', 'dose', 'a dose'], ['setLight', 'light', 'a light change']]

/** The first watering, dose or light change from now to `minutes` ahead, or null when there's none. */
export function scheduledAhead(o: AheadInput): Ahead | null {
  const start = Math.floor(o.now.getTime() / 60_000) * 60_000
  const time = (k: number) => localTime(new Date(start + k * 60_000), o.timezone)
  const level = (k: number) => {
    const lt = time(k)
    return curveTarget(runningOn(o.schedules, lt.weekday), lt.minute) ?? 0
  }
  // Only rules that act on their own at a time of day; one in dry run only logs.
  const rules = o.autopilotOn ? o.rules.filter(r => r.enabled && !r.dryRun && r.trigger.kind === 'timeOfDay') : []
  let before = level(-1)
  for (let k = 0; k <= o.minutes; k++) {
    const lt = time(k)
    const local = minuteToHHMM(lt.minute)
    const due = (kind: AheadKind, says: string): Ahead => ({ kind, at: new Date(start + k * 60_000).toISOString(), local, inMin: k, says })
    if (pumpsDue(runningOn(o.schedules, lt.weekday), lt.minute).length > 0) return due('pump', `a watering is due at ${local}`)
    for (const r of rules) {
      if (r.trigger.kind !== 'timeOfDay') continue
      const at = timeOfDayOpen(r.trigger, lt.minute, DAYS[lt.weekday] ?? 'monday')
      const does = RULE_KINDS.find(([action]) => r.actions.some(a => a.kind === action))
      if (at === null || !does) continue
      return due(does[1], `${does[2]} from Autopilot's “${r.name}” is due at ${minuteToHHMM(at)}`)
    }
    const after = level(k)
    if (after !== before) {
      if (before === 0) return due('light', k === 0 ? 'the lights are coming on' : `the lights come on at ${local}`)
      if (after === 0) return due('light', k === 0 ? 'the lights are going off' : `the lights go off at ${local}`)
      return due('light', k === 0 ? 'a light ramp is under way' : `the light ${after < before ? 'dims' : 'brightens'} to ${after}% at ${local}`)
    }
    before = after
  }
  return null
}
