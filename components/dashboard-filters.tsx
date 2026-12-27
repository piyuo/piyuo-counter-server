'use client'

import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

type Option = readonly [string, string]
type Props = {
  selection: Record<string, string>
  devices: Option[]
  targets: Option[]
  areas: Option[]
  dates: string[]
  comparisons: Option[]
}

export function DashboardFilters({ selection, devices, targets, areas, dates, comparisons }: Props) {
  const router = useRouter()
  const [date, setDate] = useState(selection.date)
  function change(name: string, value: string) {
    const parameters = new URLSearchParams(selection)
    parameters.set(name, value)
    if (name === 'device' || name === 'target') {
      for (const dependent of ['area', 'date']) parameters.delete(dependent)
      if (name === 'device') parameters.delete('target')
    }
    router.push('/dashboard?' + parameters)
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    change('date', date)
  }
  const select = (name: string, label: string, options: Option[], description?: string) => (
    <div className="field">
      <label htmlFor={'filter-' + name}>{label}</label>
      <select id={'filter-' + name} aria-describedby={description} value={selection[name]} onChange={event => change(name, event.target.value)}>
        {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
      </select>
    </div>
  )
  return (
    <form className="panel filters" onSubmit={submit} aria-label="Dashboard filters">
      <div className="device-field">
        {devices.length > 1 ? select('device', selection.source ? 'Device' : 'Device ID', devices,
          selection.source ? undefined : 'device-guidance') : (
          <dl>
            <dt>Device ID</dt>
            <dd>{selection.device}</dd>
          </dl>
        )}
        {!selection.source && <p className="subtle" id="device-guidance">You can find your device ID in the Settings page of Piyuo Counter.</p>}
      </div>
      <div className="filter-grid">
        {select('target', 'Target', targets)}
        {select('area', 'Area', areas)}
        <div>
          <label htmlFor="business-date">Business date</label>
          <div className="date-field">
            <input id="business-date" type="date" min="0001-01-01" max="9999-12-31" value={date} onChange={event => setDate(event.target.value)} required />
            <button className="button secondary" type="submit">Go</button>
          </div>
        </div>
      </div>
      <div className="filter-bottom">
        {select('comparison', 'Comparison', comparisons)}
        <div className="field">
          <label htmlFor="recorded-date">Dates with observations</label>
          <select id="recorded-date" value={dates.includes(selection.date) ? selection.date : ''} onChange={event => change('date', event.target.value)}>
            <option disabled value="">Choose a date</option>
            {dates.map(value => <option key={value} value={value}>{value}</option>)}
          </select>
        </div>
      </div>
    </form>
  )
}

export function MetricControls({ selection, options, eventMetric }: {
  selection: Record<string, string>; options: Option[]; eventMetric: boolean
}) {
  const router = useRouter()
  function change(name: string, value: string) {
    router.push('/dashboard?' + new URLSearchParams({ ...selection, [name]: value }))
  }
  return (
    <div className="chart-controls">
      <div className="field">
        <label htmlFor="chart-metric">Metric</label>
        <select id="chart-metric" value={selection.metric} onChange={event => change('metric', event.target.value)}>
          {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
        </select>
      </div>
      {eventMetric && <div className="field">
        <label htmlFor="chart-mode">Display</label>
        <select id="chart-mode" value={selection.mode} onChange={event => change('mode', event.target.value)}>
          <option value="rate">Hourly rate</option>
          <option value="count">Recorded count</option>
        </select>
      </div>}
    </div>
  )
}
