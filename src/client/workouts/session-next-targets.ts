import type { WeightUnit } from '../profile/types.js'
import { formatWeightFromKg } from '../profile/weight-units.js'
import { listNextTargets } from './api.js'
import type { NextTarget } from './types.js'

export function increaseHeadline(count: number): string {
  return `${count} ${count === 1 ? 'lift increases' : 'lifts increase'} next session`
}

export function increases(targets: NextTarget[]): NextTarget[] {
  return targets.filter(target => target.kind === 'increase' && target.weightKg)
}

/** Fills in after the summary renders; stays empty when nothing goes up or progression is off. */
export function nextTargetsSection(sessionId: number, unit: WeightUnit, load = listNextTargets): HTMLElement {
  const section = document.createElement('section')
  section.className = 'session-next-targets'
  section.hidden = true
  void load(sessionId).then(targets => {
    const up = increases(targets)
    if (!up.length) return
    const title = document.createElement('h2')
    title.textContent = increaseHeadline(up.length)
    const list = document.createElement('ul')
    for (const target of up) {
      const item = document.createElement('li')
      const name = document.createElement('span')
      name.textContent = target.exerciseName
      const value = document.createElement('strong')
      value.textContent = formatWeightFromKg(target.weightKg!, unit)
      item.append(name, value)
      list.append(item)
    }
    section.append(title, list)
    section.hidden = false
  }).catch(() => { /* The summary stands on its own without this list. */ })
  return section
}
