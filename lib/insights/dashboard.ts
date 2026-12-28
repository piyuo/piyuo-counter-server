import 'server-only'
import { deviceDirectoryKeySchema, observationSchema, uploadSchema, type Observation, type Target } from '@/docs/server-build/contract'
import completeDay from '@/docs/server-build/fixtures/complete-day.upload.json'
import compatibility from '@/docs/server-build/fixtures/compatibility.json'
import { eligibleMetrics } from '@/lib/analytics/metrics'
import { inWindow } from '@/lib/analytics/aggregation'
import { businessDate, parseCivil, shiftDate, slot } from '@/lib/observations/civil'
import { ObservationStore, StorageError, store } from '@/lib/storage/filesystem'

type DeviceOption = { key: string; label: string }
type Device = DeviceOption & {
  rows: Observation[]
  unavailableDates?: string[]
}

export type Search = Record<string, string | string[] | undefined>
export function query(search: Search, name: string) {
  const value = search[name]
  return typeof value === 'string' ? value : ''
}

export const targetLabel = { people: 'People', vehicle: 'Vehicles' } satisfies Record<Target, string>

const samples: readonly Device[] = (() => {
  const partial = compatibility.analytics.filter(({ id }) => id === 'sparse-partial-hour' || id === 'vehicle')
  const complete = uploadSchema.parse(completeDay).observations
  // Synthetic restaurant traffic on two consecutive business dates. Each value is
  // the typical count per five-minute slot in that hour, with a small rise mid-hour.
  const hourlyTraffic = [0, 0, 0, 0, 0, 0, 2, 8, 12, 6, 4, 14, 26, 18, 6, 4, 8, 16, 20, 10, 4, 0, 0, 0]
  const restaurant = [14, 15].flatMap(day => complete.map(row => {
    const typical = hourlyTraffic[row.hour]
    const passBy = typical === 0 ? 0 : typical + (row.minute >= 15 && row.minute < 45 ? 2 : 0) - (day === 14 ? 1 : 0)
    return {
      ...row,
      day,
      areas: row.areas.map(area => ({ ...area, passBy, appear: passBy, stagnant: Math.floor(passBy / 5) })),
    }
  }))
  return [
    {
      key: 'sample-01', label: 'Partial day sample',
      rows: [...partial.flatMap(example => example.observations), ...compatibility.comparison.previousDate].map(row => observationSchema.parse(row)),
    },
    { key: 'sample-02', label: 'Complete day sample', rows: complete },
    { key: 'sample-03', label: 'Restaurant sample', rows: restaurant },
  ]
})()

export function sampleDevices() {
  return [...samples]
}

async function readStorage<T>(read: () => Promise<T>) {
  try {
    return await read()
  } catch (error) {
    console.warn('dashboard-storage:', error instanceof StorageError ? error.code : 'filesystem-error')
    throw new Error('Unable to read observation storage')
  }
}

function projectDevices({ files, unavailable }: Awaited<ReturnType<ObservationStore['list']>>) {
  const devices = new Map<string, Device & { modifiedAt: number }>()
  for (const { daily, modifiedAt } of files) {
    const key = daily.deviceId
    const device = devices.get(key) ?? { key, label: key, rows: [], modifiedAt }
    device.modifiedAt = Math.max(device.modifiedAt, modifiedAt)
    devices.set(key, device)
    for (const { observation } of daily.records) {
      device.rows.push({
        ...observation,
        areas: observation.areas.map(area => ({ ...area, areaName: area.areaId === 0 ? 'Entire Scene' : 'Area ' + area.areaId })),
      })
    }
  }
  for (const { deviceId, date } of unavailable) {
    const device = devices.get(deviceId)
    if (device) (device.unavailableDates ??= []).push(date)
  }
  return [...devices.values()].sort((a, b) => b.modifiedAt - a.modifiedAt || a.key.localeCompare(b.key))
}

