import { describe, expect, it } from 'vitest'
import { BUILTIN, findPlant, makeCatalog } from '@/src/plants/catalog'
import { offZones } from '../offZone'

/** A Home's 30 pods, empty but for `planted`. */
const home = (planted: Record<number, { plant: string | null, status?: string }>) =>
  Array.from({ length: 30 }, (_, i) => {
    const p = planted[i + 1]
    return { slot: i + 1, status: p ? p.status ?? 'growing' : 'empty', plant: p?.plant ?? null }
  })

describe('offZones', () => {
  it('marks a plant outside every zone it tolerates, naming the pod’s zone and the plant’s', () => {
    const off = offZones(home({ 1: { plant: 'Tokyo Bekana' } }), BUILTIN)
    expect([...off]).toEqual([[1, { zone: 'low', want: 'high', text: 'Low light; Tokyo Bekana wants high' }]])
  })

  it('leaves a plant in its own zone or one it tolerates alone: basil in high light is fine', () => {
    expect(offZones(home({ 5: { plant: 'Basil' }, 8: { plant: 'Basil' }, 11: { plant: 'Tokyo Bekana' } }), BUILTIN).size).toBe(0)
  })

  it('leaves out empty pods, a plant left named in an emptied pod, and plants the catalog doesn’t know', () => {
    const pods = home({ 1: { plant: null }, 2: { plant: 'Tokyo Bekana', status: 'empty' }, 3: { plant: 'Mystery Weed' } })
    expect(offZones(pods, BUILTIN).size).toBe(0)
    // A pod off the tower has no zone to be outside of.
    expect(offZones([{ slot: 40, status: 'growing', plant: 'Tokyo Bekana' }], BUILTIN).size).toBe(0)
  })

  it('reads the pod’s plant name loosely, and holds a custom plant to its own zones', () => {
    expect(offZones(home({ 1: { plant: 'tokyo bekana' } }), BUILTIN).get(1)?.text).toBe('Low light; Tokyo Bekana wants high')
    const base = findPlant('tokyo-bekana')
    if (!base) throw new Error('tokyo-bekana missing')
    const shady = { ...base, id: 'shady-bekana', name: 'Shady Bekana', custom: true, tolerates: [{ zone: 'low' as const, cost: 3 }] }
    expect(offZones(home({ 1: { plant: 'Shady Bekana' } }), makeCatalog([shady])).size).toBe(0)
    expect(offZones(home({ 1: { plant: 'Shady Bekana' } }), BUILTIN).size).toBe(0)
  })

  it('reads a Studio by its own zones', () => {
    const studio = Array.from({ length: 16 }, (_, i) => ({ slot: i + 1, status: i + 1 === 2 ? 'growing' : 'empty', plant: i + 1 === 2 ? 'Sweet Pepper' : null }))
    expect(offZones(studio, BUILTIN).get(2)?.text).toBe('Low light; Sweet Pepper wants high')
  })
})
