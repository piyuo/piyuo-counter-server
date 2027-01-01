'use client'

import { useRouter } from 'next/navigation'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatMetric, metrics, observedTime, type Metric, type MetricValue } from '@/lib/metric-display'

const hourTicks = ['00:00', '04:00', '08:00', '12:00', '16:00', '20:00']
const axisNumber = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 2 })

export type HourPoint = {
  hour: string
  primary: MetricValue
  comparison: MetricValue
  primarySeconds: number
  comparisonSeconds: number
  detail: string | null
}

export function HourlyChart({ points, metric, mode, target, comparisonLabel }: {
  points: HourPoint[]; metric: Metric; mode: 'rate' | 'count'; target: string; comparisonLabel?: string
}) {
  const router = useRouter()
  const chartData = points.map(point => ({
    ...point,
    primary: typeof point.primary === 'number' ? point.primary : null,
    comparison: typeof point.comparison === 'number' ? point.comparison : null,
  }))
  const hasMissing = chartData.some(point => point.primary === null || (comparisonLabel && point.comparison === null))
  const zeroMarker = (value: number | null | undefined) => value === 0 ? 3 : 0
  const units = metrics[metric].kind === 'event'
    ? mode === 'rate' ? 'Events / hour' : 'Recorded events'
    : metrics[metric].kind === 'dwell' ? 'Seconds' : target === 'people' ? 'People' : 'Vehicles'
  return (
    <>
      <div className="chart-meta">
        <span>{units}</span>
        <div className="chart-legend">
          <span><i className="primary-key" /> Selected date</span>
          {comparisonLabel && <span><i className="comparison-key" /> {comparisonLabel}</span>}
        </div>
      </div>
      <div className="chart-wrap" aria-label={metrics[metric].label + ' by civil hour'}>
        <ResponsiveContainer minWidth={0} width="100%" height="100%" initialDimension={{ width: 900, height: 296 }}>
          <BarChart data={chartData} margin={{ top: 12, right: 8, bottom: 8, left: 0 }} barGap={3}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="hour" tickLine={false} axisLine={{ stroke: 'var(--line)' }}
              tick={{ fontSize: 12, fill: 'var(--muted)' }} ticks={hourTicks} interval={0} />
            <YAxis width={45} tickLine={false} axisLine={false} tickCount={5} niceTicks="snap125"
              tick={{ fontSize: 12, fill: 'var(--muted)' }} tickFormatter={value => axisNumber.format(value)}
              domain={[0, 'auto']} />
            <Tooltip
              filterNull={false}
              cursor={{ fill: 'var(--tint)' }}
              content={({ active, label }) => {
                const point = points.find(item => item.hour === label)
                if (!active || !point) return null
                return (
                  <div className="chart-tooltip">
                    <strong>{point.hour} · {metrics[metric].label}</strong>
                    <div>Selected date <b>{formatMetric(point.primary, metric, target, mode)}</b></div>
                    <small>{point.primarySeconds ? observedTime(point.primarySeconds) + ' observed' : 'No observed time'}</small>
                    {comparisonLabel && <>
                      <div>{comparisonLabel} <b>{formatMetric(point.comparison, metric, target, mode)}</b></div>
                      <small>{point.comparisonSeconds ? observedTime(point.comparisonSeconds) + ' observed' : 'No observed time'}</small>
                    </>}
                  </div>
                )
              }}
            />
            <Bar dataKey="primary" name="Selected date" fill="var(--accent)" radius={[4, 4, 0, 0]} maxBarSize={28}
              minPointSize={zeroMarker} isAnimationActive={false} className="primary-bar"
              onClick={(_, index) => { const href = points[index]?.detail; if (href) router.push(href) }} />
            {comparisonLabel && <Bar dataKey="comparison" name={comparisonLabel} fill="var(--comparison)"
              radius={[4, 4, 0, 0]} maxBarSize={28} minPointSize={zeroMarker} isAnimationActive={false} />}
          </BarChart>
        </ResponsiveContainer>
      </div>
      {hasMissing && <p className="subtle chart-gap-note">Gaps indicate no available observations for this metric. Short bars at the baseline indicate recorded zero.</p>}
    </>
  )
}
