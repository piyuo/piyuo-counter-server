import type { summarizeBusinessPeriods } from '@/lib/analytics/business-periods'
import { formatChange, formatMetric, metrics, observedTime } from '@/lib/metric-display'

export function BusinessPeriods({ periods, target, comparisonLabel }: {
  periods: ReturnType<typeof summarizeBusinessPeriods>
  target: string
  comparisonLabel?: string
}) {
  if (periods.length === 0) return null
  return (
    <section className="business-periods" aria-labelledby="business-periods-heading">
      <div className="section-heading">
        <h2 id="business-periods-heading">Business Periods</h2>
        <p>{metrics.passBy.label}</p>
      </div>
      <div className="business-period-grid">
        {periods.map(({ name, start, end, rate, coveredSeconds, change }, index) => (
          <article className="panel business-period-card" key={index}>
            <h3>{name}</h3>
            <p className="subtle">{start}–{end}</p>
            <strong className="business-period-rate">{formatMetric(rate, 'passBy', target, 'rate')}</strong>
            {typeof rate === 'number' && <p className="subtle">Based on {observedTime(coveredSeconds)}</p>}
            {rate === null && <p className="subtle">No observations</p>}
            {comparisonLabel && typeof change === 'number' && (
              <p className="metric-baseline">{formatChange(change)} vs {comparisonLabel}</p>
            )}
          </article>
        ))}
      </div>
    </section>
  )
}
