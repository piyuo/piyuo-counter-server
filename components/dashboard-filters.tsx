'use client'

import { useRouter } from 'next/navigation'
import { type FormEvent } from 'react'
import { SelectionMenu, type Option } from './selection-menu'

type Props = {
  selection: Record<string, string>
  devices: Option[]
  targets: Option[]
  areas: Option[]
  dates: string[]
}

function filterUrl(selection: Record<string, string>, field: string, value: string) {
  const parameters = new URLSearchParams({ ...selection, [field]: value })
  if (field === 'device' || field === 'target') {
    parameters.delete('area')
    parameters.delete('date')
    if (field === 'device') parameters.delete('target')
  }
  return '/dashboard?' + parameters
}

export function DashboardFilters({ selection, devices, targets, areas, dates }: Props) {
  const router = useRouter()
  const change = (field: string, value: string) => router.push(filterUrl(selection, field, value), { scroll: false })
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const date = new FormData(event.currentTarget).get('date')
    if (typeof date === 'string') change('date', date)
  }

  const field = (name: string, label: string, options: Option[]) => options.length > 1 ? (
    <SelectionMenu label={label} options={options} value={selection[name]} onChange={value => change(name, value)} />
  ) : (
    <dl className="static-field">
      <dt className="control-label">{label}</dt>
      <dd>{options[0]?.[1]}</dd>
    </dl>
  )

  return (
    <form className="filters" onSubmit={submit} aria-label="Dashboard filters">
      <div className="device-field">
        {field('device', selection.source ? 'Device' : 'Device ID', devices)}
        {!selection.source && (
          <details className="device-help">
            <summary aria-label="Find or copy your device ID">?</summary>
            <div className="panel">
              <p>Find your device ID in Settings in the Piyuo Counter App.</p>
              <label htmlFor="selected-device-id">Selected device ID</label>
              <input id="selected-device-id" value={selection.device} readOnly onFocus={event => event.target.select()} />
            </div>
          </details>
        )}
      </div>
      {field('target', 'Target', targets)}
      {field('area', 'Area', areas)}
      <div className="date-filter">
        <label htmlFor="business-date" className="control-label">Business date</label>
        <div className="date-field">
          <input key={selection.date} id="business-date" name="date" type="date" min="0001-01-01" max="9999-12-31" defaultValue={selection.date} required />
          <button className="button secondary" type="submit">Go</button>
        </div>
      </div>
      {dates.length > 0 && (
        <SelectionMenu label="Dates with observations" options={dates.map(value => [value, value])}
          value={selection.date} placeholder="Choose a date" onChange={value => change('date', value)} />
      )}
    </form>
  )
}

export function InsightControl({ selection, field, options }: {
  selection: Record<string, string>
  field: 'comparison' | 'mode'
  options: readonly Option[]
}) {
  const router = useRouter()
  return <SelectionMenu
    label={field === 'comparison' ? 'Compare with' : 'Display'}
    options={options} value={selection[field]} inline
    onChange={value => router.push(filterUrl(selection, field, value), { scroll: false })}
  />
}
