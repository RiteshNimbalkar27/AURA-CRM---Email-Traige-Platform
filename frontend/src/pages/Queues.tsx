import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  getEscalations,
  getLegalFlags,
  getTickets,
  updateEscalationStatus,
  updateLegalFlagStatus,
  updateTicketStatus,
} from '../api/client'
import type { AuditEntityType } from '../api/client'
import { useAuth } from '../hooks/useAuth'
import AuditLogModal from '../components/AuditLogModal'

type TabType = 'escalations' | 'legal_flags' | 'tickets'

function formatDate(dateStr?: string | null) {
  if (!dateStr) return '—'
  return new Date(dateStr).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export default function Queues() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const isSupervisor = user?.role === 'supervisor'

  const [tab, setTab] = useState<TabType>('escalations')
  const [statusFilter, setStatusFilter] = useState<string>('')
  const [priorityFilter, setPriorityFilter] = useState<string>('')
  const [resolveTarget, setResolveTarget] = useState<{
    id: string
    brief: string
  } | null>(null)
  const [resolutionNotes, setResolutionNotes] = useState('')
  const [auditTarget, setAuditTarget] = useState<{
    type: AuditEntityType
    id: string
    label: string
  } | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const escalationsQuery = useQuery({
    queryKey: ['escalations', statusFilter, priorityFilter],
    queryFn: () =>
      getEscalations({
        status: statusFilter || undefined,
        level: priorityFilter || undefined,
        page_size: 100,
      }),
  })

  const legalFlagsQuery = useQuery({
    queryKey: ['legal-flags', statusFilter],
    queryFn: () =>
      getLegalFlags({
        status: statusFilter || undefined,
        page_size: 100,
      }),
  })

  const ticketsQuery = useQuery({
    queryKey: ['tickets', statusFilter],
    queryFn: () =>
      getTickets({
        status: statusFilter || undefined,
        page_size: 100,
      }),
  })

  const escalationMutation = useMutation({
    mutationFn: ({
      id,
      status,
      notes,
    }: {
      id: string
      status: 'open' | 'in_progress' | 'resolved'
      notes?: string
    }) => updateEscalationStatus(id, { status, resolution_notes: notes }),
    onSuccess: () => {
      setResolveTarget(null)
      setResolutionNotes('')
      setActionError(null)
      queryClient.invalidateQueries({ queryKey: ['escalations'] })
      queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] })
    },
    onError: (err: any) => {
      setActionError(
        err?.response?.data?.detail?.message ??
          err?.message ??
          'Failed to update escalation.',
      )
    },
  })

  const legalFlagMutation = useMutation({
    mutationFn: ({
      id,
      legalStatus,
    }: {
      id: string
      legalStatus: 'open' | 'under_review' | 'resolved'
    }) => updateLegalFlagStatus(id, legalStatus),
    onSuccess: () => {
      setActionError(null)
      queryClient.invalidateQueries({ queryKey: ['legal-flags'] })
      queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] })
    },
    onError: (err: any) => {
      setActionError(
        err?.response?.data?.detail?.message ??
          err?.message ??
          'Failed to update legal flag.',
      )
    },
  })

  const ticketMutation = useMutation({
    mutationFn: ({
      id,
      status,
    }: {
      id: string
      status: 'open' | 'in_progress' | 'resolved'
    }) => updateTicketStatus(id, status),
    onSuccess: () => {
      setActionError(null)
      queryClient.invalidateQueries({ queryKey: ['tickets'] })
    },
    onError: (err: any) => {
      setActionError(
        err?.response?.data?.detail?.message ??
          err?.message ??
          'Failed to update ticket.',
      )
    },
  })

  const escalations = (escalationsQuery.data ?? []).filter((e) =>
    priorityFilter ? e.priority === priorityFilter : true,
  )
  const legalFlags = legalFlagsQuery.data ?? []
  const tickets = ticketsQuery.data ?? []

  const openEscCount = escalations.filter((e) => e.status !== 'resolved').length
  const openLegalCount = legalFlags.filter(
    (f) => (f.legal_status ?? f.status) !== 'resolved',
  ).length
  const openTicketCount = tickets.filter((t) => t.status !== 'resolved').length

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="border-b border-gray-200 px-6 py-3 flex flex-wrap items-center justify-between gap-3 bg-white">
        <div>
          <h2 className="text-sm font-semibold text-gray-900">
            Operations Queues
          </h2>
          <p className="text-xs text-gray-500 mt-0.5">
            Triage and resolve escalations, legal compliance flags, and internal operational tickets.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="text-gray-500">
            Role:{' '}
            <strong className="capitalize text-gray-900">
              {user?.role ?? 'operator'}
            </strong>
          </span>
          <button
            type="button"
            onClick={() => {
              queryClient.invalidateQueries({ queryKey: ['escalations'] })
              queryClient.invalidateQueries({ queryKey: ['legal-flags'] })
              queryClient.invalidateQueries({ queryKey: ['tickets'] })
            }}
            className="px-2.5 py-1 border border-gray-300 bg-white hover:bg-gray-50 text-gray-700"
          >
            Refresh
          </button>
        </div>
      </div>

      {/* Tabs & Filters */}
      <div className="border-b border-gray-200 px-6 py-2 bg-gray-50 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex border border-gray-300 bg-white">
          <button
            type="button"
            onClick={() => {
              setTab('escalations')
              setStatusFilter('')
              setActionError(null)
            }}
            className={`px-3 py-1.5 text-xs font-medium border-r border-gray-300 ${
              tab === 'escalations'
                ? 'bg-gray-900 text-white'
                : 'text-gray-700 hover:bg-gray-50'
            }`}
          >
            Escalations ({openEscCount} open)
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('legal_flags')
              setStatusFilter('')
              setActionError(null)
            }}
            className={`px-3 py-1.5 text-xs font-medium border-r border-gray-300 ${
              tab === 'legal_flags'
                ? 'bg-gray-900 text-white'
                : 'text-gray-700 hover:bg-gray-50'
            }`}
          >
            Legal Flags ({openLegalCount} open)
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('tickets')
              setStatusFilter('')
              setActionError(null)
            }}
            className={`px-3 py-1.5 text-xs font-medium ${
              tab === 'tickets'
                ? 'bg-gray-900 text-white'
                : 'text-gray-700 hover:bg-gray-50'
            }`}
          >
            Tickets ({openTicketCount} open)
          </button>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-2 py-1 text-xs border border-gray-300 bg-white text-gray-700 focus:outline-none"
          >
            <option value="">All statuses</option>
            <option value="open">Open</option>
            <option value={tab === 'legal_flags' ? 'under_review' : 'in_progress'}>
              {tab === 'legal_flags' ? 'Under review' : 'In progress'}
            </option>
            <option value="resolved">Resolved</option>
          </select>

          {tab === 'escalations' && (
            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="px-2 py-1 text-xs border border-gray-300 bg-white text-gray-700 focus:outline-none"
            >
              <option value="">All priorities</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          )}
        </div>
      </div>

      {actionError && (
        <div className="bg-red-50 border-b border-red-200 px-6 py-2 text-xs text-red-700 flex items-center justify-between">
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Table Content */}
      <div className="flex-1 overflow-y-auto bg-white">
        {tab === 'escalations' && (
          <>
            {escalationsQuery.isLoading ? (
              <p className="p-6 text-xs text-gray-400">Loading escalations...</p>
            ) : escalations.length === 0 ? (
              <p className="p-6 text-xs text-gray-400">No escalations match the current filters.</p>
            ) : (
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-gray-200 bg-gray-50 text-left text-gray-500">
                    <th className="px-6 py-2.5 font-medium">Priority</th>
                    <th className="px-3 py-2.5 font-medium">Queue</th>
                    <th className="px-3 py-2.5 font-medium">Brief / Reason</th>
                    <th className="px-3 py-2.5 font-medium">Status</th>
                    <th className="px-3 py-2.5 font-medium">Created</th>
                    <th className="px-6 py-2.5 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {escalations.map((e) => {
                    const id = String(e.id ?? e.escalation_id)
                    const prio = e.priority ?? e.level ?? 'medium'
                    const needsSupervisor =
                      (prio === 'critical' || prio === 'high') && !isSupervisor
                    return (
                      <tr
                        key={id}
                        className={prio === 'critical' ? 'bg-red-50/30' : 'hover:bg-gray-50'}
                      >
                        <td className="px-6 py-3 capitalize font-medium">
                          <span
                            className={
                              prio === 'critical'
                                ? 'text-red-700'
                                : prio === 'high'
                                ? 'text-amber-700'
                                : 'text-gray-600'
                            }
                          >
                            {prio}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-gray-700 whitespace-nowrap">
                          {(e.queue ?? '').replace(/_/g, ' ')}
                        </td>
                        <td className="px-3 py-3 max-w-md">
                          <p className="text-gray-900">{e.brief ?? e.reason}</p>
                          {e.resolution_notes && (
                            <p className="text-[11px] text-green-700 mt-0.5">
                              Resolution: {e.resolution_notes}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-3 capitalize">
                          <span
                            className={
                              e.status === 'resolved'
                                ? 'text-green-700 font-medium'
                                : e.status === 'in_progress'
                                ? 'text-amber-700'
                                : 'text-gray-700'
                            }
                          >
                            {e.status.replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-gray-400 whitespace-nowrap">
                          {formatDate(e.created_at)}
                        </td>
                        <td className="px-6 py-3 text-right whitespace-nowrap space-x-1.5">
                          {e.thread_id && (
                            <button
                              type="button"
                              onClick={() => navigate(`/threads/${e.thread_id}`)}
                              className="px-2 py-1 border border-gray-300 text-gray-700 hover:bg-gray-100"
                            >
                              Thread
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setAuditTarget({
                                type: 'escalation',
                                id,
                                label: `${prio} escalation`,
                              })
                            }
                            className="px-2 py-1 border border-gray-300 text-gray-700 hover:bg-gray-100"
                          >
                            Audit
                          </button>
                          {e.status === 'open' && (
                            <button
                              type="button"
                              onClick={() =>
                                escalationMutation.mutate({
                                  id,
                                  status: 'in_progress',
                                })
                              }
                              className="px-2 py-1 border border-gray-300 text-gray-700 hover:bg-gray-100"
                            >
                              Ack
                            </button>
                          )}
                          {e.status !== 'resolved' && (
                            <button
                              type="button"
                              disabled={needsSupervisor}
                              title={
                                needsSupervisor
                                  ? 'Supervisor role required to resolve High/Critical escalations'
                                  : 'Resolve escalation'
                              }
                              onClick={() =>
                                setResolveTarget({
                                  id,
                                  brief: e.brief ?? e.reason ?? '',
                                })
                              }
                              className="px-2 py-1 bg-gray-900 hover:bg-gray-800 text-white disabled:opacity-40"
                            >
                              Resolve
                            </button>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </>
        )}

        {tab === 'legal_flags' && (
          <>
            {legalFlagsQuery.isLoading ? (
              <p className="p-6 text-xs text-gray-400">Loading legal flags...</p>
            ) : legalFlags.length === 0 ? (
              <p className="p-6 text-xs text-gray-400">No legal flags match the current filters.</p>
            ) : (
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-gray-200 bg-gray-50 text-left text-gray-500">
                    <th className="px-6 py-2.5 font-medium">Issue Type</th>
                    <th className="px-3 py-2.5 font-medium">Summary</th>
                    <th className="px-3 py-2.5 font-medium">Status</th>
                    <th className="px-3 py-2.5 font-medium">Created</th>
                    <th className="px-6 py-2.5 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {legalFlags.map((f) => {
                    const id = String(f.id ?? f.legal_flag_id)
                    const st = f.legal_status ?? f.status ?? 'open'
                    return (
                      <tr key={id} className="hover:bg-gray-50">
                        <td className="px-6 py-3 uppercase font-mono font-medium text-red-700 whitespace-nowrap">
                          {f.issue_type ?? f.flag_type}
                        </td>
                        <td className="px-3 py-3 text-gray-800 max-w-lg">
                          {f.summary ?? f.description}
                        </td>
                        <td className="px-3 py-3 capitalize">
                          <span
                            className={
                              st === 'resolved'
                                ? 'text-green-700 font-medium'
                                : 'text-amber-700'
                            }
                          >
                            {st.replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-gray-400 whitespace-nowrap">
                          {formatDate(f.created_at)}
                        </td>
                        <td className="px-6 py-3 text-right whitespace-nowrap space-x-1.5">
                          {f.thread_id && (
                            <button
                              type="button"
                              onClick={() => navigate(`/threads/${f.thread_id}`)}
                              className="px-2 py-1 border border-gray-300 text-gray-700 hover:bg-gray-100"
                            >
                              Thread
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setAuditTarget({
                                type: 'legal_flag',
                                id,
                                label: `${f.issue_type ?? 'legal'} flag`,
                              })
                            }
                            className="px-2 py-1 border border-gray-300 text-gray-700 hover:bg-gray-100"
                          >
                            Audit
                          </button>
                          {st === 'open' && (
                            <button
                              type="button"
                              disabled={!isSupervisor}
                              title={
                                !isSupervisor
                                  ? 'Supervisor role required'
                                  : 'Mark under review'
                              }
                              onClick={() =>
                                legalFlagMutation.mutate({
                                  id,
                                  legalStatus: 'under_review',
                                })
                              }
                              className="px-2 py-1 border border-gray-300 text-gray-700 hover:bg-gray-100 disabled:opacity-40"
                            >
                              Review
                            </button>
                          )}
                          {st !== 'resolved' && (
                            <button
                              type="button"
                              disabled={!isSupervisor}
                              title={
                                !isSupervisor
                                  ? 'Supervisor role required to resolve legal flags'
                                  : 'Resolve legal flag'
                              }
                              onClick={() =>
                                legalFlagMutation.mutate({
                                  id,
                                  legalStatus: 'resolved',
                                })
                              }
                              className="px-2 py-1 bg-gray-900 hover:bg-gray-800 text-white disabled:opacity-40"
                            >
                              Resolve
                            </button>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </>
        )}

        {tab === 'tickets' && (
          <>
            {ticketsQuery.isLoading ? (
              <p className="p-6 text-xs text-gray-400">Loading tickets...</p>
            ) : tickets.length === 0 ? (
              <p className="p-6 text-xs text-gray-400">No tickets match the current filters.</p>
            ) : (
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-gray-200 bg-gray-50 text-left text-gray-500">
                    <th className="px-6 py-2.5 font-medium">Title &amp; Body</th>
                    <th className="px-3 py-2.5 font-medium">Assignee Queue</th>
                    <th className="px-3 py-2.5 font-medium">Status</th>
                    <th className="px-3 py-2.5 font-medium">Created</th>
                    <th className="px-6 py-2.5 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {tickets.map((t) => {
                    const id = String(t.id ?? t.ticket_id)
                    return (
                      <tr key={id} className="hover:bg-gray-50">
                        <td className="px-6 py-3 max-w-lg">
                          <p className="font-medium text-gray-900">{t.title}</p>
                          {(t.body ?? t.description) && (
                            <p className="text-gray-500 truncate max-w-md mt-0.5">
                              {t.body ?? t.description}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-3 text-gray-700 whitespace-nowrap">
                          {(t.assignee_queue ?? '').replace(/_/g, ' ')}
                        </td>
                        <td className="px-3 py-3 capitalize">
                          <span
                            className={
                              t.status === 'resolved'
                                ? 'text-green-700 font-medium'
                                : 'text-gray-700'
                            }
                          >
                            {t.status.replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-gray-400 whitespace-nowrap">
                          {formatDate(t.created_at)}
                        </td>
                        <td className="px-6 py-3 text-right whitespace-nowrap space-x-1.5">
                          {t.thread_id && (
                            <button
                              type="button"
                              onClick={() => navigate(`/threads/${t.thread_id}`)}
                              className="px-2 py-1 border border-gray-300 text-gray-700 hover:bg-gray-100"
                            >
                              Thread
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setAuditTarget({
                                type: 'ticket',
                                id,
                                label: t.title,
                              })
                            }
                            className="px-2 py-1 border border-gray-300 text-gray-700 hover:bg-gray-100"
                          >
                            Audit
                          </button>
                          {t.status === 'open' && (
                            <button
                              type="button"
                              onClick={() =>
                                ticketMutation.mutate({
                                  id,
                                  status: 'in_progress',
                                })
                              }
                              className="px-2 py-1 border border-gray-300 text-gray-700 hover:bg-gray-100"
                            >
                              Start
                            </button>
                          )}
                          {t.status !== 'resolved' && (
                            <button
                              type="button"
                              onClick={() =>
                                ticketMutation.mutate({
                                  id,
                                  status: 'resolved',
                                })
                              }
                              className="px-2 py-1 bg-gray-900 hover:bg-gray-800 text-white"
                            >
                              Resolve
                            </button>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </>
        )}
      </div>

      {/* Escalation Resolution Modal */}
      {resolveTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white border border-gray-300 w-full max-w-md p-4 space-y-3">
            <h3 className="text-sm font-semibold text-gray-900">
              Resolve Escalation
            </h3>
            <p className="text-xs text-gray-600">{resolveTarget.brief}</p>
            <textarea
              rows={4}
              value={resolutionNotes}
              onChange={(e) => setResolutionNotes(e.target.value)}
              placeholder="Enter resolution notes (recorded in immutable audit log)..."
              className="w-full text-xs border border-gray-300 p-2 focus:outline-none focus:border-gray-600"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setResolveTarget(null)
                  setResolutionNotes('')
                }}
                className="px-3 py-1.5 text-xs border border-gray-300 text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={escalationMutation.isPending}
                onClick={() =>
                  escalationMutation.mutate({
                    id: resolveTarget.id,
                    status: 'resolved',
                    notes: resolutionNotes.trim() || undefined,
                  })
                }
                className="px-3 py-1.5 text-xs font-medium bg-gray-900 hover:bg-gray-800 text-white"
              >
                {escalationMutation.isPending ? 'Saving...' : 'Confirm Resolve'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Audit Log Modal */}
      {auditTarget && (
        <AuditLogModal
          entityType={auditTarget.type}
          entityId={auditTarget.id}
          label={auditTarget.label}
          onClose={() => setAuditTarget(null)}
        />
      )}
    </div>
  )
}
