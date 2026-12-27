'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const pages = [['/', 'Overview'], ['/dashboard', 'Dashboard'], ['/documentation', 'API Docs']]

export function Navigation() {
  const path = usePathname()
  return (
    <nav className="navigation" aria-label="Main navigation">
      {pages.map(([href, label]) => (
        <Link key={href} href={href} aria-current={path === href || (href !== '/' && path.startsWith(href + '/')) ? 'page' : undefined}>
          {label}
        </Link>
      ))}

      <a href="https://github.com/piyuo/piyuo-counter-server">GitHub <span aria-hidden="true">↗</span></a>
    </nav>
  )
}
