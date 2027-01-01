import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import Dashboard from '@/app/dashboard/page'
import { BusinessPeriods } from '@/components/business-periods'
import type { Observation } from '@/docs/server-build/contract'
import completeDay from '@/docs/server-build/fixtures/complete-day.upload.json'
import { businessPeriodsSchema, summarizeBusinessPeriods } from '@/lib/analytics/business-periods'
import { selectDashboard } from '@/lib/insights/dashboard'
import { businessPeriods } from '@/server.config'

vi.mock('@/components/dashboard-filters', () => ({
  DashboardFilters: () => <div>Dashboard filters</div>,
  InsightControl: () => null,
}))
vi.mock('@/components/charts/hourly-chart', () => ({ HourlyChart: () => null }))

const periods = businessPeriodsSchema.parse(businessPeriods)
const lunch = periods.filter(period => period.name === 'Lunch')

function observation(hour: number, minute: number, passBy: number, coveredSeconds = 300): Observation {
  const sample = completeDay.observations[0]
  return {
    ...sample, target: 'people', granularity: 'minutes5', hour, minute, coveredSeconds,
    areas: [{ ...sample.areas[0], passBy }],
  }
}

function lunchTraffic(primary: Observation[], previous: Observation[] = [], area = 0) {
  return summarizeBusinessPeriods(lunch, primary, previous, area, 'passBy')[0]
}

describe('business period configuration', () => {
  it('validates the three default periods', () => {
    expect(periods).toEqual([
      { name: 'Breakfast', start: '07:00', end: '09:00' },
      { name: 'Lunch', start: '11:30', end: '13:30' },
      { name: 'Dinner', start: '17:00', end: '19:00' },
    ])
  })

  it('accepts custom names, order, overlapping windows, and an empty list', () => {
    const custom = [
      { name: 'Afternoon', start: '12:35', end: '19:05' },
      { name: 'Closing', start: '18:00', end: '24:00' },
      { name: 'Morning', start: '08:15', end: '13:20' },
    ]
    expect(businessPeriodsSchema.parse(custom)).toEqual(custom)
    expect(businessPeriodsSchema.parse([])).toEqual([])
  })

  it.each([
    ['9:00', '10:00'], ['09:60', '10:00'], ['09:01', '10:00'], ['09:00', '10:03'],
    ['10:00', '10:00'], ['10:00', '09:00'], ['23:00', '01:00'], ['23:55', '24:05'],
  ])('rejects %s–%s', (start, end) => {
    expect(businessPeriodsSchema.safeParse([{ name: 'Custom', start, end }]).success).toBe(false)
  })
})

