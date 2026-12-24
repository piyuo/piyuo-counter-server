import 'server-only'
import { observationSchema, uploadSchema, type Observation, type Target } from '@/docs/server-build/contract'
import completeDay from '@/docs/server-build/fixtures/complete-day.upload.json'
import compatibility from '@/docs/server-build/fixtures/compatibility.json'
import { config } from '@/lib/config'
import { eligibleMetrics } from '@/lib/analytics/metrics'
import { inWindow } from '@/lib/analytics/aggregation'
import { businessDate, parseCivil, shiftDate, slot } from '@/lib/observations/civil'
import { StorageError, store } from '@/lib/storage/filesystem'

type Device = {
  key: string
  label: string
  rows: Observation[]
  receipt: string | null
}

export type Search = Record<string, string | string[] | undefined>
export function query(search: Search, name: string) {
  const value = search[name]
  return typeof value === 'string' ? value : ''
}

export const targetLabel = { people: 'People', vehicle: 'Vehicles' } satisfies Record<Target, string>

const samples: readonly Device[] = (() => {
  const partial = compatibility.analytics.filter(({ id }) => id === 'sparse-partial-hour' || id === 'vehicle')
  return [
    {
      key: 'sample-01', label: 'Sample device 01', receipt: null,
      rows: [...partial.flatMap(example => example.observations), ...compatibility.comparison.previousDate].map(row => observationSchema.parse(row)),
    },
    { key: 'sample-02', label: 'Sample device 02', receipt: null, rows: uploadSchema.parse(completeDay).observations },
  ]
})()

export function sampleDevices() {
  return [...samples]
}

export async function uploadedDevices() {
  const devices = new Map<string, Device>()
  let bytes = 0
  const files = await store.list().catch(error => {
    console.warn('dashboard-storage:', error instanceof StorageError ? error.code : 'filesystem-error')
    throw new Error('Unable to read observation storage')
  })
  for (const { daily, bytes: size } of files) {
    bytes += size
    if (!daily.records.length) continue
    const key = config.demo ? daily.publicAlias! : daily.deviceId
    const device: Device = devices.get(key) ?? { key, label: key, rows: [], receipt: null }
    if (!device.receipt || device.receipt < daily.lastAcceptedAtUtc) device.receipt = daily.lastAcceptedAtUtc
    for (const { observation } of daily.records) {
      device.rows.push(config.demo ? {
        ...observation,
        areas: observation.areas.map(area => ({ ...area, areaName: area.areaId === 0 ? 'Entire Scene' : 'Area ' + area.areaId })),
      } : observation)
    }
    devices.set(key, device)
  }
  return { devices: [...devices.values()].sort((a, b) => a.label.localeCompare(b.label)), bytes }
}

export const comparisons = { none: 'None', yesterday: 'Yesterday', week: 'Same day last week' } as const

export function selectDashboard(devices: Device[], search: Search, sample: boolean) {
  const wantedDevice = query(search, 'device')
  const device = devices.find(item => item.key === wantedDevice) ?? devices[0]
  if (!device) return null
  const targets = [...new Set(device.rows.map(row => row.target))].sort()
  const wantedTarget = query(search, 'target')
  const target = targets.find(item => item === wantedTarget) ?? targets[0]
  const rows = device.rows.filter(row => row.target === target).sort(
    (a, b) => businessDate(a).localeCompare(businessDate(b)) || slot(a) - slot(b),
  )
  const dates = [...new Set(rows.map(businessDate))].reverse()
  const wantedDate = query(search, 'date')
  const date = parseCivil(wantedDate) ? wantedDate : dates[0]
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
  } as const
}
