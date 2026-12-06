// Whether the floating Coach button should be tucked away, from the last two
// scroll positions (the same rule as Platai's Chef button). Small moves are
// ignored; near the top of the page it always shows.
export const TOP_ZONE = 120
export const JITTER = 8

export function nextTucked(tucked: boolean, lastY: number, y: number): boolean {
  if (y <= TOP_ZONE) return false
  const moved = y - lastY
  if (moved > JITTER) return true
  if (moved < -JITTER) return false
  return tucked
}

// Where the coach was opened from, by address. The workout in progress is
// left out: the button is hidden there.
export function focusFromPath(path: string): { kind: 'exercise' | 'session', id: number } | null {
  const exercise = path.match(/^\/exercises\/(\d+)$/)
  if (exercise) return { kind: 'exercise', id: Number(exercise[1]) }
  const session = path.match(/^\/sessions\/(\d+)$/)
  if (session) return { kind: 'session', id: Number(session[1]) }
  return null
}
