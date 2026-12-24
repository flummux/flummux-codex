import assert from 'node:assert/strict'
import test from 'node:test'
import { nextHistory } from '../../plugins/flummux/hooks/pulses.mjs'

test('Stop expires at three seconds without extending on suppression', () => {
  const first = nextHistory([], 60000, 'a')
  assert.deepEqual(first, [{ time: 60000, key: 'a' }])
  assert.equal(nextHistory(first, 62999, 'a'), null)
  assert.deepEqual(nextHistory(first, 63000, 'a'), [60000, { time: 63000, key: 'a' }])
  assert.deepEqual(nextHistory(first, 60001, undefined), [...first, 60001])
})

test('legacy attempts expire at one minute and future entries drop', () => {
  const old = [1, 2, 3, 4, 5, 90000]
  assert.equal(nextHistory(old, 60000, 'a'), null)
  assert.deepEqual(nextHistory(old, 60001, undefined), [2, 3, 4, 5, 60001])
})

test('invalid records drop and expired pane keys lose their identity', () => {
  const history = [null, {}, NaN, Infinity, '123', { time: 1, key: 'old' },
    { time: 59999, key: 42 }, { time: 59999, key: 'other' }]
  assert.deepEqual(nextHistory(history, 60000, 'here'), [
    1, 59999, { time: 59999, key: 'other' }, { time: 60000, key: 'here' },
  ])
})

test('questions and stops share five slots until the oldest attempt expires', () => {
  const history = [100, { time: 200, key: 'a' }, 300, 400, 500]
  assert.equal(nextHistory(history, 60099), null)
  assert.equal(nextHistory(history, 60099, 'b'), null)
  assert.deepEqual(nextHistory(history, 60100), [200, 300, 400, 500, 60100])
})
