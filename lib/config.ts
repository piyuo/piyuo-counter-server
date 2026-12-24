import 'server-only'
import path from 'node:path'

export const config = {
  dataDir: path.resolve(/* turbopackIgnore: true */ process.env.DATA_DIR || './data'),
  demo: process.env.DEMO_MODE === 'true',
  uploadToken: process.env.PIYUO_UPLOAD_TOKEN || '',
  rawInspection: process.env.DEMO_MODE !== 'true' && process.env.PRIVATE_RAW_INSPECTION === 'true',
}

export function uploadUrl() {
  const origin = process.env.UPLOAD_ORIGIN
  if (!origin) return null
  try {
    const url = new URL(origin)
    if (url.origin === 'null' || !['https:', 'http:'].includes(url.protocol) ||
        url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null
    return new URL('/api/upload', url.origin).href
  } catch {
    return null
  }
}
