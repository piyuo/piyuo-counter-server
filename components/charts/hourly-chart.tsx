'use client'

import { useRouter } from 'next/navigation'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatMetric, metrics, number, observedTime, type Metric, type MetricValue } from '@/lib/metric-display'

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
          <BarChart data={chartData} margin={{ top: 12, right: 4, bottom: 4, left: 0 }} barGap={3}>
            <defs>
              <pattern id="comparison-fill" width="5" height="5" patternUnits="userSpaceOnUse">
                <rect width="5" height="5" fill="#e1e6ee" />
                <path d="M-1 1l2 -2M0 5l5 -5M4 6l2 -2" stroke="#68768a" strokeWidth="1" />
              </pattern>
            </defs>
            <CartesianGrid vertical={false} stroke="#e4e9f0" />
            <XAxis dataKey="hour" tickLine={false} axisLine={{ stroke: '#cdd6e2' }} tick={{ fontSize: 11, fill: '#4a596d' }} minTickGap={18} />
            <YAxis width={50} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#4a596d' }} tickFormatter={value => number(value, 2)} domain={[0, max => max || 1]} />
            <Tooltip
              filterNull={false}
              cursor={{ fill: '#edf2f8' }}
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
            <Bar dataKey="primary" name="Selected date" fill="#41699c" radius={[3, 3, 0, 0]} maxBarSize={26}
              minPointSize={zeroMarker} isAnimationActive={false} className="primary-bar"
              onClick={(_, index) => { const href = points[index]?.detail; if (href) router.push(href) }} />
            {comparisonLabel && <Bar dataKey="comparison" name={comparisonLabel} fill="url(#comparison-fill)" stroke="#68768a"
              strokeWidth={1} radius={[2, 2, 0, 0]} maxBarSize={26} minPointSize={zeroMarker} isAnimationActive={false} />}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </>
  )
}
