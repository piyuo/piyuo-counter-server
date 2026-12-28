import { Navigation } from '@/components/navigation'
import type { Metadata } from 'next'
import Image from 'next/image'
import './globals.css'

export const metadata: Metadata = {
  title: { default: 'Piyuo Counter Sample Server', template: '%s · Piyuo Counter Sample Server' },
  description: 'Learn how a custom server receives, stores, and visualizes traffic observations from Piyuo Counter.',
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a href="#main" className="skip-link">Skip to content</a>
        <header className="site-header">
          <div className="shell header-row">
            <a
              href="https://piyuo.com"
              className="app-link"
              target="_blank"
              rel="noopener"
              aria-label="Piyuo Counter App (opens in a new tab)"
            >
              <Image src="/icons/piyuo-counter.webp" alt="" width={24} height={26} unoptimized />
              Piyuo Counter App
              <span aria-hidden="true">↗</span>
            </a>
            <Navigation />
          </div>
        </header>
        <main className="shell content" id="main">{children}</main>
        <footer className="site-footer">
          <div className="shell">
            <a href="https://piyuo.com">piyuo.com</a>
          </div>
        </footer>
      </body>
    </html>
  )
}
