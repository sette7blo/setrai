import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { openDatabase } from '../src/server/db/connection.js'
import { createExerciseService } from '../src/server/exercises/service.js'
import { createProgramService } from '../src/server/programs/service.js'
import { createSessionService } from '../src/server/sessions/service.js'

function createTestDatabase() {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'setrai-test-')
  )
  const db = openDatabase(
    path.join(directory, 'test.db')
  )

  return { db, directory }
}

function cleanupDatabase(db, directory) {
  db.close()
  fs.rmSync(directory, {
    recursive: true,
    force: true
  })
}

function minutesAfter(stamp, minutes) {
  const time = Date.parse(`${stamp.replace(' ', 'T')}Z`) + minutes * 60_000
  return new Date(time).toISOString().slice(0, 19).replace('T', ' ')
}

function createServices(db) {
  return {
    exercises: createExerciseService(db),
    programs: createProgramService(db),
    sessions: createSessionService(db)
  }
}

function seedProgram(services) {
  const bench = services.exercises.createExercise({
    name: 'Bench Press'
  })
  const squat = services.exercises.createExercise({
    name: 'Back Squat'
  })
  const program = services.programs.createProgram({
    name: 'Upper Body A',
    exercises: [
      {
        exerciseId: bench.id,
        position: 1
      },
      {
        exerciseId: squat.id,
        position: 2
      }
    ]
  })

  return { bench, squat, program }
}

test('starts a session from a valid program and preserves program name', () => {
  const { db, directory } = createTestDatabase()

  try {
    const services = createServices(db)
    const { program } = seedProgram(services)

    const session = services.sessions.startSession({
      programId: program.id
    })

    assert.equal(session.programId, program.id)
    assert.equal(session.programName, 'Upper Body A')
    assert.equal(session.finishedAt, null)
    assert.deepEqual(
      session.plannedExercises.map((exercise) => exercise.exerciseSlug),
      ['bench-press', 'back-squat']
    )
  } finally {
    cleanupDatabase(db, directory)
  }
})

test('new sessions reuse the last completed load unless the workout prescribes one', () => {
  const { db, directory } = createTestDatabase()

  try {
    const services = createServices(db)
    const { bench, program } = seedProgram(services)
    const first = services.sessions.startSession({ programId: program.id })
    services.sessions.logSet(first.id, {
      exerciseId: bench.id,
      setNumber: 1,
      reps: 8,
      weight: 72.5,
      done: true
    })
    services.sessions.finishSession(first.id)

    const repeated = services.sessions.startSession({ programId: program.id })
    assert.equal(
      repeated.plannedExercises.find(entry => entry.exerciseId === bench.id).targetWeight,
      72.5
    )

    const explicit = services.programs.createProgram({
      name: 'Prescribed load',
      exercises: [{ exerciseId: bench.id, targetWeight: 80 }]
    })
    const prescribed = services.sessions.startSession({ programId: explicit.id })
    assert.equal(prescribed.plannedExercises[0].targetWeight, 80)
  } finally {
    cleanupDatabase(db, directory)
  }
})

test('rejects a missing program when starting a session', () => {
  const { db, directory } = createTestDatabase()

  try {
    const { sessions } = createServices(db)

    assert.throws(
      () => sessions.startSession({ programId: 9999 }),
      /Program not found/
    )
  } finally {
    cleanupDatabase(db, directory)
  }
})

test('starts an ad-hoc session', () => {
  const { db, directory } = createTestDatabase()

  try {
    const { sessions } = createServices(db)
    const session = sessions.startSession({
      name: 'Quick Workout'
    })

    assert.equal(session.programId, null)
    assert.equal(session.programName, 'Quick Workout')
    assert.deepEqual(session.sets, [])
  } finally {
    cleanupDatabase(db, directory)
  }
})

