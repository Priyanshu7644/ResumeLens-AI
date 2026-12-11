import {
  CheckCircle2,
  AlertTriangle,
  Quote,
  MessageSquareText,
  Sparkles,
  FileSearch,
  ShieldCheck,
  Bookmark,
  BookmarkCheck,
  Loader2,
  LogIn,
} from 'lucide-react'
import RagInspectorDrawer from './RagInspectorDrawer'

function getScoreTheme(score) {
  if (score >= 75) {
    return {
      ringStroke: 'stroke-emerald-500',
      badgeBg: 'bg-emerald-50 border-emerald-200',
      textColor: 'text-emerald-700',
      label: 'Strong Fit',
      pillClass: 'bg-emerald-100 text-emerald-800',
    }
  }
  if (score >= 50) {
    return {
      ringStroke: 'stroke-amber-500',
      badgeBg: 'bg-amber-50 border-amber-200',
      textColor: 'text-amber-700',
      label: 'Moderate Fit',
      pillClass: 'bg-amber-100 text-amber-800',
    }
  }
  return {
    ringStroke: 'stroke-red-500',
    badgeBg: 'bg-red-50 border-red-200',
    textColor: 'text-red-700',
    label: 'Low Fit',
    pillClass: 'bg-red-100 text-red-800',
  }
}

