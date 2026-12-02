import { cn } from '@/lib/utils'
import { podPlaces } from '@/src/components/Grow/towerLayout'
import { cameraOf, type Camera, type PodRegions } from '@/src/vision/regions'
import type { Pod } from './PodCard'
import { shortName } from './pods'

/** What a pod's cell says is in it: the plant's short name, or empty (capped, no yCube). */
export const cellName = (pod: Pod | undefined) => (pod?.plant && pod.status !== 'empty' ? shortName(pod.plant) : 'empty')

/**
 * Which pod is where, beside the photo: the camera's 15 slots as the tower
 * stands, its three poles across and five rows down, numbered as the rest of
 * the app numbers them (towerLayout.ts, regions.ts). Each cell says what is
 * planted there; a pod this camera has no box for is dashed. Pointing at a
 * cell lights its box on the photo and the other way round; picking a cell
 * picks its box.
 */
export function TowerMap({ camera, boxes, pod, active, onHover, onPick }: {
  camera: Camera
  boxes: PodRegions
  pod: (slot: number) => Pod | undefined
  active: number | null
  onHover: (slot: number | null) => void
  onPick: (slot: number) => void
}) {
  const places = podPlaces(30).filter(p => cameraOf(p.slot) === camera)
  return (
    <div className="flex min-w-0 flex-col gap-1.5" data-testid="tower-map">
      <div className="grid grid-cols-3 gap-1" role="group" aria-label={`${camera === 'upper' ? 'Upper' : 'Lower'} camera pods on the tower`}>
        {places.map(({ slot }) => {
          const name = cellName(pod(slot))
          const boxed = !!boxes[slot]
          return (
            <button
              key={slot}
              type="button"
              data-cell={slot}
              aria-label={`Pod ${slot}: ${name}${boxed ? '' : ', no box'}`}
              aria-pressed={active === slot}
              className={cn(
                'flex min-w-0 cursor-pointer flex-col items-start rounded-[6px] border px-1.5 py-1 text-left outline-none focus-visible:border-fg',
                boxed ? 'border-solid' : 'border-dashed',
                active === slot ? 'border-fg bg-active' : 'border-line bg-transparent hover:border-fg-3',
              )}
              onPointerEnter={() => onHover(slot)}
              onPointerLeave={() => onHover(null)}
              onClick={() => onPick(slot)}
            >
              <span className="font-mono text-[11px] leading-[14px] text-fg">{slot}</span>
              <span className={cn('w-full truncate text-[11px] leading-[14px]', name === 'empty' ? 'text-fg-3' : 'text-fg-2')}>{name}</span>
            </button>
          )
        })}
      </div>
      <p className="m-0 text-[11px] leading-[15px] text-fg-3">Three poles as the camera sees them, numbered across then down. Gardyn&apos;s own numbering is unverified.</p>
    </div>
  )
}
