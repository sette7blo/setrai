// The coach: questions, the weekly review, and workout drafts that are only
// stored on Save (instruction.md, Coach). Services are passed in; the coach
// writes only through them.
import { checkDraft, checkPictures } from './drafts.js'
import { buildBlocks, draftSeconds, hasFormat, programSeconds } from './formats.js'
import { ASK_PROMPT, DRAFT_PROMPT, REVIEW_PROMPT, REVISE_PROMPT } from './prompts.js'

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

// A change that talks about time or length may change how long a program is.
const LENGTH_WORDS = /\d+\s*(?:min|minutes?|rounds?|sets?|s\b|sec)|shorter|longer|quick|faster|length|duration|time/i
const LENGTH_DRIFT = 0.25

const MAX_DELETE = 8
const MAX_REVISE = 4

// A program the coach may revise: saved, not Quick Workout's.
function revisable(program) {
  return Boolean(program && !program.isTemporary)
}

// Delete and Apply fix buttons the answer offers, matched to saved programs by
// name. Anything that does not match a saved program is dropped.
export function chatActions(answer, programs) {
  if (!Array.isArray(answer?.actions)) return []
  const byName = new Map(programs.map((program) => [String(program.name).trim().toLowerCase(), program]))
  const find = (name) => (typeof name === 'string' ? byName.get(name.trim().toLowerCase()) : undefined)
  const actions = []
  const deleting = new Map()
  const revising = new Map()
  for (const action of answer.actions) {
    if (action?.type === 'delete' && Array.isArray(action.programs)) {
      for (const name of action.programs) {
        const program = find(name)
        if (program && deleting.size < MAX_DELETE) deleting.set(program.id, { id: program.id, name: program.name })
      }
    }
    if (action?.type === 'revise') {
      const program = find(action.program)
      const change = typeof action.change === 'string' ? action.change.trim().slice(0, 600) : ''
      if (revisable(program) && change && !revising.has(program.id) && revising.size < MAX_REVISE) {
        revising.set(program.id, { type: 'revise', program: { id: program.id, name: program.name }, change })
      }
    }
  }
  if (deleting.size) actions.push({ type: 'delete', programs: [...deleting.values()] })
  for (const [id, action] of revising) if (!deleting.has(id)) actions.push(action)
  return actions
}

