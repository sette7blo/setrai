import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { openDatabase } from '../src/server/db/connection.js'
import { seedBuiltinExercises } from '../src/server/db/seed/seed.js'
import { createExerciseService } from '../src/server/exercises/service.js'
import { createProgramService } from '../src/server/programs/service.js'
import { createSessionService } from '../src/server/sessions/service.js'
import { createProfileService } from '../src/server/profile/service.js'
import { createRecoveryService } from '../src/server/recovery/service.js'
import { createStatisticsService } from '../src/server/statistics/service.js'
import { createQuickWorkoutService } from '../src/server/quick-workout/service.js'
import { createTrainingContext, programSummary, sessionSummary } from '../src/server/coach/context.js'
import { chatActions, createCoachService } from '../src/server/coach/service.js'
import { checkDraft, checkPictures } from '../src/server/coach/drafts.js'

function setup(answers = []) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'setrai-coach-'))
  const db = openDatabase(path.join(directory, 'test.db'))
  seedBuiltinExercises(db)
  const exerciseService = createExerciseService(db)
  const programService = createProgramService(db)
  const sessionService = createSessionService(db)
  const profileService = createProfileService(db)
  profileService.updateProfile({ equipment: ['bodyweight', 'dumbbells'] })
  const recoveryService = createRecoveryService(db)
  const statisticsService = createStatisticsService(db)
  const quickWorkoutService = createQuickWorkoutService(db)
  const calls = []
  const aiService = {
    async answerJson(request) {
      calls.push(request)
      const next = answers.shift()
      if (next instanceof Error) throw next
      return next
    }
  }
  const context = createTrainingContext({ profileService, recoveryService, sessionService, statisticsService, exerciseService, programService })
  const coach = createCoachService({ aiService, context, exerciseService, programService, quickWorkoutService, sessionService })
  return {
    db, coach, calls, exerciseService, programService, sessionService,
    byName: (name) => exerciseService.listExercises().find((item) => item.name === name),
    cleanup() { db.close(); fs.rmSync(directory, { recursive: true, force: true }) }
  }
}

const NEW_CALF = {
  name: 'Seated Dumbbell Calf Raise', movementType: 'isolation', category: 'strength', muscleGroup: 'calves',
  muscles: ['forearms'], equipment: ['dumbbells'], difficulty: 'beginner', description: 'Calves, seated.',
  instructions: ['Sit with dumbbells on the knees', 'Lift the heels'], defaultSets: 3, defaultReps: '12-15', defaultRest: 60
}

