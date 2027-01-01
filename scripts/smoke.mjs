#!/usr/bin/env node
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { get } from 'node:http'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const fixturePath = path.join(repoRoot, 'docs/server-build/fixtures/normal.upload.json')
const nextBin = path.join(repoRoot, 'node_modules/next/dist/bin/next')
const demoOrigin = 'https://piyuo-counter-server-production.up.railway.app'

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

function startServer({ dataDir, port }) {
  const origin = `http://127.0.0.1:${port}`
  const logs = []
  const child = spawn(process.execPath, [nextBin, 'start', '--hostname', '127.0.0.1', '--port', String(port)], {
    cwd: repoRoot,
    env: {
      ...process.env,
      RAILWAY_REPLICA_ID: '',
      NODE_ENV: 'production',
      HOSTNAME: '127.0.0.1',
      PORT: String(port),
      DATA_DIR: dataDir,
    },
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
        throw new Error(`Server exited early (${child.signalCode ?? child.exitCode}):\n${logs.join('')}`)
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
    throw new Error(`Server failed to become ready: ${lastError}\n${logs.join('')}`)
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
    origin,
    logs: () => logs.join(''),
    waitReady,
    stop,
  }
}

async function fetchHtml(origin, route, headers = {}) {
  const response = await new Promise((resolve, reject) => {
    get(origin + route, {
      headers: { Accept: 'text/html', ...headers },
      signal: AbortSignal.timeout(10_000),
    }, resolve).on('error', reject)
  })
  assert.equal(response.statusCode, 200, `Expected 200 for HTML ${route}, got ${response.statusCode}`)
  response.setEncoding('utf8')
  let body = ''
  for await (const chunk of response) body += chunk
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
  assert.match(dashboardText, /\bRecorded total\s+4\b/, `${modeLabel} dashboard missing Global recorded count of 4`)
  assert.match(dashboardText, /\bPass-by Traffic\s+48\s*\/hr\b/, `${modeLabel} dashboard missing Global rate of 48/hr`)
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
  const hasDescription = detailHtml.includes('Sample observations for this hour.')
  const hasPre = /<pre>[\s\S]*?&quot;schema&quot;:\s*2[\s\S]*?<\/pre>/i.test(detailHtml)
    || /<pre>[\s\S]*?"schema":\s*2[\s\S]*?<\/pre>/i.test(detailHtml)
  if (expected) {
    assert.ok(hasSummary && hasDescription && hasPre, `${modeLabel} should retain JSON inspection`)
  } else {
    assert.ok(!hasSummary && !hasDescription && !hasPre, `${modeLabel} must suppress JSON inspection`)
  }
}

function sendUpload(origin, body) {
  return fetch(origin + '/api/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  })
}

async function postUpload(origin, body) {
  const response = await sendUpload(origin, body)
  assert.equal(response.status, 200, `Expected 200 from /api/upload on ${origin}, got ${response.status}`)
  const payload = await response.json()
  assert.deepEqual(payload, { v: 1, ok: true, data: null }, `Unexpected upload acknowledgment on ${origin}`)
}

async function verifyRestart(server, restart, dataDir, fixture) {
  const upload = fixture
  const [observation] = upload.observations
  const { year, month, day } = observation
  const directory = path.join(dataDir, upload.deviceId)
  const filename = [year, month, day].map((part, index) => String(part).padStart(index === 0 ? 4 : 2, '0')).join('-') + '.json'
  const readDay = async () => JSON.parse(await readFile(path.join(directory, filename), 'utf8'))

  const discarded = await sendUpload(server.origin, upload)
  await discarded.body.cancel()
  const initial = await readDay()
  assert.equal(initial.records.length, 1, 'expected one record before restart')
  const [record] = initial.records
  assert.ok(Number.isFinite(Date.parse(initial.lastAcceptedAtUtc)), 'missing server receipt timestamp')
  assert.deepEqual(record, {
    observation,
    projectId: upload.projectId,
    assignId: upload.assignId,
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

async function verifyDemo(server, upload, sentinels) {
  const id = upload.deviceId
  const overviewHtml = await fetchHtml(server.origin, '/')
  const overviewRsc = await fetchRsc(server.origin, '/')
  assertNoSentinels(overviewHtml, sentinels, 'demo overview HTML')
  assertNoSentinels(overviewRsc, sentinels, 'demo overview RSC')

  assert.ok(!overviewHtml.includes(id))
  assert.ok(!overviewRsc.includes(id))

  const dashboardHref = extractHrefs(overviewHtml, '/dashboard').find(href => href === '/dashboard')
  assert.ok(dashboardHref, 'demo overview missing uploaded dashboard link')
  const dashboardHtml = await fetchHtml(server.origin, dashboardHref)
  const dashboardRsc = await fetchRsc(server.origin, dashboardHref)

  assert.match(toText(dashboardHtml), new RegExp(id))
  const deviceHelp = dashboardHtml.match(/<details class="device-help">([\s\S]*?)<\/details>/)?.[1]
  assert.ok(deviceHelp, 'expected contextual device ID help')
  assert.match(toText(deviceHelp), /Find your device ID in Settings in the Piyuo Counter App\./)
  assert.match(dashboardHtml, /class="device-field"><dl class="static-field">/)
  assert.match(toText(dashboardHtml), /\b1 stored observations\b/)
  assert.ok(dashboardHtml.includes('Entire Scene') && dashboardHtml.includes('Area 7'), 'demo dashboard missing neutral area names')
  assertNoSentinels(dashboardHtml, sentinels, 'demo dashboard HTML')
  assertNoSentinels(dashboardRsc, sentinels, 'demo dashboard RSC')

  const detailHref = extractHrefs(dashboardHtml, '/dashboard/observations?').find(href => {
    const params = new URL(href, server.origin).searchParams
    return params.get('device') === id && params.get('hour') === '9'
  })
  assert.ok(detailHref, 'demo dashboard missing hour 9 detail link')

  const detailHtml = await fetchHtml(server.origin, detailHref)
  const detailRsc = await fetchRsc(server.origin, detailHref)
  assert.ok(toText(detailHtml).includes(id), 'demo detail missing the device ID')
  assert.ok(detailHtml.includes('Entire Scene'), 'demo detail missing neutral Entire Scene label')
  assertNoSentinels(detailHtml, sentinels, 'demo detail HTML')
  assertNoSentinels(detailRsc, sentinels, 'demo detail RSC')
  assertGlobalMetrics(dashboardHtml, detailHtml, 'demo')
  assertInspection(detailHtml, false, 'demo uploaded detail')
  const backLinks = extractHrefs(detailHtml, '/dashboard?')
  assert.ok(backLinks.some(href => new URL(href, server.origin).searchParams.get('device') === id))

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
    return params.get('device') === id && params.get('area') === '7' && params.get('hour') === '9'
  })
  assert.ok(area7DetailHref, 'demo area 7 dashboard missing hour 9 detail link')
  const area7DetailHtml = await fetchHtml(server.origin, area7DetailHref)
  const area7DetailRsc = await fetchRsc(server.origin, area7DetailHref)
  assert.ok(area7DetailHtml.includes('Area 7'), 'demo area 7 detail missing neutral area name')
  assertNoSentinels(area7DetailHtml, sentinels, 'demo area 7 detail HTML')
  assertNoSentinels(area7DetailRsc, sentinels, 'demo area 7 detail RSC')
  assertInspection(area7DetailHtml, false, 'demo uploaded area 7 detail')

  const sampleDashboardHref = extractHrefs(overviewHtml, '/dashboard?').find(href => {
    const params = new URL(href, server.origin).searchParams
    return params.get('source') === 'sample'
  })
  assert.ok(sampleDashboardHref, 'demo overview missing sample dashboard link')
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

  assert.ok(!sampleDashboardHtml.includes(id))
  assert.ok(!sampleDetailHtml.includes(id))
  assert.ok(!server.logs().includes(id))
  assertNoSentinels(server.logs(), sentinels, 'demo server logs')

  const secondId = '00000000-0000-4000-8000-000000000002'
  await postUpload(server.origin, { ...upload, deviceId: secondId })
  const multipleHtml = await fetchHtml(server.origin, '/dashboard')
  const picker = multipleHtml.match(/class="device-field"[\s\S]*?role="listbox"[^>]*>([\s\S]*?)<\/div>/)?.[1]
  assert.ok(picker, 'expected a device dropdown for multiple uploads')
  assert.ok(picker.indexOf(secondId) < picker.indexOf(id), 'expected the latest device first')
  assert.match(picker, new RegExp('aria-selected="true"[^>]*><span>' + secondId + '</span>'))
  const explicitHtml = await fetchHtml(server.origin, '/dashboard?device=' + id)
  assert.match(explicitHtml, new RegExp('aria-selected="true"[^>]*><span>' + id + '</span>'))
}

async function main() {
  if (!existsSync(nextBin)) {
    throw new Error('Missing node_modules/next. Run npm ci before scripts/smoke.mjs.')
  }
  if (args.has('--skip-build')) {
    assert.ok(existsSync(path.join(repoRoot, '.next/BUILD_ID')), 'Missing production build (.next/BUILD_ID). Run npm run build first.')
  } else {
    console.log('Building production bundle...')
    await runCommand('npm', ['run', 'build'], process.env)
  }

  const fixture = JSON.parse(await readFile(fixturePath, 'utf8'))
  const sentinels = {
    projectId: 'smoke-sentinel-project-7f9a4b2c',
    assignId: 'smoke-sentinel-assign-3c2e8d1a',
    customAreaName: 'Smoke Sentinel Private Area 9b4d',
  }
  fixture.projectId = sentinels.projectId
  fixture.assignId = sentinels.assignId
  const customArea = fixture.observations[0].areas.find(area => area.areaId === 7)
  assert.ok(customArea, 'fixture missing area 7 for custom area sentinel')
  customArea.areaName = sentinels.customAreaName

  const tempRoot = await mkdtemp(path.join(os.tmpdir(), 'piyuo-smoke-'))
  const dataDir = path.join(tempRoot, 'observations')
  await mkdir(dataDir, { mode: 0o700 })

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
    const port = await findFreePort()
    const start = () => {
      const server = startServer({ dataDir, port })
      servers.push(server)
      return server
    }
    const server = start()
    await server.waitReady()
    const overview = await fetchHtml(server.origin, '/')
    const footer = overview.match(/<footer\b[^>]*>([\s\S]*?)<\/footer>/)?.[1]
    assert.ok(footer, 'expected the site footer')
    assert.deepEqual(extractHrefs(footer, ''), ['https://piyuo.com'])
    assert.match(footer, /<a href="https:\/\/piyuo\.com">piyuo\.com<\/a>/)
    assert.equal(toText(footer), 'piyuo.com')
    const header = overview.match(/<header\b[^>]*>([\s\S]*?)<\/header>/)?.[1]
    assert.ok(header, 'expected the site header')
    const brand = header.match(/<a\b[^>]*href="\/"[^>]*>([\s\S]*?)<\/a>/)
    assert.ok(brand, 'expected the Demo Server identity to link to the overview')
    assert.match(brand[1], /<img\b[^>]*src="\/icons\/piyuo-counter\.webp"[^>]*>/)
    assert.equal(toText(brand[1]), 'Piyuo Counter · Demo Server')
    const github = header.match(/<a href="https:\/\/github\.com\/piyuo\/piyuo-counter-server"([^>]*)>([\s\S]*?)<\/a>/)
    assert.ok(github, 'expected the GitHub link')
    assert.match(github[1], /target="_blank"/)
    assert.match(github[1], /rel="noopener"/)
    assert.match(github[1], /aria-label="GitHub \(opens in a new tab\)"/)
    assert.match(github[2], /GitHub <span aria-hidden="true">↗<\/span>/)
    const appIcon = await fetch(new URL('/icons/piyuo-counter.webp', server.origin))
    assert.equal(appIcon.status, 200, 'expected the Piyuo Counter app icon to be served')
    assert.match(appIcon.headers.get('content-type'), /^image\/webp/)
    assert.deepEqual(extractHrefs(overview, demoOrigin), [demoOrigin])
    const demoHost = new URL(demoOrigin).host
    const officialDemo = await fetchHtml(server.origin, '/', { Host: demoHost })
    assert.deepEqual(extractHrefs(officialDemo, demoOrigin), [])
    const proxiedDemo = await fetchHtml(server.origin, '/', { 'X-Forwarded-Host': demoHost })
    assert.deepEqual(extractHrefs(proxiedDemo, demoOrigin), [])
    const otherHost = await fetchHtml(server.origin, '/', { Host: 'counter.example.com' })
    assert.deepEqual(extractHrefs(otherHost, demoOrigin), [demoOrigin])
    assert.match(overview, /value="https:\/\/piyuo-counter-server-production\.up\.railway\.app\/api\/upload"/)
    assert.match(overview, /<h1>Piyuo Counter Sample Server<\/h1>/)
    assert.match(toText(overview), /Learn how to build your own traffic analytics server with Piyuo Counter\./)
    assert.doesNotMatch(toText(overview), /Open source · Simple by design · Not for production use/)
    const sections = [...overview.matchAll(/<section\b[^>]*>([\s\S]*?)<\/section>/g)]
    assert.equal(sections.length, 2, 'expected a title and one upload section')
    const [, uploadPanel] = sections[1]
    const uploadText = toText(uploadPanel)
    assert.match(uploadText, /Try It Yourself/)
    assert.match(uploadText, /Connect Piyuo Counter to our public demo server\./)
    assert.match(uploadText, /Demo uploads and device IDs are public\. Uploaded data may be removed automatically\. Upload server URL Copy URL/)
    assert.match(uploadText, /Open Piyuo Counter and choose Your Own Server\s*\. Paste the URL above\. Once a five-minute observation is complete, tap Upload Now or wait for automatic upload\./)
    assert.match(uploadPanel, /<strong>Your Own Server<\/strong>/)
    assert.match(uploadPanel, /<strong>Upload Now<\/strong>/)
    assert.match(toText(uploadPanel), /Open Dashboard/)
    assert.match(toText(uploadPanel), /Explore sample data/)
    assert.deepEqual(extractHrefs(uploadPanel, '/dashboard'), ['/dashboard', '/dashboard?source=sample'])
    assert.match(toText(uploadPanel), /API Docs/)
    const documentationLinks = extractHrefs(uploadPanel, '/documentation')
    assert.deepEqual(documentationLinks, ['/documentation'])
    const documentation = await fetchHtml(server.origin, documentationLinks[0])
    assert.match(documentation, /<h1>API Docs<\/h1>/)
    assert.match(toText(documentation), /Piyuo Counter Sample Server demonstrates the upload contract/)

    const emptyDashboard = await fetchHtml(server.origin, '/dashboard')
    assert.match(toText(emptyDashboard), /Waiting for observations/)
    assert.ok(extractHrefs(emptyDashboard, '/dashboard?source=sample').length)
    console.log('Checking uploads and retry after a production restart...')
    const restarted = await verifyRestart(server, start, dataDir, fixture)
    console.log('Checking public projections and bundled sample data...')
    await verifyDemo(restarted, fixture, sentinels)
    console.log('Production smoke checks passed.')
  } finally {
    process.removeListener('SIGINT', onSignal)
    process.removeListener('SIGTERM', onSignal)
    await cleanup()
  }
}

await main()
