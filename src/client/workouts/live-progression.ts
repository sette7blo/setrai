import type { WeightUnit } from '../profile/types.js'
import { displayWeightFromKg, formatWeightFromKg, inputWeightToKg } from '../profile/weight-units.js'
import type { LastPerformance } from './types.js'

type LastSet = LastPerformance['sets'][number]

const INCREMENT: Record<WeightUnit, number> = { kg: 2.5, lb: 5 }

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

// Top of the prescribed range: "6-8" -> 8, "10" -> 10. Anything else ("AMRAP",
// "30s") has no numeric target and gets no hint.
export function topOfRepRange(reps: string): number | null {
  const match = /^\s*(?:\d+\s*[-–]\s*)?(\d+)\s*$/.exec(reps)
  return match ? Number(match[1]) : null
}

// Bottom of the prescribed range: "6-8" -> 6, "10" -> 10.
export function bottomOfRepRange(reps: string): number | null {
  const match = /^\s*(\d+)\s*(?:[-–]\s*\d+\s*)?$/.exec(reps)
  return match ? Number(match[1]) : null
}

export interface ProgressionTarget {
  /** Stored in kg; shown in the profile unit. */
  weightKg: number
  reps: number
  kind: 'increase' | 'repeat'
  /** Load in the display unit, already rounded to a loadable number. */
  shown: number
  reason: string
}

function shownText(value: number, unit: WeightUnit): string {
  return `${value.toLocaleString(undefined, { maximumFractionDigits: 1 })} ${unit}`
}

// Double progression: every done set last time reached the top of the range,
// so add one increment and start again from the bottom of the range;
// otherwise repeat last time's load and reps.
export function progressionTarget(last: LastPerformance | null | undefined, targetReps: string, unit: WeightUnit): ProgressionTarget | null {
  const top = topOfRepRange(targetReps)
  const bottom = bottomOfRepRange(targetReps)
  if (top === null || bottom === null || !last?.sets.length || last.sets.some(set => set.durationSec)) return null
  const heaviest = Math.max(...last.sets.map(set => set.weight ?? 0))
  if (heaviest <= 0) return null
  const current = displayWeightFromKg(heaviest, unit)
  const done = last.sets.map(set => set.reps).join(', ')
  if (last.sets.every(set => set.reps >= top)) {
    // Whole pounds, or half kilograms, so the suggestion is a loadable number.
    const precision = unit === 'lb' ? 1 : 0.5
    const shown = Math.round((current + INCREMENT[unit]) / precision) * precision
    return { weightKg: inputWeightToKg(shown, unit), reps: bottom, kind: 'increase', shown,
      reason: `Last time every set reached ${top} reps (${done} at ${shownText(current, unit)}), so the load goes up.` }
  }
  const reps = last.sets.at(0)!.reps
  return { weightKg: heaviest, reps: Math.max(1, reps), kind: 'repeat', shown: current,
    reason: `Last time not every set reached ${top} reps (${done} at ${shownText(current, unit)}), so the load stays.` }
}

export function progressionHint(last: LastPerformance | null | undefined, targetReps: string, unit: WeightUnit): string | null {
  const target = progressionTarget(last, targetReps, unit)
  if (!target) return null
  return `${target.kind === 'increase' ? 'Try' : 'Repeat'} ${shownText(target.shown, unit)}`
}

/** The increase over last time, in the display unit, for the chip. */
export function increaseText(target: ProgressionTarget, last: LastPerformance, unit: WeightUnit): string {
  const before = displayWeightFromKg(Math.max(...last.sets.map(set => set.weight ?? 0)), unit)
  const step = Math.round((target.shown - before) * 10) / 10
  return `+${shownText(step, unit)}`
}
