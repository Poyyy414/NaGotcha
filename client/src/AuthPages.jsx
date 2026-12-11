import { useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { BrandLogo } from './BrandLogo.jsx'
import { useAuth } from './useAuth.js'
import { consumeSessionRedirect } from './sessionEvents.js'

function focusFirstError() {
  window.requestAnimationFrame(() => document.querySelector('[aria-invalid="true"]')?.focus())
}

function AuthShell({ children, mode = 'login' }) {
  return (
    <main className="min-h-screen bg-white md:grid md:grid-cols-2">
      <aside className="relative flex min-h-[220px] flex-col justify-between overflow-hidden bg-primary px-6 py-7 text-white sm:px-10 md:min-h-screen md:px-12 md:py-10 lg:px-16">
        <div className="absolute -right-20 -top-24 h-72 w-72 rounded-full border-[36px] border-white/5" aria-hidden="true" />
        <div className="absolute -bottom-36 -left-20 h-80 w-80 rounded-full border-[44px] border-gold/10" aria-hidden="true" />
        <Link aria-label="NaGotcha! home" className="relative z-10 inline-flex w-fit rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold" to="/"><BrandLogo inverse /></Link>
        <div className="relative z-10 mt-8 max-w-lg md:my-auto md:py-16">
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-gold">Naga College Foundation</p>
          <h1 className="mt-4 max-w-md text-3xl font-bold leading-tight tracking-tight sm:text-4xl lg:text-5xl">
            {mode === 'login' ? <>Campus belongings,<br /><b className="text-gold">found together.</b></> : <>A campus community<br /><b className="text-gold">that cares.</b></>}
          </h1>
          <p className="mt-4 max-w-md text-sm leading-6 text-white/80 sm:text-base sm:leading-7">
            {mode === 'login'
              ? 'A clear, secure way for the NCF community to report, identify, and return lost items.'
              : 'Join NaGotcha! and help make returning lost belongings a little easier.'}
          </p>
          <div className="mt-7 hidden items-center gap-3 text-sm text-white/80 md:flex">
            <span className="h-px w-10 bg-gold" />
            Find it. Claim it. Bring it home.
          </div>
        </div>
        <p className="relative z-10 mt-8 text-xs text-white/60">A safer, kinder campus starts with us.</p>
      </aside>
      <section className="flex items-center justify-center px-5 py-10 sm:px-10 md:min-h-screen md:px-8 lg:px-14">
        <div className="w-full max-w-[440px]">{children}</div>
      </section>
    </main>
  )
}

function Field({
  id,
  label,
  type = 'text',
  value,
  onChange,
  error,
  autoComplete,
  hint,
  maxLength,
  inputMode,
}) {
  const errorId = `${id}-error`
  const hintId = `${id}-hint`
  return (
    <div>
      <label className="mb-2 block text-sm font-semibold text-ink" htmlFor={id}>{label}</label>
      <input
        autoComplete={autoComplete}
        className={`block min-h-12 w-full rounded-lg border bg-white px-3.5 py-3 text-base text-ink outline-none transition placeholder:text-ink/40 focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/25 ${
          error ? 'border-red-500' : 'border-ink/20'
        }`}
        id={id}
        inputMode={inputMode}
        maxLength={maxLength}
        name={id}
        onChange={onChange}
        type={type}
        value={value}
        aria-describedby={[hint ? hintId : '', error ? errorId : ''].filter(Boolean).join(' ') || undefined}
        aria-invalid={Boolean(error)}
      />
      {hint && <p className="mt-1.5 text-xs text-ink/65" id={hintId}>{hint}</p>}
      {error && <p className="mt-1.5 text-sm text-red-700" id={errorId}>{error}</p>}
    </div>
  )
}

function validateEmail(email) {
  if (!email.trim()) return 'Enter your email address.'
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return 'Enter a valid email address.'
  return ''
}

function validateNewPassword(password) {
  if (Array.from(password).length < 8) return 'Password must be at least 8 characters'
  if (new TextEncoder().encode(password).length > 72) return 'Password must be no more than 72 bytes.'
  return ''
}

function useResendCountdown(initialSeconds = 0) {
  const [secondsLeft, setSecondsLeft] = useState(initialSeconds)

  useEffect(() => {
    if (secondsLeft <= 0) return undefined
    const timer = window.setTimeout(() => {
      setSecondsLeft((seconds) => Math.max(0, seconds - 1))
    }, 1000)
    return () => window.clearTimeout(timer)
  }, [secondsLeft])

  return [secondsLeft, setSecondsLeft]
}

function AuthForm({ mode }) {
  const isSignup = mode === 'signup'
  const { login, register, sessionError, user } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [values, setValues] = useState({ full_name: '', email: '', password: '' })
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [sessionRedirect] = useState(consumeSessionRedirect)
  const registrationNotice = location.state?.notice
  const sessionNotice = sessionRedirect.notice
  const returnTo = location.state?.from || sessionRedirect.returnTo || '/home'

  if (user) {
    return <Navigate replace to="/home" />
  }

  function updateField(event) {
    const { name, value } = event.target
    setValues((current) => ({ ...current, [name]: value }))
    setErrors((current) => ({ ...current, [name]: '' }))
    setServerError('')
  }

  async function handleSubmit(event) {
    event.preventDefault()
    const nextErrors = {}
    if (isSignup && !values.full_name.trim()) nextErrors.full_name = 'Enter your full name.'
    const emailError = validateEmail(values.email)
    if (emailError) nextErrors.email = emailError
    if (!values.password) nextErrors.password = 'Enter your password.'
    else {
      const passwordError = validateNewPassword(values.password)
      if (passwordError) nextErrors.password = passwordError
    }

    setErrors(nextErrors)
    setServerError('')
    if (Object.keys(nextErrors).length) {
      focusFirstError()
      return
    }

    setSubmitting(true)
    try {
      if (isSignup) {
        const result = await register({
          full_name: values.full_name.trim(),
          email: values.email.trim(),
          password: values.password,
        })
        navigate('/verify-email', {
          replace: true,
          state: {
            email: result.email || values.email.trim(),
            notice: 'We sent a 6-digit verification code to your email.',
            resendAfterSeconds: result.resendAfterSeconds || 60,
          },
        })
      } else {
        await login({
          email: values.email.trim(),
          password: values.password,
        })
        navigate(returnTo.startsWith('/') ? returnTo : '/home', { replace: true })
      }
    } catch (error) {
      if (error.code === 'EMAIL_NOT_VERIFIED' || error.code === 'VERIFICATION_EMAIL_FAILED') {
        navigate('/verify-email', {
          replace: true,
          state: {
            email: values.email.trim(),
            notice: error.message,
            resendAfterSeconds: error.code === 'VERIFICATION_EMAIL_FAILED' ? 60 : 0,
          },
        })
        return
      }
      setErrors((current) => ({ ...current, ...(error.fieldErrors || {}) }))
      setServerError(error.message || 'Something went wrong. Please try again.')
      focusFirstError()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthShell mode={mode}>
      <div>
        <p className="text-sm font-semibold uppercase tracking-[0.14em] text-primary">
          {isSignup ? 'Create your account' : 'Welcome back'}
        </p>
        <h2 className="mt-2 text-3xl font-bold tracking-tight text-deep sm:text-4xl">
          {isSignup ? 'Join NaGotcha!' : 'Sign in'}
        </h2>
        <p className="mt-3 text-sm leading-6 text-ink/70">
          {isSignup
            ? 'Use your details to get started. Verify your email to activate your account.'
            : 'Enter your account details to continue.'}
        </p>

        {registrationNotice && (
          <p className="mt-5 rounded-lg border border-primary/20 bg-light px-4 py-3 text-sm text-deep" role="status">
            {registrationNotice}
          </p>
        )}
        {sessionNotice && (
          <p className="mt-5 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950" role="status">
            {sessionNotice}
          </p>
        )}
        {!sessionNotice && sessionError && (
          <p className="mt-5 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950" role="status">
            {sessionError}
          </p>
        )}
        {serverError && (
          <p className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
            {serverError}
          </p>
        )}

        <form className="mt-7 space-y-5" noValidate onSubmit={handleSubmit}>
          {isSignup && (
            <Field
              autoComplete="name"
              error={errors.full_name}
              id="full_name"
              label="Full name"
              maxLength={120}
              onChange={updateField}
              value={values.full_name}
            />
          )}
          <Field
            autoComplete="email"
            error={errors.email}
            id="email"
            label="Email address"
            maxLength={254}
            onChange={updateField}
            type="email"
            value={values.email}
          />
          <Field
            autoComplete={isSignup ? 'new-password' : 'current-password'}
            error={errors.password}
            hint={isSignup ? 'At least 8 characters; at most 72 bytes.' : undefined}
            id="password"
            label="Password"
            maxLength={isSignup ? 72 : undefined}
            onChange={updateField}
            type="password"
            value={values.password}
          />
          <button
            className="inline-flex min-h-12 w-full items-center justify-center rounded-lg bg-primary px-5 py-3 font-semibold text-white shadow-sm transition hover:bg-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-wait disabled:opacity-60"
            disabled={submitting}
            type="submit"
          >
            {submitting
              ? (isSignup ? 'Creating account…' : 'Signing in…')
              : (isSignup ? 'Create account' : 'Sign in')}
          </button>
        </form>

        {!isSignup && (
          <p className="mt-4 text-center text-sm">
            <Link
              className="font-semibold text-primary underline decoration-primary/40 underline-offset-4 hover:text-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              to="/forgot-password"
            >
              Forgot password?
            </Link>
          </p>
        )}
        <p className="mt-6 text-center text-sm text-ink/70">
          {isSignup ? 'Already have an account?' : 'New to NaGotcha?'}{' '}
          <Link
            className="rounded-sm font-semibold text-primary underline decoration-primary/40 underline-offset-4 hover:text-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            to={isSignup ? '/login' : '/signup'}
          >
            {isSignup ? 'Sign in' : 'Create an account'}
          </Link>
        </p>
      </div>
    </AuthShell>
  )
}

function VerifyEmailPage() {
  const { verifyEmail, resendVerification, user } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [email, setEmail] = useState(location.state?.email || '')
  const [code, setCode] = useState('')
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState('')
  const [notice, setNotice] = useState(location.state?.notice || '')
  const [submitting, setSubmitting] = useState(false)
  const [secondsLeft, setSecondsLeft] = useResendCountdown(location.state?.resendAfterSeconds || 0)

  if (user) return <Navigate replace to={user.role === 'admin' ? '/admin' : '/home'} />

  async function handleVerify(event) {
    event.preventDefault()
    const nextErrors = {}
    const emailError = validateEmail(email)
    if (emailError) nextErrors.email = emailError
    if (!/^\d{6}$/.test(code)) nextErrors.code = 'Enter the 6-digit code from your email.'
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) return
    setSubmitting(true)
    setServerError('')
    try {
      const verifiedUser = await verifyEmail({ email: email.trim(), code })
      navigate(verifiedUser.role === 'admin' ? '/admin' : '/home', { replace: true })
    } catch (requestError) {
      setServerError(requestError.message || 'Unable to verify your email.')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleResend() {
    const emailError = validateEmail(email)
    if (emailError) {
      setErrors((current) => ({ ...current, email: emailError }))
      return
    }
    setSubmitting(true)
    setServerError('')
    setNotice('')
    try {
      const result = await resendVerification({ email: email.trim() })
      setNotice(result.message)
      setSecondsLeft(result.resendAfterSeconds || 60)
    } catch (requestError) {
      setServerError(requestError.message || 'Unable to request a new code.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthShell mode="signup">
      <PageHeading eyebrow="Email verification" title="Check your inbox" description="Enter the 6-digit code we emailed you. It expires in 10 minutes." />
      {notice && <StatusMessage>{notice}</StatusMessage>}
      {serverError && <ErrorMessage>{serverError}</ErrorMessage>}
      <form className="mt-7 space-y-5" noValidate onSubmit={handleVerify}>
        <Field autoComplete="email" error={errors.email} id="email" label="Email address" maxLength={254} onChange={(event) => setEmail(event.target.value)} type="email" value={email} />
        <Field autoComplete="one-time-code" error={errors.code} id="code" inputMode="numeric" label="6-digit code" maxLength={6} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} value={code} />
        <button className="inline-flex min-h-12 w-full items-center justify-center rounded-lg bg-primary px-5 py-3 font-semibold text-white shadow-sm transition hover:bg-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-wait disabled:opacity-60" disabled={submitting} type="submit">
          {submitting ? 'Verifying…' : 'Verify email'}
        </button>
      </form>
      <ResendControl secondsLeft={secondsLeft} submitting={submitting} onResend={handleResend} />
      <BackToLogin />
    </AuthShell>
  )
}

function ForgotPasswordPage() {
  const { forgotPassword } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [emailError, setEmailError] = useState('')
  const [serverError, setServerError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    const validationError = validateEmail(email)
    setEmailError(validationError)
    if (validationError) return
    setSubmitting(true)
    setServerError('')
    try {
      const result = await forgotPassword({ email: email.trim() })
      navigate('/reset-password', {
        replace: true,
        state: {
          email: email.trim(),
          notice: result.message,
          resendAfterSeconds: result.resendAfterSeconds || 60,
        },
      })
    } catch (requestError) {
      setServerError(requestError.message || 'Unable to process the request right now.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthShell>
      <PageHeading eyebrow="Password recovery" title="Forgot password?" description="Enter your email. If an account exists, we’ll send a reset code." />
      {serverError && <ErrorMessage>{serverError}</ErrorMessage>}
      <form className="mt-7 space-y-5" noValidate onSubmit={handleSubmit}>
        <Field autoComplete="email" error={emailError} id="email" label="Email address" maxLength={254} onChange={(event) => setEmail(event.target.value)} type="email" value={email} />
        <button className="inline-flex min-h-12 w-full items-center justify-center rounded-lg bg-primary px-5 py-3 font-semibold text-white shadow-sm transition hover:bg-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-wait disabled:opacity-60" disabled={submitting} type="submit">
          {submitting ? 'Requesting code…' : 'Send reset code'}
        </button>
      </form>
      <BackToLogin />
    </AuthShell>
  )
}

function ResetPasswordPage() {
  const { forgotPassword, resetPassword } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [email, setEmail] = useState(location.state?.email || '')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState({})
  const [notice, setNotice] = useState(location.state?.notice || '')
  const [serverError, setServerError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [secondsLeft, setSecondsLeft] = useResendCountdown(location.state?.resendAfterSeconds || 0)

  async function handleSubmit(event) {
    event.preventDefault()
    const nextErrors = {}
    const emailError = validateEmail(email)
    if (emailError) nextErrors.email = emailError
    if (!/^\d{6}$/.test(code)) nextErrors.code = 'Enter the 6-digit code from your email.'
    const passwordError = validateNewPassword(password)
    if (passwordError) nextErrors.password = passwordError
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) return

    setSubmitting(true)
    setNotice('')
    setServerError('')
    try {
      const result = await resetPassword({ email: email.trim(), code, password })
      navigate('/login', { replace: true, state: { notice: result.message } })
    } catch (requestError) {
      setErrors((current) => ({ ...current, ...(requestError.fieldErrors || {}) }))
      setServerError(requestError.message || 'Unable to reset the password.')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleResend() {
    const emailError = validateEmail(email)
    if (emailError) {
      setErrors((current) => ({ ...current, email: emailError }))
      return
    }
    setSubmitting(true)
    setNotice('')
    setServerError('')
    try {
      const result = await forgotPassword({ email: email.trim() })
      setNotice(result.message)
      setSecondsLeft(result.resendAfterSeconds || 60)
    } catch (requestError) {
      setServerError(requestError.message || 'Unable to process the request right now.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthShell>
      <PageHeading eyebrow="Password recovery" title="Set a new password" description="Enter the reset code from your email and choose a new password." />
      {notice && <StatusMessage>{notice}</StatusMessage>}
      {serverError && <ErrorMessage>{serverError}</ErrorMessage>}
      <form className="mt-7 space-y-5" noValidate onSubmit={handleSubmit}>
        <Field autoComplete="email" error={errors.email} id="email" label="Email address" maxLength={254} onChange={(event) => setEmail(event.target.value)} type="email" value={email} />
        <Field autoComplete="one-time-code" error={errors.code} id="code" inputMode="numeric" label="6-digit code" maxLength={6} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} value={code} />
        <Field autoComplete="new-password" error={errors.password} hint="At least 8 characters; at most 72 bytes." id="password" label="New password" maxLength={72} onChange={(event) => setPassword(event.target.value)} type="password" value={password} />
        <button className="inline-flex min-h-12 w-full items-center justify-center rounded-lg bg-primary px-5 py-3 font-semibold text-white shadow-sm transition hover:bg-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-wait disabled:opacity-60" disabled={submitting} type="submit">
          {submitting ? 'Resetting password…' : 'Reset password'}
        </button>
      </form>
      <ResendControl secondsLeft={secondsLeft} submitting={submitting} onResend={handleResend} />
      <BackToLogin />
    </AuthShell>
  )
}

function PageHeading({ eyebrow, title, description }) {
  return (
    <>
      <p className="text-sm font-semibold uppercase tracking-[0.14em] text-primary">{eyebrow}</p>
      <h2 className="mt-2 text-3xl font-bold tracking-tight text-deep sm:text-4xl">{title}</h2>
      <p className="mt-3 text-sm leading-6 text-ink/70">{description}</p>
    </>
  )
}

function StatusMessage({ children }) {
  return (
    <p className="mt-5 rounded-lg border border-primary/20 bg-light px-4 py-3 text-sm text-deep" role="status">
      {children}
    </p>
  )
}

function ErrorMessage({ children }) {
  return (
    <p className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
      {children}
    </p>
  )
}

function ResendControl({ secondsLeft, submitting, onResend }) {
  return (
    <div className="mt-5 text-center text-sm text-ink/70">
      <button
        className="font-semibold text-primary underline decoration-primary/40 underline-offset-4 hover:text-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
        disabled={submitting || secondsLeft > 0}
        onClick={onResend}
        type="button"
      >
        {secondsLeft > 0 ? `Resend available in ${secondsLeft}s` : 'Resend code'}
      </button>
    </div>
  )
}

function BackToLogin() {
  return (
    <p className="mt-6 text-center text-sm text-ink/70">
      <Link
        className="rounded-sm font-semibold text-primary underline decoration-primary/40 underline-offset-4 hover:text-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        to="/login"
      >
        Back to sign in
      </Link>
    </p>
  )
}

export function LoginPage() {
  return <AuthForm mode="login" />
}

export function SignupPage() {
  return <AuthForm mode="signup" />
}

export { ForgotPasswordPage, ResetPasswordPage, VerifyEmailPage }
