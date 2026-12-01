import type { WeightUnit } from '../profile/types.js'
import { kgToLb, lbToKg } from '../profile/weight-units.js'

const MAX_STEP_KG = 50

/**
 * The progression step for one exercise, edited in the profile unit and saved
 * in kg. Empty means the server's default for the exercise's equipment.
 */
export function loadStepControl(initialKg: number | null, unit: WeightUnit): { input: HTMLInputElement, value: () => number | null | 'invalid' } {
  const input = document.createElement('input')
  input.type = 'number'
  input.inputMode = 'decimal'
  input.min = '0'
  input.step = unit === 'lb' ? '0.5' : '0.25'
  input.placeholder = 'Equipment default'
  input.setAttribute('aria-label', `Load step in ${unit}`)
  if (initialKg && initialKg > 0) {
    const shown = unit === 'lb' ? Math.round(kgToLb(initialKg) * 2) / 2 : initialKg
    input.value = String(shown)
  }
  return {
    input,
    value: () => {
      const text = input.value.trim()
      if (!text) return null
      const number = Number(text)
      const kg = unit === 'lb' ? Math.round(lbToKg(number) * 1000) / 1000 : number
      return Number.isFinite(kg) && kg > 0 && kg <= MAX_STEP_KG ? kg : 'invalid'
    }
  }
}

export function loadStepHint(unit: WeightUnit): string {
  return unit === 'lb'
    ? 'How much the suggested load goes up. Empty uses the equipment default (5 lb, 10 lb for lower-body barbell lifts).'
    : 'How much the suggested load goes up. Empty uses the equipment default (2.5 kg barbell, 5 kg lower-body barbell, 2 kg dumbbells and kettlebells).'
}
