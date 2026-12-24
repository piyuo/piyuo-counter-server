'use client'

import { useRef, useState } from 'react'

export function CopyUrl({ url }: { url: string }) {
  const field = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState('')
  async function copy() {
    try {
      if (!navigator.clipboard) throw new Error('Clipboard unavailable')
      await navigator.clipboard.writeText(url)
      setMessage('Copied')
    } catch {
      field.current?.focus()
      field.current?.select()
      setMessage('URL selected. Use your browser’s copy command.')
    }
  }
  return (
    <div>
      <label htmlFor="upload-url">Upload server URL</label>
      <div className="copy-row">
        <input id="upload-url" ref={field} readOnly value={url} spellCheck={false} />
        <button type="button" className="button secondary" onClick={copy}>Copy URL</button>
      </div>
      <span role="status" className="subtle">{message}</span>
    </div>
  )
}
