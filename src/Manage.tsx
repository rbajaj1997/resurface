import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import bookmarklet from 'virtual:bookmarklet'
import bookmarkletSource from '../bookmarklet/export.js?url'
import { compare, countBookmarks, samePlace, type State } from './cycle'
import { HANDOFF_HELLO, HANDOFF_READY, parseSnapshot, SNAPSHOT_KIND, X_ORIGIN, type Snapshot } from './snapshot'
import { copySyncLink, createSyncUrl, type IncomingSync } from './sync'

type Props = {
  state: State | null
  problem: string | null
  incomingSync: IncomingSync | null
  onImport: (snapshot: Snapshot) => Promise<boolean>
  onSync: (state: State) => Promise<boolean>
  onDismissSync: () => void
  onRead: () => void
}

export function Manage({ state, problem, incomingSync, onImport, onSync, onDismissSync, onRead }: Props) {
  const count = state?.order.length ?? 0
  return (
    <main className="manage">
      {problem && (
        <p className="alert" role="alert">
          {problem}
        </p>
      )}
      <header>
        <h1>Resurface</h1>
        <p className="lead">
          Revisit your X bookmarks one at a time, in a shuffled order that remembers where you stopped.
        </p>
        {count > 0 && (
          <p className="actions summary">
            <span>{countBookmarks(count)} saved in this browser.</span>
            <button type="button" className="primary" onClick={onRead}>
              Back to reader
            </button>
          </p>
        )}
      </header>

      {incomingSync && (
        <SyncReceiver
          state={state}
          problem={problem}
          incomingSync={incomingSync}
          onSync={onSync}
          onDismiss={onDismissSync}
          onRead={onRead}
        />
      )}

      {state && count > 0 && <SyncSection state={state} />}

      <section>
        <h2>Import your bookmarks</h2>
        <ol>
          <li>
            Drag <BookmarkletLink /> to your bookmarks bar. You only do this once. Show the bar with ⌘+Shift+B on a Mac,
            or Ctrl+Shift+B.
          </li>
          <li>
            <a className="button primary" href="https://x.com/i/history" target="resurface-x" referrerPolicy="no-referrer">
              Open X bookmarks
            </a>
          </li>
          <li>On X, click Send to Resurface in your bookmarks bar. When it's done, close the tab and come back here.</li>
        </ol>
        <Importer state={state} problem={problem} onImport={onImport} />
        <p className="note">
          Send to Resurface reads your bookmarks with your X login, through X's internal API. X can change or block that
          API at any time. Only post IDs come back to Resurface.{' '}
          <a href={bookmarkletSource} target="_blank" rel="noreferrer">Read the source</a>.
        </p>
      </section>

      <footer className="page-footer">
        <a href="#settings">Storage, privacy, and settings</a>
      </footer>
    </main>
  )
}

const subscribeEmpty = () => () => {}
const hasShare = () => typeof navigator !== 'undefined' && typeof navigator.share === 'function'
const noShare = () => false

function SyncSection({ state }: { state: State }) {
  const canShare = useSyncExternalStore(subscribeEmpty, hasShare, noShare)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => () => clearTimeout(timer.current), [])

  async function copy() {
    setError(null)
    try {
      const ok = await copySyncLink(state)
      if (!ok) {
        setError("Resurface couldn't copy the sync link. Try Share link or check clipboard permissions.")
        return
      }
      setCopied(true)
      clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setCopied(false), 2500)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Resurface couldn't create the sync link.")
    }
  }

  async function share() {
    setError(null)
    try {
      await navigator.share({ title: 'Resurface sync', url: createSyncUrl(state) })
    } catch (failure) {
      if (failure instanceof Error && failure.name === 'AbortError') return
      setError("Resurface couldn't open the share sheet. Use Copy sync link instead.")
    }
  }

  return (
    <section>
      <h2>Sync to another device</h2>
      <p>
        Copy a link with your {countBookmarks(state.order.length)} and current progress ({state.viewed} of{' '}
        {state.order.length} viewed), then open it on your phone or desktop.
      </p>
      <p className="actions">
        <button type="button" className="primary" onClick={copy}>
          {copied ? 'Copied sync link' : 'Copy sync link'}
        </button>
        {canShare && (
          <button type="button" onClick={share}>
            Share link…
          </button>
        )}
      </p>
      {error && (
        <p className="warning" role="alert">
          {error}
        </p>
      )}
      <p className="note">
        Your bookmarks and reading progress stay in the URL fragment, so nothing is sent to a server.
      </p>
    </section>
  )
}

