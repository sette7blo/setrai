import { readJsonBody, sendJson } from '../shared/http.js'

function badRequest(message) {
  return Object.assign(new Error(message), { statusCode: 400 })
}

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '')
const list = (value, max) => (Array.isArray(value) ? value.filter((item) => typeof item === 'string').slice(0, max).map((item) => item.trim().slice(0, 300)) : [])

// The exercise as the picture needs it; the editor may send one not saved yet.
export function pictureInput(body) {
  const name = text(body?.name, 120)
  if (!name) throw badRequest('Name the exercise first')
  return {
    name,
    description: text(body.description, 1000),
    muscleGroup: text(body.muscleGroup, 40),
    equipment: list(body.equipment, 12),
    instructions: list(body.instructions, 20)
  }
}

export function createCoachRoutes({ pictureMaker, coachService }) {
  async function handle(req, res, url) {
    if (req.method !== 'POST' || !url.pathname.startsWith('/api/coach/')) return false
    const action = url.pathname.slice('/api/coach/'.length)
    if (action === 'picture') {
      const exercise = pictureInput(await readJsonBody(req))
      sendJson(res, 201, await pictureMaker.makePicture(exercise))
      return true
    }
    if (action === 'ask') {
      sendJson(res, 200, await coachService.ask(await readJsonBody(req)))
      return true
    }
    if (action === 'review') {
      sendJson(res, 200, await coachService.review())
      return true
    }
    if (action === 'draft') {
      sendJson(res, 200, await coachService.draft(await readJsonBody(req)))
      return true
    }
    if (action === 'save') {
      sendJson(res, 201, coachService.save(await readJsonBody(req)))
      return true
    }
    return false
  }
  return { handle }
}
