import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { observationSchema, uploadSchema } from '@/docs/server-build/contract'
import normal from '@/docs/server-build/fixtures/normal.upload.json'
import fixtures from '@/docs/server-build/fixtures/compatibility.json'
import businessTime from '@/docs/server-build/fixtures/business-time.json'
import completeDay from '@/docs/server-build/fixtures/complete-day.upload.json'
import completeExpected from '@/docs/server-build/fixtures/complete-day.expected.json'
import { calendarRollup, fiveMinuteSlots, inWindow } from '@/lib/analytics/aggregation'
import { breakdown, detailValue, hourlySeries, measurement, percentChange, visibleValue } from '@/lib/analytics/metrics'
import { parseCivil, shiftDate, slot } from '@/lib/observations/civil'
import { isEvent, metrics, type Metric } from '@/lib/metric-display'
import { loadDashboard, sampleDevices, selectDashboard } from '@/lib/insights/dashboard'
import { ObservationStore } from '@/lib/storage/filesystem'

const metricIds = Object.keys(metrics) as Metric[]
const parseRows = (rows: unknown[]) => rows.map(row => observationSchema.parse(row))
const roundWire = (value: number) => Math.round(value * 100) / 100

function serialized(row: ReturnType<typeof calendarRollup>) {
  return {
    ...row,
    confidenceSum: roundWire(row.confidenceSum),
    areas: row.areas.map(area => ({
      ...area,
      passBy: roundWire(area.passBy), stagnant: roundWire(area.stagnant),
      entry: roundWire(area.entry), exit: roundWire(area.exit),
      appear: roundWire(area.appear), disappear: roundWire(area.disappear),
    })),
  }
}

function close(actual: number | null, expected: number | null) {
  if (expected === null) expect(actual).toBeNull()
  else expect(actual).toBeCloseTo(expected, 9)
}

describe('Dart compatibility', () => {
  for (const example of fixtures.analytics) {
    it(example.id, () => {
      const rows = parseRows(example.observations)
      for (const [id, expected] of Object.entries(example.expectedMetricsByArea)) {
        const area = Number(id)
        const data = breakdown(rows, area)
        expect(data.coveredSeconds).toBe(expected.coveredSeconds)
        for (const metric of metricIds) {
          const measured = measurement(data, metric)
          close(measured.value, expected.dashboard[metric])
          close(isEvent(metric) ? measured.recorded : measured.value, expected.subtotal[metric])
          rows.forEach((row, index) => close(detailValue(row, area, metric), expected.detailRows[index][metric]))
        }
      }
      if (!example.expectedSummary) return
      expect(serialized(calendarRollup(rows, 'day'))).toEqual(example.expectedSummary.dailyTotal)
      const hourly = [...new Set(rows.map(row => row.hour))].sort()
      expect(hourly.map(hour => serialized(calendarRollup(rows.filter(row => row.hour === hour), 'hour'))))
        .toEqual(example.expectedSummary.hourlyTotals)
    })
  }

  it('matches all 24 hours and complete-day coverage', () => {
    const rows = uploadSchema.parse(completeDay).observations
    const total = calendarRollup(rows, 'day')
    expect(serialized(total)).toEqual(completeExpected.dailyTotal)
    expect(total.coveredSeconds / 86400).toBe(completeExpected.expectedCoverageRatio)
    expect(hourlySeries(rows, [], 0, 'passBy', 'rate').map(point => point.primary)).toEqual(Array(24).fill(12))
    expect(Array.from({ length: 24 }, (_, hour) => serialized(calendarRollup(inWindow(rows, hour * 60, (hour + 1) * 60), 'hour'))))
      .toEqual(completeExpected.hourlyTotals)
    for (const metric of metricIds) {
      close(measurement(breakdown(rows, 0), metric).value, completeExpected.dashboard[metric])
    }
  })

  it('fills only the detail display and respects exclusive civil boundaries', () => {
    const fixture = fixtures.ranges
    const rows = parseRows(fixture.observations)
    const [start, end] = fixture.rangeMinutes
    expect(inWindow(rows, start, end).map(slot)).toEqual(fixture.expectedRangeSlots)
    expect(Object.fromEntries(fiveMinuteSlots(rows, 9).map(item => [item.minute, item.observation?.coveredSeconds ?? 0])))
      .toEqual(fixture.expectedHourCoverageBySlot)
    expect(fiveMinuteSlots(rows, 9).find(item => item.minute === 550)?.observation).toBeUndefined()
    expect(inWindow(rows, 1435, 1440).map(slot)).toEqual([1435])
  })

  it('matches the completed-hour comparison fixture and omits zero baselines', () => {
    const fixture = fixtures.comparison
    const primary = inWindow(parseRows(fixture.primary), 0, fixture.primaryCompletedHourCount * 60)
    const prior = parseRows(fixture.previousDate)
    const result = hourlySeries(primary, prior, 0, 'passBy', 'rate')
    expect(result.map(item => [item.hour * 60, item.primary, item.comparison])).toEqual(fixture.expectedPassBySeries)
    close(percentChange(result[9].primary, result[9].comparison), fixture.expectedHour9Change)
    expect(percentChange(4, 0)).toBeNull()
    expect(percentChange(0, 4)).toBe(-1)
  })

  it('keeps 02:00 missing on spring-forward days', () => {
    const rows = uploadSchema.parse(businessTime.springForward.request).observations
    const series = hourlySeries(rows, [], 0, 'passBy', 'rate')
    expect(series[1].primary).not.toBeNull()
    expect(series[2].primary).toBeNull()
    expect(series[3].primary).not.toBeNull()
    expect(breakdown(rows, 0).coveredSeconds).toBe(businessTime.springForward.expectedDailyCoverageSeconds)
  })

  it('rejects invalid direct rollups and arithmetic outside the safe range', () => {
    const [min] = uploadSchema.parse(completeDay).observations
    expect(() => calendarRollup([], 'day')).toThrow()
    expect(() => calendarRollup([min, min], 'day')).toThrow()
    expect(() => calendarRollup([min, { ...min, target: 'vehicle' }], 'day')).toThrow()
    expect(() => calendarRollup([min, { ...min, day: min.day + 1 }], 'day')).toThrow()
    expect(() => calendarRollup([min, { ...min, minute: 5, frameCount: Number.MAX_SAFE_INTEGER }], 'day')).toThrow()
  })

  it('distinguishes a measured zero from unsampled maxima', () => {
    const zeros = parseRows(fixtures.analytics.find(item => item.id === 'zero-recorded-traffic')!.observations)
    const data = breakdown(zeros, 0)
    expect(visibleValue(data, 'passBy', 'rate')).toBe(0)
    expect(visibleValue(data, 'dwellTimeMax', 'count')).toBeNull()
    expect(measurement(data, 'dwellTimeMax').value).toBe(0)
  })
})

