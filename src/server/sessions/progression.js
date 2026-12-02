// Next-session targets from an exercise's recent history (double progression).
// Pure: callers pass the history, prescription, step and unit; nothing is read here.

const KG_PER_LB = 0.45359237
const LOWER_BODY = new Set(['quadriceps', 'hamstrings', 'glutes', 'calves'])
const TIMED_STEP_SEC = 5

function round(value, precision) {
  return Number((Math.round(value / precision) * precision).toFixed(3))
}

function toDisplay(kg, unit) {
  return round(unit === 'lb' ? kg / KG_PER_LB : kg, 0.1)
}

function toKg(value, unit) {
  return unit === 'lb' ? Math.round(value * KG_PER_LB * 1000) / 1000 : round(value, 0.001)
}

function loadText(value, unit) {
  return `${Number(value.toFixed(2))} ${unit}`
}

export function repRange(prescribed) {
  const match = /^\s*(\d+)\s*(?:[-–]\s*(\d+)\s*)?$/.exec(String(prescribed ?? ''))
  if (!match) return null
  const bottom = Number(match[1])
  const top = Number(match[2] ?? match[1])
  return top >= bottom ? { bottom, top } : null
}

/** The load step in the display unit: the exercise's own, or its equipment's default. */
export function loadStep(exercise, unit) {
  if (exercise?.load_step_kg > 0) return unit === 'lb' ? Math.max(0.5, round(exercise.load_step_kg / KG_PER_LB, 0.5)) : exercise.load_step_kg
  const equipment = new Set(exercise?.equipment ?? [])
  const lower = LOWER_BODY.has(exercise?.muscle_group)
  if (equipment.has('barbell')) return unit === 'lb' ? (lower ? 10 : 5) : (lower ? 5 : 2.5)
  if (['dumbbells', 'kettlebell', 'steel-mace'].some(item => equipment.has(item))) return unit === 'lb' ? 5 : 2
  return unit === 'lb' ? 5 : 2.5
}

function working(sets) {
  const heaviest = Math.max(0, ...sets.map(set => set.weight ?? 0))
  const top = sets.filter(set => (set.weight ?? 0) === heaviest)
  return { heaviest, weakest: Math.min(...top.map(set => set.reps)), sets: top }
}

/**
 * history: recent performances, newest first ({ sets: [{ reps, weight, durationSec }] }).
 * Returns null when nothing sensible can be suggested.
 */
export function progressionTarget({ prescribed, history, exercise, unit = 'kg' }) {
  const latest = history?.[0]
  const range = repRange(prescribed)
  if (!latest?.sets.length) {
    return range ? { kind: 'first-time', weightKg: null, reps: range.bottom, durationSec: null, reason: 'No history for this exercise yet.' } : null
  }
  const sets = latest.sets

  if (sets.some(set => set.durationSec)) {
    const shortest = Math.min(...sets.map(set => set.durationSec ?? 0))
    const heaviest = Math.max(0, ...sets.map(set => set.weight ?? 0))
    return { kind: 'build-time', weightKg: heaviest > 0 ? heaviest : null, reps: null, durationSec: shortest + TIMED_STEP_SEC,
      reason: `Your shortest set last time was ${shortest} s, so aim for ${shortest + TIMED_STEP_SEC} s.` }
  }
  if (!range) return null

  const done = sets.map(set => set.reps).join(', ')
  const now = working(sets)
  if (now.heaviest <= 0) {
    const reps = now.weakest + 1
    const reason = now.weakest >= range.top
      ? `Every set last time passed ${range.top} reps (${done}). Add load or a harder variation when ${reps} feels easy.`
      : `Last time: ${done} reps. Add one rep to your weakest set.`
    return { kind: 'build-reps', weightKg: null, reps, durationSec: null, reason }
  }

  const step = loadStep(exercise, unit)
  // Loadable numbers: whole pounds or half kilograms, finer only for a custom step
  // that needs it (the app records loads to 0.1).
  const precision = unit === 'lb' ? (step < 1 ? 0.5 : 1) : (step % 0.5 === 0 ? 0.5 : 0.1)
  const current = toDisplay(now.heaviest, unit)
  const at = `${done} at ${loadText(current, unit)}`

  if (now.sets.every(set => set.reps >= range.top) && latest.effort === 'hard') {
    return { kind: 'repeat', weightKg: now.heaviest, reps: range.top, durationSec: null,
      reason: `Every set reached ${range.top} reps (${at}), but you rated it hard, so the load stays.` }
  }
  if (now.sets.every(set => set.reps >= range.top)) {
    const shown = round(current + step, precision)
    return { kind: 'increase', weightKg: toKg(shown, unit), reps: range.bottom, durationSec: null,
      reason: `Last time every set reached ${range.top} reps (${at}), so the load goes up ${loadText(step, unit)}.` }
  }

  const previous = history[1]?.sets.length && !history[1].sets.some(set => set.durationSec) ? working(history[1].sets) : null
  if (now.weakest < range.bottom && previous && previous.heaviest > 0 && previous.weakest < range.bottom) {
    const drop = Math.max(step, round(current * 0.1, step))
    const shown = round(current - drop, precision)
    if (shown > 0) {
      return { kind: 'stall', weightKg: toKg(shown, unit), reps: range.bottom, durationSec: null,
        reason: `Two sessions in a row below ${range.bottom} reps (${at}). Drop to ${loadText(shown, unit)} and build back up.` }
    }
  }

  const reps = Math.min(now.weakest + 1, range.top)
  return { kind: 'repeat', weightKg: now.heaviest, reps, durationSec: null,
    reason: `Last time not every set reached ${range.top} reps (${at}). Same load; aim for ${reps} on every set.` }
}
