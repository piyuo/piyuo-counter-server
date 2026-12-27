import 'server-only'
import { randomUUID } from 'node:crypto'
import { lstat, mkdir, open, readdir, readFile, realpath, rename, rm, rmdir, statfs } from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import { deviceDirectoryKeySchema, observationSchema, type Upload } from '@/docs/server-build/contract'
import { businessDate, identity, parseCivil, shiftDate, slot } from '@/lib/observations/civil'
import { dataDirectory } from '@/server.config'

const utc = z.string().datetime({ precision: 3 })
const dailySchema = z.object({
  fileVersion: z.literal(1),
  schema: z.literal(2),
  deviceId: deviceDirectoryKeySchema,
  businessDate: z.string(),
  lastAcceptedAtUtc: utc,
  records: z.array(z.object({
    observation: observationSchema,
    projectId: z.string().optional(),
    assignId: z.string().optional(),
  })).min(1).max(576),
})

export type DailyFile = z.infer<typeof dailySchema>
type DayKey = { deviceId: string; date: string }
type AvailableDay = { daily: DailyFile; bytes: number; modifiedAt: number }
type UnavailableDay = DayKey & { bytes: number | null; code: 'unsafe-path' | 'invalid-day' | 'filesystem-error' }
const tempPattern = /^\.piyuo-[0-9a-f-]{36}\.tmp$/
const maxPending = 16

function railwayRetentionCutoff() {
  if (!process.env.RAILWAY_REPLICA_ID || process.env.NODE_ENV === 'test' ||
      process.env.NEXT_PHASE === 'phase-production-build') return null
  return shiftDate(new Date().toISOString().slice(0, 10), -7)
}

export class StorageError extends Error {
  constructor(readonly code: 'busy' | 'day-too-large' | 'unsafe-path' | 'invalid-day' | 'disk-full' | 'filesystem-error' | 'expired-day') {
    super(code)
  }
}

