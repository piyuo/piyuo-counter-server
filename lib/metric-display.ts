export const metrics = {
  passBy: { label: 'Pass-by Traffic', kind: 'event' },
  stagnant: { label: 'Lingering', kind: 'event' },
  entry: { label: 'Entries', kind: 'event' },
  exit: { label: 'Exits', kind: 'event' },
  appear: { label: 'Appeared', kind: 'event' },
  disappear: { label: 'Disappeared', kind: 'event' },
  occupancyMean: { label: 'Average Occupancy', kind: 'occupancy' },
  occupancyMax: { label: 'Maximum Occupancy', kind: 'occupancy' },
  dwellTimeMean: { label: 'Avg. Completed Stay', kind: 'dwell' },
  dwellTimeMax: { label: 'Longest Completed Stay', kind: 'dwell' },
} as const

export type Metric = keyof typeof metrics
export type MetricValue = number | null | 'unavailable'
export type EventMetric = { [Key in Metric]: typeof metrics[Key]['kind'] extends 'event' ? Key : never }[Metric]
export const eventMetrics = ['passBy', 'stagnant', 'entry', 'exit', 'appear', 'disappear'] as const

export function isEvent(metric: Metric): metric is EventMetric {
  return metrics[metric].kind === 'event'
}

export function number(value: number, maximumFractionDigits = 0) {
  return new Intl.NumberFormat('en', { maximumFractionDigits }).format(value)
}

export function duration(seconds: number) {
  const whole = Math.round(seconds)
  const units = [[86400, 'd'], [3600, 'h'], [60, 'm'], [1, 's']] as const
  const index = units.findIndex(([size]) => whole >= size)
  if (index < 0) return '0s'
  const [size, unit] = units[index]
  const [nextSize, nextUnit] = units[index + 1] ?? [1, 's']
  const rest = Math.floor((whole % size) / nextSize)
  return number(Math.floor(whole / size)) + unit + (rest ? ' ' + rest + nextUnit : '')
}

export function observedTime(seconds: number) {
  return seconds < 60 ? number(seconds) + ' s' : number(Math.round(seconds / 60)) + ' min'
}

export function formatMetric(value: MetricValue, metric: Metric, target: string, mode: 'rate' | 'count') {
  if (value === null) return '—'
  if (value === 'unavailable') return 'Unavailable'
  const kind = metrics[metric].kind
  if (kind === 'dwell') return duration(value)
  if (kind === 'occupancy') {
    const unit = target === 'people' ? (value === 1 ? 'person' : 'people') : (value === 1 ? 'vehicle' : 'vehicles')
    return number(value, metric === 'occupancyMean' ? 2 : 0) + ' ' + unit
  }
  return number(value) + (mode === 'rate' ? ' /hr' : '')
}

export function missingSamples(metric: Metric) {
  return metrics[metric].kind === 'occupancy' ? 'No occupancy samples' : 'No completed visits'
}

const percentFormat = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' })

export function formatChange(value: Exclude<MetricValue, null>) {
  return value === 'unavailable' ? 'Unavailable' : percentFormat.format(value)
}
