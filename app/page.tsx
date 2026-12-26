import Link from 'next/link'
import { CopyUrl } from '@/components/copy'
import { DemoNotice } from '@/components/states'
import { config, uploadUrl } from '@/lib/config'
import { targetLabel, uploadedDevices } from '@/lib/insights/dashboard'
import { number } from '@/lib/metric-display'

export const dynamic = 'force-dynamic'

const receiptFormat = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'UTC' })
const byteFormat = new Intl.NumberFormat('en', { style: 'unit', unit: 'byte' })

export default async function Overview() {
  const { devices, bytes, incomplete } = await uploadedDevices()
  const url = uploadUrl()
  const retained = devices.reduce((count, device) => count + device.rows.length, 0)
  return (
    <>
      <section className="hero">
        <h1>{devices.length || incomplete ? 'Observation server' : 'Your traffic. Your server.'}</h1>
        <p>Receive, store and explore Piyuo Counter observations on your own server.</p>
      </section>

      {config.demo && <DemoNotice />}
      {config.demo && !config.uploadToken && <p className="notice">Demo upload admission is disabled until the operator configures a bearer token.</p>}

      {incomplete && <p className="notice">Some stored days could not be read. Device and observation summaries are incomplete.</p>}
      <section className="panel section-panel summary-panel" aria-labelledby="uploaded-observations-heading">
        <div>
          <h2 id="uploaded-observations-heading">Uploaded observations</h2>
          <p>After uploading observations to this server, open Dashboard and select your device to view them.</p>
        </div>
        <Link href="/dashboard" className="button primary">Dashboard</Link>
      </section>

      <section className="panel section-panel summary-panel" aria-labelledby="sample-data-heading">
        <div>
          <h2 id="sample-data-heading">Sample data</h2>
          <p>Try the dashboard with Piyuo’s built-in examples. The sample view is separate from uploaded observations.</p>
        </div>
        <Link href="/dashboard?source=sample" className="button secondary">Explore sample data</Link>
      </section>

      {(devices.length > 0 || incomplete) && (
        <div className="status-grid">
          <div className="panel stat"><span>Devices</span><strong>{devices.length || !incomplete ? number(devices.length) : 'Unavailable'}</strong></div>
          <div className="panel stat"><span>Retained observations</span><strong>{retained || !incomplete ? number(retained) : 'Unavailable'}</strong></div>
          <div className="panel stat"><span>Committed file storage</span><strong>{bytes === null ? 'Unavailable' : byteFormat.format(bytes)}</strong></div>
        </div>
      )}
      {devices.length > 0 && (
        <section className="panel section-panel">
          <h2>Devices</h2>
          <ul className="device-list">
            {devices.map(device => (
              <li key={device.key}>
                <Link href={'/dashboard?' + new URLSearchParams({ device: device.key })}>
                  <div><strong>{device.label}</strong><small>{[...new Set(device.rows.map(row => targetLabel[row.target]))].sort().join(', ')}</small></div>
                  <div>
                    <strong>{device.rows.length ? number(device.rows.length) + (device.rows.length === 1 ? ' observation' : ' observations') : 'Observations unavailable'}</strong>
                    {device.receipt && <small>Last receipt {receiptFormat.format(new Date(device.receipt))} UTC</small>}
                    {!!device.unavailableDates?.length && <small>Summary incomplete</small>}
                  </div>
                  <span aria-hidden="true">→</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="panel connection">
        <div className="section-heading">
          <h2>{devices.length || incomplete ? 'Connect Piyuo Counter' : 'Waiting for observations'}</h2>
          {!devices.length && !incomplete && <p>No observation data has been received yet.</p>}
        </div>
        {url ? <CopyUrl url={url} /> : <p className="notice">Set <code>UPLOAD_ORIGIN</code> to the reachable server origin to display a copyable upload URL. Enter the full URL ending in <code>/api/upload</code> in Counter.</p>}
        <ol className="steps">
          <li>Open Piyuo Counter and choose <strong>Your Own Server</strong>.</li>
          <li>Enter the full upload URL, including <code>/api/upload</code>.</li>
          <li>Start monitoring. After a five-minute window closes, wait for the scheduled upload or use <strong>Upload Now</strong>.</li>
        </ol>
        <p className="subtle">On a phone, <code>localhost</code> refers to the phone. Use a reachable LAN address or HTTPS endpoint and check firewall access. A saved URL only confirms its format.</p>
        <div className="actions">
          <Link href="/documentation" className="button secondary">API documentation</Link>
        </div>
      </section>
    </>
  )
}
