import { mkdir, mkdtemp, readdir, readFile, rm, symlink, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { uploadSchema } from '@/docs/server-build/contract'
import normal from '@/docs/server-build/fixtures/normal.upload.json'
import { loadDashboard } from '@/lib/insights/dashboard'
import { createUploadHandler } from '@/lib/observations/receive'
import { ObservationStore } from '@/lib/storage/filesystem'

const io = vi.hoisted(() => ({
  reads: [] as string[],
  deletes: [] as string[],
  failDelete: '',
  beforeRename: undefined as (() => Promise<void>) | undefined,
}))
vi.mock('node:fs/promises', async importOriginal => {
  const fs = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...fs,
    async readFile(...args: Parameters<typeof fs.readFile>) {
      io.reads.push(String(args[0]))
      return fs.readFile(...args)
    },
    async rm(...args: Parameters<typeof fs.rm>) {
      const file = String(args[0])
      if (file.endsWith('.json')) io.deletes.push(file)
      if (file === io.failDelete) throw Object.assign(new Error('access denied'), { code: 'EACCES' })
      return fs.rm(...args)
    },
    async rename(source: string, destination: string) {
      if (path.basename(source).startsWith('.piyuo-')) await io.beforeRename?.()
      return fs.rename(source, destination)
    },
  }
})

const sample = uploadSchema.parse(normal)
function uploadOn(date: string, minute = 0) {
  const [year, month, day] = date.split('-').map(Number)
  return { ...sample, observations: [{ ...sample.observations[0], year, month, day, minute }] }
}

let root: string
function dailyFile(date: string, name = date + '.json') {
  return path.join(root, sample.deviceId, name)
}

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'piyuo-railway-'))
  vi.stubEnv('RAILWAY_REPLICA_ID', undefined)
  vi.stubEnv('NEXT_PHASE', undefined)
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-26T00:00:00Z'))
})

afterEach(async () => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  io.reads.length = 0
  io.deletes.length = 0
  io.failDelete = ''
  io.beforeRename = undefined
  await rm(root, { recursive: true, force: true })
})

function startRailway() {
  vi.stubEnv('NODE_ENV', 'production')
  vi.stubEnv('RAILWAY_REPLICA_ID', 'test-replica')
  return new ObservationStore(root)
}

it('keeps older business dates outside Railway and skips cleanup in tests and builds', async () => {
  vi.stubEnv('NODE_ENV', 'production')
  const upload = uploadOn('2026-06-01')
  await new ObservationStore(root).commit(upload)
  const file = dailyFile('2026-06-01')
  expect((await new ObservationStore(root).list()).files[0].daily.records[0].observation).toEqual(upload.observations[0])

  const build = startRailway()
  vi.stubEnv('NEXT_PHASE', 'phase-production-build')
  expect((await build.list()).files).toHaveLength(1)
  vi.stubEnv('NEXT_PHASE', undefined)
  vi.stubEnv('NODE_ENV', 'test')
  expect((await new ObservationStore(root).list()).files).toHaveLength(1)
  expect(JSON.parse(await readFile(file, 'utf8')).businessDate).toBe('2026-06-01')
  expect(io.deletes).toEqual([])
})

