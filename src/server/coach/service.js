// The coach: questions, the weekly review, and workout drafts that are only
// stored on Save (instruction.md, Coach). Services are passed in; the coach
// writes only through them.
import { checkDraft, checkPictures } from './drafts.js'
import { ASK_PROMPT, DRAFT_PROMPT, REVIEW_PROMPT } from './prompts.js'

const MAX_TURNS = 12
const MAX_TURN = 2000
const DURATIONS = new Set([20, 30, 45, 60])

function badRequest(message) {
  return Object.assign(new Error(message), { statusCode: 400 })
}

function conversation(messages) {
  if (!Array.isArray(messages)) throw badRequest('Messages must be a list')
  const turns = messages
    .filter((item) => item && (item.role === 'user' || item.role === 'assistant') && typeof item.content === 'string' && item.content.trim())
    .slice(-MAX_TURNS)
    .map((item) => ({ role: item.role, content: item.content.trim().slice(0, MAX_TURN) }))
  if (!turns.length || turns.at(-1).role !== 'user') throw badRequest('Ask a question first')
  return turns
}

function reply(answer) {
  const text = typeof answer?.reply === 'string' ? answer.reply.trim() : ''
  if (!text) throw Object.assign(new Error('The coach answer could not be read'), { statusCode: 502 })
  return text.slice(0, 4000)
}

// A workout the conversation asked for, to draft on the user's tap.
export function chatPlan(answer) {
  const plan = answer?.plan
  const request = typeof plan?.request === 'string' ? plan.request.trim().slice(0, 1000) : ''
  if (!request) return null
  const minutes = Number(plan.durationMinutes)
  return {
    request,
    scope: plan.scope === 'today' ? 'today' : 'keep',
    durationMinutes: DURATIONS.has(minutes) ? minutes : 45
  }
}

export function createCoachService({ aiService, context, exerciseService, programService, quickWorkoutService, sessionService }) {
  const data = (value) => ({ role: 'user', content: `Training data (JSON):\n${JSON.stringify(value)}` })

  // A question, with the training context it needs; focus is the exercise or
  // finished workout the coach was opened from.
  async function ask({ messages, focus } = {}) {
    const turns = conversation(messages)
    const facts = { profile: context.profile(), recovery: context.recovery(), recentSessions: context.recentSessions(), week: context.week(), programs: context.programs() }
    if (focus?.kind === 'exercise' && Number.isInteger(focus.id)) facts.focusExercise = context.exerciseFocus(focus.id)
    if (focus?.kind === 'session' && Number.isInteger(focus.id)) facts.focusWorkout = context.sessionFocus(focus.id)
    const answer = await aiService.answerJson({ system: ASK_PROMPT, messages: [data(facts), ...turns] })
    const plan = chatPlan(answer)
    return plan ? { reply: reply(answer), plan } : { reply: reply(answer) }
  }

  async function review() {
    const facts = { profile: context.profile(), recovery: context.recovery(), recentSessions: context.recentSessions(), week: context.week(), programs: context.programs() }
    const answer = await aiService.answerJson({ system: REVIEW_PROMPT, messages: [data(facts), { role: 'user', content: 'My weekly review, please.' }] })
    return { reply: reply(answer) }
  }

  async function draft({ request, scope, durationMinutes } = {}) {
    const ask = typeof request === 'string' ? request.trim().slice(0, 1000) : ''
    if (!ask) throw badRequest('Say what you want the workout for')
    const minutes = DURATIONS.has(durationMinutes) ? durationMinutes : 45
    const profile = context.profile()
    const facts = { profile, recovery: context.recovery(), recentSessions: context.recentSessions(5), library: context.library() }
    const want = `${scope === 'today' ? 'A workout for today' : 'A workout to keep as a program'}, about ${minutes} minutes. ${ask}`
    const answer = await aiService.answerJson({ system: DRAFT_PROMPT, messages: [data(facts), { role: 'user', content: want }] })
    return { draft: { ...checkDraft(answer, { library: exerciseService.listExercises(), owned: profile.equipment, scope }), durationMinutes: minutes } }
  }

  // Creates the new exercises, then the program (or today's workout and its
  // session). If any step fails, the exercises created here are removed.
  function save({ draft: input, pictures } = {}) {
    const owned = context.profile().equipment
    if (input?.scope === 'today' && sessionService.listSessions().some((session) => !session.finishedAt)) {
      throw Object.assign(new Error('Finish or discard the workout in progress first'), { statusCode: 409 })
    }
    const plan = checkDraft(input, { library: exerciseService.listExercises(), owned, scope: input?.scope })
    const images = checkPictures(pictures, plan.newExercises.length)
    const created = []
    try {
      for (const [index, exercise] of plan.newExercises.entries()) {
        created.push(exerciseService.createExercise({ ...exercise, imageUrl: images.get(index) ?? '' }, { requireMovementType: true }))
      }
      const idOf = (entry) => (entry.exerciseId ?? created[entry.newIndex].id)
      if (plan.scope === 'today') {
        const minutes = DURATIONS.has(input?.durationMinutes) ? input.durationMinutes : 45
        const started = quickWorkoutService.start({
          workout: {
            name: plan.name,
            durationMinutes: minutes,
            exercises: plan.exercises.map((entry) => ({ exerciseId: idOf(entry), sets: entry.sets, reps: entry.reps, restSec: entry.restSeconds }))
          }
        })
        return { scope: 'today', program: started.program, session: started.session, exercises: created }
      }
      const program = programService.createProgram({
        name: plan.name,
        description: plan.description,
        tags: ['coach'],
        exercises: plan.exercises.map((entry) => ({ exerciseId: idOf(entry), sets: entry.sets, reps: entry.reps, restSeconds: entry.restSeconds, notes: entry.notes }))
      })
      return { scope: 'keep', program, exercises: created }
    } catch (error) {
      for (const exercise of created) {
        try { exerciseService.deleteExercise(exercise.id) } catch { /* Best effort. */ }
      }
      throw error
    }
  }

  return { ask, review, draft, save }
}
