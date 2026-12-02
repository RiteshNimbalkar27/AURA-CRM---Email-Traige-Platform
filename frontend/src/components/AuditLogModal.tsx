import { useQuery } from '@tanstack/react-query'
import { getAuditLog } from '../api/client'
import type { AuditEntityType } from '../api/client'

interface AuditLogModalProps {
  entityType: AuditEntityType
  entityId: string
  label?: string
  onClose: () => void
}

function formatDate(dateStr: string) {
  return new Date(dateStr).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

export default function AuditLogModal({
  entityType,
  entityId,
  label,
  onClose,
}: AuditLogModalProps) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['audit-log', entityType, entityId],
    queryFn: () => getAuditLog(entityType, entityId),
  })

  const entries = data?.entries ?? []

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="bg-white border border-gray-300 w-full max-w-2xl max-h-[85vh] flex flex-col">
        <div className="px-4 py-3 border-b border-gray-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-gray-900">
              Immutable Audit Trail
            </h3>
            <p className="text-xs text-gray-500 font-mono mt-0.5">
              {entityType.replace(/_/g, ' ')} &middot; {label ?? entityId}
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

        <div className="p-4 overflow-y-auto flex-1">
          {isLoading ? (
            <div className="flex items-center justify-center py-10">
              <div className="w-5 h-5 border-2 border-gray-300 border-t-gray-700 rounded-full animate-spin" />
            </div>
          ) : isError ? (
            <p className="text-xs text-red-600">
              Failed to load audit log entries.
            </p>
          ) : entries.length === 0 ? (
            <p className="text-xs text-gray-500 py-6 text-center">
              No immutable audit entries recorded for this record yet.
            </p>
          ) : (
            <ol className="space-y-3 border-l border-gray-200 ml-2 pl-4">
              {entries.map((entry) => (
                <li key={entry.audit_id} className="relative text-xs">
                  <span className="absolute -left-[21px] top-1 w-2.5 h-2.5 bg-gray-800 border-2 border-white rounded-full" />
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-mono font-semibold text-gray-900">
                      {entry.action}
                    </span>
                    <span className="text-[11px] text-gray-400">
                      {formatDate(entry.created_at)}
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-500 mt-0.5">
                    Actor: <span className="font-mono">{entry.actor_email}</span>
                  </p>
                  {entry.change_metadata && (
                    <pre className="mt-1.5 text-[11px] font-mono bg-gray-50 border border-gray-200 p-2 whitespace-pre-wrap text-gray-700">
                      {JSON.stringify(entry.change_metadata, null, 2)}
                    </pre>
                  )}
                </li>
              ))}
            </ol>
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-gray-200 bg-gray-50 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs border border-gray-300 bg-white hover:bg-gray-100 text-gray-700"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
