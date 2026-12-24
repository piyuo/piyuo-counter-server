import type { Metadata } from 'next'
import Link from 'next/link'
import { Navigation } from '@/components/navigation'
import './globals.css'

export const metadata: Metadata = {
  title: { default: 'Piyuo Counter Server', template: '%s · Piyuo Counter Server' },
  description: 'Receive, store and explore Piyuo Counter observations on your own server.',
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a href="#main" className="skip-link">Skip to content</a>
        <header className="site-header">
          <div className="shell header-row">
            <Link href="/" className="wordmark"><span className="brand-mark" aria-hidden="true">▥</span>Piyuo Counter Server</Link>
            <Navigation />
          </div>
        </header>
        <main className="shell content" id="main">{children}</main>
        <footer className="site-footer"><div className="shell footer-row"><span>Piyuo Counter Server</span><span>Filesystem-backed observation storage</span></div></footer>
      </body>
    </html>
  )
}
