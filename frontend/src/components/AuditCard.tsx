import type { AuditReport } from '../api/client'

interface AuditCardProps {
  audit: AuditReport
}

export default function AuditCard({ audit }: AuditCardProps) {
  const score = audit.grounding_score
  const scoreColor =
    score >= 80
      ? 'text-green-700'
      : score >= 70
      ? 'text-amber-700'
      : 'text-red-600'

  const barColor =
    score >= 80
      ? 'bg-green-700'
      : score >= 70
      ? 'bg-amber-600'
      : 'bg-red-600'

  const riskColor =
    audit.hallucination_risk === 'Low'
      ? 'text-green-700 border-green-200 bg-green-50'
      : audit.hallucination_risk === 'Medium'
      ? 'text-amber-700 border-amber-200 bg-amber-50'
      : 'text-red-700 border-red-200 bg-red-50'

  const citationPassed = audit.citation_check?.passed ?? false
  const piiDetected = audit.pii_tone_check?.pii_detected ?? false
  const toneOk = audit.pii_tone_check?.tone_appropriate ?? true

  return (
    <div className="border border-gray-200 bg-white p-3 space-y-3">
      {/* Header row */}
      <div className="flex items-center justify-between border-b border-gray-100 pb-2">
        <span className="text-xs font-medium text-gray-800 uppercase tracking-wider">
          Compliance &amp; Grounding Audit
        </span>
        <span
          className={`text-[11px] font-medium px-2 py-0.5 border ${riskColor}`}
        >
          Hallucination Risk: {audit.hallucination_risk}
        </span>
      </div>

      {/* Grounding Score */}
      <div>
        <div className="flex items-baseline justify-between text-xs mb-1">
          <span className="text-gray-500">Grounding Score</span>
          <span className={`font-mono font-semibold ${scoreColor}`}>
            {score}%
          </span>
        </div>
        <div className="w-full h-1.5 bg-gray-100 overflow-hidden">
          <div
            className={`h-full transition-all ${barColor}`}
            style={{ width: `${Math.max(0, Math.min(100, score))}%` }}
          />
        </div>
      </div>

      {/* Checklist */}
      <div className="space-y-1.5 text-xs">
        <div className="flex items-start justify-between gap-2">
          <span className="text-gray-500">Citation Verification</span>
          <span
            className={`font-medium ${
              citationPassed ? 'text-green-700' : 'text-red-600'
            }`}
          >
            {citationPassed ? 'PASS' : 'MISSING / INVALID'}
          </span>
        </div>
        {audit.citation_check?.details && (
          <p className="text-[11px] text-gray-500 font-mono">
            {audit.citation_check.details}
          </p>
        )}
        {audit.citation_check?.cited_chunk_ids?.length > 0 && (
          <div className="flex flex-wrap gap-1 pt-0.5">
            {audit.citation_check.cited_chunk_ids.map((cid, idx) => (
              <span
                key={`${cid}-${idx}`}
                className="text-[10px] font-mono bg-gray-100 text-gray-600 px-1.5 py-0.5 border border-gray-200"
              >
                chunk:{cid.slice(0, 8)}
              </span>
            ))}
          </div>
        )}

        <div className="flex items-center justify-between pt-1">
          <span className="text-gray-500">PII &amp; Tone Guard</span>
          <span
            className={`font-medium ${
              !piiDetected && toneOk ? 'text-green-700' : 'text-amber-700'
            }`}
          >
            {piiDetected
              ? 'PII DETECTED'
              : toneOk
              ? 'PASS'
              : 'TONE WARNING'}
          </span>
        </div>
      </div>

      {/* Summary */}
      {audit.summary && (
        <p className="text-xs text-gray-600 border-t border-gray-100 pt-2 leading-relaxed">
          {audit.summary}
        </p>
      )}

      {/* Recommendations */}
      {audit.recommendations && audit.recommendations.length > 0 && (
        <div className="border-t border-gray-100 pt-2">
          <p className="text-[11px] font-medium text-gray-500 uppercase tracking-wider mb-1">
            Audit Findings
          </p>
          <ul className="space-y-1 text-xs text-gray-600 list-disc pl-4">
            {audit.recommendations.map((rec, i) => (
              <li key={i}>{rec}</li>
            ))}
          </ul>
        </div>
      )}

      {audit.override_used && (
        <div className="border-l-2 border-amber-500 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">
          Approved with operator override
          {audit.override_reason ? `: "${audit.override_reason}"` : ''}
        </div>
      )}
    </div>
  )
}
