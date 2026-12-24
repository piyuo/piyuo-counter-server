import type { Observation } from '@/docs/server-build/contract'

export { businessDate } from '@/docs/server-build/contract'

export function civilDate(year: number, month: number, day: number) {
  const date = new Date(0)
  date.setUTCFullYear(year, month - 1, day)
  return date
}

export function parseCivil(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const [year, month, day] = value.split('-').map(Number)
  const date = civilDate(year, month, day)
  return year > 0 && date.toISOString().slice(0, 10) === value ? date : null
}

export function shiftDate(value: string, days: number) {
  const date = parseCivil(value)
  if (!date) return null
  date.setUTCDate(date.getUTCDate() + days)
  const shifted = date.toISOString().slice(0, 10)
  return parseCivil(shifted) ? shifted : null
}

export function slot(row: Pick<Observation, 'hour' | 'minute'>) {
  return row.hour * 60 + row.minute
}

export function identity(row: Observation) {
  return [row.target, row.granularity, slot(row)].join('/')
}

export function clockLabel(minutes: number) {
  return [Math.floor(minutes / 60), minutes % 60].map(value => String(value).padStart(2, '0')).join(':')
}
