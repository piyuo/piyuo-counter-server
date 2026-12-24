'use client'

import { useRouter } from 'next/navigation'

export default function ErrorPage({ reset }: { reset: () => void }) {
  const router = useRouter()
  return (
    <section className="panel empty" role="alert">
      <h1>Unable to load observations</h1>
      <p>The server could not read or process the stored data. Try again or check the storage volume.</p>
      <button className="button primary" onClick={() => { router.refresh(); reset() }}>Retry</button>
    </section>
  )
}
