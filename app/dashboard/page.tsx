import Link from 'next/link'
import { businessPeriods } from '@/server.config'
import { BusinessPeriods } from '@/components/business-periods'
import { businessPeriodsSchema, summarizeBusinessPeriods } from '@/lib/analytics/business-periods'
import { DashboardFilters, InsightControl } from '@/components/dashboard-filters'
import { MetricCard, MetricFigure, MetricIcon } from '@/components/metric-card'
import { HourlyChart } from '@/components/charts/hourly-chart'
import { EmptyDashboard, UnavailableObservations } from '@/components/states'
import { breakdown, hourlySeries, measurement, percentChange, visibleValue } from '@/lib/analytics/metrics'
import { comparisons, loadDashboard, targetLabel, type Search } from '@/lib/insights/dashboard'
import { formatChange, formatMetric, isEvent, metrics, missingSamples, number, observedTime, type Metric } from '@/lib/metric-display'
import { clockLabel, parseCivil, slot } from '@/lib/observations/civil'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Traffic Insights' }

const configuredPeriods = businessPeriodsSchema.parse(businessPeriods)
const cards: Metric[] = ['passBy', 'stagnant', 'dwellTimeMean', 'occupancyMean', 'occupancyMax']
const dayLabel = new Intl.DateTimeFormat('en', { dateStyle: 'long', timeZone: 'UTC' })
const recordedDateLabel = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' })

export default async function Dashboard({ searchParams }: { searchParams: Promise<Search> }) {
  const { sample, devices, selection, incomplete } = await loadDashboard(await searchParams)
  return (
    <>
      <div className="page-heading">
        <div><h1>Traffic Insights</h1><p>Understand your recorded traffic.</p></div>
        {sample && <div className="source-control"><strong>Sample data</strong><Link href="/dashboard">View uploaded observations</Link></div>}
        {!sample && devices.length > 0 && <Link href="/dashboard?source=sample" className="sample-link">Explore sample data</Link>}
      </div>
      {selection ? <DashboardContent selection={selection} devices={devices} /> : incomplete ? <UnavailableObservations /> : <EmptyDashboard />}
    </>
  )
}

