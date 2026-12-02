import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { getScenarios, replayScenario } from '../api/client'
import type { ReplayResponse } from '../api/client'

interface ScenarioReplayModalProps {
  onClose: () => void
  onReplayed: (res: ReplayResponse) => void
}

export default function ScenarioReplayModal({
  onClose,
  onReplayed,
}: ScenarioReplayModalProps) {
  const { data: scenarios = [], isLoading } = useQuery({
    queryKey: ['scenarios'],
    queryFn: getScenarios,
  })

  const [selectedId, setSelectedId] = useState<string>('scenario_01_dsar')
  const [classifyNow, setClassifyNow] = useState(true)
  const [freshIds, setFreshIds] = useState(true)
  const [lastResult, setLastResult] = useState<ReplayResponse | null>(null)

  const replayMutation = useMutation({
    mutationFn: () =>
      replayScenario({
        scenario: selectedId,
        classify_now: classifyNow,
        fresh_ids: freshIds,
      }),
    onSuccess: (res) => {
      setLastResult(res)
      onReplayed(res)
    },
  })

  const activeScenario = scenarios.find((s) => s.scenario_id === selectedId)

  const errMsg = replayMutation.isError
    ? (replayMutation.error as any)?.response?.data?.detail?.message ??
      (replayMutation.error as any)?.message ??
      'Failed to replay scenario.'
    : null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="bg-white border border-gray-300 w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="px-4 py-3 border-b border-gray-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-gray-900">
              Scenario Replay (Synthetic Fixtures)
            </h3>
            <p className="text-xs text-gray-500 mt-0.5">
              Inject any of the 5 versioned acceptance scenarios into AURA for end-to-end demo or testing.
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

        <div className="p-4 overflow-y-auto space-y-4 flex-1">
          {isLoading ? (
            <p className="text-xs text-gray-500">Loading scenarios...</p>
          ) : (
            <div className="space-y-2">
              <p className="text-[11px] font-medium text-gray-500 uppercase tracking-wider">
                Select Scenario
              </p>
              <div className="space-y-1.5">
                {scenarios.map((sc) => {
                  const active = sc.scenario_id === selectedId
                  return (
                    <button
                      key={sc.scenario_id}
                      type="button"
                      onClick={() => {
                        setSelectedId(sc.scenario_id)
                        setLastResult(null)
                      }}
                      className={`w-full text-left p-2.5 border transition-colors ${
                        active
                          ? 'border-gray-900 bg-gray-900 text-white'
                          : 'border-gray-200 bg-white hover:border-gray-400 text-gray-800'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-mono font-semibold">
                          {sc.scenario_id}
                        </span>
                        <span
                          className={`text-[11px] ${
                            active ? 'text-gray-300' : 'text-gray-500'
                          }`}
                        >
                          {sc.message_count} message{sc.message_count !== 1 ? 's' : ''}
                        </span>
                      </div>
                      <p
                        className={`text-[11px] mt-1 leading-relaxed ${
                          active ? 'text-gray-200' : 'text-gray-500'
                        }`}
                      >
                        {sc.description}
                      </p>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {activeScenario && (
            <div className="border border-gray-200 bg-gray-50 p-3 text-xs space-y-2">
              <p className="font-medium text-gray-700">Replay Options</p>
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={classifyNow}
                  onChange={(e) => setClassifyNow(e.target.checked)}
                  className="mt-0.5"
                />
                <span className="text-gray-700">
                  Classify inline immediately (uncheck to queue through ARQ background worker and test live polling)
                </span>
              </label>
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={freshIds}
                  onChange={(e) => setFreshIds(e.target.checked)}
                  className="mt-0.5"
                />
                <span className="text-gray-700">
                  Generate fresh message &amp; thread IDs (allows replaying the same scenario multiple times without deduplication)
                </span>
              </label>
            </div>
          )}

          {errMsg && <p className="text-xs text-red-600">{errMsg}</p>}

          {lastResult && (
            <div className="border border-green-200 bg-green-50 p-3 text-xs space-y-1.5">
              <p className="font-medium text-green-800">
                Replayed {lastResult.scenario_id} ({lastResult.ingested_count} message
                {lastResult.ingested_count !== 1 ? 's' : ''}) — status: {lastResult.status}
              </p>
              {lastResult.results.map((r) => (
                <p key={r.message_id} className="text-green-700 font-mono text-[11px]">
                  • {r.subject} [{r.status}]
                  {r.classification?.category
                    ? ` → ${String(r.classification.category)} (${String(r.classification.urgency)})`
                    : ''}
                </p>
              ))}
            </div>
          )}
        </div>

        <div className="px-4 py-3 border-t border-gray-200 bg-gray-50 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs border border-gray-300 bg-white hover:bg-gray-100 text-gray-700"
          >
            Close
          </button>
          <button
            type="button"
            disabled={!selectedId || replayMutation.isPending}
            onClick={() => replayMutation.mutate()}
            className="px-4 py-1.5 text-xs font-medium bg-gray-900 hover:bg-gray-800 text-white disabled:opacity-40"
          >
            {replayMutation.isPending ? 'Replaying...' : 'Run Replay'}
          </button>
        </div>
      </div>
    </div>
  )
}
