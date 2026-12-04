// apps/morph-command/src/modules/IncidentsModule.tsx
import { useState, useEffect, useCallback } from 'react'
import type { EventBus } from '@morphos/core'
import { commandStore } from '../data'
import type { CommandEventMap, Incident, IncidentStatus } from '../data'

interface IncidentsModuleProps {
  bus?: EventBus<CommandEventMap>
}

const STATUS_OPTIONS: IncidentStatus[] = ['open', 'in-progress', 'resolved']

const PRIORITY_STYLES: Record<string, { stripe: string; badge: string }> = {
  critical: { stripe: 'bg-red-500', badge: 'bg-red-500/15 text-red-200 ring-red-400/30' },
  high:     { stripe: 'bg-amber-400', badge: 'bg-amber-400/15 text-amber-200 ring-amber-300/30' },
  medium:   { stripe: 'bg-yellow-300/80', badge: 'bg-yellow-300/10 text-yellow-100 ring-yellow-200/20' },
  low:      { stripe: 'bg-sky-400/80', badge: 'bg-sky-400/10 text-sky-100 ring-sky-300/20' },
}

const STATUS_COLORS: Record<string, string> = {
  open:          'bg-rose-500/10 text-rose-200 ring-rose-400/25',
  'in-progress': 'bg-amber-400/10 text-amber-200 ring-amber-300/25',
  resolved:      'bg-emerald-400/10 text-emerald-200 ring-emerald-300/25',
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
  } catch {
    return iso
  }
}

export function IncidentsModule({ bus }: IncidentsModuleProps) {
  const [incidents, setIncidents] = useState<Incident[]>(
    () => commandStore.getState().incidents
  )
  const [pendingStatus, setPendingStatus] = useState<Record<string, IncidentStatus>>({})
  const [feedback, setFeedback] = useState<Record<string, string>>({})

  useEffect(() => {
    return commandStore.subscribe(() => {
      setIncidents(commandStore.getState().incidents)
    })
  }, [])

  const handleUpdate = useCallback(
    (incident: Incident) => {
      const newStatus = pendingStatus[incident.id] ?? incident.status
      if (newStatus === incident.status) {
        setFeedback(f => ({ ...f, [incident.id]: 'No change.' }))
        return
      }

      const result = commandStore.dispatch({
        type: 'IncidentUpdated',
        payload: {
          incidentId: incident.id,
          oldStatus: incident.status,
          newStatus,
          actorId: 'operator',
        },
      })

      if (!result.ok) {
        setFeedback(f => ({ ...f, [incident.id]: result.error.message }))
        return
      }

      bus?.emit('IncidentUpdated', {
        incidentId: incident.id,
        oldStatus: incident.status,
        newStatus,
        actorId: 'operator',
      })

      setFeedback(f => ({ ...f, [incident.id]: `Updated to ${newStatus}` }))
      setPendingStatus(ps => {
        const next = { ...ps }
        delete next[incident.id]
        return next
      })
    },
    [pendingStatus, bus]
  )

  // Display-only counts derived from the current incidents.
  const openCount = incidents.filter(i => i.status === 'open').length

  return (
    <section aria-label="Active Incidents" className="morph-panel flex h-full flex-col overflow-hidden">
      <header className="flex items-center justify-between gap-4 border-b border-white/5 px-5 py-2.5">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">Incidents</h2>
          <p className="text-xs text-slate-400">
            {openCount} open · {incidents.length} tracked
          </p>
        </div>
        <span className="morph-pill border border-amber-400/30 bg-amber-400/10 uppercase text-amber-200">
          Operator
        </span>
      </header>
      <div className="flex-1 space-y-2 p-3">
        {incidents.map(inc => {
          const style = PRIORITY_STYLES[inc.priority]
          const message = feedback[inc.id]
          return (
            <article
              key={inc.id}
              className="relative flex items-center gap-4 overflow-hidden rounded-xl border border-white/5 bg-white/[0.02] py-2 pl-5 pr-3"
              aria-label={`Incident: ${inc.title}`}
            >
              <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1 ${style?.stripe ?? ''}`} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-slate-100">{inc.title}</p>
                <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                  {inc.id} · updated {formatTime(inc.updatedAt)}
                </p>
              </div>
              <span
                className={`morph-pill ring-1 ring-inset ${style?.badge ?? ''}`}
                aria-label={`Priority: ${inc.priority}`}
              >
                {inc.priority.toUpperCase()}
              </span>
              <span
                className={`morph-pill ring-1 ring-inset ${STATUS_COLORS[inc.status] ?? ''}`}
                aria-label={`Status: ${inc.status}`}
              >
                {inc.status}
              </span>
              <label htmlFor={`status-${inc.id}`} className="sr-only">
                Update status for {inc.title}
              </label>
              <select
                id={`status-${inc.id}`}
                aria-label={`New status for ${inc.title}`}
                value={pendingStatus[inc.id] ?? inc.status}
                onChange={e =>
                  setPendingStatus(ps => ({ ...ps, [inc.id]: e.target.value as IncidentStatus }))
                }
                className="morph-input is-command w-36 py-1.5 text-xs"
              >
                {STATUS_OPTIONS.map(s => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
              <button
                type="button"
                aria-label={`Apply status update for ${inc.title}`}
                onClick={() => handleUpdate(inc)}
                className="rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-1.5 text-xs font-semibold text-amber-100 transition hover:bg-amber-400/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
              >
                Update
              </button>
              <div className="w-32 shrink-0">
                {message && (
                  <span
                    role="status"
                    aria-live="polite"
                    className={`text-xs ${message.startsWith('Updated') ? 'text-emerald-300' : 'text-slate-400'}`}
                  >
                    {message}
                  </span>
                )}
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}