type SyncReceiverProps = {
  state: State | null
  problem: string | null
  incomingSync: IncomingSync
  onSync: (state: State) => Promise<boolean>
  onDismiss: () => void
  onRead: () => void
}

function SyncReceiver({ state, problem, incomingSync, onSync, onDismiss, onRead }: SyncReceiverProps) {
  const [busy, setBusy] = useState(false)

  if ('error' in incomingSync) {
    return (
      <div className="warning" role="alert">
        <p>{incomingSync.error} Nothing was changed.</p>
        <p className="actions">
          <button type="button" onClick={onDismiss}>
            Dismiss
          </button>
        </p>
      </div>
    )
  }

  if (!state) {
    return problem ? null : <p className="note">Opening browser storage…</p>
  }

  const incoming = incomingSync.state
  const matches = samePlace(state, incoming) && state.exportedAt === incoming.exportedAt
  const { added, removed } = compare(state, incoming.order)
  const olderExport =
    state.exportedAt !== null && incoming.exportedAt !== null && Date.parse(incoming.exportedAt) < Date.parse(state.exportedAt)
  const fewerViewed = incoming.viewed < state.viewed

  async function apply() {
    setBusy(true)
    await onSync(incoming)
    setBusy(false)
  }

  return (
    <div className="preview">
      <h2>Sync from link</h2>
      <dl>
        <dt>Bookmarks</dt>
        <dd>
          {incoming.order.length}
          {state.order.length > 0 && (added > 0 || removed > 0) ? ` (${added} new, ${removed} removed)` : ''}
        </dd>
        <dt>Progress</dt>
        <dd>
          {incoming.viewed} of {incoming.order.length} viewed
        </dd>
        {incoming.exportedAt && (
          <>
            <dt>Exported</dt>
            <dd>{new Date(incoming.exportedAt).toLocaleString()}</dd>
          </>
        )}
        {state.order.length > 0 && (
          <>
            <dt>This browser</dt>
            <dd>
              {state.viewed} of {state.order.length} viewed
            </dd>
          </>
        )}
      </dl>
      {matches && <p className="note">This browser already matches this sync link.</p>}
      {!matches && olderExport && (
        <p className="warning">
          This sync link has an older export ({new Date(incoming.exportedAt!).toLocaleString()}) than this browser (
          {new Date(state.exportedAt!).toLocaleString()}). Applying it will replace your current collection.
        </p>
      )}
      {!matches && fewerViewed && (
        <p className="warning">
          This sync link has fewer viewed bookmarks ({incoming.viewed}) than this browser ({state.viewed}). Applying it
          will overwrite your progress here.
        </p>
      )}
      {!matches && removed > 0 && (
        <p className="warning destructive">
          {countBookmarks(removed)} currently saved in this browser will be removed.
        </p>
      )}
      <p className="actions">
        {matches ? (
          <button
            type="button"
            className="primary"
            onClick={() => {
              onDismiss()
              if (state.order.length > 0) onRead()
            }}
          >
            {state.order.length > 0 ? 'Back to reader' : 'Dismiss'}
          </button>
        ) : (
          <>
            <button type="button" className="primary" onClick={apply} disabled={busy}>
              {busy ? 'Applying…' : 'Apply sync'}
            </button>
            <button type="button" onClick={onDismiss} disabled={busy}>
              Cancel
            </button>
          </>
        )}
      </p>
    </div>
  )
}

