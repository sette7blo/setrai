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