describe('business period analytics', () => {
  it('uses complete coverage across exact half-hour boundaries', () => {
    const rows = Array.from({ length: 26 }, (_, index) => {
      const minute = 685 + index * 5
      return observation(Math.floor(minute / 60), minute % 60, index === 0 || index === 25 ? 999 : index === 1 ? 4 : 2)
    })
    expect(lunchTraffic(rows)).toMatchObject({ value: 25, coveredSeconds: 7200 })
  })

  it('sums counts and coverage before calculating the rate', () => {
    const rows = [observation(11, 30, 5, 60), observation(13, 25, 8)]
    expect(lunchTraffic(rows)).toMatchObject({ value: 130, coveredSeconds: 360 })
  })

  it('ignores slots that lack the selected area', () => {
    const first = observation(11, 30, 500)
    const second = observation(11, 35, 500, 60)
    second.areas.push({ ...second.areas[0], areaId: 3, passBy: 5 })
    expect(lunchTraffic([first, second], [], 3)).toMatchObject({ value: 300, coveredSeconds: 60 })
    expect(lunchTraffic([first], [], 3)).toMatchObject({ value: null, coveredSeconds: 0 })
  })

  it('distinguishes missing observations and zero coverage from measured zero', () => {
    expect(lunchTraffic([])).toMatchObject({ value: null, coveredSeconds: 0 })
    expect(lunchTraffic([observation(11, 30, 8, 0)])).toMatchObject({ value: null, coveredSeconds: 0 })
    expect(lunchTraffic([observation(11, 30, 0)])).toMatchObject({ value: 0, coveredSeconds: 300 })
  })

  it('selects a device, target, area and business date independent of server timezone', () => {
    vi.stubEnv('TZ', 'Pacific/Kiritimati')
    try {
      const chosen = observation(11, 30, 90)
      chosen.areas.push({ ...chosen.areas[0], areaId: 4, passBy: 5 })
      const devices = [
        { key: 'other', label: 'Other', rows: [observation(11, 30, 55)] },
        { key: 'chosen', label: 'Chosen', rows: [
          chosen, { ...chosen, target: 'vehicle' as const }, { ...chosen, day: 16 },
          observation(11, 35, 55),
        ] },
      ]
      const selection = selectDashboard(devices, {
        device: 'chosen', target: 'people', date: '2026-07-15', area: '4',
      }, false)!
      expect(lunchTraffic(selection.primary, selection.previous, selection.area)).toMatchObject({
        value: 60, coveredSeconds: 300, change: null,
      })
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it.each([['yesterday', 14], ['week', 8]] as const)('uses the existing %s alignment and each date’s coverage', (comparison, priorDay) => {
    const current = observation(11, 30, 10)
    const prior = { ...observation(11, 30, 1, 60), day: priorDay }
    const afterCutoff = { ...observation(11, 35, 100), day: priorDay }
    const devices = [{ key: 'one', label: 'One', rows: [current, prior, afterCutoff] }]
    const selection = selectDashboard(devices, { comparison }, false)!
    expect(lunchTraffic(selection.primary, selection.previous)).toMatchObject({ value: 120, change: 1 })
    const withoutComparison = selectDashboard(devices, { comparison: 'none' }, false)!
    expect(lunchTraffic(withoutComparison.primary, withoutComparison.previous).change).toBeNull()
  })

  it('uses the selected metric’s weighting and sample availability', () => {
    const first = observation(11, 30, 10)
    const second = observation(11, 35, 9)
    Object.assign(first.areas[0], { occupancySampleCount: 1, occupancySum: 3, occupancyMax: 3 })
    Object.assign(second.areas[0], { occupancySampleCount: 3, occupancySum: 21, occupancyMax: 9 })
    expect(summarizeBusinessPeriods(lunch, [first, second], [first], 0, 'occupancyMean')[0])
      .toMatchObject({ value: 6, coveredSeconds: 600, change: 1 })
    expect(summarizeBusinessPeriods(lunch, [first, second], [], 0, 'occupancyMax')[0])
      .toMatchObject({ value: 9, coveredSeconds: 600, change: null })
    expect(summarizeBusinessPeriods(lunch, [first, second], [], 0, 'dwellTimeMean')[0])
      .toMatchObject({ value: null, coveredSeconds: 600, change: null })
  })

  it('omits percentages for missing and zero baselines', () => {
    const current = [observation(11, 30, 5)]
    expect(lunchTraffic(current, [observation(13, 30, 4)]).change).toBeNull()
    expect(lunchTraffic(current, [observation(11, 30, 0)]).change).toBeNull()
    expect(lunchTraffic([observation(11, 30, 0)], current).change).toBe(-1)
  })
})

describe('Business Periods dashboard', () => {
  const page = async (filters: Record<string, string>) => renderToStaticMarkup(await Dashboard({
    searchParams: Promise.resolve({ source: 'sample', ...filters }),
  }))

  it('renders the restaurant sample between the daily KPIs and chart, with comparisons', async () => {
    const html = await page({ device: 'sample-03', comparison: 'yesterday' })
    expect(html.indexOf('Daily metrics')).toBeLessThan(html.indexOf('Business Periods'))
    expect(html.indexOf('Business Periods')).toBeLessThan(html.indexOf('Hourly Activity'))
    for (const content of [
      'Breakfast', '07:00–09:00', 'Lunch', '11:30–13:30', 'Dinner', '17:00–19:00',
      '132</strong>', '264</strong>', '228</strong>', '/hr</span>', 'Based on 120 min', '+10% vs yesterday',
    ]) expect(html).toContain(content)
  })

  it('updates the selected heading, comparison, business periods and hourly table together', async () => {
    const html = await page({ device: 'sample-03', metric: 'occupancyMean', comparison: 'yesterday' })
    expect(html).toMatch(/aria-current="true"[^>]*>.*?Avg\. Occupancy/)
    expect(html).toMatch(/id="insight-heading">.*?<\/svg>Avg\. Occupancy<\/h2>/)
    expect(html).toMatch(/daily-comparison.*?July 15, 2026.*?1<\/strong>.*?Yesterday.*?July 14, 2026.*?1<\/strong>/)
    expect(html).toMatch(/Business Periods.*?Breakfast.*?1<\/strong>.*?Based on 120 min/)
    expect(html).toContain('Avg. Occupancy by business-local hour')
    expect(html).toContain('Comparison method')
    expect(html).toContain('Both dates use business-local observation slots before 24:00.')
    expect(html).not.toContain('132</strong>')
  })

  it('renders configured labels, separate zero and missing states, and hides an empty section', () => {
    const custom = businessPeriodsSchema.parse([
      { name: 'Opening', start: '11:30', end: '11:35' },
      { name: 'Closing', start: '19:00', end: '19:05' },
    ])
    const summary = summarizeBusinessPeriods(custom, [observation(11, 30, 0)], [], 0, 'passBy')
    const html = renderToStaticMarkup(<BusinessPeriods periods={summary} metric="passBy" target="people" />)
    expect(html).toMatch(/Opening.*11:30–11:35.*0<\/strong>.*\/hr.*Based on 5 min/)
    expect(html).toMatch(/Closing.*19:00–19:05.*—.*No observations/)
    expect(renderToStaticMarkup(<BusinessPeriods periods={[]} metric="passBy" target="people" />)).toBe('')
  })

  it('updates for device and date changes and omits an unselected comparison', async () => {
    const restaurant = await page({ device: 'sample-03', date: '2026-07-14' })
    expect(restaurant).toContain('120</strong>')
    expect(restaurant).not.toContain('vs yesterday')
    const partial = await page({ device: 'sample-01', target: 'vehicle', comparison: 'yesterday' })
    expect(partial.match(/No observations<\/p>/g)).toHaveLength(3)
    expect(partial).not.toContain('vs yesterday')
  })
})
