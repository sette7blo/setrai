import { ChevronLeft, ImagePlus, Save, Trash2 } from 'lucide'
import { iconElement } from '../app/navigation.js'
import { readableApiError } from '../shared/api/errors.js'
import { pageHeading } from '../shared/page-chrome.js'
import { loadingRegion, pageError, showLoadingAfterDelay, skeleton } from '../shared/page-states.js'
import {
  createExercise,
  deleteExercise,
  getExercise,
  updateExercise
} from './api.js'
import { createExerciseImage } from './image.js'
import { applyExerciseImage, applyExerciseImageUrl } from './image-upload.js'
import { createPictureMaker } from '../coach/picture-maker.js'
import { equipmentEditorControl, muscleEditorControl, taxonomySelect } from './editor-taxonomy.js'
import { EXERCISE_CATEGORIES, EXERCISE_DIFFICULTIES, MOVEMENT_TYPES } from './taxonomy.js'
import type { Exercise, ExerciseWrite } from './types.js'
import { getProfile } from '../profile/api.js'
import type { WeightUnit } from '../profile/types.js'
import { loadStepControl, loadStepHint } from './editor-load-step.js'

function field(label: string, control: HTMLElement, hint = ''): HTMLElement {
  const wrap = document.createElement('label')
  wrap.className = 'exercise-editor__field'
  const title = document.createElement('span')
  title.textContent = label
  wrap.append(title, control)
  if (hint) {
    const note = document.createElement('small')
    note.textContent = hint
    wrap.append(note)
  }
  return wrap
}

function formSection(title: string, ...children: HTMLElement[]): HTMLElement {
  const section = document.createElement('section')
  section.className = 'exercise-editor__section'
  const heading = document.createElement('h2')
  heading.textContent = title
  section.append(heading, ...children)
  return section
}

function fieldGrid(className: string, ...children: HTMLElement[]): HTMLElement {
  const grid = document.createElement('div')
  grid.className = `exercise-editor__field-grid ${className}`
  grid.append(...children)
  return grid
}

function textInput(value: string, opts: { type?: string, placeholder?: string, required?: boolean, min?: string, max?: string } = {}): HTMLInputElement {
  const input = document.createElement('input')
  input.type = opts.type || 'text'
  input.value = value
  if (opts.placeholder) input.placeholder = opts.placeholder
  if (opts.required) input.required = true
  if (opts.min) input.min = opts.min
  if (opts.max) input.max = opts.max
  return input
}

function textArea(value: string, rows = 3): HTMLTextAreaElement {
  const area = document.createElement('textarea')
  area.rows = rows
  area.value = value
  return area
}

function linesValue(values: string[]): string {
  return values.join('\n')
}

function parseLines(value: string): string[] {
  return value.split('\n').map(part => part.trim()).filter(Boolean)
}

function emptyExercise(): Exercise {
  return {
    id: 0,
    slug: '',
    name: '',
    description: '',
    category: 'strength',
    muscleGroup: '',
    muscles: [],
    equipment: [],
    difficulty: 'intermediate',
    movementType: '',
    tags: [],
    instructions: [],
    imageUrl: '',
    favourite: false,
    defaultSets: 3,
    defaultReps: '8-12',
    defaultRest: 90,
    loadStepKg: null
  }
}