function BookmarkletLink() {
  const link = useRef<HTMLAnchorElement>(null)
  useEffect(() => link.current?.setAttribute('href', bookmarklet), [])
  return (
    <a ref={link} className="bookmarklet" title="Drag me to your bookmarks bar" onClick={(event) => event.preventDefault()}>
      Send to Resurface
    </a>
  )
}

type Loaded = { snapshot: Snapshot } | { error: string } | null

function load(data: unknown): Loaded {
  try {
    return { snapshot: parseSnapshot(data) }
  } catch (failure) {
    return { error: (failure as Error).message }
  }
}

function Importer({ state, problem, onImport }: Pick<Props, 'state' | 'problem' | 'onImport'>) {
  const [loaded, setLoaded] = useState<Loaded>(null)
  const box = useRef<HTMLDivElement>(null)
  const snapshot = loaded && 'snapshot' in loaded ? loaded.snapshot : null

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (event.origin !== X_ORIGIN || !event.source) return
      if (event.data?.kind === HANDOFF_HELLO) {
        ;(event.source as Window).postMessage({ kind: HANDOFF_READY }, X_ORIGIN)
      } else if (event.data?.kind === SNAPSHOT_KIND) {
        setLoaded(load(event.data))
        box.current?.scrollIntoView({ block: 'start' })
        window.focus()
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  return (
    <div className="importer" ref={box}>
      {!state && !problem && <p className="note">Opening browser storage…</p>}
      {loaded && 'error' in loaded && (
        <p className="warning" role="alert">
          {loaded.error} Nothing was imported.
        </p>
      )}
      {state && snapshot && (
        <Preview
          key={snapshot.exportedAt}
          state={state}
          snapshot={snapshot}
          onApply={async () => (await onImport(snapshot)) && setLoaded(null)}
          onCancel={() => setLoaded(null)}
        />
      )}
    </div>
  )
}

type PreviewProps = { state: State; snapshot: Snapshot; onApply: () => Promise<unknown>; onCancel: () => void }

function Preview({ state, snapshot, onApply, onCancel }: PreviewProps) {
  const [complete, setComplete] = useState(false)
  const [clear, setClear] = useState(false)
  const [busy, setBusy] = useState(false)
  const { added, removed } = compare(state, snapshot.ids)
  const clears = snapshot.ids.length === 0 && state.order.length > 0
  const older = state.exportedAt !== null && Date.parse(snapshot.exportedAt) < Date.parse(state.exportedAt)

  async function apply() {
    setBusy(true)
    await onApply()
    setBusy(false)
  }

  return (
    <div className="preview">
      <dl>
        <dt>Exported</dt>
        <dd>{new Date(snapshot.exportedAt).toLocaleString()}</dd>
        <dt>New</dt>
        <dd>{added}</dd>
        <dt>Kept</dt>
        <dd>{snapshot.ids.length - added}</dd>
        <dt>Removed</dt>
        <dd>{removed}</dd>
        <dt>Duplicates ignored</dt>
        <dd>{snapshot.duplicates}</dd>
      </dl>
      {older && (
        <p className="warning">
          This export is older than the last one you imported ({new Date(state.exportedAt!).toLocaleString()}). Applying
          it can bring back bookmarks you have since removed on X.
        </p>
      )}
      {removed > 0 && (
        <p className="warning destructive">
          {countBookmarks(removed)} will leave Resurface, along with {removed === 1 ? 'its' : 'their'} progress in this
          shuffle.
        </p>
      )}
      {clears && (
        <label className="check warning destructive">
          <input type="checkbox" checked={clear} onChange={(event) => setClear(event.target.checked)} /> This export has
          no bookmarks. Yes, empty my collection.
        </label>
      )}
      <label className="check">
        <input type="checkbox" checked={complete} onChange={(event) => setComplete(event.target.checked)} /> This export
        is my complete, current bookmark collection. Bookmarks missing from it should be removed.
      </label>
      <p className="actions">
        <button type="button" className="primary" onClick={apply} disabled={!complete || (clears && !clear) || busy}>
          {busy ? 'Applying…' : 'Apply import'}
        </button>
        <button type="button" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
      </p>
    </div>
  )
}

