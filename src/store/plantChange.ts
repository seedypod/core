import type { PlantEvent, PlantOrigin, Pod } from './types'

/** Keep identity through a physical move, even for two identical seedlings. */
export function plantChange(before: Pod, after: Pod, current: PlantOrigin, from?: PlantOrigin): Omit<PlantEvent, 'id'> | null {
  const { slot, updatedAt: ts } = after
  if (after.status === 'empty') {
    if (before.status === 'empty' || from) return null
    return { slot, ts, plantId: current.plantId, plant: before.plant ?? 'Unnamed plant', detail: 'Removed' }
  }
  const plant = after.plant ?? 'Unnamed plant'
  if (from && from.slot !== slot) return { slot, ts, plantId: from.plantId, plant, detail: `Moved from pod ${from.slot}` }
  if (!from && (before.status === 'empty' || (before.plant && after.plant !== before.plant) || (after.status === 'seeded' && before.plantedAt !== after.plantedAt))) {
    const plantId = crypto.getRandomValues(new Uint32Array(4)).join('-')
    return { slot, ts, plantId, plant, detail: `Added · ${after.status}${after.plantedAt ? ` · sown ${after.plantedAt}` : ''}` }
  }
  const changes: string[] = []
  if (after.lastHarvestAt && before.lastHarvestAt !== after.lastHarvestAt) changes.push('Harvested')
  if (before.status !== after.status) changes.push(`${before.status} → ${after.status}`)
  if (before.plant !== after.plant) changes.push('Name changed')
  if (before.plantedAt !== after.plantedAt) changes.push(`Sow date ${after.plantedAt ?? 'cleared'}`)
  if (before.notes !== after.notes) changes.push('Notes updated')
  return changes.length ? { slot, ts, plantId: current.plantId, plant, detail: changes.join(' · ') } : null
}
