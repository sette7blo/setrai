import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createPictureMaker, guessPosition, picturePrompt, STYLE_GUIDE } from '../src/server/coach/pictures.js'
import { pictureInput } from '../src/server/coach/routes.js'

const referencesDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'server', 'coach', 'references')
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47])

function fakeAi(answer) {
  const calls = { answers: [], pictures: [] }
  return {
    calls,
    aiService: {
      imageReady: true,
      async answerJson(request) { calls.answers.push(request); return answer },
      async picture(request) { calls.pictures.push(request); return PNG }
    }
  }
}

test('the guess sorts library exercises by body position', () => {
  assert.equal(guessPosition('Crunches'), 'supine')
  assert.equal(guessPosition('Glute Bridge'), 'supine')
  assert.equal(guessPosition('Side Bridge'), 'prone')
  assert.equal(guessPosition('Plank'), 'prone')
  assert.equal(guessPosition('Pike Push-Up'), 'prone')
  assert.equal(guessPosition('Walking Lunge'), 'stride')
  assert.equal(guessPosition('Bulgarian Split Squat'), 'stride')
  assert.equal(guessPosition('Dumbbell Shrug'), 'standing')
  assert.equal(guessPosition('Wall Sit'), 'standing')
})

test('a picture follows the reference for the planned position and stores the bytes', async () => {
  const { aiService, calls } = fakeAi({ position: 'supine', pose: 'Lying on the back, knees bent, shoulders curled up.', view: 'side view' })
  const stored = []
  const maker = createPictureMaker({ aiService, referencesDir, storeImage: (data) => { stored.push(data); return { imageUrl: '/media/exercises/x.png' } } })
  const result = await maker.makePicture({ name: 'Reverse Crunch', equipment: ['bodyweight'], instructions: ['Lift the hips'] })
  assert.deepEqual(result, { imageUrl: '/media/exercises/x.png', position: 'supine' })
  assert.deepEqual(stored, [PNG])
  assert.equal(calls.pictures[0].aspectRatio, '4:3')
  assert.equal(calls.pictures[0].reference.mediaType, 'image/webp')
  assert.ok(calls.pictures[0].reference.data.length > 1000)
  assert.match(calls.pictures[0].prompt, /Pose: Lying on the back/)
  assert.equal(calls.pictures[0].prompt.includes('Reverse Crunch'), false)
  assert.ok(calls.pictures[0].prompt.includes(STYLE_GUIDE))
  assert.match(calls.answers[0].messages[0].content, /"name":"Reverse Crunch"/)
})

test('an unusable pose answer falls back to the guess', async () => {
  const { aiService, calls } = fakeAi({ position: 'upside down' })
  const maker = createPictureMaker({ aiService, referencesDir, storeImage: () => ({ imageUrl: '/media/exercises/y.png' }) })
  const result = await maker.makePicture({ name: 'Walking Lunge', equipment: ['dumbbells'] })
  assert.equal(result.position, 'stride')
  assert.match(calls.pictures[0].prompt, /with dumbbells/)
  assert.match(calls.pictures[0].prompt, /Camera: side view/)
})

test('a failed picture stores nothing', async () => {
  const stored = []
  const aiService = {
    imageReady: true,
    async answerJson() { return { position: 'standing', pose: 'x', view: 'front view' } },
    async picture() { throw Object.assign(new Error('The AI service answered 500'), { statusCode: 502 }) }
  }
  const maker = createPictureMaker({ aiService, referencesDir, storeImage: (data) => stored.push(data) })
  await assert.rejects(maker.makePicture({ name: 'Plank' }), { statusCode: 502 })
  assert.equal(stored.length, 0)
})

test('the prompt says bodyweight only when there is no equipment', () => {
  assert.match(picturePrompt({ name: 'Plank', equipment: ['bodyweight'] }, { pose: 'p', view: 'side view' }), /no equipment/)
})

test('picture input needs a name and trims what it keeps', () => {
  assert.throws(() => pictureInput({}), { statusCode: 400 })
  const input = pictureInput({ name: '  Calf Raise ', equipment: ['dumbbells', 3], instructions: 'not a list', extra: 'x' })
  assert.deepEqual(input, { name: 'Calf Raise', description: '', muscleGroup: '', equipment: ['dumbbells'], instructions: [] })
})

test('without an image model nothing is asked of the provider', async () => {
  let asked = 0
  const aiService = { imageReady: false, async answerJson() { asked++ }, async picture() { asked++ } }
  const maker = createPictureMaker({ aiService, referencesDir, storeImage: () => ({}) })
  await assert.rejects(maker.makePicture({ name: 'Plank' }), { statusCode: 503 })
  assert.equal(asked, 0)
})
