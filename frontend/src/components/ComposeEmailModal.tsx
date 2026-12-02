import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { ingestEmail } from '../api/client'
import type { IngestEmailResponse } from '../api/client'

interface ComposeEmailModalProps {
  onClose: () => void
  onSuccess: (res: IngestEmailResponse) => void
}

const TEMPLATES: {
  label: string
  sender: string
  subject: string
  body: string
}[] = [
  { label: 'Blank', sender: '', subject: '', body: '' },
  {
    label: 'Billing / Refund',
    sender: 'alice@acmecorp.example',
    subject: 'Requesting refund for annual renewal charge',
    body: 'Hi Nexus Support,\n\nWe were billed for our annual Professional plan renewal 5 days ago, but our team is downsizing and would like to request a refund per your 14-day annual refund policy.\n\nThanks,\nAlice',
  },
  {
    label: 'GDPR / DSAR',
    sender: 'privacy@retailcorp.example',
    subject: 'GDPR Article 15 Data Subject Access Request (DSAR)',
    body: 'Hello Privacy Team,\n\nUnder GDPR Article 15, please provide a complete export of all personal data associated with my account and confirm deletion timelines.\n\nRegards,\nData Protection Contact',
  },
  {
    label: 'API Outage / SLA',
    sender: 'devops@techstartup.example',
    subject: 'Service outage and SLA credit inquiry',
    body: 'Hello Support,\n\nOur production webhooks experienced 45 minutes of 503 errors this morning. Can you confirm what our Enterprise uptime SLA credit policy covers?\n\nBest,\nDevOps Team',
  },
  {
    label: 'Security Alert',
    sender: 'sec@unknown-actor.example',
    subject: 'URGENT: Unauthorized access & database dump extortion',
    body: 'We have unauthorized access to your tenant export and are threatening to publish leaked credentials unless a wire transfer is arranged immediately.',
  },
]

const PRESET_SENDERS = [
  'alice@acmecorp.example',
  'bob@techstartup.example',
  'privacy@retailcorp.example',
  'ops@globaltech.example',
]

