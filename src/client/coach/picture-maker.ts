import { Check, RefreshCw, Sparkles } from 'lucide'
import { currentCapabilities } from '../app/capabilities.js'
import { createExerciseImage } from '../exercises/image.js'
import { iconElement } from '../app/navigation.js'
import { readableApiError } from '../shared/api/errors.js'
import { makeExercisePicture, type MadePicture, type PictureSubject } from './api.js'

export interface PictureMakerOptions {
  subject: () => PictureSubject
  onUse: (imageUrl: string) => Promise<void> | void
  make?: (subject: PictureSubject) => Promise<MadePicture>
}

function button(label: string, icon: Parameters<typeof iconElement>[0], className = 'button button--secondary'): HTMLButtonElement {
  const element = document.createElement('button')
  element.type = 'button'
  element.className = className
  element.append(iconElement(icon), document.createTextNode(label))
  return element
}

// "Make picture": a picture in the library style, shown as a draft with Redo
// and Use picture. The current picture stays until Use picture.
export function createPictureMaker(options: PictureMakerOptions): HTMLElement | null {
  if (!currentCapabilities().aiImage) return null
  const make = options.make ?? makeExercisePicture
  const root = document.createElement('div')
  root.className = 'picture-maker'
  const start = button('Make picture', Sparkles)
  const draft = document.createElement('div')
  draft.className = 'picture-maker__draft'
  draft.hidden = true
  const status = document.createElement('p')
  status.className = 'picture-maker__status'
  status.setAttribute('role', 'status')
  let busy = false

  async function draw(): Promise<void> {
    const subject = options.subject()
    if (!subject.name.trim()) {
      status.textContent = 'Name the exercise first.'
      return
    }
    busy = true
    start.disabled = true
    draft.querySelectorAll('button').forEach((element) => { element.disabled = true })
    status.textContent = 'Drawing the picture. This takes about 15 seconds.'
    try {
      const picture = await make(subject)
      showDraft(picture.imageUrl)
      status.textContent = 'Use it, or redo it if the pose is wrong.'
    } catch (error) {
      status.textContent = readableApiError(error)
      draft.querySelectorAll('button').forEach((element) => { element.disabled = false })
    } finally {
      busy = false
      start.disabled = false
    }
  }

  function showDraft(imageUrl: string): void {
    const redo = button('Redo', RefreshCw)
    redo.addEventListener('click', () => { if (!busy) void draw() })
    const use = button('Use picture', Check)
    use.addEventListener('click', () => {
      use.disabled = true
      void Promise.resolve(options.onUse(imageUrl))
        .then(() => {
          draft.hidden = true
          draft.replaceChildren()
          start.hidden = false
          status.textContent = ''
        })
        .catch((error) => {
          use.disabled = false
          status.textContent = readableApiError(error)
        })
    })
    const actions = document.createElement('div')
    actions.className = 'picture-maker__actions'
    actions.append(redo, use)
    draft.replaceChildren(createExerciseImage(imageUrl, 'New picture', 'picture-maker__image'), actions)
    draft.hidden = false
    start.hidden = true
  }

  start.addEventListener('click', () => { if (!busy) void draw() })
  root.append(start, draft, status)
  return root
}
