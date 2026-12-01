import assert from 'node:assert/strict'
import test from 'node:test'

import { ApiClient } from '../../src/client/shared/api/client.js'
import {
  deleteHistorySession,
  finishSession,
  logSessionSet,
  startProgramSession,
  listSessionHistory,
  updateSessionSet
} from '../../src/client/workouts/api.js'
import {
  normalizeProgram,
  normalizeProgramExercise,
  programSummary
} from '../../src/client/workouts/format.js'
import {
  hasUnusualSessionDuration,
  sessionDateKey,
  sessionHistoryCard,
  sessionMuscles,
  sessionVolume
} from '../../src/client/workouts/history-session-card.js'
import {
  completedSetCount,
  currentSetNumber,
  firstIncompleteExerciseIndex,
  plannedSetsRemaining,
  sessionProgress,
  simpleVolume,
  totalPlannedSets
} from '../../src/client/workouts/session-logic.js'
import { renderSessionSummary, summaryFacts, summaryStats } from '../../src/client/workouts/session-summary.js'
import { imageOnlyShareData, summaryImageName } from '../../src/client/workouts/session-summary-share.js'
import { createHistoryCalendar } from '../../src/client/workouts/history-calendar.js'
import { workoutLoadingBlocks } from '../../src/client/workouts/page.js'
import { libraryHeading, progressHeading } from '../../src/client/app/section-navigation.js'
import type { Program, Session } from '../../src/client/workouts/types.js'
import { monthlyRecap, monthlyRecapImageName } from '../../src/client/workouts/monthly-recap-data.js'
import { recordShareImageName } from '../../src/client/statistics/record-share-image.js'

test('normalizes and orders Program exercises', () => {
  const program = normalizeProgram({
    id: 1,
    slug: 'upper-a',
    name: 'Upper A',
    description: 'Press day',
    difficulty: 'intermediate',
    tags: ['strength'],
    exercises: [
      { exerciseId: 2, exerciseSlug: 'row', exerciseName: 'Row', position: 2 },
      { exercise_id: 1, exercise_slug: 'bench-press', exercise_name: 'Bench Press', position: 1, rest_sec: 120, weight: 80 }
    ]
  })

  assert.equal(program.name, 'Upper A')
  assert.equal(program.exercises[0].exerciseSlug, 'bench-press')
  assert.equal(program.exercises[0].restSec, 120)
  assert.equal(program.exercises[0].weight, 80)
  assert.equal(programSummary(program), '2 exercises · Intermediate')
})

test('normalizes rest aliases in Program Exercise payloads', () => {
  assert.equal(normalizeProgramExercise({ exerciseId: 1, restSeconds: 75 }).restSec, 75)
  assert.equal(normalizeProgramExercise({ exerciseId: 1, restSec: 60 }).restSec, 60)
})

