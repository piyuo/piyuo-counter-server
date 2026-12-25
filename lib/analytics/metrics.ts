import 'server-only'
import type { AreaActivity, Observation } from '@/docs/server-build/contract'
import { inWindow, sum, sumWithinRange } from './aggregation'
import { isEvent, metrics, type Metric, type MetricValue } from '@/lib/metric-display'

export function breakdown(rows: readonly Observation[], areaId: number) {
  return {
    coveredSeconds: sum(rows, row => row.coveredSeconds),
    areas: rows.flatMap(row => row.areas.filter(candidate => candidate.areaId === areaId)),
  }
}

const fields = {
  occupancyMean: ['occupancySampleCount', 'occupancySum'],
  occupancyMax: ['occupancySampleCount', 'occupancyMax'],
  dwellTimeMean: ['dwellSampleCount', 'dwellSumSeconds'],
  dwellTimeMax: ['dwellSampleCount', 'dwellMaxSeconds'],
} as const satisfies Record<string, readonly [keyof AreaActivity, keyof AreaActivity]>

function boundedValue(value: number): MetricValue {
  return Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER ? value : 'unavailable'
}

export function measurement(data: ReturnType<typeof breakdown>, metric: Metric): {
  recorded: MetricValue; value: MetricValue; samples: number | null; numerator: number | null
} {
  const { areas, coveredSeconds } = data
  const available = areas.length > 0 && coveredSeconds > 0
  if (isEvent(metric)) {
    const numerator = sumWithinRange(areas, area => area[metric])
    return {
      recorded: available ? numerator ?? 'unavailable' : null,
      value: available ? (numerator === null ? 'unavailable' : boundedValue(numerator / coveredSeconds * 3600)) : null,
      samples: null,
      numerator,
    }
  }
  const [countField, valueField] = fields[metric]
  const samples = sumWithinRange(areas, area => area[countField])
  const mean = metric.endsWith('Mean')
  const numerator = mean ? sumWithinRange(areas, area => area[valueField]) : areas.reduce((max, area) => Math.max(max, area[valueField]), 0)
  let value: MetricValue = null
  if (available && !mean) value = numerator
  if (available && mean && samples !== 0) {
    value = numerator === null || samples === null ? 'unavailable' : boundedValue(numerator / samples)
  }
  return { recorded: null, value, samples, numerator }
}

export function visibleValue(measured: ReturnType<typeof measurement>, mode: 'rate' | 'count') {
  if (mode === 'count' && measured.recorded !== null) return measured.recorded
  return measured.samples === 0 ? null : measured.value
}

export function detailValue(row: Observation, areaId: number, metric: Metric) {
  const area = row.areas.find(candidate => candidate.areaId === areaId)
  if (!area) return null
  if (isEvent(metric)) return area[metric]
  const [count, value] = fields[metric]
  if (!area[count]) return null
  return metric.endsWith('Mean') ? area[value] / area[count] : area[value]
}

export function percentChange(current: MetricValue, prior: MetricValue): MetricValue {
  if (current === null || prior === null || (typeof prior === 'number' && prior <= 0)) return null
  if (current === 'unavailable' || prior === 'unavailable') return 'unavailable'
  const change = (current - prior) / prior
  return boundedValue(change * 100) === 'unavailable' ? 'unavailable' : change
}

export function hourlySeries(primary: readonly Observation[], comparison: readonly Observation[], area: number, metric: Metric, mode: 'rate' | 'count') {
  return Array.from({ length: 24 }, (_, hour) => {
    const start = hour * 60
    const first = inWindow(primary, start, start + 60)
    const second = inWindow(comparison, start, start + 60)
    const current = breakdown(first, area)
    const prior = breakdown(second, area)
    return {
      hour,
      primary: visibleValue(measurement(current, metric), mode),
      comparison: visibleValue(measurement(prior, metric), mode),
      primarySeconds: current.coveredSeconds,
      comparisonSeconds: prior.coveredSeconds,
      records: first.length,
    }
  })
}

export function eligibleMetrics(area: number) {
  return (Object.keys(metrics) as Metric[]).filter(metric => area !== 0 || (metric !== 'entry' && metric !== 'exit'))
}
