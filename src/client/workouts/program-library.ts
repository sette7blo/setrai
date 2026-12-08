import { pageEmpty } from '../shared/page-states.js'
import { getProfile } from '../profile/api.js'
import { listExercises } from '../exercises/api.js'
import type { Exercise } from '../exercises/types.js'
import { listPrograms, startProgramSession, duplicateProgram, deleteProgram } from './api.js'
import { createProgramCard, type ProgramCardActions } from './program-card.js'
import { programToolbar, programFilterChips, programFilterSheet } from './program-browser.js'
import { emptyProgramFilters, matchesProgram, programTaxonomy } from './program-taxonomy.js'
import { openProgramBuilder } from './program-builder.js'
import type { Program } from './types.js'

function enrich(programs: Program[], exercises: Exercise[]): Program[] {
  return programs.map(program => ({ ...program, exercises: program.exercises.map(entry => ({
    ...entry, exercise: entry.exercise ?? exercises.find(item => item.id === entry.exerciseId || item.slug === entry.exerciseSlug)
  })) }))
}

export async function renderProgramLibrary(page: HTMLElement, onLoaded: () => void = () => {}): Promise<void> {
  const status = document.createElement('p')
  status.className = 'workout-browser-status'
  status.setAttribute('role', 'status')
  page.append(status)
  const params = new URLSearchParams(window.location.search)
  const filters = emptyProgramFilters()
  for (const key of Object.keys(filters) as (keyof typeof filters)[]) filters[key] = params.get(key) ?? ''
  const [saved, initialExercises, profile] = await Promise.all([
    listPrograms(), listExercises(), getProfile().catch(() => ({ equipment: [] as string[] }))
  ])
  onLoaded()
  let exercises = initialExercises
  let programs = enrich(saved, exercises)
  const chips = document.createElement('div')
  const results = document.createElement('div')
  results.className = 'program-list'
  const syncUrl = (): void => {
    // A late render after navigating away must not rewrite the new page's URL.
    if (window.location.pathname !== '/library/programs') return
    const query = new URLSearchParams()
    for (const [key, value] of Object.entries(filters)) if (value) query.set(key, value)
    const next = `/library/programs${query.size ? `?${query}` : ''}`
    if (next !== `${window.location.pathname}${window.location.search}`) window.history.replaceState({}, '', next)
  }
  const reload = async (): Promise<void> => {
    const [nextPrograms, nextExercises] = await Promise.all([listPrograms(), listExercises()])
    exercises = nextExercises
    programs = enrich(nextPrograms, exercises)
    renderResults()
  }
  const actions: ProgramCardActions = {
    start: async program => {
      if (!program.exercises.length) throw new Error('Add exercises before starting this workout.')
      const session = await startProgramSession(program.id)
      window.location.href = `/sessions/${session.id}`
    },
    edit: program => openProgramBuilder(exercises, program, reload),
    duplicate: async program => { await duplicateProgram(program.id); await reload(); status.textContent = 'Workout duplicated.' },
    remove: async program => {
      if (!window.confirm(`Delete ${program.name}? Your workout history is kept.`)) return
      await deleteProgram(program.id)
      await reload()
      status.textContent = 'Workout deleted.'
    }
  }
  // Route transitions build this page off-screen before swapping it in, so
  // results must render while it is still detached.
  const renderResults = (): number => {
    const matches = programs.filter(program => matchesProgram(program, filters, profile.equipment))
    syncUrl()
    chips.replaceChildren(programFilterChips(filters, renderResults))
    const open = new Map(Array.from(results.querySelectorAll<HTMLDetailsElement>('.workout-card[open]'), card => [card.dataset.programKey, card.dataset.openedAt]))
    results.replaceChildren()
    for (const program of matches) {
      const card = createProgramCard(program, actions)
      card.dataset.programKey = `local:${program.id}`
      const openedAt = open.get(card.dataset.programKey)
      if (openedAt) card.dataset.openedAt = openedAt
      ;(card as HTMLDetailsElement).open = open.has(card.dataset.programKey)
      results.append(card)
    }
    if (!matches.length) {
      results.append(pageEmpty({
        title: programs.length ? 'No workouts match.' : 'No workouts yet.',
        description: programs.length ? 'Clear a filter or try another search.' : 'Create one with +.',
        compact: true,
        className: 'workout-browser-empty'
      }))
    }
    const count = Object.entries(filters).filter(([key, value]) => key !== 'search' && value).length
    toolbar.querySelector('[aria-label="Filter programs"]')?.setAttribute('data-count', count ? String(count) : '')
    return matches.length
  }
  const toolbar = programToolbar(filters, renderResults, opener => {
    const equipment = [...new Set(programs.flatMap(program => programTaxonomy(program).equipment))].sort()
    const dialog = programFilterSheet(filters, equipment, profile.equipment.length > 0, renderResults, opener)
    document.body.append(dialog)
    dialog.showModal()
  }, () => openProgramBuilder(exercises, undefined, reload))
  page.append(toolbar, chips, results)
  status.textContent = ''
  renderResults()
}
