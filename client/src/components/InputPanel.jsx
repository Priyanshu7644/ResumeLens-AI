import { useRef, useState } from 'react'
import {
  FileText,
  Upload,
  Sparkles,
  Loader2,
  X,
  ClipboardPaste,
  Briefcase,
  CheckCircle2,
  RotateCcw,
} from 'lucide-react'

export default function InputPanel({
  inputMode,
  setInputMode,
  resumeFile,
  onFileSelect,
  onClearFile,
  resumeText,
  setResumeText,
  jobDescription,
  setJobDescription,
  onLoadSample,
  onReset,
  canReset,
  onAnalyze,
  isAnalyzing,
  loadingStage,
  error,
}) {
  const fileInputRef = useRef(null)
  const [isDragging, setIsDragging] = useState(false)

  const handleDragOver = (e) => {
    e.preventDefault()
    e.stopPropagation()
    if (!isAnalyzing) setIsDragging(true)
  }

  const handleDragLeave = (e) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(false)
  }

  const handleDrop = (e) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(false)
    if (isAnalyzing) return

    const droppedFile = e.dataTransfer.files?.[0]
    if (droppedFile) {
      onFileSelect(droppedFile)
    }
  }

  const handleFileChange = (e) => {
    const selectedFile = e.target.files?.[0]
    if (selectedFile) {
      onFileSelect(selectedFile)
    }
    e.target.value = ''
  }

  const hasResume =
    inputMode === 'pdf' ? Boolean(resumeFile) : resumeText.trim().length > 0
  const canSubmit = hasResume && jobDescription.trim().length > 0 && !isAnalyzing

  const formatBytes = (bytes) => {
    if (!bytes) return '0 B'
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
  }

  return (
    <section className="flex flex-col gap-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Candidate &amp; Role Inputs
          </h2>
          <p className="text-xs text-slate-500">
            Upload a resume PDF or paste text, then provide the target Job Description.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onLoadSample}
            disabled={isAnalyzing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700 transition hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Load Sample JD &amp; Resume
          </button>
          <button
            type="button"
            onClick={onReset}
            disabled={isAnalyzing || !canReset}
            title="Clear inputs and current screening results"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
        </div>
      </div>

      {/* Resume Input Mode Toggle */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-1.5 text-sm font-medium text-slate-800">
            <FileText className="h-4 w-4 text-indigo-600" />
            Candidate Resume
          </label>
          <button
            type="button"
            disabled={isAnalyzing}
            onClick={() => setInputMode(inputMode === 'pdf' ? 'text' : 'pdf')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-800 disabled:opacity-50"
          >
            {inputMode === 'pdf' ? (
              <>
                <ClipboardPaste className="h-3.5 w-3.5" />
                Or paste resume text
              </>
            ) : (
              <>
                <Upload className="h-3.5 w-3.5" />
                Upload PDF instead
              </>
            )}
          </button>
        </div>

        {inputMode === 'pdf' ? (
          <div>
            {!resumeFile ? (
              <div
                role="button"
                tabIndex={0}
                onClick={() => !isAnalyzing && fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if ((e.key === 'Enter' || e.key === ' ') && !isAnalyzing) {
                    e.preventDefault()
                    fileInputRef.current?.click()
                  }
                }}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-8 text-center transition ${
                  isDragging
                    ? 'border-indigo-500 bg-indigo-50/70'
                    : 'border-slate-300 bg-slate-50/60 hover:border-indigo-400 hover:bg-slate-50'
                }`}
              >
                <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-indigo-100 text-indigo-600">
                  <Upload className="h-5 w-5" />
                </div>
                <p className="text-sm font-medium text-slate-700">
                  Drop candidate PDF here, or{' '}
                  <span className="text-indigo-600 underline decoration-indigo-300 underline-offset-2">
                    browse files
                  </span>
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Text-searchable PDF up to 10 MB
                </p>
              </div>
            ) : (
              <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
                    <CheckCircle2 className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900">
                      {resumeFile.name}
                    </p>
                    <p className="text-xs text-slate-500">
                      PDF ready · {formatBytes(resumeFile.size)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onClearFile}
                  disabled={isAnalyzing}
                  aria-label="Remove selected PDF"
                  className="rounded-lg p-1.5 text-slate-500 transition hover:bg-emerald-100 hover:text-slate-800 disabled:opacity-50"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,application/pdf"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>
        ) : (
          <div className="space-y-1.5">
            <textarea
              value={resumeText}
              onChange={(e) => setResumeText(e.target.value)}
              disabled={isAnalyzing}
              rows={8}
              placeholder="Paste the candidate's full resume text here..."
              className="w-full resize-y rounded-xl border border-slate-300 bg-slate-50/50 px-3.5 py-2.5 text-sm leading-relaxed text-slate-800 placeholder-slate-400 transition focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60"
            />
            <div className="flex justify-end text-xs text-slate-400">
              {resumeText.length.toLocaleString()} characters
            </div>
          </div>
        )}
      </div>

      {/* Job Description */}
      <div className="space-y-2">
        <label
          htmlFor="job-description"
          className="flex items-center gap-1.5 text-sm font-medium text-slate-800"
        >
          <Briefcase className="h-4 w-4 text-indigo-600" />
          Target Job Description
        </label>
        <textarea
          id="job-description"
          value={jobDescription}
          onChange={(e) => setJobDescription(e.target.value)}
          disabled={isAnalyzing}
          rows={9}
          placeholder="Paste the role requirements, responsibilities, and desired qualifications..."
          className="w-full resize-y rounded-xl border border-slate-300 bg-slate-50/50 px-3.5 py-2.5 text-sm leading-relaxed text-slate-800 placeholder-slate-400 transition focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60"
        />
        <div className="flex justify-end text-xs text-slate-400">
          {jobDescription.length.toLocaleString()} characters
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <p className="font-medium">Analysis failed</p>
          <p className="mt-0.5 text-xs text-red-600">{error}</p>
        </div>
      )}

      <button
        type="button"
        onClick={onAnalyze}
        disabled={!canSubmit}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
      >
        {isAnalyzing ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>{loadingStage}</span>
          </>
        ) : (
          <span>Analyze Candidate Fit</span>
        )}
      </button>
    </section>
  )
}
