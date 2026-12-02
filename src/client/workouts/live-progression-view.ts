import type { WeightUnit } from '../profile/types.js'
import { displayWeightFromKg } from '../profile/weight-units.js'
import { node } from './live-components.js'
import { activeTarget, lastTimeSet, lastTimeText, loadChangeText, progressionHint, targetInputs, targetLoad } from './live-progression.js'
import type { LiveModel, LiveActions } from './live-model.js'
import type { Effort, ProgramExercise } from './types.js'

type Draft = { reps: string; weight: string }

/** "Today: 82.5 kg x 8-12" above the sets, so the target is known before set 1. */
export function todayTarget(exercise: ProgramExercise, unit: WeightUnit): HTMLElement | null {
  const target = activeTarget(exercise.progression)
  if (!target) return null
  const load = targetLoad(target, unit)
  const value = target.kind === 'build-time'
    ? `${target.durationSec} s`
    : load === null
      ? `${target.reps} reps`
      : `${load.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${unit} x ${exercise.reps}`
  const line = node('p', `live-today-target is-${target.kind}`)
  line.append(node('span', '', 'Today: '), node('strong', '', value))
  return line
}

/** The load upcoming rows show: today's target when there is one, else the planned load. */
export function plannedLoadKg(exercise: ProgramExercise): number | null {
  return activeTarget(exercise.progression)?.weightKg ?? exercise.weight
}

/** The first set's starting values: the progression target when there is one. */
export function targetDraft(exercise: ProgramExercise, unit: WeightUnit): Draft | null {
  const target = activeTarget(exercise.progression)
  return target ? targetInputs(target, unit) : null
}

// Last time's numbers under the current set. On the first set, while the load
// field holds a changed load, the hint becomes a chip that explains itself and
// can put last time's numbers back.
export function lastTimeLine(model: LiveModel, controls: LiveActions, exercise: ProgramExercise, setNumber: number, draft: Draft): HTMLElement | null {
  const last = lastTimeSet(exercise.lastPerformance, setNumber)
  if (!last || !exercise.lastPerformance) return null
  const text = lastTimeText(last, model.unit)
  if (model.progressionEnabled === false) return node('p', 'live-last-time', text)
  const target = activeTarget(exercise.progression)
  const change = target ? loadChangeText(target, exercise.lastPerformance, model.unit) : null
  const load = target ? targetLoad(target, model.unit) : null
  if (!target || !change || setNumber !== 1 || Number(draft.weight) !== load) {
    const hint = progressionHint(exercise.progression, model.unit)
    return node('p', 'live-last-time', hint ? `${text} · ${hint}` : text)
  }
  const open = model.openProgression ?? (model.openProgression = new Set())
  const key = exercise.exerciseSlug
  const wrapper = node('div', 'live-last-time live-progression')
  const line = node('p', '')
  const chip = node('button', `live-progression-chip is-${target.kind}`, change)
  chip.type = 'button'
  chip.setAttribute('aria-expanded', String(open.has(key)))
  chip.setAttribute('aria-controls', `progression-${key}`)
  chip.setAttribute('aria-label', `Load changed ${change} from last time. Why?`)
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
      draft.reps = String(last.durationSec ?? last.reps)
      draft.weight = last.weight == null ? '' : String(displayWeightFromKg(last.weight, model.unit))
      open.delete(key)
      controls.render()
    })
    panel.append(node('p', '', target.reason), back)
    wrapper.append(panel)
  }
  return wrapper
}

const EFFORTS: Array<[Effort, string]> = [['easy', 'Easy'], ['good', 'Good'], ['hard', 'Hard']]

/** Whether an exercise's rating question applies: all planned sets done, loaded or rep work. */
export function wantsEffort(model: LiveModel, exercise: ProgramExercise | undefined, complete: boolean): exercise is ProgramExercise {
  return Boolean(exercise) && model.progressionEnabled !== false && complete && !/\d\s*(s|sec|second)/i.test(exercise!.reps)
}

// After the last planned set: an optional rating. Hard holds the load next time
// even when every rep was hit; skipping it changes nothing.
export function effortPrompt(model: LiveModel, controls: LiveActions, exercise: ProgramExercise): HTMLElement {
  const current = model.session.runtime?.efforts?.[exercise.exerciseSlug] ?? null
  const group = node('div', 'live-effort')
  group.setAttribute('role', 'group')
  const label = node('p', 'live-effort-label', 'How did that feel?')
  label.id = `effort-${exercise.exerciseSlug}`
  group.setAttribute('aria-labelledby', label.id)
  const choices = node('div', 'live-effort-choices')
  for (const [value, text] of EFFORTS) {
    const button = node('button', `live-effort-choice${current === value ? ' is-selected' : ''}`, text)
    button.type = 'button'
    button.setAttribute('aria-pressed', String(current === value))
    button.setAttribute('data-effort', value)
    button.setAttribute('data-effort-slug', exercise.exerciseSlug)
    button.addEventListener('click', () => {
      controls.rateEffort(exercise.exerciseSlug, current === value ? null : value)
      // The view re-renders; keep focus on the choice that was pressed. During rest
      // the screen behind the overlay is inert, so the overlay's copy comes first.
      const selector = `.live-effort-choice[data-effort-slug="${CSS.escape(exercise.exerciseSlug)}"][data-effort="${value}"]`
      ;(document.querySelector<HTMLButtonElement>(`.live-rest ${selector}`) ?? document.querySelector<HTMLButtonElement>(selector))?.focus()
    })
    choices.append(button)
  }
  group.append(label, choices)
  if (current === 'hard') group.append(node('p', 'live-effort-note', 'Noted. Next time will not add load.'))
  return group
}
