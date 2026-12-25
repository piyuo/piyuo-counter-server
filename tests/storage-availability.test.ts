import { lstat, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { uploadSchema } from '@/docs/server-build/contract'
import normal from '@/docs/server-build/fixtures/normal.upload.json'
import { loadDashboard } from '@/lib/insights/dashboard'
import { ObservationStore, type DailyFile } from '@/lib/storage/filesystem'

const io = vi.hoisted(() => ({ reads: 0, deniedRead: '', deniedStat: '' }))
vi.mock('node:fs/promises', async importOriginal => {
  const fs = await importOriginal<typeof import('node:fs/promises')>()
  const denied = () => Object.assign(new Error('private path and metadata'), { code: 'EACCES' })
  return {
    ...fs,
    async readFile(...args: Parameters<typeof fs.readFile>) {
      io.reads++
      if (args[0] === io.deniedRead) throw denied()
      return fs.readFile(...args)
    },
    async lstat(...args: Parameters<typeof fs.lstat>) {
      if (args[0] === io.deniedStat) throw denied()
      return fs.lstat(...args)
    },
  }
})

const upload = uploadSchema.parse(normal)
const row = upload.observations[0]
const [scene, area] = row.areas
const week = 7 * 86400000
const device = (i: number) => '00000000-0000-4000-8000-' + String(i).padStart(12, '0')
const alias = (i: number) => 'device-' + String(i).padStart(32, '0')
const date = (day: number) => '2026-07-' + String(day).padStart(2, '0')
const filename = (id: string, day: number) => path.join(root, id, '2026/07', date(day).slice(-2) + '.json')
let root: string

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'piyuo-storage-'))
})

afterEach(async () => {
  io.deniedRead = ''
  io.deniedStat = ''
  vi.restoreAllMocks()
  await rm(root, { recursive: true, force: true })
})

it('bounds reads and parses while preserving device, date, area, target and demo alias selection', async () => {
  const timestamp = new Date().toISOString()
  for (let i = 1; i <= 4; i++) {
    const id = device(i)
    await mkdir(path.dirname(filename(id, 1)), { recursive: true })
    for (let day = 1; day <= 30; day++) {
      const daily = {
        fileVersion: 1, schema: 2, deviceId: id, businessDate: date(day),
        lastAcceptedAtUtc: timestamp, publicAlias: alias(i),
        records: [{
          observation: {
            ...row, day, target: day >= 29 ? 'vehicle' : 'people',
            areas: [scene, { ...area, areaName: day === 28 ? 'Latest label' : 'Earlier label' }],
          },
          firstReceivedAtUtc: timestamp,
        }],
      } satisfies DailyFile
      await writeFile(filename(id, day), JSON.stringify(daily))
    }
  }
  const privateStore = new ObservationStore(root, false)
  const demoStore = new ObservationStore(root, true)
  await demoStore.initialize()
  const parses = vi.spyOn(JSON, 'parse')
  async function measure<T>(read: () => Promise<T>, count: number) {
    io.reads = 0
    parses.mockClear()
    const result = await read()
    expect(io.reads).toBe(count)
    expect(parses.mock.calls.filter(([body]) => typeof body === 'string' && body.startsWith('{"fileVersion":1,'))).toHaveLength(count)
    return result
  }
  await measure(() => privateStore.list(), 120)
  const search = { device: device(3), date: date(14), target: 'people', area: String(area.areaId), comparison: 'week' }
  const { devices, selection } = await measure(() => loadDashboard(search, false, privateStore, false), 30)
  expect(devices.map(item => item.key)).toEqual([device(1), device(2), device(3), device(4)])
  expect(selection).toMatchObject({
    date: date(14), comparisonDate: date(7), area: area.areaId, targets: ['people', 'vehicle'],
    areaOptions: [[0, 'Entire Scene'], [area.areaId, 'Latest label']],
    primary: [{ day: 14 }], previous: [{ day: 7 }],
  })
  expect(selection?.dates).toHaveLength(28)
  const sceneSearch = { ...search, area: '0' }
  const detail = await measure(() => loadDashboard(sceneSearch, true, privateStore, false), 1)
  expect(detail.selection?.primary).toEqual(selection?.primary)
  const demoSearch = { ...sceneSearch, device: alias(3) }
  const demo = await measure(() => loadDashboard(demoSearch, true, demoStore, true), 4)
  expect(demo.selection?.device.key).toBe(alias(3))
  expect(demo.selection?.primary[0].areas.map(item => item.areaName)).toEqual(['Entire Scene', 'Area ' + area.areaId])
  const demoDashboard = await loadDashboard({ ...demoSearch, area: String(area.areaId) }, false, demoStore, true)
  expect(demoDashboard.selection).toMatchObject({ area: area.areaId, targets: ['people', 'vehicle'], comparisonDate: date(7) })
  expect(demoDashboard.devices.map(item => item.key)).toEqual([alias(1), alias(2), alias(3), alias(4)])
})

