import NoSleep from 'nosleep.js'

export interface NoSleepController {
  readonly isEnabled: boolean
  readonly noSleepVideo?: HTMLVideoElement
  enable(): Promise<unknown>
  disable(): void
}

const NoSleepClass = NoSleep as unknown as new () => NoSleepController

export interface LiveWakeLock {
  enable(): Promise<void>
  // Lets the screen sleep while the page is hidden; enable() takes it again.
  suspend(): void
  disable(): void
}

export function createLiveWakeLock(
  createController: () => NoSleepController = () => new NoSleepClass()
): LiveWakeLock {
  let controller = createController()
  let disposed = false
  let pending: Promise<void> | null = null

  // iOS lists a paused video with sound on the lock screen as "No Sleep", so
  // the fallback video is unloaded, not just paused, and a fresh controller
  // is made for the next enable().
  function release(replace: boolean) {
    controller.disable()
    const video = controller.noSleepVideo
    if (!video) return
    video.replaceChildren()
    video.removeAttribute('src')
    video.load()
    if (replace) controller = createController()
  }

  return {
    enable() {
      if (disposed || document.hidden || controller.isEnabled) return Promise.resolve()
      if (pending) return pending
      pending = controller.enable()
        .then(() => undefined)
        .catch(() => undefined)
        .finally(() => { pending = null })
      return pending
    },
    suspend() {
      if (disposed) return
      release(true)
    },
    disable() {
      if (disposed) return
      disposed = true
      release(false)
    }
  }
}
