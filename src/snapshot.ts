export const SNAPSHOT_KIND = 'resurface-bookmark-snapshot'
export const SNAPSHOT_VERSION = 1
export const IMPORT_PREFIX = '#import='
export const MAX_IMPORT_HASH_LENGTH = 512 * 1024

export type Snapshot = { exportedAt: string; ids: string[]; duplicates: number }

export type IncomingImport = { snapshot: Snapshot } | { error: string }

// Remove the fragment before parsing it, including malformed or oversized imports.
export function consumeImportHash(
  location: Pick<Location, 'hash' | 'pathname' | 'search'>,
  history: Pick<History, 'replaceState'>,
): IncomingImport | null {
  const { hash, pathname, search } = location
  if (!hash.startsWith(IMPORT_PREFIX)) return null
  history.replaceState(null, '', pathname + search)
  if (hash.length > MAX_IMPORT_HASH_LENGTH) return { error: 'This import is too large to open in a tab.' }
  let data: unknown
  try {
    data = JSON.parse(decodeURIComponent(hash.slice(IMPORT_PREFIX.length)))
  } catch {
    return { error: 'This import link is incomplete or damaged. Run Send to Resurface again.' }
  }
  try {
    return { snapshot: parseSnapshot(data) }
  } catch (failure) {
    return { error: (failure as Error).message }
  }
}

type Unchecked = { kind?: unknown; version?: unknown; status?: unknown; exportedAt?: unknown; count?: unknown; bookmarks?: unknown }

export function parseSnapshot(received: unknown): Snapshot {
  const data = received as Unchecked | null
  if (data?.kind !== SNAPSHOT_KIND) throw new Error('This is not a Resurface bookmark import.')
  if (data.version !== SNAPSHOT_VERSION) {
    throw new Error("Resurface can't read this import format. Replace the old Send to Resurface bookmark with the current one.")
  }
  if (data.status !== 'complete') throw new Error("This import isn't marked complete. Run Send to Resurface again.")
  const { exportedAt } = data
  if (typeof exportedAt !== 'string' || Number.isNaN(Date.parse(exportedAt)) || new Date(exportedAt).toISOString() !== exportedAt) {
    throw new Error("This import doesn't have a valid export time.")
  }
  if (!Array.isArray(data.bookmarks) || data.count !== data.bookmarks.length) {
    throw new Error("This import's bookmark count doesn't match its contents.")
  }
  const ids: string[] = data.bookmarks.map((bookmark: { id?: unknown } | null, index: number) => {
    if (typeof bookmark?.id !== 'string' || !/^\d+$/.test(bookmark.id)) {
      throw new Error(`Bookmark ${index + 1} doesn't have a valid post ID.`)
    }
    return bookmark.id
  })
  const unique = [...new Set(ids)]
  return { exportedAt, ids: unique, duplicates: ids.length - unique.length }
}