test('logs a set and snapshots exercise identity', () => {
  const { db, directory } = createTestDatabase()

  try {
    const services = createServices(db)
    const { bench, program } = seedProgram(services)
    const session = services.sessions.startSession({
      programId: program.id
    })

    const loggedSet = services.sessions.logSet(
      session.id,
      {
        exerciseId: bench.id,
        setNumber: 1,
        reps: 8,
        weight: 100,
        done: true
      }
    )

    assert.equal(loggedSet.exerciseId, bench.id)
    assert.equal(loggedSet.exerciseSlug, 'bench-press')
    assert.equal(loggedSet.exerciseName, 'Bench Press')
    assert.equal(loggedSet.setNumber, 1)
    assert.equal(loggedSet.reps, 8)
    assert.equal(loggedSet.weight, 100)
    assert.equal(loggedSet.done, true)

    const loaded = services.sessions.getSession(session.id)
    assert.equal(loaded.sets.length, 1)
    assert.equal(loaded.sets[0].exerciseName, 'Bench Press')
  } finally {
    cleanupDatabase(db, directory)
  }
})

test('returns logged sets in deterministic order', () => {
  const { db, directory } = createTestDatabase()

  try {
    const services = createServices(db)
    const { bench } = seedProgram(services)
    const session = services.sessions.startSession({
      name: 'Quick Workout'
    })

    services.sessions.logSet(session.id, {
      exerciseId: bench.id,
      setNumber: 2,
      reps: 7,
      weight: 100
    })
    services.sessions.logSet(session.id, {
      exerciseId: bench.id,
      setNumber: 1,
      reps: 8,
      weight: 95
    })

    const loaded = services.sessions.getSession(session.id)

    assert.deepEqual(
      loaded.sets.map((set) => set.id),
      loaded.sets.map((set) => set.id).sort((a, b) => a - b)
    )
  } finally {
    cleanupDatabase(db, directory)
  }
})

test('updates reps, weight, completion state, and set number', () => {
  const { db, directory } = createTestDatabase()

  try {
    const services = createServices(db)
    const { bench } = seedProgram(services)
    const session = services.sessions.startSession({
      name: 'Quick Workout'
    })
    const loggedSet = services.sessions.logSet(session.id, {
      exerciseId: bench.id,
      setNumber: 1,
      reps: 8,
      weight: 100,
      done: true
    })

    const updated = services.sessions.updateSet(
      session.id,
      loggedSet.id,
      {
        setNumber: 2,
        reps: 9,
        weight: 102.5,
        done: false
      }
    )

    assert.equal(updated.setNumber, 2)
    assert.equal(updated.reps, 9)
    assert.equal(updated.weight, 102.5)
    assert.equal(updated.done, false)
  } finally {
    cleanupDatabase(db, directory)
  }
})

test('rejects updating a set through another session URL', () => {
  const { db, directory } = createTestDatabase()

  try {
    const services = createServices(db)
    const { bench } = seedProgram(services)
    const firstSession = services.sessions.startSession({
      name: 'First'
    })
    const secondSession = services.sessions.startSession({
      name: 'Second'
    })
    const loggedSet = services.sessions.logSet(
      firstSession.id,
      {
        exerciseId: bench.id,
        setNumber: 1,
        reps: 8
      }
    )

    assert.throws(
      () => services.sessions.updateSet(
        secondSession.id,
        loggedSet.id,
        { reps: 9 }
      ),
      /Session set not found/
    )
  } finally {
    cleanupDatabase(db, directory)
  }
})

test('deletes a set', () => {
  const { db, directory } = createTestDatabase()

  try {
    const services = createServices(db)
    const { bench } = seedProgram(services)
    const session = services.sessions.startSession({
      name: 'Quick Workout'
    })
    const loggedSet = services.sessions.logSet(session.id, {
      exerciseId: bench.id,
      setNumber: 1,
      reps: 8
    })

    assert.equal(
      services.sessions.deleteSet(session.id, loggedSet.id),
      true
    )
    assert.equal(
      services.sessions.getSession(session.id).sets.length,
      0
    )
  } finally {
    cleanupDatabase(db, directory)
  }
})

