import { useEffect, useState } from 'react'
import {
  X,
  History,
  Trash2,
  ArrowUpRight,
  Loader2,
  RefreshCw,
  LogIn,
  FileText,
  Clock,
} from 'lucide-react'

function scoreBadgeStyle(score) {
  if (score >= 75) return 'bg-emerald-100 text-emerald-800 border-emerald-200'
  if (score >= 50) return 'bg-amber-100 text-amber-800 border-amber-200'
  return 'bg-red-100 text-red-800 border-red-200'
}

function formatDate(isoString) {
  if (!isoString) return ''
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(isoString))
  } catch {
    return isoString
  }
}

export default function HistoryDrawer({
  isOpen,
  onClose,
  user,
  items,
  isLoading,
  deletingId,
  isClearingAll,
  activeHistoryId,
  autoSave,
  onToggleAutoSave,
  onRefresh,
  onSelectItem,
  onDeleteItem,
  onClearAll,
  onOpenAuth,
  error,
}) {
  const [confirmClearAll, setConfirmClearAll] = useState(false)

  useEffect(() => {
    if (!isOpen) setConfirmClearAll(false)
  }, [isOpen])
  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  if (!isOpen) return null

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-slate-900/40 backdrop-blur-xs"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Past Screening History"
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <History className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Past Screening History
              </h2>
              <p className="text-xs text-slate-500">
                {user ? `Signed in as @${user.username}` : 'Account required to sync history'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close history drawer"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        {!user ? (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
              <LogIn className="h-6 w-6" />
            </div>
            <h3 className="text-sm font-semibold text-slate-900">
              Sign in to save &amp; manage history
            </h3>
            <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-slate-500">
              Create a free account or sign in to save candidate screening reports, revisit
              evidence mappings, and delete old runs anytime.
            </p>
            <button
              type="button"
              onClick={() => {
                onClose()
                onOpenAuth()
              }}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-indigo-700"
            >
              <LogIn className="h-3.5 w-3.5" />
              Sign In / Create Account
            </button>
          </div>
        ) : (
          <>
            {/* Controls Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-5 py-3">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={autoSave}
                  onChange={(e) => onToggleAutoSave(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                Auto-save screening history
              </label>

              <div className="flex items-center gap-1.5">
                {items.length > 0 && (
                  <button
                    type="button"
                    disabled={isClearingAll}
                    onClick={() => {
                      if (!confirmClearAll) {
                        setConfirmClearAll(true)
                        return
                      }
                      setConfirmClearAll(false)
                      onClearAll()
                    }}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition disabled:opacity-50 ${
                      confirmClearAll
                        ? 'border-red-300 bg-red-600 text-white hover:bg-red-700'
                        : 'border-red-200 bg-white text-red-600 hover:bg-red-50'
                    }`}
                  >
                    {isClearingAll ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Trash2 className="h-3 w-3" />
                    )}
                    {confirmClearAll ? 'Confirm Clear?' : 'Clear All'}
                  </button>
                )}

                <button
                  type="button"
                  onClick={onRefresh}
                  disabled={isLoading}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3 w-3 ${isLoading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>
            </div>

            {error && (
              <div className="mx-5 mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                {error}
              </div>
            )}

            {/* Saved Items List */}
            <div className="flex-1 space-y-3 overflow-y-auto p-5">
              {isLoading && items.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-slate-400">
                  <Loader2 className="mb-2 h-6 w-6 animate-spin" />
                  <p className="text-xs">Loading saved screenings...</p>
                </div>
              ) : items.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 p-6 text-center">
                  <p className="text-sm font-medium text-slate-700">
                    No saved screenings yet
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Run a candidate evaluation and click{' '}
                    <span className="font-semibold text-indigo-600">Save to History</span>{' '}
                    to store it here.
                  </p>
                </div>
              ) : (
                items.map((item) => {
                  const isActive = activeHistoryId === item.id
                  const isDeleting = deletingId === item.id
                  return (
                    <div
                      key={item.id}
                      className={`rounded-xl border p-4 transition ${
                        isActive
                          ? 'border-indigo-300 bg-indigo-50/40'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="line-clamp-2 text-xs font-semibold text-slate-900">
                          {item.title}
                        </h3>
                        <span
                          className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-bold ${scoreBadgeStyle(
                            item.fitScore,
                          )}`}
                        >
                          {item.fitScore}/100
                        </span>
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                        {item.resumeSource && (
                          <span className="inline-flex items-center gap-1">
                            <FileText className="h-3 w-3" />
                            {item.resumeSource}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {formatDate(item.createdAt)}
                        </span>
                      </div>

                      {item.summary && (
                        <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-600">
                          {item.summary}
                        </p>
                      )}

                      <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                        <button
                          type="button"
                          onClick={() => onSelectItem(item)}
                          disabled={isDeleting}
                          className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50"
                        >
                          <ArrowUpRight className="h-3.5 w-3.5" />
                          Load Report
                        </button>

                        <button
                          type="button"
                          onClick={() => onDeleteItem(item.id)}
                          disabled={isDeleting}
                          aria-label={`Delete ${item.title}`}
                          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-red-600 transition hover:bg-red-50 disabled:opacity-50"
                        >
                          {isDeleting ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                          Delete
                        </button>
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          </>
        )}
      </aside>
    </div>
  )
}