export function createCoachService({ aiService, context, exerciseService, programService, quickWorkoutService, sessionService }) {
  const data = (value) => ({ role: 'user', content: `Training data (JSON):\n${JSON.stringify(value)}` })

  // A question, with the training context it needs; focus is the exercise,
  // finished workout or expanded program card the coach was opened from.
  async function ask({ messages, focus } = {}) {
    const turns = conversation(messages)
    const facts = { profile: context.profile(), recovery: context.recovery(), recentSessions: context.recentSessions(), week: context.week(), programs: context.programs() }
    if (focus?.kind === 'exercise' && Number.isInteger(focus.id)) facts.focusExercise = context.exerciseFocus(focus.id)
    if (focus?.kind === 'session' && Number.isInteger(focus.id)) facts.focusWorkout = context.sessionFocus(focus.id)
    if (focus?.kind === 'program' && Number.isInteger(focus.id)) {
      const program = context.program(focus.id)
      if (program) facts.focusProgram = program
    }
    const answer = await aiService.answerJson({ system: ASK_PROMPT, messages: [data(facts), ...turns] })
    const plan = chatPlan(answer)
    const actions = chatActions(answer, programService.listPrograms())
    return { reply: reply(answer), ...(plan ? { plan } : {}), ...(actions.length ? { actions } : {}) }
  }

  async function review() {
    const facts = { profile: context.profile(), recovery: context.recovery(), recentSessions: context.recentSessions(), week: context.week(), programs: context.programs() }
    const answer = await aiService.answerJson({ system: REVIEW_PROMPT, messages: [data(facts), { role: 'user', content: 'My weekly review, please.' }] })
    return { reply: reply(answer) }
  }

  // The changed version of one saved program, shown before anything is stored.
  async function revise(programId, change) {
    const current = programService.getProgram(programId)
    if (!revisable(current)) throw badRequest('This program cannot be changed by the coach; edit it in the program editor')
    const profile = context.profile()
    // A program is repeated for weeks: today's recovery is not an input to it.
    const facts = { profile, currentProgram: context.program(programId), library: context.library() }
    const answer = await aiService.answerJson({ system: REVISE_PROMPT, messages: [data(facts), { role: 'user', content: `Revise "${current.name}": ${change}` }] })
    const check = (value) => checkDraft(
      // A revision that leaves out the name or description keeps the current ones.
      { ...value, name: value?.name || current.name, description: value?.description || current.description },
      { library: exerciseService.listExercises(), owned: profile.equipment, scope: 'replace' }
    )
    let checked = check(answer)
    const minutesNow = Math.round(programSeconds(current) / 60)
    const minutesOf = (draft) => Math.round(draftSeconds(draft.exercises) / 60)
    // The model sometimes changes the length when nobody asked; it gets one
    // more try with both lengths, and its first draft stands if that fails.
    if (minutesNow > 0 && !LENGTH_WORDS.test(change) && Math.abs(minutesOf(checked) - minutesNow) / minutesNow > LENGTH_DRIFT) {
      try {
        const again = await aiService.answerJson({ system: REVISE_PROMPT, messages: [
          data(facts),
          { role: 'user', content: `Revise "${current.name}": ${change}` },
          { role: 'assistant', content: JSON.stringify(answer) },
          { role: 'user', content: `That draft takes about ${minutesOf(checked)} minutes; "${current.name}" takes about ${minutesNow} minutes now and I did not ask to change that. Give the whole revised program again at about ${minutesNow} minutes (for an EMOM, change the rounds).` }
        ] })
        checked = check(again)
      } catch { /* The first draft stands; the draft shows both lengths. */ }
    }
    return { draft: { ...checked, programId, before: current.exercises.map((entry) => entry.exerciseName), beforeMinutes: minutesNow, minutes: minutesOf(checked), durationMinutes: 45 } }
  }

  async function draft({ request, scope, durationMinutes, programId } = {}) {
    const ask = typeof request === 'string' ? request.trim().slice(0, 1000) : ''
    if (!ask) throw badRequest('Say what you want the workout for')
    if (scope === 'replace') {
      if (!Number.isInteger(programId)) throw badRequest('Choose the program to change')
      return revise(programId, ask)
    }
    const minutes = DURATIONS.has(durationMinutes) ? durationMinutes : 45
    const profile = context.profile()
    const facts = { profile, ...(scope === 'today' ? { recovery: context.recovery() } : {}), recentSessions: context.recentSessions(5), library: context.library() }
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
      const slugOf = (entry) => (entry.exerciseId !== undefined ? exerciseService.getExercise(entry.exerciseId).slug : created[entry.newIndex].slug)
      const blocks = plan.scope === 'today' ? [] : buildBlocks(plan.exercises, slugOf)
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
      if (plan.scope === 'replace') {
        const id = input?.programId
        if (!Number.isInteger(id) || !revisable(programService.getProgram(id))) throw badRequest('This program cannot be changed by the coach')
        const program = programService.updateProgram(id, {
          name: plan.name,
          description: plan.description,
          exercises: plan.exercises.map((entry) => ({ exerciseId: idOf(entry), sets: entry.sets, reps: entry.reps, restSeconds: entry.restSeconds, notes: entry.notes })),
          // Always written, so a program that drops its EMOM keeps no stale steps.
          blocks
        })
        return { scope: 'replace', program, exercises: created }
      }
      const program = programService.createProgram({
        name: plan.name,
        description: plan.description,
        tags: ['coach'],
        exercises: plan.exercises.map((entry) => ({ exerciseId: idOf(entry), sets: entry.sets, reps: entry.reps, restSeconds: entry.restSeconds, notes: entry.notes })),
        ...(hasFormat(plan.exercises) ? { blocks } : {})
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
