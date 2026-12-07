import { RefreshCw } from 'lucide'
import { currentCapabilities } from '../app/capabilities.js'
import { iconElement } from '../app/navigation.js'
import { readableApiError } from '../shared/api/errors.js'
import { createExerciseImage } from '../exercises/image.js'
import { draftWorkout, makeExercisePicture, saveDraft, type CoachDraft, type DraftExercise, type NewExercise, type SavedDraft } from './api.js'
import type { CoachSheet } from './sheet.js'
import { keepAwake, showWaiting } from './waiting.js'

const DURATIONS = [20, 30, 45, 60]

function chips<T extends string | number>(label: string, options: Array<{ value: T, text: string }>, initial: T): { element: HTMLElement, value: () => T } {
  let current = initial
  const group = document.createElement('fieldset')
  group.className = 'coach-chips'
  const legend = document.createElement('legend')
  legend.textContent = label
  group.append(legend)
  const row = document.createElement('div')
  row.className = 'coach-chips__row'
  for (const option of options) {
    const chip = document.createElement('button')
    chip.type = 'button'
    chip.className = 'filter-sheet__option'
    chip.textContent = option.text
    chip.setAttribute('aria-pressed', String(option.value === current))
    chip.addEventListener('click', () => {
      current = option.value
      row.querySelectorAll('button').forEach((item, index) => item.setAttribute('aria-pressed', String(options[index].value === current)))
    })
    row.append(chip)
  }
  group.append(row)
  return { element: group, value: () => current }
}

function footerButton(label: string, primary = true): HTMLButtonElement {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = `button ${primary ? 'button--primary' : 'button--secondary'}`
  button.textContent = label
  return button
}

// "Plan around how I feel" and "Write a program": what for, then a draft.
export function showPlanForm(sheet: CoachSheet, kind: 'feel' | 'program'): void {
  const body = document.createElement('div')
  body.className = 'coach-plan'
  const request = document.createElement('textarea')
  request.rows = 4
  request.maxLength = 1000
  request.placeholder = kind === 'feel'
    ? "I'm wiped out this week. Or: I can't load my left knee."
    : '3 days a week, build muscle, upper body focus.'
  request.setAttribute('aria-label', 'What is the workout for')
  const label = document.createElement('label')
  label.className = 'coach-field'
  const caption = document.createElement('span')
  caption.textContent = kind === 'feel' ? 'How do you feel?' : 'What should it do?'
  label.append(caption, request)
  const scope = chips('For', [{ value: 'today', text: 'Today only' }, { value: 'keep', text: 'Keep as a program' }], kind === 'feel' ? 'today' : 'keep')
  const minutes = chips('About', DURATIONS.map((value) => ({ value, text: `${value} min` })), 45)
  const status = document.createElement('p')
  status.className = 'coach-status'
  status.setAttribute('role', 'status')
  body.append(label, scope.element, minutes.element, status)

  const plan = footerButton('Plan it')
  plan.addEventListener('click', () => {
    const text = request.value.trim()
    if (!text) {
      status.textContent = kind === 'feel' ? 'Say how you feel first.' : 'Say what the program is for first.'
      request.focus()
      return
    }
    plan.disabled = true
    const stop = showWaiting(status, 'Your coach is planning it. This can take a minute or two.')
    void keepAwake(draftWorkout({ request: text, scope: scope.value(), durationMinutes: minutes.value() }))
      .then((draft) => {
        stop()
        showDraft(sheet, draft)
      })
      .catch((error) => {
        stop()
        status.textContent = readableApiError(error)
      })
      .finally(() => { plan.disabled = false })
  })
  sheet.show({ title: kind === 'feel' ? 'Plan around how I feel' : 'Write a program', body, footer: plan })
}

function line(text: string, className: string): HTMLElement {
  const p = document.createElement('p')
  p.className = className
  p.textContent = text
  return p
}

