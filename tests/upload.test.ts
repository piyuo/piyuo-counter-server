import { mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import normal from '@/docs/server-build/fixtures/normal.upload.json'
import completeDay from '@/docs/server-build/fixtures/complete-day.upload.json'
import fixtures from '@/docs/server-build/fixtures/compatibility.json'
import businessTime from '@/docs/server-build/fixtures/business-time.json'
import protocol from '@/docs/server-build/fixtures/protocol.json'
import { uploadSchema } from '@/docs/server-build/contract'
import { createUploadHandler } from '@/lib/observations/receive'
import { ObservationStore } from '@/lib/storage/filesystem'
import { parseUpload } from '@/lib/observations/validation'

const io = vi.hoisted(() => ({
  failRename: false,
  failStagedFile: null as 'writeFile' | 'sync' | null,
  beforeRename: null as ((temporary: string) => Promise<void>) | null,
}))
vi.mock('node:fs/promises', async importOriginal => {
  const fs = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...fs,
    async open(...args: Parameters<typeof fs.open>) {
      const handle = await fs.open(...args)
      if (args[1] === 'wx' && io.failStagedFile) {
        vi.spyOn(handle, io.failStagedFile).mockRejectedValueOnce(
          Object.assign(new Error('mock staged file error'), { code: 'EIO' }),
        )
      }
      return handle
    },
    async rename(temporary: string, destination: string) {
      if (io.failRename) throw Object.assign(new Error('mock disk error'), { code: 'EIO' })
      await io.beforeRename?.(temporary)
      return fs.rename(temporary, destination)
    },
  }
})

let root: string
let store: ObservationStore
let post: ReturnType<typeof createUploadHandler>
const valid = uploadSchema.parse(normal)
const endpoint = 'http://localhost/api/upload'
const maxBodyBytes = 8_388_608
const headers = { 'Content-Type': 'application/json' }
function request(body: unknown, extra: Record<string, string> = {}) {
  return new Request(endpoint, { method: 'POST', headers: { ...headers, ...extra }, body: JSON.stringify(body) })
}
function filename(id = valid.deviceId) {
  return path.join(root, id, '2026-07-13.json')
}

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'piyuo-upload-'))
  store = new ObservationStore(root)
  post = createUploadHandler(store)
})
afterEach(async () => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  io.failRename = false
  io.failStagedFile = null
  io.beforeRename = null
  await rm(root, { recursive: true, force: true })
})

it('matches the request and acknowledgment fixtures, including a no-op empty upload', async () => {
  expect(await (await post(request({ ...normal, observations: [] }))).json()).toEqual({ v: 1, ok: true, data: null })
  expect(await readdir(root)).toEqual([])
  const result = await post(request(normal))
  const expected = protocol.find(entry => entry.id === 'committed')!
  expect(result.status).toBe(expected.status)
  expect(await result.text()).toBe(expected.body)
  const invalid = await post(request(fixtures.ingest.rejectedMixedDate))
  const rejected = protocol.find(entry => entry.id === 'invalid-request')!
  expect(invalid.status).toBe(rejected.status)
  expect(await invalid.text()).toBe(rejected.body)
})

it('validates the entire payload and projects unknown fields at every level', async () => {
  const [row] = valid.observations
  const invalidRows = [
    { ...row, frameCount: '2' }, { ...row, coveredSeconds: null }, { ...row, isWeekend: null },
    { ...row, minute: 4 }, { ...row, hour: 24 }, { ...row, year: 0 },
    { ...row, month: 2, day: 29, year: 2026 }, { ...row, month: 2, day: 29, year: 2100 },
    { ...row, areas: [] }, { ...row, areas: [row.areas[0], row.areas[0]] },
    { ...row, areas: [{ ...row.areas[0], entry: 1 }] },
    { ...row, areas: [{ ...row.areas[0], dwellHistogram: [0] }] },
    { ...row, areas: [{ ...row.areas[0], dwellHistogram: Array(8).fill(0) }] },
    { ...row, areas: [{ ...row.areas[0], dwellSumSeconds: Number.MAX_SAFE_INTEGER + 1 }] },
  ]
  for (const observation of invalidRows) {
    expect((await post(request({ ...valid, observations: [row, observation] }))).status).toBe(400)
  }
  for (const fields of [
    { schema: 1 }, { deviceId: '../outside' }, { deviceId: valid.deviceId.toUpperCase() },
    { assignId: null }, { observations: Array(1009).fill(row) },
  ]) expect((await post(request({ ...valid, ...fields }))).status).toBe(400)
  expect(await readdir(root)).toEqual([])
  for (const year of [1, 2000, 2024, 9999]) {
    expect(parseUpload({ ...valid, observations: [{ ...row, year, month: 2, day: year % 4 ? 28 : 29 }] })).not.toBeNull()
  }
  expect(await store.commit(parseUpload({
    ...valid, unknown: 'envelope',
    observations: [{ ...row, unknown: 'row', areas: row.areas.map(area => ({ ...area, unknown: 'area' })) }],
  })!)).toBe(1)
  expect(await readFile(filename(), 'utf8')).not.toContain('unknown')
})

