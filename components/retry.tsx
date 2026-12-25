'use client'

import { useRouter } from 'next/navigation'

export function RetryButton() {
  const router = useRouter()
  return <button className="button secondary" onClick={() => router.refresh()}>Retry</button>
}
