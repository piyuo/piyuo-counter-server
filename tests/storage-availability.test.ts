import { lstat, mkdir, mkdtemp, readFile, rm, utimes, writeFile } from 'node:fs/promises'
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
const device = (i: number) => '00000000-0000-4000-8000-' + String(i).padStart(12, '0')
const date = (day: number) => '2026-07-' + String(day).padStart(2, '0')
const filename = (id: string, day: number) => path.join(root, id, date(day) + '.json')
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

it('defaults to the last file update while preserving independent device histories and explicit links', async () => {
  const store = new ObservationStore(root)
  const first = { ...upload, deviceId: device(1) }
  const second = {
    ...upload, deviceId: device(2),
    observations: [{ ...row, areas: [{ ...scene, passBy: 42 }, area] }],
  }
  await mkdir(path.dirname(filename(device(3), 13)))
  expect(await loadDashboard({}, false, store)).toMatchObject({ devices: [], selection: null, incomplete: false })
  await store.commit(first)
  expect(await loadDashboard({}, false, store)).toMatchObject({
    devices: [{ key: first.deviceId, label: first.deviceId }],
    selection: { device: { key: first.deviceId } },
  })

  await store.commit(second)
  await store.commit({ ...first, observations: [{ ...row, day: 14 }] })
  const older = new Date('2026-07-30T00:00:00Z')
  const newer = new Date('2026-07-31T00:00:00Z')
  for (const day of [13, 14]) await utimes(filename(first.deviceId, day), older, older)
  await utimes(filename(second.deviceId, 13), newer, newer)
  // The repeat conflicts with device 1's first row and doesn't update activity.
  expect(await store.commit({ ...second, deviceId: first.deviceId })).toBe(0)
  const { devices, selection } = await loadDashboard({ device: device(4) }, false, store)
  expect(devices.map(({ key }) => key)).toEqual([second.deviceId, first.deviceId])
  expect(selection).toMatchObject({ device: { key: second.deviceId }, date: date(13) })
  expect(selection?.primary.map(item => item.areas[0].passBy)).toEqual([42])

  const explicit = await loadDashboard({ device: first.deviceId, date: date(13), comparison: 'week' }, false, store)
  expect(explicit.selection?.device.key).toBe(first.deviceId)
  expect(explicit.selection?.primary.map(item => item.areas[0].passBy)).toEqual([scene.passBy])
  const detailUrl = explicit.selection!.url({ hour: String(row.hour) }, '/dashboard/observations')
  const detail = await loadDashboard(Object.fromEntries(new URL(detailUrl, 'http://localhost').searchParams), true, store)
  const back = new URL(detail.selection!.url(), 'http://localhost').searchParams
  expect(Object.fromEntries(back)).toEqual(explicit.selection!.selections)
  const changes: Record<string, string>[] = [{ date: date(14) }, { area: '7' }, { target: 'vehicle' }, { comparison: 'yesterday' }]
  for (const change of changes) {
    expect(new URL(explicit.selection!.url(change), 'http://localhost').searchParams.get('device')).toBe(first.deviceId)
  }
})

it('bounds reads and parses while preserving device, date, area and target selection', async () => {
  const timestamp = new Date().toISOString()
  for (let i = 1; i <= 4; i++) {
    const id = device(i)
    await mkdir(path.dirname(filename(id, 1)), { recursive: true })
    for (let day = 1; day <= 30; day++) {
      const daily = {
        fileVersion: 1, schema: 2, deviceId: id, businessDate: date(day),
        lastAcceptedAtUtc: timestamp,
        records: [{
          observation: {
            ...row, day, target: day >= 29 ? 'vehicle' : 'people',
            areas: [scene, { ...area, areaName: day === 28 ? 'Latest label' : 'Earlier label' }],
          },
        }],
      } satisfies DailyFile
      await writeFile(filename(id, day), JSON.stringify({ ...daily, publicAlias: 'device-' + '0'.repeat(32) }))
      const modifiedAt = new Date('2026-07-31T12:00:00Z')
      await utimes(filename(id, day), modifiedAt, modifiedAt)
    }
  }
  const store = new ObservationStore(root)
  await store.initialize()
  const parses = vi.spyOn(JSON, 'parse')
  async function measure<T>(read: () => Promise<T>, count: number) {
    io.reads = 0
    parses.mockClear()
    const result = await read()
    expect(io.reads).toBe(count)
    expect(parses.mock.calls.filter(([body]) => typeof body === 'string' && body.startsWith('{"fileVersion":1,'))).toHaveLength(count)
    return result
  }
  await measure(() => store.list(), 120)
  const search = { device: device(3), date: date(14), target: 'people', area: String(area.areaId), comparison: 'week' }
  const { devices, selection } = await measure(() => loadDashboard(search, false, store), 120)
  expect(devices.map(item => item.key)).toEqual([device(1), device(2), device(3), device(4)])
  expect(selection).toMatchObject({
    device: { key: device(3) }, date: date(14), comparisonDate: date(7), area: area.areaId,
    targets: ['people', 'vehicle'], areaOptions: [[0, 'Entire Scene'], [area.areaId, 'Area ' + area.areaId]],
    primary: [{ day: 14 }], previous: [{ day: 7 }],
  })
  expect(selection?.dates).toHaveLength(28)
  const detail = await measure(() => loadDashboard({ ...search, area: '0' }, true, store), 1)
  expect(detail.selection?.primary).toEqual(selection?.primary)
})

