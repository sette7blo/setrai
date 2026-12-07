import assert from 'node:assert/strict'
import test from 'node:test'
import { createAiService } from '../src/server/ai/service.js'

const KEY = 'xai-abcdefghijklmnop'
const config = { enabled: true, baseUrl: 'https://ai.test/v1/', apiKey: KEY, textModel: 'text-1', imageModel: 'image-1' }
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])

function fakeFetch(handler) {
  const calls = []
  const fetch = async (url, init = {}) => {
    const call = { url, method: init.method, headers: init.headers ?? {}, body: init.body ? JSON.parse(init.body) : null }
    calls.push(call)
    return handler(call)
  }
  return { fetch, calls }
}
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

test('answerJson sends the system prompt and conversation and reads fenced JSON', async () => {
  const { fetch, calls } = fakeFetch(() => json({ choices: [{ message: { content: '```json\n{"answer":"ok"}\n```' } }] }))
  const ai = createAiService(config, { fetch })
  const answer = await ai.answerJson({ system: 'Be a coach.', messages: [{ role: 'user', content: 'Hi' }] })
  assert.deepEqual(answer, { answer: 'ok' })
  assert.equal(calls[0].url, 'https://ai.test/v1/chat/completions')
  assert.equal(calls[0].headers.authorization, `Bearer ${KEY}`)
  assert.deepEqual(calls[0].body.messages, [{ role: 'system', content: 'Be a coach.' }, { role: 'user', content: 'Hi' }])
  assert.equal(calls[0].body.model, 'text-1')
})

test('a picture from a prompt asks for base64 at 4:3', async () => {
  const { fetch, calls } = fakeFetch(() => json({ data: [{ b64_json: PNG.toString('base64') }] }))
  const picture = await createAiService(config, { fetch }).picture({ prompt: 'A plank' })
  assert.deepEqual(picture, PNG)
  assert.equal(calls[0].url, 'https://ai.test/v1/images/generations')
  assert.deepEqual(calls[0].body, { model: 'image-1', prompt: 'A plank', n: 1, response_format: 'b64_json', aspect_ratio: '4:3' })
})

test('a picture following a reference sends it as a JSON data URL to the edits endpoint', async () => {
  const { fetch, calls } = fakeFetch(() => json({ data: [{ b64_json: PNG.toString('base64') }] }))
  const reference = { data: Buffer.from('ref'), mediaType: 'image/webp' }
  await createAiService(config, { fetch }).picture({ prompt: 'A lunge', reference })
  assert.equal(calls[0].url, 'https://ai.test/v1/images/edits')
  assert.deepEqual(calls[0].body.image, { url: `data:image/webp;base64,${Buffer.from('ref').toString('base64')}`, type: 'image_url' })
  assert.equal(calls[0].body.aspect_ratio, '4:3')
})

test('a picture sent as a link is downloaded once', async () => {
  const { fetch, calls } = fakeFetch((call) => call.url.startsWith('https://cdn.test/')
    ? new Response(PNG)
    : json({ data: [{ url: 'https://cdn.test/p.png' }] }))
  assert.deepEqual(await createAiService(config, { fetch }).picture({ prompt: 'x' }), PNG)
  assert.equal(calls.length, 2)
})

test('not configured: 503 and no request', async () => {
  const { fetch, calls } = fakeFetch(() => json({}))
  const off = createAiService({ ...config, enabled: false }, { fetch })
  assert.equal(off.textReady, false)
  await assert.rejects(off.answerJson({ system: 's', messages: [] }), { statusCode: 503 })
  const noImage = createAiService({ ...config, imageModel: '' }, { fetch })
  assert.equal(noImage.imageReady, false)
  await assert.rejects(noImage.picture({ prompt: 'x' }), { statusCode: 503 })
  assert.equal(calls.length, 0)
})

test('provider errors are 502 and never contain the key', async () => {
  const { fetch } = fakeFetch(() => json({ error: { message: `bad key ${KEY}` } }, 400))
  await assert.rejects(createAiService(config, { fetch }).answerJson({ system: 's', messages: [] }), (error) => {
    assert.equal(error.statusCode, 502)
    assert.equal(error.message.includes(KEY), false)
    return true
  })
  const refused = fakeFetch(() => new Response('', { status: 401 }))
  await assert.rejects(createAiService(config, { fetch: refused.fetch }).picture({ prompt: 'x' }), /refused the API key/)
})

test('unreadable answers and missing pictures are 502', async () => {
  const text = fakeFetch(() => json({ choices: [{ message: { content: 'not json' } }] }))
  await assert.rejects(createAiService(config, { fetch: text.fetch }).answerJson({ system: 's', messages: [] }), { statusCode: 502 })
  const empty = fakeFetch(() => json({ data: [] }))
  await assert.rejects(createAiService(config, { fetch: empty.fetch }).picture({ prompt: 'x' }), /sent no picture/)
})

test('unreachable provider is 502', async () => {
  const fetch = async () => { throw new TypeError('fetch failed') }
  await assert.rejects(createAiService(config, { fetch }).answerJson({ system: 's', messages: [] }), /could not be reached/)
})

test('a provider call waits five minutes by default, AI_TIMEOUT_SECONDS when set, then answers 504', async () => {
  const { TIMEOUT_MS } = await import('../src/server/ai/client.js')
  assert.equal(TIMEOUT_MS, 300_000)
  const slow = async (url, init) => new Promise((_, reject) => {
    init.signal.addEventListener('abort', () => reject(init.signal.reason))
  })
  const ai = createAiService({ ...config, timeoutSeconds: 0.05 }, { fetch: slow })
  // AbortSignal.timeout does not keep the process alive on its own.
  const alive = setTimeout(() => {}, 5000)
  try {
    await assert.rejects(ai.answerJson({ system: 's', messages: [] }), (error) => error.statusCode === 504 && /did not answer in time/.test(error.message))
  } finally {
    clearTimeout(alive)
  }
})

test('a set reasoning effort goes with chat calls only; unset sends nothing', async () => {
  const { fetch, calls } = fakeFetch((call) => (call.url.endsWith('/chat/completions')
    ? json({ choices: [{ message: { content: '{"ok":true}' } }] })
    : json({ data: [{ b64_json: PNG.toString('base64') }] })))
  const tuned = createAiService({ ...config, reasoningEffort: 'low' }, { fetch })
  await tuned.answerJson({ system: 's', messages: [] })
  await tuned.picture({ prompt: 'A plank' })
  await createAiService(config, { fetch }).answerJson({ system: 's', messages: [] })
  assert.equal(calls[0].body.reasoning_effort, 'low')
  assert.equal('reasoning_effort' in calls[1].body, false)
  assert.equal('reasoning_effort' in calls[2].body, false)
})