test('History loads every session with its sets in one request', async () => {
  const originalFetch = globalThis.fetch
  const calls: string[] = []
  const sessions = Array.from({ length: 120 }, (_, index) => {
    const day = new Date(Date.UTC(2026, 4, 1) + index * 36 * 3600 * 1000).toISOString().slice(0, 10)
    return { id: index + 1, programName: 'A', startedAt: `${day} 10:00:00`, finishedAt: `${day} 11:00:00`,
      sets: [{ id: index + 1, sessionId: index + 1, exerciseSlug: 'bench-press', exerciseName: 'Bench Press', setNumber: 1, reps: 5, weight: 50, done: true }],
      plannedExercises: [{ exerciseId: 1, exerciseSlug: 'bench-press', exerciseName: 'Bench Press', exercise: { id: 1, slug: 'bench-press', name: 'Bench Press', muscle_group: 'chest', muscles: ['triceps'] } }] }
  }).reverse()
  try {
    globalThis.fetch = async (url) => {
      calls.push(String(url))
      return new Response(JSON.stringify({ sessions }), { status: 200 })
    }
    const loaded = await listSessionHistory(new ApiClient())
    assert.deepEqual(calls, ['/api/sessions?includeSets=1&limit=all'])
    assert.equal(loaded.length, 120)
    assert.equal(loaded[119].sets.length, 1)
    assert.equal(loaded[119].plannedExercises[0].exercise?.muscleGroup, 'chest')
    // May 2026 holds the oldest sessions, far beyond the newest 50.
    const may = monthlyRecap(loaded, [], '2026-05')
    assert.ok(may.workoutCount >= 20)
    assert.equal(may.totalVolume, may.workoutCount * 250)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('Session API sends start Program payload', async () => {
  const originalFetch = globalThis.fetch
  const calls: Array<{ url: string, init?: RequestInit }> = []
  try {
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), init })
      return new Response(JSON.stringify({ session: { id: 7, programId: 3, programName: 'Upper A', sets: [] } }), { status: 201 })
    }
    const session = await startProgramSession(3, new ApiClient())
    assert.equal(session.id, 7)
    assert.equal(calls[0].url, '/api/sessions')
    assert.equal(calls[0].init?.method, 'POST')
    assert.deepEqual(JSON.parse(String(calls[0].init?.body)), { programId: 3 })
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('Session API sends log, update, and finish contracts', async () => {
  const originalFetch = globalThis.fetch
  const calls: Array<{ url: string, init?: RequestInit }> = []
  try {
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), init })
      if (String(url).endsWith('/finish')) {
        return new Response(JSON.stringify({ session: { id: 9, programName: 'Upper A', finishedAt: 'now', sets: [] } }), { status: 200 })
      }
      return new Response(JSON.stringify({ set: { id: 2, sessionId: 9, exerciseId: 4, setNumber: 1, reps: 10, weight: 32.5, done: true } }), { status: 200 })
    }

    await logSessionSet(9, { exerciseId: 4, setNumber: 1, reps: 10, weight: 32.5, done: true }, new ApiClient())
    await updateSessionSet(9, 2, { reps: 9, weight: 35, done: true, setNumber: 1 }, new ApiClient())
    await finishSession(9, 'Felt good', new ApiClient())

    assert.equal(calls[0].url, '/api/sessions/9/sets')
    assert.deepEqual(JSON.parse(String(calls[0].init?.body)), { exerciseId: 4, setNumber: 1, reps: 10, weight: 32.5, done: true })
    assert.equal(calls[1].url, '/api/sessions/9/sets/2')
    assert.equal(calls[1].init?.method, 'PATCH')
    assert.deepEqual(JSON.parse(String(calls[1].init?.body)), { reps: 9, weight: 35, done: true, setNumber: 1 })
    assert.equal(calls[2].url, '/api/sessions/9/finish')
    assert.deepEqual(JSON.parse(String(calls[2].init?.body)), { notes: 'Felt good' })
  } finally {
    globalThis.fetch = originalFetch
  }
})

function program(): Program {
  return normalizeProgram({
    id: 1,
    slug: 'upper-a',
    name: 'Upper A',
    exercises: [
      { exerciseId: 10, exerciseName: 'Bench Press', exerciseSlug: 'bench-press', position: 0, sets: 2 },
      { exerciseId: 11, exerciseName: 'Row', exerciseSlug: 'row', position: 1, sets: 1 }
    ]
  })
}

function session(): Session {
  return {
    id: 5,
    programId: 1,
    programName: 'Upper A',
    startedAt: '',
    finishedAt: null,
    notes: '',
    plannedExercises: [],
    sets: [
      { id: 1, sessionId: 5, exerciseId: 10, exerciseSlug: 'bench-press', exerciseName: 'Bench Press', setNumber: 1, reps: 8, weight: 100, done: true, loggedAt: '' }
    ]
  }
}

test('live Session logic selects current set and exercise progression', () => {
  const p = program()
  const s = session()
  assert.equal(totalPlannedSets(p), 3)
  assert.equal(completedSetCount(s), 1)
  assert.equal(currentSetNumber(s, p.exercises[0]), 2)
  assert.equal(firstIncompleteExerciseIndex(s, p), 0)
  s.sets.push({ id: 2, sessionId: 5, exerciseId: 10, exerciseSlug: 'bench-press', exerciseName: 'Bench Press', setNumber: 2, reps: 7, weight: 100, done: true, loggedAt: '' })
  assert.equal(firstIncompleteExerciseIndex(s, p), 1)
  assert.equal(plannedSetsRemaining(s, p), 1)
  assert.equal(sessionProgress(s, p), '1 / 2 exercises · 2 / 3 sets')
})

test('Session summary reports logged set count and simple volume', () => {
  const s = session()
  assert.equal(simpleVolume(s), 800)
  assert.deepEqual(summaryFacts(s, program()), ['Upper A', '1 set logged', '800 kg total volume'])
  assert.deepEqual(summaryFacts(s, program(), 'lb'), ['Upper A', '1 set logged', '1,764 lb total volume'])
  s.sets.push({ ...s.sets[0], id: 2, setNumber: 2 })
  assert.equal(summaryFacts(s, program())[1], '2 sets logged')
})

