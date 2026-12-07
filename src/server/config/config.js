
function parseBoolean(value, fallback = false) {
  if (value === undefined || value === '') {
    return fallback
  }

  return value.toLowerCase() === 'true'
}

function parsePort(value, fallback) {
  if (!value) {
    return fallback
  }

  const port = Number.parseInt(value, 10)

  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error('SETRAI_PORT must be a valid port number')
  }

  return port
}

// Whole seconds; anything else means the default.
function parseSeconds(value) {
  const seconds = Number(String(value ?? '').trim())
  return Number.isInteger(seconds) && seconds > 0 ? seconds : null
}

const EFFORTS = new Set(['low', 'medium', 'high'])
function parseEffort(value) {
  const effort = String(value ?? '').trim().toLowerCase()
  return EFFORTS.has(effort) ? effort : null
}

export function loadConfig() {
  const dataDir = process.env.SETRAI_DATA_DIR || './data'

  return {
    server: {
      host: process.env.SETRAI_HOST || '0.0.0.0',
      port: parsePort(process.env.SETRAI_PORT, 3000),
      dataDir,
      dbPath: process.env.SETRAI_DB_PATH || `${dataDir}/setrai.db`
    },

    auth: {
      enabled: parseBoolean(process.env.SETRAI_AUTH_ENABLED, false)
    },

    // Any OpenAI-compatible provider: a hosted one or a local Ollama.
    ai: {
      enabled: parseBoolean(process.env.AI_ENABLED, false),
      baseUrl: (process.env.AI_BASE_URL || '').trim(),
      apiKey: process.env.AI_API_KEY || '',
      textModel: (process.env.AI_TEXT_MODEL || '').trim(),
      imageModel: (process.env.AI_IMAGE_MODEL || '').trim(),
      timeoutSeconds: parseSeconds(process.env.AI_TIMEOUT_SECONDS),
      reasoningEffort: parseEffort(process.env.AI_REASONING_EFFORT)
    }
  }
}
