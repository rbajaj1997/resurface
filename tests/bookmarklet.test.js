import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { consumeImportHash, IMPORT_PREFIX, MAX_IMPORT_HASH_LENGTH, SNAPSHOT_KIND, SNAPSHOT_VERSION } from '../src/snapshot.ts'

const source = readFileSync(new URL('../bookmarklet/export.js', import.meta.url), 'utf8')
const destination = 'https://example.test/resurface/'
const exportTest = (name, run) => test(name, { timeout: 2_000 }, run)
const tweet = (id) => ({
  entry_id: `tweet-${id}`,
  content: { content: { tweet_results: { rest_id: id, result: { rest_id: id, quoted_tweet_results: { rest_id: '999' } } } } },
})
const top = { entry_id: 'cursor-top-synthetic', content: { __typename: 'TimelineTimelineCursor', cursor_type: 'Top', value: 'top' } }
const bottom = (value, stop_on_empty_response = true) => ({
  entry_id: 'cursor-bottom-synthetic',
  content: { __typename: 'TimelineTimelineCursor', cursor_type: 'Bottom', value, stop_on_empty_response },
})
const timeline = (...entries) => ({
  data: { bookmark_timeline_v2: { timeline: { instructions: [{ __typename: 'TimelineAddEntries', entries }] } } },
})

async function exportWith(pages, { sizeLimit = MAX_IMPORT_HASH_LENGTH, legacy = false } = {}) {
  const requests = []
  const navigations = []
  let finish
  const ready = new Promise((resolve) => { finish = resolve })
  const element = (tag) => ({
    tag, style: {}, children: [],
    setAttribute() {},
    append(...children) { this.children.push(...children) },
    replaceChildren(...children) {
      this.children = children
      if (children.some((child) => ['Open import preview', 'Retry'].includes(child.textContent)) ||
          children.length === 1 && children[0].textContent === 'Dismiss') finish(children)
    },
  })
  const location = new URL('https://x.com/i/history')
  const operation = legacy ? 'https://x.com/i/api/graphql/mock/Bookmarks' : 'https://api.x.com/graphql/mock/BookmarkTimeline'
  const browser = {
    AbortController, Headers, Request, URL, location, scrollY: 0,
    SNAPSHOT_KIND, SNAPSHOT_VERSION, IMPORT_PREFIX, MAX_IMPORT_HASH_LENGTH: sizeLimit, RESURFACE_URL: destination,
    setTimeout: setImmediate, clearTimeout: clearImmediate,
    XMLHttpRequest: class { open() {} setRequestHeader() {} send() {} },
    document: { createElement: element, body: element('body'), documentElement: { scrollHeight: 1000 } },
    open(url) { navigations.push(url) },
    fetch(url, options) {
      if (!options?.signal) return Promise.resolve()
      const parsed = new URL(url)
      const cursor = JSON.parse(parsed.searchParams.get('variables')).cursor ?? null
      requests.push({ endpoint: parsed.origin + parsed.pathname, cursor })
      if (requests.length > pages.length) return Promise.reject(new Error('Unexpected additional page'))
      const page = pages[requests.length - 1]
      if (page instanceof Error) return Promise.reject(page)
      return Promise.resolve({ ok: true, json: async () => page })
    },
    scrollTo(_x, y) {
      if (!y) return
      const query = '?variables=' + encodeURIComponent(JSON.stringify({ count: 20, cursor: 'native-cursor' }))
      void browser.fetch('https://untrusted.test/graphql/mock/BookmarkTimeline' + query)
      void browser.fetch('https://api.x.com/graphql/mock/LikesTimeline' + query)
      void browser.fetch(operation + query)
    },
  }
  browser.window = browser
  browser.opener = null
  runInNewContext(source, browser)
  const controls = await ready
  return {
    preview: controls.find((control) => control.tag === 'a'),
    actions: controls.map((control) => control.textContent),
    requests,
    navigations,
  }
}

exportTest('exports the entire modern timeline from its start without an opener', async () => {
  const result = await exportWith([
    timeline(tweet('101'), top, bottom('next')),
    timeline(tweet('101'), tweet('102'), top, bottom('last')),
    // Live X ended with no tweets, a top cursor, and the same flagged bottom cursor.
    timeline(top, bottom('last')),
  ])
  assert.deepEqual(result.requests.map(({ cursor }) => cursor), [null, 'next', 'last'])
  assert.ok(result.requests.every(({ endpoint }) => endpoint === 'https://api.x.com/graphql/mock/BookmarkTimeline'))
  assert.deepEqual(result.navigations, [])
  assert.ok(result.preview)
  assert.equal(result.preview.target, '_blank')
  assert.equal(result.preview.rel, 'noreferrer')
  const url = new URL(result.preview.href)
  assert.equal(url.origin + url.pathname, destination)
  const incoming = consumeImportHash(url, { replaceState() {} })
  assert.deepEqual(incoming?.snapshot?.ids, ['101', '102'])
})

