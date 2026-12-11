import { useState } from 'react'
import { ChevronDown, ChevronUp, Database, Layers } from 'lucide-react'

export default function RagInspectorDrawer({ debugRag }) {
  const [isOpen, setIsOpen] = useState(false)

  if (!debugRag) return null

  const chunks = debugRag.retrievedChunks || []

  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        className="flex w-full items-center justify-between px-5 py-4 text-left transition hover:bg-slate-50/70"
      >
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
            <Database className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Inspect RAG Retrieval (Chunks &amp; Cosine Scores)
            </h3>
            <p className="text-xs text-slate-500">
              Top {chunks.length} of {debugRag.totalChunks ?? chunks.length} resume chunks
              selected via vector similarity
            </p>
          </div>
        </div>
        {isOpen ? (
          <ChevronUp className="h-5 w-5 text-slate-400" />
        ) : (
          <ChevronDown className="h-5 w-5 text-slate-400" />
        )}
      </button>

      {isOpen && (
        <div className="space-y-3 border-t border-slate-100 bg-slate-50/60 p-5">
          {chunks.length === 0 ? (
            <p className="text-xs text-slate-500">No chunks were retrieved.</p>
          ) : (
            chunks.map((chunk) => {
              const scorePct = Math.max(0, Math.min(100, Math.round(chunk.score * 100)))
              return (
                <div
                  key={chunk.index}
                  className="rounded-xl border border-slate-200 bg-white p-4"
                >
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                      <Layers className="h-3.5 w-3.5 text-indigo-600" />
                      Chunk #{chunk.index}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 font-mono text-xs font-medium text-indigo-700">
                        cosine: {Number(chunk.score).toFixed(4)}
                      </span>
                      <span className="text-xs text-slate-400">({scorePct}% match)</span>
                    </div>
                  </div>
                  <p className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-slate-600">
                    {chunk.text}
                  </p>
                </div>
              )
            })
          )}
        </div>
      )}
    </div>
  )
}
