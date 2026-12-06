import { updateExercise, uploadExerciseImage } from './api.js'
import type { Exercise } from './types.js'

interface ImageUploadDependencies {
  upload?: (file: File) => Promise<string>
  update?: (id: number, payload: { imageUrl: string }) => Promise<Exercise>
}

export const MAX_EXERCISE_IMAGE_BYTES = 10 * 1024 * 1024

export interface AppliedExerciseImage {
  imageUrl: string
  persisted: boolean
}

export async function applyExerciseImage(
  file: File,
  exerciseId: number | null,
  dependencies: ImageUploadDependencies = {}
): Promise<AppliedExerciseImage> {
  if (file.size > MAX_EXERCISE_IMAGE_BYTES) {
    throw new Error('Image must be 10 MB or smaller')
  }
  const upload = dependencies.upload ?? uploadExerciseImage
  return applyExerciseImageUrl(await upload(file), exerciseId, dependencies)
}

// A stored picture (uploaded or made): saved straight away on an existing
// exercise, kept for the form on a new one.
export async function applyExerciseImageUrl(
  imageUrl: string,
  exerciseId: number | null,
  dependencies: ImageUploadDependencies = {}
): Promise<AppliedExerciseImage> {
  if (exerciseId == null) return { imageUrl, persisted: false }
  const update = dependencies.update ?? updateExercise
  const exercise = await update(exerciseId, { imageUrl })
  return {
    imageUrl: exercise.imageUrl || imageUrl,
    persisted: true
  }
}
