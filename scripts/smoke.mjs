#!/usr/bin/env node
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const fixturePath = path.join(repoRoot, 'docs/server-build/fixtures/normal.upload.json')
const nextBin = path.join(repoRoot, 'node_modules/next/dist/bin/next')
const aliasPattern = /device-[a-f0-9]{32}/g

const args = new Set(process.argv.slice(2))
for (const arg of args) {
  if (arg !== '--skip-build' && arg !== '--help') {
    throw new Error(`Unknown option: ${arg}. Use --skip-build or --help.`)
  }
}
if (args.has('--help')) {
  console.log('Usage: node scripts/smoke.mjs [--skip-build]')
  process.exit(0)
}

function decodeHtml(value) {
  return value
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&#x27;', "'")
}

function toText(html) {
  return decodeHtml(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<[^>]+>/g, ' '),
  ).replace(/\s+/g, ' ').trim()
}

function extractHrefs(html, prefix) {
  const matches = []
  const pattern = /href="([^"]+)"/g
  let match
  while ((match = pattern.exec(html)) !== null) {
    const href = decodeHtml(match[1])
    if (href.startsWith(prefix)) matches.push(href)
  }
  return matches
}

function findFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.unref()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      if (!address || typeof address === 'string') {
        server.close(() => reject(new Error('Could not allocate ephemeral port')))
        return
      }
      const { port } = address
      server.close(error => (error ? reject(error) : resolve(port)))
    })
  })
}

function runCommand(command, commandArgs, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, commandArgs, {
      cwd: repoRoot,
      env,
      stdio: 'inherit',
    })
    child.on('error', reject)
    child.on('exit', (code, signal) => {
      if (code === 0) resolve()
      else reject(new Error(`${command} ${commandArgs.join(' ')} exited with ${signal ?? code}`))
    })
  })
}

function cleanEnv(overrides) {
  const env = { ...process.env }
  for (const key of ['DATA_DIR', 'DEMO_MODE', 'PRIVATE_RAW_INSPECTION', 'PIYUO_UPLOAD_TOKEN', 'UPLOAD_ORIGIN']) {
    delete env[key]
  }
  return { ...env, ...overrides }
}

