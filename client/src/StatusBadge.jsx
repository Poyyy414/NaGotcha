const statusStyles = {
  'pending-review': ['Pending review', 'bg-amber-100 text-amber-950'],
  approved: ['Approved', 'bg-emerald-100 text-emerald-950'],
  rejected: ['Rejected', 'bg-red-100 text-red-900'],
  active: ['Active', 'bg-emerald-100 text-emerald-950'],
  archived: ['Archived', 'bg-slate-200 text-slate-900'],
  returned: ['Returned', 'bg-sky-100 text-sky-950'],
  'pending-handover': ['Pending handover', 'bg-amber-100 text-amber-950'],
  pending: ['Pending', 'bg-amber-100 text-amber-950'],
  'claim-approved': ['Claim approved', 'bg-emerald-100 text-emerald-950'],
  'claim-rejected': ['Claim rejected', 'bg-red-100 text-red-900'],
}

export function StatusBadge({ status, className = '' }) {
  const [label, colors] = statusStyles[status] || ['Unknown status', 'bg-slate-200 text-slate-900']
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold uppercase tracking-wide ${colors} ${className}`}>
      {label}
    </span>
  )
}