// A new exercise in the draft, with its picture drawn straight away.
function newExerciseCard(exercise: NewExercise, onPicture: (url: string | null, busy: boolean) => void): HTMLElement {
  const card = document.createElement('section')
  card.className = 'coach-new'
  const head = document.createElement('div')
  head.className = 'coach-new__head'
  const name = document.createElement('strong')
  name.textContent = exercise.name
  const badge = document.createElement('span')
  badge.className = 'coach-badge'
  badge.textContent = 'New exercise'
  head.append(name, badge)
  const picture = document.createElement('div')
  picture.className = 'coach-new__picture'
  const note = line('', 'coach-status')
  card.append(head, line(exercise.description, 'coach-muted'), picture)
  if (!currentCapabilities().aiImage) {
    card.append(line('Add a picture later from the exercise editor.', 'coach-muted'))
    return card
  }
  const redo = document.createElement('button')
  redo.type = 'button'
  redo.className = 'button button--secondary'
  redo.append(iconElement(RefreshCw), document.createTextNode('Redo picture'))
  const draw = (): void => {
    redo.disabled = true
    onPicture(null, true)
    note.textContent = 'Drawing its picture…'
    void keepAwake(makeExercisePicture({ name: exercise.name, description: exercise.description, muscleGroup: exercise.muscleGroup, equipment: exercise.equipment, instructions: exercise.instructions }))
      .then((made) => {
        picture.replaceChildren(createExerciseImage(made.imageUrl, `${exercise.name} picture`, 'coach-new__image'))
        note.textContent = ''
        onPicture(made.imageUrl, false)
      })
      .catch((error) => {
        note.textContent = `${readableApiError(error)} You can save without a picture.`
        onPicture(null, false)
      })
      .finally(() => { redo.disabled = false })
  }
  redo.addEventListener('click', draw)
  card.append(redo, note)
  draw()
  return card
}

function draftItem(entry: DraftExercise, dose: string): HTMLElement {
  const item = document.createElement('li')
  const name = document.createElement('strong')
  name.textContent = entry.name
  const detail = document.createElement('span')
  detail.textContent = `${dose}${entry.notes ? `. ${entry.notes}` : ''}`
  item.append(name, detail)
  if (entry.newIndex !== undefined) item.classList.add('coach-draft__item--new')
  return item
}

function draftList(items: HTMLElement[], heading = ''): HTMLElement[] {
  const list = document.createElement('ol')
  list.className = 'coach-draft__list'
  list.append(...items)
  return heading ? [line(heading, 'coach-draft__group'), list] : [list]
}

// The exercises in the order a workout runs them: straight sets, supersets,
// then each EMOM section with its slots.
function draftGroups(entries: DraftExercise[]): HTMLElement[] {
  const target = (entry: DraftExercise): string => (entry.workSeconds ? `${entry.workSeconds} s of work` : `x ${entry.reps}`)
  const plain = entries.filter((entry) => !entry.section && !entry.superset)
  const groups: HTMLElement[] = []
  if (plain.length) groups.push(...draftList(plain.map((entry) => draftItem(entry, `${entry.sets} x ${entry.reps}, rest ${entry.restSeconds} s`)), plain.length === entries.length ? '' : 'Sets'))
  const supersets = [...new Set(entries.map((entry) => entry.superset).filter(Boolean))]
  supersets.forEach((letter, index) => {
    const rows = entries.filter((entry) => !entry.section && entry.superset === letter)
    groups.push(...draftList(rows.map((entry) => draftItem(entry, target(entry))), `Superset ${index + 1}: ${rows[0].sets} rounds, rest ${rows[0].restSeconds} s after each`))
  })
  const sections = [...new Set(entries.map((entry) => entry.section).filter((value): value is number => Boolean(value)))].sort((a, b) => a - b)
  for (const section of sections) {
    const rows = entries.filter((entry) => entry.section === section)
    // Exercises sharing an interval number share one slot; the rest get their own.
    const slots: number[] = []
    const seen = new Map<number, number>()
    const items = rows.map((entry) => {
      let number = entry.interval ? seen.get(entry.interval) : undefined
      if (number === undefined) {
        slots.push(entry.restSeconds)
        number = slots.length
        if (entry.interval) seen.set(entry.interval, number)
      }
      return draftItem(entry, `Slot ${number}, ${entry.restSeconds} s: ${target(entry)}`)
    })
    const total = rows[0].sets * slots.reduce((sum, seconds) => sum + seconds, 0)
    groups.push(...draftList(items, `EMOM ${sections.length > 1 ? `${section} ` : ''}· ${rows[0].sets} rounds, about ${Math.round(total / 60)} min`))
  }
  return groups
}