function startServer({ name, dataDir, port, demo, rawInspection, uploadToken }) {
  const origin = `http://127.0.0.1:${port}`
  const logs = []
  const child = spawn(process.execPath, [nextBin, 'start', '--hostname', '127.0.0.1', '--port', String(port)], {
    cwd: repoRoot,
    env: cleanEnv({
      NODE_ENV: 'production',
      HOSTNAME: '127.0.0.1',
      PORT: String(port),
      DATA_DIR: dataDir,
      DEMO_MODE: demo ? 'true' : 'false',
      PRIVATE_RAW_INSPECTION: rawInspection ? 'true' : 'false',
      PIYUO_UPLOAD_TOKEN: uploadToken ?? '',
      UPLOAD_ORIGIN: origin,
    }),
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const exit = new Promise(resolve => {
    child.once('exit', (code, signal) => resolve({ code, signal }))
    child.once('error', error => resolve({ error }))
  })
  child.stdout.on('data', chunk => logs.push(chunk.toString('utf8')))
  child.stderr.on('data', chunk => logs.push(chunk.toString('utf8')))

  async function waitReady(timeoutMs = 30_000) {
    const deadline = Date.now() + timeoutMs
    let lastError = null
    while (Date.now() < deadline) {
      if (child.exitCode !== null || child.signalCode !== null) {
        throw new Error(`${name} server exited early (${child.signalCode ?? child.exitCode}):\n${logs.join('')}`)
      }
      try {
        const response = await fetch(origin + '/', { signal: AbortSignal.timeout(2_000) })
        if (response.status === 200) return
        lastError = new Error(`HTTP ${response.status}`)
      } catch (error) {
        lastError = error
      }
      await new Promise(resolve => setTimeout(resolve, 200))
    }
    throw new Error(`${name} server failed to become ready: ${lastError}\n${logs.join('')}`)
  }

  async function stop() {
    if (child.exitCode !== null || child.signalCode !== null) return
    child.kill('SIGTERM')
    const result = await Promise.race([
      exit.then(() => 'exited'),
      new Promise(resolve => setTimeout(() => resolve('timeout'), 5_000)),
    ])
    if (result === 'timeout') {
      child.kill('SIGKILL')
      await exit
    }
  }

  return {
    name,
    origin,
    uploadToken,
    logs: () => logs.join(''),
    waitReady,
    stop,
  }
}

async function fetchHtml(origin, route) {
  const response = await fetch(origin + route, {
    headers: { Accept: 'text/html' },
    signal: AbortSignal.timeout(10_000),
  })
  assert.equal(response.status, 200, `Expected 200 for HTML ${route}, got ${response.status}`)
  const body = await response.text()
  return body
}

async function fetchRsc(origin, route) {
  const response = await fetch(origin + route, {
    headers: { RSC: '1', Accept: 'text/x-component' },
    signal: AbortSignal.timeout(10_000),
  })
  assert.equal(response.status, 200, `Expected 200 for RSC ${route}, got ${response.status}`)
  const contentType = response.headers.get('content-type') ?? ''
  assert.match(contentType, /text\/x-component/i, `Expected RSC text/x-component for ${route}, got ${contentType}`)
  const body = await response.text()
  assert.ok(body.length > 0, `Expected non-empty RSC payload for ${route}`)
  return body
}

function assertNoSentinels(payload, sentinels, context) {
  const haystack = payload.toLowerCase()
  const decoded = decodeHtml(payload).toLowerCase()
  for (const [label, value] of Object.entries(sentinels)) {
    const needle = value.toLowerCase()
    assert.ok(!haystack.includes(needle), `${context} leaked ${label}`)
    assert.ok(!decoded.includes(needle), `${context} leaked decoded ${label}`)
  }
}

function assertGlobalMetrics(dashboardHtml, detailHtml, modeLabel) {
  const dashboardText = toText(dashboardHtml)
  assert.match(dashboardText, /\b4\s+Recorded total\b/, `${modeLabel} dashboard missing Global recorded count of 4`)
  assert.match(dashboardText, /\b48\s*\/hr\s+Hourly rate\b/, `${modeLabel} dashboard missing Global rate of 48/hr`)
  assert.match(dashboardText, /\b5 min observed\b/, `${modeLabel} dashboard missing 5 min (300 s) coverage`)

  const detailText = toText(detailHtml)
  assert.match(detailText, /\bRecorded count\s+4\b/, `${modeLabel} detail missing Global recorded count of 4`)
  assert.match(detailText, /\bHourly rate\s+48\s*\/hr\b/, `${modeLabel} detail missing Global rate of 48/hr`)
  assert.match(detailText, /\b09:00\s+4\s+300\b/, `${modeLabel} detail missing 09:00 row with count 4 and 300 s coverage`)
  assert.match(detailText, /\bSubtotal\s+4\s+300\b/, `${modeLabel} detail missing subtotal with count 4 and 300 s coverage`)
  assert.match(detailText, /4 events ÷ 300 s × 3,600 = 48 \/hr/, `${modeLabel} detail missing rate equation`)
}

function assertInspection(detailHtml, expected, modeLabel) {
  const hasSummary = /<summary>\s*Inspect JSON\s*<\/summary>/i.test(detailHtml)
  const hasDescription = detailHtml.includes('Reconstructed selection of stored observations for this hour.')
  const hasPre = /<pre>[\s\S]*?&quot;schema&quot;:\s*2[\s\S]*?<\/pre>/i.test(detailHtml)
    || /<pre>[\s\S]*?"schema":\s*2[\s\S]*?<\/pre>/i.test(detailHtml)
  if (expected) {
    assert.ok(hasSummary && hasDescription && hasPre, `${modeLabel} should retain JSON inspection`)
  } else {
    assert.ok(!hasSummary && !hasDescription && !hasPre, `${modeLabel} must suppress JSON inspection`)
  }
}

function sendUpload(origin, body, token) {
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`
  return fetch(origin + '/api/upload', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  })
}

async function postUpload(origin, body, token) {
  const response = await sendUpload(origin, body, token)
  assert.equal(response.status, 200, `Expected 200 from /api/upload on ${origin}, got ${response.status}`)
  const payload = await response.json()
  assert.deepEqual(payload, { v: 1, ok: true, data: null }, `Unexpected upload acknowledgment on ${origin}`)
}

async function verifyRestart(server, restart, dataDir, fixture) {
  const upload = { ...fixture, projectId: 'smoke-original-project', assignId: 'smoke-original-assignment' }
  const [observation] = upload.observations
  const { year, month, day } = observation
  const directory = path.join(dataDir, upload.deviceId, String(year), String(month).padStart(2, '0'))
  const filename = String(day).padStart(2, '0') + '.json'
  const readDay = async () => JSON.parse(await readFile(path.join(directory, filename), 'utf8'))

  const discarded = await sendUpload(server.origin, upload)
  await discarded.body.cancel()
  const initial = await readDay()
  assert.equal(initial.records.length, 1, 'expected one record before restart')
  const [record] = initial.records
  assert.ok(Number.isFinite(Date.parse(record.firstReceivedAtUtc)), 'missing original receipt timestamp')
  assert.deepEqual(record, {
    observation,
    projectId: upload.projectId,
    assignId: upload.assignId,
    firstReceivedAtUtc: initial.lastAcceptedAtUtc,
  })

  await server.stop()
  const restarted = restart()
  await restarted.waitReady()
  const retry = structuredClone(upload)
  retry.projectId = 'smoke-retry-project'
  retry.assignId = 'smoke-retry-assignment'
  retry.observations[0].areas.find(area => area.areaId === 0).passBy += 10
  await postUpload(restarted.origin, retry)
  assert.deepEqual(await readdir(directory), [filename], 'expected one committed day after restart and retry')
  assert.deepEqual((await readDay()).records, [record], 'retry changed the first record or added a duplicate')
  return restarted
}

async function verifyPrivate(server, fixture) {
  const overviewHtml = await fetchHtml(server.origin, '/')
  assert.ok(overviewHtml.includes(fixture.deviceId), 'private overview missing device ID')
  assert.ok(toText(overviewHtml).includes('1 observation'), 'private overview missing observation count')
  const dashboardHref = extractHrefs(overviewHtml, '/dashboard?').find(href => {
    const params = new URL(href, server.origin).searchParams
    return params.get('device') === fixture.deviceId
  })
  assert.ok(dashboardHref, 'private overview missing dashboard link for uploaded device')

  const uploadedSection = overviewHtml.match(/<section[^>]*aria-labelledby="uploaded-observations-heading"[^>]*>([\s\S]*?)<\/section>/)?.[1]
  assert.ok(uploadedSection, 'private overview missing uploaded observations section')
  const [uploadedHref] = extractHrefs(uploadedSection, '/dashboard')
  assert.equal(uploadedHref, '/dashboard', 'uploaded observations section did not link to the upload dashboard')

  const dashboardHtml = await fetchHtml(server.origin, uploadedHref)
  assert.ok(dashboardHtml.includes(fixture.deviceId), 'private dashboard missing device ID')
  const detailHref = extractHrefs(dashboardHtml, '/dashboard/observations?').find(href => {
    const params = new URL(href, server.origin).searchParams
    return params.get('device') === fixture.deviceId && params.get('hour') === '9'
  })
  assert.ok(detailHref, 'private dashboard missing hour 9 detail link')

  const detailHtml = await fetchHtml(server.origin, detailHref)
  assert.ok(detailHtml.includes(fixture.deviceId), 'private detail missing device ID')
  assertGlobalMetrics(dashboardHtml, detailHtml, 'private')
  assertInspection(detailHtml, true, 'private uploaded detail')
}

async function verifyDemo(server, fixture) {
  const sentinels = {
    uploadUuid: fixture.deviceId,
    projectId: 'smoke-sentinel-project-7f9a4b2c',
    assignId: 'smoke-sentinel-assign-3c2e8d1a',
    customAreaName: 'Smoke Sentinel Private Area 9b4d',
    credential: server.uploadToken,
  }
  const demoPayload = structuredClone(fixture)
  demoPayload.projectId = sentinels.projectId
  demoPayload.assignId = sentinels.assignId
  const customArea = demoPayload.observations[0].areas.find(area => area.areaId === 7)
  assert.ok(customArea, 'fixture missing area 7 for custom area sentinel')
  customArea.areaName = sentinels.customAreaName

  await postUpload(server.origin, demoPayload, sentinels.credential)

  const overviewHtml = await fetchHtml(server.origin, '/')
  const overviewRsc = await fetchRsc(server.origin, '/')
  assertNoSentinels(overviewHtml, sentinels, 'demo overview HTML')
  assertNoSentinels(overviewRsc, sentinels, 'demo overview RSC')

  const aliases = [...new Set(overviewHtml.match(aliasPattern) ?? [])]
  assert.equal(aliases.length, 1, `expected exactly one opaque alias on demo overview, found ${aliases.length}`)
  const alias = aliases[0]
  assert.ok(toText(overviewHtml).includes('1 observation'), 'demo overview missing observation count')

  const dashboardHref = extractHrefs(overviewHtml, '/dashboard?').find(href => {
    const params = new URL(href, server.origin).searchParams
    return params.get('device') === alias
  })
  assert.ok(dashboardHref, 'demo overview missing dashboard link for opaque alias')

  const dashboardHtml = await fetchHtml(server.origin, dashboardHref)
  const dashboardRsc = await fetchRsc(server.origin, dashboardHref)
  assert.ok(dashboardHtml.includes(alias), 'demo dashboard missing opaque alias')
  assert.ok(dashboardHtml.includes('Entire Scene') && dashboardHtml.includes('Area 7'), 'demo dashboard missing neutral area names')
  assertNoSentinels(dashboardHtml, sentinels, 'demo dashboard HTML')
  assertNoSentinels(dashboardRsc, sentinels, 'demo dashboard RSC')

  const detailHref = extractHrefs(dashboardHtml, '/dashboard/observations?').find(href => {
    const params = new URL(href, server.origin).searchParams
    return params.get('device') === alias && params.get('hour') === '9'
  })
  assert.ok(detailHref, 'demo dashboard missing hour 9 detail link')

  const detailHtml = await fetchHtml(server.origin, detailHref)
  const detailRsc = await fetchRsc(server.origin, detailHref)
  assert.ok(detailHtml.includes(alias), 'demo detail missing opaque alias')
  assert.ok(detailHtml.includes('Entire Scene'), 'demo detail missing neutral Entire Scene label')
  assertNoSentinels(detailHtml, sentinels, 'demo detail HTML')
  assertNoSentinels(detailRsc, sentinels, 'demo detail RSC')
  assertGlobalMetrics(dashboardHtml, detailHtml, 'demo')
  assertInspection(detailHtml, false, 'demo uploaded detail')

  const area7Url = new URL(dashboardHref, server.origin)
  area7Url.searchParams.set('area', '7')
  const area7Href = area7Url.pathname + area7Url.search
  const area7DashboardHtml = await fetchHtml(server.origin, area7Href)
  const area7DashboardRsc = await fetchRsc(server.origin, area7Href)
  assert.ok(area7DashboardHtml.includes('Area 7'), 'demo area 7 dashboard missing neutral area name')
  assertNoSentinels(area7DashboardHtml, sentinels, 'demo area 7 dashboard HTML')
  assertNoSentinels(area7DashboardRsc, sentinels, 'demo area 7 dashboard RSC')

  const area7DetailHref = extractHrefs(area7DashboardHtml, '/dashboard/observations?').find(href => {
    const params = new URL(href, server.origin).searchParams
    return params.get('device') === alias && params.get('area') === '7' && params.get('hour') === '9'
  })
  assert.ok(area7DetailHref, 'demo area 7 dashboard missing hour 9 detail link')
  const area7DetailHtml = await fetchHtml(server.origin, area7DetailHref)
  const area7DetailRsc = await fetchRsc(server.origin, area7DetailHref)
  assert.ok(area7DetailHtml.includes('Area 7'), 'demo area 7 detail missing neutral area name')
  assertNoSentinels(area7DetailHtml, sentinels, 'demo area 7 detail HTML')
  assertNoSentinels(area7DetailRsc, sentinels, 'demo area 7 detail RSC')
  assertInspection(area7DetailHtml, false, 'demo uploaded area 7 detail')

  const sampleSection = overviewHtml.match(/<section[^>]*aria-labelledby="sample-data-heading"[^>]*>([\s\S]*?)<\/section>/)?.[1]
  assert.ok(sampleSection, 'demo overview missing the separate sample data section')
  assert.match(toText(sampleSection), /built-in examples/, 'demo overview did not identify the sample source')
  const [sampleDashboardHref] = extractHrefs(sampleSection, '/dashboard')
  assert.equal(sampleDashboardHref, '/dashboard?source=sample', 'sample data section did not link to the sample dashboard')
  const sampleDashboardHtml = await fetchHtml(server.origin, sampleDashboardHref)
  const sampleDetailHref = extractHrefs(sampleDashboardHtml, '/dashboard/observations?').find(href => {
    const params = new URL(href, server.origin).searchParams
    return params.get('source') === 'sample'
  })
  assert.ok(sampleDetailHref, 'demo sample dashboard missing detail link')
  const sampleDetailHtml = await fetchHtml(server.origin, sampleDetailHref)
  const sampleDetailRsc = await fetchRsc(server.origin, sampleDetailHref)
  assertNoSentinels(sampleDetailHtml, sentinels, 'demo sample detail HTML')
  assertNoSentinels(sampleDetailRsc, sentinels, 'demo sample detail RSC')
  assertInspection(sampleDetailHtml, true, 'demo sample detail')

  assertNoSentinels(server.logs(), sentinels, 'demo server logs')
}

async function main() {
  if (!existsSync(nextBin)) {
    throw new Error('Missing node_modules/next. Run npm ci before scripts/smoke.mjs.')
  }
  if (args.has('--skip-build')) {
    assert.ok(existsSync(path.join(repoRoot, '.next/BUILD_ID')), 'Missing production build (.next/BUILD_ID). Run npm run build first.')
  } else {
    console.log('Building production bundle...')
    await runCommand('npm', ['run', 'build'], cleanEnv({}))
  }

  const fixture = JSON.parse(await readFile(fixturePath, 'utf8'))
  const tempRoot = await mkdtemp(path.join(os.tmpdir(), 'piyuo-smoke-'))
  const privateDataDir = path.join(tempRoot, 'private')
  const demoDataDir = path.join(tempRoot, 'demo')
  await mkdir(privateDataDir, { mode: 0o700 })
  await mkdir(demoDataDir, { mode: 0o700 })

  const servers = []
  let cleaned = false
  async function cleanup() {
    if (cleaned) return
    cleaned = true
    await Promise.allSettled(servers.map(server => server.stop()))
    await rm(tempRoot, { recursive: true, force: true })
  }

  const onSignal = signal => {
    void cleanup().finally(() => process.exit(signal === 'SIGINT' ? 130 : 143))
  }
  process.once('SIGINT', onSignal)
  process.once('SIGTERM', onSignal)

  try {
    const privatePort = await findFreePort()
    let demoPort = await findFreePort()
    while (demoPort === privatePort) demoPort = await findFreePort()
    const privateOptions = {
      name: 'private',
      dataDir: privateDataDir,
      port: privatePort,
      demo: false,
      rawInspection: true,
    }
    const startPrivate = () => {
      const server = startServer(privateOptions)
      servers.push(server)
      return server
    }
    const privateServer = startPrivate()
    const demoServer = startServer({
      name: 'demo',
      dataDir: demoDataDir,
      port: demoPort,
      demo: true,
      rawInspection: true,
      uploadToken: 'smoke-sentinel-token-5e1a9c3f',
    })
    servers.push(demoServer)

    await Promise.all([privateServer.waitReady(), demoServer.waitReady()])
    console.log('Checking upload retry after a private production restart...')
    const restarted = await verifyRestart(privateServer, startPrivate, privateDataDir, fixture)
    console.log('Checking private production instance...')
    await verifyPrivate(restarted, fixture)
    console.log('Checking demo production instance...')
    await verifyDemo(demoServer, fixture)
    console.log('Production smoke checks passed.')
  } finally {
    process.removeListener('SIGINT', onSignal)
    process.removeListener('SIGTERM', onSignal)
    await cleanup()
  }
}

await main()
