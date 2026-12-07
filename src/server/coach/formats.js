// Timed formats in coach drafts. A draft exercise carries the same fields as a
// row in the program builder (src/client/workouts/builder-plan.ts): an EMOM
// section and shared interval, work seconds, or a superset group. Blocks are
// built from them the way the builder builds them, so a coach program opens
// in the builder as it was drafted.

const MAX_SECTIONS = 10
const MAX_ROUNDS = 30
const MIN_SLOT = 10
const MAX_SLOT = 600

function whole(value, min, max) {
  const number = Number(value)
  return Number.isInteger(number) && number >= min && number <= max ? number : null
}

// Reads the format fields of one raw draft exercise.
export function formatFields(raw) {
  const section = whole(raw?.section, 0, 50) ?? 0
  const fields = {}
  if (section > 0) {
    fields.section = section
    fields.interval = whole(raw?.interval, 0, 50) ?? 0
    const work = whole(raw?.workSeconds, 0, MAX_SLOT) ?? 0
    if (work > 0) fields.workSeconds = work
  } else if (typeof raw?.superset === 'string' && raw.superset.trim()) {
    fields.superset = raw.superset.trim().slice(0, 8).toUpperCase()
  }
  return fields
}

// The rounds an exercise may ask for: EMOM sections run longer than sets.
export function maxSets(raw) {
  return (whole(raw?.section, 1, 50) ?? 0) > 0 ? MAX_ROUNDS : 10
}

// Makes the format fields of checked draft exercises consistent, as the builder
// requires: one round count per section, one length per shared interval, work
// inside its slot, and supersets of at least two. Sections are renumbered 1..n.
export function settleFormats(entries) {
  const order = []
  for (const entry of entries) if (entry.section && !order.includes(entry.section)) order.push(entry.section)
  const kept = order.slice(0, MAX_SECTIONS)
  for (const entry of entries) {
    if (!entry.section) continue
    if (!kept.includes(entry.section)) {
      delete entry.section
      delete entry.interval
      delete entry.workSeconds
      continue
    }
    entry.section = kept.indexOf(entry.section) + 1
    if (entry.restSeconds < MIN_SLOT) entry.restSeconds = 60
  }
  for (let section = 1; section <= kept.length; section += 1) {
    const rows = entries.filter((entry) => entry.section === section)
    for (const entry of rows) entry.sets = rows[0].sets
    const slots = new Map()
    for (const entry of rows) {
      if (!entry.interval) continue
      if (!slots.has(entry.interval)) slots.set(entry.interval, entry.restSeconds)
      entry.restSeconds = slots.get(entry.interval)
    }
    for (const entry of rows) if (entry.workSeconds && entry.workSeconds > entry.restSeconds) delete entry.workSeconds
  }
  const groups = new Map()
  for (const entry of entries) if (entry.superset) groups.set(entry.superset, (groups.get(entry.superset) ?? 0) + 1)
  for (const entry of entries) if (entry.superset && groups.get(entry.superset) < 2) delete entry.superset
  return entries
}

export function hasFormat(entries) {
  return entries.some((entry) => entry.section || entry.superset)
}

// Program blocks from settled draft exercises; slugOf(entry) gives the slug.
export function buildBlocks(entries, slugOf) {
  const step = (entry) => ({
    exerciseSlug: slugOf(entry),
    exerciseName: entry.name,
    targetReps: entry.reps,
    ...(entry.workSeconds ? { targetDurationSec: entry.workSeconds } : {}),
    ...(entry.notes ? { notes: entry.notes } : {})
  })
  const blocks = []
  const groups = new Map()
  for (const entry of entries) if (!entry.section && entry.superset) groups.set(entry.superset, [...(groups.get(entry.superset) ?? []), entry])
  for (const group of groups.values()) {
    blocks.push({ type: 'straight', rounds: group[0].sets, restAfterRoundSec: group[0].restSeconds, steps: group.map(step) })
  }
  const sections = [...new Set(entries.map((entry) => entry.section).filter(Boolean))].sort((a, b) => a - b)
  for (const section of sections) {
    const rows = entries.filter((entry) => entry.section === section)
    const slots = new Map()
    rows.forEach((entry, index) => {
      const key = entry.interval ? `group-${entry.interval}` : `single-${index}`
      slots.set(key, [...(slots.get(key) ?? []), entry])
    })
    const intervals = [...slots.values()].map((group) => ({ durationSec: group[0].restSeconds, steps: group.map(step) }))
    blocks.push({
      type: 'emom',
      rounds: rows[0].sets,
      intervals,
      totalDurationSec: rows[0].sets * intervals.reduce((sum, interval) => sum + interval.durationSec, 0)
    })
  }
  return blocks
}

// A program's blocks as lines the coach can read.
export function structureLines(blocks) {
  const target = (step) => {
    if (step.targetDurationSec) return `${step.targetDurationSec} s`
    return step.targetReps ? `x ${step.targetReps}` : ''
  }
  let emom = 0
  let superset = 0
  const real = (blocks ?? []).filter((block) => (block?.type === 'emom' ? block.intervals?.length : block?.steps?.length))
  return real.map((block) => {
    if (block.type === 'emom') {
      emom += 1
      const slots = (block.intervals ?? []).map((interval) => `[${interval.durationSec} s: ${interval.steps.map((step) => `${step.exerciseName ?? step.exerciseSlug} ${target(step)}`.trim()).join(' + ')}]`)
      return `EMOM section ${emom}, ${block.rounds} rounds: ${slots.join(' ')}`
    }
    superset += 1
    const rest = block.restAfterRoundSec ? `, rest ${block.restAfterRoundSec} s after each round` : ''
    return `Superset ${superset}, ${block.rounds} rounds${rest}: ${(block.steps ?? []).map((step) => `${step.exerciseName ?? step.exerciseSlug} ${target(step)}`.trim()).join(', ')}`
  })
}

// A program's length the way the program cards estimate it
// (src/client/workouts/program-taxonomy.ts): 45 s a set plus rest between
// sets for strength work, plus each EMOM's time.
export function programSeconds(program) {
  const blocks = program.blocks ?? []
  const timed = new Set(blocks.filter((block) => block.type === 'emom').flatMap((block) => (block.intervals ?? []).flatMap((interval) => interval.steps.map((step) => step.exerciseSlug))))
  const straight = new Set(blocks.filter((block) => block.type === 'straight').flatMap((block) => (block.steps ?? []).map((step) => step.exerciseSlug)))
  const strength = (program.exercises ?? [])
    .filter((entry) => !timed.has(entry.exerciseSlug) || straight.has(entry.exerciseSlug))
    .reduce((sum, entry) => sum + entry.sets * 45 + Math.max(0, entry.sets - 1) * (entry.restSeconds ?? 0), 0)
  const emom = blocks.filter((block) => block.type === 'emom')
    .reduce((sum, block) => sum + (block.totalDurationSec ?? block.rounds * (block.intervals ?? []).reduce((total, interval) => total + interval.durationSec, 0)), 0)
  return strength + emom
}

// The same estimate for checked draft exercises.
export function draftSeconds(entries) {
  const slugOf = (entry) => `draft-${entries.indexOf(entry)}`
  return programSeconds({ exercises: entries.map((entry) => ({ ...entry, exerciseSlug: slugOf(entry) })), blocks: buildBlocks(entries, slugOf) })
}
