// apps/morph-retail/src/modules/AlertsModule.tsx
import { useState, useEffect, useCallback } from 'react'
import { useEventBus } from '@morphos/core'
import type { EventBus } from '@morphos/core'
import { retailStore } from '../data'
import type { RetailEventMap, Product } from '../data'

interface AlertsModuleProps {
  bus?: EventBus<RetailEventMap>
}

const NO_OP_BUS: EventBus<RetailEventMap> = {
  emit: () => {},
  subscribe: () => () => {},
  unsubscribe: () => {},
  destroy: () => {},
}

export function AlertsModule({ bus }: AlertsModuleProps) {
  const getLowStock = (): Product[] =>
    retailStore.getState().products.filter(p => p.stockLevel < p.alertThreshold)

  const [alerts, setAlerts] = useState<Product[]>(getLowStock)

  useEffect(() => {
    return retailStore.subscribe(() => setAlerts(getLowStock()))
  }, [])

  const handleStockUpdate = useCallback(() => {
    setAlerts(getLowStock())
  }, [])

  useEventBus(bus ?? NO_OP_BUS, 'StockUpdated', handleStockUpdate)

  if (alerts.length === 0) {
    return (
      <section aria-label="Stock Alerts" className="morph-panel flex items-center gap-3 px-5 py-2">
        <span aria-hidden="true" className="h-2 w-2 rounded-full bg-emerald-400" />
        <p className="text-sm text-emerald-200" aria-live="polite">
          ✓ All stock levels are healthy.
        </p>
      </section>
    )
  }

  return (
    <section aria-label="Stock Alerts" className="morph-panel flex items-center gap-4 px-5 py-2">
      <div className="flex shrink-0 items-center gap-2">
        <span aria-hidden="true" className="morph-dot-live h-2 w-2 rounded-full bg-amber-400" />
        <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-200">
          Low Stock Alerts
        </h3>
        <span className="morph-pill bg-amber-400/15 text-amber-200">{alerts.length}</span>
      </div>
      <ul aria-live="polite" className="flex flex-1 flex-wrap gap-2">
        {alerts.map(p => {
          const pct = p.alertThreshold > 0 ? Math.min(100, Math.round((p.stockLevel / p.alertThreshold) * 100)) : 0
          return (
            <li
              key={p.id}
              className="flex items-center gap-3 rounded-lg border border-rose-400/25 bg-rose-500/[0.08] px-3 py-1.5 text-sm"
              aria-label={`Low stock: ${p.name}, ${p.stockLevel} remaining, threshold ${p.alertThreshold}`}
            >
              <span className="font-medium text-rose-100">{p.name}</span>
              <span className="text-xs tabular-nums text-rose-200/80">
                {p.stockLevel} / {p.alertThreshold}
              </span>
              <span aria-hidden="true" className="block h-1 w-12 rounded-full bg-white/10">
                <span className="block h-full rounded-full bg-rose-400" style={{ width: `${pct}%` }} />
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
