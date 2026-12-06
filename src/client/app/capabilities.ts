import { apiClient } from '../shared/api/client.js'
import type { Capabilities } from '../shared/api/types.js'

const DEFAULT_CAPABILITIES: Capabilities = {
  ai: false,
  aiImage: false
}

function readCapability(value: unknown): boolean {
  return value === true
}

export function parseCapabilities(input: unknown): Capabilities {
  if (!input || typeof input !== 'object') {
    return DEFAULT_CAPABILITIES
  }

  const record = input as Record<string, unknown>

  const ai = readCapability(record.ai)
  return {
    ai,
    aiImage: ai && readCapability(record.aiImage)
  }
}

let loaded: Capabilities = DEFAULT_CAPABILITIES

// What the server reported at startup; everything off until then.
export function currentCapabilities(): Capabilities {
  return loaded
}

export async function loadCapabilities(): Promise<Capabilities> {
  loaded = parseCapabilities(
    await apiClient.get<unknown>('/api/capabilities')
  )
  return loaded
}
