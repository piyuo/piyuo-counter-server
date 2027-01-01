import Link from 'next/link'
import { formatMetric, type Metric, type MetricValue } from '@/lib/metric-display'

const icons: Partial<Record<Metric, string>> = {
  passBy: 'M3 8h17m-4-4 4 4-4 4M21 16H4m4-4-4 4 4 4',
  stagnant: 'M12 3a9 9 0 1 0 9 9h-9zM16 3.9a9 9 0 0 1 4.1 4.1H16z',
  dwellTimeMean: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  occupancyMean: 'M15 19v-2a3 3 0 0 0-3-3h-1a3 3 0 0 0-3 3v2m10 0v-2a3 3 0 0 0-2-2.8M5 19v-2a3 3 0 0 1 2-2.8M14 8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0ZM6 6a2 2 0 0 0 0 4m11-4a2 2 0 0 1 0 4',
  occupancyMax: 'm3 17 5-6 5 3 7-8m-5 0h5v5',
}

export function MetricIcon({ metric }: { metric: Metric }) {
  return (
    <svg className="metric-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none"
      stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
      <path d={icons[metric] ?? icons.passBy} />
    </svg>
  )
}

export function MetricFigure({ value, metric, target, mode, omitTarget = false }: {
  value: MetricValue
  metric: Metric
  target: string
  mode: 'rate' | 'count'
  omitTarget?: boolean
}) {
  const formatted = formatMetric(value, metric, target, mode)
  const [figure, unit] = formatted.match(/^([\d,.]+)(.*)$/)?.slice(1) ?? [formatted, '']
  const showUnit = unit && !(omitTarget && metric.startsWith('occupancy'))
  const groups = figure.length > 11 ? figure.split(',') : [figure]
  return <span className="metric-figure">
    {groups.length > 1 ? (
      <strong className="long-value">{groups.map((group, index) => (
        <span key={index}>{index > 0 && <>,<wbr /></>}{group}</span>
      ))}</strong>
    ) : <strong className={typeof value === 'number' ? undefined : 'missing-value'}>{figure}</strong>}
    {showUnit && <span className="metric-unit">{unit.trimStart()}</span>}
  </span>
}

export function MetricCard({ metric, label, href, selected, value, recorded, target, support }: {
  metric: Metric
  label: string
  href: string
  selected: boolean
  value: MetricValue
  recorded: MetricValue
  target: string
  support?: string
}) {
  const hero = metric === 'passBy'
  return (
    <Link href={href} className={'panel metric-card' + (hero ? ' metric-hero' : '')} aria-current={selected ? 'true' : undefined}>
      <div className="metric-card-label"><MetricIcon metric={metric} /><span>{label}</span></div>
      {selected && <svg className="metric-selected" viewBox="0 0 20 20" aria-hidden="true">
        <circle cx="10" cy="10" r="7.5" /><path d="m6.5 10 2.3 2.3 4.5-4.5" />
      </svg>}
      <MetricFigure value={value} metric={metric} target={target} mode={hero ? 'rate' : 'count'} omitTarget />
      {hero ? <small>Recorded total <strong>{formatMetric(recorded, metric, target, 'count')}</strong></small> : support && <small>{support}</small>}
    </Link>
  )
}
