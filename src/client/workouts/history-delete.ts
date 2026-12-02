import { readableApiError } from '../shared/api/errors.js'
import { deleteHistorySession } from './api.js'
import type { Session } from './types.js'

/** Removes a completed workout logged by mistake, after confirmation. */
export function historyDeleteAction(session: Session, onDeleted: (id: number) => void): HTMLElement {
  const wrapper = document.createElement('div')
  wrapper.className = 'history-delete'
  const actions = document.createElement('div')
  actions.className = 'workout-card-actions session-actions'
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'button button--secondary workout-card-action--delete'
  button.textContent = 'Delete workout'
  const status = document.createElement('p')
  status.className = 'history-duration-status'
  status.setAttribute('role', 'status')
  button.addEventListener('click', () => {
    if (!window.confirm(`Delete ${session.programName} from your history? Its logged sets are removed from statistics, records and recovery. This cannot be undone.`)) return
    button.disabled = true
    status.textContent = 'Deleting...'
    void deleteHistorySession(session.id)
      .then(() => { onDeleted(session.id) })
      .catch(error => { status.textContent = readableApiError(error); button.disabled = false })
  })
  actions.append(button)
  wrapper.append(actions, status)
  return wrapper
}
