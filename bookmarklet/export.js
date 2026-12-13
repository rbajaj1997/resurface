(() => {
  const RUNNING = Symbol.for('resurface.export')
  if (window[RUNNING]) return alert('Send to Resurface is already running in this tab.')
  if (location.origin !== 'https://x.com' || !/^\/i\/history\/?$/.test(location.pathname)) {
    return alert('Send to Resurface: go to x.com/i/history, select Bookmarks, then click Send to Resurface again.')
  }
  window[RUNNING] = true

  const BOOKMARKS_PATH = /^(?:\/i\/api)?\/graphql\/[^/]+\/(?:BookmarkTimeline|Bookmarks)$/
  const BOOKMARKS_ORIGINS = ['https://x.com', 'https://api.x.com']
  const CAPTURE_TIMEOUT = 20000
  const PAGE_DELAY = 500
  const TERMINAL_DIRECTIONS = ['Bottom', 'TopAndBottom']
  const MAX_EMPTY_PAGES = 10

  const controller = new AbortController()
  const { signal } = controller
  const nativeFetch = window.fetch
  const xhr = XMLHttpRequest.prototype
  const native = { open: xhr.open, setRequestHeader: xhr.setRequestHeader, send: xhr.send }
  let pendingXhr = new WeakMap()

  let capturing = false
  let request = null

  const panel = document.createElement('div')
  Object.assign(panel.style, {
    position: 'fixed', right: '16px', bottom: '16px', zIndex: '2147483647', width: '340px',
    maxWidth: 'calc(100vw - 32px)', boxSizing: 'border-box', padding: '16px', borderRadius: '12px',
    border: '1px solid #2f3336', background: '#16181c',
    color: '#e7e9ea', font: '14px/1.45 system-ui, sans-serif', boxShadow: '0 8px 24px rgba(0,0,0,.5)',
  })
  const heading = document.createElement('strong')
  heading.textContent = 'Send to Resurface'
  const message = document.createElement('p')
  message.setAttribute('role', 'status')
  message.style.margin = '8px 0 12px'
  const actions = document.createElement('div')
  Object.assign(actions.style, { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' })
  panel.append(heading, message, actions)
  document.body.append(panel)

  function show(text, buttons = [['Cancel', closeExporter]]) {
    message.textContent = text
    actions.replaceChildren(...buttons.map(([label, action]) => {
      const control = document.createElement(typeof action === 'string' ? 'a' : 'button')
      if (typeof action === 'string') {
        control.href = action
        control.target = '_blank'
        control.rel = 'noreferrer'
      } else {
        control.type = 'button'
        control.onclick = action
      }
      control.textContent = label
      Object.assign(control.style, {
        font: 'inherit', color: '#e7e9ea', background: '#2f3336', border: '0', borderRadius: '999px',
        padding: '6px 14px', cursor: 'pointer', textDecoration: 'none',
      })
      return control
    }))
  }

  const countBookmarks = (count) => `${count} ${count === 1 ? 'bookmark' : 'bookmarks'}`

  function sleep(ms) {
    return new Promise((resolve, reject) => {
      const onAbort = () => { clearTimeout(timer); reject(signal.reason) }
      const timer = setTimeout(() => { signal.removeEventListener('abort', onAbort); resolve() }, ms)
      signal.addEventListener('abort', onAbort, { once: true })
    })
  }

  function isBookmarksRequest(url) {
    try {
      const target = new URL(url, location.href)
      return BOOKMARKS_ORIGINS.includes(target.origin) && BOOKMARKS_PATH.test(target.pathname)
    } catch { return false }
  }

  function capture(method, url, headers) {
    if (request) return
    let variables
    const target = new URL(url, location.href)
    try { variables = JSON.parse(target.searchParams.get('variables')) } catch { variables = null }
    if (String(method).toUpperCase() !== 'GET' || typeof variables !== 'object' || variables === null || Array.isArray(variables)) {
      throw new Error("X's bookmark request has a format Resurface doesn't support.")
    }
    request = { url: target.href, headers, legacy: target.pathname.endsWith('/Bookmarks') }
  }

  let captureError = null
  const record = (fn) => { try { fn() } catch (error) { captureError = error } }

  const hookedFetch = function (input, init) {
    record(() => {
      const isRequest = input instanceof Request
      const url = isRequest ? input.url : String(input)
      if (!capturing || !isBookmarksRequest(url)) return
      capture(
        init?.method ?? (isRequest ? input.method : 'GET'),
        url,
        new Headers(init?.headers ?? (isRequest ? input.headers : undefined)),
      )
    })
    return nativeFetch.apply(this, arguments)
  }
  const hookedOpen = function (method, url) {
    pendingXhr.delete(this)
    record(() => { if (capturing && isBookmarksRequest(String(url))) pendingXhr.set(this, { method, url: String(url), headers: new Headers() }) })
    return native.open.apply(this, arguments)
  }
  const hookedSetRequestHeader = function (name, value) {
    record(() => pendingXhr.get(this)?.headers.append(name, value))
    return native.setRequestHeader.apply(this, arguments)
  }
  const hookedSend = function () {
    const pending = pendingXhr.get(this)
    if (pending) {
      pendingXhr.delete(this)
      if (capturing) record(() => capture(pending.method, pending.url, pending.headers))
    }
    return native.send.apply(this, arguments)
  }

  function installRequestHooks() {
    capturing = true
    window.fetch = hookedFetch
    xhr.open = hookedOpen
    xhr.setRequestHeader = hookedSetRequestHeader
    xhr.send = hookedSend
  }

  function restoreRequestHooks() {
    capturing = false
    pendingXhr = new WeakMap()
    if (window.fetch === hookedFetch) window.fetch = nativeFetch
    if (xhr.open === hookedOpen) xhr.open = native.open
    if (xhr.setRequestHeader === hookedSetRequestHeader) xhr.setRequestHeader = native.setRequestHeader
    if (xhr.send === hookedSend) xhr.send = native.send
  }

  async function captureRequest() {
    show("Looking for X's bookmark request. The page scrolls by itself for a moment.")
    const startY = scrollY
    captureError = null
    installRequestHooks()
    try {
      for (let waited = 0; !request; waited += 500) {
        if (captureError) throw captureError
        if (waited >= CAPTURE_TIMEOUT) {
          throw new Error("Couldn't find X's bookmark request. Make sure the Bookmarks tab is open, not Likes. Then reload this page, wait for your bookmarks to appear, and click Send to Resurface again before scrolling.")
        }
        if (waited % 1000 === 0) scrollTo(0, document.documentElement.scrollHeight)
        await sleep(500)
      }
    } finally {
      restoreRequestHooks()
      scrollTo(0, startY)
    }
  }

  async function fetchPage(cursor) {
    const url = new URL(request.url)
    const variables = JSON.parse(url.searchParams.get('variables'))
    if (cursor) variables.cursor = cursor
    else delete variables.cursor
    url.searchParams.set('variables', JSON.stringify(variables))

    let response
    try {
      response = await nativeFetch.call(window, url, { headers: request.headers, credentials: 'include', redirect: 'error', signal })
    } catch {
      throw new Error("Couldn't reach X's bookmark API. Check your connection and retry.")
    }
    if (response.status === 429) {
      const reset = Number(response.headers.get('x-rate-limit-reset'))
      throw new Error(reset
        ? `X's rate limit was reached. Retry after ${new Date(reset * 1000).toLocaleTimeString()}.`
        : "X's rate limit was reached. Wait a few minutes, then retry.")
    }
    if (response.status === 401 || response.status === 403) {
      throw new Error(`X refused the request (HTTP ${response.status}). Check that you are logged in, then retry.`)
    }
    if (!response.ok) throw new Error(`X answered with HTTP ${response.status}.`)
    try { return await response.json() } catch { throw new Error("X's response wasn't valid JSON.") }
  }

  function readPage(body, { firstPage, legacy }) {
    if (body?.errors != null && (!Array.isArray(body.errors) || body.errors.length)) {
      throw new Error('X reported an error reading bookmarks.')
    }
    const instructions = (body?.data?.bookmark_timeline_v2 ?? body?.data?.bookmark_timeline)?.timeline?.instructions
    if (!Array.isArray(instructions)) throw new Error("X's response didn't contain a bookmark timeline.")

    const page = { ids: [], next: null, done: false }
    let emptyBatch = false
    let topCursor = false
    const readEntry = (entry) => {
      const entryId = entry?.entry_id ?? entry?.entryId
      const content = entry?.content
      const direction = content?.cursor_type ?? content?.cursorType
      if (direction === 'Top' || direction === 'Bottom') {
        if (typeof content.value !== 'string' || !content.value) throw new Error("X's response had an invalid cursor.")
        if (direction === 'Top') topCursor = true
        else {
          if (page.next !== null && page.next.value !== content.value) throw new Error("X's response had conflicting next-page cursors.")
          page.next = {
            value: content.value,
            stopOnEmpty: content.stop_on_empty_response === true ||
              (legacy && content.stop_on_empty_response === undefined && content.cursorType === 'Bottom'),
          }
        }
        return
      }
      if (typeof entryId === 'string' && entryId.startsWith('promoted-')) return
      const match = typeof entryId === 'string' && /^tweet-(\d+)$/.exec(entryId)
      if (direction != null || !match) throw new Error("X's response had an unrecognized bookmark entry.")
      const results = (content?.content ?? content?.itemContent)?.tweet_results
      const result = results?.result
      if ([results?.rest_id, result?.rest_id, result?.tweet?.rest_id].some((id) => id != null && id !== match[1])) {
        throw new Error("X's response had conflicting bookmark IDs.")
      }
      page.ids.push(match[1])
    }

    for (const instruction of instructions) {
      const type = instruction?.__typename ?? instruction?.type
      if (type === 'TimelineAddEntries' && Array.isArray(instruction.entries)) {
        emptyBatch ||= instruction.entries.length === 0
        instruction.entries.forEach(readEntry)
      } else if (type === 'TimelineReplaceEntry') readEntry(instruction.entry)
      else if (type === 'TimelineTerminateTimeline' && (instruction.direction === 'Top' || TERMINAL_DIRECTIONS.includes(instruction.direction))) {
        page.done ||= TERMINAL_DIRECTIONS.includes(instruction.direction)
      } else if (type !== 'TimelineClearCache') throw new Error("X's response had an unrecognized timeline instruction.")
    }
    // A bare empty page can establish an empty collection, but cannot end a traversal already in progress.
    if (!page.done && page.next === null) {
      if (!firstPage || page.ids.length !== 0 || (!emptyBatch && !topCursor)) {
        throw new Error("X's response didn't say whether there are more bookmarks.")
      }
      page.done = true
    }
    return page
  }

  async function exportBookmarks() {
    let emptyPages = 0
    let cursor = null
    const cursors = new Set()
    const ids = new Set()
    try {
      if (!request) await captureRequest()
      for (;;) {
        show(`Reading bookmarks. ${countBookmarks(ids.size)} so far. Keep this tab open.`)
        const body = await fetchPage(cursor?.value)
        if (signal.aborted) return
        const page = readPage(body, { firstPage: cursor === null, legacy: request.legacy })
        const before = ids.size
        for (const id of page.ids) ids.add(id)
        if (page.ids.length > 0 && ids.size === before) {
          throw new Error('X returned a page containing only bookmarks already read.')
        }
        if (page.done) break
        // X ends with an empty page that echoes the bottom cursor. A new cursor still needs to be followed.
        if (page.ids.length === 0 && cursor?.stopOnEmpty && page.next.stopOnEmpty && page.next.value === cursor.value) break
        if (cursors.has(page.next.value)) throw new Error('X repeated a next-page cursor before the export finished.')
        emptyPages = page.ids.length > 0 ? 0 : emptyPages + 1
        if (emptyPages >= MAX_EMPTY_PAGES) throw new Error('X returned too many empty pages without ending the export.')
        cursors.add(page.next.value)
        cursor = page.next
        await sleep(PAGE_DELAY)
      }
      const hash = IMPORT_PREFIX + encodeURIComponent(JSON.stringify({
        kind: SNAPSHOT_KIND,
        version: SNAPSHOT_VERSION,
        exportedAt: new Date().toISOString(),
        status: 'complete',
        count: ids.size,
        bookmarks: Array.from(ids, (id) => ({ id })),
      }))
      if (hash.length > MAX_IMPORT_HASH_LENGTH) {
        show('Your collection is too large to open in a preview tab. Nothing was sent.', [['Dismiss', closeExporter]])
        return
      }
      show(`Read ${countBookmarks(ids.size)}. Open the import preview to review them in a new tab.`, [
        ['Open import preview', RESURFACE_URL + hash],
        ['Dismiss', closeExporter],
      ])
    } catch (error) {
      if (signal.aborted) return
      show(`Stopped. ${error?.message ?? String(error)} Nothing was sent.`, [['Retry', exportBookmarks], ['Cancel', closeExporter]])
    } finally {
      request = null
    }
  }

  function closeExporter() {
    controller.abort()
    restoreRequestHooks()
    request = null
    panel.remove()
    delete window[RUNNING]
  }

  exportBookmarks()
})()