function DashboardContent({ selection, devices }: {
  selection: NonNullable<Awaited<ReturnType<typeof loadDashboard>>['selection']>
  devices: Awaited<ReturnType<typeof loadDashboard>>['devices']
}) {
  const { area, target, date, cutoff, primary, previous, metric, mode, comparison, comparisonDate, selections, url, primaryUnavailable, comparisonUnavailable } = selection
  const hasComparison = comparison !== 'none'
  const chartMode = isEvent(metric) ? mode : 'count'
  const current = breakdown(primary, area)
  const prior = breakdown(previous, area)
  const selectedValue = visibleValue(measurement(current, metric), 'rate')
  const historicalValue = visibleValue(measurement(prior, metric), 'rate')
  const dailyChange = percentChange(selectedValue, historicalValue)
  const series = hourlySeries(primary, previous, area, metric, chartMode)
  const detailUrl = (hour: number) => url({ hour: String(hour) }, '/dashboard/observations')
  const points = series.map(row => ({
    hour: clockLabel(row.hour * 60),
    primary: row.primary,
    comparison: row.comparison,
    primarySeconds: row.primarySeconds,
    comparisonSeconds: row.comparisonSeconds,
    detail: row.records ? detailUrl(row.hour) : null,
  }))
  const first = primary[0]
  const firstHour = primary.find(row => row.coveredSeconds > 0)?.hour ?? first?.hour
  const labelDate = (value: string) => dayLabel.format(parseCivil(value)!)
  return (
    <>
      {!!selection.device.unavailableDates?.length && (
        <p className="notice">Some days for this device are unavailable. The date, target and area lists may be incomplete.</p>
      )}
      <DashboardFilters
        selection={selections}
        devices={devices.map(device => [device.key, device.label])}
        targets={selection.targets.map(value => [value, targetLabel[value]])}
        areas={selection.areaOptions.map(([id, name]) => [String(id), name])}
        dates={selection.dates.map(value => [value, recordedDateLabel.format(parseCivil(value)!)])}
      />
      <section className="period" aria-label="Observation window">
        <div><strong>{labelDate(date)}</strong>
          {first && <span>{clockLabel(slot(first))}–{clockLabel(cutoff)} · {observedTime(current.coveredSeconds)} observed</span>}
        </div>
      </section>
      {primaryUnavailable && <UnavailableObservations selectedDay />}
      {!primaryUnavailable && current.areas.length === 0 && <section className="panel empty compact"><h2>No observations for this selection</h2><p>Choose another device, target, area or business date.</p></section>}
      {current.areas.length > 0 && current.coveredSeconds === 0 && (
        <p className="notice">The selected observations have zero recorded coverage. Metric values are unavailable.</p>
      )}
      {current.areas.length > 0 && (
        <div className="metric-grid" aria-label="Daily metrics">
          {cards.map(card => {
            const measured = measurement(current, card)
            const support = card === 'stagnant' ? 'Recorded total' : measured.samples === 0 ? missingSamples(card) :
              card === 'dwellTimeMean' && measured.samples !== null ? number(measured.samples) + ' completed visits' : undefined
            return <MetricCard key={card} metric={card} label={metrics[card].label} href={url({ metric: card })}
              selected={card === metric} value={visibleValue(measured, card === 'passBy' ? 'rate' : 'count')}
              recorded={measured.recorded} target={target} support={support} />
          })}
        </div>
      )}
      <section className="selected-insight" aria-labelledby="insight-heading" id="insight">
        <h2 id="insight-heading"><MetricIcon metric={metric} />{metrics[metric].label}</h2>
        <InsightControl selection={selections} field="comparison" options={Object.entries(comparisons)} />
        {hasComparison && (
          <div className="panel daily-comparison">
            <dl>
              <div><dt>Selected date <time dateTime={date}>{labelDate(date)}</time></dt>
                <dd><MetricFigure value={primaryUnavailable ? 'unavailable' : selectedValue} metric={metric} target={target} mode="rate" /></dd>
              </div>
              <div><dt>{comparisons[comparison]} {comparisonDate && <time dateTime={comparisonDate}>{labelDate(comparisonDate)}</time>}</dt>
                <dd><MetricFigure value={comparisonUnavailable || historicalValue === 'unavailable' ? null : historicalValue} metric={metric} target={target} mode="rate" /></dd>
              </div>
            </dl>
            <p className="subtle">
              {comparisonUnavailable || historicalValue === 'unavailable' ? 'Comparison value unavailable.' :
                primaryUnavailable ? 'Selected date unavailable.' : prior.coveredSeconds
                  ? observedTime(prior.coveredSeconds) + ' observed on the comparison date.' : 'No observations for comparison.'}
              {dailyChange === 'unavailable' ? ' Change unavailable.' : dailyChange !== null && (
                <span className="comparison-change"> {formatChange(dailyChange)} vs {comparisons[comparison].toLowerCase()}</span>
              )}
            </p>
            <details className="comparison-method">
              <summary>Comparison method</summary>
              <p>Both dates use business-local observation slots before {clockLabel(cutoff)}.
                {isEvent(metric) && ' Each date’s rate uses its own observed time.'}
                {' '}Percentage change requires available values and a positive historical baseline.</p>
            </details>
          </div>
        )}
        {!primaryUnavailable && (
          <BusinessPeriods
            periods={summarizeBusinessPeriods(configuredPeriods, primary, previous, area, metric)}
            metric={metric} target={target}
            comparisonLabel={hasComparison && !comparisonUnavailable ? comparisons[comparison].toLowerCase() : undefined}
          />
        )}
        {!primaryUnavailable && (primary.length > 0 || previous.length > 0) && (
          <section className="panel section-panel chart-panel" id="hourly">
            <div className="section-heading split-heading">
              <div><h3>Hourly Activity</h3><p>Business-local time</p></div>
              {isEvent(metric) && <InsightControl selection={selections} field="mode"
                options={[['rate', 'Hourly rate'], ['count', 'Recorded count']]} />}
            </div>
            <HourlyChart points={points} metric={metric} mode={chartMode} target={target} comparisonLabel={hasComparison ? comparisons[comparison] : undefined} />
            <details className="disclosure hourly-disclosure">
              <summary>View hourly data table
                <svg className="chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg>
              </summary>
              <div className="table-scroll">
                <table>
                  <caption className="sr-only">{metrics[metric].label} by business-local hour</caption>
                  <thead><tr><th scope="col">Hour</th><th scope="col">Selected date</th><th scope="col">Observed</th>
                    {hasComparison && <><th scope="col">Comparison</th><th scope="col">Comparison observed</th><th scope="col">Change</th></>}
                  </tr></thead>
                  <tbody>{points.map(point => {
                    const change = percentChange(point.primary, point.comparison)
                    return <tr key={point.hour}>
                      <th scope="row">{point.detail ? <Link href={point.detail}>{point.hour}</Link> : point.hour}</th>
                      <td>{formatMetric(point.primary, metric, target, chartMode)}</td>
                      <td>{point.primarySeconds ? observedTime(point.primarySeconds) : '—'}</td>
                      {hasComparison && <>
                        <td>{formatMetric(point.comparison, metric, target, chartMode)}</td>
                        <td>{point.comparisonSeconds ? observedTime(point.comparisonSeconds) : '—'}</td>
                        <td>{change === null ? '—' : formatChange(change)}</td>
                      </>}
                    </tr>
                  })}</tbody>
                </table>
              </div>
            </details>
          </section>
        )}
        {(primary.length > 0 || previous.length > 0) && !primaryUnavailable && (
          <details className="disclosure insight-tools">
            <summary>Metric definitions and additional metrics</summary>
            <dl className="metric-definitions">
              <div><dt>Pass-by Traffic and Lingering</dt><dd>Recorded counts describe tracker activity. Hourly rates divide those counts by observed time.</dd></div>
              <div><dt>Avg. Stay</dt><dd>Mean stay duration across completed visits.</dd></div>
              <div><dt>Avg. Occupancy</dt><dd>Frame-weighted mean occupancy.</dd></div>
              <div><dt>Peak Occupancy</dt><dd>Highest sampled occupancy.</dd></div>
            </dl>
            <ul className="additional-metrics">
              {selection.availableMetrics.filter(key => !cards.includes(key)).map(key => (
                <li key={key}><Link href={url({ metric: key }) + '#insight'} aria-current={metric === key ? 'true' : undefined}>{metrics[key].label}</Link></li>
              ))}
            </ul>
          </details>
        )}
        {firstHour !== undefined && (
          <section className="panel section-panel summary-panel">
            <div><h3>Observation summary</h3>
              <p>{number(primary.length)} stored observations · {observedTime(current.coveredSeconds)} observed</p>
              <p className="subtle">Rates use observation-level coverage. The selected area is absent in {number(primary.length - current.areas.length)} stored slots.</p>
              <p className="subtle">Event counts describe tracker activity. Gaps indicate unavailable measurements.</p>
            </div>
            <Link href={detailUrl(firstHour)} className="button secondary">Inspect observations <span aria-hidden="true">→</span></Link>
          </section>
        )}
      </section>
    </>
  )
}
