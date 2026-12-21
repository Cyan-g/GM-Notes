// A spell's area measured with a TaleSpire ruler (components/spells/TsRuler.vue): which ruler fits the area, how big
// the measured one is, and which points lie in it. Plain math on TaleSpire's ruler and mini positions (in tiles, y up),
// without TaleSpire; tests/rulerArea.mjs checks it.
import type { SpellArea } from '../model/types'

export interface Pt { x: number; y: number; z: number }
/** A finished ruler: a line's points, or a sphere's, cone's or box's start and end, a cone's angle. */
export interface Measured { kind: string; positions?: Pt[]; startPosition?: Pt; endPosition?: Pt; angle?: number }

/** The ruler kinds to ask for, in order (a cube: the box ruler, under either name; TaleSpire's docs name neither). */
export function rulerKinds(a: SpellArea): string[] {
  if (a.shape === 'cube') return ['box', 'cube']
  if (a.shape === 'cone' || a.shape === 'line') return [a.shape]
  return ['sphere']
}

const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z })
const len = (v: Pt) => Math.hypot(v.x, v.y, v.z)
const dot = (a: Pt, b: Pt) => a.x * b.x + a.y * b.y + a.z * b.z
/** A cone's angle in degrees (TaleSpire's docs don't say its unit: a small number is taken as radians). */
export const coneDegrees = (angle: number) => (angle > 2 * Math.PI ? angle : (angle * 180) / Math.PI)

/** How big the measured ruler is, in tiles: a sphere's radius, a cone's or a line's length, a box's sides. */
export function measuredSize(m: Measured): number[] {
  if (m.positions?.length) { let n = 0; for (let i = 1; i < m.positions.length; i++) n += len(sub(m.positions[i], m.positions[i - 1])); return [n] }
  if (!m.startPosition || !m.endPosition) return []
  const d = sub(m.endPosition, m.startPosition)
  if (m.kind === 'box' || m.kind === 'cube') return [Math.abs(d.x), Math.abs(d.z), Math.abs(d.y)]
  return [len(d)]
}

/** The shortest distance from p to the segment a–b. */
function toSegment(p: Pt, a: Pt, b: Pt): number {
  const ab = sub(b, a), t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / (dot(ab, ab) || 1)))
  return len(sub(p, { x: a.x + ab.x * t, y: a.y + ab.y * t, z: a.z + ab.z * t }))
}

/** Whether p is in the measured area (a line: within `halfWidth` tiles of it). A little slack for a mini's base. */
export function inArea(m: Measured, p: Pt, halfWidth = 0.5): boolean {
  const slack = 0.25
  if (m.positions?.length) return m.positions.some((q, i) => i > 0 && toSegment(p, m.positions![i - 1], q) <= halfWidth + slack)
  const s = m.startPosition, e = m.endPosition
  if (!s || !e) return false
  const d = sub(e, s), v = sub(p, s), r = len(d)
  if (m.kind === 'box' || m.kind === 'cube') {
    const within = (k: 'x' | 'y' | 'z') => p[k] >= Math.min(s[k], e[k]) - slack && p[k] <= Math.max(s[k], e[k]) + slack
    return within('x') && within('z') && (Math.abs(d.y) < 0.01 || within('y'))
  }
  if (m.kind === 'line') return toSegment(p, s, e) <= halfWidth + slack
  if (len(v) > r + slack) return false
  if (m.kind !== 'cone') return true
  if (len(v) < 0.01) return true
  const half = coneDegrees(m.angle ?? 53.13) / 2
  return (Math.acos(Math.max(-1, Math.min(1, dot(v, d) / (len(v) * (r || 1))))) * 180) / Math.PI <= half + 1
}