// onSaved: the draft came from the chat, which it returns to once saved.
export function showDraft(sheet: CoachSheet, draft: CoachDraft, options: { onSaved?: (saved: SavedDraft) => void } = {}): void {
  const body = document.createElement('div')
  body.className = 'coach-draft'
  body.append(line(draft.name, 'coach-draft__name'))
  if (draft.note) body.append(line(draft.note, 'coach-muted'))
  if (draft.scope === 'replace' && draft.before?.length) body.append(line(`Now: ${draft.before.join(', ')}`, 'coach-muted coach-draft__before'))
  if (draft.scope === 'replace' && draft.minutes !== undefined && draft.beforeMinutes !== undefined) {
    const length = draft.minutes === draft.beforeMinutes
      ? `About ${draft.minutes} min, as now.`
      : `About ${draft.minutes} min, now about ${draft.beforeMinutes} min.`
    body.append(line(length, 'coach-draft__length'))
  }
  if (draft.safety) body.append(line(draft.safety, 'coach-safety'))
  body.append(...draftGroups(draft.exercises), line('Weights come from your progression when you train.', 'coach-muted'))
  if (draft.leftOut.length) {
    const out = document.createElement('details')
    out.className = 'coach-left-out'
    const summary = document.createElement('summary')
    summary.textContent = `Left out (${draft.leftOut.length})`
    const items = document.createElement('ul')
    items.append(...draft.leftOut.map((text) => { const li = document.createElement('li'); li.textContent = text; return li }))
    out.append(summary, items)
    body.append(out)
  }

  const pictures: Record<number, string> = {}
  const busy = new Set<number>()
  const status = line('', 'coach-status')
  const save = footerButton(draft.scope === 'today' ? 'Save and start' : draft.scope === 'replace' ? 'Save changes' : 'Save program')
  const refresh = (): void => {
    save.disabled = busy.size > 0
    status.textContent = busy.size ? 'Waiting for pictures…' : ''
  }
  draft.newExercises.forEach((exercise, index) => {
    body.append(newExerciseCard(exercise, (url, drawing) => {
      if (url) pictures[index] = url
      if (drawing) busy.add(index)
      else busy.delete(index)
      refresh()
    }))
  })
  body.append(status)

  save.addEventListener('click', () => {
    save.disabled = true
    status.textContent = 'Saving…'
    void saveDraft(draft, pictures)
      .then((saved) => {
        // A live workout opens as a full page load, like every other start.
        if (saved.scope === 'today' && saved.session) {
          sheet.close()
          window.location.assign(`/sessions/${saved.session.id}`)
          return
        }
        if (options.onSaved) {
          sheet.back()
          options.onSaved(saved)
          return
        }
        sheet.close()
        window.history.pushState({}, '', '/library/programs')
        window.dispatchEvent(new PopStateEvent('popstate'))
      })
      .catch((error) => {
        status.textContent = readableApiError(error)
        save.disabled = false
      })
  })
  const title = draft.scope === 'today' ? "Today's workout" : draft.scope === 'replace' ? 'Changed program' : 'New program'
  sheet.show({ title, body, footer: save })
  refresh()
}