test('Session summary leaves out figures that have no value', () => {
  const s = session()
  s.startedAt = '2026-10-05T14:00:00.000Z'
  s.finishedAt = '2026-10-05T14:45:00.000Z'
  assert.deepEqual(summaryStats(s, 'lb').map(cell => cell.label), ['Duration', 'Sets', 'Volume', 'Exercises'])
  assert.deepEqual(summaryStats(s, 'lb').map(cell => cell.value), ['45m', '1', '1,764 lb', '1'])

  s.finishedAt = s.startedAt
  assert.deepEqual(summaryStats(s).map(cell => cell.label), ['Sets', 'Volume', 'Exercises'])

  s.finishedAt = '2026-10-05T14:45:00.000Z'
  s.sets = s.sets.map(set => ({ ...set, weight: null }))
  const bodyweight = summaryStats(s)
  assert.deepEqual(bodyweight.map(cell => cell.label), ['Duration', 'Sets', 'Exercises'])
  assert.doesNotMatch(bodyweight.map(cell => cell.value).join(' '), /Done|—/)
})

test('monthly recap aggregates the selected month and compares previous volume', () => {
  const october = session()
  october.finishedAt = '2026-10-05T15:00:00.000Z'
  const september = session()
  september.id = 6
  september.finishedAt = '2026-09-28T15:00:00.000Z'
  september.sets = [{ ...september.sets[0], id: 2, sessionId: 6, reps: 4, weight: 100 }]
  const recap = monthlyRecap([october, september], [], '2026-10')
  assert.equal(recap.label, 'October 2026')
  assert.equal(recap.workoutCount, 1)
  assert.equal(recap.activeDays, 1)
  assert.equal(recap.totalVolume, 800)
  assert.equal(recap.previousVolume, 400)
  assert.equal(recap.volumeChangePercent, 100)
  assert.equal(recap.topMuscle, 'Other')
  assert.equal(monthlyRecapImageName('2026-10'), 'setrai-2026-10-training-recap.png')
})

test('personal record sharing uses a stable exercise filename', () => {
  assert.equal(recordShareImageName({ exerciseSlug: 'bench-press', exerciseName: 'Bench Press', maxWeight: 100, estimated1RM: 120 }), 'setrai-bench-press-record.png')
})

test('workout image sharing sends a PNG file without text or URL', () => {
  const file = new File(['image'], summaryImageName('Quick Workout'), { type: 'image/png' })
  const payload = imageOnlyShareData(file)
  assert.deepEqual(Object.keys(payload), ['files'])
  assert.equal(payload.files?.[0], file)
  assert.equal(file.name, 'quick-workout-workout.png')
  assert.equal(file.type, 'image/png')
})

test('Session summary renders on shared surfaces with a stat strip, muscle map and both actions', () => {
  const originalDocument = globalThis.document
  try {
    globalThis.document = {
      createElement: () => new TestElement(),
      createElementNS: () => new TestElement(),
      createTextNode: (text: string) => Object.assign(new TestElement(), { textContent: text })
    } as unknown as Document
    const s = session()
    s.startedAt = '2026-10-05T14:00:00.000Z'
    s.finishedAt = '2026-10-05T14:45:00.000Z'
    s.plannedExercises = [{ id: null, exerciseId: 10, exerciseSlug: 'bench-press', exerciseName: 'Bench Press', position: 0, sets: 2, reps: '8', restSec: 90, weight: null, notes: '' }]
    const summary = renderSessionSummary(s, program(), 'lb') as unknown as TestElement
    const text = elementText(summary)
    const classes = walkElements(summary).map(element => element.className).join(' ')
    assert.match(classes, /page-heading/)
    assert.match(classes, /stat-strip/)
    assert.match(classes, /session-summary-map/)
    assert.doesNotMatch(classes, /session-summary-brand|mobile-brand__logo|session-summary-proof/)
    assert.match(text, /Upper A/)
    assert.match(text, /45m/)
    assert.match(text, /1,764 lb/)
    assert.doesNotMatch(text, /\bkg\b/)
    assert.doesNotMatch(text, /Training receipt|Setrai|AI Training Coach/)
    assert.match(text, /Share image/)
    const done = walkElements(summary).find(element => element.textContent === 'Done')
    assert.equal(done?.className, 'button button--primary')
    assert.equal(done?.href, '/today')
    const actions = walkElements(summary).find(element => element.className === 'session-summary-actions')
    assert.equal(actions?.dataset.summaryCapture, 'exclude')
  } finally {
    globalThis.document = originalDocument
  }
})