it('distinguishes unreadable selections and comparisons from missing days and observed zero', async () => {
  const store = new ObservationStore(root, false)
  const zero = { ...row, day: 14, areas: row.areas.map(item => ({ ...item, passBy: 0 })) }
  await store.commit({ ...upload, observations: [zero] })
  await store.commit({ ...upload, deviceId: device(2) })
  await writeFile(filename(upload.deviceId, 13), '{"fileVersion":99}')
  const search = { device: upload.deviceId, date: date(14), target: 'people', comparison: 'yesterday' }
  const { selection } = await loadDashboard(search, false, store, false)
  expect(selection).toMatchObject({ primaryUnavailable: false, comparisonUnavailable: true, primary: [zero], previous: [] })
  const corrupt = await loadDashboard({ ...search, date: date(13) }, true, store, false)
  expect(corrupt.selection).toMatchObject({ primaryUnavailable: true, comparisonUnavailable: false, primary: [] })
  const missing = await loadDashboard({ ...search, date: date(12) }, false, store, false)
  expect(missing.selection).toMatchObject({ primaryUnavailable: false, comparisonUnavailable: false, primary: [] })
  const other = await loadDashboard({ ...search, device: device(2), date: date(13) }, false, store, false)
  expect(other.selection).toMatchObject({ primaryUnavailable: false, primary: upload.observations })
  await expect(store.commit(upload)).rejects.toMatchObject({ code: 'invalid-day' })
  expect(await readFile(filename(upload.deviceId, 13), 'utf8')).toBe('{"fileVersion":99}')
})

it('keeps unreadable demo bytes through startup, quota rejection and expiry of healthy days', async () => {
  const now = Date.now()
  const original = new ObservationStore(root, true)
  const next = { ...upload, observations: [{ ...row, day: 14 }] }
  await original.commit(upload, now)
  await original.commit(next, now)
  const corrupt = filename(upload.deviceId, 13)
  const contents = Buffer.from('私'.repeat(800))
  await writeFile(corrupt, contents)
  const liveBytes = (await lstat(filename(upload.deviceId, 14))).size
  const store = new ObservationStore(root, true, contents.length + 2 * liveBytes - 1)
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  await store.initialize()
  const { files, unavailable } = await store.list({ now })
  expect(unavailable).toEqual([{ deviceId: upload.deviceId, date: date(13), bytes: contents.length, code: 'invalid-day' }])
  const retainedAlias = files[0].daily.publicAlias!
  const view = await loadDashboard({ device: retainedAlias, date: date(14), comparison: 'yesterday' }, false, store, true)
  expect(view.selection).toMatchObject({ comparisonUnavailable: true, device: { key: retainedAlias } })
  expect(JSON.stringify(view)).not.toContain(upload.deviceId)
  await expect(store.commit(upload, now)).rejects.toMatchObject({ code: 'invalid-day' })
  const other = { ...upload, deviceId: device(2) }
  await expect(store.commit(other, now)).rejects.toMatchObject({ code: 'quota' })
  await expect(store.commit(other, now + week)).resolves.toBe(1)
  expect((await store.list({ now: now + week })).files.map(({ daily }) => daily.deviceId)).toEqual([other.deviceId])
  const admitted = new ObservationStore(root, true, contents.length + 3 * liveBytes)
  const following = { ...other, observations: [{ ...row, day: 15 }] }
  await expect(admitted.commit(following, now + week)).resolves.toBe(1)
  const remaining = (await admitted.list({ now: now + week })).files
  expect(new Set(remaining.map(({ daily }) => daily.publicAlias)).size).toBe(1)
  expect(await readFile(corrupt)).toEqual(contents)
  for (const call of warn.mock.calls) expect(call).toEqual([expect.stringMatching(/^storage-(list|retention): unavailable-day$/), 1])
})

it('uses regular-file size after a read error and fails demo admission when size is unknown', async () => {
  const store = new ObservationStore(root, true)
  await store.commit(upload)
  const unreadable = filename(upload.deviceId, 13)
  const bytes = (await lstat(unreadable)).size
  io.deniedRead = unreadable
  expect((await store.list()).unavailable).toMatchObject([{ bytes, code: 'filesystem-error' }])
  await expect(store.commit(upload)).rejects.toMatchObject({ code: 'filesystem-error' })
  const other = { ...upload, deviceId: device(2) }
  await expect(store.commit(other)).resolves.toBe(1)
  io.deniedStat = unreadable
  expect((await store.list()).unavailable).toMatchObject([{ bytes: null, code: 'filesystem-error' }])
  await expect(store.commit({ ...other, observations: [{ ...row, day: 14 }] })).rejects.toMatchObject({ code: 'filesystem-error' })
  io.deniedRead = ''
  io.deniedStat = ''
  expect((await store.list()).files).toHaveLength(2)
})
