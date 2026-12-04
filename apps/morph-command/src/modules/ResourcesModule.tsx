// apps/morph-command/src/modules/ResourcesModule.tsx
import { useState, useEffect, useCallback } from 'react'
import { useEventBus } from '@morphos/core'
import type { EventBus } from '@morphos/core'
import { commandStore } from '../data'
import type { CommandEventMap, Resource } from '../data'

interface ResourcesModuleProps {
  bus?: EventBus<CommandEventMap>
}

const NO_OP_BUS: EventBus<CommandEventMap> = {
  emit: () => {},
  subscribe: () => () => {},
  unsubscribe: () => {},
  destroy: () => {},
}

const STATUS_COLORS: Record<string, string> = {
  available:   'bg-emerald-400/10 text-emerald-200 ring-emerald-300/25',
  deployed:    'bg-sky-400/10 text-sky-200 ring-sky-300/25',
  unavailable: 'bg-slate-500/10 text-slate-300 ring-slate-400/20',
}

function TypeIcon({ type }: { type: string }) {
  const common = {
    viewBox: '0 0 20 20',
    className: 'h-5 w-5',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.5,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  }
  if (type === 'personnel') {
    return (
      <svg {...common} role="img" aria-label={type}>
        <circle cx="10" cy="6.5" r="3" />
        <path d="M4 17c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5" />
      </svg>
    )
  }
  if (type === 'vehicle') {
    return (
      <svg {...common} role="img" aria-label={type}>
        <rect x="2.5" y="6" width="11" height="7" rx="1.5" />
        <path d="M13.5 8.5h2.5l1.5 2.5V13h-4" />
        <circle cx="6" cy="14.5" r="1.5" />
        <circle cx="14.5" cy="14.5" r="1.5" />
      </svg>
    )
  }
  if (type === 'equipment') {
    return (
      <svg {...common} role="img" aria-label={type}>
        <path d="M12.5 3.5a3.5 3.5 0 0 0-3.3 4.6L3.5 13.8l2.7 2.7 5.7-5.7a3.5 3.5 0 0 0 4.6-3.3l-2.2 2.2-2.3-.6-.6-2.3 2.2-2.2c-.4-.1-.7-.1-1.1-.1z" />
      </svg>
    )
  }
  return (
    <svg {...common} role="img" aria-label={type}>
      <rect x="3.5" y="5" width="13" height="11" rx="1.5" />
    </svg>
  )
}

export function ResourcesModule({ bus }: ResourcesModuleProps) {
  const [resources, setResources] = useState<Resource[]>(
    () => commandStore.getState().resources
  )

  useEffect(() => {
    return commandStore.subscribe(() => {
      setResources(commandStore.getState().resources)
    })
  }, [])

  const handleAssigned = useCallback(() => {
    setResources(commandStore.getState().resources)
  }, [])

  useEventBus(bus ?? NO_OP_BUS, 'ResourceAssigned', handleAssigned)

  // Display-only values derived from current resources and incidents.
  const deployed = resources.filter(r => r.status === 'deployed').length
  const available = resources.filter(r => r.status === 'available').length
  const titles = new Map(commandStore.getState().incidents.map(i => [i.id, i.title]))

  return (
    <section aria-label="Resources" className="morph-panel flex h-full flex-col overflow-hidden">
      <header className="flex items-center justify-between gap-3 border-b border-white/5 px-5 py-2.5">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">Resources</h2>
          <p className="text-xs text-slate-400">
            {deployed} deployed · {available} available
          </p>
        </div>
      </header>
      <ul className="flex-1 space-y-1.5 p-3">
        {resources.map(r => (
          <li
            key={r.id}
            className="flex items-center gap-3 rounded-xl border border-white/5 bg-white/[0.02] px-3 py-1.5"
            aria-label={`Resource: ${r.name}, type ${r.type}, status ${r.status}`}
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/5 text-slate-300">
              <TypeIcon type={r.type} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-slate-100">{r.name}</p>
              {r.assignedTo && (
                <p className="truncate text-xs text-slate-400">
                  Assigned: {titles.get(r.assignedTo) ?? r.assignedTo}
                </p>
              )}
            </div>
            <span
              className={`morph-pill ring-1 ring-inset ${STATUS_COLORS[r.status] ?? ''}`}
              aria-label={`Status: ${r.status}`}
            >
              {r.status}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
