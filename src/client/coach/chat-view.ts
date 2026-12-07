import { SendHorizontal } from 'lucide'
import { iconElement } from '../app/navigation.js'
import { readableApiError } from '../shared/api/errors.js'
import { deleteProgram } from '../workouts/api.js'
import { askCoach, draftWorkout, weeklyReview, type CoachAction, type CoachAnswer, type ChatPlan, type CoachTurn } from './api.js'
import { showDraft } from './plan-view.js'
import type { CoachSheet } from './sheet.js'
import { keepAwake, showWaiting } from './waiting.js'

// The conversation lasts while the page is open, so closing and reopening the
// sheet carries on where it stopped.
let turns: CoachTurn[] = []
let turnsFocus = ''

// The chat cannot save anything itself: a workout it offers is drafted here,
// and saved from the draft like any other.
function actionButton(label: string, kind = 'primary'): HTMLButtonElement {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = `button button--${kind} coach-turn__action`
  button.textContent = label
  return button
}

// A draft from the chat is saved from its own screen, then comes back here.
function draftButton(sheet: CoachSheet, plan: ChatPlan, onSaved: (name: string) => void, label = 'Draft it'): HTMLElement {
  const box = document.createElement('div')
  const button = actionButton(label)
  const status = document.createElement('p')
  status.className = 'coach-status'
  status.setAttribute('role', 'status')
  button.addEventListener('click', () => {
    button.disabled = true
    const stop = showWaiting(status, 'Your coach is planning it. This can take a minute or two.')
    const { request, scope, durationMinutes, programId } = plan
    void keepAwake(draftWorkout({ request, scope, durationMinutes, ...(programId ? { programId } : {}) }))
      .then((draft) => {
        stop()
        showDraft(sheet, draft, { onSaved: (saved) => onSaved(saved.program.name) })
      })
      .catch((error) => {
        stop()
        status.textContent = readableApiError(error)
      })
      .finally(() => { button.disabled = false })
  })
  box.append(button, status)
  return box
}

// What was saved last, so the chat scrolls back to it on return.
let justSaved: object | null = null

function savedNote(source: object, text: string): HTMLElement {
  const p = document.createElement('p')
  p.className = 'coach-muted coach-turn__saved'
  p.textContent = text
  if (justSaved === source) {
    justSaved = null
    requestAnimationFrame(() => p.scrollIntoView({ block: 'center' }))
  }
  return p
}

function names(programs: Array<{ name: string }>): string {
  return programs.map((program) => program.name).join(', ')
}

// The library list on screen is redrawn after programs are deleted.
function refreshPage(): void {
  window.dispatchEvent(new PopStateEvent('popstate'))
}

// Delete, with a second tap to confirm; past workouts keep their history.
function deleteButton(action: Extract<CoachAction, { type: 'delete' }>, status: HTMLElement): HTMLElement {
  const box = document.createElement('div')
  box.className = 'coach-turn__confirm'
  const done = (): void => {
    const p = document.createElement('p')
    p.className = 'coach-muted'
    p.textContent = `Deleted: ${names(action.programs)}.`
    box.replaceChildren(p)
  }
  if (action.done) {
    done()
    return box
  }
  const count = action.programs.length
  const start = actionButton(count === 1 ? `Delete ${action.programs[0].name}` : `Delete ${count} programs`, 'danger')
  start.addEventListener('click', () => {
    const question = document.createElement('p')
    question.textContent = `Delete ${names(action.programs)}? Past workouts keep their history.`
    const yes = actionButton('Delete', 'danger')
    const no = actionButton('Cancel', 'secondary')
    no.addEventListener('click', () => box.replaceChildren(start))
    yes.addEventListener('click', () => {
      yes.disabled = true
      no.disabled = true
      status.textContent = ''
      void (async () => {
        try {
          for (const program of action.programs) await deleteProgram(program.id)
          action.done = true
          done()
          refreshPage()
        } catch (error) {
          status.textContent = readableApiError(error)
          box.replaceChildren(start)
        }
      })()
    })
    box.replaceChildren(question, yes, no)
  })
  box.append(start)
  return box
}

function actionElement(sheet: CoachSheet, action: CoachAction, status: HTMLElement, redraw: () => void): HTMLElement {
  if (action.type === 'delete') return deleteButton(action, status)
  if (action.done) return savedNote(action, `Saved changes to ${action.program.name}.`)
  const plan: ChatPlan = { request: action.change, scope: 'replace', durationMinutes: 45, programId: action.program.id }
  return draftButton(sheet, plan, () => {
    action.done = true
    justSaved = action
    redraw()
    refreshPage()
  }, `Apply fix to ${action.program.name}`)
}

function planElement(sheet: CoachSheet, plan: ChatPlan, redraw: () => void): HTMLElement {
  if (plan.saved) return savedNote(plan, `Saved ${plan.saved} to your programs.`)
  return draftButton(sheet, plan, (name) => {
    plan.saved = name
    justSaved = plan
    redraw()
    refreshPage()
  })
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

  // Redraws in place: a saved draft brings you back to where you were reading.
  const redraw = (): void => {
    log.replaceChildren(...turns.map((turn) => {
      const item = bubble(turn)
      if (turn.plan) item.append(planElement(sheet, turn.plan, redraw))
      for (const action of turn.actions ?? []) item.append(actionElement(sheet, action, status, redraw))
      return item
    }))
  }
  const draw = (): void => {
    redraw()
    body.parentElement?.scrollTo({ top: body.parentElement.scrollHeight })
  }

  async function run(request: () => Promise<CoachAnswer>): Promise<void> {
    send.disabled = true
    status.textContent = ''
    const dots = thinking()
    log.append(dots)
    try {
      const answer = await keepAwake(request())
      turns.push({
        role: 'assistant',
        content: answer.reply,
        ...(answer.plan ? { plan: answer.plan } : {}),
        ...(answer.actions?.length ? { actions: answer.actions } : {})
      })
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
