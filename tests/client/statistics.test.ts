import assert from 'node:assert/strict'
import test from 'node:test'

import { hasTrainingHistory, normalizeStatistics, normalizeTrainingRange, overviewItems, recordText, weeklyChartSeries, weeklyVolumeForRange } from '../../src/client/statistics/format.js'
import { bodyShareImageName, filterBodyShareEntries } from '../../src/client/statistics/body-share.js'
import type { BodyWeightEntry } from '../../src/client/profile/body-weight/types.js'
import { volumeShareImageName, volumeShareReport } from '../../src/client/statistics/volume-share-image.js'

test('normalizes Statistics API payload', () => {
  const stats = normalizeStatistics({ trainingFrequency: { totalSessions: 2, thisWeek: 1 }, totalVolume: 1250 })
  assert.equal(stats.trainingFrequency.totalSessions, 2)
  assert.equal(stats.trainingFrequency.thisWeek, 1)
  assert.equal(stats.totalVolume, 1250)
  assert.deepEqual(stats.weeklyVolume, [])
})

test('formats overview and empty state determination', () => {
  const stats = normalizeStatistics({ trainingFrequency: { totalSessions: 3, thisWeek: 2 }, totalVolume: 12450, trainingStreak: { currentStreakDays: 5, currentStreakWeeks: 4 } })
  assert.equal(hasTrainingHistory(stats), true)
  assert.deepEqual(overviewItems(stats, 'kg'), [
    { label: 'This week', value: '2 workouts' },
    { label: 'Training streak', value: '5 days' },
    { label: 'Total volume', value: '12,450 kg' }
  ])
  assert.equal(hasTrainingHistory(normalizeStatistics({})), false)
})

test('maps weekly chart series and PR display with units', () => {
  const series = weeklyChartSeries([{ weekStart: '2026-10-05', volume: 1000 }], 'lb')
  assert.equal(Math.round(series[0].value), 2205)
  assert.equal(series[0].text, '2,205 lb')
  assert.equal(recordText(100, 'kg'), '100 kg')
  assert.equal(recordText(100, 'lb'), '220.5 lb')
})

test('filters weekly volume by the selected calendar range', () => {
  const points = [
    { weekStart: '2025-01-06', volume: 100 },
    { weekStart: '2025-11-03', volume: 200 },
    { weekStart: '2026-01-05', volume: 300 },
    { weekStart: '2026-01-26', volume: 400 },
  ]
  const now = new Date('2026-01-28T12:00:00.000Z')
  assert.deepEqual(weeklyVolumeForRange(points, '4w', now).map(point => point.volume), [300, 400])
  assert.deepEqual(weeklyVolumeForRange(points, '3m', now).map(point => point.volume), [200, 300, 400])
  assert.deepEqual(weeklyVolumeForRange(points, '1y', now).map(point => point.volume), [200, 300, 400])
  assert.deepEqual(weeklyVolumeForRange(points, 'all', now).map(point => point.volume), [100, 200, 300, 400])
  assert.equal(normalizeTrainingRange('4w'), '4w')
  assert.equal(normalizeTrainingRange('unexpected'), 'all')
})

test('filters Body progress sharing ranges from the latest check-in', () => {
  const entry = (id: number, date: string, weightKg: number): BodyWeightEntry => ({
    id, date, weightKg, notes: '', createdAt: `${date}T12:00:00.000Z`, updatedAt: `${date}T12:00:00.000Z`,
  })
  const entries: BodyWeightEntry[] = [
    entry(1, '2025-01-01', 80),
    entry(2, '2025-11-01', 79),
    entry(3, '2026-01-04', 78),
    entry(4, '2026-01-31', 77),
  ]
  assert.deepEqual(filterBodyShareEntries(entries, '4w').map(entry => entry.id), [3, 4])
  assert.deepEqual(filterBodyShareEntries(entries, '3m').map(entry => entry.id), [2, 3, 4])
  assert.deepEqual(filterBodyShareEntries(entries, '1y').map(entry => entry.id), [2, 3, 4])
  assert.deepEqual(filterBodyShareEntries(entries, 'all').map(entry => entry.id), [1, 2, 3, 4])
  assert.equal(bodyShareImageName(), 'setrai-body-progress.png')
})

test('summarizes the selected weekly-volume report deterministically', () => {
  const report = volumeShareReport([
    { weekStart: '2026-01-19', volume: 300 },
    { weekStart: '2026-01-05', volume: 100 },
    { weekStart: '2026-01-12', volume: 200 },
  ])
  assert.deepEqual(report?.points.map(point => point.weekStart), ['2026-01-05', '2026-01-12', '2026-01-19'])
  assert.equal(report?.totalVolume, 600)
  assert.equal(report?.averageVolume, 200)
  assert.equal(report?.best.weekStart, '2026-01-19')
  assert.equal(volumeShareReport([]), null)
  assert.equal(volumeShareImageName(), 'setrai-weekly-volume.png')
})

test('a chart axis steps on round values with no repeated labels', async () => {
  const { chartAxis } = await import('../../src/client/statistics/format.js')
  const kg = chartAxis(79.9, 81.2)
  assert.deepEqual(kg.ticks, [79.5, 80, 80.5, 81, 81.5])
  assert.deepEqual(kg.ticks.map(kg.label), ['79.5', '80.0', '80.5', '81.0', '81.5'])
  const lb = chartAxis(176, 183)
  assert.deepEqual(lb.ticks.map(lb.label), ['176', '178', '180', '182', '184'])
  const flat = chartAxis(80, 80)
  assert.ok(flat.ticks.length >= 3)
  assert.equal(new Set(flat.ticks.map(flat.label)).size, flat.ticks.length)
  for (const [low, high] of [[60.2, 60.9], [95, 130], [150.4, 151.1]]) {
    const axis = chartAxis(low, high)
    assert.ok(axis.min <= low && axis.max >= high)
    assert.equal(new Set(axis.ticks.map(axis.label)).size, axis.ticks.length)
  }
})
