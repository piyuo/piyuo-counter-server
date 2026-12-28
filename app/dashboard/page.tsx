import Link from 'next/link'
import { businessPeriods } from '@/server.config'
import { BusinessPeriods } from '@/components/business-periods'
import { businessPeriodsSchema, summarizeBusinessPeriods } from '@/lib/analytics/business-periods'
import { DashboardFilters, MetricControls } from '@/components/dashboard-filters'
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

export default async function Dashboard({ searchParams }: { searchParams: Promise<Search> }) {
  const { sample, devices, selection, incomplete } = await loadDashboard(await searchParams)
  return (
    <>
      <div className="page-heading">
        <div><h1>Traffic Insights</h1><p>Explore recorded activity by business date and civil hour.</p></div>
        {sample && <div className="source-control"><strong>Sample data</strong><Link href="/dashboard">View uploaded observations</Link></div>}
        {!sample && devices.length > 0 && <Link href="/dashboard?source=sample" className="button secondary">Explore sample data</Link>}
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
        key={new URLSearchParams(selections).toString()} selection={selections}
        devices={devices.map(device => [device.key, device.label])}
        targets={selection.targets.map(value => [value, targetLabel[value]])}
        areas={selection.areaOptions.map(([id, name]) => [String(id), name])}
        dates={selection.dates} comparisons={Object.entries(comparisons)}
      />
      <section className="period" aria-label="Observation window">
        <div><strong>{labelDate(date)}</strong>
          {first && <span>{clockLabel(slot(first))}–{clockLabel(cutoff)} · {observedTime(current.coveredSeconds)} observed</span>}
        </div>
        {hasComparison && (
          <p className="subtle">{comparisons[comparison]}{comparisonDate && ' · ' + labelDate(comparisonDate)}
            {' · '}{comparisonUnavailable ? 'Unavailable' : primaryUnavailable ? 'Selected date unavailable' : observedTime(prior.coveredSeconds) + ' observed'}
            {!primaryUnavailable && !comparisonUnavailable && cutoff < 1440 && ' · Both dates use slots before ' + clockLabel(cutoff)}
          </p>
        )}
      </section>
      {primaryUnavailable && <UnavailableObservations selectedDay />}
      {!primaryUnavailable && current.areas.length === 0 && <section className="panel empty compact"><h2>No observations for this selection</h2><p>Choose another device, target, area or business date.</p></section>}
      {current.areas.length > 0 && current.coveredSeconds === 0 && (
        <p className="notice">The selected observations have zero recorded coverage. Metric values are unavailable.</p>
      )}
      {current.areas.length > 0 && (
        <div className="metric-grid" aria-label="Daily metrics">
          {cards.map(card => {
            const event = isEvent(card)
            const measured = measurement(current, card)
            const value = visibleValue(measured, event ? 'count' : 'rate')
            const matchingBaseline = visibleValue(measurement(prior, card), 'rate')
            const change = percentChange(visibleValue(measured, 'rate'), matchingBaseline)
            const support = event ? 'Recorded total' : measured.samples === 0 ? missingSamples(card) :
              card === 'dwellTimeMean' && measured.samples !== null ? number(measured.samples) + ' completed visits' :
                card === 'occupancyMean' ? 'Frame-weighted mean' : 'Peak sampled value'
            return (
              <Link key={card} href={url({ metric: card }) + '#hourly'} className="panel metric-card"
                aria-current={card === metric ? 'true' : undefined}>
                <h2>{metrics[card].label}</h2>
                <div className="metric-values">
                  <div><strong>{formatMetric(value, card, target, 'count')}</strong><small>{support}</small></div>
                  {card === 'passBy' && <div><strong>{formatMetric(measured.value, card, target, 'rate')}</strong><small>Hourly rate</small></div>}
                </div>
                {hasComparison && (
                  <p className="metric-baseline">Comparison {formatMetric(matchingBaseline, card, target, 'rate')}
                    {change === 'unavailable' ? ' · Change unavailable' : change !== null && ' · ' + formatChange(change)}
                  </p>
                )}
              </Link>
            )
          })}
        </div>
      )}
      {!primaryUnavailable && (
        <BusinessPeriods
          periods={summarizeBusinessPeriods(configuredPeriods, primary, previous, area)}
          target={target}
          comparisonLabel={hasComparison && !comparisonUnavailable ? comparisons[comparison].toLowerCase() : undefined}
        />
      )}
      {!primaryUnavailable && (primary.length > 0 || previous.length > 0) && (
        <section className="panel section-panel chart-panel" id="hourly">
          <div className="section-heading split-heading">
            <div><h2>Hourly traffic</h2><p>{metrics[metric].label} · Business-local time</p></div>
            <MetricControls selection={selections} options={selection.availableMetrics.map(key => [key, metrics[key].label])} eventMetric={isEvent(metric)} />
          </div>
          <HourlyChart points={points} metric={metric} mode={chartMode} target={target} comparisonLabel={hasComparison ? comparisons[comparison] : undefined} />
          <details className="disclosure">
            <summary>View hourly data table</summary>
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
      {firstHour !== undefined && (
        <section className="panel section-panel summary-panel">
          <div><h2>Observation summary</h2>
            <p>{number(primary.length)} stored observations · {observedTime(current.coveredSeconds)} observed</p>
            <p className="subtle">Rates use observation-level coverage. The selected area is absent in {number(primary.length - current.areas.length)} stored slots.</p>
            <p className="subtle">Event counts describe tracker activity. Gaps indicate unavailable measurements.</p>
          </div>
          <Link href={detailUrl(firstHour)} className="button secondary">Inspect observations <span aria-hidden="true">→</span></Link>
        </section>
      )}
    </>
  )
}
