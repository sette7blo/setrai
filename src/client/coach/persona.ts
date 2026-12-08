// The coach as a character: its avatar, greeting and the questions an empty
// chat offers. The text is pure, so it is tested without a page.
import { Dumbbell } from 'lucide'
import { iconElement } from '../app/navigation.js'
import type { CoachFocus } from './api.js'

export const GREETING = 'What are we training today?'
export const WAITING = 'Reading your training…'
export const SEES = 'Coach sees your training and recovery.'

export function coachAvatar(size: 'small' | 'large' = 'small'): HTMLElement {
  const avatar = document.createElement('span')
  avatar.className = `coach-avatar${size === 'large' ? ' coach-avatar--large' : ''}`
  avatar.setAttribute('aria-hidden', 'true')
  avatar.append(iconElement(Dumbbell))
  return avatar
}

// The line under the greeting: what the coach is looking at.
export function subline(focus: CoachFocus, label: string): string {
  if (!focus || !label) return 'I read your training, recovery and equipment.'
  return focus.kind === 'session' ? "You're on this workout." : `You're on ${label}.`
}

// Three questions that fit where the coach was opened.
export function starterQuestions(focus: CoachFocus, label: string): string[] {
  if (focus?.kind === 'exercise' && label) {
    return [`How do I keep progressing on ${label}?`, `What can I do instead of ${label}?`, `How is my ${label} going?`]
  }
  if (focus?.kind === 'session') {
    return ['How did this workout go?', 'What should I change next time?', 'Was this too much or too little?']
  }
  if (focus?.kind === 'program' && label) {
    return [`What would you change in ${label}?`, `Is ${label} balanced?`, `How long should I run ${label}?`]
  }
  return ['How was my week?', 'What should I train today?', 'Are my programs balanced?']
}
