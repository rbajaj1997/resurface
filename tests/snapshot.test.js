import assert from 'node:assert/strict'
import { test } from 'node:test'
import { consumeImportHash, MAX_IMPORT_HASH_LENGTH } from '../src/snapshot.ts'

const payload = {
  kind: 'resurface-bookmark-snapshot', version: 1, status: 'complete',
  exportedAt: '2026-01-01T00:00:00.000Z', count: 2, bookmarks: [{ id: '101' }, { id: '101' }],
}
const encode = (data) => '#import=' + encodeURIComponent(JSON.stringify(data))

function open(hash) {
  const address = new URL('https://example.test/resurface/?mode=preview' + hash)
  const history = { replaceState(_state, _title, path) { address.href = new URL(path, address).href } }
  return { incoming: consumeImportHash(address, history), address }
}

test('reads a complete import, preserves duplicates for preview, and strips only the fragment', () => {
  const { incoming, address } = open(encode(payload))
  assert.deepEqual(incoming, { snapshot: { exportedAt: '2026-01-01T00:00:00.000Z', ids: ['101'], duplicates: 1 } })
  assert.equal(address.href, 'https://example.test/resurface/?mode=preview')
})

test('clears damaged, oversized, incomplete and invalid import fragments without yielding a snapshot', () => {
  for (const hash of [
    '#import=%E0%A4', encode(payload).slice(0, -3), '#import=' + 'x'.repeat(MAX_IMPORT_HASH_LENGTH),
    encode({ ...payload, version: 2 }), encode({ ...payload, status: 'partial' }), encode({ ...payload, count: 3 }),
    encode({ ...payload, count: 1, bookmarks: [{ id: 101 }] }),
  ]) {
    const { incoming, address } = open(hash)
    assert.equal(typeof incoming?.error, 'string')
    assert.equal(incoming?.snapshot, undefined)
    assert.equal(address.hash, '')
  }
})

test('does not consume other routes or sync fragments', () => {
  for (const hash of ['#settings', '#sync=example']) {
    const { incoming, address } = open(hash)
    assert.equal(incoming, null)
    assert.equal(address.hash, hash)
  }
})
