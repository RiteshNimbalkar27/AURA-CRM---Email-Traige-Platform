import { useMemo, useState } from 'react'
import type { CorrectionTag } from '../api/client'

const CORRECTION_TAGS: { tag: CorrectionTag; hint: string }[] = [
  { tag: 'Policy Fix', hint: 'Corrected inaccurate policy rule or citation' },
  { tag: 'Hallucination', hint: 'Removed fabricated SLA, price, or promise' },
  { tag: 'Tone Adjustment', hint: 'Adjusted empathy, formality, or clarity' },
  { tag: 'Missing Context', hint: 'Added thread history or account details' },
]

interface DiffLine {
  type: 'equal' | 'removed' | 'added'
  text: string
}

function computeLineDiff(originalText: string, editedText: string): DiffLine[] {
  const a = originalText.split('\n')
  const b = editedText.split('\n')
  const m = a.length
  const n = b.length

  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    Array(n + 1).fill(0),
  )

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1])
      }
    }
  }

  const lines: DiffLine[] = []
  let i = 0
  let j = 0
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      lines.push({ type: 'equal', text: a[i] })
      i++
      j++
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      lines.push({ type: 'removed', text: a[i] })
      i++
    } else {
      lines.push({ type: 'added', text: b[j] })
      j++
    }
  }
  while (i < m) {
    lines.push({ type: 'removed', text: a[i++] })
  }
  while (j < n) {
    lines.push({ type: 'added', text: b[j++] })
  }
  return lines
}

interface DraftDiffModalProps {
  originalDraft: string
  editedDraft: string
  saving: boolean
  errorMessage?: string | null
  onCapture: (tag: CorrectionTag) => void
  onSkip: () => void
}

export default function DraftDiffModal({
  originalDraft,
  editedDraft,
  saving,
  errorMessage,
  onCapture,
  onSkip,
}: DraftDiffModalProps) {
  const [selectedTag, setSelectedTag] = useState<CorrectionTag>('Policy Fix')
  const diffLines = useMemo(
    () => computeLineDiff(originalDraft, editedDraft),
    [originalDraft, editedDraft],
  )

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="bg-white border border-gray-300 w-full max-w-3xl max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="px-4 py-3 border-b border-gray-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-gray-900">
              Capture Correction to Golden Memory
            </h3>
            <p className="text-xs text-gray-500 mt-0.5">
              Review the diff and tag why this draft was edited so future agent runs learn from it.
            </p>
          </div>
          <button
            onClick={onSkip}
            className="text-xs text-gray-400 hover:text-gray-700"
          >
            Close
          </button>
        </div>

        {/* Visual Diff */}
        <div className="p-4 overflow-y-auto space-y-4 flex-1">
          <div>
            <p className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-1.5">
              Visual Text Diff
            </p>
            <div className="border border-gray-200 bg-gray-50 font-mono text-xs max-h-64 overflow-y-auto divide-y divide-gray-100">
              {diffLines.map((line, idx) => (
                <div
                  key={idx}
                  className={`px-3 py-1 whitespace-pre-wrap break-words flex gap-2 ${
                    line.type === 'removed'
                      ? 'bg-red-50 text-red-800'
                      : line.type === 'added'
                      ? 'bg-green-50 text-green-800'
                      : 'text-gray-600'
                  }`}
                >
                  <span className="select-none w-3 flex-shrink-0 font-semibold">
                    {line.type === 'removed'
                      ? '-'
                      : line.type === 'added'
                      ? '+'
                      : ' '}
                  </span>
                  <span className={line.type === 'removed' ? 'line-through' : ''}>
                    {line.text || ' '}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* 1-Click Failure Taxonomy Tagging */}
          <div>
            <p className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-2">
              Failure Taxonomy Tag (1-Click)
            </p>
            <div className="grid grid-cols-2 gap-2">
              {CORRECTION_TAGS.map(({ tag, hint }) => {
                const active = selectedTag === tag
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setSelectedTag(tag)}
                    className={`text-left p-2.5 border transition-colors ${
                      active
                        ? 'border-gray-900 bg-gray-900 text-white'
                        : 'border-gray-200 bg-white text-gray-800 hover:border-gray-400'
                    }`}
                  >
                    <p className="text-xs font-medium">{tag}</p>
                    <p
                      className={`text-[11px] mt-0.5 ${
                        active ? 'text-gray-300' : 'text-gray-500'
                      }`}
                    >
                      {hint}
                    </p>
                  </button>
                )
              })}
            </div>
          </div>

          {errorMessage && (
            <p className="text-xs text-red-600">{errorMessage}</p>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-gray-200 flex items-center justify-end gap-2 bg-gray-50">
          <button
            type="button"
            onClick={onSkip}
            disabled={saving}
            className="px-3 py-1.5 text-xs text-gray-600 border border-gray-300 bg-white hover:bg-gray-50"
          >
            Skip Golden Memory
          </button>
          <button
            type="button"
            onClick={() => onCapture(selectedTag)}
            disabled={saving}
            className="px-3 py-1.5 text-xs font-medium bg-gray-900 hover:bg-gray-800 text-white disabled:opacity-50"
          >
            {saving ? 'Saving...' : `Save as "${selectedTag}"`}
          </button>
        </div>
      </div>
    </div>
  )
}
