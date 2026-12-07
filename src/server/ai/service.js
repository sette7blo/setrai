// The AI provider as Setrai's features use it (instruction.md, AI). It holds
// no prompts and touches no data: features decide what to send and validate
// what comes back. Every call fails with a clear error and changes nothing.
import { createAiClient } from './client.js'

function httpError(message, statusCode) {
  return Object.assign(new Error(message), { statusCode })
}

export function createAiService(config, { fetch } = {}) {
  const textReady = Boolean(config.enabled && config.baseUrl && config.textModel)
  const imageReady = textReady && Boolean(config.imageModel)
  const client = textReady ? createAiClient({ baseUrl: config.baseUrl, apiKey: config.apiKey, fetch, ...(config.timeoutSeconds ? { timeoutMs: config.timeoutSeconds * 1000 } : {}) }) : null

  function needText() {
    if (!textReady) throw httpError('AI is not set up: set AI_ENABLED, AI_BASE_URL and AI_TEXT_MODEL', 503)
  }
  function needImage() {
    if (!imageReady) throw httpError('Pictures need AI with AI_IMAGE_MODEL set', 503)
  }

  // One JSON object answered to a system prompt and the conversation.
  async function answerJson({ system, messages }) {
    needText()
    return client.chatJson({ model: config.textModel, messages: [{ role: 'system', content: system }, ...messages], reasoningEffort: config.reasoningEffort ?? null })
  }

  // A picture as bytes, from a prompt alone or following a reference picture.
  async function picture({ prompt, reference = null, aspectRatio = '4:3' }) {
    needImage()
    if (reference) return client.editImage({ model: config.imageModel, prompt, reference, aspectRatio })
    return client.generateImage({ model: config.imageModel, prompt, aspectRatio })
  }

  return { textReady, imageReady, answerJson, picture }
}
