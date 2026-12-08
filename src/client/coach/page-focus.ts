// What the coach was opened from. The address names an exercise or a
// finished workout, taken only once the page shows it; a program has no page, so it is the program card most
// recently expanded on the page. Program cards mark themselves with
// data-coach-program (id), data-coach-name and data-opened-at, so the
// workouts feature never imports the coach.
import type { CoachFocus } from './api.js'
import { focusFromPath } from './fab-scroll.js'

export interface OpenProgram {
  id: number
  name: string
  openedAt: number
}

export interface PageFocus {
  focus: CoachFocus
  label: string
}

export function latestProgram(cards: OpenProgram[]): OpenProgram | null {
  let latest: OpenProgram | null = null
  for (const card of cards) {
    if (!Number.isInteger(card.id) || card.id <= 0) continue
    if (!latest || card.openedAt > latest.openedAt) latest = card
  }
  return latest
}

// What the page shows, read from the DOM by pageFocus.
export interface PageContents {
  // The exercise detail on screen: its id and name.
  exercise: { id: number, name: string } | null
  // A finished workout's summary is on screen.
  sessionSummary: boolean
  programs: OpenProgram[]
}

// The address names a candidate; it is the focus only when the page shows it,
// so a missing exercise or workout, an error or a page still loading has none.
export function chooseFocus(path: string, page: PageContents): PageFocus {
  const focus = focusFromPath(path)
  if (focus?.kind === 'session') return page.sessionSummary ? { focus, label: 'this workout' } : { focus: null, label: '' }
  if (focus?.kind === 'exercise') {
    return page.exercise?.id === focus.id ? { focus, label: page.exercise.name || 'this exercise' } : { focus: null, label: '' }
  }
  const program = latestProgram(page.programs)
  if (program) return { focus: { kind: 'program', id: program.id }, label: program.name || 'this program' }
  return { focus: null, label: '' }
}

function openProgramCards(): OpenProgram[] {
  return Array.from(document.querySelectorAll<HTMLDetailsElement>('.route-container details[data-coach-program][open]'), card => ({
    id: Number(card.dataset.coachProgram),
    name: card.dataset.coachName ?? '',
    openedAt: Number(card.dataset.openedAt ?? 0),
  }))
}

function shownExercise(): PageContents['exercise'] {
  const detail = document.querySelector<HTMLElement>('.route-container .exercise-detail[data-exercise-id]')
  if (!detail) return null
  return { id: Number(detail.dataset.exerciseId), name: detail.querySelector('h1')?.textContent?.trim() ?? '' }
}

export function pageFocus(path: string): PageFocus {
  return chooseFocus(path, {
    exercise: shownExercise(),
    sessionSummary: document.querySelector('.route-container .session-summary') !== null,
    programs: openProgramCards(),
  })
}
