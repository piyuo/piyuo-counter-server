import { config } from '@/lib/config'
import { createUploadHandler } from '@/lib/observations/receive'
import { store } from '@/lib/storage/filesystem'

export const runtime = 'nodejs'
export const POST = createUploadHandler(store, config)