export async function loadDashboard(
  search: Search, detail = false, repository = store,
) {
  const sample = query(search, 'source') === 'sample'
  if (sample) {
    const devices = sampleDevices()
    return { sample, devices, selection: selectDashboard(devices, search, true), incomplete: false }
  }
  const wantedDevice = query(search, 'device')
  const wantedDate = query(search, 'date')
  const wantedTarget = query(search, 'target')
  const wantedArea = query(search, 'area')
  // Generated detail links for Entire Scene need no history when the exact day contains the requested target.
  const validDevice = deviceDirectoryKeySchema.safeParse(wantedDevice).success
  if (detail && validDevice && parseCivil(wantedDate) && (!wantedArea || wantedArea === '0') &&
      (wantedTarget === 'people' || wantedTarget === 'vehicle')) {
    const scope = { deviceId: wantedDevice, date: wantedDate }
    const devices = projectDevices(await readStorage(() => repository.list(scope)))
    if (devices[0]?.rows.some(row => row.target === wantedTarget)) {
      return { sample, devices, selection: selectDashboard(devices, search, false), incomplete: false }
    }
  }
  const listing = await readStorage(() => repository.list())
  const devices = projectDevices(listing)
  const incomplete = listing.unavailable.length > 0
  const unavailableDevice = listing.unavailable.some(day => day.deviceId === wantedDevice) &&
    !devices.some(device => device.key === wantedDevice)
  return { sample, devices, selection: unavailableDevice ? null : selectDashboard(devices, search, false), incomplete }
}

export const comparisons = { none: 'None', yesterday: 'Yesterday', week: 'Same day last week' } as const

export function selectDashboard(devices: Device[], search: Search, sample: boolean) {
  const wantedDevice = query(search, 'device')
  const device = devices.find(item => item.key === wantedDevice) ?? devices[0]
  if (!device) return null
  const targets = [...new Set(device.rows.map(row => row.target))].sort()
  const wantedDate = query(search, 'date')
  const wantedTarget = query(search, 'target')
  if (!targets.length) targets.push('people', 'vehicle')
  if (device.unavailableDates?.includes(wantedDate) &&
      (wantedTarget === 'people' || wantedTarget === 'vehicle') && !targets.includes(wantedTarget)) targets.push(wantedTarget)
  const target = targets.find(item => item === wantedTarget) ?? targets[0]
  const rows = device.rows.filter(row => row.target === target).sort(
    (a, b) => businessDate(a).localeCompare(businessDate(b)) || slot(a) - slot(b),
  )
  const dates = [...new Set(rows.map(businessDate))].reverse()
  const date = parseCivil(wantedDate) ? wantedDate : dates[0] ?? [...(device.unavailableDates ?? [])].sort().at(-1)
  if (!date) return null
  const primary = rows.filter(row => businessDate(row) === date)
  const areas = new Map<number, string>([[0, 'Entire Scene']])
  for (const row of [...rows].reverse()) {
    for (const area of row.areas) {
      if (!areas.has(area.areaId)) areas.set(area.areaId, area.areaName || 'Area ' + area.areaId)
    }
  }
  const areaOptions = [...areas.entries()].sort(([a], [b]) => a - b)
  const area = areaOptions.find(([id]) => String(id) === query(search, 'area'))?.[0] ?? 0
  const availableMetrics = eligibleMetrics(area)
  const metric = availableMetrics.find(item => item === query(search, 'metric')) ?? 'passBy'
  const wantedComparison = query(search, 'comparison')
  const comparison = wantedComparison === 'yesterday' || wantedComparison === 'week' ? wantedComparison : 'none'
  const comparisonDate = comparison === 'none' ? null : shiftDate(date, comparison === 'week' ? -7 : -1)
  const cutoff = primary.length ? slot(primary.at(-1)!) + 5 : 1440
  const previous = inWindow(rows.filter(row => businessDate(row) === comparisonDate), 0, cutoff)
  const mode = query(search, 'mode') === 'count' ? 'count' : 'rate'
  const selections = {
    ...(sample ? { source: 'sample' } : {}),
    device: device.key, target, area: String(area), date, metric, comparison, mode,
  }
  const url = (changes: Record<string, string> = {}, page = '/dashboard') =>
    page + '?' + new URLSearchParams({ ...selections, ...changes }).toString()
  return {
    device, targets, target, areaOptions, area, date, dates, availableMetrics, metric, primary,
    comparison, comparisonDate, previous, cutoff, mode, selections, url,
    primaryUnavailable: device.unavailableDates?.includes(date) ?? false,
    comparisonUnavailable: comparisonDate !== null && (device.unavailableDates?.includes(comparisonDate) ?? false),
  } as const
}