test('rejects deleting a set through another session URL', () => {
  const { db, directory } = createTestDatabase()

  try {
    const services = createServices(db)
    const { bench } = seedProgram(services)
    const firstSession = services.sessions.startSession({
      name: 'First'
    })
    const secondSession = services.sessions.startSession({
      name: 'Second'
    })
    const loggedSet = services.sessions.logSet(
      firstSession.id,
      {
        exerciseId: bench.id,
        setNumber: 1,
        reps: 8
      }
    )

    assert.throws(
      () => services.sessions.deleteSet(
        secondSession.id,
        loggedSet.id
      ),
      /Session set not found/
    )
  } finally {
    cleanupDatabase(db, directory)
  }
})

test('finishes a session and preserves logged sets', () => {
  const { db, directory } = createTestDatabase()

  try {
    const services = createServices(db)
    const { bench } = seedProgram(services)
    const session = services.sessions.startSession({
      name: 'Quick Workout'
    })
    services.sessions.logSet(session.id, {
      exerciseId: bench.id,
      setNumber: 1,
      reps: 8
    })

    const finished = services.sessions.finishSession(
      session.id,
      { notes: 'Felt strong' }
    )

    assert.ok(finished.finishedAt)
    assert.equal(finished.notes, 'Felt strong')
    assert.equal(finished.sets.length, 1)
  } finally {
    cleanupDatabase(db, directory)
  }
})

test('lists sessions with newest first', () => {
  const { db, directory } = createTestDatabase()

  try {
    const { sessions } = createServices(db)
    const first = sessions.startSession({ name: 'First' })
    const second = sessions.startSession({ name: 'Second' })

    const history = sessions.listSessions()

    assert.deepEqual(
      history.map((session) => session.id),
      [second.id, first.id]
    )
  } finally {
    cleanupDatabase(db, directory)
  }
})

test('preserves historical program and exercise identity after renames', () => {
  const { db, directory } = createTestDatabase()

  try {
    const services = createServices(db)
    const { bench, program } = seedProgram(services)
    const session = services.sessions.startSession({
      programId: program.id
    })

    services.sessions.logSet(session.id, {
      exerciseId: bench.id,
      setNumber: 1,
      reps: 8,
      weight: 100
    })

    services.programs.updateProgram(program.id, {
      name: 'Renamed Program'
    })
    services.exercises.updateExercise(bench.id, {
      name: 'Renamed Bench Press'
    })

    const loaded = services.sessions.getSession(session.id)

    assert.equal(loaded.programName, 'Upper Body A')
    assert.equal(loaded.sets[0].exerciseName, 'Bench Press')
    assert.equal(loaded.sets[0].exerciseSlug, 'bench-press')
  } finally {
    cleanupDatabase(db, directory)
  }
})

test('validates missing exercise and malformed set values', () => {
  const { db, directory } = createTestDatabase()

  try {
    const { sessions } = createServices(db)
    const session = sessions.startSession({
      name: 'Quick Workout'
    })

    assert.throws(
      () => sessions.logSet(session.id, {
        exerciseId: 999,
        setNumber: 1,
        reps: 8
      }),
      /Exercise not found/
    )

    assert.throws(
      () => sessions.logSet(session.id, {
        exerciseId: 1,
        setNumber: 0,
        reps: -1
      }),
      /Set number is invalid/
    )
  } finally {
    cleanupDatabase(db, directory)
  }
})

test('an explicit finish time corrects duration and must use the stored format', () => {
  const { db, directory } = createTestDatabase()

  try {
    const services = createServices(db)
    const session = services.sessions.startSession({ name: 'Left running' })
    services.sessions.finishSession(session.id)

    const correctedAt = minutesAfter(session.startedAt, 45)
    const corrected = services.sessions.finishSession(session.id, {
      finishedAt: correctedAt
    })
    assert.equal(corrected.finishedAt, correctedAt)

    for (const finishedAt of ['2026-10-11T10:15:00Z', 'yesterday', 42, '2026-13-45 99:99:99']) {
      assert.throws(
        () => services.sessions.finishSession(session.id, { finishedAt }),
        /Finish time is invalid/
      )
    }
  } finally {
    cleanupDatabase(db, directory)
  }
})

