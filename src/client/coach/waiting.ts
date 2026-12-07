import { createLiveWakeLock, type LiveWakeLock } from '../workouts/live-wake-lock.js'

type VisibilityEvents = Pick<Document, 'addEventListener' | 'removeEventListener'>

export interface PendingWakeLock {
  hold<T>(work: Promise<T>): Promise<T>
}

// Keeps the screen on while any coach request is pending. hold() has to run
// inside the tap that started the request: iOS only starts the fallback video
// from a user gesture.
export function createPendingWakeLock(
  make: () => LiveWakeLock = () => createLiveWakeLock(),
  events: VisibilityEvents | null = typeof document === 'undefined' ? null : document
): PendingWakeLock {
  let pending = 0
  let lock: LiveWakeLock | null = null
  const onVisibility = (): void => {
    if (!lock) return
    if (document.hidden) lock.suspend()
    else void lock.enable()
  }
  return {
    hold(work) {
      if (pending++ === 0) {
        lock = make()
        void lock.enable()
        events?.addEventListener('visibilitychange', onVisibility)
      }
      return work.finally(() => {
        if (--pending > 0 || !lock) return
        lock.disable()
        lock = null
        events?.removeEventListener('visibilitychange', onVisibility)
      })
    }
  }
}

let shared: PendingWakeLock | null = null
export function keepAwake<T>(work: Promise<T>): Promise<T> {
  shared ??= createPendingWakeLock()
  return shared.hold(work)
}

export function elapsedLabel(milliseconds: number): string {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

// A status line that moves while a long request runs: dots, the message and
// the time so far. Returns a function that clears it.
export function showWaiting(status: HTMLElement, message: string): () => void {
  const started = Date.now()
  const dots = document.createElement('span')
  dots.className = 'coach-dots'
  dots.setAttribute('aria-hidden', 'true')
  dots.append(...[0, 1, 2].map(() => document.createElement('span')))
  const text = document.createElement('span')
  text.textContent = message
  const time = document.createElement('span')
  time.className = 'coach-waiting__time'
  // Kept out of the live region, or a screen reader reads every second.
  time.setAttribute('aria-hidden', 'true')
  time.textContent = elapsedLabel(0)
  status.classList.add('coach-status--waiting')
  status.replaceChildren(dots, text, time)
  status.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
  const timer = window.setInterval(() => { time.textContent = elapsedLabel(Date.now() - started) }, 1000)
  return () => {
    window.clearInterval(timer)
    status.classList.remove('coach-status--waiting')
    status.replaceChildren()
  }
}