it('prunes by filename at startup without reading expired payloads or using modification times', async () => {
  const store = new ObservationStore(root)
  await store.commit(uploadOn('2026-12-18'))
  await store.commit(uploadOn('2026-12-19'))
  await store.commit(uploadOn('2026-12-26'))
  const expired = dailyFile('2026-12-18')
  const cutoff = dailyFile('2026-12-19')
  await writeFile(expired, 'corrupt JSON can still expire')
  await utimes(expired, new Date('2026-12-26'), new Date('2026-12-26'))
  await utimes(cutoff, new Date('2020-01-01'), new Date('2020-01-01'))
  const shortDate = dailyFile('2026-12-17', '24.json')
  const invalid = dailyFile('2026-02-30')
  const unrelated = dailyFile('2026-12-18', 'metadata.json')
  const nested = path.join(root, sample.deviceId, 'archive', '2026-02-28.json')
  const link = dailyFile('2026-12-16')
  await mkdir(path.dirname(nested), { recursive: true })
  for (const file of [shortDate, invalid, unrelated, nested]) await writeFile(file, 'keep by filename rules')
  await symlink(unrelated, link)

  io.reads.length = 0
  const railway = startRailway()
  await railway.initialize()
  expect(io.reads).toEqual([])
  expect(io.deletes).toEqual([expired])
  await expect(readFile(expired)).rejects.toMatchObject({ code: 'ENOENT' })
  for (const file of [shortDate, invalid, unrelated, nested, link]) {
    expect(await readFile(file, 'utf8')).toBe('keep by filename rules')
  }
  expect((await railway.list()).files.map(({ daily }) => daily.businessDate).sort()).toEqual(['2026-12-19', '2026-12-26'])
})

it('runs later cleanup within the upload queue and leaves committed data intact on deletion failure', async () => {
  const railway = startRailway()
  await railway.commit(uploadOn('2026-12-19'))
  const expired = dailyFile('2026-12-19')
  const entered = Promise.withResolvers<void>()
  const resume = Promise.withResolvers<void>()
  io.beforeRename = async () => {
    entered.resolve()
    await resume.promise
  }
  const first = railway.commit(uploadOn('2026-12-19', 5))
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  try {
    await Promise.race([entered.promise, first.then(() => { throw new Error('upload did not reach rename') })])
    vi.setSystemTime(new Date('2026-12-27T00:00:00Z'))
    io.failDelete = expired
    const next = railway.commit(uploadOn('2026-12-27'))
    expect(io.deletes).toEqual([])
    resume.resolve()
    await expect(first).resolves.toBe(1)
    await expect(next).resolves.toBe(1)
    expect(io.deletes).toEqual([expired])
    expect(warn).toHaveBeenCalledWith('storage-railway-cleanup: filesystem-error', 1)
    expect(JSON.parse(await readFile(expired, 'utf8')).records).toHaveLength(2)

    io.failDelete = ''
    await railway.commit(uploadOn('2026-12-27', 5))
    expect(io.deletes).toEqual([expired])
    vi.setSystemTime(new Date('2026-12-28T00:00:00Z'))
    await railway.commit(uploadOn('2026-12-28'))
    await expect(readFile(expired)).rejects.toMatchObject({ code: 'ENOENT' })
    expect(JSON.parse(await readFile(dailyFile('2026-12-27'), 'utf8')).records).toHaveLength(2)
  } finally {
    resume.resolve()
    await first
  }
})

it('removes fully expired devices, rejects historical uploads, and leaves bundled sample data intact', async () => {
  const local = new ObservationStore(root)
  const expired = uploadOn('2026-12-18')
  await local.commit(expired)
  const bundled = await loadDashboard({ source: 'sample' }, false, local)
  const railway = startRailway()
  expect(await loadDashboard({}, false, railway)).toMatchObject({ devices: [], selection: null, incomplete: false })
  expect(await readdir(root)).toEqual([])
  const post = createUploadHandler(railway)
  const send = (payload: typeof sample) => post(new Request('http://localhost/api/upload', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  }))
  const response = await send(expired)
  expect(response.status).toBe(400)
  expect(await response.json()).toEqual({
    v: 1, ok: false, error: 'Observation date is outside this server’s retention window', data: null,
  })
  expect(await readdir(root)).toEqual([])
  expect((await send(uploadOn('2026-12-19'))).status).toBe(200)
  expect((await railway.list()).files.map(({ daily }) => daily.businessDate)).toEqual(['2026-12-19'])
  const sampleAfterCleanup = await loadDashboard({ source: 'sample', device: sample.deviceId }, false, railway)
  expect(sampleAfterCleanup.devices).toEqual(bundled.devices)
  expect(sampleAfterCleanup.selection?.primary).toEqual(bundled.selection?.primary)
})
