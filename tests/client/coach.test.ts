import assert from 'node:assert/strict'
import test from 'node:test'

import { focusFromPath, nextTucked, TOP_ZONE } from '../../src/client/coach/fab-scroll.js'
import { chooseFocus, latestProgram } from '../../src/client/coach/page-focus.js'
import { starterQuestions, subline } from '../../src/client/coach/persona.js'
import { createPendingWakeLock, elapsedLabel } from '../../src/client/coach/waiting.js'

test('scrolling down past the top tucks the coach button, up brings it back', () => {
  assert.equal(nextTucked(false, 300, 340), true)
  assert.equal(nextTucked(true, 900, 860), false)
  assert.equal(nextTucked(true, 500, 497), true)
  assert.equal(nextTucked(true, TOP_ZONE - 40, TOP_ZONE), false)
})

test('the coach knows the exercise or workout it was opened from', () => {
  assert.deepEqual(focusFromPath('/exercises/12'), { kind: 'exercise', id: 12 })
  assert.deepEqual(focusFromPath('/sessions/7'), { kind: 'session', id: 7 })
  assert.equal(focusFromPath('/exercises/12/edit'), null)
  assert.equal(focusFromPath('/today'), null)
})

test('on the program library the coach takes the program card opened last', () => {
  const push = { id: 3, name: 'Push', openedAt: 100 }
  const legs = { id: 5, name: 'Legs', openedAt: 250 }
  assert.deepEqual(latestProgram([push, legs]), legs)
  assert.deepEqual(latestProgram([legs, push]), legs)
  assert.equal(latestProgram([]), null)
  assert.equal(latestProgram([{ id: Number.NaN, name: 'Broken', openedAt: 900 }]), null)
})

test('an exercise or workout is the focus only when the page shows it', () => {
  const empty = { exercise: null, sessionSummary: false, programs: [] }
  const none = { focus: null, label: '' }
  assert.deepEqual(chooseFocus('/exercises/12', { ...empty, exercise: { id: 12, name: 'Air Bike' } }), { focus: { kind: 'exercise', id: 12 }, label: 'Air Bike' })
  assert.deepEqual(chooseFocus('/exercises/12', empty), none, 'not found, an error or still loading')
  assert.deepEqual(chooseFocus('/exercises/12', { ...empty, exercise: { id: 9, name: 'Plank' } }), none, 'the page still shows the last exercise')
  assert.deepEqual(chooseFocus('/sessions/7', { ...empty, sessionSummary: true }), { focus: { kind: 'session', id: 7 }, label: 'this workout' })
  assert.deepEqual(chooseFocus('/sessions/7', empty), none)
  assert.deepEqual(chooseFocus('/library/programs', { ...empty, programs: [{ id: 3, name: 'Push', openedAt: 1 }] }), { focus: { kind: 'program', id: 3 }, label: 'Push' })
  assert.deepEqual(chooseFocus('/today', empty), none)
})

test('the empty chat offers three questions that fit where the coach was opened', () => {
  const general = starterQuestions(null, '')
  assert.equal(general.length, 3)
  assert.ok(general.includes('How was my week?'))
  assert.ok(starterQuestions({ kind: 'exercise', id: 1 }, 'Air Bike').every((question) => question.includes('Air Bike')))
  assert.ok(starterQuestions({ kind: 'program', id: 3 }, 'Push').every((question) => question.includes('Push')))
  assert.deepEqual(starterQuestions({ kind: 'session', id: 7 }, 'this workout'), ['How did this workout go?', 'What should I change next time?', 'Was this too much or too little?'])
  assert.deepEqual(starterQuestions({ kind: 'exercise', id: 1 }, ''), general, 'no name, no named questions')
})

test('under the greeting the coach says what it is looking at', () => {
  assert.equal(subline(null, ''), 'I read your training, recovery and equipment.')
  assert.equal(subline({ kind: 'exercise', id: 1 }, 'Air Bike'), "You're on Air Bike.")
  assert.equal(subline({ kind: 'session', id: 7 }, 'this workout'), "You're on this workout.")
})

test('the coach wait shows minutes and seconds', () => {
  assert.equal(elapsedLabel(0), '0:00')
  assert.equal(elapsedLabel(9_999), '0:09')
  assert.equal(elapsedLabel(75_000), '1:15')
  assert.equal(elapsedLabel(-5), '0:00')
})

class FakeLock {
  enables = 0
  suspends = 0
  disables = 0
  async enable(): Promise<void> { this.enables++ }
  suspend(): void { this.suspends++ }
  disable(): void { this.disables++ }
}

test('the screen stays on while any coach request is pending', async () => {
  const locks: FakeLock[] = []
  const listeners = new Map<string, () => void>()
  const events = {
    addEventListener: (type: string, listener: () => void) => { listeners.set(type, listener) },
    removeEventListener: (type: string) => { listeners.delete(type) }
  } as unknown as Pick<Document, 'addEventListener' | 'removeEventListener'>
  const awake = createPendingWakeLock(() => { const lock = new FakeLock(); locks.push(lock); return lock }, events)

  let finishFirst!: () => void
  let failSecond!: (error: Error) => void
  const first = awake.hold(new Promise<void>((resolve) => { finishFirst = resolve }))
  const second = awake.hold(new Promise<void>((_, reject) => { failSecond = reject }))
  assert.equal(locks.length, 1)
  assert.equal(locks[0].enables, 1)
  assert.ok(listeners.has('visibilitychange'))

  finishFirst()
  await first
  assert.equal(locks[0].disables, 0)
  failSecond(new Error('timeout'))
  await assert.rejects(second, /timeout/)
  assert.equal(locks[0].disables, 1)
  assert.equal(listeners.size, 0)

  await awake.hold(Promise.resolve())
  assert.equal(locks.length, 2)
  assert.equal(locks[1].disables, 1)
})
