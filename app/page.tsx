import { CopyUrl } from '@/components/copy'
import Link from 'next/link'

const demoOrigin = 'https://piyuo-counter-server-production.up.railway.app'

export default function Overview() {
  return (
    <>
      <section className="hero">
        <h1>Piyuo Counter Sample Server</h1>
        <p>Learn how to build your own traffic analytics server with Piyuo Counter.</p>
        <p><small>Open source · Simple by design · Not for production use</small></p>
        <a href={demoOrigin}>Open the official demo →</a>
      </section>

      <section className="panel connection">
        <div className="section-heading">
          <h2>Try It Yourself</h2>
          <p>Connect Piyuo Counter to our public demo server.</p>
        </div>
        <p className="subtle demo-disclosure">This is a shared public demo. Uploaded observations and device IDs may be publicly accessible and may be removed automatically. For isolated or long-term testing, run the sample server on your own computer.</p>
        <CopyUrl url={demoOrigin + '/api/upload'} />
        <ol className="steps">
          <li>Open Piyuo Counter and choose <strong>Your Own Server</strong>.</li>
          <li>Paste the URL above.</li>
          <li>After a five-minute window closes, wait for the scheduled upload or use <strong>Upload Now</strong>.</li>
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
