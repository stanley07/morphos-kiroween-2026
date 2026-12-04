// apps/morph-retail/src/modules/BalancesModule.tsx
import { useState, useEffect, useCallback } from 'react'
import { useEventBus } from '@morphos/core'
import type { EventBus } from '@morphos/core'
import { retailStore } from '../data'
import type { RetailEventMap, RetailSummary } from '../data'

interface BalancesModuleProps {
  bus?: EventBus<RetailEventMap>
}

const NO_OP_BUS: EventBus<RetailEventMap> = {
  emit: () => {},
  subscribe: () => () => {},
  unsubscribe: () => {},
  destroy: () => {},
}

function usd(value: number): string {
  return value.toLocaleString('en-US', { style: 'currency', currency: 'USD' })
}

export function BalancesModule({ bus }: BalancesModuleProps) {
  const [summary, setSummary] = useState<RetailSummary>(
    () => retailStore.getState().summary
  )

  useEffect(() => {
    return retailStore.subscribe(() => {
      setSummary(retailStore.getState().summary)
    })
  }, [])

  const handleSale = useCallback(() => {
    setSummary(retailStore.getState().summary)
  }, [])

  useEventBus(bus ?? NO_OP_BUS, 'SaleRecorded', handleSale)

  // Display-only values derived from recorded sales.
  const unitsSold = retailStore.getState().sales.reduce((sum, sale) => sum + sale.quantity, 0)
  const averageSale = summary.totalSales > 0 ? summary.totalRevenue / summary.totalSales : null
  const lowCount = summary.lowStockAlerts.length

  return (
    <section aria-label="Sales Summary" className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <div className="morph-kpi morph-kpi--primary">
        <span className="morph-kpi-label text-cyan-200">Total Revenue</span>
        <span
          className="morph-kpi-value"
          aria-label={`Total revenue: ${summary.totalRevenue.toLocaleString('en-US', { style: 'currency', currency: 'USD' })}`}
        >
          {summary.totalRevenue.toLocaleString('en-US', { style: 'currency', currency: 'USD' })}
        </span>
        <span className="morph-kpi-caption">Simulated sales since this session started</span>
      </div>
      <div className="morph-kpi">
        <span className="morph-kpi-label">Total Sales</span>
        <span className="morph-kpi-value" aria-label={`Total sales: ${summary.totalSales}`}>
          {summary.totalSales}
        </span>
        <span className="morph-kpi-caption">{unitsSold} units sold</span>
      </div>
      <div className="morph-kpi">
        <span className="morph-kpi-label">Average Sale</span>
        <span className="morph-kpi-value">{averageSale !== null ? usd(averageSale) : '—'}</span>
        <span className="morph-kpi-caption">Revenue ÷ recorded sales</span>
      </div>
      <div className={`morph-kpi ${lowCount > 0 ? 'morph-kpi--warn' : ''}`}>
        <span className="morph-kpi-label">Low Stock Alerts</span>
        <span
          className={`morph-kpi-value ${lowCount > 0 ? 'text-amber-300' : 'text-emerald-300'}`}
          aria-label={`Low stock alerts: ${summary.lowStockAlerts.length}`}
        >
          {summary.lowStockAlerts.length}
        </span>
        <span className="morph-kpi-caption">{lowCount > 0 ? 'Items below alert threshold' : 'All lines healthy'}</span>
      </div>
    </section>
  )
}
