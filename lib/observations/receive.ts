import 'server-only'
import { timingSafeEqual } from 'node:crypto'
import { parseUpload } from './validation'
import { StorageError, type ObservationStore } from '@/lib/storage/filesystem'

export const maxBodyBytes = 2 * 1024 * 1024
const maxReaders = 8
const readDeadlineMs = 15_000

class RequestError extends Error {
  constructor(readonly status: number, message: string) { super(message) }
}

async function readJson(request: Request): Promise<unknown> {
  const knownLength = request.headers.get('content-length')
  if (knownLength && /^\d+$/.test(knownLength) && Number(knownLength) > maxBodyBytes) {
    throw new RequestError(413, 'Upload exceeds byte limit')
  }
  const reader = request.body?.getReader()
  if (!reader) throw new RequestError(400, 'Invalid payload')
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    void reader.cancel().catch(() => {})
  }, readDeadlineMs)
  let complete = false
  try {
    const body = new Uint8Array(maxBodyBytes)
    let bytes = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (timedOut) throw new RequestError(408, 'Upload read timed out')
      if (done) break
      if (bytes + value.byteLength > maxBodyBytes) throw new RequestError(413, 'Upload exceeds byte limit')
      body.set(value, bytes)
      bytes += value.byteLength
    }
    complete = true
    const decoder = new TextDecoder('utf-8', { fatal: true })
    return JSON.parse(decoder.decode(body.subarray(0, bytes)))
  } catch (error) {
    if (error instanceof RequestError) throw error
    throw new RequestError(400, 'Invalid payload')
  } finally {
    clearTimeout(timer)
    if (!complete) void reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

function reply(status: number, error?: string) {
  return Response.json({ v: 1, ok: status === 200, ...(error ? { error } : {}), data: null }, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      ...(status === 401 ? { 'WWW-Authenticate': 'Bearer' } : {}),
      ...(status === 429 ? { 'Retry-After': '6' } : {}),
    },
  })
}

export function createUploadHandler(store: ObservationStore, { demo, uploadToken }: { demo: boolean; uploadToken: string }) {
  let readers = 0
  let tokens = 30
  let refill = Date.now()
  const expected = Buffer.from('Bearer ' + uploadToken)
  return async (request: Request) => {
    if (demo && !uploadToken) return reply(503, 'Demo upload admission is disabled')
    if (uploadToken) {
      const received = Buffer.from(request.headers.get('authorization') ?? '')
      if (received.length !== expected.length || !timingSafeEqual(received, expected)) return reply(401, 'Unauthorized')
    }
    if (demo) {
      const now = Date.now()
      tokens = Math.min(30, tokens + Math.max(0, now - refill) / 6000)
      refill = Math.max(refill, now)
      if (tokens < 1) return reply(429, 'Too many uploads')
      tokens--
    }
    const media = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
    const encoding = request.headers.get('content-encoding')?.trim().toLowerCase()
    if (media !== 'application/json' || (encoding && encoding !== 'identity')) {
      return reply(415, 'Use uncompressed application/json')
    }
    if (readers >= maxReaders) return reply(429, 'Too many concurrent uploads')
    readers++
    let upload
    try {
      upload = parseUpload(await readJson(request), demo)
      if (!upload) return reply(400, 'Invalid payload')
    } catch (error) {
      if (error instanceof RequestError) return reply(error.status, error.message)
      return reply(400, 'Invalid payload')
    } finally {
      readers--
    }
    try {
      await store.commit(upload)
      return reply(200)
    } catch (error) {
      if (error instanceof StorageError && error.code === 'busy') return reply(429, 'Too many pending uploads')
      const code = error instanceof StorageError ? error.code : 'filesystem-error'
      console.warn('upload-storage:', code)
      return reply(503, 'Storage unavailable')
    }
  }
}
