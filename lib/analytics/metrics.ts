import 'server-only'
import type { AreaActivity, Observation } from '@/docs/server-build/contract'
import { inWindow, sum } from './aggregation'
import { isEvent, metrics, type Metric } from '@/lib/metric-display'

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

export function measurement(data: ReturnType<typeof breakdown>, metric: Metric) {
  const { areas, coveredSeconds } = data
  const available = areas.length > 0 && coveredSeconds > 0
  if (isEvent(metric)) {
    const total = sum(areas, area => area[metric])
    return { recorded: available ? total : null, value: available ? total / coveredSeconds * 3600 : null, samples: null, numerator: total }
  }
  const [countField, valueField] = fields[metric]
  const samples = sum(areas, area => area[countField])
  const mean = metric.endsWith('Mean')
  const numerator = mean ? sum(areas, area => area[valueField]) : areas.reduce((max, area) => Math.max(max, area[valueField]), 0)
  const value = available && (!mean || samples > 0) ? (mean ? numerator / samples : numerator) : null
  return { recorded: null, value, samples, numerator }
}

export function visibleValue(data: ReturnType<typeof breakdown>, metric: Metric, mode: 'rate' | 'count') {
  const measured = measurement(data, metric)
  if (isEvent(metric) && mode === 'count') return measured.recorded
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

export function percentChange(current: number | null, prior: number | null) {
  return current !== null && prior !== null && prior > 0 ? (current - prior) / prior : null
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
      primary: visibleValue(current, metric, mode),
      comparison: visibleValue(prior, metric, mode),
      primarySeconds: current.coveredSeconds,
      comparisonSeconds: prior.coveredSeconds,
      records: first.length,
    }
  })
}

export function eligibleMetrics(area: number) {
  return (Object.keys(metrics) as Metric[]).filter(metric => area !== 0 || (metric !== 'entry' && metric !== 'exit'))
}
