import example from '@/docs/server-build/fixtures/normal.upload.json'

export const dynamic = 'force-static'

export function GET() {
  return Response.json(example, {
    headers: { 'Content-Disposition': 'attachment; filename="example.upload.json"' },
  })
}
