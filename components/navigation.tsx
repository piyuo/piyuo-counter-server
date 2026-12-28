'use client'

import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'

const pages = [['/', 'Overview'], ['/dashboard', 'Dashboard'], ['/documentation', 'API Docs']]

function DashboardLink() {
  const search = useSearchParams()
  const parameters = new URLSearchParams(search.toString())
  parameters.delete('hour')
  const query = parameters.toString()
  return <Link href={query ? '/dashboard?' + query : '/dashboard'} aria-current="page">Dashboard</Link>
}

export function Navigation() {
  const path = usePathname()
  return (
    <nav className="navigation" aria-label="Main navigation">
      {pages.map(([href, label]) => href === '/dashboard' && (path === href || path.startsWith(href + '/')) ? (
        <DashboardLink key={href} />
      ) : (
        <Link key={href} href={href} aria-current={path === href || (href !== '/' && path.startsWith(href + '/')) ? 'page' : undefined}>
          {label}
        </Link>
      ))}

      <a href="https://github.com/piyuo/piyuo-counter-server" target="_blank" rel="noopener" aria-label="GitHub (opens in a new tab)">
        GitHub <span aria-hidden="true">↗</span>
      </a>
    </nav>
  )
}
