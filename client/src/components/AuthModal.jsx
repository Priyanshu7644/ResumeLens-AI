import { useEffect, useState } from 'react'
import {
  X,
  Loader2,
  LogIn,
  UserPlus,
  MailCheck,
  KeyRound,
  ArrowLeft,
  RefreshCw,
} from 'lucide-react'

export default function AuthModal({ isOpen, onClose, apiBaseUrl, onAuthSuccess }) {
  const [view, setView] = useState('login') // 'login' | 'register' | 'verify' | 'forgot' | 'reset'
  const [identifier, setIdentifier] = useState('')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  // Email verification state
  const [pendingIdentifier, setPendingIdentifier] = useState('')
  const [pendingEmail, setPendingEmail] = useState('')
  const [needsEmail, setNeedsEmail] = useState(false)
  const [otpCode, setOtpCode] = useState('')

  // Password reset state
  const [resetEmail, setResetEmail] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')

  // Feedback state
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isResending, setIsResending] = useState(false)
  const [error, setError] = useState('')
  const [infoMessage, setInfoMessage] = useState('')
  const [devCode, setDevCode] = useState('')

  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !isSubmitting) onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, isSubmitting, onClose])

  if (!isOpen) return null

  const resetFeedback = () => {
    setError('')
    setInfoMessage('')
    setDevCode('')
  }

  const switchView = (nextView) => {
    setView(nextView)
    resetFeedback()
  }

  const clearAllFields = () => {
    setIdentifier('')
    setUsername('')
    setEmail('')
    setPassword('')
    setPendingIdentifier('')
    setPendingEmail('')
    setNeedsEmail(false)
    setOtpCode('')
    setResetEmail('')
    setNewPassword('')
    setConfirmPassword('')
    resetFeedback()
  }

  const handleLoginSubmit = async (e) => {
    e.preventDefault()
    resetFeedback()
    setIsSubmitting(true)

    try {
      const response = await fetch(`${apiBaseUrl}/api/auth/login/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: identifier.trim(), password }),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(data?.error || `Sign in failed (HTTP ${response.status}).`)
      }

      if (data.requiresVerification) {
        setPendingIdentifier(data.username || identifier.trim())
        setPendingEmail(data.email || '')
        setNeedsEmail(Boolean(data.needsEmail))
        setOtpCode('')
        setInfoMessage(data.message || 'Please verify your email to finish signing in.')
        setDevCode(data.devCode || '')
        setView('verify')
        return
      }

      clearAllFields()
      onAuthSuccess({ token: data.token, user: data.user })
      onClose()
    } catch (err) {
      setError(err?.message || 'Unable to sign in. Please try again.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleRegisterSubmit = async (e) => {
    e.preventDefault()
    resetFeedback()
    setIsSubmitting(true)

    try {
      const response = await fetch(`${apiBaseUrl}/api/auth/register/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: username.trim(),
          email: email.trim(),
          password,
        }),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(data?.error || `Registration failed (HTTP ${response.status}).`)
      }

      setPendingIdentifier(data.username || username.trim())
      setPendingEmail(data.email || email.trim())
      setNeedsEmail(false)
      setOtpCode('')
      setInfoMessage(data.message || 'Check your email for a 6-digit verification code.')
      setDevCode(data.devCode || '')
      setView('verify')
    } catch (err) {
      setError(err?.message || 'Unable to create account. Please try again.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleVerifySubmit = async (e) => {
    e.preventDefault()
    setError('')
    setIsSubmitting(true)

    try {
      const response = await fetch(`${apiBaseUrl}/api/auth/verify-email/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: pendingIdentifier || pendingEmail,
          code: otpCode.trim(),
        }),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(data?.error || `Verification failed (HTTP ${response.status}).`)
      }

      clearAllFields()
      onAuthSuccess({ token: data.token, user: data.user })
      onClose()
    } catch (err) {
      setError(err?.message || 'Verification failed. Please check the code.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleResendCode = async (e) => {
    if (e) e.preventDefault()
    setError('')
    setIsResending(true)

    try {
      const response = await fetch(`${apiBaseUrl}/api/auth/resend-verification/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: pendingIdentifier || pendingEmail,
          email: pendingEmail.trim(),
        }),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(data?.error || 'Could not resend verification code.')
      }

      setNeedsEmail(false)
      setPendingEmail(data.email || pendingEmail)
      setInfoMessage(data.message || 'A new verification code has been sent.')
      setDevCode(data.devCode || '')
    } catch (err) {
      setError(err?.message || 'Unable to resend verification code.')
    } finally {
      setIsResending(false)
    }
  }

  const handleForgotSubmit = async (e) => {
    e.preventDefault()
    resetFeedback()
    setIsSubmitting(true)

    try {
      const cleanedEmail = resetEmail.trim()
      const response = await fetch(`${apiBaseUrl}/api/auth/forgot-password/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanedEmail }),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(data?.error || 'Unable to process password reset request.')
      }

      setOtpCode('')
      setNewPassword('')
      setConfirmPassword('')
      setInfoMessage(data.message)
      setDevCode(data.devCode || '')
      setView('reset')
    } catch (err) {
      setError(err?.message || 'Unable to request password reset.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleResetSubmit = async (e) => {
    e.preventDefault()
    setError('')

    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }

    setIsSubmitting(true)
    try {
      const response = await fetch(`${apiBaseUrl}/api/auth/reset-password/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: resetEmail.trim(),
          code: otpCode.trim(),
          newPassword,
        }),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(data?.error || 'Could not reset password.')
      }

      setIdentifier(resetEmail.trim())
      setPassword('')
      setOtpCode('')
      setNewPassword('')
      setConfirmPassword('')
      setDevCode('')
      setInfoMessage(data.message || 'Password updated. Please sign in.')
      setView('login')
    } catch (err) {
      setError(err?.message || 'Unable to reset password.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const titleByView = {
    login: 'Sign In to ResumeLens',
    register: 'Create Recruiter Account',
    verify: 'Verify Your Email',
    forgot: 'Forgot Password',
    reset: 'Set New Password',
  }

  const subtitleByView = {
    login: 'Sign in with a verified email to save and manage screening history.',
    register: 'We will email a 6-digit code to verify your account.',
    verify: pendingEmail
      ? `Enter the 6-digit code sent to ${pendingEmail}.`
      : 'Attach and verify an email address to finish signing in.',
    forgot: 'Enter your account email and we will send a 6-digit reset code.',
    reset: `Enter the 6-digit code sent to ${resetEmail} and choose a new password.`,
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      onClick={() => !isSubmitting && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        <div className="mb-5 flex items-start justify-between gap-3">
          <div>
            <h2 id="auth-modal-title" className="text-lg font-bold text-slate-900">
              {titleByView[view]}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">{subtitleByView[view]}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close authentication modal"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {(view === 'login' || view === 'register') && (
          <div className="mb-5 grid grid-cols-2 rounded-xl bg-slate-100 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => switchView('login')}
              className={`rounded-lg py-2 transition ${
                view === 'login'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchView('register')}
              className={`rounded-lg py-2 transition ${
                view === 'register'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Create Account
            </button>
          </div>
        )}

        {(view === 'verify' || view === 'forgot' || view === 'reset') && (
          <button
            type="button"
            onClick={() => switchView('login')}
            disabled={isSubmitting}
            className="mb-4 inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Sign In
          </button>
        )}

        {infoMessage && (
          <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
            {infoMessage}
          </div>
        )}

        {devCode && (
          <div className="mb-4 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2.5 text-xs text-indigo-800">
            <span className="font-semibold">Local Dev Mode (Console Email): </span>
            Your 6-digit code is{' '}
            <span className="rounded bg-white px-1.5 py-0.5 font-mono font-bold text-indigo-900">
              {devCode}
            </span>
          </div>
        )}

        {view === 'login' && (
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="auth-identifier"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Username or Email
              </label>
              <input
                id="auth-identifier"
                type="text"
                required
                autoComplete="username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                disabled={isSubmitting}
                placeholder="alex_recruiter or alex@company.com"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label
                  htmlFor="auth-login-password"
                  className="block text-xs font-medium text-slate-700"
                >
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setResetEmail(identifier.includes('@') ? identifier : '')
                    switchView('forgot')
                  }}
                  className="text-xs font-medium text-indigo-600 hover:text-indigo-800"
                >
                  Forgot password?
                </button>
              </div>
              <input
                id="auth-login-password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={isSubmitting}
                placeholder="Enter your password"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Signing in...</span>
                </>
              ) : (
                <>
                  <LogIn className="h-4 w-4" />
                  <span>Sign In</span>
                </>
              )}
            </button>
          </form>
        )}

        {view === 'register' && (
          <form onSubmit={handleRegisterSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="auth-reg-username"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Username
              </label>
              <input
                id="auth-reg-username"
                type="text"
                required
                minLength={3}
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                disabled={isSubmitting}
                placeholder="e.g. alex_recruiter"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div>
              <label
                htmlFor="auth-reg-email"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Email
              </label>
              <input
                id="auth-reg-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={isSubmitting}
                placeholder="alex@company.com"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div>
              <label
                htmlFor="auth-reg-password"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Password
              </label>
              <input
                id="auth-reg-password"
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={isSubmitting}
                placeholder="At least 6 characters"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Creating account...</span>
                </>
              ) : (
                <>
                  <UserPlus className="h-4 w-4" />
                  <span>Create Account</span>
                </>
              )}
            </button>
          </form>
        )}

        {view === 'verify' && (
          <form
            onSubmit={needsEmail ? handleResendCode : handleVerifySubmit}
            className="space-y-4"
          >
            {needsEmail ? (
              <div>
                <label
                  htmlFor="auth-attach-email"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Email Address
                </label>
                <input
                  id="auth-attach-email"
                  type="email"
                  required
                  value={pendingEmail}
                  onChange={(e) => setPendingEmail(e.target.value)}
                  disabled={isResending}
                  placeholder="alex@company.com"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
            ) : (
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label
                    htmlFor="auth-verify-code"
                    className="block text-xs font-medium text-slate-700"
                  >
                    6-Digit Verification Code
                  </label>
                  <button
                    type="button"
                    onClick={handleResendCode}
                    disabled={isResending || isSubmitting}
                    className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-800 disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3 w-3 ${isResending ? 'animate-spin' : ''}`}
                    />
                    Resend Code
                  </button>
                </div>
                <input
                  id="auth-verify-code"
                  type="text"
                  inputMode="numeric"
                  required
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  disabled={isSubmitting}
                  placeholder="123456"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-center font-mono text-lg tracking-widest text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting || isResending}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting || isResending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{needsEmail ? 'Sending code...' : 'Verifying...'}</span>
                </>
              ) : (
                <>
                  <MailCheck className="h-4 w-4" />
                  <span>{needsEmail ? 'Send Verification Code' : 'Verify & Sign In'}</span>
                </>
              )}
            </button>
          </form>
        )}

        {view === 'forgot' && (
          <form onSubmit={handleForgotSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="auth-forgot-email"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Account Email
              </label>
              <input
                id="auth-forgot-email"
                type="email"
                required
                autoComplete="email"
                value={resetEmail}
                onChange={(e) => setResetEmail(e.target.value)}
                disabled={isSubmitting}
                placeholder="alex@company.com"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Sending reset code...</span>
                </>
              ) : (
                <>
                  <KeyRound className="h-4 w-4" />
                  <span>Send Reset Code</span>
                </>
              )}
            </button>
          </form>
        )}

        {view === 'reset' && (
          <form onSubmit={handleResetSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="auth-reset-code"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                6-Digit Reset Code
              </label>
              <input
                id="auth-reset-code"
                type="text"
                inputMode="numeric"
                required
                maxLength={6}
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                disabled={isSubmitting}
                placeholder="123456"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-center font-mono text-lg tracking-widest text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div>
              <label
                htmlFor="auth-new-password"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                New Password
              </label>
              <input
                id="auth-new-password"
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                disabled={isSubmitting}
                placeholder="At least 6 characters"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div>
              <label
                htmlFor="auth-confirm-password"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Confirm New Password
              </label>
              <input
                id="auth-confirm-password"
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                disabled={isSubmitting}
                placeholder="Re-enter your new password"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Updating password...</span>
                </>
              ) : (
                <>
                  <KeyRound className="h-4 w-4" />
                  <span>Reset Password</span>
                </>
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
