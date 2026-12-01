function mapSessionRow(row, sets = []) {
  if (!row) {
    return null
  }

  return {
    id: row.id,
    programId: row.program_id,
    programName: row.program_name ?? '',
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    notes: row.notes,
    sets,
    plan: row.plan_json ? JSON.parse(row.plan_json) : null,
    runtime: JSON.parse(row.runtime_json || '{}')
  }
}

function mapSetRow(row) {
  if (!row) {
    return null
  }

  return {
    id: row.id,
    sessionId: row.session_id,
    exerciseId: row.exercise_id,
    exerciseSlug: row.exercise_slug,
    exerciseName: row.exercise_name,
    setNumber: row.set_number,
    reps: row.reps,
    weight: row.weight,
    done: Boolean(row.done),
    loggedAt: row.logged_at,
    ...JSON.parse(row.context_json || '{}')
  }
}

function readSets(db, sessionId) {
  return db
    .prepare(`
      SELECT *
      FROM session_sets
      WHERE session_id = ?
      ORDER BY logged_at ASC, id ASC
    `)
    .all(sessionId)
    .map(mapSetRow)
}

function getSessionRow(db, id) {
  return db
    .prepare(`
      SELECT *
      FROM sessions
      WHERE id = ?
    `)
    .get(id)
}

function mapSession(db, row) {
  return mapSessionRow(
    row,
    row ? readSets(db, row.id) : []
  )
}

