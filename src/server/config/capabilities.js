// What the browser may show. Only flags, never settings or secrets.
// "ai" needs a provider and a text model; "aiImage" also an image model.
export function getCapabilities(config) {
  const ai = Boolean(config.ai.enabled && config.ai.baseUrl && config.ai.textModel)
  return {
    ai,
    aiImage: ai && Boolean(config.ai.imageModel)
  }
}
