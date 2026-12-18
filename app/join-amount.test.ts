import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { parseJoinAmount } from './join-amount'

test('join amount is exact, at least one token and no greater than the decrypted balance', () => {
  const max = 25_500_000n
  assert.equal(parseJoinAmount('25.5', 6, max), max)
  assert.equal(parseJoinAmount('1', 6, max), 1_000_000n)
  assert.equal(parseJoinAmount('1.000001', 6, max), 1_000_001n)
  for (const value of ['0.999999', '25.500001', '1.0000001', '-1', '1e1', '', '.5']) {
    assert.equal(parseJoinAmount(value, 6, max), undefined, value)
  }
  assert.equal(parseJoinAmount('1', 6, 999_999n), undefined)
})
