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

// At the boundary, ordinary addition can round MAX_SAFE_INTEGER + a fraction
// back to MAX_SAFE_INTEGER. Check using exact units of the smallest binary64 value.
function exactBoundarySum<T>(rows: readonly T[], value: (row: T) => number) {
  const bits = new DataView(new ArrayBuffer(8))
  let exact = 0n
  for (const row of rows) {
    bits.setFloat64(0, value(row))
    const binary = bits.getBigUint64(0)
    const exponent = (binary >> 52n) & 0x7ffn
    const fraction = binary & ((1n << 52n) - 1n)
    exact += exponent === 0n ? fraction : ((1n << 52n) | fraction) << (exponent - 1n)
  }
  if (exact > BigInt(Number.MAX_SAFE_INTEGER) << 1074n) return null

  // Round the exact sum once to binary64 (nearest, ties to even).
  const shift = BigInt(exact.toString(2).length - 53)
  const significand = exact >> shift
  const remainder = exact - (significand << shift)
  const halfway = 1n << (shift - 1n)
  const roundUp = remainder > halfway || (remainder === halfway && significand % 2n === 1n)
  return Number(significand + (roundUp ? 1n : 0n)) * 2 ** (Number(shift) - 1074)
}

export function sumWithinRange<T>(rows: readonly T[], value: (row: T) => number) {
  // Observation fields are finite and nonnegative. Integer additions stay exact
  // through MAX_SAFE_INTEGER and cannot round an overflow back into range.
  let result = 0
  let fractional = false
  for (const row of rows) {
    const next = value(row)
    result += next
    fractional ||= !Number.isInteger(next)
  }
  if (!Number.isFinite(result)) return null
  if (fractional && result >= Number.MAX_SAFE_INTEGER / 2) return exactBoundarySum(rows, value)
  return Math.abs(result) <= Number.MAX_SAFE_INTEGER ? result : null
}

export function sum<T>(rows: readonly T[], value: (row: T) => number) {
  const result = sumWithinRange(rows, value)
  if (result === null) throw new RangeError('Observation total exceeds safe numeric range')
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
