import 'server-only'
import { z } from 'zod'
import type { Observation } from '@/docs/server-build/contract'
import { inWindow } from './aggregation'
import { breakdown, measurement, percentChange } from './metrics'

const clock = /^(?:[01]\d|2[0-3]):[0-5][05]$/
const minuteOfDay = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))

export const businessPeriodsSchema = z.array(z.object({
  name: z.string().trim().min(1),
  start: z.string().regex(clock),
  end: z.string().regex(clock).or(z.literal('24:00')),
}).refine(period => period.start < period.end, {
  path: ['end'], message: 'End must follow start on the same business date',
}))

function periodTraffic(rows: readonly Observation[], area: number, start: number, end: number) {
  const applicable = inWindow(rows, start, end).filter(row => row.areas.some(entry => entry.areaId === area))
  const data = breakdown(applicable, area)
  return { rate: measurement(data, 'passBy').value, coveredSeconds: data.coveredSeconds }
}

export function summarizeBusinessPeriods(
  periods: z.infer<typeof businessPeriodsSchema>,
  primary: readonly Observation[],
  previous: readonly Observation[],
  area: number,
) {
  return periods.map(period => {
    const start = minuteOfDay(period.start)
    const end = minuteOfDay(period.end)
    const current = periodTraffic(primary, area, start, end)
    const baseline = periodTraffic(previous, area, start, end)
    return { ...period, ...current, change: percentChange(current.rate, baseline.rate) }
  })
}
