const { test } = require('node:test')
const assert = require('node:assert/strict')
const { selectHost } = require('../config/placement')
const host = (id, c, r) => ({
  id,
  free_vcpu: c,
  free_ram: r,
  powered_on: true,
  total_vcpu: 24,
  total_ram: 32,
})
const pool = [host(1, 24, 32), host(2, 6, 8)]
test('Best-Fit packs into the tighter host', () =>
  assert.equal(selectHost(pool, 2, 4, 'best-fit').id, 2))
test('First-Fit uses the first eligible host', () =>
  assert.equal(selectHost(pool, 2, 4, 'first-fit').id, 1))
test('No RAM overcommit', () =>
  assert.throws(() => selectHost(pool, 1, 33, 'best-fit'), /33 GB/))
test('No excess CPU', () =>
  assert.throws(() => selectHost(pool, 25, 1, 'best-fit'), /25 free/))
test('CPU and RAM must fit together', () =>
  assert.throws(
    () => selectHost([host(1, 2, 16), host(2, 8, 2)], 4, 4, 'best-fit'),
    /single host/,
  ))
