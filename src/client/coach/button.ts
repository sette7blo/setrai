import { MessageCircle } from 'lucide'
import { iconElement } from '../app/navigation.js'
import { nextTucked } from './fab-scroll.js'
import { pageFocus } from './page-focus.js'
import { openCoach } from './sheet.js'

export interface CoachButton {
  element: HTMLButtonElement
  // Called on every route change, with the workout in progress if any.
  update(path: string, activeSessionPath: string | null): void
}

// The floating Coach button. Hidden during a live workout; on phones it slides
// away while reading down a page and returns on scrolling up.
export function createCoachButton(): CoachButton {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'coach-fab'
  button.setAttribute('aria-label', 'Ask coach')
  button.append(iconElement(MessageCircle))
  let path = window.location.pathname
  button.addEventListener('click', () => {
    const { focus, label } = pageFocus(path)
    openCoach(focus, label)
  })

  const phone = window.matchMedia('(max-width: 719px)')
  // Clamped, so the bounce past either end on iOS does not count as a move.
  const scrollY = (): number => Math.max(0, Math.min(window.scrollY, document.documentElement.scrollHeight - window.innerHeight))
  let tucked = false
  let lastY = scrollY()
  let queued = false
  const setTucked = (value: boolean): void => {
    if (value === tucked) return
    tucked = value
    button.classList.toggle('coach-fab--tucked', tucked)
    button.tabIndex = tucked ? -1 : 0
  }
  document.addEventListener('scroll', () => {
    if (queued) return
    queued = true
    requestAnimationFrame(() => {
      queued = false
      const y = scrollY()
      setTucked(phone.matches && nextTucked(tucked, lastY, y))
      lastY = y
    })
  }, { passive: true })
  phone.addEventListener('change', () => { if (!phone.matches) setTucked(false) })

  return {
    element: button,
    update(next, activeSessionPath) {
      path = next
      button.hidden = Boolean(activeSessionPath && next === activeSessionPath)
      lastY = scrollY()
      setTucked(false)
    }
  }
}