it('distinguishes unreadable selections and comparisons from missing days and observed zero', async () => {
  const store = new ObservationStore(root)
  const publicRow = { ...row, areas: [{ ...scene, areaName: 'Entire Scene' }, { ...area, areaName: 'Area ' + area.areaId }] }
  const zero = { ...publicRow, day: 14, areas: publicRow.areas.map(item => ({ ...item, passBy: 0 })) }
  await store.commit({ ...upload, observations: [zero] })
  await store.commit({ ...upload, deviceId: device(2) })
  await writeFile(filename(upload.deviceId, 13), '{"fileVersion":99}')
  const search = { device: upload.deviceId, date: date(14), target: 'people', comparison: 'yesterday' }
  const { selection } = await loadDashboard(search, false, store)
  expect(selection).toMatchObject({ primaryUnavailable: false, comparisonUnavailable: true, primary: [zero], previous: [] })
  const corrupt = await loadDashboard({ ...search, date: date(13) }, true, store)
  expect(corrupt.selection).toMatchObject({ primaryUnavailable: true, comparisonUnavailable: false, primary: [] })
  const missing = await loadDashboard({ ...search, date: date(12) }, false, store)
  expect(missing.selection).toMatchObject({ primaryUnavailable: false, comparisonUnavailable: false, primary: [] })
  const other = await loadDashboard({ ...search, device: device(2), date: date(13) }, false, store)
  expect(other.selection).toMatchObject({ primaryUnavailable: false, primary: [publicRow] })
  await expect(store.commit(upload)).rejects.toMatchObject({ code: 'invalid-day' })
  expect(await readFile(filename(upload.deviceId, 13), 'utf8')).toBe('{"fileVersion":99}')
})

it('isolates an unreadable day from unrelated writes and reports affected comparisons', async () => {
  const original = new ObservationStore(root)
  const next = { ...upload, observations: [{ ...row, day: 14 }] }
  await original.commit(upload)
  await original.commit(next)
  const corrupt = filename(upload.deviceId, 13)
  const contents = Buffer.from('私'.repeat(800))
  await writeFile(corrupt, contents)

  const store = new ObservationStore(root)
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const { unavailable } = await store.list()
  expect(unavailable).toEqual([{ deviceId: upload.deviceId, date: date(13), bytes: contents.length, code: 'invalid-day' }])
  const view = await loadDashboard({ device: upload.deviceId, date: date(14), comparison: 'yesterday' }, false, store)
  expect(view.selection).toMatchObject({ comparisonUnavailable: true, device: { key: upload.deviceId } })
  await expect(store.commit(upload)).rejects.toMatchObject({ code: 'invalid-day' })
  const other = { ...upload, deviceId: device(2) }
  await expect(store.commit(other)).resolves.toBe(1)
  await expect(store.commit({ ...other, observations: [{ ...row, day: 15 }] })).resolves.toBe(1)
  const otherFiles = (await store.list()).files.filter(({ daily }) => daily.deviceId === other.deviceId)
  expect(otherFiles).toHaveLength(2)
  expect(await readFile(corrupt)).toEqual(contents)
  for (const call of warn.mock.calls) expect(call).toEqual(['storage-list: unavailable-day', 1])
})

it('reports known and unknown file sizes without blocking unrelated uploads', async () => {
  const store = new ObservationStore(root)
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
  await expect(store.commit({ ...other, observations: [{ ...row, day: 14 }] })).resolves.toBe(1)
  io.deniedRead = ''
  io.deniedStat = ''
  expect((await store.list()).files).toHaveLength(3)
})