exportTest('accepts a legacy bookmark operation with camelCase entries and explicit termination', async () => {
  const result = await exportWith([
    { data: { bookmark_timeline: { timeline: { instructions: [
      { type: 'TimelineAddEntries', entries: [
        { entryId: 'tweet-103', content: { itemContent: { tweet_results: { result: { rest_id: '103' } } } } },
        { content: { cursorType: 'Bottom', value: 'last' } },
      ] },
    ] } } } },
    { data: { bookmark_timeline: { timeline: { instructions: [{ type: 'TimelineTerminateTimeline', direction: 'Bottom' }] } } } },
  ], { legacy: true })
  assert.deepEqual(result.requests.map(({ cursor }) => cursor), [null, 'last'])
  assert.deepEqual(consumeImportHash(new URL(result.preview.href), { replaceState() {} })?.snapshot?.ids, ['103'])
})

exportTest('only the legacy operation can terminate on a repeated camelCase cursor with no flag', async () => {
  const cursor = { content: { cursorType: 'Bottom', value: 'last' } }
  const pages = [timeline(tweet('101'), cursor), timeline(cursor)]
  const legacy = await exportWith(pages, { legacy: true })
  assert.deepEqual(consumeImportHash(new URL(legacy.preview.href), { replaceState() {} })?.snapshot?.ids, ['101'])
  const modern = await exportWith(pages)
  assert.equal(modern.preview, undefined)
})

exportTest('does not offer a partial preview when pagination or the response fails', async () => {
  const cases = [
    [timeline(tweet('102'))],
    [{ data: { bookmark_timeline_v2: { timeline: { instructions: [] } } } }],
    [timeline({ entry_id: 'new-unknown-entry' }, bottom('next'))],
    [timeline(tweet('101'), bottom('next'))],
    [timeline(bottom('other')), timeline(bottom('next'))],
    [{ ...timeline(), errors: [{ message: 'synthetic failure' }] }],
    [new Error('Synthetic network failure')],
  ]
  for (const tail of cases) {
    const result = await exportWith([timeline(tweet('101'), bottom('next')), ...tail])
    assert.ok(result.requests.length > 1)
    assert.equal(result.preview, undefined)
    assert.deepEqual(result.navigations, [])
  }
})

exportTest('an empty page with an advancing cursor does not end the export', async () => {
  const result = await exportWith([
    timeline(tweet('101'), top, bottom('next')),
    timeline(top, bottom('after-empty')),
    timeline(tweet('102'), top, bottom('end')),
    timeline(top, bottom('end')),
  ])
  assert.deepEqual(result.requests.map(({ cursor }) => cursor), [null, 'next', 'after-empty', 'end'])
  assert.deepEqual(consumeImportHash(new URL(result.preview.href), { replaceState() {} })?.snapshot?.ids, ['101', '102'])
})

exportTest('a modern empty page repeating an unmarked cursor cannot complete an export', async () => {
  for (const [before, after] of [[false, true], [true, false]]) {
    const result = await exportWith([timeline(tweet('101'), top, bottom('next', before)), timeline(top, bottom('next', after))])
    assert.deepEqual(result.requests.map(({ cursor }) => cursor), [null, 'next'])
    assert.equal(result.preview, undefined)
  }
})

exportTest('an empty batch or top-only page without a Bottom cursor can complete only the first request', async () => {
  for (const emptyPage of [timeline(), timeline(top)]) {
    const empty = await exportWith([emptyPage])
    assert.deepEqual(consumeImportHash(new URL(empty.preview.href), { replaceState() {} })?.snapshot?.ids, [])
    for (const entries of [[], [tweet('101')]]) {
      const midList = await exportWith([timeline(...entries, bottom('next')), emptyPage])
      assert.deepEqual(midList.requests.map(({ cursor }) => cursor), [null, 'next'])
      assert.equal(midList.preview, undefined)
      assert.ok(midList.actions.includes('Retry'))
    }
  }
})

exportTest('does not offer a preview for a complete timeline over the size limit', async () => {
  const oversized = await exportWith([timeline(tweet('101'), top, bottom('next')), timeline(top, bottom('next'))], { sizeLimit: 16 })
  assert.equal(oversized.preview, undefined)
  assert.deepEqual(oversized.actions, ['Dismiss'])
  assert.deepEqual(oversized.navigations, [])
})
