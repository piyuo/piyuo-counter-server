import Link from 'next/link'
import { fiveMinuteSlots, inWindow } from '@/lib/analytics/aggregation'
import { breakdown, detailValue, measurement, visibleValue } from '@/lib/analytics/metrics'
import { config } from '@/lib/config'
import { loadDashboard, query, targetLabel, type Search } from '@/lib/insights/dashboard'
import { formatMetric, isEvent, metrics, missingSamples, number, observedTime } from '@/lib/metric-display'
import { clockLabel, parseCivil } from '@/lib/observations/civil'
import { DemoNotice, EmptyDashboard, UnavailableObservations } from '@/components/states'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Observation detail' }
const dateLabel = new Intl.DateTimeFormat('en', { dateStyle: 'long', timeZone: 'UTC' })

export default async function Observations({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams
  const { sample, selection: selected, incomplete } = await loadDashboard(search, true)
  if (!selected) return incomplete ? <UnavailableObservations /> : <EmptyDashboard />
  const { area, areaOptions, date, device, metric, primary, target, url } = selected
  const requestedHour = query(search, 'hour')
  const hour = /^(?:[01]?\d|2[0-3])$/.test(requestedHour) ? Number(requestedHour) : primary[0]?.hour ?? 0
  const start = hour * 60
  const rows = inWindow(primary, start, start + 60)
  const slots = fiveMinuteSlots(rows, hour)
  const data = breakdown(rows, area)
  const measured = measurement(data, metric)
  const event = isEvent(metric)
  const value = visibleValue(measured, 'rate')
  const subtotal = visibleValue(measured, 'count')
  const rawAllowed = sample || config.rawInspection
  const availableHours = [...new Set(primary.map(row => row.hour))]
  const index = availableHours.indexOf(hour)
  const detail = (next: number) => url({ hour: String(next) }, '/dashboard/observations')
  return (
    <>
      <Link className="back-link" href={url() + '#hourly'}>← Traffic Insights</Link>
      <div className="page-heading">
        <div><h1>{metrics[metric].label}</h1>
          <p>{device.label} · {targetLabel[target]} · {areaOptions.find(([id]) => id === area)?.[1]}</p>
        </div>
        {sample && <div className="source-control"><strong>Sample data</strong><Link href="/dashboard">View uploaded observations</Link></div>}
      </div>
      {config.demo && !sample && <DemoNotice />}
      {selected.primaryUnavailable ? <>
        <p>{dateLabel.format(parseCivil(date)!)} · {clockLabel(start)}–{clockLabel(start + 60)}</p>
        <UnavailableObservations selectedDay />
      </> : <section className="panel section-panel">
        <div className="section-heading split-heading">
          <div><h2>{dateLabel.format(parseCivil(date)!)} · {clockLabel(start)}–{clockLabel(start + 60)}</h2>
            <p>{data.coveredSeconds ? observedTime(data.coveredSeconds) + ' observed' : 'No observed time'}</p>
          </div>
          <div className="actions hour-nav">
            {index > 0 && <Link className="button secondary" href={detail(availableHours[index - 1])}>Previous hour</Link>}
            {index >= 0 && index < availableHours.length - 1 && <Link className="button secondary" href={detail(availableHours[index + 1])}>Next hour</Link>}
          </div>
        </div>
        {!rows.length && <p className="notice">No observations were stored for this hour.</p>}
        {event && <div className="detail-kpis">
          <div><span>Recorded count</span><strong>{formatMetric(subtotal, metric, target, 'count')}</strong></div>
          <div><span>Hourly rate</span><strong>{formatMetric(value, metric, target, 'rate')}</strong></div>
        </div>}
        <div className="table-scroll">
          <table>
            <caption className="sr-only">Five-minute observations</caption>
            <thead><tr><th scope="col">Time</th><th scope="col">{event ? 'Count' : 'Value'}</th><th scope="col">Observed seconds</th><th scope="col">Availability</th></tr></thead>
            <tbody>{slots.map(({ minute, observation }) => {
              const rowValue = observation ? detailValue(observation, area, metric) : null
              const reason = !observation ? 'Missing slot' : !observation.coveredSeconds ? 'Zero coverage' :
                !observation.areas.some(item => item.areaId === area) ? 'Area absent' : rowValue === null ? missingSamples(metric) : ''
              return (
                <tr key={minute}>
                  <th scope="row">{clockLabel(minute)}</th>
                  <td>{formatMetric(rowValue, metric, target, 'count')}</td>
                  <td>{observation?.coveredSeconds ? number(observation.coveredSeconds) : '—'}</td>
                  <td className="subtle">{reason}</td>
                </tr>
              )
            })}</tbody>
            <tfoot><tr><th scope="row">Subtotal</th><td>{formatMetric(subtotal, metric, target, 'count')}</td>
              <td>{data.coveredSeconds ? number(data.coveredSeconds) : '—'}</td><td /></tr></tfoot>
          </table>
        </div>
        {typeof value === 'number' && measured.numerator !== null && <p className="equation">
          {event ? <>{number(measured.numerator, 6)} events ÷ {number(data.coveredSeconds)} s × 3,600 = {formatMetric(value, metric, target, 'rate')}</>
            : metric.endsWith('Mean') ? <>{number(measured.numerator, 6)} {metric === 'dwellTimeMean' ? 'total stay seconds' : 'total sampled occupancy'} ÷ {number(measured.samples ?? 0)} {metric === 'dwellTimeMean' ? 'completed visits' : 'frames'} = {formatMetric(value, metric, target, 'rate')}</>
              : <>Maximum recorded slot value = {formatMetric(value, metric, target, 'rate')}</>}
        </p>}
        {event && <p className="subtle">Rates use observation-level coverage. A stored zero-coverage slot can contain a recorded count, but cannot produce a rate by itself.</p>}
        {rawAllowed && rows.length > 0 && <details className="disclosure">
          <summary>Inspect JSON</summary>
          <p>Reconstructed selection of stored observations for this hour.</p>
          <pre>{JSON.stringify({ schema: 2, observations: rows }, null, 2)}</pre>
        </details>}
      </section>}
    </>
  )
}
