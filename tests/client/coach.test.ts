import assert from 'node:assert/strict'
import test from 'node:test'

import { focusFromPath, nextTucked, TOP_ZONE } from '../../src/client/coach/fab-scroll.js'

test('scrolling down past the top tucks the coach button, up brings it back', () => {
  assert.equal(nextTucked(false, 300, 340), true)
  assert.equal(nextTucked(true, 900, 860), false)
  assert.equal(nextTucked(true, 500, 497), true)
  assert.equal(nextTucked(true, TOP_ZONE - 40, TOP_ZONE), false)
})

test('the coach knows the exercise or workout it was opened from', () => {
  assert.deepEqual(focusFromPath('/exercises/12'), { kind: 'exercise', id: 12 })
  assert.deepEqual(focusFromPath('/sessions/7'), { kind: 'session', id: 7 })
  assert.equal(focusFromPath('/exercises/12/edit'), null)
  assert.equal(focusFromPath('/today'), null)
})
