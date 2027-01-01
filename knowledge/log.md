# Knowledge update log

## 2026-12-31

- **Update**: [Gardyn hardware map](hardware/gardyn-hardware-map.md): the pump, its power and the water level are measured on our 3.0; seedypod is validated on a Home 4.0 too.

## 2026-12-10

- **Creation**: [Basil and pests](plants/basil-pests.md): basil helped greenhouse aphid control by feeding predatory lacewings and raised parasitism in an orchard without cutting damage; nothing shows it repels pests in an indoor tower, and basil gets aphids itself.
- **Update**: [Community nutrients](nutrients/community-nutrients.md) adds the r/Gardyn HydroBoost-alternative thread (PHLO, no peroxide with it, a citric acid cleaning run), why PHLO and pH Up cancel when both are dosed by habit, and why the maintainer chose MaxiGro.

## 2026-11-20

- **Creation**: [Thinning](plants/thinning.md), Gardyn's per-plant count of sprouts to keep, behind the thin chore and the catalog's `thinTo`, with the four plants whose pages disagree.
- **Creation**: [Plant pages](plants/plant-pages.md), the facts and care and harvest notes taken from all 140 plant pages in Gardyn's help centre.
- **Update**: [Catalog provenance](plants/catalog-provenance.md) lists the new fields and the sprout-days precedence.

## 2026-11-17

- **Creation**: [Zone tolerance](plants/zone-tolerance.md), the zones beyond its ideal one a plant does acceptably in, by category, and their costs to the pod planner: Gardyn's one-zone-lower rule first, one higher too for herbs, flowers and legumes, never below medium for fruiting plants.

## 2026-11-16

- **Creation**: [Pump dry and air-lock trace](operations/pump-dry-trace-2026-11-16.md), the supervised dry run (#220): 0.55–0.71 A dry vs 0.93 A wet, a ~70 s air lock after re-submerging that cleared by itself, pointing to a 0.80 A cutoff and a grace of at least 3000 ms.
- **Creation**: [Pump wet trace](operations/pump-wet-trace-2026-11-16.md), the unit's first real wet pump-current trace (0.93 A at 100 % duty, ~2.3 s ramp), with the capture's CSV. It puts the guard's synthetic 1.87 A assumption and the 1000 ms default grace in question (#220).

## 2026-11-11

- **Creation**: [Germination](plants/germination.md), Gardyn's guidance for sprouting yCubes in the tower, behind the grow protocol's germination and seedling checks (ADR 0030). Gardyn says nothing about domes in the tower, so there's no dome check.
- **Creation**: [Watering schedules](watering/schedules.md), pump-cycle starting points by growth stage from Gardyn's first-watering guidance and r/Gardyn owners, behind the Water page's presets and MCP's `pump_presets`.

## 2026-11-09

- **Creation**: [Gardyn feeding guidance](nutrients/gardyn-feeding-guidance.md) from Gardyn's help centre and blog, and [community nutrients](nutrients/community-nutrients.md) from the r/Gardyn archive and product labels.
- **Update**: The [Gardyn hardware map](hardware/gardyn-hardware-map.md) records what the 2026-11-06 bring-up measured on our unit.

## 2026-11-02

- **Creation**: [Gardyn light zones](plants/gardyn-light-zones.md), re-measured from Gardyn's map and matching `lightZones.ts`; [catalog provenance](plants/catalog-provenance.md) for the 139-plant planner catalog; [My Pod Planner cross-check](evaluation/mypodplanner-crosscheck-2026-11-02.md).

## 2026-10-31

- **Creation**: Established the OKF v0.2 bundle with the [Gardyn hardware map](hardware/gardyn-hardware-map.md) and [upstream failure modes](hardware/upstream-failure-modes.md) as unverified drafts sourced from iot-root/garden-of-eden, and the [pump safety limits](operations/pump-safety-limits.md) with provenance for each default. No hardware has been probed yet.
