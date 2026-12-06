import { apiClient, type ApiClient } from '../shared/api/client.js'

// What a picture is drawn from; the exercise may not be saved yet.
export interface PictureSubject {
  name: string
  description: string
  muscleGroup: string
  equipment: string[]
  instructions: string[]
}

export interface MadePicture {
  imageUrl: string
  position: string
}

export function makeExercisePicture(subject: PictureSubject, client: ApiClient = apiClient): Promise<MadePicture> {
  return client.request<MadePicture>('/api/coach/picture', { method: 'POST', body: subject })
}

export interface ChatPlan {
  request: string
  scope: 'today' | 'keep'
  durationMinutes: number
}

export interface CoachTurn {
  role: 'user' | 'assistant'
  content: string
  // A workout the answer offers to draft.
  plan?: ChatPlan
}

// What the coach was opened from, so a question can be about it.
export type CoachFocus = { kind: 'exercise', id: number } | { kind: 'session', id: number } | null

export interface DraftExercise {
  exerciseId?: number
  newIndex?: number
  name: string
  sets: number
  reps: string
  restSeconds: number
  notes: string
}

export interface NewExercise {
  name: string
  movementType: string
  category: string
  muscleGroup: string
  muscles: string[]
  equipment: string[]
  difficulty: string
  description: string
  instructions: string[]
  defaultSets: number
  defaultReps: string
  defaultRest: number
}

export interface CoachDraft {
  scope: 'today' | 'keep'
  name: string
  description: string
  note: string
  safety: string
  leftOut: string[]
  exercises: DraftExercise[]
  newExercises: NewExercise[]
  durationMinutes: number
}

export interface SavedDraft {
  scope: 'today' | 'keep'
  program: { id: number, name: string }
  session?: { id: number }
}

export async function askCoach(messages: CoachTurn[], focus: CoachFocus, client: ApiClient = apiClient): Promise<{ reply: string, plan?: ChatPlan }> {
  const turns = messages.map(({ role, content }) => ({ role, content }))
  return client.request<{ reply: string, plan?: ChatPlan }>('/api/coach/ask', { method: 'POST', body: { messages: turns, focus } })
}

export async function weeklyReview(client: ApiClient = apiClient): Promise<string> {
  return (await client.request<{ reply: string }>('/api/coach/review', { method: 'POST', body: {} })).reply
}

export async function draftWorkout(input: { request: string, scope: 'today' | 'keep', durationMinutes: number }, client: ApiClient = apiClient): Promise<CoachDraft> {
  return (await client.request<{ draft: CoachDraft }>('/api/coach/draft', { method: 'POST', body: input })).draft
}

export function saveDraft(draft: CoachDraft, pictures: Record<number, string>, client: ApiClient = apiClient): Promise<SavedDraft> {
  return client.request<SavedDraft>('/api/coach/save', { method: 'POST', body: { draft, pictures } })
}
