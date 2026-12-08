// What the coach was opened from. The address names an exercise or a
// finished workout; a program has no page, so it is the program card most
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

function openProgramCards(): OpenProgram[] {
  return Array.from(document.querySelectorAll<HTMLDetailsElement>('.route-container details[data-coach-program][open]'), card => ({
    id: Number(card.dataset.coachProgram),
    name: card.dataset.coachName ?? '',
    openedAt: Number(card.dataset.openedAt ?? 0),
  }))
}

export function pageFocus(path: string): PageFocus {
  const focus = focusFromPath(path)
  if (focus?.kind === 'session') return { focus, label: 'this workout' }
  if (focus?.kind === 'exercise') {
    const heading = document.querySelector('.route-container h1')?.textContent?.trim()
    return { focus, label: heading || 'this exercise' }
  }
  const program = latestProgram(openProgramCards())
  if (program) return { focus: { kind: 'program', id: program.id }, label: program.name || 'this program' }
  return { focus: null, label: '' }
}
