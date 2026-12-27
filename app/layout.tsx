import { Navigation } from '@/components/navigation'
import type { Metadata } from 'next'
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
            <a href="https://piyuo.com">Download Piyuo Counter App</a>
            <Navigation />
          </div>
        </header>
        <main className="shell content" id="main">{children}</main>
        <footer className="site-footer"><div className="shell footer-row"><span>piyuo.com</span><span>Filesystem-backed observation storage</span></div></footer>
      </body>
    </html>
  )
}
