import 'server-only'
import { deviceDirectoryKeySchema, uploadSchema } from '@/docs/server-build/contract'

export function parseUpload(body: unknown, demo: boolean) {
  const parsed = uploadSchema.safeParse(body)
  if (!parsed.success || !deviceDirectoryKeySchema.safeParse(parsed.data.deviceId).success) return null
  const { projectId, assignId, observations } = parsed.data
  if (demo && (
    [projectId, assignId].some(value => Buffer.byteLength(value ?? '') > 256) ||
    observations.some(({ areas }) => areas.length > 32 || areas.some(area => Buffer.byteLength(area.areaName) > 128))
  )) return null
  return parsed.data
}