it('bounds media type, UTF-8, size and read time before any write', async () => {
  expect((await post(request(normal, { 'Content-Type': 'text/plain' }))).status).toBe(415)
  expect((await post(request(normal, { 'Content-Encoding': 'gzip' }))).status).toBe(415)
  expect((await post(request(normal, { 'Content-Length': String(maxBodyBytes + 1) }))).status).toBe(413)
  expect((await post(new Request(endpoint, { method: 'POST', headers, body: Buffer.from([0xff]) }))).status).toBe(400)
  expect((await post(new Request(endpoint, { method: 'POST', headers, body: '{' }))).status).toBe(400)
  const stream = new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(maxBodyBytes + 1)); controller.close() } })
  expect((await post(new Request(endpoint, { method: 'POST', headers: { ...headers, 'Content-Length': '1' }, body: stream, duplex: 'half' } as RequestInit))).status).toBe(413)
  vi.useFakeTimers()
  const stalled = new ReadableStream({ start() {} })
  const pending = post(new Request(endpoint, { method: 'POST', headers, body: stalled, duplex: 'half' } as RequestInit))
  await vi.advanceTimersByTimeAsync(15_000)
  expect((await pending).status).toBe(408)
  expect(await readdir(root)).toEqual([])
})

const multibyteLabel = '界'.repeat(42) + 'é'
const fullDay = uploadSchema.parse(completeDay)

function withAreas(customCount: number) {
  return fullDay.observations.map(row => ({
    ...row,
    areas: [
      row.areas[0],
      ...Array.from({ length: customCount }, (_, index) => ({
        ...valid.observations[0].areas[1],
        areaId: index + 1,
        areaName: multibyteLabel,
      })),
    ],
  }))
}

it('accepts routine, catch-up and two-target uploads', async () => {
  const rows = withAreas(2)
  const twoTargets = rows.flatMap(row => [row, { ...row, target: 'vehicle' }])
  const cases = [
    { rows: rows.slice(0, 12), day: 12, bytes: 17_741 },
    { rows, day: 13, bytes: 424_135 },
    { rows: twoTargets, day: 14, bytes: 848_479 },
  ]

  for (const example of cases) {
    const payload = {
      ...fullDay,
      observations: example.rows.map(row => ({ ...row, day: example.day })),
    }
    expect(Buffer.byteLength(JSON.stringify(payload))).toBe(example.bytes)
    expect((await post(request(payload))).status).toBe(200)
  }

  const counts = Object.fromEntries((await store.list()).files.map(({ daily }) => [
    daily.businessDate,
    daily.records.length,
  ]))
  expect(counts).toEqual({ '2026-07-12': 12, '2026-07-13': 288, '2026-07-14': 576 })
})

it('accepts an unsplit 32-area day', async () => {
  const observations = withAreas(31)
  const payload = { ...fullDay, observations }
  expect(Buffer.byteLength(JSON.stringify(payload))).toBe(4_339_207)
  expect((await post(request(payload))).status).toBe(200)

  const { files: [{ daily }] } = await store.list()
  expect(daily.records.map(record => record.observation)).toEqual(observations)
})

it('rejects an oversize day and accepts bounded chunks and resends', async () => {
  const people = withAreas(31)
  const vehicles = people.map(observation => ({ ...observation, target: 'vehicle' as const }))
  const observations = [...people, ...vehicles]
  const payload = { ...fullDay, observations }
  expect(Buffer.byteLength(JSON.stringify(payload))).toBeGreaterThan(maxBodyBytes)
  expect((await post(request(payload))).status).toBe(413)
  expect(await readdir(root)).toEqual([])

  const firstChunk = { ...payload, assignId: 'first', observations: people }
  expect(await (await post(request(firstChunk))).json()).toEqual({ v: 1, ok: true, data: null })
  const original = (await store.list()).files[0].daily.records

  // Simulate a resend after a lost acknowledgment, with a changed observation at the boundary.
  const repeated = { ...people[287], frameCount: people[287].frameCount + 1 }
  const retryChunk = { ...payload, assignId: 'retry', observations: [repeated, ...vehicles] }
  expect(Buffer.byteLength(JSON.stringify(retryChunk))).toBeLessThanOrEqual(maxBodyBytes)
  expect((await post(request(retryChunk))).status).toBe(200)
  expect((await post(request(firstChunk))).status).toBe(200)

  const { files: [{ daily }] } = await store.list()
  expect(daily.records.slice(0, people.length)).toEqual(original)
  expect(daily.records[287].assignId).toBe('first')
  expect(daily.records.map(record => record.observation)).toEqual(observations)
})

