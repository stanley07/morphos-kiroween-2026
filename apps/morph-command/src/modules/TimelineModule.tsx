// apps/morph-command/src/modules/TimelineModule.tsx
import { useState, useEffect, useCallback } from 'react'
import { useEventBus } from '@morphos/core'
import type { EventBus } from '@morphos/core'
import { commandStore } from '../data'
import type { CommandEventMap, ActivityEntry } from '../data'

interface TimelineModuleProps {
  bus?: EventBus<CommandEventMap>
}

const NO_OP_BUS: EventBus<CommandEventMap> = {
  emit: () => {},
  subscribe: () => () => {},
  unsubscribe: () => {},
  destroy: () => {},
}

function formatTimestamp(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  } catch {
    return iso
  }
}

export function TimelineModule({ bus }: TimelineModuleProps) {
  const [entries, setEntries] = useState<ActivityEntry[]>(
    () => [...commandStore.getState().activity]
  )

  useEffect(() => {
    return commandStore.subscribe(() => {
      setEntries([...commandStore.getState().activity])
    })
  }, [])

  const handleUpdate = useCallback(() => {
    setEntries([...commandStore.getState().activity])
  }, [])

  useEventBus(bus ?? NO_OP_BUS, 'IncidentUpdated', handleUpdate)

  // Display-only lookup of incident names for each entry.
  const titles = new Map(commandStore.getState().incidents.map(i => [i.id, i.title]))

  return (
    <section aria-label="Activity Timeline" className="morph-panel flex max-h-56 flex-col overflow-hidden">
      <header className="flex items-center justify-between gap-3 border-b border-white/5 px-5 py-2.5">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
          Activity Timeline
        </h3>
        <span className="text-xs text-slate-400">{entries.length} entries · newest first</span>
      </header>
      {entries.length === 0 ? (
        <p className="px-5 py-3 text-sm text-slate-400">No activity recorded yet.</p>
      ) : (
        <ol aria-live="polite" className="min-h-0 flex-1 divide-y divide-white/5 overflow-auto">
          {entries.map((entry, index) => (
            <li
              key={entry.id}
              className={`flex items-center gap-4 px-5 py-1.5 ${index === 0 ? 'morph-flash' : ''}`}
              aria-label={`Activity: ${entry.action} at ${formatTimestamp(entry.timestamp)}`}
            >
              <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-amber-400/80" />
              <time className="w-24 shrink-0 font-mono text-xs tabular-nums text-slate-400" dateTime={entry.timestamp}>
                {formatTimestamp(entry.timestamp)}
              </time>
              <p className="min-w-0 flex-1 truncate text-sm">
                <span className="font-medium text-slate-100">{titles.get(entry.incidentId) ?? entry.incidentId}</span>
                <span className="text-slate-400"> — {entry.action}</span>
              </p>
              <span className="shrink-0 font-mono text-[11px] text-slate-400">{entry.actorId}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
