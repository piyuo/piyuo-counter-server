import { readFile } from 'node:fs/promises'
import path from 'node:path'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

export const metadata = { title: 'API Docs' }
const guideDirectory = 'https://github.com/piyuo/piyuo-counter-server/blob/main/docs/server-build/'

export default async function Documentation() {
  const protocol = await readFile(path.join(process.cwd(), 'docs/server-build/upload-protocol.md'), 'utf8')
  return (
    <>
      <div className="page-heading">
        <div><h1>API Docs</h1><p>Send schema 2 observations to <code>POST /api/upload</code>.</p></div>
        <div className="actions">
          <a className="button secondary" href="/documentation/example.upload.json" download>Example JSON</a>
          <a className="button primary" href="/documentation/payload-schema-v2.json" download>Download schema</a>
        </div>
      </div>
      <section className="panel section-panel">
        <h2>Protocol versions</h2>
        <table>
          <thead><tr><th scope="col">Message</th><th scope="col">Version</th></tr></thead>
          <tbody>
            <tr><th scope="row">Upload request</th><td><code>schema: 2</code></td></tr>
            <tr><th scope="row">Response envelope</th><td><code>v: 1</code></td></tr>
          </tbody>
        </table>
      </section>
      <article className="protocol">
        <Markdown remarkPlugins={[remarkGfm]} components={{
          a: ({ href, children }) => {
            const target = href === 'payload-schema-v2.json' ? '/documentation/payload-schema-v2.json'
              : href === 'fixtures/normal.upload.json' ? '/documentation/example.upload.json'
                : href && !href.startsWith('#') && !URL.canParse(href) ? new URL(href, guideDirectory).href : href
            return <a href={target}>{children}</a>
          },
          h2: ({ children }) => <h2 id={String(children).toLowerCase().replaceAll(' ', '-')}>{children}</h2>,
          table: ({ children }) => <div className="table-scroll"><table>{children}</table></div>,
        }}>
          {protocol.replace(/^# .*\n/, '')}
        </Markdown>
      </article>
    </>
  )
}