test('finishing an already finished session again keeps its finish time', () => {
  const { db, directory } = createTestDatabase()

  try {
    const services = createServices(db)
    const session = services.sessions.startSession({ name: 'Retry' })
    const finishedAt = minutesAfter(session.startedAt, 30)
    services.sessions.finishSession(session.id, { finishedAt, notes: 'Good' })

    const again = services.sessions.finishSession(session.id, {})
    assert.equal(again.finishedAt, finishedAt)
    assert.equal(again.notes, 'Good')

    const corrected = services.sessions.finishSession(session.id, {
      finishedAt: minutesAfter(session.startedAt, 50)
    })
    assert.equal(corrected.finishedAt, minutesAfter(session.startedAt, 50))
  } finally {
    cleanupDatabase(db, directory)
  }
})

test('a finish time before the start is rejected, equal is allowed', () => {
  const { db, directory } = createTestDatabase()

  try {
    const services = createServices(db)
    const session = services.sessions.startSession({ name: 'Backwards' })

    assert.throws(
      () => services.sessions.finishSession(session.id, { finishedAt: minutesAfter(session.startedAt, -1) }),
      (error) => error.statusCode === 400 && /before the session started/.test(error.message)
    )
    assert.throws(
      () => services.sessions.finishSession(session.id, { finishedAt: '2001-01-01 00:00:00' }),
      (error) => error.statusCode === 400
    )
    assert.equal(services.sessions.getSession(session.id).finishedAt, null)

    const same = services.sessions.finishSession(session.id, { finishedAt: session.startedAt })
    assert.equal(same.finishedAt, session.startedAt)
  } finally {
    cleanupDatabase(db, directory)
  }
})

test('finish notes must be text of at most 5000 characters', () => {
  const { db, directory } = createTestDatabase()

  try {
    const services = createServices(db)
    const session = services.sessions.startSession({ name: 'Notes' })

    for (const notes of [42, { text: 'x' }, ['x'], true, 'x'.repeat(5001)]) {
      assert.throws(
        () => services.sessions.finishSession(session.id, { notes }),
        (error) => error.statusCode === 400 && /Notes must be text/.test(error.message)
      )
    }
    assert.equal(services.sessions.getSession(session.id).finishedAt, null)

    const finished = services.sessions.finishSession(session.id, { notes: 'x'.repeat(5000) })
    assert.equal(finished.notes.length, 5000)
  } finally {
    cleanupDatabase(db, directory)
  }
})

test('rejects malformed session start input with 400', () => {
  const { db, directory } = createTestDatabase()

  try {
    const { sessions: sessionService } = createServices(db)
    const isBadRequest = (error) => error.statusCode === 400

    assert.throws(() => sessionService.startSession(null), isBadRequest)
    assert.throws(() => sessionService.startSession({ notes: { a: 1 } }), isBadRequest)
    assert.throws(() => sessionService.startSession({ name: ['x'] }), isBadRequest)
    assert.equal(sessionService.startSession({}).programName, 'Ad-hoc Session')
  } finally {
    cleanupDatabase(db, directory)
  }
})

