// What the coach may tell the model about the user's training, gathered from
// the owning services (instruction.md 20). Each part is small and only sent
// when a task needs it.
import { programSeconds, structureLines } from './formats.js'

const RECENT_LIMIT = 8

function round(value, places = 1) {
  const factor = 10 ** places
  return Math.round(value * factor) / factor
}

const LB_PER_KG = 2.20462

// A logged weight in the user's unit, so the model never has to convert.
export function weightText(kg, unit = 'kg') {
  return unit === 'lb' ? `${round(kg * LB_PER_KG)} lb` : `${round(kg)} kg`
}

// One finished workout in a few lines: date, name, and each exercise's sets.
export function sessionSummary(session, unit = 'kg') {
  const byExercise = new Map()
  for (const set of session.sets ?? []) {
    if (set.done === false) continue
    const key = set.exerciseName || set.exerciseSlug
    if (!byExercise.has(key)) byExercise.set(key, [])
    const weight = set.weight ? `${weightText(set.weight, unit)} x ` : ''
    const amount = set.durationSec ? `${set.durationSec} s` : `${set.reps ?? 0}`
    byExercise.get(key).push(`${weight}${amount}`)
  }
  return {
    date: String(session.finishedAt ?? session.startedAt ?? '').slice(0, 10),
    name: session.programName || 'Workout',
    exercises: [...byExercise].map(([name, sets]) => `${name}: ${sets.join(', ')}`)
  }
}

const PROGRAM_LIMIT = 40

// A saved program as the plan it is: its exercises with sets, reps, rest and
// the muscles they work, and its EMOM sections and supersets when it has them.
export function programSummary(program, musclesOf = () => '') {
  const dose = (item) => {
    const reps = item.reps ? ` x ${item.reps}` : ''
    const rest = item.restSeconds ? `, rest ${item.restSeconds} s` : ''
    const muscles = musclesOf(item.exerciseId)
    return `${item.exerciseName}${muscles ? ` (${muscles})` : ''}: ${item.sets ?? 1}${reps}${rest}`
  }
  const structure = structureLines(program.blocks)
  return {
    name: program.name,
    ...(program.description ? { description: String(program.description).slice(0, 300) } : {}),
    ...(program.difficulty ? { difficulty: program.difficulty } : {}),
    ...(program.tags?.length ? { tags: program.tags } : {}),
    ...(structure.length ? { structure } : {}),
    minutes: Math.round(programSeconds(program) / 60),
    exercises: (program.exercises ?? []).map(dose)
  }
}

export function createTrainingContext({ profileService, recoveryService, sessionService, statisticsService, exerciseService, programService }) {
  function profile() {
    return {
      trainingGoal: profileService.getTrainingGoal(),
      equipment: profileService.getEquipment(),
      weightUnit: profileService.getWeightUnit()
    }
  }

  // Readiness and the muscles that still need time; ready ones are listed by name.
  function recovery() {
    const state = recoveryService.getRecovery()
    const tired = state.muscles.filter((item) => item.status !== 'ready')
    return {
      readinessPercent: state.readiness,
      stillRecovering: tired.map((item) => ({ muscle: item.muscle, recoveredPercent: Math.round(item.recovery * 100) })),
      ready: state.muscles.filter((item) => item.status === 'ready').map((item) => item.muscle)
    }
  }

  function recentSessions(limit = RECENT_LIMIT) {
    const unit = profileService.getWeightUnit()
    return sessionService.listCompletedSessions({ limit }).map((session) => sessionSummary(session, unit))
  }

  function week() {
    const statistics = statisticsService.getOverview()
    const streak = statisticsService.getTrainingStreak()
    const weeks = statistics.weeklyVolume ?? []
    return {
      sessionsThisWeek: statistics.trainingFrequency?.thisWeek ?? 0,
      totalSessions: statistics.trainingFrequency?.totalSessions ?? 0,
      weeklyVolumeKg: weeks.slice(-4).map((item) => ({ weekStart: item.weekStart, volumeKg: Math.round(item.volume) })),
      currentStreakDays: streak?.currentStreakDays ?? statistics.currentStreakDays,
      currentStreakWeeks: streak?.currentStreakWeeks ?? statistics.currentStreakWeeks
    }
  }

  // The library as the model needs it to pick exercises: ids and the fields
  // that decide fit.
  function library() {
    return exerciseService.listExercises().map((exercise) => ({
      id: exercise.id,
      name: exercise.name,
      primary: exercise.muscle_group,
      secondary: exercise.muscles,
      equipment: exercise.equipment,
      type: exercise.movement_type,
      difficulty: exercise.difficulty
    }))
  }

  function exerciseFocus(id) {
    const exercise = exerciseService.getExercise(id)
    if (!exercise) return null
    const progress = statisticsService.getExerciseProgress(exercise.slug)
    const unit = profileService.getWeightUnit()
    const setText = (set) => `${set.weight ? `${weightText(set.weight, unit)} x ` : ''}${set.durationSec ? `${set.durationSec} s` : set.reps ?? 0}`
    const best = progress?.best ?? {}
    return {
      exercise: { name: exercise.name, primary: exercise.muscle_group, secondary: exercise.muscles, equipment: exercise.equipment, defaultReps: exercise.default_reps },
      recentSessions: (progress?.sessions ?? []).slice(0, 6).map((row) => ({ date: String(row.finishedAt).slice(0, 10), sets: (row.sets ?? []).map(setText).join(', ') })),
      best: {
        heaviest: best.heaviestWeight?.value ? weightText(best.heaviestWeight.value, unit) : null,
        mostReps: best.mostReps?.value ?? null,
        estimatedOneRepMax: best.estimated1RM?.value ? weightText(best.estimated1RM.value, unit) : null
      },
      // Setrai's own next target (progression), to explain, never to replace.
      nextTarget: progress?.progression ?? null
    }
  }

  function sessionFocus(id) {
    const session = sessionService.getSession(id)
    if (!session || !session.finishedAt) return null
    return sessionSummary(session, profileService.getWeightUnit())
  }

  function programs() {
    const musclesOf = muscleLookup()
    return programService.listPrograms().slice(0, PROGRAM_LIMIT).map((program) => programSummary(program, musclesOf))
  }

  // "back; also biceps, forearms": the primary muscle, then the secondary ones.
  function muscleLookup() {
    const muscles = new Map(exerciseService.listExercises().map((exercise) => {
      const secondary = (exercise.muscles ?? []).filter((item) => item !== exercise.muscle_group)
      return [exercise.id, `${exercise.muscle_group}${secondary.length ? `; also ${secondary.join(', ')}` : ''}`]
    }))
    return (id) => muscles.get(id) ?? ''
  }

  function program(id) {
    const found = programService.getProgram(id)
    return found ? programSummary(found, muscleLookup()) : null
  }

  return { profile, recovery, recentSessions, week, programs, program, library, exerciseFocus, sessionFocus }
}
