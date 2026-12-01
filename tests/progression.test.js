import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { openDatabase } from '../src/server/db/connection.js'
import { createExerciseService } from '../src/server/exercises/service.js'
import { createProgramService } from '../src/server/programs/service.js'
import { createSessionService } from '../src/server/sessions/service.js'
import { createProfileService } from '../src/server/profile/service.js'
import { loadStep, progressionTarget, repRange } from '../src/server/sessions/progression.js'

const barbell = { equipment: ['barbell'], muscle_group: 'chest', load_step_kg: null }
const perf = (...sets) => ({ sets: sets.map(([reps, weight, durationSec], index) => ({ setNumber: index + 1, reps, weight, durationSec: durationSec ?? null })) })
const target = (prescribed, history, exercise = barbell, unit = 'kg') => progressionTarget({ prescribed, history, exercise, unit })

test('reads rep ranges and fixed counts, nothing else', () => {
  assert.deepEqual(repRange('6-8'), { bottom: 6, top: 8 })
  assert.deepEqual(repRange(' 10 '), { bottom: 10, top: 10 })
  assert.deepEqual(repRange('8–12'), { bottom: 8, top: 12 })
  assert.equal(repRange('AMRAP'), null)
  assert.equal(repRange('30s'), null)
  assert.equal(repRange('12-8'), null)
})

test('load step comes from the exercise, then its equipment and muscle', () => {
  assert.equal(loadStep(barbell, 'kg'), 2.5)
  assert.equal(loadStep({ equipment: ['barbell'], muscle_group: 'quadriceps' }, 'kg'), 5)
  assert.equal(loadStep({ equipment: ['barbell'], muscle_group: 'quadriceps' }, 'lb'), 10)
  assert.equal(loadStep({ equipment: ['dumbbells', 'bench'], muscle_group: 'chest' }, 'kg'), 2)
  assert.equal(loadStep({ equipment: ['cable-machine'] }, 'kg'), 2.5)
  assert.equal(loadStep({ equipment: ['machine'] }, 'lb'), 5)
  assert.equal(loadStep({ ...barbell, load_step_kg: 1.25 }, 'kg'), 1.25)
  assert.equal(loadStep({ ...barbell, load_step_kg: 0.1 }, 'lb'), 0.5)
  assert.equal(progressionTarget({ prescribed: '10', history: [perf([10, 60])], exercise: { ...barbell, load_step_kg: 1.25 }, unit: 'kg' }).weightKg, 61.3)
})

test('every working set at the top adds one step and starts the range again', () => {
  const up = target('8-12', [perf([12, 60], [12, 60], [12, 60])])
  assert.deepEqual({ kind: up.kind, weightKg: up.weightKg, reps: up.reps }, { kind: 'increase', weightKg: 62.5, reps: 8 })
  assert.match(up.reason, /every set reached 12 reps \(12, 12, 12 at 60 kg\), so the load goes up 2.5 kg/)
  assert.equal(target('5', [perf([5, 100])], { equipment: ['barbell'], muscle_group: 'glutes' }).weightKg, 105)
  const pounds = target('6-8', [perf([8, 80], [8, 80])], barbell, 'lb')
  assert.equal(pounds.weightKg, Math.round(181 * 0.45359237 * 1000) / 1000)
})

test('a shortfall keeps the load and targets the weakest set plus one', () => {
  const same = target('8-12', [perf([12, 60], [10, 60], [9, 60])])
  assert.deepEqual({ kind: same.kind, weightKg: same.weightKg, reps: same.reps }, { kind: 'repeat', weightKg: 60, reps: 10 })
  assert.equal(target('8-12', [perf([12, 60], [11, 60])]).reps, 12)
  assert.equal(target('10', [perf([10, 40], [7, 40])]).reps, 8)
})

test('lighter sets do not hold back the working load', () => {
  const mixed = target('6-8', [perf([12, 40], [8, 80], [8, 80])])
  assert.equal(mixed.kind, 'increase')
  assert.equal(mixed.weightKg, 82.5)
})

