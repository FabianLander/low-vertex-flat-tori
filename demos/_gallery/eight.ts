/**
 * The seven 8-vertex triangulations only — `byId` without the 9- and 10-vertex censuses,
 * which `@core/triangulations` builds eagerly (≈ 0.7 MB of data a gallery page never uses).
 */
import { makeTriangulation, type Triangulation } from '@core/topology/triangulation.ts'
import { EIGHT_VERTEX } from '@core/triangulations/eightVertex.ts'
import { MARKINGS } from '@core/triangulations/eightVertex.markings.generated.ts'

const EIGHT: readonly Triangulation[] = EIGHT_VERTEX.map((d) => makeTriangulation(d, MARKINGS[d.id]))

export function byId(id: string): Triangulation {
  const t = EIGHT.find((x) => x.id === id)
  if (!t) throw new Error(`no 8-vertex triangulation '${id}'`)
  return t
}