export function createSessionRepository(db) {
  function create(input) {
    const result = db
      .prepare(`
        INSERT INTO sessions (
          program_id,
          program_name,
          notes, plan_json
        )
        VALUES (?, ?, ?, ?)
      `)
      .run(
        input.programId ?? null,
        input.programName ?? input.name ?? '',
        input.notes ?? '',
        input.plan ? JSON.stringify(input.plan) : null
      )

    return getById(Number(result.lastInsertRowid))
  }

  function getById(id) {
    return mapSession(db, getSessionRow(db, id))
  }

  function list({ limit = 50 } = {}) {
    return db
      .prepare(`
        SELECT *
        FROM sessions
        ORDER BY started_at DESC, id DESC
        LIMIT ?
      `)
      .all(limit)
      .map((row) => mapSessionRow(row))
  }

  function finish(id, input = {}) {
    const result = db
      .prepare(`
        UPDATE sessions
        SET
          finished_at = COALESCE(?, finished_at, datetime('now')),
          notes = COALESCE(?, notes)
        WHERE id = ?
      `)
      .run(
        input.finishedAt ?? null,
        input.notes ?? null,
        id
      )

    return result.changes === 0 ? null : getById(id)
  }

  function insertSet(sessionId, input) {
    const result = db
      .prepare(`
        INSERT INTO session_sets (
          session_id,
          exercise_id,
          exercise_slug,
          exercise_name,
          set_number,
          reps,
          weight,
          done, context_json
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        sessionId,
        input.exerciseId,
        input.exerciseSlug,
        input.exerciseName,
        input.setNumber,
        input.reps,
        input.weight,
        input.done ? 1 : 0,
        JSON.stringify(input.context ?? {})
      )

    return getSet(
      sessionId,
      Number(result.lastInsertRowid)
    )
  }

  function getSet(sessionId, setId) {
    return mapSetRow(
      db
        .prepare(`
          SELECT *
          FROM session_sets
          WHERE id = ? AND session_id = ?
        `)
        .get(setId, sessionId)
    )
  }

  function updateSet(sessionId, setId, input) {
    const updates = []
    const parameters = []
    if ('durationSec' in input) {
      const current = getSet(sessionId, setId)
      if (!current) return null
      const context = {}
      for (const key of ['durationSec', 'blockIndex', 'roundIndex', 'intervalIndex', 'stepIndex']) {
        if (current[key] !== undefined) context[key] = current[key]
      }
      context.durationSec = input.durationSec
      updates.push('context_json = ?')
      parameters.push(JSON.stringify(context))
    }

    const fields = {
      setNumber: 'set_number',
      reps: 'reps',
      weight: 'weight',
      done: 'done'
    }

    for (const [inputKey, column] of Object.entries(fields)) {
      if (!(inputKey in input)) {
        continue
      }

      updates.push(`${column} = ?`)
      parameters.push(
        inputKey === 'done'
          ? input[inputKey] ? 1 : 0
          : input[inputKey]
      )
    }

    if (updates.length === 0) {
      return getSet(sessionId, setId)
    }

    parameters.push(setId, sessionId)

    const result = db
      .prepare(`
        UPDATE session_sets
        SET ${updates.join(', ')}
        WHERE id = ? AND session_id = ?
      `)
      .run(...parameters)

    return result.changes === 0
      ? null
      : getSet(sessionId, setId)
  }

  function deleteSet(sessionId, setId) {
    const result = db
      .prepare(`
        DELETE FROM session_sets
        WHERE id = ? AND session_id = ?
      `)
      .run(setId, sessionId)

    return result.changes > 0
  }

  // Sessions with their sets in two queries. Same order and shape as
  // list() followed by getById() per session (withSets: false skips the sets).
  function listWithSets({ finishedOnly = false, finishedAfter = null, startedFrom = null, startedBefore = null, limit = null, withSets = true } = {}) {
    const where = []
    const parameters = []
    if (finishedOnly) where.push('finished_at IS NOT NULL')
    if (finishedAfter) { where.push('finished_at >= ?'); parameters.push(finishedAfter) }
    if (startedFrom) { where.push('started_at >= ?'); parameters.push(startedFrom) }
    if (startedBefore) { where.push('started_at < ?'); parameters.push(startedBefore) }
    if (limit !== null) parameters.push(limit)
    const rows = db.prepare(`
      SELECT *
      FROM sessions
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY started_at DESC, id DESC
      ${limit !== null ? 'LIMIT ?' : ''}
    `).all(...parameters)
    if (!rows.length || !withSets) return rows.map((row) => mapSessionRow(row))

    const setsBySession = new Map(rows.map((row) => [row.id, []]))
    const setRows = db.prepare(`
      SELECT *
      FROM session_sets
      WHERE session_id IN (SELECT value FROM json_each(?))
      ORDER BY logged_at ASC, id ASC
    `).all(JSON.stringify(rows.map((row) => row.id)))
    for (const row of setRows) setsBySession.get(row.session_id).push(mapSetRow(row))
    return rows.map((row) => mapSessionRow(row, setsBySession.get(row.id)))
  }

  function listSets(sessionId) {
    return readSets(db, sessionId)
  }

  // Done sets of an exercise from its most recent finished sessions that have
  // any, newest first; each entry is shaped like lastPerformance.
  function recentPerformances(exerciseSlug, limit = 2) {
    const rows = db.prepare(`
      WITH recent AS (
        SELECT DISTINCT sessions.id, sessions.finished_at, sessions.runtime_json
        FROM sessions
        JOIN session_sets AS done_sets ON done_sets.session_id = sessions.id
        WHERE done_sets.exercise_slug = ?
          AND done_sets.done = 1
          AND sessions.finished_at IS NOT NULL
        ORDER BY sessions.finished_at DESC, sessions.id DESC
        LIMIT ?
      )
      SELECT session_sets.*, recent.finished_at AS session_finished_at, recent.runtime_json AS session_runtime_json
      FROM session_sets
      JOIN recent ON recent.id = session_sets.session_id
      WHERE session_sets.exercise_slug = ?
        AND session_sets.done = 1
      ORDER BY recent.finished_at DESC, recent.id DESC,
        session_sets.set_number ASC, session_sets.logged_at ASC, session_sets.id ASC
    `).all(exerciseSlug, limit, exerciseSlug)
    const bySession = new Map()
    for (const row of rows) {
      if (!bySession.has(row.session_id)) {
        let effort = null
        try { effort = JSON.parse(row.session_runtime_json || '{}').efforts?.[exerciseSlug] ?? null } catch { effort = null }
        bySession.set(row.session_id, { finishedAt: row.session_finished_at, effort, sets: [] })
      }
      const set = mapSetRow(row)
      bySession.get(row.session_id).sets.push({ setNumber: set.setNumber, reps: set.reps, weight: set.weight, durationSec: set.durationSec ?? null })
    }
    return [...bySession.values()]
  }

  function lastPerformance(exerciseSlug) {
    return recentPerformances(exerciseSlug, 1)[0] ?? null
  }

  // Every done set of an exercise across finished sessions, in one query.
  function listFinishedExerciseSets(exerciseSlug) {
    return db.prepare(`
      SELECT session_sets.*, sessions.finished_at AS session_finished_at
      FROM session_sets
      JOIN sessions ON sessions.id = session_sets.session_id
      WHERE session_sets.exercise_slug = ?
        AND session_sets.done = 1
        AND sessions.finished_at IS NOT NULL
      ORDER BY sessions.finished_at DESC, sessions.id DESC, session_sets.set_number ASC, session_sets.id ASC
    `).all(exerciseSlug).map((row) => ({ ...mapSetRow(row), sessionFinishedAt: row.session_finished_at }))
  }

  function listUnfinishedPlans() {
    return db.prepare('SELECT plan_json FROM sessions WHERE finished_at IS NULL AND plan_json IS NOT NULL').all().map((row) => row.plan_json)
  }

  function latestCompletedSet(exerciseSlug) {
    return mapSetRow(db.prepare(`
      SELECT session_sets.*
      FROM session_sets
      JOIN sessions ON sessions.id = session_sets.session_id
      WHERE session_sets.exercise_slug = ?
        AND session_sets.done = 1
        AND session_sets.weight IS NOT NULL
        AND sessions.finished_at IS NOT NULL
      ORDER BY sessions.finished_at DESC, session_sets.logged_at DESC, session_sets.id DESC
      LIMIT 1
    `).get(exerciseSlug))
  }

  function saveRuntime(id, runtime) {
    db.prepare('UPDATE sessions SET runtime_json = ? WHERE id = ?').run(JSON.stringify(runtime), id)
    return getById(id)
  }

  function remove(id) {
    return db.prepare('DELETE FROM sessions WHERE id = ?').run(id).changes > 0
  }

  return {
    create,
    getById,
    listWithSets,
    lastPerformance,
    recentPerformances,
    listUnfinishedPlans,
    listFinishedExerciseSets,
    list,
    finish,
    insertSet,
    getSet,
    updateSet,
    deleteSet,
    listSets,
    latestCompletedSet,
    saveRuntime,
    remove
  }
}
