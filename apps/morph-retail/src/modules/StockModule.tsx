// apps/morph-retail/src/modules/StockModule.tsx
import { useState, useEffect, useCallback } from 'react'
import { useEventBus } from '@morphos/core'
import type { EventBus } from '@morphos/core'
import { retailStore } from '../data'
import type { RetailEventMap, Product } from '../data'

interface StockModuleProps {
  bus?: EventBus<RetailEventMap>
}

function usd(value: number): string {
  return value.toLocaleString('en-US', { style: 'currency', currency: 'USD' })
}

export function StockModule({ bus }: StockModuleProps) {
  const [products, setProducts] = useState<Product[]>(
    () => retailStore.getState().products
  )

  // Re-read store on any store change
  useEffect(() => {
    return retailStore.subscribe(() => {
      setProducts(retailStore.getState().products)
    })
  }, [])

  // Also react to StockUpdated events on the bus
  const handleStockUpdated = useCallback(() => {
    setProducts(retailStore.getState().products)
  }, [])

  useEventBus(bus ?? { emit: () => {}, subscribe: () => () => {}, unsubscribe: () => {}, destroy: () => {} }, 'StockUpdated', handleStockUpdated)

  // Display-only values derived from the current inventory.
  const maxStock = products.reduce((max, p) => Math.max(max, p.stockLevel), 0)
  const lowCount = products.filter(p => p.stockLevel < p.alertThreshold).length
  const inventoryValue = products.reduce((sum, p) => sum + p.stockLevel * p.price, 0)

  return (
    <section aria-label="Inventory Stock" className="morph-panel flex h-full flex-col overflow-hidden">
      <header className="flex items-center justify-between gap-4 border-b border-white/5 px-5 py-2.5">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">Inventory</h2>
          <p className="text-xs text-slate-400">
            {products.length} SKUs · {lowCount} below alert threshold
          </p>
        </div>
        <div className="text-right">
          <p className="text-[11px] uppercase tracking-wider text-slate-400">Stock value at list price</p>
          <p className="text-sm font-semibold tabular-nums text-cyan-100">{usd(inventoryValue)}</p>
        </div>
      </header>
      <div className="flex-1 overflow-x-auto">
        <table className="w-full text-left text-sm text-slate-300" role="table" aria-label="Stock levels table">
          <thead className="bg-[#0c1222] text-[11px] uppercase tracking-wider text-slate-400">
            <tr>
              <th scope="col" className="px-5 py-2 font-medium">Item</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Stock</th>
              <th scope="col" className="w-40 px-3 py-2 font-medium">Level</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Unit Price</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Stock Value</th>
              <th scope="col" className="px-5 py-2 text-right font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {products.map(p => {
              const isLow = p.stockLevel < p.alertThreshold
              const width = maxStock > 0 ? Math.round((p.stockLevel / maxStock) * 100) : 0
              const marker = maxStock > 0 ? Math.min(100, Math.round((p.alertThreshold / maxStock) * 100)) : 0
              return (
                <tr key={p.id} className="transition-colors hover:bg-white/[0.03]">
                  <td className="px-5 py-2">
                    <div className="font-medium text-slate-100">{p.name}</div>
                    <div className="font-mono text-[11px] text-slate-400">{p.sku}</div>
                  </td>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums text-slate-100">{p.stockLevel}</td>
                  <td className="px-3 py-2">
                    <div aria-hidden="true" className="relative h-1.5 rounded-full bg-white/5">
                      <div
                        className={`h-full rounded-full ${isLow ? 'bg-gradient-to-r from-rose-500 to-amber-400' : 'bg-gradient-to-r from-cyan-400 to-blue-500'}`}
                        style={{ width: `${width}%` }}
                      />
                      <div className="absolute -top-1 h-3.5 w-px bg-slate-300/60" style={{ left: `${marker}%` }} />
                    </div>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{usd(p.price)}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-400">{usd(p.stockLevel * p.price)}</td>
                  <td className="px-5 py-2 text-right">
                    {isLow ? (
                      <span
                        className="morph-pill bg-rose-500/15 text-rose-200 ring-1 ring-inset ring-rose-400/30"
                        aria-label={`${p.name} stock is low`}
                      >
                        LOW
                      </span>
                    ) : (
                      <span
                        className="morph-pill bg-emerald-400/10 text-emerald-200 ring-1 ring-inset ring-emerald-300/25"
                        aria-label={`${p.name} stock is OK`}
                      >
                        OK
                      </span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="border-t border-white/5 px-5 py-1.5 text-[11px] text-slate-400">
        Bars show stock relative to the largest stock line. The tick marks each item's alert threshold.
      </p>
    </section>
  )
}
