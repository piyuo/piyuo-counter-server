import Link from 'next/link'
import { RetryButton } from '@/components/retry'

export function DemoNotice() {
  return (
    <aside className="notice" aria-label="Public demo policy">
      <strong>Public demo</strong>
      <p>Uploaded observations may be visible to anyone for up to seven days. Physical cleanup runs periodically and availability is best effort. Keep confidential data out of the demo.</p>
    </aside>
  )
}

export function EmptyDashboard() {
  return (
    <section className="panel empty">
      <h2>Waiting for observations</h2>
      <p>Send an upload from Piyuo Counter to see traffic insights here.</p>
      <div className="actions">
        <Link className="button primary" href="/">View connection instructions</Link>
        <Link className="button secondary" href="/dashboard?source=sample">Explore sample data</Link>
      </div>
    </section>
  )
}

export function UnavailableObservations({ selectedDay = false }: { selectedDay?: boolean }) {
  return (
    <section className="panel empty">
      <h2>{selectedDay ? 'Observations unavailable for this date' : 'Uploaded observations unavailable'}</h2>
      <p>{selectedDay ? 'This day’s stored observations could not be read.' : 'Some stored observations could not be read.'}</p>
      <RetryButton />
    </section>
  )
}