test('session list query: date range, all sessions and sets in one call', () => {
  const { db, directory } = createTestDatabase()

  try {
    const services = createServices(db)
    const { sessions } = services
    const exercise = services.exercises.createExercise({ name: 'Bench Press', muscle_group: 'chest' })
    const program = services.programs.createProgram({ name: 'Plan', exercises: [{ exerciseId: exercise.id, sets: 3, reps: '5' }] })
    const first = sessions.startSession({ programId: program.id })
    sessions.logSet(first.id, { exerciseId: exercise.id, setNumber: 1, reps: 5, weight: 60 })
    sessions.finishSession(first.id, {})
    db.exec(`
      WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 69)
      INSERT INTO sessions (program_name, started_at, finished_at)
      SELECT 'Old', datetime('2025-01-01', '+' || i || ' days'), datetime('2025-01-01', '+' || i || ' days', '+1 hour') FROM n
    `)
    db.prepare("UPDATE sessions SET started_at = '2025-06-01 08:00:00', finished_at = '2025-06-01 09:00:00' WHERE id = ?").run(first.id)

    const plain = sessions.listSessions()
    assert.equal(plain.length, 50)
    assert.deepEqual(plain, sessions.listSessions({}))
    assert.ok(plain.every((session) => session.sets.length === 0))

    const all = sessions.listSessions({ includeSets: '1', limit: 'all' })
    assert.equal(all.length, 70)
    const withPlan = all.find((session) => session.id === first.id)
    assert.equal(withPlan.sets.length, 1)
    assert.equal(withPlan.plan, undefined)
    assert.equal(withPlan.plannedExercises[0].exerciseSlug, 'bench-press')
    assert.deepEqual(Object.keys(withPlan.plannedExercises[0].exercise).sort(), ['id', 'muscle_group', 'muscles', 'name', 'slug'])

    const january = sessions.listSessions({ from: '2025-01-01', to: '2025-01-31' })
    assert.equal(january.length, 30)
    assert.ok(january.every((session) => session.startedAt.startsWith('2025-01')))
    assert.equal(sessions.listSessions({ from: '2025-06-01', to: '2025-06-01', includeSets: '1' })[0].id, first.id)
    assert.equal(sessions.listSessions({ limit: '5' }).length, 5)

    for (const query of [{ from: '2025-13-01' }, { to: 'yesterday' }, { from: '2025-02-01', to: '2025-01-01' }, { limit: '0' }, { limit: '-1' }, { limit: 'many' }, { includeSets: 'yes' }]) {
      assert.throws(() => sessions.listSessions(query), (error) => error.statusCode === 400, JSON.stringify(query))
    }
  } finally {
    cleanupDatabase(db, directory)
  }
})

test('a started session carries last time\'s sets for each planned exercise', () => {
  const { db, directory } = createTestDatabase()

  try {
    const services = createServices(db)
    const { sessions } = services
    const bench = services.exercises.createExercise({ name: 'Bench Press', muscle_group: 'chest' })
    const row = services.exercises.createExercise({ name: 'Barbell Row', muscle_group: 'back' })
    const program = services.programs.createProgram({ name: 'Upper', exercises: [
      { exerciseId: bench.id, sets: 3, reps: '6-8' }, { exerciseId: row.id, sets: 3, reps: '8' }
    ] })
    const workout = (sets, finishedAt) => {
      const session = sessions.startSession({ programId: program.id })
      for (const [setNumber, reps, weight, done = true] of sets) sessions.logSet(session.id, { exerciseId: bench.id, setNumber, reps, weight, done })
      if (finishedAt) {
        sessions.finishSession(session.id, {})
        db.prepare("UPDATE sessions SET started_at = datetime(?, '-1 hour'), finished_at = ? WHERE id = ?").run(finishedAt, finishedAt, session.id)
      }
      return session
    }

    const first = workout([[1, 8, 75], [2, 8, 75]], null)
    assert.equal(first.plannedExercises[0].lastPerformance, null)
    sessions.finishSession(first.id, {})
    db.prepare("UPDATE sessions SET started_at = '2026-11-01 09:00:00', finished_at = '2026-11-01 10:00:00' WHERE id = ?").run(first.id)
    workout([[1, 8, 80], [2, 8, 80], [3, 7, 80], [4, 5, 90, false]], '2026-11-10 10:00:00')
    const unfinished = workout([[1, 3, 100]], null)
    sessions.discardSession(unfinished.id)
    workout([[1, 2, 120]], null)

    const next = sessions.startSession({ programId: program.id })
    const [benchPlan, rowPlan] = next.plannedExercises
    assert.deepEqual(benchPlan.lastPerformance, {
      finishedAt: '2026-11-10 10:00:00',
      effort: null,
      sets: [
        { setNumber: 1, reps: 8, weight: 80, durationSec: null },
        { setNumber: 2, reps: 8, weight: 80, durationSec: null },
        { setNumber: 3, reps: 7, weight: 80, durationSec: null }
      ]
    })
    assert.equal(rowPlan.lastPerformance, null)

    // Captured in the plan: later workouts do not change it.
    workout([[1, 10, 85]], '2026-11-20 10:00:00')
    assert.deepEqual(sessions.getSession(next.id).plannedExercises[0].lastPerformance, benchPlan.lastPerformance)
  } finally {
    cleanupDatabase(db, directory)
  }
})