test('a question sends the training data as data, with the conversation after it', async () => {
  const t = setup([{ reply: 'Your bench is stuck because...' }])
  try {
    const result = await t.coach.ask({ messages: [{ role: 'user', content: 'Why is my bench stuck?' }] })
    assert.deepEqual(result, { reply: 'Your bench is stuck because...' })
    const [request] = t.calls
    assert.match(request.system, /never invent loads/)
    assert.match(request.messages[0].content, /^Training data \(JSON\):/)
    assert.equal(request.messages.at(-1).content, 'Why is my bench stuck?')
    const facts = JSON.parse(request.messages[0].content.split('\n').slice(1).join('\n'))
    assert.deepEqual(Object.keys(facts).sort(), ['profile', 'programs', 'recentSessions', 'recovery', 'week'])
    assert.deepEqual(facts.profile.equipment, ['bodyweight', 'dumbbells'])
    assert.ok(facts.programs.every((program) => program.exercises.every((line) => / \(\w/.test(line))), 'every program exercise names its muscles')
  } finally { t.cleanup() }
})

test('a question opened from an exercise includes that exercise', async () => {
  const t = setup([{ reply: 'ok' }])
  try {
    const plank = t.byName('Plank')
    await t.coach.ask({ messages: [{ role: 'user', content: 'How do I progress?' }], focus: { kind: 'exercise', id: plank.id } })
    assert.match(t.calls[0].messages[0].content, /"focusExercise":\{"exercise":\{"name":"Plank"/)
  } finally { t.cleanup() }
})

test('a question opened on a program card includes that program, and an unknown one adds nothing', async () => {
  const t = setup([{ reply: 'ok' }, { reply: 'ok' }])
  try {
    const program = t.programService.createProgram({ name: 'Core Day', description: 'Trunk work', tags: ['core'], exercises: [{ exerciseId: t.byName('Plank').id, sets: 2, reps: '20 s', restSeconds: 60 }] })
    await t.coach.ask({ messages: [{ role: 'user', content: 'What would you change in this one?' }], focus: { kind: 'program', id: program.id } })
    const facts = JSON.parse(t.calls[0].messages[0].content.split('\n').slice(1).join('\n'))
    assert.equal(facts.focusProgram.name, program.name)
    assert.deepEqual(facts.focusProgram, facts.programs.find((entry) => entry.name === program.name))
    await t.coach.ask({ messages: [{ role: 'user', content: 'And this?' }], focus: { kind: 'program', id: 999999 } })
    assert.doesNotMatch(t.calls[1].messages[0].content, /focusProgram/)
  } finally { t.cleanup() }
})

test('a question needs a last user turn and an answer with a reply', async () => {
  const t = setup([{ nothing: true }])
  try {
    await assert.rejects(t.coach.ask({ messages: [] }), { statusCode: 400 })
    await assert.rejects(t.coach.ask({ messages: [{ role: 'assistant', content: 'hi' }] }), { statusCode: 400 })
    await assert.rejects(t.coach.ask({ messages: [{ role: 'user', content: 'hi' }] }), { statusCode: 502 })
  } finally { t.cleanup() }
})

test('a question that asks for a workout comes back with a plan to draft, never a saved one', async () => {
  const t = setup([
    { reply: 'A short upper day. Tap Draft it to see it and save it.', plan: { request: 'upper body, 25 minutes', scope: 'keep', durationMinutes: 25 } },
    { reply: 'Sure.', plan: { request: '  ', scope: 'today' } }
  ])
  try {
    const before = t.programService.listPrograms().length
    const result = await t.coach.ask({ messages: [{ role: 'user', content: 'Make me a 25 minute upper workout' }] })
    assert.deepEqual(result.plan, { request: 'upper body, 25 minutes', scope: 'keep', durationMinutes: 45 })
    assert.match(t.calls[0].system, /Never say that a workout, program or exercise was created/)
    assert.equal(t.programService.listPrograms().length, before)
    const empty = await t.coach.ask({ messages: [{ role: 'user', content: 'Plan something' }] })
    assert.equal(empty.plan, undefined)
  } finally { t.cleanup() }
})

test('the weekly review asks with the week and recovery', async () => {
  const t = setup([{ reply: 'Three sessions this week.' }])
  try {
    assert.deepEqual(await t.coach.review(), { reply: 'Three sessions this week.' })
    assert.match(t.calls[0].system, /weekly review/)
  } finally { t.cleanup() }
})

test('a draft keeps library exercises, adds a missing one, and drops what cannot be used', async () => {
  const t = setup()
  try {
    const plank = t.byName('Plank')
    const squat = t.byName('Dumbbell Squat')
    const library = t.exerciseService.listExercises()
    const draft = checkDraft({
      name: 'Knee-friendly', leftOut: ['Dumbbell Lunges: loads the knee'],
      exercises: [
        { exerciseId: plank.id, sets: 3, reps: '30 s', restSeconds: 60 },
        { exerciseId: plank.id, sets: 2 },
        { exerciseId: 999999, sets: 3 },
        { newExercise: 0, sets: 3, reps: '12-15', restSeconds: 60 },
        { newExercise: 1, sets: 3 },
        { newExercise: 2, sets: 3 },
        { exerciseId: squat.id, sets: 40, reps: 12, restSeconds: 9999 }
      ],
      newExercises: [NEW_CALF, { ...NEW_CALF, name: 'Barbell Thing', equipment: ['barbell'] }, { ...NEW_CALF, name: 'plank' }]
    }, { library, owned: ['bodyweight', 'dumbbells'], scope: 'keep' })
    assert.deepEqual(draft.exercises.map((item) => item.name), ['Plank', 'Seated Dumbbell Calf Raise', 'Dumbbell Squat'])
    assert.equal(draft.exercises[1].newIndex, 0)
    assert.deepEqual(draft.newExercises.map((item) => item.name), ['Seated Dumbbell Calf Raise'])
    assert.deepEqual(draft.newExercises[0].muscles, ['forearms'])
    assert.deepEqual([draft.exercises[2].sets, draft.exercises[2].reps, draft.exercises[2].restSeconds], [3, '12', 90])
    assert.deepEqual(draft.leftOut, ['Dumbbell Lunges: loads the knee'])
  } finally { t.cleanup() }
})

test('a draft with nothing usable is refused', () => {
  assert.throws(() => checkDraft({ exercises: [{ exerciseId: 1 }] }, { library: [], owned: [], scope: 'keep' }), { statusCode: 502 })
  assert.throws(() => checkDraft(null, { library: [], owned: [], scope: 'keep' }), { statusCode: 502 })
})

test('Save keep: creates the new exercise with its picture, then the program', async () => {
  const t = setup()
  try {
    const plank = t.byName('Plank')
    const draft = { scope: 'keep', name: 'Coach legs', exercises: [{ exerciseId: plank.id, sets: 3, reps: '30 s', restSeconds: 60 }, { newIndex: 0, sets: 3, reps: '12-15', restSeconds: 60 }], newExercises: [NEW_CALF] }
    const result = t.coach.save({ draft, pictures: { 0: '/media/exercises/mx1-0123456789ab.jpg', 5: '/etc/passwd' } })
    assert.equal(result.scope, 'keep')
    assert.equal(result.exercises[0].image_url, '/media/exercises/mx1-0123456789ab.jpg')
    const program = t.programService.getProgram(result.program.id)
    assert.deepEqual(program.exercises.map((item) => item.exerciseName ?? item.name), ['Plank', 'Seated Dumbbell Calf Raise'])
    assert.equal(program.isTemporary, false)
  } finally { t.cleanup() }
})

test('Save today: starts the workout, and refuses while another is in progress', async () => {
  const t = setup()
  try {
    const plank = t.byName('Plank')
    const draft = { scope: 'today', name: 'Easy day', durationMinutes: 20, exercises: [{ exerciseId: plank.id, sets: 2, reps: '30 s', restSeconds: 60 }], newExercises: [] }
    const result = t.coach.save({ draft })
    assert.equal(result.scope, 'today')
    assert.equal(result.session.finishedAt, null)
    assert.equal(t.programService.getProgram(result.program.id).isTemporary, true)
    assert.throws(() => t.coach.save({ draft }), { statusCode: 409 })
  } finally { t.cleanup() }
})

test('a failed Save removes the exercises it created', async () => {
  const t = setup()
  try {
    const before = t.exerciseService.listExercises().length
    const draft = { scope: 'keep', name: 'x'.repeat(10), exercises: [{ newIndex: 0, sets: 3, reps: '12', restSeconds: 60 }], newExercises: [NEW_CALF] }
    const original = t.programService.createProgram
    t.programService.createProgram = () => { throw Object.assign(new Error('boom'), { statusCode: 400 }) }
    assert.throws(() => t.coach.save({ draft }), /boom/)
    t.programService.createProgram = original
    assert.equal(t.exerciseService.listExercises().length, before)
  } finally { t.cleanup() }
})

test('the draft request is checked and the answer validated', async () => {
  const t = setup([{ name: 'Tired day', exercises: [{ exerciseId: -1 }] }])
  try {
    await assert.rejects(t.coach.draft({ request: '' }), { statusCode: 400 })
    await assert.rejects(t.coach.draft({ request: 'I am tired', scope: 'today' }), { statusCode: 502 })
    assert.match(t.calls[0].messages.at(-1).content, /^A workout for today, about 45 minutes\. I am tired/)
    assert.match(t.calls[0].messages[0].content, /"library":\[/)
  } finally { t.cleanup() }
})

test('pictures are only local exercise images for existing indexes', () => {
  const pictures = checkPictures({ 0: '/media/exercises/abc-0123456789ab.png', 1: 'https://evil.test/x.png', x: '/media/exercises/abc-0123456789ab.png' }, 2)
  assert.deepEqual([...pictures], [[0, '/media/exercises/abc-0123456789ab.png']])
})

test('a session summary lists done sets per exercise', () => {
  const summary = sessionSummary({ finishedAt: '2026-12-05 03:05:11', programName: 'Legs', sets: [
    { exerciseName: 'Squat', reps: 10, weight: 20, done: true },
    { exerciseName: 'Squat', reps: 8, weight: 20, done: true },
    { exerciseName: 'Plank', durationSec: 45, done: true },
    { exerciseName: 'Plank', durationSec: 30, done: false }
  ] })
  assert.deepEqual(summary, { date: '2026-12-05', name: 'Legs', exercises: ['Squat: 20 kg x 10, 20 kg x 8', 'Plank: 45 s'] })
})

test('weights reach the model in the user\'s unit', () => {
  const summary = sessionSummary({ finishedAt: '2026-12-05', programName: 'Upper', sets: [{ exerciseName: 'Press', reps: 10, weight: 6.8, done: true }] }, 'lb')
  assert.deepEqual(summary.exercises, ['Press: 15 lb x 10'])
})

test('a new exercise filed under a secondary muscle counts as its group', () => {
  const draft = checkDraft({
    exercises: [{ newExercise: 0, sets: 3, reps: '15' }],
    newExercises: [{ ...NEW_CALF, name: 'Dumbbell Wrist Curl', muscleGroup: 'forearms', muscles: [] }]
  }, { library: [], owned: ['dumbbells'], scope: 'keep' })
  assert.equal(draft.newExercises[0].muscleGroup, 'biceps')
  assert.deepEqual(draft.newExercises[0].muscles, ['forearms'])
})

test('saved programs reach the coach as plans', () => {
  const summary = programSummary({
    name: 'Easy Upper', description: 'Upper body, light', difficulty: 'beginner', tags: ['Upper'],
    blocks: [{ type: 'straight' }],
    exercises: [{ exerciseName: 'Dumbbell Floor Press', sets: 3, reps: '8-12', restSeconds: 60 }, { exerciseName: 'Plank', sets: 3, reps: '', restSeconds: 0 }]
  })
  assert.deepEqual(summary, {
    name: 'Easy Upper', description: 'Upper body, light', difficulty: 'beginner', tags: ['Upper'],
    exercises: ['Dumbbell Floor Press: 3 x 8-12, rest 60 s', 'Plank: 3'],
    // 3 x 45 s + 2 x 60 s rest, then 3 x 45 s: 6.5 min
    minutes: 7
  })
  const cardio = programSummary({ name: 'Cardio', exercises: [], blocks: [
    { type: 'emom', rounds: 5, intervals: [{ durationSec: 60, steps: [{ exerciseSlug: 'burpees', exerciseName: 'Burpees', targetReps: '8' }] }, { durationSec: 60, steps: [{ exerciseSlug: 'jj', exerciseName: 'Jumping Jack', targetDurationSec: 40 }] }] },
    { type: 'straight', rounds: 3, restAfterRoundSec: 90, steps: [{ exerciseSlug: 'a', exerciseName: 'Row', targetReps: '10' }, { exerciseSlug: 'b', exerciseName: 'Press', targetReps: '10' }] }
  ] })
  assert.deepEqual(cardio.structure, [
    'EMOM section 1, 5 rounds: [60 s: Burpees x 8] [60 s: Jumping Jack 40 s]',
    'Superset 1, 3 rounds, rest 90 s after each round: Row x 10, Press x 10'
  ])
  const withMuscles = programSummary({ name: 'Pull', exercises: [{ exerciseId: 7, exerciseName: 'Row', sets: 3, reps: '10' }] }, (id) => (id === 7 ? 'back; also biceps' : ''))
  assert.deepEqual(withMuscles.exercises, ['Row (back; also biceps): 3 x 10'])
})

test('delete and fix buttons match saved programs by name', () => {
  const programs = [
    { id: 1, name: 'Upper', blocks: [] },
    { id: 2, name: 'Upper Body', blocks: [{ type: 'emom' }] },
    { id: 3, name: 'Easy Upper', blocks: [] }
  ]
  const actions = chatActions({ actions: [
    { type: 'delete', programs: ['upper', 'Nope'] },
    { type: 'revise', program: 'Easy Upper', change: 'Add a dumbbell row' },
    { type: 'revise', program: 'Upper Body', change: 'Drop the stretch' },
    { type: 'revise', program: 'Upper', change: 'Add a press' },
    { type: 'rename', program: 'Easy Upper' }
  ] }, programs)
  assert.deepEqual(actions, [
    { type: 'delete', programs: [{ id: 1, name: 'Upper' }] },
    { type: 'revise', program: { id: 3, name: 'Easy Upper' }, change: 'Add a dumbbell row' },
    { type: 'revise', program: { id: 2, name: 'Upper Body' }, change: 'Drop the stretch' }
  ])
  assert.deepEqual(chatActions({ reply: 'hi' }, programs), [])
})

test('a fix is drafted from the current program and replaces it only on Save', async () => {
  const answer = { exercises: [{ exerciseId: 0, sets: 3, reps: '30 s', restSeconds: 45 }], note: 'Longer holds.' }
  const t = setup([answer])
  try {
    const plank = t.byName('Plank')
    answer.exercises[0].exerciseId = plank.id
    const program = t.programService.createProgram({ name: 'Core Day', description: 'Trunk work', tags: ['core'], exercises: [{ exerciseId: plank.id, sets: 2, reps: '20 s', restSeconds: 60 }] })
    const { draft } = await t.coach.draft({ request: 'Hold longer', scope: 'replace', programId: program.id })
    assert.equal(draft.scope, 'replace')
    assert.equal(draft.name, 'Core Day')
    assert.deepEqual(draft.before, ['Plank'])
    assert.match(t.calls[0].messages[0].content, /"currentProgram":\{"name":"Core Day"/)
    assert.equal(t.programService.getProgram(program.id).exercises[0].sets, 2)
    const saved = t.coach.save({ draft, pictures: {} })
    assert.equal(saved.scope, 'replace')
    const after = t.programService.getProgram(program.id)
    assert.equal(after.exercises[0].sets, 3)
    assert.deepEqual(after.tags, ['core'])
    assert.equal(after.description, 'Trunk work')
  } finally { t.cleanup() }
})

test('a fix to an EMOM program keeps its sections and saves blocks the builder can read', async () => {
  const answer = {
    name: 'Cardio Carnage',
    exercises: [
      { exerciseId: 0, sets: 12, reps: '8', restSeconds: 60, section: 1 },
      { exerciseId: 0, sets: 99, reps: '', restSeconds: 60, section: 1, workSeconds: 40 },
      { exerciseId: 0, sets: 3, reps: '10', restSeconds: 90, superset: 'a' },
      { exerciseId: 0, sets: 3, reps: '30 s', restSeconds: 60, superset: 'b' }
    ]
  }
  const t = setup([answer])
  try {
    const [burpees, jacks, squat, plank] = ['Burpees', 'Jumping Jack', 'Bodyweight Squat', 'Plank'].map((name) => t.byName(name))
    answer.exercises.forEach((entry, index) => { entry.exerciseId = [burpees, jacks, squat, plank][index].id })
    const program = t.programService.createProgram({
      name: 'Cardio Carnage', tags: ['Cardio'],
      exercises: [{ exerciseId: burpees.id, sets: 10, reps: '5', restSeconds: 60 }],
      blocks: [{ type: 'emom', rounds: 10, intervals: [{ durationSec: 60, steps: [{ exerciseSlug: burpees.slug, exerciseName: 'Burpees', targetReps: '5' }] }] }]
    })
    const { draft } = await t.coach.draft({ request: 'Make it one rotating EMOM', scope: 'replace', programId: program.id })
    assert.match(t.calls[0].messages[0].content, /EMOM section 1, 10 rounds: \[60 s: Burpees x 5\]/)
    // one round count per section; the lone superset letter is dropped
    assert.deepEqual(draft.exercises.map((entry) => [entry.sets, entry.section, entry.superset]), [[12, 1, undefined], [12, 1, undefined], [3, undefined, undefined], [3, undefined, undefined]])
    t.coach.save({ draft, pictures: {} })
    const saved = t.programService.getProgram(program.id)
    assert.equal(saved.blocks.length, 1)
    assert.equal(saved.blocks[0].type, 'emom')
    assert.equal(saved.blocks[0].rounds, 12)
    assert.deepEqual(saved.blocks[0].intervals.map((interval) => interval.steps.map((step) => [step.exerciseSlug, step.targetReps, step.targetDurationSec])), [[[burpees.slug, '8', undefined]], [[jacks.slug, '40 s', 40]]])
    assert.deepEqual(saved.tags, ['Cardio'])
  } finally { t.cleanup() }
})

test('today\'s workout drops formats, and a plain fix clears old blocks', async () => {
  const t = setup([])
  try {
    const plank = t.byName('Plank')
    const today = checkDraft({ exercises: [{ exerciseId: plank.id, sets: 20, reps: '30 s', restSeconds: 60, section: 1 }] }, { library: t.exerciseService.listExercises(), owned: ['bodyweight'], scope: 'today' })
    assert.equal(today.exercises[0].section, undefined)
    assert.ok(today.exercises[0].sets <= 10)
    const program = t.programService.createProgram({
      name: 'Timed', exercises: [{ exerciseId: plank.id, sets: 5, reps: '30 s', restSeconds: 60 }],
      blocks: [{ type: 'emom', rounds: 5, intervals: [{ durationSec: 60, steps: [{ exerciseSlug: plank.slug, targetDurationSec: 30 }] }] }]
    })
    const draft = { scope: 'replace', programId: program.id, name: 'Timed', exercises: [{ exerciseId: plank.id, sets: 3, reps: '30 s', restSeconds: 60 }], newExercises: [] }
    t.coach.save({ draft, pictures: {} })
    assert.deepEqual(t.programService.getProgram(program.id).blocks, [])
  } finally { t.cleanup() }
})

test('a fix that changes the length unasked is drafted once more at the program\'s length', async () => {
  const short = { exercises: [{ exerciseId: 0, sets: 3, reps: '5', restSeconds: 60, section: 1 }, { exerciseId: 0, sets: 3, reps: '8', restSeconds: 60, section: 1 }] }
  const kept = { exercises: [{ exerciseId: 0, sets: 15, reps: '5', restSeconds: 60, section: 1 }, { exerciseId: 0, sets: 15, reps: '8', restSeconds: 60, section: 1 }] }
  const t = setup([short, kept, short])
  try {
    const [burpees, situp] = ['Burpees', 'Sit-Up'].map((name) => t.byName(name))
    for (const answer of [short, kept]) answer.exercises.forEach((entry, index) => { entry.exerciseId = [burpees, situp][index].id })
    const program = t.programService.createProgram({
      name: 'Cardio Carnage', description: 'This program consist of 3 circuits',
      exercises: [{ exerciseId: burpees.id, sets: 10, reps: '5', restSeconds: 60 }, { exerciseId: situp.id, sets: 20, reps: '8', restSeconds: 60 }],
      blocks: [
        { type: 'emom', rounds: 10, intervals: [{ durationSec: 60, steps: [{ exerciseSlug: burpees.slug, targetReps: '5' }] }] },
        { type: 'emom', rounds: 20, intervals: [{ durationSec: 60, steps: [{ exerciseSlug: situp.slug, targetReps: '8' }] }] }
      ]
    })
    const { draft } = await t.coach.draft({ request: 'Make it one rotating circuit', scope: 'replace', programId: program.id })
    assert.equal(t.calls.length, 2)
    assert.match(t.calls[0].messages[0].content, /"minutes":30/)
    assert.match(t.calls[1].messages.at(-1).content, /about 6 minutes; "Cardio Carnage" takes about 30 minutes now/)
    assert.deepEqual([draft.beforeMinutes, draft.minutes, draft.exercises[0].sets], [30, 30, 15])
    // a change that asks for a new length is not second-guessed
    t.calls.length = 0
    const shorter = await t.coach.draft({ request: 'Make it a quick 6 minute finisher', scope: 'replace', programId: program.id })
    assert.equal(t.calls.length, 1)
    assert.equal(shorter.draft.minutes, 6)
  } finally { t.cleanup() }
})

test('only a workout for today is drafted from today\'s recovery; programs and fixes are not', async () => {
  const keepAnswer = () => ({ name: 'Plan', exercises: [{ exerciseId: 0, sets: 3, reps: '10', restSeconds: 60 }] })
  const answers = [keepAnswer(), keepAnswer(), keepAnswer()]
  const t = setup(answers)
  try {
    const plank = t.byName('Plank')
    for (const answer of answers) answer.exercises[0].exerciseId = plank.id
    const program = t.programService.createProgram({ name: 'Core Day', description: 'Trunk work', tags: ['core'], exercises: [{ exerciseId: plank.id, sets: 2, reps: '20 s', restSeconds: 60 }] })
    await t.coach.draft({ request: 'Something easy', scope: 'today', durationMinutes: 30 })
    await t.coach.draft({ request: '3 days, upper body', scope: 'keep', durationMinutes: 45 })
    await t.coach.draft({ request: 'Hold longer', scope: 'replace', programId: program.id })
    const sent = t.calls.map((call) => Object.keys(JSON.parse(call.messages[0].content.split('\n').slice(1).join('\n'))))
    assert.ok(sent[0].includes('recovery'))
    assert.ok(!sent[1].includes('recovery'))
    assert.ok(!sent[2].includes('recovery'))
    assert.match(t.calls[1].system, /not around today's readiness/)
    assert.match(t.calls[1].system, /never against today's "recovery"/)
  } finally { t.cleanup() }
})