test('Workout history derives aggregate muscles and stable date keys without opening a session route', () => {
  const s = session()
  s.startedAt = '2026-10-05T14:00:00.000Z'
  s.finishedAt = '2026-10-05T14:45:00.000Z'
  s.plannedExercises = [
    { id: null, exerciseId: 10, exerciseSlug: 'bench-press', exerciseName: 'Bench Press', position: 0, sets: 2, reps: '8', restSec: 90, weight: null, notes: '' },
    { id: null, exerciseId: 11, exerciseSlug: 'row', exerciseName: 'Row', position: 1, sets: 2, reps: '10', restSec: 90, weight: null, notes: '' }
  ]
  s.sets.push({ id: 2, sessionId: 5, exerciseId: 11, exerciseSlug: 'row', exerciseName: 'Row', setNumber: 1, reps: 10, weight: 60, done: true, loggedAt: '' })

  const muscles = sessionMuscles(s, [
    { id: 10, slug: 'bench-press', name: 'Bench Press', description: '', category: '', muscleGroup: 'chest', muscles: ['triceps'], equipment: [], difficulty: '', movementType: '', tags: [], instructions: [], imageUrl: '', favourite: false, defaultSets: 3, defaultReps: '8', defaultRest: 90 },
    { id: 11, slug: 'row', name: 'Row', description: '', category: '', muscleGroup: 'back', muscles: ['biceps'], equipment: [], difficulty: '', movementType: '', tags: [], instructions: [], imageUrl: '', favourite: false, defaultSets: 3, defaultReps: '10', defaultRest: 90 }
  ])

  assert.equal(sessionDateKey(s), '2026-10-05')
  assert.deepEqual(muscles.primary, ['chest', 'back'])
  assert.deepEqual(muscles.secondary, ['triceps', 'biceps'])
  assert.equal(sessionVolume(s), 1400)
})

test('Workout history flags implausible durations without hiding a completed session', () => {
  const short = { ...session(), startedAt: '2026-10-05T14:00:00.000Z', finishedAt: '2026-10-05T14:03:00.000Z' }
  const normal = { ...session(), startedAt: '2026-10-05T14:00:00.000Z', finishedAt: '2026-10-05T14:45:00.000Z' }
  assert.equal(hasUnusualSessionDuration(short), true)
  assert.equal(hasUnusualSessionDuration(normal), false)
})

class TestElement {
  href = ''
  className = ''
  classList = { add: (...names: string[]) => { this.className = [this.className, ...names].filter(Boolean).join(' ') } }
  dataset: Record<string, string> = {}
  disabled = false
  textContent = ''
  innerHTML = ''
  children: TestElement[] = []
  listeners: Record<string, Array<() => void>> = {}
  type = ''
  attributes: Record<string, string> = {}
  style: Record<string, string> = {}

  append(...children: TestElement[]): void { this.children.push(...children) }
  prepend(...children: TestElement[]): void { this.children.unshift(...children) }
  appendChild(child: TestElement): TestElement { this.children.push(child); return child }
  replaceChildren(...children: TestElement[]): void { this.children = [...children] }
  setAttribute(name: string, value: string): void { this.attributes[name] = value }
  querySelector(): TestElement | null { return null }
  addEventListener(name: string, handler: () => void): void { (this.listeners[name] ??= []).push(handler) }
  click(): void { for (const handler of this.listeners.click ?? []) handler() }
}

class TestButton extends TestElement {}

function walkElements(root: TestElement): TestElement[] {
  return [root, ...root.children.flatMap(walkElements)]
}

function elementText(root: TestElement): string {
  return [root.textContent, ...root.children.map(elementText)].join(' ')
}

test('Home owns History and Recovery while Library owns Exercises and Programs', () => {
  const originalDocument = globalThis.document
  try {
    globalThis.document = {
      createElement: () => new TestElement(),
      createElementNS: () => new TestElement(),
      createTextNode: (text: string) => Object.assign(new TestElement(), { textContent: text })
    } as unknown as Document
    const progress = progressHeading('history') as unknown as TestElement
    const progressNodes = walkElements(progress)
    assert.equal(progressNodes.some((node) => node.href === '/statistics/history'), true)
    assert.equal(progressNodes.some((node) => node.href === '/statistics/body'), true)
    assert.match(elementText(progress), /Training.*History.*Body/)
    assert.doesNotMatch(elementText(progress), /Recovery/)
    assert.equal(progressNodes.some((node) => node.attributes['aria-current'] === 'page'), true)

    const library = libraryHeading('programs') as unknown as TestElement
    const libraryNodes = walkElements(library)
    assert.equal(libraryNodes.some((node) => node.href === '/library/exercises'), true)
    assert.equal(libraryNodes.some((node) => node.href === '/library/programs'), true)
    assert.match(elementText(library), /Exercises.*Programs/)
  } finally {
    globalThis.document = originalDocument
  }
})

