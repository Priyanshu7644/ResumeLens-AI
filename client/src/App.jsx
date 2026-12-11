import { useCallback, useEffect, useRef, useState } from 'react'
import { ScanSearch, Cpu, History, LogIn, LogOut, UserCheck } from 'lucide-react'
import InputPanel from './components/InputPanel'
import ResultsDashboard from './components/ResultsDashboard'
import AuthModal from './components/AuthModal'
import HistoryDrawer from './components/HistoryDrawer'
import { SAMPLE_JOB_DESCRIPTION, SAMPLE_RESUME_TEXT } from './data/sampleData'

const rawApiBaseUrl = (import.meta.env.VITE_API_BASE_URL || '').trim()
const API_BASE_URL = (
  rawApiBaseUrl || (import.meta.env.PROD ? '' : 'http://127.0.0.1:8000')
).replace(/\/$/, '')

const TOKEN_STORAGE_KEY = 'resumelens_auth_token'
const AUTOSAVE_STORAGE_KEY = 'resumelens_autosave_history'

export default function App() {
  const [inputMode, setInputMode] = useState('pdf')
  const [resumeFile, setResumeFile] = useState(null)
  const [resumeText, setResumeText] = useState('')
  const [jobDescription, setJobDescription] = useState('')
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [loadingStage, setLoadingStage] = useState('Extracting PDF...')
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')

  // Auth & History state
  const [authToken, setAuthToken] = useState(() =>
    localStorage.getItem(TOKEN_STORAGE_KEY) || '',
  )
  const [user, setUser] = useState(null)
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false)
  const [isHistoryOpen, setIsHistoryOpen] = useState(false)
  const [historyItems, setHistoryItems] = useState([])
  const [isLoadingHistory, setIsLoadingHistory] = useState(false)
  const [isSavingHistory, setIsSavingHistory] = useState(false)
  const [deletingHistoryId, setDeletingHistoryId] = useState(null)
  const [isClearingHistory, setIsClearingHistory] = useState(false)
  const [savedHistoryId, setSavedHistoryId] = useState(null)
  const [historyError, setHistoryError] = useState('')
  const [saveHistoryError, setSaveHistoryError] = useState('')
  const [autoSave, setAutoSave] = useState(
    () => localStorage.getItem(AUTOSAVE_STORAGE_KEY) !== 'false',
  )

  const timersRef = useRef([])

  const clearStageTimers = () => {
    timersRef.current.forEach((id) => clearTimeout(id))
    timersRef.current = []
  }

  useEffect(() => {
    return () => clearStageTimers()
  }, [])

  const fetchHistory = useCallback(async (tokenToUse) => {
    if (!tokenToUse) return
    setIsLoadingHistory(true)
    setHistoryError('')
    try {
      const response = await fetch(`${API_BASE_URL}/api/history/`, {
        headers: { Authorization: `Token ${tokenToUse}` },
      })
      const data = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(data?.error || 'Failed to load screening history.')
      }
      setHistoryItems(data.items || [])
    } catch (err) {
      setHistoryError(err?.message || 'Unable to load screening history.')
    } finally {
      setIsLoadingHistory(false)
    }
  }, [])

  // Restore session on initial mount when a token exists in localStorage
  useEffect(() => {
    if (!authToken) {
      setUser(null)
      setHistoryItems([])
      return
    }

    let cancelled = false
    const verifyToken = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/api/auth/me/`, {
          headers: { Authorization: `Token ${authToken}` },
        })
        if (!response.ok) {
          throw new Error('Session expired')
        }
        const data = await response.json()
        if (!cancelled) {
          setUser(data.user)
          fetchHistory(authToken)
        }
      } catch {
        if (!cancelled) {
          localStorage.removeItem(TOKEN_STORAGE_KEY)
          setAuthToken('')
          setUser(null)
          setHistoryItems([])
        }
      }
    }

    verifyToken()
    return () => {
      cancelled = true
    }
  }, [authToken, fetchHistory])

  const handleAuthSuccess = ({ token, user: authenticatedUser }) => {
    localStorage.setItem(TOKEN_STORAGE_KEY, token)
    setAuthToken(token)
    setUser(authenticatedUser)
    setSaveHistoryError('')
    fetchHistory(token)
  }

  const handleLogout = async () => {
    const tokenToRevoke = authToken
    localStorage.removeItem(TOKEN_STORAGE_KEY)
    setAuthToken('')
    setUser(null)
    setHistoryItems([])
    setSavedHistoryId(null)
    setHistoryError('')
    setSaveHistoryError('')

    if (tokenToRevoke) {
      fetch(`${API_BASE_URL}/api/auth/logout/`, {
        method: 'POST',
        headers: { Authorization: `Token ${tokenToRevoke}` },
      }).catch(() => {})
    }
  }

  const handleToggleAutoSave = (enabled) => {
    setAutoSave(enabled)
    localStorage.setItem(AUTOSAVE_STORAGE_KEY, String(enabled))
  }

  const saveScreeningToHistory = useCallback(
    async ({ analysisData, jdText, resumeSourceLabel, resumeContent, tokenOverride }) => {
      const activeToken = tokenOverride || authToken
      if (!activeToken || !analysisData) return null

      setIsSavingHistory(true)
      setSaveHistoryError('')
      try {
        const response = await fetch(`${API_BASE_URL}/api/history/`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Token ${activeToken}`,
          },
          body: JSON.stringify({
            resumeSource: resumeSourceLabel,
            resumeText: resumeContent,
            jobDescription: jdText,
            result: analysisData,
          }),
        })
        const data = await response.json().catch(() => null)
        if (!response.ok) {
          throw new Error(data?.error || 'Failed to save screening to history.')
        }
        const savedItem = data.item
        setHistoryItems((prev) => [savedItem, ...prev])
        setSavedHistoryId(savedItem.id)
        return savedItem
      } catch (err) {
        setSaveHistoryError(err?.message || 'Could not save to history.')
        return null
      } finally {
        setIsSavingHistory(false)
      }
    },
    [authToken],
  )

  const handleSaveCurrentResult = () => {
    if (!result) return
    const resumeSourceLabel =
      result.resumeSource || (resumeFile ? resumeFile.name : 'Pasted Resume')
    const resumeContent =
      result.extractedResumeText || resumeText.trim()

    saveScreeningToHistory({
      analysisData: result,
      jdText: jobDescription.trim(),
      resumeSourceLabel,
      resumeContent,
    })
  }

  const handleDeleteHistoryItem = async (itemId) => {
    if (!authToken) return
    setDeletingHistoryId(itemId)
    setHistoryError('')
    try {
      const response = await fetch(`${API_BASE_URL}/api/history/${itemId}/`, {
        method: 'DELETE',
        headers: { Authorization: `Token ${authToken}` },
      })
      const data = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(data?.error || 'Failed to delete history entry.')
      }
      setHistoryItems((prev) => prev.filter((item) => item.id !== itemId))
      if (savedHistoryId === itemId) {
        setSavedHistoryId(null)
      }
    } catch (err) {
      setHistoryError(err?.message || 'Unable to delete history entry.')
    } finally {
      setDeletingHistoryId(null)
    }
  }

  const handleClearAllHistory = async () => {
    if (!authToken) return
    setIsClearingHistory(true)
    setHistoryError('')
    try {
      const response = await fetch(`${API_BASE_URL}/api/history/`, {
        method: 'DELETE',
        headers: { Authorization: `Token ${authToken}` },
      })
      const data = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(data?.error || 'Failed to clear screening history.')
      }
      setHistoryItems([])
      setSavedHistoryId(null)
    } catch (err) {
      setHistoryError(err?.message || 'Unable to clear screening history.')
    } finally {
      setIsClearingHistory(false)
    }
  }

  const handleSelectHistoryItem = (item) => {
    setError('')
    setSaveHistoryError('')
    setResumeFile(null)
    setJobDescription(item.jobDescription || '')
    if (item.resumeText) {
      setInputMode('text')
      setResumeText(item.resumeText)
    } else {
      setInputMode('pdf')
      setResumeText('')
    }
    setResult(item.result)
    setSavedHistoryId(item.id)
    setIsHistoryOpen(false)
  }

  const handleFileSelect = (file) => {
    setError('')
    const isPdf =
      file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
    if (!isPdf) {
      setError('Please upload a valid PDF file (.pdf).')
      return
    }
    setResumeFile(file)
    setInputMode('pdf')
  }

  const handleClearFile = () => {
    setResumeFile(null)
  }

  const handleLoadSample = () => {
    setError('')
    setSaveHistoryError('')
    setSavedHistoryId(null)
    setResumeFile(null)
    setInputMode('text')
    setResumeText(SAMPLE_RESUME_TEXT)
    setJobDescription(SAMPLE_JOB_DESCRIPTION)
  }

  const handleReset = () => {
    if (isAnalyzing) return
    setInputMode('pdf')
    setResumeFile(null)
    setResumeText('')
    setJobDescription('')
    setResult(null)
    setError('')
    setSavedHistoryId(null)
    setSaveHistoryError('')
  }

  const handleAnalyze = async () => {
    setError('')
    setSaveHistoryError('')
    setSavedHistoryId(null)
    setIsAnalyzing(true)
    clearStageTimers()

    if (inputMode === 'pdf') {
      setLoadingStage('Extracting PDF...')
      timersRef.current.push(
        setTimeout(() => setLoadingStage('Embedding & Retrieving Chunks...'), 750),
        setTimeout(() => setLoadingStage('Generating Grounded Report...'), 2100),
      )
    } else {
      setLoadingStage('Embedding & Retrieving Chunks...')
      timersRef.current.push(
        setTimeout(() => setLoadingStage('Generating Grounded Report...'), 1400),
      )
    }

    const currentJd = jobDescription.trim()
    const currentFile = inputMode === 'pdf' ? resumeFile : null
    const currentResumeText = resumeText.trim()

    try {
      const formData = new FormData()
      formData.append('jobDescription', currentJd)
      formData.append('autoSave', String(autoSave))

      if (currentFile) {
        formData.append('resumeFile', currentFile)
      } else {
        formData.append('resumeText', currentResumeText)
      }

      const response = await fetch(`${API_BASE_URL}/api/analyze/`, {
        method: 'POST',
        headers: authToken ? { Authorization: `Token ${authToken}` } : undefined,
        body: formData,
      })

      const data = await response.json().catch(() => null)

      if (!response.ok) {
        const message =
          data?.error ||
          data?.detail ||
          `Server returned HTTP ${response.status}. Please check your backend configuration.`
        throw new Error(message)
      }

      setResult(data)

      if (data.historyItem) {
        setHistoryItems((prev) => [data.historyItem, ...prev])
        setSavedHistoryId(data.historyItem.id)
      }
    } catch (err) {
      setError(
        err?.message ||
          'Unable to reach the ResumeLens API. Ensure the Django server is running on port 8000.',
      )
    } finally {
      clearStageTimers()
      setIsAnalyzing(false)
    }
  }

  const canReset = Boolean(
    resumeFile || resumeText.trim() || jobDescription.trim() || result || error,
  )

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Header */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <ScanSearch className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900">
                ResumeLens AI
              </h1>
              <p className="text-xs text-slate-500">
                Grounded AI Resume Screener &amp; JD Fit Copilot
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="hidden items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600 md:inline-flex">
              <Cpu className="h-3.5 w-3.5 text-indigo-600" />
              In-Memory Vector RAG
            </div>

            <button
              type="button"
              onClick={() => setIsHistoryOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <History className="h-3.5 w-3.5 text-indigo-600" />
              <span>History</span>
              {user && (
                <span className="rounded-full bg-indigo-50 px-1.5 py-0.5 text-[11px] font-bold text-indigo-700">
                  {historyItems.length}
                </span>
              )}
            </button>

            {user ? (
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
                  <UserCheck className="h-3.5 w-3.5" />
                  @{user.username}
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setIsAuthModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
              >
                <LogIn className="h-3.5 w-3.5" />
                Sign In / Register
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Two-Column Recruiter Copilot Layout */}
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <InputPanel
              inputMode={inputMode}
              setInputMode={setInputMode}
              resumeFile={resumeFile}
              onFileSelect={handleFileSelect}
              onClearFile={handleClearFile}
              resumeText={resumeText}
              setResumeText={setResumeText}
              jobDescription={jobDescription}
              setJobDescription={setJobDescription}
              onLoadSample={handleLoadSample}
              onReset={handleReset}
              canReset={canReset}
              onAnalyze={handleAnalyze}
              isAnalyzing={isAnalyzing}
              loadingStage={loadingStage}
              error={error}
            />
          </div>

          <div className="lg:col-span-7">
            <ResultsDashboard
              result={result}
              isAnalyzing={isAnalyzing}
              loadingStage={loadingStage}
              user={user}
              savedHistoryId={savedHistoryId}
              isSavingHistory={isSavingHistory}
              saveHistoryError={saveHistoryError}
              onSaveHistory={handleSaveCurrentResult}
              onOpenAuthModal={() => setIsAuthModalOpen(true)}
            />
          </div>
        </div>
      </main>

      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        apiBaseUrl={API_BASE_URL}
        onAuthSuccess={handleAuthSuccess}
      />

      <HistoryDrawer
        isOpen={isHistoryOpen}
        onClose={() => setIsHistoryOpen(false)}
        user={user}
        items={historyItems}
        isLoading={isLoadingHistory}
        deletingId={deletingHistoryId}
        isClearingAll={isClearingHistory}
        activeHistoryId={savedHistoryId}
        autoSave={autoSave}
        onToggleAutoSave={handleToggleAutoSave}
        onRefresh={() => fetchHistory(authToken)}
        onSelectItem={handleSelectHistoryItem}
        onDeleteItem={handleDeleteHistoryItem}
        onClearAll={handleClearAllHistory}
        onOpenAuth={() => setIsAuthModalOpen(true)}
        error={historyError}
      />
    </div>
  )
}
