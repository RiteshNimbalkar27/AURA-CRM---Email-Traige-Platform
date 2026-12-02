import { Fragment, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getGoldenExamples, updateGoldenExample } from '../api/client'
import type { GoldenExample } from '../api/client'

const CATEGORIES = [
  'security',
  'legal_compliance',
  'reputation',
  'billing_refund',
  'product_support',
  'sales_pricing',
  'general_inquiry',
]

const CORRECTION_TAGS = [
  'Policy Fix',
  'Hallucination',
  'Tone Adjustment',
  'Missing Context',
]

function formatDate(dateStr?: string | null) {
  if (!dateStr) return '—'
  return new Date(dateStr).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export default function GoldenMemory() {
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [correctionTag, setCorrectionTag] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'retired'>('all')
  const [expandedId, setExpandedId] = useState<string | null>(null)

  const { data, isLoading, isError } = useQuery({
    queryKey: ['golden-examples', search, category, correctionTag, statusFilter],
    queryFn: () =>
      getGoldenExamples({
        search: search.trim() || undefined,
        category: category || undefined,
        correction_tag: correctionTag || undefined,
        is_active:
          statusFilter === 'all'
            ? undefined
            : statusFilter === 'active',
        limit: 100,
      }),
  })

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      updateGoldenExample(id, { is_active: isActive }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['golden-examples'] })
    },
  })

  const examples: GoldenExample[] = data?.golden_examples ?? []
  const activeCount = examples.filter((e) => e.is_active).length
  const retiredCount = examples.length - activeCount

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex items-baseline justify-between border-b border-gray-200 pb-3">
        <div>
          <h1 className="text-base font-semibold text-gray-900">Golden Memory</h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Operator-verified draft corrections injected into future ReAct agent runs via pgvector similarity search.
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs text-gray-500">
          <span>
            Total: <strong className="text-gray-900">{examples.length}</strong>
          </span>
          <span>
            Active: <strong className="text-green-700">{activeCount}</strong>
          </span>
          <span>
            Retired: <strong className="text-gray-600">{retiredCount}</strong>
          </span>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search subject, diff, or text..."
          className="text-xs border border-gray-300 px-2.5 py-1.5 bg-white focus:outline-none focus:border-gray-600"
        />

        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="text-xs border border-gray-300 px-2.5 py-1.5 bg-white focus:outline-none focus:border-gray-600"
        >
          <option value="">All categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c.replace(/_/g, ' ')}
            </option>
          ))}
        </select>

        <select
          value={correctionTag}
          onChange={(e) => setCorrectionTag(e.target.value)}
          className="text-xs border border-gray-300 px-2.5 py-1.5 bg-white focus:outline-none focus:border-gray-600"
        >
          <option value="">All failure tags</option>
          {CORRECTION_TAGS.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) =>
            setStatusFilter(e.target.value as 'all' | 'active' | 'retired')
          }
          className="text-xs border border-gray-300 px-2.5 py-1.5 bg-white focus:outline-none focus:border-gray-600"
        >
          <option value="all">All statuses</option>
          <option value="active">Active only</option>
          <option value="retired">Retired only</option>
        </select>
      </div>

      {/* Table */}
      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <div className="w-5 h-5 border-2 border-gray-300 border-t-gray-700 rounded-full animate-spin" />
        </div>
      ) : isError ? (
        <p className="text-sm text-red-600">
          Failed to load Golden Memory entries.
        </p>
      ) : examples.length === 0 ? (
        <div className="border border-gray-200 bg-gray-50 p-6 text-center text-xs text-gray-500">
          No Golden Memory entries match the current filters. Edit a draft in Thread Workspace to capture an operator-verified correction.
        </div>
      ) : (
        <div className="border border-gray-200 overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50 text-[11px] font-medium text-gray-500 uppercase tracking-wider">
                <th className="py-2.5 px-3">Subject / Preview</th>
                <th className="py-2.5 px-3">Category</th>
                <th className="py-2.5 px-3">Failure Tag</th>
                <th className="py-2.5 px-3">Verified By</th>
                <th className="py-2.5 px-3">Created</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-xs">
              {examples.map((ex) => {
                const isExpanded = expandedId === ex.id
                return (
                  <Fragment key={ex.id}>
                    <tr
                      className={`hover:bg-gray-50 ${
                        ex.is_active ? '' : 'opacity-65 bg-gray-50/50'
                      }`}
                    >
                      <td className="py-2.5 px-3 max-w-xs">
                        <p className="font-medium text-gray-900 truncate">
                          {ex.subject || '(No subject)'}
                        </p>
                        <p className="text-gray-500 truncate font-mono text-[11px] mt-0.5">
                          {ex.edited_draft}
                        </p>
                      </td>
                      <td className="py-2.5 px-3 capitalize text-gray-700 whitespace-nowrap">
                        {ex.category.replace(/_/g, ' ')}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className="border border-gray-300 bg-white px-2 py-0.5 text-[11px] text-gray-700">
                          {ex.correction_tag}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-gray-600 whitespace-nowrap">
                        {ex.verified_by_email ?? '—'}
                      </td>
                      <td className="py-2.5 px-3 text-gray-500 whitespace-nowrap">
                        {formatDate(ex.created_at)}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`font-medium ${
                            ex.is_active ? 'text-green-700' : 'text-gray-500'
                          }`}
                        >
                          {ex.is_active ? 'Active' : 'Retired'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedId(isExpanded ? null : ex.id)
                          }
                          className="px-2 py-1 border border-gray-300 text-gray-700 hover:bg-gray-100 text-[11px]"
                        >
                          {isExpanded ? 'Hide Diff' : 'View Diff'}
                        </button>
                        <button
                          type="button"
                          disabled={toggleMutation.isPending}
                          onClick={() =>
                            toggleMutation.mutate({
                              id: ex.id,
                              isActive: !ex.is_active,
                            })
                          }
                          className={`px-2 py-1 border text-[11px] font-medium ${
                            ex.is_active
                              ? 'border-gray-300 text-gray-700 hover:bg-gray-100'
                              : 'border-gray-900 bg-gray-900 text-white hover:bg-gray-800'
                          }`}
                        >
                          {ex.is_active ? 'Retire' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                    {isExpanded && (
                      <tr className="bg-gray-50">
                        <td colSpan={7} className="p-3 border-t border-gray-200">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-3">
                            <div>
                              <p className="text-[11px] font-medium text-gray-500 uppercase tracking-wider mb-1">
                                Original Agent Draft
                              </p>
                              <pre className="text-[11px] font-mono bg-white border border-gray-200 p-2.5 whitespace-pre-wrap text-gray-700 max-h-48 overflow-y-auto">
                                {ex.original_draft}
                              </pre>
                            </div>
                            <div>
                              <p className="text-[11px] font-medium text-gray-500 uppercase tracking-wider mb-1">
                                Operator-Verified Draft
                              </p>
                              <pre className="text-[11px] font-mono bg-white border border-gray-200 p-2.5 whitespace-pre-wrap text-gray-900 max-h-48 overflow-y-auto">
                                {ex.edited_draft}
                              </pre>
                            </div>
                          </div>
                          {ex.semantic_diff && (
                            <div>
                              <p className="text-[11px] font-medium text-gray-500 uppercase tracking-wider mb-1">
                                Semantic Unified Diff
                              </p>
                              <pre className="text-[11px] font-mono bg-white border border-gray-200 p-2.5 whitespace-pre-wrap text-gray-700 max-h-40 overflow-y-auto">
                                {ex.semantic_diff}
                              </pre>
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
