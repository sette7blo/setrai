import { CalendarPlus, ChevronLeft, ClipboardList, HeartPulse, MessageCircle, X } from 'lucide'
import type { IconNode } from 'lucide'
import { iconElement } from '../app/navigation.js'
import type { CoachFocus } from './api.js'
import { showChat } from './chat-view.js'
import { coachAvatar, GREETING, subline } from './persona.js'
import { showPlanForm } from './plan-view.js'

// One screen of the coach sheet.
export interface CoachScreen {
  title: string
  body: HTMLElement
  footer?: HTMLElement
}

export interface CoachSheet {
  focus: CoachFocus
  focusLabel: string
  show(screen: CoachScreen, options?: { root?: boolean }): void
  back(): void
  close(): void
}

function choice(icon: IconNode, title: string, hint: string, onPick: () => void): HTMLButtonElement {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'coach-choice'
  const mark = document.createElement('span')
  mark.className = 'coach-choice__icon'
  mark.append(iconElement(icon))
  const copy = document.createElement('span')
  copy.className = 'coach-choice__text'
  const strong = document.createElement('strong')
  strong.textContent = title
  const small = document.createElement('span')
  small.textContent = hint
  copy.append(strong, small)
  button.append(mark, copy)
  button.addEventListener('click', onPick)
  return button
}

// The coach: a sheet with four starting points. Opened from an exercise or a
// finished workout, questions are about it.
export function openCoach(focus: CoachFocus, focusLabel: string): void {
  const dialog = document.createElement('dialog')
  dialog.className = 'filter-sheet coach-sheet'
  dialog.setAttribute('aria-label', 'Coach')
  const heading = document.createElement('header')
  heading.className = 'filter-sheet__heading'
  const back = document.createElement('button')
  back.type = 'button'
  back.className = 'filter-sheet__close coach-sheet__back'
  back.setAttribute('aria-label', 'Back')
  back.append(iconElement(ChevronLeft))
  const title = document.createElement('h2')
  const close = document.createElement('button')
  close.type = 'button'
  close.className = 'filter-sheet__close'
  close.setAttribute('aria-label', 'Close coach')
  close.append(iconElement(X))
  close.addEventListener('click', () => dialog.close())
  heading.append(back, title, close)
  const content = document.createElement('div')
  content.className = 'filter-sheet__content coach-sheet__content'
  const footer = document.createElement('footer')
  footer.className = 'filter-sheet__footer coach-sheet__footer'
  dialog.append(heading, content, footer)

  const history: CoachScreen[] = []
  function paint(): void {
    const screen = history.at(-1)
    if (!screen) return
    title.textContent = screen.title
    back.hidden = history.length < 2
    content.replaceChildren(screen.body)
    footer.replaceChildren(...(screen.footer ? [screen.footer] : []))
    footer.hidden = !screen.footer
    content.scrollTop = 0
  }

  const sheet: CoachSheet = {
    focus,
    focusLabel,
    show(screen, options = {}) {
      if (options.root) history.length = 1
      history.push(screen)
      paint()
    },
    back() {
      if (history.length > 1) history.pop()
      paint()
    },
    close() { dialog.close() }
  }
  back.addEventListener('click', () => sheet.back())

  const hero = document.createElement('div')
  hero.className = 'coach-hero'
  const greeting = document.createElement('p')
  greeting.className = 'coach-hero__greeting'
  greeting.textContent = GREETING
  const intro = document.createElement('p')
  intro.className = 'coach-intro'
  intro.textContent = subline(focus, focusLabel)
  hero.append(coachAvatar('large'), greeting, intro)
  const start = document.createElement('div')
  start.className = 'coach-start'
  start.append(hero,
    choice(MessageCircle, 'Ask a question', focusLabel ? `About ${focusLabel}, or anything else` : 'Stalls, swaps, technique, your numbers', () => showChat(sheet)),
    choice(HeartPulse, 'Plan around how I feel', 'Tired, sore, or a body part to protect', () => showPlanForm(sheet, 'feel')),
    choice(CalendarPlus, 'Write a program', 'A workout to keep in your library', () => showPlanForm(sheet, 'program')),
    choice(ClipboardList, 'Weekly review', 'Where your training stands', () => showChat(sheet, { review: true })))
  sheet.show({ title: 'Coach', body: start })

  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return
    const rect = dialog.getBoundingClientRect()
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close()
  })
  dialog.addEventListener('close', () => {
    const closing = dialog.getAnimations?.() ?? []
    if (closing.length) void Promise.allSettled(closing.map((animation) => animation.finished)).then(() => dialog.remove())
    else dialog.remove()
  })
  document.body.append(dialog)
  dialog.showModal()
}
