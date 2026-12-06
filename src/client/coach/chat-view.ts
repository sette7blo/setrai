import { SendHorizontal } from 'lucide'
import { iconElement } from '../app/navigation.js'
import { readableApiError } from '../shared/api/errors.js'
import { askCoach, draftWorkout, weeklyReview, type ChatPlan, type CoachTurn } from './api.js'
import { showDraft } from './plan-view.js'
import type { CoachSheet } from './sheet.js'

// The conversation lasts while the page is open, so closing and reopening the
// sheet carries on where it stopped.
let turns: CoachTurn[] = []
let turnsFocus = ''

// The chat cannot save anything itself: a workout it offers is drafted here,
// and saved from the draft like any other.
function draftButton(sheet: CoachSheet, plan: ChatPlan, status: HTMLElement): HTMLElement {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'button button--primary coach-turn__action'
  button.textContent = 'Draft it'
  button.addEventListener('click', () => {
    button.disabled = true
    status.textContent = 'Your coach is planning it. This can take up to a minute.'
    void draftWorkout(plan)
      .then((draft) => {
        status.textContent = ''
        showDraft(sheet, draft)
      })
      .catch((error) => { status.textContent = readableApiError(error) })
      .finally(() => { button.disabled = false })
  })
  return button
}

function bubble(turn: CoachTurn): HTMLElement {
  const item = document.createElement('div')
  item.className = `coach-turn coach-turn--${turn.role}`
  for (const line of turn.content.split('\n')) {
    const p = document.createElement('p')
    p.textContent = line
    item.append(p)
  }
  return item
}

function thinking(): HTMLElement {
  const item = document.createElement('div')
  item.className = 'coach-turn coach-turn--assistant coach-turn--thinking'
  item.setAttribute('aria-label', 'Coach is thinking')
  item.append(...[0, 1, 2].map(() => document.createElement('span')))
  return item
}

export function showChat(sheet: CoachSheet, options: { review?: boolean } = {}): void {
  const key = JSON.stringify(sheet.focus)
  if (key !== turnsFocus) {
    turns = []
    turnsFocus = key
  }
  const body = document.createElement('div')
  body.className = 'coach-chat'
  const log = document.createElement('div')
  log.className = 'coach-chat__log'
  log.setAttribute('aria-live', 'polite')
  const status = document.createElement('p')
  status.className = 'coach-status'
  status.setAttribute('role', 'status')
  body.append(log, status)

  const form = document.createElement('form')
  form.className = 'coach-chat__form'
  const input = document.createElement('textarea')
  input.rows = 2
  input.maxLength = 2000
  input.placeholder = sheet.focusLabel ? `Ask about ${sheet.focusLabel}…` : 'Ask your coach…'
  input.setAttribute('aria-label', 'Your question')
  const send = document.createElement('button')
  send.type = 'submit'
  send.className = 'button button--primary coach-chat__send'
  send.setAttribute('aria-label', 'Send')
  send.append(iconElement(SendHorizontal))
  form.append(input, send)

  const draw = (): void => {
    log.replaceChildren(...turns.map((turn) => {
      const item = bubble(turn)
      if (turn.plan) item.append(draftButton(sheet, turn.plan, status))
      return item
    }))
    body.parentElement?.scrollTo({ top: body.parentElement.scrollHeight })
  }

  async function run(request: () => Promise<{ reply: string, plan?: ChatPlan }>): Promise<void> {
    send.disabled = true
    status.textContent = ''
    const dots = thinking()
    log.append(dots)
    try {
      const answer = await request()
      turns.push({ role: 'assistant', content: answer.reply, ...(answer.plan ? { plan: answer.plan } : {}) })
    } catch (error) {
      status.textContent = readableApiError(error)
    } finally {
      dots.remove()
      send.disabled = false
      draw()
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault()
    const question = input.value.trim()
    if (!question || send.disabled) return
    turns.push({ role: 'user', content: question })
    input.value = ''
    draw()
    void run(() => askCoach(turns, sheet.focus))
  })
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault()
      form.requestSubmit()
    }
  })

  sheet.show({ title: options.review ? 'Weekly review' : 'Ask a question', body, footer: form })
  draw()
  if (options.review) {
    turns.push({ role: 'user', content: 'My weekly review, please.' })
    draw()
    void run(async () => ({ reply: await weeklyReview() }))
  }
}