export default function ComposeEmailModal({
  onClose,
  onSuccess,
}: ComposeEmailModalProps) {
  const [senderEmail, setSenderEmail] = useState('alice@acmecorp.example')
  const [senderName, setSenderName] = useState('')
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [classifyNow, setClassifyNow] = useState(true)
  const [showThreading, setShowThreading] = useState(false)
  const [externalThreadId, setExternalThreadId] = useState('')
  const [replyToId, setReplyToId] = useState('')

  const mutation = useMutation({
    mutationFn: () =>
      ingestEmail({
        external_message_id: `manual-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        sender_email: senderEmail.trim(),
        sender_name: senderName.trim() || undefined,
        subject: subject.trim(),
        body: body.trim(),
        received_at: new Date().toISOString(),
        external_thread_id: externalThreadId.trim() || undefined,
        reply_to_external_id: replyToId.trim() || undefined,
        classify_now: classifyNow,
      }),
    onSuccess: (res) => {
      onSuccess(res)
    },
  })

  const applyTemplate = (tpl: (typeof TEMPLATES)[number]) => {
    if (tpl.sender) setSenderEmail(tpl.sender)
    setSubject(tpl.subject)
    setBody(tpl.body)
  }

  const canSubmit =
    senderEmail.trim().includes('@') &&
    subject.trim().length > 0 &&
    body.trim().length > 0 &&
    !mutation.isPending

  const errMsg = mutation.isError
    ? (mutation.error as any)?.response?.data?.detail?.message ??
      (mutation.error as any)?.response?.data?.detail?.[0]?.msg ??
      (mutation.error as any)?.message ??
      'Failed to ingest email.'
    : null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="bg-white border border-gray-300 w-full max-w-2xl max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="px-4 py-3 border-b border-gray-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-gray-900">
              Compose / Ingest Custom Email
            </h3>
            <p className="text-xs text-gray-500 mt-0.5">
              Type a synthetic email to ingest into the triage pipeline (synthetic demo data only).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-xs text-gray-400 hover:text-gray-700"
          >
            Close
          </button>
        </div>

        {/* Form Body */}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (canSubmit) mutation.mutate()
          }}
          className="p-4 overflow-y-auto space-y-3.5 flex-1"
        >
          {/* Quick templates */}
          <div>
            <p className="text-[11px] font-medium text-gray-500 uppercase tracking-wider mb-1.5">
              Quick Templates (optional)
            </p>
            <div className="flex flex-wrap gap-1.5">
              {TEMPLATES.map((tpl) => (
                <button
                  key={tpl.label}
                  type="button"
                  onClick={() => applyTemplate(tpl)}
                  className="px-2.5 py-1 text-xs border border-gray-300 bg-gray-50 hover:bg-gray-100 text-gray-700"
                >
                  {tpl.label}
                </button>
              ))}
            </div>
          </div>

          {/* Sender email + name */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">
                From (Sender Email) *
              </label>
              <input
                type="email"
                required
                value={senderEmail}
                onChange={(e) => setSenderEmail(e.target.value)}
                placeholder="customer@company.example"
                className="w-full text-xs border border-gray-300 px-2.5 py-1.5 focus:outline-none focus:border-gray-600"
              />
              <div className="flex flex-wrap gap-1 mt-1">
                {PRESET_SENDERS.map((email) => (
                  <button
                    key={email}
                    type="button"
                    onClick={() => setSenderEmail(email)}
                    className="text-[10px] text-gray-500 hover:text-gray-900 underline"
                  >
                    {email.split('@')[0]}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">
                Sender Name (optional)
              </label>
              <input
                type="text"
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
                placeholder="Alice Johnson"
                className="w-full text-xs border border-gray-300 px-2.5 py-1.5 focus:outline-none focus:border-gray-600"
              />
            </div>
          </div>

          {/* Subject */}
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">
              Subject *
            </label>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Enter email subject..."
              className="w-full text-xs border border-gray-300 px-2.5 py-1.5 focus:outline-none focus:border-gray-600"
            />
          </div>

          {/* Body */}
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">
              Email Body *
            </label>
            <textarea
              required
              rows={7}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Type the incoming customer email message here..."
              className="w-full text-xs border border-gray-300 p-2.5 font-mono focus:outline-none focus:border-gray-600 resize-y"
            />
          </div>

          {/* Threading toggle */}
          <div>
            <button
              type="button"
              onClick={() => setShowThreading((v) => !v)}
              className="text-xs text-gray-500 hover:text-gray-800 underline"
            >
              {showThreading ? 'Hide threading options' : 'Advanced threading options'}
            </button>

            {showThreading && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-2 p-2.5 bg-gray-50 border border-gray-200">
                <div>
                  <label className="block text-[11px] text-gray-600 mb-1">
                    External Thread ID (optional)
                  </label>
                  <input
                    type="text"
                    value={externalThreadId}
                    onChange={(e) => setExternalThreadId(e.target.value)}
                    placeholder="thread-123"
                    className="w-full text-xs border border-gray-300 bg-white px-2 py-1 focus:outline-none focus:border-gray-600"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-gray-600 mb-1">
                    Reply-To External Message ID (optional)
                  </label>
                  <input
                    type="text"
                    value={replyToId}
                    onChange={(e) => setReplyToId(e.target.value)}
                    placeholder="msg-parent-001"
                    className="w-full text-xs border border-gray-300 bg-white px-2 py-1 focus:outline-none focus:border-gray-600"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Immediate classification checkbox */}
          <label className="flex items-start gap-2 text-xs text-gray-700 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={classifyNow}
              onChange={(e) => setClassifyNow(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              <strong>Run intelligence classification immediately</strong> (runs Layer 1 pre-filter + Layer 2 LLM classification inline and opens the thread right away)
            </span>
          </label>

          {errMsg && <p className="text-xs text-red-600">{errMsg}</p>}

          {/* Footer */}
          <div className="pt-3 border-t border-gray-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={mutation.isPending}
              className="px-3 py-1.5 text-xs text-gray-600 border border-gray-300 bg-white hover:bg-gray-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="px-4 py-1.5 text-xs font-medium bg-gray-900 hover:bg-gray-800 text-white disabled:opacity-40"
            >
              {mutation.isPending
                ? classifyNow
                  ? 'Ingesting & Classifying...'
                  : 'Queueing...'
                : 'Ingest Email'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
