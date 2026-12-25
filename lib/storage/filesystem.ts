import 'server-only'
import { randomUUID } from 'node:crypto'
import { lstat, mkdir, open, readdir, readFile, realpath, rename, rm, rmdir, statfs } from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import { deviceDirectoryKeySchema, observationSchema, type Upload } from '@/docs/server-build/contract'
import { businessDate, identity, parseCivil, slot } from '@/lib/observations/civil'
import { config } from '@/lib/config'

const utc = z.string().datetime({ precision: 3 })
const dailySchema = z.object({
  fileVersion: z.literal(1),
  schema: z.literal(2),
  deviceId: deviceDirectoryKeySchema,
  businessDate: z.string(),
  lastAcceptedAtUtc: utc,
  publicAlias: z.string().regex(/^device-[0-9a-f]{32}$/).optional(),
  records: z.array(z.object({
    observation: observationSchema,
    firstReceivedAtUtc: utc,
    projectId: z.string().optional(),
    assignId: z.string().optional(),
  })).min(1).max(576),
})

export type DailyFile = z.infer<typeof dailySchema>
type DayKey = { deviceId: string; date: string }
type AvailableDay = { daily: DailyFile; bytes: number }
type UnavailableDay = DayKey & { bytes: number | null; code: 'unsafe-path' | 'invalid-day' | 'filesystem-error' }
const retentionMs = 7 * 24 * 60 * 60 * 1000
const tempPattern = /^\.piyuo-[0-9a-f-]{36}\.tmp$/
const maxPending = 16

export class StorageError extends Error {
  constructor(readonly code: 'busy' | 'quota' | 'unsafe-path' | 'invalid-day' | 'disk-full' | 'filesystem-error') {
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

async function directoryExists(directory: string) {
  const entry = await ifMissing(() => lstat(directory))
  if (!entry) return false
  if (!entry.isDirectory()) throw new StorageError('unsafe-path')
  return true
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

  constructor(
    root: string,
    private readonly demo: boolean,
    private readonly quotaBytes = 100_000_000,
  ) {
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
    const [year, month, day] = date.split('-')
    let directory = this.root
    for (const segment of [deviceId, year, month]) {
      directory = path.join(directory, segment)
      if (create) await ensureDirectory(directory)
      else if (!await directoryExists(directory)) return null
    }
    const file = path.join(directory, day + '.json')
    const existing = await ifMissing(() => lstat(file))
    if (existing && !existing.isFile()) throw new StorageError('unsafe-path')
    return { file, directory, existing }
  }

  private async readDay(file: string, deviceId: string, date: string) {
    const bytes = await ifMissing(() => readFile(file))
    if (!bytes) return null
    let daily: DailyFile
    try {
      daily = dailySchema.parse(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)))
    } catch {
      throw new StorageError('invalid-day')
    }
    const keys = new Set(daily.records.map(row => identity(row.observation)))
    if (daily.deviceId !== deviceId || daily.businessDate !== date || keys.size !== daily.records.length ||
        (this.demo && !daily.publicAlias) ||
        daily.records.some(row => businessDate(row.observation) !== date || row.firstReceivedAtUtc > daily.lastAcceptedAtUtc)) {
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
      return await this.readDay(location.file, deviceId, date)
    } catch (error) {
      const code = error instanceof StorageError &&
        (error.code === 'unsafe-path' || error.code === 'invalid-day') ? error.code : 'filesystem-error'
      return { deviceId, date, bytes, code }
    }
  }