export function createExerciseEditorForm(
  initial: Exercise,
  mode: 'create' | 'edit',
  onSaved: (exercise: Exercise) => void,
  unit: WeightUnit = 'kg'
): HTMLElement {
  const form = document.createElement('form')
  form.className = 'exercise-editor'
  form.noValidate = true

  const status = document.createElement('p')
  status.className = 'exercise-editor__status'
  status.setAttribute('role', 'status')

  const name = textInput(initial.name, { required: true, placeholder: 'Bench Press' })
  const description = textArea(initial.description, 3)
  const category = taxonomySelect(EXERCISE_CATEGORIES, initial.category || 'strength', 'Select category')
  category.required = true
  const muscles = muscleEditorControl(initial.muscleGroup, initial.muscles)
  const equipment = equipmentEditorControl(initial.equipment)
  const difficulty = taxonomySelect(EXERCISE_DIFFICULTIES, initial.difficulty || 'intermediate', 'Select difficulty')
  difficulty.required = true
  const movementType = taxonomySelect(MOVEMENT_TYPES, initial.movementType, 'Select movement type')
  movementType.required = true
  const instructions = textArea(linesValue(initial.instructions), 6)
  const loadStep = loadStepControl(initial.loadStepKg ?? null, unit)

  let imageUrl = initial.imageUrl
  const preview = document.createElement('div')
  preview.className = 'exercise-editor__preview'
  const renderPreview = (): void => {
    preview.replaceChildren(createExerciseImage(imageUrl, `${name.value || 'Exercise'} image`, 'exercise-editor__image'))
  }
  renderPreview()

  const file = document.createElement('input')
  file.type = 'file'
  file.accept = 'image/jpeg,image/png,image/webp,image/gif,image/svg+xml'
  file.setAttribute('aria-label', 'Upload exercise image')
  file.addEventListener('change', () => {
    status.textContent = ''
    const chosen = file.files?.[0]
    if (!chosen) return
    status.textContent = 'Uploading image…'
    file.disabled = true
    void applyExerciseImage(chosen, mode === 'edit' ? initial.id : null)
      .then((result) => {
        imageUrl = result.imageUrl
        renderPreview()
        status.textContent = result.persisted
          ? 'Image updated.'
          : 'Image uploaded. Create the exercise to apply it.'
      })
      .catch((error) => {
        status.textContent = readableApiError(error)
      })
      .finally(() => {
        file.disabled = false
        file.value = ''
      })
  })

  const imageHint = document.createElement('div')
  imageHint.className = 'exercise-editor__image-actions'
  const uploadLabel = document.createElement('label')
  uploadLabel.className = 'button button--secondary exercise-editor__upload'
  uploadLabel.append(iconElement(ImagePlus), document.createTextNode('Upload image'), file)
  const clear = document.createElement('button')
  clear.type = 'button'
  clear.className = 'button button--secondary'
  clear.textContent = 'Remove image'
  clear.addEventListener('click', () => {
    imageUrl = ''
    renderPreview()
    status.textContent = 'Image cleared.'
  })
  imageHint.append(uploadLabel, clear)
  const pictureMaker = createPictureMaker({
    subject: () => ({
      name: name.value.trim(),
      description: description.value.trim(),
      muscleGroup: muscles.primary.value,
      equipment: equipment.values(),
      instructions: parseLines(instructions.value)
    }),
    async onUse(madeUrl) {
      const result = await applyExerciseImageUrl(madeUrl, mode === 'edit' ? initial.id : null)
      imageUrl = result.imageUrl
      renderPreview()
      status.textContent = result.persisted ? 'Picture updated.' : 'Picture ready. Create the exercise to keep it.'
    }
  })

  const actions = document.createElement('div')
  actions.className = 'exercise-editor__actions'
  const save = document.createElement('button')
  save.type = 'submit'
  save.className = 'button button--primary'
  save.append(iconElement(Save), document.createTextNode(mode === 'create' ? 'Create exercise' : 'Save changes'))
  const cancel = document.createElement('a')
  cancel.className = 'button button--secondary'
  cancel.href = mode === 'edit' && initial.id ? `/exercises/${initial.id}` : '/library/exercises'
  cancel.textContent = 'Cancel'
  actions.append(save, cancel)

  const danger = document.createElement('section')
  danger.className = 'exercise-editor__danger'

  if (mode === 'edit' && initial.id) {
    const dangerCopy = document.createElement('div')
    const dangerTitle = document.createElement('strong')
    dangerTitle.textContent = 'Delete exercise'
    const dangerHint = document.createElement('span')
    dangerHint.textContent = 'Permanently remove this exercise from your library.'
    dangerCopy.append(dangerTitle, dangerHint)
    const remove = document.createElement('button')
    remove.type = 'button'
    remove.className = 'button button--danger'
    remove.append(iconElement(Trash2), document.createTextNode('Delete'))
    remove.addEventListener('click', () => {
      if (!window.confirm(`Delete “${initial.name}”? This cannot be undone.`)) return
      remove.disabled = true
      status.textContent = 'Deleting…'
      void deleteExercise(initial.id)
        .then(() => {
          window.history.pushState({}, '', '/library/exercises')
          window.dispatchEvent(new PopStateEvent('popstate'))
        })
        .catch((error) => {
          remove.disabled = false
          status.textContent = readableApiError(error)
        })
    })
    danger.append(dangerCopy, remove)
  }

  form.append(
    formSection('Identity',
      field('Name', name),
      field('Image', preview),
      imageHint,
      ...(pictureMaker ? [pictureMaker] : []),
      field('Description', description)
    ),
    formSection('Classification',
      fieldGrid('exercise-editor__field-grid--classification',
        field('Category', category, 'Keeps library categories consistent.'),
        field('Difficulty', difficulty),
        field('Movement type', movementType, 'Compound uses multiple joints; isolation focuses on one.')
      )
    ),
    formSection('Target muscles', muscles.element),
    formSection('Equipment', equipment.element),
    formSection('Coaching',
      field('Instructions', instructions, 'One step per line')
    ),
    formSection('Progression',
      field(`Load step (${unit})`, loadStep.input, loadStepHint(unit))
    ),
    ...(danger.childElementCount ? [danger] : []),
    status,
    actions
  )

  form.addEventListener('submit', (event) => {
    event.preventDefault()
    status.textContent = ''
    const payload: ExerciseWrite = {
      name: name.value.trim(),
      description: description.value.trim(),
      category: category.value,
      muscleGroup: muscles.primary.value,
      muscles: muscles.secondaryValues(),
      equipment: equipment.values(),
      difficulty: difficulty.value,
      movementType: movementType.value,
      instructions: parseLines(instructions.value),
      imageUrl
    }
    const step = loadStep.value()
    if (step === 'invalid') {
      status.textContent = 'Enter a load step above 0, up to 50 kg, or leave it empty.'
      loadStep.input.focus()
      return
    }
    payload.loadStepKg = step
    if (!payload.name) {
      status.textContent = 'Name is required.'
      name.focus()
      return
    }
    if (!payload.category || !payload.muscleGroup || !payload.difficulty || !payload.movementType) {
      status.textContent = 'Choose a category, primary muscle, difficulty, and movement type.'
      return
    }
    save.disabled = true
    status.textContent = mode === 'create' ? 'Creating…' : 'Saving…'
    const request = mode === 'create'
      ? createExercise(payload)
      : updateExercise(initial.id, payload)
    void request
      .then((exercise) => onSaved(exercise))
      .catch((error) => {
        status.textContent = readableApiError(error)
        save.disabled = false
      })
  })

  return form
}

