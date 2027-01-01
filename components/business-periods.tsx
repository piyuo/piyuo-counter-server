import type { summarizeBusinessPeriods } from '@/lib/analytics/business-periods'
import { formatChange, isEvent, missingSamples, observedTime, type Metric } from '@/lib/metric-display'
import { MetricFigure } from './metric-card'

export function BusinessPeriods({ periods, metric, target, comparisonLabel }: {
  periods: ReturnType<typeof summarizeBusinessPeriods>
  metric: Metric
  target: string
  comparisonLabel?: string
}) {
  if (periods.length === 0) return null
  return (
    <section className="business-periods" aria-labelledby="business-periods-heading">
      <div className="section-heading">
        <h3 id="business-periods-heading">Business Periods</h3>
      </div>
      <div className="business-period-grid">
        {periods.map(({ name, start, end, value, coveredSeconds, change }, index) => (
          <article className="panel business-period-card" key={index}>
            <h4>{name}</h4>
            <p className="subtle">{start}–{end}</p>
            <MetricFigure value={value} metric={metric} target={target} mode="rate" />
            {coveredSeconds > 0 && <p className="subtle">Based on {observedTime(coveredSeconds)}</p>}
            {value === null && <p className="subtle">{coveredSeconds && !isEvent(metric) ? missingSamples(metric) : 'No observations'}</p>}
            {comparisonLabel && typeof change === 'number' && (
              <p className="metric-baseline">{formatChange(change)} vs {comparisonLabel}</p>
            )}
          </article>
        ))}
      </div>
    </section>
  )
}