test('Workout history card omits receipt label and honors profile lb volume', () => {
  const originalDocument = globalThis.document
  try {
    globalThis.document = {
      createElement: () => new TestElement(),
      createElementNS: () => new TestElement(),
      createTextNode: (text: string) => Object.assign(new TestElement(), { textContent: text })
    } as unknown as Document
    const s = session()
    s.finishedAt = '2026-10-05T14:45:00.000Z'
    s.plannedExercises = [{ id: null, exerciseId: 10, exerciseSlug: 'bench-press', exerciseName: 'Bench Press', position: 0, sets: 2, reps: '8', restSec: 90, weight: null, notes: '' }]
    s.sets = [{ id: 2, sessionId: 5, exerciseId: 10, exerciseSlug: 'bench-press', exerciseName: 'Bench Press', setNumber: 1, reps: 10, weight: 100, done: true, loggedAt: '' }]
    const card = sessionHistoryCard(s, [], 'lb') as unknown as TestElement
    const text = elementText(card)
    assert.match(text, /1 set/)
    assert.match(text, /1 exercise/)
    assert.match(text, /2,205 lb/)
    assert.doesNotMatch(text, /2,205 lb volume/)
    assert.doesNotMatch(text, /Receipt/)
  } finally {
    globalThis.document = originalDocument
  }
})

test('Workout history calendar selects the clicked day instead of the final rendered cursor day', () => {
  const originalDocument = globalThis.document
  const originalWindow = globalThis.window
  const originalButton = globalThis.HTMLButtonElement
  try {
    globalThis.HTMLButtonElement = TestButton as unknown as typeof HTMLButtonElement
    globalThis.document = {
      createElement: (tag: string) => tag === 'button' ? new TestButton() : new TestElement(),
      createElementNS: () => new TestElement(),
      createTextNode: (text: string) => Object.assign(new TestElement(), { textContent: text })
    } as unknown as Document
    globalThis.window = { location: { search: '' } } as unknown as Window & typeof globalThis
    let selected = ''
    const today = new Date()
    const key = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
    const s = { ...session(), finishedAt: `${key}T12:00:00.000Z`, startedAt: `${key}T11:00:00.000Z` }
    const calendar = createHistoryCalendar([s], null, date => { selected = date ?? '' }) as unknown as TestElement
    const button = walkElements(calendar).find(element => element.dataset.historyDate === key) as TestButton | undefined
    if (!button) throw new Error('expected clickable history day')
    button.click()
    assert.equal(selected, key)
  } finally {
    globalThis.document = originalDocument
    globalThis.window = originalWindow
    globalThis.HTMLButtonElement = originalButton
  }
})


test('Workout loading placeholders follow each view\'s layout with the shared skeleton block', () => {
  const originalDocument = globalThis.document
  try {
    globalThis.document = {
      createElement: () => new TestElement()
    } as unknown as Document
    const library = workoutLoadingBlocks('library') as unknown as TestElement[]
    const history = workoutLoadingBlocks('history') as unknown as TestElement[]
    const recovery = workoutLoadingBlocks('recovery') as unknown as TestElement[]
    assert.equal(library[1].className, 'program-list')
    assert.equal(library[1].children.length, 5)
    assert.equal(history[2].className, 'history-session-list')
    assert.equal(history[2].children.length, 3)
    assert.equal(recovery[0].className, 'recovery-panel')
    for (const block of [...library[1].children, ...history[2].children, ...recovery[0].children]) assert.match(block.className, /^skeleton /)
  } finally { globalThis.document = originalDocument }
})

test('History delete sends DELETE to the completed-session endpoint', async () => {
  const originalFetch = globalThis.fetch
  const calls: Array<{ url: string, init?: RequestInit }> = []
  try {
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), init })
      return new Response(null, { status: 204 })
    }
    await deleteHistorySession(12, new ApiClient())
    assert.equal(calls[0].url, '/api/sessions/12/history')
    assert.equal(calls[0].init?.method, 'DELETE')
  } finally {
    globalThis.fetch = originalFetch
  }
})
