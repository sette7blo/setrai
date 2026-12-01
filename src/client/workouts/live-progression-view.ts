import type { WeightUnit } from '../profile/types.js'
import { displayWeightFromKg } from '../profile/weight-units.js'
import { node } from './live-components.js'
import { increaseText, lastTimeSet, lastTimeText, progressionHint, progressionTarget } from './live-progression.js'
import type { LiveModel, LiveActions } from './live-model.js'
import type { ProgramExercise } from './types.js'

type Draft = { reps: string; weight: string }

/** "Today: 82.5 kg x 8-12" above the sets, so the target is known before set 1. */
export function todayTarget(exercise: ProgramExercise, unit: WeightUnit): HTMLElement | null {
  const target = progressionTarget(exercise.lastPerformance, exercise.reps, unit)
  if (!target) return null
  const line = node('p', `live-today-target${target.kind === 'increase' ? ' is-increase' : ''}`)
  line.append(node('span', '', 'Today: '), node('strong', '', `${target.shown.toLocaleString(undefined, { maximumFractionDigits: 1 })} ${unit} x ${exercise.reps}`))
  return line
}

/** The load upcoming rows show: today's target when there is one, else the planned load. */
export function plannedLoadKg(exercise: ProgramExercise, unit: WeightUnit): number | null {
  return progressionTarget(exercise.lastPerformance, exercise.reps, unit)?.weightKg ?? exercise.weight
}

/** The first set's starting values: the progression target when there is one. */
export function targetDraft(exercise: ProgramExercise, unit: WeightUnit): Draft | null {
  const target = progressionTarget(exercise.lastPerformance, exercise.reps, unit)
  return target ? { reps: String(target.reps), weight: String(target.shown) } : null
}

// Last time's numbers under the current set. On the first set, while the load
// field holds an increase, the hint becomes a chip that explains itself and can
// put last time's numbers back.
export function lastTimeLine(model: LiveModel, controls: LiveActions, exercise: ProgramExercise, setNumber: number, draft: Draft): HTMLElement | null {
  const last = lastTimeSet(exercise.lastPerformance, setNumber)
  if (!last || !exercise.lastPerformance) return null
  const text = lastTimeText(last, model.unit)
  const target = progressionTarget(exercise.lastPerformance, exercise.reps, model.unit)
  const usingIncrease = setNumber === 1 && target?.kind === 'increase' && Number(draft.weight) === target.shown
  if (!target || !usingIncrease) {
    const hint = progressionHint(exercise.lastPerformance, exercise.reps, model.unit)
    return node('p', 'live-last-time', hint ? `${text} · ${hint}` : text)
  }
  const open = model.openProgression ?? (model.openProgression = new Set())
  const key = exercise.exerciseSlug
  const wrapper = node('div', 'live-last-time live-progression')
  const line = node('p', '')
  const chip = node('button', 'live-progression-chip', increaseText(target, exercise.lastPerformance, model.unit))
  chip.type = 'button'
  chip.setAttribute('aria-expanded', String(open.has(key)))
  chip.setAttribute('aria-controls', `progression-${key}`)
  chip.setAttribute('aria-label', `Load raised ${chip.textContent} from last time. Why?`)
  chip.addEventListener('click', () => {
    if (open.has(key)) open.delete(key)
    else open.add(key)
    controls.render()
  })
  line.append(document.createTextNode(`${text} · `), chip)
  wrapper.append(line)
  if (open.has(key)) {
    const panel = node('div', 'live-progression-panel')
    panel.id = `progression-${key}`
    const back = node('button', 'live-progression-undo', 'Use last time')
    back.type = 'button'
    back.addEventListener('click', () => {
      draft.reps = String(last.reps)
      draft.weight = last.weight == null ? '' : String(displayWeightFromKg(last.weight, model.unit))
      open.delete(key)
      controls.render()
    })
    panel.append(node('p', '', target.reason), back)
    wrapper.append(panel)
  }
  return wrapper
}
