import { progressionTarget } from './progression.js'

function clientError(message, statusCode) {
  const error = new Error(message)
  error.statusCode = statusCode
  return error
}

// Progression targets read from stored history, honouring the profile switch.
export function createProgressionQueries({ repository, exerciseService, profileService, getSession }) {
  // Captured into a planned exercise when a session starts.
  function plannedTarget(entry, exercise, history) {
    if (!profileService.isProgressionEnabled()) return null
    return progressionTarget({ prescribed: entry.reps, history, exercise, unit: profileService.getWeightUnit() })
  }

  // The target the next session would get for an exercise, from today's history.
  function exerciseTarget(exerciseSlug, prescribed) {
    if (!profileService.isProgressionEnabled()) return null
    const exercise = exerciseService.getExerciseBySlug(exerciseSlug)
    return progressionTarget({ prescribed, history: repository.recentPerformances(exerciseSlug, 2), exercise, unit: profileService.getWeightUnit() })
  }

  // After a finished session: what each of its exercises gets next time.
  function nextTargets(id) {
    const session = getSession(id)
    if (!session) throw clientError('Session not found', 404)
    if (!session.finishedAt) throw clientError('Session is not finished', 409)
    const seen = new Set()
    return (session.plannedExercises ?? []).flatMap((entry) => {
      if (!entry.exerciseSlug || seen.has(entry.exerciseSlug)) return []
      seen.add(entry.exerciseSlug)
      const target = exerciseTarget(entry.exerciseSlug, entry.reps)
      return target ? [{ exerciseSlug: entry.exerciseSlug, exerciseName: entry.exerciseName, ...target }] : []
    })
  }

  return { plannedTarget, exerciseTarget, nextTargets }
}
