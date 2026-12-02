import type { WeightUnit } from '../profile/types.js'
import { displayWeightFromKg, formatWeightFromKg } from '../profile/weight-units.js'
import type { LastPerformance, Progression } from './types.js'

type LastSet = LastPerformance['sets'][number]

// The same set number from last time, or last time's final set when this
// session goes beyond it.
export function lastTimeSet(last: LastPerformance | null | undefined, setNumber: number): LastSet | null {
  if (!last?.sets.length) return null
  return last.sets.find(set => set.setNumber === setNumber) ?? last.sets.at(-1)!
}

export function lastTimeText(set: LastSet, unit: WeightUnit): string {
  if (set.durationSec) return `Last time: ${set.durationSec} s`
  if (!set.weight) return `Last time: ${set.reps} reps`
  return `Last time: ${formatWeightFromKg(set.weight, unit)} x ${set.reps}`
}

function amount(value: number, unit: string): string {
  return `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${unit}`
}

/** The server's target when it says something to act on; first-time has nothing yet. */
export function activeTarget(progression: Progression | null | undefined): Progression | null {
  return progression && progression.kind !== 'first-time' ? progression : null
}

/** Load in the display unit, or null for unloaded work. */
export function targetLoad(target: Progression, unit: WeightUnit): number | null {
  return target.weightKg && target.weightKg > 0 ? displayWeightFromKg(target.weightKg, unit) : null
}

export function progressionHint(progression: Progression | null | undefined, unit: WeightUnit): string | null {
  const target = activeTarget(progression)
  if (!target) return null
  const load = targetLoad(target, unit)
  if (target.kind === 'build-time') return `Aim for ${target.durationSec} s`
  if (target.kind === 'build-reps' || load === null) return `Aim for ${target.reps} reps`
  if (target.kind === 'increase') return `Try ${amount(load, unit)}`
  if (target.kind === 'stall') return `Drop to ${amount(load, unit)}`
  return `Repeat ${amount(load, unit)}`
}

/** The change from last time's working load, for the chip ("+2.5 kg", "-7.5 kg"). */
export function loadChangeText(target: Progression, last: LastPerformance, unit: WeightUnit): string | null {
  const load = targetLoad(target, unit)
  const before = Math.max(0, ...last.sets.map(set => set.weight ?? 0))
  if (load === null || before <= 0) return null
  const change = Math.round((load - displayWeightFromKg(before, unit)) * 100) / 100
  if (change === 0) return null
  return `${change > 0 ? '+' : '-'}${amount(Math.abs(change), unit)}`
}

/** The first set's starting values from the target, as input strings. */
export function targetInputs(target: Progression, unit: WeightUnit): { reps: string, weight: string } | null {
  const count = target.kind === 'build-time' ? target.durationSec : target.reps
  if (!count) return null
  const load = targetLoad(target, unit)
  return { reps: String(count), weight: load === null ? '' : String(load) }
}
