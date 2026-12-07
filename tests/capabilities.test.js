import assert from 'node:assert/strict'
import test from 'node:test'
import { loadConfig } from '../src/server/config/config.js'
import { getCapabilities } from '../src/server/config/capabilities.js'

const ai = (values) => ({ ai: { enabled: true, baseUrl: 'http://ai.test/v1', apiKey: 'secret-key', textModel: 'text', imageModel: '', ...values } })

test('capabilities expose only supported optional integrations', () => {
  const config = loadConfig()
  assert.deepEqual(Object.keys(config).sort(), ['ai', 'auth', 'server'])
  assert.deepEqual(Object.keys(getCapabilities(config)).sort(), ['ai', 'aiImage'])
})

test('ai needs AI_ENABLED, a base URL and a text model', () => {
  assert.deepEqual(getCapabilities(ai({})), { ai: true, aiImage: false })
  assert.deepEqual(getCapabilities(ai({ enabled: false })), { ai: false, aiImage: false })
  assert.deepEqual(getCapabilities(ai({ baseUrl: '' })), { ai: false, aiImage: false })
  assert.deepEqual(getCapabilities(ai({ textModel: '' })), { ai: false, aiImage: false })
})

test('aiImage also needs an image model, and no secret is exposed', () => {
  const capabilities = getCapabilities(ai({ imageModel: 'image' }))
  assert.deepEqual(capabilities, { ai: true, aiImage: true })
  assert.equal(JSON.stringify(capabilities).includes('secret'), false)
})

test('config reads the OpenAI-compatible AI settings', () => {
  const saved = { ...process.env }
  try {
    Object.assign(process.env, { AI_ENABLED: 'true', AI_BASE_URL: ' https://ai.test/v1 ', AI_API_KEY: 'k', AI_TEXT_MODEL: 't', AI_IMAGE_MODEL: 'i' })
    delete process.env.AI_TIMEOUT_SECONDS
    delete process.env.AI_REASONING_EFFORT
    assert.deepEqual(loadConfig().ai, { enabled: true, baseUrl: 'https://ai.test/v1', apiKey: 'k', textModel: 't', imageModel: 'i', timeoutSeconds: null, reasoningEffort: null })
    process.env.AI_TIMEOUT_SECONDS = ' 600 '
    assert.equal(loadConfig().ai.timeoutSeconds, 600)
    for (const bad of ['', '0', '-5', '1.5', 'soon']) {
      process.env.AI_TIMEOUT_SECONDS = bad
      assert.equal(loadConfig().ai.timeoutSeconds, null)
    }
    for (const [value, effort] of [[' Low ', 'low'], ['medium', 'medium'], ['high', 'high'], ['max', null], ['', null]]) {
      process.env.AI_REASONING_EFFORT = value
      assert.equal(loadConfig().ai.reasoningEffort, effort)
    }
  } finally {
    process.env = saved
  }
})