it('allows exactly the UTF-8 body limit and rejects the next byte', async () => {
  const payload = { ...valid, padding: multibyteLabel }
  const remaining = maxBodyBytes - Buffer.byteLength(JSON.stringify(payload))
  payload.padding += 'x'.repeat(remaining)
  expect((await post(request(payload))).status).toBe(200)

  const original = await readFile(filename())
  payload.padding += 'x'
  expect(JSON.stringify(payload).length).toBeLessThan(maxBodyBytes)
  expect((await post(request(payload))).status).toBe(413)
  expect(await readFile(filename())).toEqual(original)
})

it('bounds decoded UTF-8 fields even when the enclosing body fits', async () => {
  const [observation] = withAreas(2)
  const maximumId = '界'.repeat(85) + 'x'
  const payload = { ...fullDay, projectId: maximumId, assignId: maximumId, observations: [observation] }

  for (const oversized of [
    { ...payload, projectId: maximumId + 'x' },
    { ...payload, assignId: maximumId + 'x' },
    {
      ...payload,
      observations: [{
        ...observation,
        areas: observation.areas.map(area => ({ ...area, areaName: multibyteLabel + 'x' })),
      }],
    },
  ]) {
    expect((await post(request(oversized))).status).toBe(400)
    expect(await readdir(root)).toEqual([])
  }
  expect((await post(request(payload))).status).toBe(200)
})

it('preserves first observations, sorted targets and the midnight split', async () => {
  const expected = fixtures.ingest
  for (const [index, payload] of expected.requestsInOrder.entries()) {
    expect(await store.commit(uploadSchema.parse(payload))).toBe(expected.expectedInsertedCounts[index])
  }
  const { files: restored } = await new ObservationStore(root).list()
  const observations = Object.fromEntries(restored.map(({ daily }) => [daily.businessDate, daily.records.map(row => row.observation)]))
  expect(observations).toEqual(expected.expectedObservationsByDate)
})

it('deduplicates the repeated fall-back slot in the scheduler fixture', async () => {
  for (const payload of businessTime.fallBack.requestsInOrder) expect((await post(request(payload))).status).toBe(200)
  expect((await store.list()).files.flatMap(({ daily }) => daily.records.map(row => row.observation)))
    .toEqual(businessTime.fallBack.expectedRetained)
})

it('serializes concurrent conflicting requests and keeps the first metadata on retry', async () => {
  const original = { ...valid, assignId: 'first' }
  const changed = {
    ...valid, assignId: 'second',
    observations: valid.observations.map(row => ({
      ...row, areas: row.areas.map(area => ({ ...area, passBy: 999 })),
    })),
  }
  const latestReceipt = Date.parse('2026-12-26T00:00:00Z')
  const results = await Promise.all([store.commit(original, latestReceipt - 1000), store.commit(changed, latestReceipt)])
  expect(results).toEqual([1, 0])
  const { files: [{ daily }] } = await new ObservationStore(root).list()
  expect(daily.records[0].observation).toEqual(valid.observations[0])
  expect(daily.records[0].assignId).toBe('first')
  expect(daily.lastAcceptedAtUtc).toBe('2026-12-25T23:59:59.000Z')
  expect(daily.records[0]).not.toHaveProperty('firstReceivedAtUtc')
})

it('handles concurrent HTTP deliveries and a retry after the client loses the acknowledgment', async () => {
  const responses = await Promise.all(Array.from({ length: 5 }, () => post(request(valid))))
  expect(responses.map(response => response.status)).toEqual(Array(5).fill(200))
  const { files: [{ daily: initial }] } = await store.list()
  expect(initial.records).toHaveLength(1)
  const restarted = createUploadHandler(new ObservationStore(root))
  expect((await restarted(request(valid))).status).toBe(200)
  expect((await store.list()).files[0].daily.records).toEqual(initial.records)
})

