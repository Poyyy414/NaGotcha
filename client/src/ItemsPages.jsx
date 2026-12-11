import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { itemsApi } from './itemsApi.js'
import { useAuth } from './useAuth.js'
import { StatusBadge } from './StatusBadge.jsx'
import { WorkspaceLayout } from './WorkspaceLayout.jsx'
import { useConfirmDialog } from './useConfirmDialog.jsx'
import { ITEM_CATEGORIES } from '../../shared/itemCategories.mjs'

const today = new Date().toISOString().slice(0, 10)

const emptyValues = {
  report_type: 'lost',
  title: '',
  category: '',
  description: '',
  location_text: '',
  item_date: today,
}

function FormField({ id, label, error, children, hint }) {
  const describedBy = [hint ? `${id}-hint` : '', error ? `${id}-error` : '']
    .filter(Boolean)
    .join(' ')

  return (
    <div>
      <label className="mb-2 block text-sm font-semibold text-ink" htmlFor={id}>{label}</label>
      {children({ describedBy, invalid: Boolean(error) })}
      {hint && <p className="mt-1.5 text-xs leading-5 text-ink/65" id={`${id}-hint`}>{hint}</p>}
      {error && <p className="mt-1.5 text-sm text-red-700" id={`${id}-error`}>{error}</p>}
    </div>
  )
}

function controlClass(invalid) {
  return `min-h-12 w-full rounded-lg border bg-white px-3.5 py-3 text-base text-ink outline-none transition focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/25 ${
    invalid ? 'border-red-500' : 'border-ink/20'
  }`
}

function validate(values) {
  const errors = {}
  const labels = {
    report_type: 'Choose whether the item was lost or found.',
    title: 'Enter an item name.',
    category: 'Select a category.',
    description: 'Enter a description.',
    location_text: 'Enter where it was lost or found.',
    item_date: 'Choose the date it was lost or found.',
  }

  for (const [field, message] of Object.entries(labels)) {
    if (!String(values[field] || '').trim()) errors[field] = message
  }
  if (values.title.length > 120) errors.title = 'Use 120 characters or fewer.'
  if (values.description.length > 2000) errors.description = 'Use 2000 characters or fewer.'
  if (values.location_text.length > 200) errors.location_text = 'Use 200 characters or fewer.'
  if (values.item_date && values.item_date > today) {
    errors.item_date = 'Item date cannot be in the future.'
  }
  return errors
}

function focusFirstInvalid() {
  window.requestAnimationFrame(() => document.querySelector('[aria-invalid="true"]')?.focus())
}

function ReportItemPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const editing = Boolean(id)
  const [values, setValues] = useState(emptyValues)
  const [loading, setLoading] = useState(editing)
  const [itemLoaded, setItemLoaded] = useState(!editing)
  const [returned, setReturned] = useState(false)
  const [editBlocked, setEditBlocked] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState('')
  const [savedPhotoUrl, setSavedPhotoUrl] = useState('')
  const [capturedPhoto, setCapturedPhoto] = useState(null)
  const [capturedPreview, setCapturedPreview] = useState('')
  const [cameraActive, setCameraActive] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const mountedRef = useRef(false)

  useEffect(() => {
    if (!editing) return undefined
    let active = true
    itemsApi.getMine(id)
      .then(({ item }) => {
        if (!active) return
        setValues({
          report_type: item.report_type,
          title: item.title,
          category: item.category,
          description: item.description,
          location_text: item.location_text,
          item_date: item.item_date,
        })
        setSavedPhotoUrl(item.photo_url || '')
        setReturned(item.status === 'returned')
        setEditBlocked(Boolean(item.has_open_claim))
        setItemLoaded(true)
      })
      .catch((error) => {
        if (active) setServerError(error.message || 'Could not load this report.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [editing, id])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      streamRef.current?.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
  }, [])

  useEffect(() => {
    if (!capturedPreview) return undefined
    return () => URL.revokeObjectURL(capturedPreview)
  }, [capturedPreview])

  useEffect(() => {
    if (!cameraActive || !videoRef.current || !streamRef.current) return
    videoRef.current.srcObject = streamRef.current
    videoRef.current.play().catch(() => {
      if (!mountedRef.current) return
      setCameraError('The camera preview could not start. Check your browser permissions and try again.')
      stopCamera()
    })
  }, [cameraActive])

  function stopCamera() {
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    setCameraActive(false)
  }

  async function startCamera() {
    setCameraError('')
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera capture is not supported by this browser. Try a current browser over HTTPS or localhost.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' } },
      })
      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      streamRef.current = stream
      setCameraActive(true)
    } catch (error) {
      if (!mountedRef.current) return
      if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
        setCameraError('Camera access was denied. Allow camera access in your browser settings to take a photo.')
      } else if (error.name === 'NotFoundError' || error.name === 'OverconstrainedError') {
        setCameraError('No usable camera was found on this device.')
      } else {
        setCameraError('The camera could not be started. Check that it is not being used by another app.')
      }
    }
  }

  function capturePhoto() {
    const video = videoRef.current
    if (!video?.videoWidth || !video?.videoHeight) {
      setCameraError('Wait for the camera preview to appear, then try again.')
      return
    }
    const scale = Math.min(1, 1600 / Math.max(video.videoWidth, video.videoHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(video.videoWidth * scale)
    canvas.height = Math.round(video.videoHeight * scale)
    const context = canvas.getContext('2d')
    if (!context) {
      setCameraError('Could not capture the photo. Please try again.')
      stopCamera()
      return
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height)
    stopCamera()
    canvas.toBlob((blob) => {
      if (!mountedRef.current) return
      if (!blob) {
        setCameraError('Could not capture the photo. Please try again.')
        return
      }
      setCapturedPhoto(blob)
      setCapturedPreview(URL.createObjectURL(blob))
      setCameraError('')
      setErrors((current) => ({ ...current, photo: '' }))
    }, 'image/jpeg', 0.86)
  }

  function retakePhoto() {
    setCapturedPhoto(null)
    setCapturedPreview('')
    setCameraError('')
    void startCamera()
  }

  function updateField(event) {
    const { name, value } = event.target
    setValues((current) => ({ ...current, [name]: value }))
    setErrors((current) => ({ ...current, [name]: '' }))
    setServerError('')
  }

  async function handleSubmit(event) {
    event.preventDefault()
    const validationErrors = validate(values)
    setErrors(validationErrors)
    setServerError('')
    if (Object.keys(validationErrors).length) {
      focusFirstInvalid()
      return
    }

    const body = new FormData()
    for (const [field, value] of Object.entries(values)) body.append(field, value)
    if (capturedPhoto) body.append('photo', capturedPhoto, 'item-photo.jpg')

    setSubmitting(true)
    try {
      if (editing) {
        await itemsApi.update(id, body)
      } else {
        await itemsApi.create(body)
      }
      navigate('/my-reports')
    } catch (error) {
      setErrors(error.fieldErrors || {})
      setServerError(error.message || 'Could not save your report. Please try again.')
      focusFirstInvalid()
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return (
      <WorkspaceLayout>
        <p className="rounded-xl bg-white p-6 text-sm font-medium" role="status">Loading report…</p>
      </WorkspaceLayout>
    )
  }

  if (returned) {
    return (
      <WorkspaceLayout>
        <section className="mx-auto max-w-3xl rounded-2xl bg-white p-6 shadow-sm sm:p-9">
          <h1 className="text-2xl font-bold text-deep">This item was returned</h1>
          <p className="mt-3 text-sm leading-6 text-ink/70">Returned reports cannot be edited or archived.</p>
          <Link className="mt-5 inline-flex rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" to="/my-reports">
            Back to my reports
          </Link>
        </section>
      </WorkspaceLayout>
    )
  }

  if (editBlocked) {
    return (
      <WorkspaceLayout>
        <section className="mx-auto max-w-3xl rounded-2xl bg-white p-6 shadow-sm sm:p-9">
          <h1 className="text-2xl font-bold text-deep">This report cannot be edited</h1>
          <p className="mt-3 text-sm leading-6 text-ink/70">
            A pending or approved claim is attached to this item. Complete or reject the claim before changing the report.
          </p>
          <Link className="mt-5 inline-flex rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-white" to="/my-reports">
            Back to my reports
          </Link>
        </section>
      </WorkspaceLayout>
    )
  }

  if (editing && !itemLoaded) {
    return (
      <WorkspaceLayout>
        <section className="mx-auto max-w-3xl rounded-2xl bg-white p-6 shadow-sm sm:p-9">
          <h1 className="text-2xl font-bold text-deep">Could not open this report</h1>
          <p className="mt-3 text-sm leading-6 text-red-800" role="alert">
            {serverError || 'The report could not be loaded.'}
          </p>
          <Link className="mt-5 inline-flex rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" to="/my-reports">
            Back to my reports
          </Link>
        </section>
      </WorkspaceLayout>
    )
  }

  return (
    <WorkspaceLayout>
      <section className="mx-auto max-w-3xl rounded-2xl bg-white p-5 shadow-sm sm:p-8 lg:p-10">
        <Link className="rounded-sm text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary" to="/my-reports">
          ← My reports
        </Link>
        <p className="mt-6 text-xs font-bold uppercase tracking-[0.18em] text-primary">Lost and found</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-deep">
          {editing ? 'Edit your report' : 'Report an item'}
        </h1>
        <p className="mt-3 text-sm leading-6 text-ink/70">
          Share enough detail to help identify the item. Do not include unique marks, serial numbers, or other details only the owner should know.
        </p>

        {serverError && (
          <p className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
            {serverError}
          </p>
        )}

        <form className="mt-7 space-y-5" onSubmit={handleSubmit} noValidate>
          <FormField id="report_type" label="Report type" error={errors.report_type}>
            {({ describedBy, invalid }) => (
              <select
                aria-describedby={describedBy || undefined}
                aria-invalid={invalid}
                className={controlClass(invalid)}
                id="report_type"
                name="report_type"
                onChange={updateField}
                value={values.report_type}
              >
                <option value="lost">I lost an item</option>
                <option value="found">I found an item</option>
              </select>
            )}
          </FormField>

          <div className="grid gap-5 sm:grid-cols-2">
            <FormField id="title" label="Item name" error={errors.title}>
              {({ describedBy, invalid }) => (
                <input
                  aria-describedby={describedBy || undefined}
                  aria-invalid={invalid}
                  autoComplete="off"
                  className={controlClass(invalid)}
                  id="title"
                  maxLength={120}
                  name="title"
                  onChange={updateField}
                  placeholder="e.g. Water bottle"
                  value={values.title}
                />
              )}
            </FormField>
            <FormField id="category" label="Category" error={errors.category}>
              {({ describedBy, invalid }) => (
                <select
                  aria-describedby={describedBy || undefined}
                  aria-invalid={invalid}
                  className={controlClass(invalid)}
                  id="category"
                  name="category"
                  onChange={updateField}
                  required
                  value={values.category}
                >
                  <option value="">Select a category</option>
                  {values.category && !ITEM_CATEGORIES.includes(values.category) && (
                    <option value={values.category}>{values.category} (existing category)</option>
                  )}
                  {ITEM_CATEGORIES.map((category) => (
                    <option key={category} value={category}>{category}</option>
                  ))}
                </select>
              )}
            </FormField>
          </div>

          <FormField id="description" label="Description" error={errors.description} hint="Avoid revealing unique marks or serial numbers.">
            {({ describedBy, invalid }) => (
              <textarea
                aria-describedby={describedBy || undefined}
                aria-invalid={invalid}
                className={`${controlClass(invalid)} min-h-32 resize-y`}
                id="description"
                maxLength={2000}
                name="description"
                onChange={updateField}
                placeholder="Describe the item without details only its owner should know."
                value={values.description}
              />
            )}
          </FormField>

          <div className="grid gap-5 sm:grid-cols-2">
            <FormField id="location_text" label="Where?" error={errors.location_text}>
              {({ describedBy, invalid }) => (
                <input
                  aria-describedby={describedBy || undefined}
                  aria-invalid={invalid}
                  className={controlClass(invalid)}
                  id="location_text"
                  maxLength={200}
                  name="location_text"
                  onChange={updateField}
                  placeholder="e.g. Library, second floor"
                  value={values.location_text}
                />
              )}
            </FormField>
            <FormField id="item_date" label="Date lost or found" error={errors.item_date}>
              {({ describedBy, invalid }) => (
                <input
                  aria-describedby={describedBy || undefined}
                  aria-invalid={invalid}
                  className={controlClass(invalid)}
                  id="item_date"
                  max={today}
                  name="item_date"
                  onChange={updateField}
                  type="date"
                  value={values.item_date}
                />
              )}
            </FormField>
          </div>

          <fieldset className="rounded-xl border border-ink/15 p-4 sm:p-5">
            <legend className="px-1 text-sm font-semibold text-ink">Photo (optional)</legend>
            <p className="mb-4 text-sm leading-6 text-ink/70">
              Take a new photo with your camera. Gallery and file uploads are not available.
            </p>
            {capturedPreview ? (
              <div className="space-y-3">
                <img
                  alt="Captured item preview"
                  className="max-h-80 w-full rounded-lg bg-light object-contain"
                  src={capturedPreview}
                />
                <button
                  className="rounded-lg border border-primary px-4 py-2.5 text-sm font-semibold text-primary transition hover:bg-light focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  onClick={retakePhoto}
                  type="button"
                >
                  Retake photo
                </button>
              </div>
            ) : cameraActive ? (
              <div className="space-y-3">
                <video
                  aria-label="Live camera preview"
                  autoPlay
                  className="max-h-80 w-full rounded-lg bg-ink object-contain"
                  playsInline
                  ref={videoRef}
                />
                <div className="flex flex-wrap gap-3">
                  <button
                    className="rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    onClick={capturePhoto}
                    type="button"
                  >
                    Capture photo
                  </button>
                  <button
                    className="rounded-lg border border-ink/20 px-4 py-2.5 text-sm font-semibold text-ink transition hover:bg-light focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    onClick={stopCamera}
                    type="button"
                  >
                    Cancel camera
                  </button>
                </div>
              </div>
            ) : savedPhotoUrl ? (
              <div className="space-y-3">
                <img
                  alt="Current report photo"
                  className="max-h-80 w-full rounded-lg bg-light object-contain"
                  src={savedPhotoUrl}
                />
                <button
                  className="rounded-lg border border-primary px-4 py-2.5 text-sm font-semibold text-primary transition hover:bg-light focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  onClick={retakePhoto}
                  type="button"
                >
                  Retake photo
                </button>
              </div>
            ) : (
              <button
                className="rounded-lg border border-primary px-4 py-2.5 text-sm font-semibold text-primary transition hover:bg-light focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                onClick={startCamera}
                type="button"
              >
                {editing ? 'Take or replace photo' : 'Open camera'}
              </button>
            )}
            {cameraError && <p className="mt-3 text-sm text-red-700" role="alert">{cameraError}</p>}
            {errors.photo && <p className="mt-3 text-sm text-red-700" role="alert">{errors.photo}</p>}
          </fieldset>

          <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
            <Link
              className="inline-flex min-h-12 items-center justify-center rounded-lg border border-ink/20 px-5 py-3 text-sm font-semibold text-ink transition hover:bg-light focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              to="/my-reports"
            >
              Cancel
            </Link>
            <button
              className="min-h-12 rounded-lg bg-primary px-5 py-3 text-sm font-semibold text-white transition hover:bg-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-wait disabled:opacity-60"
              disabled={submitting}
              type="submit"
            >
              {submitting ? 'Saving…' : editing ? 'Save changes' : 'Submit report'}
            </button>
          </div>
        </form>
      </section>
    </WorkspaceLayout>
  )
}

function ReviewStatusBadge({ item }) {
  return <StatusBadge status={item.review_status === 'pending' ? 'pending-review' : item.review_status} />
}

function MyReportsPage() {
  const { confirm, confirmationDialog } = useConfirmDialog()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [pageError, setPageError] = useState('')
  const [pendingId, setPendingId] = useState(null)
  const [retryKey, setRetryKey] = useState(0)

  useEffect(() => {
    let active = true
    // oxlint-disable-next-line react/set-state-in-effect
    setLoading(true)
    setPageError('')
    itemsApi.listMine()
      .then(({ items: reports }) => {
        if (active) setItems(reports)
      })
      .catch((error) => {
        if (active) setPageError(error.message || 'Could not load your reports.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [retryKey])

  async function archiveItem(item) {
    const accepted = await confirm({
      title: 'Archive this report?',
      message: `“${item.title}” will no longer appear in active listings. You can still keep its report history.`,
      confirmLabel: 'Archive report',
      tone: 'danger',
    })
    if (!accepted) return
    setPageError('')
    setPendingId(item.item_id)
    try {
      const { item: updatedItem } = await itemsApi.update(item.item_id, { status: 'archived' })
      setItems((current) => current.map((entry) => (
        entry.item_id === updatedItem.item_id ? updatedItem : entry
      )))
    } catch (error) {
      setPageError(error.message || 'Could not archive this report.')
    } finally {
      setPendingId(null)
    }
  }

  return (
    <WorkspaceLayout>
      {confirmationDialog}
      <section>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Your activity</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-deep">My reports</h1>
            <p className="mt-2 text-sm leading-6 text-ink/70">Review and manage the lost and found reports you have submitted.</p>
          </div>
          <Link
            className="inline-flex min-h-12 w-fit items-center justify-center rounded-lg bg-primary px-5 py-3 text-sm font-semibold text-white transition hover:bg-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            to="/report"
          >
            Report an item
          </Link>
        </div>

        {pageError && (
          <div className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
            <p>{pageError}</p>
            <button className="mt-2 min-h-11 font-bold underline underline-offset-4" onClick={() => setRetryKey((value) => value + 1)} type="button">Try again</button>
          </div>
        )}
        {loading ? (
          <p className="mt-6 rounded-xl bg-white p-6 text-sm font-medium shadow-sm" role="status">Loading your reports…</p>
        ) : items.length === 0 ? (
          <div className="mt-6 rounded-2xl bg-white p-8 text-center shadow-sm sm:p-12">
            <h2 className="text-xl font-bold text-deep">No reports yet</h2>
            <p className="mt-2 text-sm text-ink/70">Your reports will appear here after you submit one.</p>
            <Link className="mt-5 inline-flex rounded-lg px-4 py-2 font-semibold text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" to="/report">
              Create your first report
            </Link>
          </div>
        ) : (
          <ul className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {items.map((item) => (
              <li className="overflow-hidden rounded-2xl bg-white shadow-sm" key={item.item_id}>
                <article className="flex h-full flex-col">
                  {item.photo_url && (
                    <img
                      alt={`Photo of ${item.title}`}
                      className="h-52 w-full bg-light object-cover"
                      src={item.photo_url}
                    />
                  )}
                  <div className="flex min-w-0 flex-1 flex-col p-5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded-full px-3 py-1 text-xs font-bold uppercase ${
                        item.report_type === 'lost' ? 'bg-amber-100 text-amber-900' : 'bg-light text-primary'
                      }`}>
                        {item.report_type}
                      </span>
                      <StatusBadge status={item.status} />
                      <ReviewStatusBadge item={item} />
                    </div>
                    <h2 className="mt-3 break-words text-xl font-bold text-deep">{item.title}</h2>
                    <p className="mt-1 text-sm font-medium text-ink/70">{item.category} · {item.item_date}</p>
                    <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-ink/80">{item.description}</p>
                    <p className="mt-2 text-sm text-ink/70"><span className="font-semibold">Location:</span> {item.location_text}</p>
                    {item.review_status === 'rejected' && (
                      <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                        <span className="font-semibold">Reason:</span> {item.review_note}
                      </p>
                    )}
                    {item.has_open_claim && (
                      <p className="mt-3 text-sm font-medium text-amber-900">
                        Editing is unavailable while this report has a pending or approved claim.
                      </p>
                    )}
                    <div className="mt-auto flex flex-wrap gap-3 pt-5">
                      {item.status !== 'returned' && !item.has_open_claim && (
                        <Link
                          className="inline-flex min-h-10 items-center rounded-lg border border-primary px-3.5 py-2 text-sm font-semibold text-primary transition hover:bg-light focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                          to={`/my-reports/${encodeURIComponent(item.item_id)}/edit`}
                        >
                          Edit
                        </Link>
                      )}
                      {item.status === 'active' && !item.has_open_claim && (
                        <button
                          className="inline-flex min-h-10 items-center rounded-lg border border-ink/20 px-3.5 py-2 text-sm font-semibold text-ink transition hover:bg-light focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-wait disabled:opacity-60"
                          disabled={pendingId === item.item_id}
                          onClick={() => archiveItem(item)}
                          type="button"
                        >
                          {pendingId === item.item_id ? 'Archiving…' : 'Archive'}
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              </li>
            ))}
          </ul>
        )}
      </section>
    </WorkspaceLayout>
  )
}

function ClaimStatusBadge({ status }) {
  const mapped = status === 'approved' ? 'claim-approved' : status === 'rejected' ? 'claim-rejected' : 'pending'
  return <StatusBadge status={mapped} />
}

function MyClaimsPage() {
  const [claims, setClaims] = useState([])
  const [loading, setLoading] = useState(true)
  const [pageError, setPageError] = useState('')
  const [retryKey, setRetryKey] = useState(0)

  useEffect(() => {
    let active = true
    // oxlint-disable-next-line react/set-state-in-effect
    setLoading(true)
    setPageError('')
    itemsApi.listMyClaims()
      .then(({ claims: result }) => {
        if (active) setClaims(result)
      })
      .catch((error) => {
        if (active) setPageError(error.message || 'Could not load your claims.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [retryKey])

  return (
    <WorkspaceLayout>
      <section>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Your activity</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-deep">My claims</h1>
            <p className="mt-2 text-sm leading-6 text-ink/70">Track ownership requests and read the administrator's decision.</p>
          </div>
          <Link className="inline-flex min-h-12 w-fit items-center justify-center rounded-lg border border-primary px-5 py-3 text-sm font-semibold text-primary" to="/my-reports">View my reports</Link>
        </div>

        {pageError && (
          <div className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
            <p>{pageError}</p>
            <button className="mt-2 font-bold underline underline-offset-4" onClick={() => setRetryKey((value) => value + 1)} type="button">Try again</button>
          </div>
        )}
        {loading ? (
          <p className="mt-6 rounded-xl bg-white p-6 text-sm font-medium shadow-sm" role="status">Loading your claims…</p>
        ) : claims.length === 0 ? (
          <div className="mt-6 rounded-2xl bg-white p-8 text-center shadow-sm sm:p-12">
            <h2 className="text-xl font-bold text-deep">No claims yet</h2>
            <p className="mt-2 text-sm text-ink/70">Claims you submit for found items will appear here.</p>
            <Link className="mt-5 inline-flex font-semibold text-primary underline underline-offset-4" to="/browse">Browse found items</Link>
          </div>
        ) : (
          <ul className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {claims.map((claim) => (
              <li className="overflow-hidden rounded-2xl bg-white shadow-sm" key={claim.claim_id}>
                <article className="flex h-full flex-col">
                  {claim.item.photo_url ? (
                    <img alt={`Photo of ${claim.item.title}`} className="h-48 w-full bg-light object-cover" src={claim.item.photo_url} />
                  ) : (
                    <div aria-label={`No photo available for ${claim.item.title}`} className="grid h-32 w-full place-items-center bg-light text-sm font-semibold text-primary" role="img">No photo available</div>
                  )}
                  <div className="min-w-0 flex-1 p-5">
                    <div className="flex flex-wrap items-center gap-2">
                      <ClaimStatusBadge status={claim.status} />
                      {claim.item.status === 'returned' && <StatusBadge status="returned" />}
                    </div>
                    <h2 className="mt-3 break-words text-xl font-bold text-deep">{claim.item.title}</h2>
                    <p className="mt-1 text-sm text-ink/65">{claim.item.category} · Submitted {formatItemDate(claim.created_at?.slice(0, 10))}</p>
                    <p className="mt-4 text-xs font-bold uppercase tracking-wide text-ink/50">Your private proof</p>
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-ink/75">{claim.proof_description}</p>
                    {claim.status === 'pending' && <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">An administrator has not decided this claim yet.</p>}
                    {claim.review_note && (
                      <p className={`mt-4 rounded-lg p-3 text-sm ${claim.status === 'rejected' ? 'bg-red-50 text-red-800' : 'bg-light text-ink'}`}>
                        <span className="font-bold">Administrator note:</span> {claim.review_note}
                      </p>
                    )}
                    {claim.reviewed_at && <p className="mt-2 text-xs text-ink/55">Decided {formatItemDate(claim.reviewed_at.slice(0, 10))}</p>}
                    {claim.item.status === 'active' && (
                      <Link className="mt-5 inline-flex min-h-10 items-center rounded-lg border border-primary px-3.5 py-2 text-sm font-semibold text-primary" to={`/items/${encodeURIComponent(claim.item_id)}`}>View item</Link>
                    )}
                  </div>
                </article>
              </li>
            ))}
          </ul>
        )}
      </section>
    </WorkspaceLayout>
  )
}

function formatItemDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return value || 'Date unavailable'
  return new Intl.DateTimeFormat('en-PH', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(`${value}T00:00:00`))
}

function ItemPhoto({ item, className = '' }) {
  if (item.photo_url) {
    return (
      <img
        alt={`Photo of ${item.title}`}
        className={`bg-light object-cover ${className}`}
        src={item.photo_url}
      />
    )
  }

  return (
    <div
      aria-label={`No photo available for ${item.title}`}
      className={`grid place-items-center bg-gradient-to-br from-light to-white text-center text-primary ${className}`}
      role="img"
    >
      <div className="px-5">
        <svg aria-hidden="true" className="mx-auto h-10 w-10" fill="none" viewBox="0 0 24 24">
          <path d="M4 6.5A1.5 1.5 0 0 1 5.5 5h13A1.5 1.5 0 0 1 20 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5v-11Z" stroke="currentColor" strokeWidth="1.5" />
          <path d="m5 16 4.2-4.2a1 1 0 0 1 1.4 0l2.1 2.1 1.2-1.2a1 1 0 0 1 1.4 0L20 17.4M15.5 9.5h.01" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" />
        </svg>
        <p className="mt-2 text-xs font-semibold">No photo available</p>
      </div>
    </div>
  )
}

function PublicStatusBadge({ item }) {
  return <StatusBadge status={item.pending_handover ? 'pending-handover' : 'active'} />
}

function ReportTypeBadge({ type }) {
  const found = type === 'found'
  return (
    <span className={`rounded-full px-2.5 py-1 text-[0.68rem] font-bold uppercase tracking-wide ${
      found ? 'bg-light text-primary' : 'bg-amber-50 text-amber-900'
    }`}>
      {found ? 'Found' : 'Lost'}
    </span>
  )
}

function BrowseItemCard({ item }) {
  return (
    <li className="min-w-0">
      <article className="user-item-card flex h-full flex-col overflow-hidden rounded-2xl border border-ink/10 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-deep/10">
        <div className="relative">
          <ItemPhoto className="aspect-[16/10] w-full" item={item} />
          <div className="absolute left-3 top-3">
            <ReportTypeBadge type={item.report_type} />
          </div>
        </div>
        <div className="flex flex-1 flex-col p-5">
          <div className="flex items-start justify-between gap-3">
            <h2 className="min-w-0 break-words text-lg font-bold leading-6 text-deep">{item.title}</h2>
            <PublicStatusBadge item={item} />
          </div>
          <dl className="mt-4 space-y-2 text-sm text-ink/70">
            <div className="flex gap-2">
              <dt className="font-semibold text-ink">Location:</dt>
              <dd className="min-w-0 break-words">{item.location_text}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="font-semibold text-ink">Date:</dt>
              <dd>{formatItemDate(item.item_date)}</dd>
            </div>
          </dl>
          <Link
            className="mt-5 inline-flex min-h-11 items-center justify-center rounded-lg border border-primary px-4 py-2.5 text-sm font-semibold text-primary transition hover:bg-light focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            to={`/items/${encodeURIComponent(item.item_id)}`}
          >
            View details
          </Link>
        </div>
      </article>
    </li>
  )
}

function BrowseLoading() {
  return (
    <div aria-label="Loading items" className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3" role="status">
      {Array.from({ length: 6 }, (_, index) => (
        <div className="overflow-hidden rounded-2xl bg-white shadow-sm" key={index}>
          <div className="aspect-[16/10] animate-pulse bg-primary/10" />
          <div className="space-y-3 p-5">
            <div className="h-5 w-2/3 animate-pulse rounded bg-primary/10" />
            <div className="h-4 w-full animate-pulse rounded bg-primary/10" />
            <div className="h-11 animate-pulse rounded-lg bg-primary/10" />
          </div>
        </div>
      ))}
      <span className="sr-only">Loading items…</span>
    </div>
  )
}

function paginationPages(current, total) {
  const start = Math.max(1, Math.min(current - 2, total - 4))
  const end = Math.min(total, Math.max(5, current + 2))
  return Array.from({ length: Math.max(0, end - start + 1) }, (_, index) => start + index)
}

function BrowseItemsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const queryString = searchParams.toString()
  const urlSearch = searchParams.get('q') || ''
  const [searchValue, setSearchValue] = useState(urlSearch)
  const [items, setItems] = useState([])
  const [pagination, setPagination] = useState({ page: 1, page_size: 12, total: 0, total_pages: 0 })
  const [loading, setLoading] = useState(true)
  const [pageError, setPageError] = useState('')
  const [retryKey, setRetryKey] = useState(0)
  const requestIdRef = useRef(0)

  useEffect(() => {
    // Browser back/forward changes the URL outside this controlled input.
    // oxlint-disable-next-line react/set-state-in-effect
    setSearchValue(urlSearch)
  }, [urlSearch])

  useEffect(() => {
    if (searchValue === urlSearch) return undefined
    const timeout = window.setTimeout(() => {
      const next = new URLSearchParams(queryString)
      if (searchValue.trim()) next.set('q', searchValue.trim())
      else next.delete('q')
      next.delete('page')
      setSearchParams(next, { replace: true })
    }, 350)
    return () => window.clearTimeout(timeout)
  }, [queryString, searchValue, setSearchParams, urlSearch])

  useEffect(() => {
    const controller = new AbortController()
    const requestId = ++requestIdRef.current
    const params = Object.fromEntries(new URLSearchParams(queryString))
    // This effect owns the complete lifecycle of the request it starts.
    // oxlint-disable-next-line react/set-state-in-effect
    setLoading(true)
    setPageError('')

    itemsApi.list(params, controller.signal)
      .then((payload) => {
        if (requestId !== requestIdRef.current) return
        if (
          payload.pagination.total_pages > 0 &&
          payload.pagination.page > payload.pagination.total_pages
        ) {
          const next = new URLSearchParams(queryString)
          next.set('page', String(payload.pagination.total_pages))
          setSearchParams(next, { replace: true })
          return
        }
        setItems(payload.items)
        setPagination(payload.pagination)
      })
      .catch((error) => {
        if (error.name !== 'AbortError' && requestId === requestIdRef.current) {
          setPageError(error.message || 'Could not load items. Please try again.')
        }
      })
      .finally(() => {
        if (requestId === requestIdRef.current) setLoading(false)
      })

    return () => controller.abort()
  }, [queryString, retryKey, setSearchParams])

  function setFilter(name, value, { replace = false } = {}) {
    const next = new URLSearchParams(queryString)
    if (value) next.set(name, value)
    else next.delete(name)
    next.delete('page')
    setSearchParams(next, { replace })
  }

  function goToPage(page) {
    const next = new URLSearchParams(queryString)
    if (page > 1) next.set('page', String(page))
    else next.delete('page')
    setSearchParams(next)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function clearFilters() {
    setSearchValue('')
    setSearchParams({})
  }

  const hasFilters = Boolean(
    urlSearch ||
    searchParams.get('report_type') ||
    searchParams.get('category') ||
    searchParams.get('location_text')
  )

  return (
    <WorkspaceLayout>
      <section className="user-page">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Campus lost and found</p>
        <div className="user-page-title mt-2 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-deep sm:text-4xl">Browse items</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-ink/70">
              Search active lost and found reports shared by the NCF community.
            </p>
          </div>
          <p aria-live="polite" className="text-sm font-semibold text-ink/70">
            {!loading && !pageError ? `${pagination.total} ${pagination.total === 1 ? 'item' : 'items'} found` : ''}
          </p>
        </div>

        <div className="browse-filter-panel rounded-2xl border border-ink/10 bg-white p-4 shadow-sm sm:p-5">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <div className="md:col-span-2 xl:col-span-1">
              <label className="mb-2 block text-sm font-semibold text-ink" htmlFor="browse-search">Search</label>
              <input
                className={controlClass(false)}
                id="browse-search"
                maxLength={100}
                onChange={(event) => setSearchValue(event.target.value)}
                placeholder="Title or description"
                type="search"
                value={searchValue}
              />
            </div>
            <div>
              <span className="mb-2 block text-sm font-semibold text-ink" id="browse-type-label">Report type</span>
              <div aria-labelledby="browse-type-label" className="flex min-h-12 rounded-lg bg-light p-1" role="group">
                {[["", 'All'], ['lost', 'Lost'], ['found', 'Found']].map(([value, label]) => {
                  const selected = (searchParams.get('report_type') || '') === value
                  return <button aria-pressed={selected} className={`flex-1 rounded-md px-2 text-sm font-semibold ${selected ? 'border border-ink/10 bg-white text-deep' : 'text-ink/65'}`} key={label} onClick={() => setFilter('report_type', value)} type="button">{label}</button>
                })}
              </div>
            </div>
            <div>
              <label className="mb-2 block text-sm font-semibold text-ink" htmlFor="browse-category">Category</label>
              <select
                className={controlClass(false)}
                id="browse-category"
                onChange={(event) => setFilter('category', event.target.value)}
                value={searchParams.get('category') || ''}
              >
                <option value="">All categories</option>
                {ITEM_CATEGORIES.map((category) => (
                  <option key={category} value={category}>{category}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-2 block text-sm font-semibold text-ink" htmlFor="browse-location">Location</label>
              <input
                className={controlClass(false)}
                id="browse-location"
                maxLength={200}
                onChange={(event) => setFilter('location_text', event.target.value, { replace: true })}
                placeholder="e.g. Library"
                value={searchParams.get('location_text') || ''}
              />
            </div>
          </div>
          {hasFilters && (
            <button
              className="mt-4 rounded-sm text-sm font-semibold text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
              onClick={clearFilters}
              type="button"
            >
              Clear all filters
            </button>
          )}
        </div>

        {loading ? (
          <BrowseLoading />
        ) : pageError ? (
          <div className="mt-6 rounded-2xl border border-red-200 bg-white p-8 text-center shadow-sm" role="alert">
            <h2 className="text-xl font-bold text-deep">Items could not be loaded</h2>
            <p className="mt-2 text-sm text-red-800">{pageError}</p>
            <button
              className="mt-5 rounded-lg bg-primary px-5 py-3 text-sm font-semibold text-white hover:bg-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              onClick={() => setRetryKey((value) => value + 1)}
              type="button"
            >
              Try again
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="mt-6 rounded-2xl bg-white p-8 text-center shadow-sm sm:p-12">
            <h2 className="text-xl font-bold text-deep">No matching items found</h2>
            <p className="mt-2 text-sm text-ink/70">Try another keyword or clear the current filters.</p>
            <button
              className="mt-5 rounded-lg border border-primary px-5 py-3 text-sm font-semibold text-primary hover:bg-light focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              onClick={clearFilters}
              type="button"
            >
              Clear filters
            </button>
          </div>
        ) : (
          <>
            <ul className="user-item-grid mt-6 grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
              {items.map((item) => <BrowseItemCard item={item} key={item.item_id} />)}
            </ul>
            {pagination.total_pages > 1 && (
              <nav aria-label="Item pages" className="mt-8 flex flex-wrap items-center justify-center gap-2">
                <button
                  className="min-h-11 rounded-lg border border-ink/20 bg-white px-4 text-sm font-semibold text-ink disabled:cursor-not-allowed disabled:opacity-45"
                  disabled={pagination.page <= 1}
                  onClick={() => goToPage(pagination.page - 1)}
                  type="button"
                >
                  Previous
                </button>
                {paginationPages(pagination.page, pagination.total_pages).map((page) => (
                  <button
                    aria-current={page === pagination.page ? 'page' : undefined}
                    className={`min-h-11 min-w-11 rounded-lg px-3 text-sm font-bold ${
                      page === pagination.page ? 'bg-primary text-white' : 'border border-ink/20 bg-white text-ink'
                    }`}
                    key={page}
                    onClick={() => goToPage(page)}
                    type="button"
                  >
                    {page}
                  </button>
                ))}
                <button
                  className="min-h-11 rounded-lg border border-ink/20 bg-white px-4 text-sm font-semibold text-ink disabled:cursor-not-allowed disabled:opacity-45"
                  disabled={pagination.page >= pagination.total_pages}
                  onClick={() => goToPage(pagination.page + 1)}
                  type="button"
                >
                  Next
                </button>
              </nav>
            )}
          </>
        )}
      </section>
    </WorkspaceLayout>
  )
}

function ItemDetailsPage() {
  const { id } = useParams()
  const { user } = useAuth()
  const { confirm, confirmationDialog } = useConfirmDialog()
  const [item, setItem] = useState(null)
  const [loading, setLoading] = useState(true)
  const [pageError, setPageError] = useState('')
  const [notFound, setNotFound] = useState(false)
  const [retryKey, setRetryKey] = useState(0)
  const [claimNotice, setClaimNotice] = useState('')
  const [claimOpen, setClaimOpen] = useState(false)
  const [proof, setProof] = useState('')
  const [proofError, setProofError] = useState('')
  const [submittingClaim, setSubmittingClaim] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    // This effect owns the complete lifecycle of the request it starts.
    // oxlint-disable-next-line react/set-state-in-effect
    setLoading(true)
    setPageError('')
    setNotFound(false)
    setClaimNotice('')
    setClaimOpen(false)
    setProof('')
    setProofError('')

    itemsApi.get(id, controller.signal)
      .then(({ item: result }) => setItem(result))
      .catch((error) => {
        if (error.name === 'AbortError') return
        if (error.status === 404) setNotFound(true)
        else setPageError(error.message || 'Could not load this item. Please try again.')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })

    return () => controller.abort()
  }, [id, retryKey])

  async function submitClaim(event) {
    event.preventDefault()
    const cleanProof = proof.trim()
    if (!cleanProof) {
      setProofError('Describe private details that prove this item is yours.')
      return
    }
    if (cleanProof.length > 1000) {
      setProofError('Use 1000 characters or fewer.')
      return
    }
    const accepted = await confirm({
      title: 'Submit this claim?',
      message: 'Your private ownership proof will be sent securely to administrators for review.',
      confirmLabel: 'Submit claim',
    })
    if (!accepted) return
    setSubmittingClaim(true)
    setProofError('')
    setClaimNotice('')
    try {
      await itemsApi.submitClaim(id, cleanProof)
      setItem((current) => ({ ...current, can_claim: false, has_claim: true }))
      setClaimOpen(false)
      setProof('')
      setClaimNotice('Claim submitted privately. Track the decision in My Claims.')
    } catch (error) {
      setProofError(error.fieldErrors?.proof_description || '')
      setClaimNotice(error.message || 'Could not submit your claim.')
    } finally {
      setSubmittingClaim(false)
    }
  }

  if (loading) {
    return (
      <WorkspaceLayout>
        <div className="grid gap-6 rounded-2xl bg-white p-5 shadow-sm md:grid-cols-2 md:p-8" role="status">
          <div className="aspect-square animate-pulse rounded-xl bg-primary/10" />
          <div className="space-y-4 py-3">
            <div className="h-8 w-2/3 animate-pulse rounded bg-primary/10" />
            <div className="h-24 animate-pulse rounded bg-primary/10" />
          </div>
          <span className="sr-only">Loading item details…</span>
        </div>
      </WorkspaceLayout>
    )
  }

  if (notFound || pageError) {
    return (
      <WorkspaceLayout>
        <section className="mx-auto max-w-2xl rounded-2xl bg-white p-8 text-center shadow-sm">
          <h1 className="text-2xl font-bold text-deep">{notFound ? 'Item not found' : 'Item could not be loaded'}</h1>
          <p className="mt-3 text-sm leading-6 text-ink/70">
            {notFound ? 'This item may have been returned, archived, or removed.' : pageError}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {!notFound && (
              <button className="rounded-lg bg-primary px-5 py-3 text-sm font-semibold text-white" onClick={() => setRetryKey((value) => value + 1)} type="button">
                Try again
              </button>
            )}
            <Link className="rounded-lg border border-primary px-5 py-3 text-sm font-semibold text-primary" to="/browse">Back to browse</Link>
          </div>
        </section>
      </WorkspaceLayout>
    )
  }

  return (
    <WorkspaceLayout>
      {confirmationDialog}
      <Link className="inline-flex rounded-sm text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary" to="/browse">
        ← Back to browse
      </Link>
      <article className="mt-5 grid gap-7 overflow-hidden rounded-2xl border border-ink/10 bg-white p-5 shadow-sm md:grid-cols-2 md:p-8 lg:gap-10">
        <ItemPhoto className="aspect-square w-full rounded-xl" item={item} />
        <div className="min-w-0 py-1">
          <div className="flex flex-wrap items-center gap-2">
            <ReportTypeBadge type={item.report_type} />
            <PublicStatusBadge item={item} />
          </div>
          <h1 className="mt-4 break-words text-3xl font-bold tracking-tight text-deep">{item.title}</h1>
          <p className="mt-4 whitespace-pre-wrap break-words text-sm leading-7 text-ink/75">{item.description}</p>

          <dl className="mt-7 grid gap-5 border-y border-ink/10 py-6 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-bold uppercase tracking-[0.14em] text-ink/55">Category</dt>
              <dd className="mt-1.5 break-words text-sm font-semibold text-ink">{item.category}</dd>
            </div>
            <div>
              <dt className="text-xs font-bold uppercase tracking-[0.14em] text-ink/55">Approximate location</dt>
              <dd className="mt-1.5 break-words text-sm font-semibold text-ink">{item.location_text}</dd>
            </div>
            <div>
              <dt className="text-xs font-bold uppercase tracking-[0.14em] text-ink/55">Date reported for</dt>
              <dd className="mt-1.5 text-sm font-semibold text-ink">{formatItemDate(item.item_date)}</dd>
            </div>
            <div>
              <dt className="text-xs font-bold uppercase tracking-[0.14em] text-ink/55">Reported by</dt>
              <dd className="mt-1.5 text-sm font-semibold text-ink">{item.reporter_label}</dd>
            </div>
          </dl>

          {item.pending_handover && (
            <p className="mt-6 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900">
              Pending handover — an approved claim is being completed.
            </p>
          )}
          {item.is_reporter && (
            <p className="mt-6 rounded-lg bg-light px-4 py-3 text-sm font-semibold text-primary">You reported this item.</p>
          )}
          {item.can_claim && user && (
            <button
              className="mt-6 min-h-12 w-full rounded-lg bg-primary px-5 py-3 text-sm font-semibold text-white transition hover:bg-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              onClick={() => { setClaimOpen(true); setClaimNotice('') }}
              type="button"
            >
              Claim this item
            </button>
          )}
          {item.has_claim && (
            <p className="mt-6 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900">
              You already have an open claim for this item. <Link className="underline underline-offset-4" to="/my-claims">View My Claims</Link>.
            </p>
          )}
          {claimOpen && (
            <form className="mt-6 rounded-xl border border-primary/20 bg-light p-4" onSubmit={submitClaim}>
              <label className="block text-sm font-bold text-ink" htmlFor="ownership-proof">Private ownership proof</label>
              <p className="mt-1 text-xs leading-5 text-ink/60">Describe identifying marks, contents, or another detail that is not visible in the public report. Only you and administrators can see this.</p>
              <textarea aria-describedby={proofError ? 'ownership-proof-error' : 'ownership-proof-hint'} aria-invalid={Boolean(proofError)} className={`mt-3 min-h-32 w-full resize-y rounded-lg border bg-white px-3 py-2 outline-none focus-visible:ring-2 focus-visible:ring-primary/25 ${proofError ? 'border-red-500' : 'border-ink/20'}`} id="ownership-proof" maxLength={1000} onChange={(event) => { setProof(event.target.value); setProofError('') }} value={proof} />
              <p className="mt-1 text-xs text-ink/55" id="ownership-proof-hint">{proof.length}/1000 characters</p>
              {proofError && <p className="mt-2 text-sm text-red-700" id="ownership-proof-error">{proofError}</p>}
              <div className="mt-4 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                <button className="min-h-11 rounded-lg border border-ink/20 px-4 text-sm font-semibold" disabled={submittingClaim} onClick={() => { setClaimOpen(false); setProofError('') }} type="button">Cancel</button>
                <button className="min-h-11 rounded-lg bg-primary px-4 text-sm font-bold text-white disabled:opacity-60" disabled={submittingClaim} type="submit">{submittingClaim ? 'Submitting…' : 'Submit claim'}</button>
              </div>
            </form>
          )}
          {!user && item.report_type === 'found' && !item.pending_handover && (
            <p className="mt-6 text-sm text-ink/70">
              <Link className="font-semibold text-primary underline underline-offset-4" to="/login">Sign in</Link> to claim this item.
            </p>
          )}
          {claimNotice && <p className="mt-3 text-sm text-ink/70" role="status">{claimNotice}</p>}

          <p className="mt-6 text-xs leading-5 text-ink/55">
            Personal contact details and ownership proof are never displayed publicly.
          </p>
        </div>
      </article>
    </WorkspaceLayout>
  )
}

export { BrowseItemsPage, ItemDetailsPage, MyClaimsPage, MyReportsPage, ReportItemPage }
