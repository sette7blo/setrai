import assert from 'node:assert/strict'
import test from 'node:test'

import { activeTarget, lastTimeSet, lastTimeText, loadChangeText, progressionHint, targetInputs } from '../../src/client/workouts/live-progression.js'
import type { LastPerformance, Progression } from '../../src/client/workouts/types.js'

function last(sets: Array<[number, number | null, number?]>): LastPerformance {
  return { finishedAt: '2026-11-20 10:00:00', sets: sets.map(([reps, weight, durationSec], index) => ({ setNumber: index + 1, reps, weight, durationSec: durationSec ?? null })) }
}

function target(kind: Progression['kind'], weightKg: number | null, reps: number | null, durationSec: number | null = null): Progression {
  return { kind, weightKg, reps, durationSec, reason: 'Because.' }
}

test('matches the same set number, falling back to last time\'s final set', () => {
  const bench = last([[8, 80], [8, 80], [7, 80]])
  assert.equal(lastTimeSet(bench, 2)?.reps, 8)
  assert.equal(lastTimeSet(bench, 5)?.setNumber, 3)
  assert.equal(lastTimeSet(null, 1), null)
  assert.equal(lastTimeSet({ finishedAt: '', sets: [] }, 1), null)
})

test('formats last time per kind of set and unit', () => {
  assert.equal(lastTimeText({ setNumber: 1, reps: 8, weight: 80, durationSec: null }, 'kg'), 'Last time: 80 kg x 8')
  assert.equal(lastTimeText({ setNumber: 1, reps: 8, weight: 80, durationSec: null }, 'lb'), 'Last time: 176.4 lb x 8')
  assert.equal(lastTimeText({ setNumber: 1, reps: 12, weight: null, durationSec: null }, 'kg'), 'Last time: 12 reps')
  assert.equal(lastTimeText({ setNumber: 1, reps: 0, weight: null, durationSec: 45 }, 'kg'), 'Last time: 45 s')
})

test('hint text follows the server target kind', () => {
  assert.equal(progressionHint(target('increase', 82.5, 6), 'kg'), 'Try 82.5 kg')
  assert.equal(progressionHint(target('increase', 82.1, 6), 'lb'), 'Try 181 lb')
  assert.equal(progressionHint(target('repeat', 80, 8), 'kg'), 'Repeat 80 kg')
  assert.equal(progressionHint(target('stall', 72.5, 8), 'kg'), 'Drop to 72.5 kg')
  assert.equal(progressionHint(target('build-reps', null, 11), 'kg'), 'Aim for 11 reps')
  assert.equal(progressionHint(target('build-time', null, null, 35), 'kg'), 'Aim for 35 s')
  assert.equal(progressionHint(target('first-time', null, 8), 'kg'), null)
  assert.equal(progressionHint(null, 'kg'), null)
  assert.equal(activeTarget(undefined), null)
})

test('chip shows the load change from last time\'s working load', () => {
  assert.equal(loadChangeText(target('increase', 82.5, 6), last([[8, 80], [8, 80]]), 'kg'), '+2.5 kg')
  assert.equal(loadChangeText(target('stall', 72.5, 8), last([[6, 80]]), 'kg'), '-7.5 kg')
  assert.equal(loadChangeText(target('increase', 61.3, 10), last([[10, 60]]), 'kg'), '+1.3 kg')
  assert.equal(loadChangeText(target('repeat', 80, 8), last([[7, 80]]), 'kg'), null)
  assert.equal(loadChangeText(target('build-reps', null, 11), last([[10, null]]), 'kg'), null)
})

test('first set inputs come from the target', () => {
  assert.deepEqual(targetInputs(target('increase', 82.5, 6), 'kg'), { reps: '6', weight: '82.5' })
  assert.deepEqual(targetInputs(target('build-reps', null, 11), 'kg'), { reps: '11', weight: '' })
  assert.deepEqual(targetInputs(target('build-time', null, null, 35), 'kg'), { reps: '35', weight: '' })
})

test('summary lists only increases, with a counted headline', async () => {
  const { increases, increaseHeadline } = await import('../../src/client/workouts/session-next-targets.js')
  const base = { reps: 8, durationSec: null, reason: '' }
  const list = increases([
    { ...base, kind: 'increase', weightKg: 82.5, exerciseSlug: 'bench', exerciseName: 'Bench' },
    { ...base, kind: 'repeat', weightKg: 60, exerciseSlug: 'row', exerciseName: 'Row' },
    { ...base, kind: 'build-reps', weightKg: null, exerciseSlug: 'dip', exerciseName: 'Dip' },
  ])
  assert.deepEqual(list.map(item => item.exerciseSlug), ['bench'])
  assert.equal(increaseHeadline(1), '1 lift increases next session')
  assert.equal(increaseHeadline(3), '3 lifts increase next session')
})

test('next targets are read from the finished session', async () => {
  const { listNextTargets } = await import('../../src/client/workouts/api.js')
  const { ApiClient } = await import('../../src/client/shared/api/client.js')
  const originalFetch = globalThis.fetch
  const urls: string[] = []
  try {
    globalThis.fetch = async (url) => { urls.push(String(url)); return new Response(JSON.stringify({ targets: [] }), { status: 200 }) }
    assert.deepEqual(await listNextTargets(7, new ApiClient()), [])
    assert.equal(urls[0], '/api/sessions/7/next-targets')
  } finally { globalThis.fetch = originalFetch }
})
