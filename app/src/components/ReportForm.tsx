import { useState } from 'react'
import { useCloseOnBack } from '../hooks/useCloseOnBack'
import { LlamaError, sendReport } from '../lib/inference'
import { appInfo, buildReport, MAX_DESCRIPTION, REPORT_CATEGORIES, replyText } from '../lib/report'
import type { Message } from '../lib/types'

/** Tells the developer about a bad reply. */
export function ReportForm({ message, onClose }: { message: Message; onClose: () => void }) {
  useCloseOnBack(onClose)
  const [category, setCategory] = useState('')
  const [description, setDescription] = useState('')
  const [includeReply, setIncludeReply] = useState(false)
  const [status, setStatus] = useState<'editing' | 'sending' | 'sent'>('editing')
  const [error, setError] = useState<string | null>(null)

  const ready = category !== '' && (description.trim() !== '' || includeReply)

  const submit = async () => {
    setStatus('sending')
    setError(null)
    try {
      const form = { category, description, includeReply }
      await sendReport(buildReport(message, form, await appInfo()))
      setStatus('sent')
    } catch (e) {
      setError(e instanceof LlamaError ? e.message : "Couldn't send the report. Please try again.")
      setStatus('editing')
    }
  }

  return (
    <>
      <div className="sheet-scrim" onClick={onClose} />
      <section className="sheet" role="dialog" aria-label="Report this reply">
        <header className="sheet-head">
          <h2>Report this reply</h2>
          <button className="btn ghost" onClick={onClose}>
            {status === 'sent' ? 'Done' : 'Cancel'}
          </button>
        </header>

        {status === 'sent' ? (
          <p className="sheet-intro">Thanks. Your report was sent.</p>
        ) : (
          <div className="report-form">
            <label>
              What's wrong with it?
              <select value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="" disabled>
                  Choose one
                </option>
                {REPORT_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Details
              <textarea
                rows={4}
                maxLength={MAX_DESCRIPTION}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
              <span className="report-note report-count">
                {MAX_DESCRIPTION - description.length} characters remaining
              </span>
            </label>

            <label className="report-check">
              <input
                type="checkbox"
                checked={includeReply}
                onChange={(e) => setIncludeReply(e.target.checked)}
              />
              <span>Include the text of this reply. Only the first 4000 characters will be sent. </span>
            </label>
            {includeReply && <blockquote className="report-preview">{replyText(message)}</blockquote>}

            <p className="report-note">
              This sends what you see here, plus the model name, app version and device type. Your
              information and rest of this chat is not sent.
            </p>

            {error && <div className="error-box">{error}</div>}

            <button className="btn" disabled={!ready || status === 'sending'} onClick={submit}>
              {status === 'sending' ? 'Sending…' : 'Send report'}
            </button>
          </div>
        )}
      </section>
    </>
  )
}
