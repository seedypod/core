import { ChevronDown } from 'lucide-react'
import { SegmentedControl } from '@/src/components/ds/forms'
import { WaterQualityHistory } from '@/src/components/Sensors/WaterQualityHistory'
import type { SensorId } from '@/src/hardware/contract'
import { trpc } from '@/src/utils/trpc'
import { fmtWhen } from './pumpCycles'

const RANGES = [{ value: '24', label: '24h' }, { value: '168', label: '7d' }, { value: '720', label: '30d' }] as const
type Hours = typeof RANGES[number]['value']
const CHARTED: SensorId[] = ['ph', 'ec']

/** What a top-off seen in the EC readings (ADR 0036) means for the numbers under it: nothing is read from them while the tank mixes, then only from where it settled. */
export function topOffLine(t: { at: string, before: number, after: number, settledAt: string | null }, now: Date): string {
  const step = `EC ${t.before.toFixed(2)} → ${t.after.toFixed(2)} mS/cm`
  if (t.settledAt === null) return `Top-off detected, settling. ${fmtWhen(new Date(t.at), now)}: ${step} so far. No trend or alert is taken from pH or EC until the tank has mixed.`
  return `Top-off detected. ${fmtWhen(new Date(t.at), now)}: ${step}, settled by ${fmtWhen(new Date(t.settledAt), now)}. Trends and averages of pH and EC count from there.`
}

export function WaterQuality({ open, onOpenChange, hours, onHours, available }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  hours: Hours
  onHours: (hours: Hours) => void
  available: SensorId[]
}) {
  const devices = trpc.devices.list.useQuery().data
  const external = trpc.externalSources.list.useQuery().data
  const topOff = trpc.tank.topOff.useQuery(undefined, { refetchInterval: 60_000 }).data
  // History outlasts a source's token and last reading. Chart each quantity once.
  const ids = CHARTED.filter(id => available.includes(id)
    || devices?.sensors.some(d => d.status === 'ready' && d.ids.includes(id))
    || external?.some(s => s.sensors.includes(id)))
  if (ids.length === 0) return null
  return (
    <div className="flex flex-col gap-2.5 scroll-mt-4" data-testid="water-quality">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex-1">
          <button
            type="button"
            id="water-quality-toggle"
            className="flex min-h-10 w-full cursor-pointer items-center gap-2 whitespace-nowrap text-base font-medium hover:text-fg-2"
            aria-expanded={open}
            aria-controls="water-quality-history"
            onClick={() => onOpenChange(!open)}
          >
            <ChevronDown size={16} aria-hidden className={open ? '' : '-rotate-90'} />
            Water quality
          </button>
        </h2>
        {open && <SegmentedControl size="sm" ariaLabel="Water quality range" value={hours} options={RANGES} onChange={onHours} className="font-mono" />}
      </div>
      {topOff && <p className="text-xs leading-normal text-fg-2 text-pretty" data-testid="top-off">{topOffLine(topOff, new Date())}</p>}
      <div id="water-quality-history" hidden={!open}>
        {open && <WaterQualityHistory ids={ids} hours={Number(hours)} />}
      </div>
    </div>
  )
}
