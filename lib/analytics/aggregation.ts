import 'server-only'
import type { AggregateObservation, AreaActivity, Observation } from '@/docs/server-build/contract'
import { slot } from '@/lib/observations/civil'
import { eventMetrics } from '@/lib/metric-display'

type Row = Observation | AggregateObservation
type Granularity = AggregateObservation['granularity']
const child = { hour: 'minutes5', day: 'minutes5', month: 'day', year: 'month' } as const
const areaSums = [
  ...eventMetrics, 'occupancySampleCount', 'occupancySum', 'occupancySumSquares', 'dwellSampleCount',
  'dwellSumSeconds', 'presenceSampleCount', 'presenceSumSeconds',
] as const

export function sum<T>(rows: readonly T[], value: (row: T) => number) {
  const result = rows.reduce((total, row) => total + value(row), 0)
  if (!Number.isFinite(result) || Math.abs(result) > Number.MAX_SAFE_INTEGER) {
    throw new RangeError('Observation total exceeds safe numeric range')
  }
  return result
}

export function inWindow(rows: readonly Observation[], start: number, end: number) {
  return rows.filter(row => slot(row) >= start && slot(row) < end)
}

export function fiveMinuteSlots(rows: readonly Observation[], hour: number) {
  const indexed = new Map(rows.map(row => [slot(row), row]))
  return Array.from({ length: 12 }, (_, index) => {
    const minute = hour * 60 + index * 5
    return { minute, observation: indexed.get(minute) }
  })
}

export function calendarRollup(rows: readonly Row[], granularity: Granularity): AggregateObservation {
  const start = rows[0]
  if (!start) throw new RangeError('Rollup requires observations')
  const key = (row: Row) => [row.month, row.day, row.hour, row.minute].join('/')
  const seen = new Set<string>()
  for (const row of rows) {
    if (row.granularity !== child[granularity] || row.target !== start.target || row.year !== start.year ||
      (granularity !== 'year' && row.month !== start.month) ||
      ((granularity === 'hour' || granularity === 'day') && row.day !== start.day) ||
      (granularity === 'hour' && row.hour !== start.hour) || seen.has(key(row))) {
      throw new RangeError('Invalid rollup children')
    }
    seen.add(key(row))
  }
  const sorted = [...rows].sort((a, b) => a.month - b.month || a.day - b.day || slot(a) - slot(b))
  const areas = new Map<number, AreaActivity[]>()
  for (const observation of sorted) {
    for (const area of observation.areas) {
      if (area.dwellHistogram.length !== 8 || area.dwellHistogram.some(count => !Number.isSafeInteger(count) || count < 0) ||
        sum(area.dwellHistogram, value => value) !== area.dwellSampleCount) throw new RangeError('Invalid dwell histogram')
      const entries = areas.get(area.areaId) ?? []
      entries.push(area)
      areas.set(area.areaId, entries)
    }
  }
  return {
    target: start.target,
    granularity,
    year: start.year,
    month: granularity === 'year' ? -1 : start.month,
    day: granularity === 'month' || granularity === 'year' ? -1 : start.day,
    hour: granularity === 'hour' ? start.hour : -1,
    minute: -1,
    confidenceSum: sum(rows, row => row.confidenceSum),
    confidenceSampleCount: sum(rows, row => row.confidenceSampleCount),
    coveredSeconds: sum(rows, row => row.coveredSeconds),
    frameCount: sum(rows, row => row.frameCount),
    areas: [...areas.values()].map(entries => {
      const sampled = entries.filter(entry => entry.occupancySampleCount > 0)
      const result = {
        ...entries[0],
        occupancyMax: sampled.reduce((max, area) => Math.max(max, area.occupancyMax), 0),
        occupancyLast: sampled.at(-1)?.occupancyLast ?? 0,
        dwellMaxSeconds: entries.reduce((max, area) => Math.max(max, area.dwellMaxSeconds), 0),
        dwellHistogram: Array.from({ length: 8 }, (_, index) => sum(entries, area => area.dwellHistogram[index])),
      }
      for (const field of areaSums) result[field] = sum(entries, area => area[field])
      return result
    }).sort((a, b) => a.areaId - b.areaId),
  }
}