it('uses civil dates at month, leap-year and supported-year boundaries', () => {
  expect(parseCivil('2026-02-29')).toBeNull()
  expect(parseCivil('2100-02-29')).toBeNull()
  expect(parseCivil('2000-02-29')).not.toBeNull()
  expect(shiftDate('2024-03-01', -1)).toBe('2024-02-29')
  expect(shiftDate('0001-01-01', -1)).toBeNull()
  expect(shiftDate('9999-12-31', 1)).toBeNull()
})

it('isolates sample targets, defaults to the most recent civil date and preserves an empty selected date', () => {
  const devices = sampleDevices()
  const selected = selectDashboard(devices, { comparison: 'yesterday' }, true)!
  expect(selected.date).toBe('2026-07-13')
  expect(selected.primary.every(row => row.target === 'people')).toBe(true)
  expect(selected.cutoff).toBe(560)
  expect(selected.comparisonDate).toBe('2026-07-12')
  expect(selected.previous).toHaveLength(1)
  expect(selectDashboard(devices, { target: 'vehicle' }, true)?.primary).toHaveLength(1)
  expect(selectDashboard(devices, { date: '2026-07-11' }, true)?.primary).toEqual([])
})

it.each([
  { comparison: 'yesterday', date: '2024-03-01', comparisonDate: '2024-02-29' },
  { comparison: 'week', date: '2026-01-05', comparisonDate: '2025-12-29' },
])('loads $comparison on $comparisonDate with the primary window cutoff', async ({ comparison, date, comparisonDate }) => {
  const upload = uploadSchema.parse(normal)
  const fixtureRow = upload.observations[0]
  const row = (civilDate: string, hour: number, minute: number, passBy: number, coveredSeconds: number) => {
    const [year, month, day] = civilDate.split('-').map(Number)
    return {
      ...fixtureRow, year, month, day, hour, minute, coveredSeconds,
      areas: fixtureRow.areas.map(area => area.areaId === 0 ? { ...area, passBy } : area),
    }
  }
  const current = [row(date, 8, 0, 2, 300), row(date, 9, 55, 8, 180)]
  const prior = [row(comparisonDate, 7, 0, 0, 60), row(comparisonDate, 9, 55, 3, 120)]
  const atCutoff = row(comparisonDate, 10, 0, 20, 240)
  const afterCutoff = row(comparisonDate, 10, 5, 30, 300)
  const root = await mkdtemp(path.join(tmpdir(), 'piyuo-comparison-'))
  try {
    const store = new ObservationStore(root, false)
    await store.commit({ ...upload, observations: current })
    await store.commit({ ...upload, observations: [...prior, atCutoff, afterCutoff] })
    const { selection } = await loadDashboard({
      device: upload.deviceId, date, comparison, target: 'people', area: '0', metric: 'passBy', mode: 'count',
    }, false, store, false)
    expect(selection).toMatchObject({ date, comparison, comparisonDate, cutoff: 600, primary: current, previous: prior })

    const { primary, previous, area, metric, mode } = selection!
    const currentTotals = breakdown(primary, area)
    const priorTotals = breakdown(previous, area)
    expect(currentTotals.coveredSeconds).toBe(480)
    expect(priorTotals.coveredSeconds).toBe(180)
    expect(visibleValue(currentTotals, metric, mode)).toBe(10)
    expect(visibleValue(priorTotals, metric, mode)).toBe(3)

    const series = hourlySeries(primary, previous, area, metric, mode)
    expect(series.slice(7, 11)).toEqual([
      { hour: 7, primary: null, comparison: 0, primarySeconds: 0, comparisonSeconds: 60, records: 0 },
      { hour: 8, primary: 2, comparison: null, primarySeconds: 300, comparisonSeconds: 0, records: 1 },
      { hour: 9, primary: 8, comparison: 3, primarySeconds: 180, comparisonSeconds: 120, records: 1 },
      { hour: 10, primary: null, comparison: null, primarySeconds: 0, comparisonSeconds: 0, records: 0 },
    ])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
