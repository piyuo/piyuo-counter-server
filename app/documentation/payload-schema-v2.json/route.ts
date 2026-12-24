import schema from '@/docs/server-build/payload-schema-v2.json'

export const dynamic = 'force-static'

export function GET() {
  return Response.json(schema, {
    headers: { 'Content-Disposition': 'attachment; filename="payload-schema-v2.json"' },
  })
}