export default function ResultsDashboard({
  result,
  isAnalyzing,
  loadingStage,
  user,
  savedHistoryId,
  isSavingHistory,
  saveHistoryError,
  onSaveHistory,
  onOpenAuthModal,
}) {
  if (isAnalyzing) {
    return (
      <section className="flex min-h-[540px] flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
          <FileSearch className="h-7 w-7 animate-pulse" />
        </div>
        <h3 className="text-base font-semibold text-slate-900">{loadingStage}</h3>
        <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-slate-500">
          Running in-memory chunking, Gemini embeddings, cosine similarity retrieval, and
          grounded evaluation.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2 text-xs">
          {[
            'Extracting PDF...',
            'Embedding & Retrieving Chunks...',
            'Generating Grounded Report...',
          ].map((step) => {
            const active = loadingStage === step
            return (
              <span
                key={step}
                className={`rounded-full border px-3 py-1 transition ${
                  active
                    ? 'border-indigo-300 bg-indigo-50 font-medium text-indigo-700'
                    : 'border-slate-200 bg-slate-50 text-slate-400'
                }`}
              >
                {step.replace('...', '')}
              </span>
            )
          })}
        </div>
      </section>
    )
  }

  if (!result) {
    return (
      <section className="flex min-h-[540px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white/80 p-8 text-center">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
          <Sparkles className="h-7 w-7" />
        </div>
        <h3 className="text-base font-semibold text-slate-900">
          Ready for Grounded Candidate Screening
        </h3>
        <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-500">
          Upload a candidate PDF or paste resume text alongside a Job Description.
          ResumeLens AI retrieves the most relevant resume chunks via vector similarity and
          produces an evidence-backed fit report.
        </p>
        <div className="mt-6 grid w-full max-w-md grid-cols-2 gap-3 text-left text-xs text-slate-600">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="font-semibold text-slate-800">1. Chunk &amp; Embed</p>
            <p className="mt-0.5 text-slate-500">
              Overlapping 500-char chunks embedded in memory.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="font-semibold text-slate-800">2. Grounded Report</p>
            <p className="mt-0.5 text-slate-500">
              Only retrieved chunks reach the LLM at temp 0.1.
            </p>
          </div>
        </div>
      </section>
    )
  }

  const fitScore = Math.max(0, Math.min(100, Number(result.fitScore) || 0))
  const theme = getScoreTheme(fitScore)
  const radius = 42
  const circumference = 2 * Math.PI * radius
  const strokeDashoffset = circumference - (fitScore / 100) * circumference

  const matchedSkills = result.matchedSkills || []
  const missingSkills = result.missingSkills || []
  const evidenceQuotes = result.evidenceQuotes || []
  const interviewQuestions = result.interviewQuestions || []

  return (
    <div className="flex flex-col gap-5">
      {/* Fit Score + Summary Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col items-start gap-6 sm:flex-row sm:items-center">
          {/* Circular Fit Score Ring */}
          <div className="relative flex h-28 w-28 shrink-0 items-center justify-center">
            <svg className="h-28 w-28 -rotate-90" viewBox="0 0 100 100">
              <circle
                cx="50"
                cy="50"
                r={radius}
                fill="none"
                strokeWidth="9"
                className="stroke-slate-100"
              />
              <circle
                cx="50"
                cy="50"
                r={radius}
                fill="none"
                strokeWidth="9"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className={`${theme.ringStroke} transition-all duration-700`}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className={`text-2xl font-bold ${theme.textColor}`}>{fitScore}</span>
              <span className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                / 100
              </span>
            </div>
          </div>

          <div className="flex-1 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${theme.pillClass}`}
                >
                  {theme.label}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                  <ShieldCheck className="h-3.5 w-3.5 text-indigo-600" />
                  Grounded in Retrieved Excerpts
                </span>
              </div>

              {user ? (
                <button
                  type="button"
                  onClick={onSaveHistory}
                  disabled={Boolean(savedHistoryId) || isSavingHistory}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                    savedHistoryId
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 disabled:opacity-60'
                  }`}
                >
                  {isSavingHistory ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Saving...
                    </>
                  ) : savedHistoryId ? (
                    <>
                      <BookmarkCheck className="h-3.5 w-3.5" />
                      Saved to History
                    </>
                  ) : (
                    <>
                      <Bookmark className="h-3.5 w-3.5" />
                      Save to History
                    </>
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenAuthModal}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
                >
                  <LogIn className="h-3.5 w-3.5 text-indigo-600" />
                  Sign in to Save
                </button>
              )}
            </div>
            <h2 className="text-base font-semibold text-slate-900">
              Candidate Fit Assessment
            </h2>
            <p className="text-sm leading-relaxed text-slate-600">{result.summary}</p>
            {saveHistoryError && (
              <p className="text-xs text-red-600">{saveHistoryError}</p>
            )}
          </div>
        </div>
      </section>

      {/* Matched & Missing Skills */}
      <section className="grid gap-5 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              Matched Skills ({matchedSkills.length})
            </h3>
          </div>
          {matchedSkills.length === 0 ? (
            <p className="text-xs text-slate-500">No direct skill matches identified.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {matchedSkills.map((skill, idx) => (
                <span
                  key={`${skill}-${idx}`}
                  className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800"
                >
                  {skill}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              Missing / Gap Skills ({missingSkills.length})
            </h3>
          </div>
          {missingSkills.length === 0 ? (
            <p className="text-xs text-slate-500">
              No major skill gaps detected from retrieved chunks.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {missingSkills.map((skill, idx) => (
                <span
                  key={`${skill}-${idx}`}
                  className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800"
                >
                  {skill}
                </span>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Grounded Evidence Mapping */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center gap-2">
          <Quote className="h-4 w-4 text-indigo-600" />
          <h3 className="text-sm font-semibold text-slate-900">
            Grounded Evidence Mapping
          </h3>
        </div>
        {evidenceQuotes.length === 0 ? (
          <p className="text-xs text-slate-500">
            No verbatim evidence quotes returned for this evaluation.
          </p>
        ) : (
          <div className="space-y-3">
            {evidenceQuotes.map((item, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-4"
              >
                <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
                  JD Requirement
                </p>
                <p className="mt-1 text-sm font-medium text-slate-900">
                  {item.requirement}
                </p>
                <div className="mt-3 border-l-2 border-indigo-400 bg-white px-3 py-2 text-xs leading-relaxed text-slate-700">
                  <span className="font-semibold text-slate-500">Resume Evidence: </span>
                  “{item.resumeEvidence}”
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Tailored Interview Questions */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center gap-2">
          <MessageSquareText className="h-4 w-4 text-indigo-600" />
          <h3 className="text-sm font-semibold text-slate-900">
            Tailored Interview Questions
          </h3>
        </div>
        {interviewQuestions.length === 0 ? (
          <p className="text-xs text-slate-500">No interview questions generated.</p>
        ) : (
          <div className="space-y-3">
            {interviewQuestions.map((item, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-slate-200 bg-white p-4 transition hover:border-indigo-200"
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-400">
                    Question {idx + 1}
                  </span>
                  <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
                    {item.focusArea}
                  </span>
                </div>
                <p className="text-sm leading-relaxed text-slate-800">{item.question}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Collapsible RAG Retrieval Inspector */}
      <RagInspectorDrawer debugRag={result.debugRag} />
    </div>
  )
}