  private async *months(deviceId?: string) {
    if (!await this.checkRoot()) return
    for (const device of deviceId ? [deviceId] : await readdir(this.root)) {
      if (!deviceDirectoryKeySchema.safeParse(device).success) continue
      const deviceDir = path.join(this.root, device)
      if (!await directoryExists(deviceDir)) continue
      for (const year of await ifMissing(() => readdir(deviceDir)) ?? []) {
        if (!/^\d{4}$/.test(year) || !await directoryExists(path.join(deviceDir, year))) continue
        for (const month of await ifMissing(() => readdir(path.join(deviceDir, year))) ?? []) {
          if (!/^(0[1-9]|1[0-2])$/.test(month)) continue
          const directory = path.join(deviceDir, year, month)
          if (await directoryExists(directory)) yield { device, prefix: year + '-' + month, directory }
        }
      }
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
    for await (const { device, prefix, directory } of this.months(deviceId)) {
      for (const name of await ifMissing(() => readdir(directory)) ?? []) {
        if (!/^\d{2}\.json$/.test(name)) continue
        const date = prefix + '-' + name.slice(0, 2)
        if (!parseCivil(date)) continue
        yield { deviceId: device, date }
      }
    }
  }

  private retained(daily: DailyFile, now: number) {
    return this.demo
      ? daily.records.filter(row => now - Date.parse(row.firstReceivedAtUtc) < retentionMs)
      : daily.records
  }

  async deviceIds() {
    await this.initialize()
    const ids = new Set<string>()
    for await (const { deviceId } of this.dayKeys()) ids.add(deviceId)
    return [...ids].sort((a, b) => a.localeCompare(b))
  }

  async list({ deviceId, date, now = Date.now() }: { deviceId?: string; date?: string; now?: number } = {}) {
    await this.initialize()
    const files: AvailableDay[] = []
    const unavailable: UnavailableDay[] = []
    for await (const day of this.dayKeys(deviceId, date)) {
      const entry = await this.inspectDay(day)
      if (!entry) continue
      if ('code' in entry) {
        unavailable.push(entry)
      } else {
        const { daily, bytes } = entry
        files.push({ daily: { ...daily, records: this.retained(daily, now) }, bytes })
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

  private async removeEmptyDirectories(directory: string) {
    for (let candidate = directory; candidate !== this.root; candidate = path.dirname(candidate)) {
      try {
        await rmdir(candidate)
        await syncDirectory(path.dirname(candidate))
      } catch (error) {
        if (['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes((error as NodeJS.ErrnoException).code ?? '')) return
        throw error
      }
    }
  }

  private async sweep(now: number, incoming?: DayKey) {
    let totalBytes = 0
    let unknownBytes = false
    let unavailable = 0
    let alias: string | undefined
    let existing: AvailableDay | undefined
    let incomingError: UnavailableDay['code'] | undefined
    for await (const day of this.dayKeys()) {
      const entry = await this.inspectDay(day)
      if (!entry) continue
      const isIncoming = incoming?.deviceId === day.deviceId && incoming.date === day.date
      if ('code' in entry) {
        unavailable++
        if (entry.bytes === null) unknownBytes = true
        else totalBytes += entry.bytes
        if (isIncoming) incomingError = entry.code
        continue
      }
      const { daily } = entry
      const records = this.retained(daily, now)
      if (records.length !== daily.records.length) {
        const location = await this.resolveDay(day.deviceId, day.date)
        if (!location?.existing) continue
        if (!records.length) {
          await rm(location.file)
          await syncDirectory(location.directory)
          await this.removeEmptyDirectories(location.directory)
          continue
        }
        entry.daily = { ...daily, records }
        const data = JSON.stringify(entry.daily)
        await this.atomicWrite(location, data)
        entry.bytes = Buffer.byteLength(data)
      }
      totalBytes += entry.bytes
      if (incoming?.deviceId === day.deviceId) alias = daily.publicAlias
      if (isIncoming) existing = entry
    }
    if (unavailable) console.warn('storage-retention: unavailable-day', unavailable)
    if (incomingError) throw new StorageError(incomingError)
    if (incoming && unknownBytes) throw new StorageError('filesystem-error')
    return { totalBytes, alias, existing }
  }

  initialize() {
    this.initialization ??= (async () => {
      for await (const { directory } of this.months()) {
        for (const filename of await ifMissing(() => readdir(directory)) ?? []) {
          if (!tempPattern.test(filename)) continue
          const temporary = path.join(directory, filename)
          if ((await ifMissing(() => lstat(temporary)))?.isFile()) await rm(temporary, { force: true })
        }
      }
      if (this.demo) await this.sweep(Date.now())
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
      return this.merge(upload, now)
    })
    this.queue = commit.catch(() => {})
    try {
      return await commit
    } finally {
      this.pending--
    }
  }

  private async merge(upload: Upload, now: number) {
    const { deviceId, projectId, assignId, observations } = upload
    const date = businessDate(observations[0])
    const receipt = new Date(now).toISOString()
    const location = await this.resolveDay(deviceId, date)
    const { totalBytes, alias, existing } = this.demo
      ? await this.sweep(now, { deviceId, date })
      : {
          totalBytes: 0,
          alias: undefined,
          existing: location?.existing ? await this.readDay(location.file, deviceId, date) : null,
        }
    const old = existing?.daily
    const records = new Map(old?.records.map(row => [identity(row.observation), row]))
    const before = records.size
    for (const observation of observations) {
      const key = identity(observation)
      if (!records.has(key)) records.set(key, { observation, firstReceivedAtUtc: receipt, projectId, assignId })
    }
    const data = JSON.stringify({
      fileVersion: 1,
      schema: 2,
      deviceId,
      businessDate: date,
      lastAcceptedAtUtc: old && old.lastAcceptedAtUtc > receipt ? old.lastAcceptedAtUtc : receipt,
      publicAlias: old?.publicAlias ?? alias ?? (this.demo ? 'device-' + randomUUID().replaceAll('-', '') : undefined),
      records: [...records.values()].sort(sortRecords),
    } satisfies DailyFile)
    const bytes = Buffer.byteLength(data)
    if (this.demo && (bytes > 16 * 1024 * 1024 || totalBytes - (existing?.bytes ?? 0) + bytes > this.quotaBytes)) {
      throw new StorageError('quota')
    }
    const destination = await this.resolveDay(deviceId, date, true)
    if (!destination) throw new StorageError('unsafe-path')
    await this.atomicWrite(destination, data)
    return records.size - before
  }
}

const processStores = globalThis as typeof globalThis & { piyuoStores?: Map<string, ObservationStore> }
const stores = processStores.piyuoStores ??= new Map<string, ObservationStore>()
export const store = stores.get(config.dataDir) ?? new ObservationStore(config.dataDir, config.demo)
stores.set(config.dataDir, store)