test('two sessions below the range in a row is a stall with about 10% less', () => {
  const stall = target('8-12', [perf([7, 80], [6, 80]), perf([7, 80], [7, 80])])
  assert.deepEqual({ kind: stall.kind, weightKg: stall.weightKg, reps: stall.reps }, { kind: 'stall', weightKg: 72.5, reps: 8 })
  assert.equal(target('8-12', [perf([7, 80], [6, 80]), perf([9, 77.5])]).kind, 'repeat')
  assert.equal(target('8-12', [perf([7, 80], [6, 80])]).kind, 'repeat')
})

test('bodyweight work builds reps and suggests load past the range', () => {
  const reps = target('8-12', [perf([10, null], [9, null])], { equipment: ['bodyweight'] })
  assert.deepEqual({ kind: reps.kind, weightKg: reps.weightKg, reps: reps.reps }, { kind: 'build-reps', weightKg: null, reps: 10 })
  assert.match(target('8-12', [perf([13, null], [12, null])], { equipment: ['bodyweight'] }).reason, /Add load or a harder variation/)
})

test('timed work adds five seconds to the shortest set', () => {
  const timed = target('30s', [perf([0, null, 30], [0, null, 25])], { equipment: ['bodyweight'] })
  assert.deepEqual({ kind: timed.kind, durationSec: timed.durationSec, reps: timed.reps }, { kind: 'build-time', durationSec: 30, reps: null })
})

test('first time, non-numeric targets and missing history', () => {
  assert.deepEqual(target('8-12', []), { kind: 'first-time', weightKg: null, reps: 8, durationSec: null, reason: 'No history for this exercise yet.' })
  assert.equal(target('AMRAP', []), null)
  assert.equal(target('AMRAP', [perf([15, 20])]), null)
})

test('sessions capture the progression target at start, in the profile unit', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'setrai-progression-test-'))
  const db = openDatabase(path.join(directory, 'test.db'))
  try {
    const exercise = createExerciseService(db).createExercise({ name: 'Test Press', equipment: ['barbell'], muscleGroup: 'chest' })
    const programs = createProgramService(db)
    const sessions = createSessionService(db)
    const program = programs.createProgram({ name: 'Press day', exercises: [{ exerciseId: exercise.id, sets: 2, reps: '6-8' }] })
    const first = sessions.startSession({ programId: program.id })
    assert.equal(first.plannedExercises[0].progression.kind, 'first-time')
    sessions.logSet(first.id, { exerciseId: exercise.id, setNumber: 1, reps: 8, weight: 80 })
    sessions.logSet(first.id, { exerciseId: exercise.id, setNumber: 2, reps: 8, weight: 80 })
    sessions.finishSession(first.id)
    const second = sessions.startSession({ programId: program.id })
    assert.equal(second.plannedExercises[0].progression.kind, 'increase')
    assert.equal(second.plannedExercises[0].progression.weightKg, 82.5)
    createProfileService(db).updateProfile({ weightUnit: 'lb' })
    const third = sessions.startSession({ programId: program.id })
    assert.equal(third.plannedExercises[0].progression.weightKg, Math.round(181 * 0.45359237 * 1000) / 1000)
    assert.deepEqual(sessions.getSession(second.id).plannedExercises[0].progression, second.plannedExercises[0].progression)
  } finally { db.close(); fs.rmSync(directory, { recursive: true, force: true }) }
})

test('exercise load step is stored, cleared and validated', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'setrai-progression-test-'))
  const db = openDatabase(path.join(directory, 'test.db'))
  try {
    const exercises = createExerciseService(db)
    const created = exercises.createExercise({ name: 'Step Curl', loadStepKg: 1.25 })
    assert.equal(created.load_step_kg, 1.25)
    assert.equal(exercises.updateExercise(created.id, { loadStepKg: null }).load_step_kg, null)
    assert.throws(() => exercises.updateExercise(created.id, { loadStepKg: 0 }), /loadStepKg/)
    assert.throws(() => exercises.updateExercise(created.id, { loadStepKg: 'heavy' }), /loadStepKg/)
  } finally { db.close(); fs.rmSync(directory, { recursive: true, force: true }) }
})

