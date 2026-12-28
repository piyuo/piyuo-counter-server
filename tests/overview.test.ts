import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import Overview from '@/app/page'

vi.mock('next/headers', () => ({ headers: async () => new Headers() }))
it('opens the official demo link in a new tab', async () =>
  expect(renderToStaticMarkup(await Overview())).toMatch(/<a\b[^>]*target="_blank"[^>]*>Open the official demo →<\/a>/))
