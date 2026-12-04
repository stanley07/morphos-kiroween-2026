// apps/morph-command/src/modules/SeverityModule.tsx
import { useState, useEffect, useCallback } from 'react'
import { useEventBus } from '@morphos/core'
import type { EventBus } from '@morphos/core'
import { commandStore } from '../data'
import type { CommandEventMap, SeverityCounts, IncidentPriority } from '../data'

interface SeverityModuleProps {
  bus?: EventBus<CommandEventMap>
}

const NO_OP_BUS: EventBus<CommandEventMap> = {
  emit: () => {},
  subscribe: () => () => {},
  unsubscribe: () => {},
  destroy: () => {},
}

const PRIORITY_TIERS: { key: IncidentPriority; label: string; color: string; card: string; dot: string }[] = [
  { key: 'critical', label: 'Critical', color: 'text-red-300',    card: 'border-red-500/30 bg-red-500/[0.08]',       dot: 'bg-red-500' },
  { key: 'high',     label: 'High',     color: 'text-amber-300',  card: 'border-amber-400/25 bg-amber-400/[0.06]',   dot: 'bg-amber-400' },
  { key: 'medium',   label: 'Medium',   color: 'text-yellow-200', card: 'border-yellow-300/20 bg-yellow-300/[0.04]', dot: 'bg-yellow-300' },
  { key: 'low',      label: 'Low',      color: 'text-sky-200',    card: 'border-sky-400/20 bg-sky-400/[0.04]',       dot: 'bg-sky-400' },
]

export function SeverityModule({ bus }: SeverityModuleProps) {
  const [counts, setCounts] = useState<SeverityCounts>(
    () => commandStore.getState().severityCounts
  )

  useEffect(() => {
    return commandStore.subscribe(() => {
      setCounts(commandStore.getState().severityCounts)
    })
  }, [])

  const handleUpdate = useCallback(() => {
    setCounts(commandStore.getState().severityCounts)
  }, [])

  useEventBus(bus ?? NO_OP_BUS, 'IncidentUpdated', handleUpdate)

  const totalOpen = Object.values(counts).reduce((a, b) => a + b, 0)

  // Display-only status counts derived from the current incidents.
  const incidents = commandStore.getState().incidents
  const inProgress = incidents.filter(i => i.status === 'in-progress').length
  const resolved = incidents.filter(i => i.status === 'resolved').length

  return (
    <section aria-label="Severity Overview" className="grid grid-cols-3 gap-3 lg:grid-cols-6">
      <div className="morph-kpi border-amber-400/25">
        <span className="morph-kpi-label text-amber-200">Open Incidents</span>
        <span className="morph-kpi-value" aria-label={`Total open incidents: ${totalOpen}`}>
          {totalOpen}
        </span>
        <span className="morph-kpi-caption">
          {inProgress} in progress · {resolved} resolved
        </span>
      </div>
      {PRIORITY_TIERS.map(tier => (
        <div
          key={tier.key}
          className={`morph-kpi ${tier.card}`}
          aria-label={`${tier.label} priority: ${counts[tier.key]} open`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-[11px] font-semibold uppercase tracking-wider ${tier.color}`}>{tier.label}</span>
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${tier.dot} ${tier.key === 'critical' && counts[tier.key] > 0 ? 'morph-dot-live' : ''}`}
            />
          </div>
          <span className={`text-2xl font-semibold tabular-nums ${tier.color}`}>{counts[tier.key]}</span>
          <span className="morph-kpi-caption">open</span>
        </div>
      ))}
      <div className="morph-kpi">
        <span className="morph-kpi-label">In Progress</span>
        <span className="morph-kpi-value">{inProgress}</span>
        <span className="morph-kpi-caption">Active response</span>
      </div>
    </section>
  )
}
