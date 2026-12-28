import { CopyUrl } from '@/components/copy'
import { headers } from 'next/headers'
import Link from 'next/link'

const demoOrigin = 'https://piyuo-counter-server-production.up.railway.app'

export default async function Overview() {
  const requestHeaders = await headers()
  const host = requestHeaders.get('x-forwarded-host') ?? requestHeaders.get('host')
  const isOfficialDemo = host?.split(':')[0].toLowerCase() === new URL(demoOrigin).hostname

  return (
    <>
      <section className="hero">
        <h1>Piyuo Counter Sample Server</h1>
        <p>Learn how to build your own traffic analytics server with Piyuo Counter.</p>
        {!isOfficialDemo && <a href={demoOrigin} target="_blank" rel="noopener" aria-label="Open the official demo (opens in a new tab)">Open the official demo →</a>}
      </section>

      <section className="panel connection">
        <div className="section-heading">
          <h2>Try It Yourself</h2>
          <p>Connect Piyuo Counter to our public demo server.</p>
        </div>
        <p className="subtle demo-disclosure">Demo uploads and device IDs are public. Uploaded data may be removed automatically.</p>
        <CopyUrl url={demoOrigin + '/api/upload'} />
        <ol className="steps">
          <li>Open Piyuo Counter and choose <strong>Your Own Server</strong>.</li>
          <li>Paste the URL above.</li>
          <li>Once a five-minute observation is complete, tap <strong>Upload Now</strong> or wait for automatic upload.</li>
        </ol>
        <div className="actions">
          <Link href="/documentation" className="button secondary">API Docs</Link>
          <Link href="/dashboard" className="button secondary">Open Dashboard</Link>
          <Link href="/dashboard?source=sample" className="button primary">Explore sample data</Link>
        </div>
      </section>
    </>
  )
}
