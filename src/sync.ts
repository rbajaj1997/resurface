import type { State } from './cycle'

export const SYNC_PREFIX = '#sync='

export type IncomingSync = { state: State } | { error: string }

const VERSION = 1
const HEADER_BYTES = 21
const CHECKSUM_BYTES = 4
const MAX_ID = (1n << 64n) - 1n
const CORRUPT = 'This sync link is incomplete or corrupted. Copy the full link again.'

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
  return value >>> 0
})

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192))
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(text: string): Uint8Array {
  if (!text || !/^[A-Za-z0-9_-]+$/.test(text)) throw new Error(CORRUPT)
  const padded = text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4)
  let binary: string
  try {
    binary = atob(padded)
  } catch {
    throw new Error(CORRUPT)
  }
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index)
  return bytes
}

export function encodeState(state: State): Uint8Array {
  const count = state.order.length
  const parsed = state.exportedAt === null ? null : Date.parse(state.exportedAt)
  if (parsed !== null && Number.isNaN(parsed)) throw new Error('The saved export time is invalid.')
  const bytes = new Uint8Array(HEADER_BYTES + count * 8 + CHECKSUM_BYTES)
  const view = new DataView(bytes.buffer)
  view.setUint8(0, VERSION)
  view.setBigInt64(1, parsed === null ? -1n : BigInt(parsed))
  view.setUint32(9, count)
  view.setUint32(13, state.viewed)
  view.setUint32(17, state.position)
  for (let index = 0; index < count; index++) {
    const id = BigInt(state.order[index])
    if (id < 0n || id > MAX_ID) throw new Error('A bookmark ID could not be encoded.')
    view.setBigUint64(HEADER_BYTES + index * 8, id)
  }
  const payloadEnd = HEADER_BYTES + count * 8
  view.setUint32(payloadEnd, crc32(bytes.subarray(0, payloadEnd)))
  return bytes
}

export function decodeState(bytes: Uint8Array): State {
  if (bytes.length < HEADER_BYTES + CHECKSUM_BYTES) throw new Error(CORRUPT)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const payloadEnd = bytes.length - CHECKSUM_BYTES
  if (crc32(bytes.subarray(0, payloadEnd)) !== view.getUint32(payloadEnd)) throw new Error(CORRUPT)
  const version = view.getUint8(0)
  if (version !== VERSION) {
    throw new Error(`This sync link uses format version ${version}, which this version of Resurface can't read.`)
  }
  const exportedAtMs = view.getBigInt64(1)
  const count = view.getUint32(9)
  const viewed = view.getUint32(13)
  const position = view.getUint32(17)
  if (payloadEnd !== HEADER_BYTES + count * 8) throw new Error(CORRUPT)
  if (position > viewed || viewed > count) throw new Error('This sync link has invalid reading progress.')
  let exportedAt: string | null = null
  if (exportedAtMs !== -1n) {
    const ms = Number(exportedAtMs)
    if (!Number.isSafeInteger(ms) || Number.isNaN(new Date(ms).getTime())) {
      throw new Error('This sync link has an invalid export time.')
    }
    exportedAt = new Date(ms).toISOString()
  }
  const order: string[] = []
  const seen = new Set<string>()
  for (let index = 0; index < count; index++) {
    const id = view.getBigUint64(HEADER_BYTES + index * 8).toString()
    if (seen.has(id)) throw new Error('This sync link contains duplicate bookmarks.')
    seen.add(id)
    order.push(id)
  }
  return { order, viewed, position, exportedAt }
}

export function createSyncUrl(state: State): string {
  return `${location.origin}${location.pathname}${SYNC_PREFIX}${toBase64Url(encodeState(state))}`
}

export function parseSyncHash(hash: string): IncomingSync | null {
  if (!hash.startsWith(SYNC_PREFIX)) return null
  try {
    return { state: decodeState(fromBase64Url(hash.slice(SYNC_PREFIX.length))) }
  } catch (failure) {
    return { error: failure instanceof Error ? failure.message : CORRUPT }
  }
}

export async function copySyncLink(state: State): Promise<boolean> {
  const url = createSyncUrl(state)
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url)
      return true
    }
  } catch {
    void 0
  }
  try {
    const area = document.createElement('textarea')
    area.value = url
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.append(area)
    area.select()
    const copied = document.execCommand('copy')
    area.remove()
    return copied
  } catch {
    return false
  }
}