async function ifMissing<T>(work: () => Promise<T>) {
  try {
    return await work()
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

async function syncDirectory(directory: string) {
  const handle = await open(directory, 'r')
  try {
    await handle.sync()
  } catch (error) {
    if (!['EINVAL', 'ENOTSUP', 'EBADF'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error
  } finally {
    await handle.close()
  }
}

async function directoryExists(directory: string, rejectUnsafe = true) {
  const entry = await ifMissing(() => lstat(directory))
  if (!entry) return false
  if (rejectUnsafe && !entry.isDirectory()) throw new StorageError('unsafe-path')
  return entry.isDirectory()
}

async function ensureDirectory(directory: string) {
  if (await directoryExists(directory)) return
  try {
    await mkdir(directory, { mode: 0o700 })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST' || !await directoryExists(directory)) throw error
  }
  await syncDirectory(path.dirname(directory))
}

function sortRecords(a: DailyFile['records'][number], b: DailyFile['records'][number]) {
  return a.observation.target.localeCompare(b.observation.target) || slot(a.observation) - slot(b.observation)
}

export class ObservationStore {
  private readonly root: string
  private queue: Promise<unknown> = Promise.resolve()
  private pending = 0
  private initialization?: Promise<void>
  private railwayCleanupCutoff?: string

  constructor(root: string) {
    this.root = path.resolve(root)
  }

  private async checkLocation(actualRoot: string) {
    const project = await realpath(process.cwd())
    const reserved = ['public', '.next', 'app', '.git'].map(directory => path.join(/* turbopackIgnore: true */ project, directory))
    if (actualRoot === project || reserved.some(
      directory => actualRoot === directory || actualRoot.startsWith(directory + path.sep),
    )) throw new StorageError('unsafe-path')
  }

  private async checkRoot() {
    if (!await directoryExists(this.root)) return false
    await this.checkLocation(await realpath(this.root))
    return true
  }

  private async createRoot() {
    const missing = [this.root]
    let ancestor = path.dirname(this.root)
    let actualAncestor = await ifMissing(() => realpath(ancestor))
    while (!actualAncestor) {
      missing.push(ancestor)
      ancestor = path.dirname(ancestor)
      actualAncestor = await ifMissing(() => realpath(ancestor))
    }
    await this.checkLocation(path.join(/* turbopackIgnore: true */ actualAncestor, path.relative(ancestor, this.root)))
    for (const directory of missing.reverse()) await ensureDirectory(directory)
  }

  private async resolveDay(deviceId: string, date: string, create = false) {
    if (!deviceDirectoryKeySchema.safeParse(deviceId).success || !parseCivil(date)) {
      throw new StorageError('unsafe-path')
    }
    if (!await this.checkRoot()) {
      if (!create) return null
      await this.createRoot()
    }
    const directory = path.join(this.root, deviceId)
    if (create) await ensureDirectory(directory)
    else if (!await directoryExists(directory)) return null

    const file = path.join(directory, date + '.json')
    const existing = await ifMissing(() => lstat(file))
    if (existing && !existing.isFile()) throw new StorageError('unsafe-path')
    return { file, directory, existing }
  }

  private async readDay(file: string, deviceId: string, date: string) {
    const bytes = await ifMissing(() => readFile(file)).catch(() => {
      throw new StorageError('filesystem-error')
    })
    if (!bytes) return null
    let daily: DailyFile
    try {
      daily = dailySchema.parse(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)))
    } catch {
      throw new StorageError('invalid-day')
    }
    const keys = new Set(daily.records.map(row => identity(row.observation)))
    if (daily.deviceId !== deviceId || daily.businessDate !== date || keys.size !== daily.records.length ||
        daily.records.some(row => businessDate(row.observation) !== date)) {
      throw new StorageError('invalid-day')
    }
    return { daily, bytes: bytes.length }
  }

  private async inspectDay({ deviceId, date }: DayKey): Promise<AvailableDay | UnavailableDay | null> {
    let bytes: number | null = null
    try {
      const location = await this.resolveDay(deviceId, date)
      if (!location?.existing) return null
      bytes = location.existing.size
      const entry = await this.readDay(location.file, deviceId, date)
      return entry && { ...entry, modifiedAt: location.existing.mtimeMs }
    } catch (error) {
      const code = error instanceof StorageError &&
        (error.code === 'unsafe-path' || error.code === 'invalid-day') ? error.code : 'filesystem-error'
      return { deviceId, date, bytes, code }
    }
  }

  private async *devices(deviceId?: string) {
    if (!await this.checkRoot()) return
    for (const device of deviceId ? [deviceId] : await readdir(this.root)) {
      if (!deviceDirectoryKeySchema.safeParse(device).success) continue
      const directory = path.join(this.root, device)
      if (await directoryExists(directory, false)) yield { device, directory }
    }
  }

  private async *dayKeys(deviceId?: string, date?: string) {
    if (date) {
      if (deviceId) {
        yield { deviceId, date }
      } else if (await this.checkRoot()) {
        for (const id of await readdir(this.root)) {
          if (deviceDirectoryKeySchema.safeParse(id).success) yield { deviceId: id, date }
        }
      }
      return
    }
    for await (const { device, directory } of this.devices(deviceId)) {
      for (const name of await ifMissing(() => readdir(directory)) ?? []) {
        if (!name.endsWith('.json')) continue
        const date = name.slice(0, -5)
        if (parseCivil(date)) yield { deviceId: device, date }
      }
    }
  }

  async list({ deviceId, date }: { deviceId?: string; date?: string } = {}) {
    await this.initialize()
    const files: AvailableDay[] = []
    const unavailable: UnavailableDay[] = []
    for await (const day of this.dayKeys(deviceId, date)) {
      const entry = await this.inspectDay(day)
      if (!entry) continue
      if ('code' in entry) {
        unavailable.push(entry)
      } else {
        files.push(entry)
      }
    }
    if (unavailable.length) console.warn('storage-list: unavailable-day', unavailable.length)
    return { files, unavailable }
  }

  private async atomicWrite(location: { file: string; directory: string }, data: string) {
    const { file, directory } = location
    const space = await statfs(directory, { bigint: true })
    if (space.bavail * space.bsize < BigInt(Buffer.byteLength(data))) throw new StorageError('disk-full')
    const temporary = path.join(directory, '.piyuo-' + randomUUID() + '.tmp')
    const handle = await open(temporary, 'wx', 0o600)
    try {
      try {
        await handle.writeFile(data, 'utf8')
        await handle.sync()
      } finally {
        await handle.close()
      }
      await rename(temporary, file)
      await syncDirectory(directory)
    } finally {
      await rm(temporary, { force: true }).catch(() => {})
    }
  }

  private async cleanupRailway(cutoff: string | null) {
    // The Railway demo prunes whole business days once per UTC calendar day.
    if (!cutoff || (this.railwayCleanupCutoff && cutoff <= this.railwayCleanupCutoff)) return
    this.railwayCleanupCutoff = cutoff

    let failures = 0
    try {
      for await (const { directory } of this.devices()) {
        const entries = await ifMissing(() => readdir(directory, { withFileTypes: true })) ?? []
        let changed = false
        for (const entry of entries) {
          if (!entry.isFile() || !entry.name.endsWith('.json')) continue
          const date = entry.name.slice(0, -5)
          if (date >= cutoff || !parseCivil(date)) continue
          try {
            await rm(path.join(directory, entry.name))
            changed = true
          } catch {
            failures++
          }
        }
        if (changed) {
          await syncDirectory(directory)
          try {
            await rmdir(directory)
            await syncDirectory(this.root)
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'ENOTEMPTY') failures++
          }
        }
      }
    } catch {
      failures++
    }
    if (failures) console.warn('storage-railway-cleanup: filesystem-error', failures)
  }

  initialize() {
    this.initialization ??= (async () => {
      for await (const { directory } of this.devices()) {
        const entries = await ifMissing(() => readdir(directory, { withFileTypes: true })) ?? []
        for (const entry of entries) {
          if (entry.isFile() && tempPattern.test(entry.name)) {
            await rm(path.join(directory, entry.name), { force: true })
          }
        }
      }
      await this.cleanupRailway(railwayRetentionCutoff())
    })().catch(error => {
      this.initialization = undefined
      throw error
    })
    return this.initialization
  }

  async commit(upload: Upload, now = Date.now()) {
    if (!upload.observations.length) return 0
    if (this.pending >= maxPending) throw new StorageError('busy')
    this.pending++
    const commit = this.queue.then(async () => {
      await this.initialize()
      const cutoff = railwayRetentionCutoff()
      await this.cleanupRailway(cutoff)
      const date = businessDate(upload.observations[0])
      if (cutoff && date < cutoff) throw new StorageError('expired-day')
      return this.merge(upload, date, now)
    })
    this.queue = commit.catch(() => {})
    try {
      return await commit
    } finally {
      this.pending--
    }
  }

  private async merge(upload: Upload, date: string, now: number) {
    const { deviceId, projectId, assignId, observations } = upload
    const receipt = new Date(now).toISOString()
    const location = await this.resolveDay(deviceId, date)
    const old = location?.existing ? (await this.readDay(location.file, deviceId, date))?.daily : undefined
    const records = new Map(old?.records.map(row => [identity(row.observation), row]))
    const before = records.size
    for (const observation of observations) {
      const key = identity(observation)
      if (!records.has(key)) records.set(key, { observation, projectId, assignId })
    }
    if (records.size === before) return 0
    const data = JSON.stringify({
      fileVersion: 1,
      schema: 2,
      deviceId,
      businessDate: date,
      lastAcceptedAtUtc: old && old.lastAcceptedAtUtc > receipt ? old.lastAcceptedAtUtc : receipt,
      records: [...records.values()].sort(sortRecords),
    } satisfies DailyFile)
    if (Buffer.byteLength(data) > 16 * 1024 * 1024) throw new StorageError('day-too-large')
    const destination = location ?? await this.resolveDay(deviceId, date, true)
    if (!destination) throw new StorageError('unsafe-path')
    await this.atomicWrite(destination, data)
    return records.size - before
  }
}

const processStores = globalThis as typeof globalThis & { piyuoStores?: Map<string, ObservationStore> }
const stores = processStores.piyuoStores ??= new Map<string, ObservationStore>()
const root = path.resolve(/* turbopackIgnore: true */ process.env.DATA_DIR || dataDirectory)
export const store = stores.get(root) ?? new ObservationStore(root)
stores.set(root, store)