it('removes process-generated orphan files at startup without deleting unrelated files', async () => {
  await store.commit(valid)
  const directory = path.dirname(filename())
  const orphan = path.join(directory, '.piyuo-64e9c1d8-0554-4c70-a9cb-004e44ad2014.tmp')
  const unrelated = path.join(directory, 'operator-backup.tmp')
  await writeFile(orphan, 'partial')
  await writeFile(unrelated, 'backup')
  const restarted = new ObservationStore(root)
  await restarted.initialize()
  expect((await readdir(directory)).sort()).toEqual(['2026-07-13.json', 'operator-backup.tmp'])
  expect((await restarted.list()).files[0].daily.records).toHaveLength(1)
})

it('exposes the complete old day while a replacement is staged and the complete new day after rename', async () => {
  await store.commit(valid)
  const reader = new ObservationStore(root)
  const original = await reader.list()
  expect(original.files).toHaveLength(1)
  expect(original.files[0].daily.records.map(record => record.observation)).toEqual(valid.observations)
  const nextRow = { ...valid.observations[0], minute: 5 }
  const staged = Promise.withResolvers<string>()
  const resume = Promise.withResolvers<void>()
  io.beforeRename = async temporary => {
    staged.resolve(temporary)
    await resume.promise
  }

  const replacement = post(request({ ...valid, observations: [nextRow] }))
  try {
    const temporary = await Promise.race([
      staged.promise,
      replacement.then(response => { throw new Error('Upload finished before rename gate: ' + response.status) }),
    ])
    const bytes = await readFile(temporary)
    const daily = JSON.parse(bytes.toString()) as typeof original.files[number]['daily']
    expect(daily.records.map(record => record.observation)).toEqual([...valid.observations, nextRow])
    expect(await reader.list()).toEqual(original)

    resume.resolve()
    expect((await replacement).status).toBe(200)
    expect(await reader.list()).toEqual({ files: [{ daily, bytes: bytes.length, modifiedAt: expect.any(Number) }], unavailable: [] })
  } finally {
    resume.resolve()
    await replacement
  }
})

it.each(['writeFile', 'sync'] as const)('preserves the committed day and allows retry after staged %s fails', async operation => {
  await store.commit(valid)
  const original = await readFile(filename())
  const nextRow = { ...valid.observations[0], minute: 5 }
  const upload = { ...valid, observations: [nextRow] }

  io.failStagedFile = operation
  expect((await post(request(upload))).status).toBe(503)
  expect(await readFile(filename())).toEqual(original)
  expect(await readdir(path.dirname(filename()))).toEqual(['2026-07-13.json'])

  io.failStagedFile = null
  expect((await post(request(upload))).status).toBe(200)
  const { files: [{ daily }] } = await store.list()
  expect(daily.records.map(record => record.observation)).toEqual([...valid.observations, nextRow])
})

it('keeps the original on rename failure and refuses to overwrite corrupt files', async () => {
  await store.commit(valid)
  const original = await readFile(filename(), 'utf8')
  const next = { ...valid, observations: [{ ...valid.observations[0], minute: 5 }] }
  io.failRename = true
  expect((await post(request(next))).status).toBe(503)
  expect(await readFile(filename(), 'utf8')).toBe(original)
  expect(await readdir(path.dirname(filename()))).toEqual(['2026-07-13.json'])
  io.failRename = false
  expect((await post(request(next))).status).toBe(200)
  await writeFile(filename(), '{corrupt')
  expect((await post(request(valid))).status).toBe(503)
  expect((await store.list()).unavailable).toEqual([{ deviceId: valid.deviceId, date: '2026-07-13', code: 'invalid-day', bytes: 8 }])
  expect(await readFile(filename(), 'utf8')).toBe('{corrupt')
})

it('rejects symlink device directories and final files', async () => {
  await symlink(root, path.join(root, valid.deviceId))
  expect((await post(request(valid))).status).toBe(503)
  await rm(path.join(root, valid.deviceId))
  await store.commit(valid)
  const source = path.join(root, 'outside.json')
  await writeFile(source, 'untouched')
  await rm(filename())
  await symlink(source, filename())
  expect((await post(request(valid))).status).toBe(503)
  expect(await readFile(source, 'utf8')).toBe('untouched')
})

it('accepts uploads without a token and enforces the shared rate limit', async () => {
  expect((await post(request({ ...valid, assignId: 'x'.repeat(257) }))).status).toBe(400)
  for (let index = 0; index < 29; index++) {
    expect((await post(request({ ...valid, observations: [] }))).status).toBe(200)
  }
  const throttled = await post(request(valid))
  expect(throttled.status).toBe(429)
  expect(throttled.headers.get('Retry-After')).toBe('6')
})