test('a hard rating holds the load even when every rep was hit', () => {
  const held = target('6-8', [{ effort: 'hard', ...perf([8, 80], [8, 80]) }])
  assert.deepEqual({ kind: held.kind, weightKg: held.weightKg, reps: held.reps }, { kind: 'repeat', weightKg: 80, reps: 8 })
  assert.match(held.reason, /rated it hard/)
  assert.equal(target('6-8', [{ effort: 'easy', ...perf([8, 80], [8, 80]) }]).kind, 'increase')
  assert.equal(target('6-8', [{ effort: 'good', ...perf([8, 80], [8, 80]) }]).kind, 'increase')
})

function withServices(run) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'setrai-progression-test-'))
  const db = openDatabase(path.join(directory, 'test.db'))
  try {
    const exercise = createExerciseService(db).createExercise({ name: 'Rated Press', equipment: ['barbell'], muscleGroup: 'chest', defaultReps: '6-8' })
    const program = createProgramService(db).createProgram({ name: 'Rated day', exercises: [{ exerciseId: exercise.id, sets: 2, reps: '6-8' }] })
    run({ db, exercise, program, sessions: createSessionService(db), profile: createProfileService(db) })
  } finally { db.close(); fs.rmSync(directory, { recursive: true, force: true }) }
}

function logged(sessions, program, exercise, reps, weight, efforts) {
  const session = sessions.startSession({ programId: program.id })
  for (let set = 1; set <= reps.length; set++) sessions.logSet(session.id, { exerciseId: exercise.id, setNumber: set, reps: reps[set - 1], weight })
  if (efforts) sessions.updateLiveState(session.id, { efforts })
  sessions.finishSession(session.id)
  return session
}

test('effort ratings are saved with the session and feed the next target', () => withServices(({ exercise, program, sessions }) => {
  const done = logged(sessions, program, exercise, [8, 8], 80, { [exercise.slug]: 'hard' })
  assert.deepEqual(sessions.getSession(done.id).runtime.efforts, { [exercise.slug]: 'hard' })
  assert.equal(sessions.startSession({ programId: program.id }).plannedExercises[0].progression.kind, 'repeat')
  assert.throws(() => sessions.updateLiveState(done.id, { efforts: { [exercise.slug]: 'easy' } }), /already finished/)
  const active = sessions.startSession({ programId: program.id })
  assert.throws(() => sessions.updateLiveState(active.id, { efforts: { [exercise.slug]: 'brutal' } }), /Invalid effort rating/)
  assert.throws(() => sessions.updateLiveState(active.id, { efforts: [] }), /Invalid effort ratings/)
  sessions.updateLiveState(active.id, { efforts: { [exercise.slug]: 'good' } })
  sessions.updateLiveState(active.id, { efforts: { [exercise.slug]: null } })
  assert.deepEqual(sessions.getSession(active.id).runtime.efforts, {})
}))

test('next targets list each exercise of a finished session', () => withServices(({ exercise, program, sessions }) => {
  const done = logged(sessions, program, exercise, [8, 8], 80)
  const [next] = sessions.nextTargets(done.id)
  assert.equal(next.exerciseSlug, exercise.slug)
  assert.equal(next.kind, 'increase')
  assert.equal(next.weightKg, 82.5)
  const active = sessions.startSession({ programId: program.id })
  assert.throws(() => sessions.nextTargets(active.id), /not finished/)
  assert.throws(() => sessions.nextTargets(999999), /not found/)
  assert.equal(sessions.exerciseTarget(exercise.slug, '6-8').kind, 'increase')
}))

test('turning progression off removes targets everywhere', () => withServices(({ exercise, program, sessions, profile }) => {
  assert.equal(profile.getProfile().progressionEnabled, true)
  const done = logged(sessions, program, exercise, [8, 8], 80)
  profile.updateProfile({ progressionEnabled: false })
  assert.equal(profile.getProfile().progressionEnabled, false)
  assert.equal(sessions.startSession({ programId: program.id }).plannedExercises[0].progression, null)
  assert.deepEqual(sessions.nextTargets(done.id), [])
  assert.equal(sessions.exerciseTarget(exercise.slug, '6-8'), null)
  assert.throws(() => profile.updateProfile({ progressionEnabled: 'yes' }), /progressionEnabled/)
  profile.updateProfile({ progressionEnabled: true })
  assert.equal(sessions.exerciseTarget(exercise.slug, '6-8').kind, 'increase')
}))
