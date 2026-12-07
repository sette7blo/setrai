// Checks a coach draft (from the model, or sent back by the client on Save)
// against the library, the user's equipment and the exercise taxonomy. What
// cannot be used is dropped; a draft with no exercise left is refused.
import { formatFields, maxSets, settleFormats } from './formats.js'
import { readFileSync } from 'node:fs'

const taxonomy = JSON.parse(readFileSync(new URL('../../shared/exercise-taxonomy.json', import.meta.url), 'utf8'))
const values = (list) => new Set((list ?? []).map((item) => item.value))
const PRIMARY = values(taxonomy.primaryMuscles)
const SECONDARY = values(taxonomy.secondaryMuscles)
// A secondary muscle named as the primary one counts as its recovery group
// (forearms are biceps, obliques are core), as the recovery map does.
const GROUP_OF = new Map((taxonomy.secondaryMuscles ?? []).map((item) => [item.value, item.recoveryGroup]))
const EQUIPMENT = values(taxonomy.equipment)
const CATEGORIES = new Set(['strength', 'bodyweight'])
const DIFFICULTIES = new Set(['beginner', 'intermediate', 'advanced'])
const MOVEMENT = new Set(['compound', 'isolation'])
export const MAX_NEW = 3
const IMAGE_PATH = /^\/media\/exercises\/[a-z0-9]+-[0-9a-f]{12}\.(?:jpg|png|webp|gif)$/

function unusable(message = 'The coach answer could not be used. Try again or ask differently.') {
  return Object.assign(new Error(message), { statusCode: 502 })
}

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '')
const strings = (value, maxItems, maxItem) => (Array.isArray(value) ? value : [])
  .filter((item) => typeof item === 'string' && item.trim()).slice(0, maxItems).map((item) => item.trim().slice(0, maxItem))
function int(value, min, max, fallback) {
  const number = Number(value)
  return Number.isInteger(number) && number >= min && number <= max ? number : fallback
}
export const sameName = (a, b) => a.toLowerCase().replace(/[^a-z0-9]+/g, '') === b.toLowerCase().replace(/[^a-z0-9]+/g, '')

function owns(equipment, owned) {
  return equipment.every((item) => item === 'bodyweight' || owned.has(item))
}

function newExercise(input, owned) {
  const name = text(input?.name, 120)
  const named = text(input?.muscleGroup, 40).toLowerCase()
  const muscleGroup = PRIMARY.has(named) ? named : GROUP_OF.get(named)
  if (!name || !PRIMARY.has(muscleGroup)) return null
  const equipment = strings(input.equipment, 8, 40).filter((item) => EQUIPMENT.has(item))
  if (!owns(equipment, owned)) return null
  return {
    name,
    movementType: MOVEMENT.has(input.movementType) ? input.movementType : 'compound',
    category: CATEGORIES.has(input.category) ? input.category : (equipment.every((item) => item === 'bodyweight') ? 'bodyweight' : 'strength'),
    muscleGroup,
    muscles: [...new Set([...(named !== muscleGroup ? [named] : []), ...strings(input.muscles, 6, 40)])].filter((item) => SECONDARY.has(item) && item !== muscleGroup),
    equipment: equipment.length ? equipment : ['bodyweight'],
    difficulty: DIFFICULTIES.has(input.difficulty) ? input.difficulty : 'intermediate',
    description: text(input.description, 500),
    instructions: strings(input.instructions, 10, 300),
    defaultSets: int(input.defaultSets, 1, 10, 3),
    defaultReps: text(input.defaultReps, 40) || '8-12',
    defaultRest: int(input.defaultRest, 0, 600, 90)
  }
}

// library: the exercise list (snake_case rows); owned: the user's equipment.
export function checkDraft(input, { library, owned, scope }) {
  if (!input || typeof input !== 'object') throw unusable()
  const ownedSet = new Set(owned)
  const byId = new Map(library.map((exercise) => [exercise.id, exercise]))

  // New exercises: a name already in the library becomes that exercise.
  const fresh = []
  const remap = new Map()
  for (const [index, raw] of (Array.isArray(input.newExercises) ? input.newExercises : []).entries()) {
    const exercise = newExercise(raw, ownedSet)
    if (!exercise) continue
    const existing = library.find((item) => sameName(item.name, exercise.name))
    if (existing) {
      remap.set(index, { exerciseId: existing.id })
      continue
    }
    if (fresh.length >= MAX_NEW) continue
    remap.set(index, { newIndex: fresh.length })
    fresh.push(exercise)
  }

  const used = new Set()
  const exercises = []
  for (const raw of Array.isArray(input.exercises) ? input.exercises : []) {
    let ref = null
    if (Number.isInteger(raw?.exerciseId) && byId.has(raw.exerciseId)) ref = { exerciseId: raw.exerciseId }
    else if (Number.isInteger(raw?.newExercise) && remap.has(raw.newExercise)) ref = remap.get(raw.newExercise)
    else if (Number.isInteger(raw?.newIndex) && raw.newIndex >= 0 && raw.newIndex < fresh.length) ref = { newIndex: raw.newIndex }
    if (!ref) continue
    const known = ref.exerciseId ? byId.get(ref.exerciseId) : null
    if (known && !owns(known.equipment ?? [], ownedSet)) continue
    const key = ref.exerciseId ? `id${ref.exerciseId}` : `new${ref.newIndex}`
    if (used.has(key)) continue
    used.add(key)
    // Today's workout runs as plain sets, so it carries no format.
    const format = scope === 'today' ? {} : formatFields(raw)
    exercises.push({
      ...ref,
      name: known ? known.name : fresh[ref.newIndex].name,
      sets: int(raw.sets, 1, scope === 'today' ? 10 : maxSets(raw), 3),
      // Timed work with no reps reads as its seconds, as the builder shows it.
      reps: text(String(raw.reps ?? ''), 40) || (format.workSeconds ? `${format.workSeconds} s` : '8-12'),
      restSeconds: int(raw.restSeconds, 0, 600, 90),
      notes: text(raw.notes, 200),
      ...format
    })
    if (exercises.length >= 12) break
  }
  if (!exercises.length) throw unusable('The coach could not build a workout from your library and equipment. Try asking differently.')

  settleFormats(exercises)

  // Only new exercises the workout uses are kept, renumbered in order.
  const kept = [...new Set(exercises.filter((entry) => entry.newIndex !== undefined).map((entry) => entry.newIndex))]
  for (const entry of exercises) if (entry.newIndex !== undefined) entry.newIndex = kept.indexOf(entry.newIndex)

  return {
    scope: scope === 'today' || scope === 'replace' ? scope : 'keep',
    name: text(input.name, 80) || 'Coach workout',
    description: text(input.description, 300),
    note: text(input.note, 500),
    safety: text(input.safety, 500),
    leftOut: strings(input.leftOut, 12, 200),
    exercises,
    newExercises: kept.map((index) => fresh[index])
  }
}

// The pictures chosen for new exercises on Save: index to stored image path.
export function checkPictures(input, count) {
  const pictures = new Map()
  if (!input || typeof input !== 'object') return pictures
  for (const [key, value] of Object.entries(input)) {
    const index = Number(key)
    if (Number.isInteger(index) && index >= 0 && index < count && typeof value === 'string' && IMAGE_PATH.test(value)) pictures.set(index, value)
  }
  return pictures
}