export async function renderExerciseEditor(root: HTMLElement, id: number | null): Promise<void> {
  const mode = id == null ? 'create' : 'edit'
  const loaded = showLoadingAfterDelay(root, () => loadingRegion(mode === 'create' ? 'Loading editor' : 'Loading exercise', 'exercise-editor-page',
    skeleton({ height: 36, width: '60%', radius: 'sm' }), ...[380, 260, 320].map(height => skeleton({ height }))))

  try {
    const [exercise, profile] = await Promise.all([
      id == null ? Promise.resolve(emptyExercise()) : getExercise(id),
      getProfile().catch(() => ({ weightUnit: 'kg' as const }))
    ])
    loaded()
    const page = document.createElement('div')
    page.className = 'exercise-editor-page'
    const heading = pageHeading({
      title: mode === 'create' ? 'New exercise' : 'Edit exercise',
      className: 'exercise-heading'
    })
    const back = document.createElement('a')
    back.className = 'detail-back'
    back.href = id == null ? '/library/exercises' : `/exercises/${id}`
    back.append(iconElement(ChevronLeft), document.createTextNode(id == null ? 'Exercises' : 'Back to exercise'))
    page.append(
      back,
      heading,
      createExerciseEditorForm(exercise, mode, (saved) => {
        window.history.pushState({}, '', `/exercises/${saved.id}`)
        window.dispatchEvent(new PopStateEvent('popstate'))
      }, profile.weightUnit)
    )
    root.replaceChildren(page)
  } catch (error) {
    loaded()
    root.replaceChildren(pageError({
      eyebrow: 'Exercise',
      title: mode === 'create' ? 'Unable to open editor' : 'Unable to load exercise',
      message: readableApiError(error),
      action: { label: 'Back to Exercises', href: '/library/exercises', primary: false }
    }))
  }
}
