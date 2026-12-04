// apps/morph-retail/src/modules/SalesModule.tsx
import { useState, useCallback } from 'react'
import type { EventBus } from '@morphos/core'
import { retailStore } from '../data'
import type { RetailEventMap } from '../data'

interface SalesModuleProps {
  bus?: EventBus<RetailEventMap>
}

let saleCounter = 0

function usd(value: number): string {
  return value.toLocaleString('en-US', { style: 'currency', currency: 'USD' })
}

export function SalesModule({ bus }: SalesModuleProps) {
  const [productId, setProductId] = useState('')
  const [quantity, setQuantity] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [lastSale, setLastSale] = useState<string | null>(null)

  const products = retailStore.getState().products

  const handleSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault()
      setError(null)
      setLastSale(null)

      if (!productId) {
        setError('Select an item.')
        return
      }
      const qty = parseInt(quantity, 10)
      if (!Number.isInteger(qty) || qty < 1) {
        setError('Quantity must be a positive whole number.')
        return
      }

      const product = products.find(p => p.id === productId)
      if (!product) {
        setError('Selected item no longer exists.')
        return
      }
      if (product.stockLevel < qty) {
        setError(`Only ${product.stockLevel} units available.`)
        return
      }

      saleCounter++
      const saleId = `sale-${String(saleCounter).padStart(4, '0')}`
      const totalValue = product.price * qty

      const result = retailStore.dispatch({
        type: 'SaleRecorded',
        payload: { saleId, productId, quantity: qty, totalValue },
      })

      if (!result.ok) {
        setError(result.error.message)
        return
      }

      bus?.emit('SaleRecorded', { saleId, productId, quantity: qty, totalValue })
      bus?.emit('StockUpdated', {
        productId,
        newLevel: retailStore.getState().products.find(p => p.id === productId)?.stockLevel ?? 0,
      })

      setLastSale(`Sold ${qty}× ${product.name} for ${totalValue.toLocaleString('en-US', { style: 'currency', currency: 'USD' })}`)
      setProductId('')
      setQuantity('')
    },
    [productId, quantity, products, bus]
  )

  // Display-only preview of the selected line. The recorded value is still
  // computed in handleSubmit above.
  const selected = products.find(p => p.id === productId)
  const previewQty = parseInt(quantity, 10)
  const previewTotal =
    selected !== undefined && Number.isInteger(previewQty) && previewQty > 0 ? selected.price * previewQty : null

  return (
    <section aria-label="Record Sale" className="morph-panel flex h-full flex-col overflow-hidden">
      <header className="flex items-center justify-between gap-3 border-b border-white/5 px-5 py-2.5">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">Record Sale</h2>
          <p className="text-xs text-slate-400">Simulated point-of-sale entry</p>
        </div>
        <span className="morph-pill border border-cyan-400/30 bg-cyan-400/10 uppercase text-cyan-200">POS</span>
      </header>
      <form onSubmit={handleSubmit} noValidate className="flex flex-1 flex-col gap-3 p-4">
        <div>
          <label htmlFor="sale-product" className="morph-label">
            Item
          </label>
          <select
            id="sale-product"
            aria-label="Select product to sell"
            value={productId}
            onChange={e => setProductId(e.target.value)}
            className="morph-input"
          >
            <option value="">— choose item —</option>
            {products.map(p => (
              <option key={p.id} value={p.id}>
                {p.name} (stock: {p.stockLevel})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="sale-quantity" className="morph-label">
            Quantity
          </label>
          <input
            id="sale-quantity"
            type="number"
            min="1"
            aria-label="Sale quantity"
            value={quantity}
            onChange={e => setQuantity(e.target.value)}
            className="morph-input tabular-nums"
            placeholder="e.g. 3"
          />
        </div>

        <dl className="grid grid-cols-2 gap-2 rounded-xl border border-white/5 bg-white/[0.02] p-2.5 text-xs">
          <div>
            <dt className="text-slate-400">Unit price</dt>
            <dd className="mt-0.5 text-sm font-semibold tabular-nums text-slate-100">
              {selected !== undefined ? usd(selected.price) : '—'}
            </dd>
          </div>
          <div>
            <dt className="text-slate-400">Available</dt>
            <dd className="mt-0.5 text-sm font-semibold tabular-nums text-slate-100">
              {selected !== undefined ? `${selected.stockLevel} units` : '—'}
            </dd>
          </div>
          <div className="col-span-2 border-t border-white/5 pt-2">
            <dt className="text-slate-400">Sale total</dt>
            <dd className="mt-0.5 text-base font-semibold tabular-nums text-cyan-200">
              {previewTotal !== null ? usd(previewTotal) : '—'}
            </dd>
          </div>
        </dl>

        {error && (
          <p
            role="alert"
            aria-live="assertive"
            className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-200"
          >
            {error}
          </p>
        )}

        {lastSale && (
          <p
            role="status"
            aria-live="polite"
            className="morph-flash rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-3 py-2 text-sm text-emerald-200"
          >
            ✓ {lastSale}
          </p>
        )}

        <button
          type="submit"
          aria-label="Submit sale"
          className="mt-auto w-full rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 py-2.5 text-sm font-semibold text-white shadow-lg shadow-blue-900/40 transition hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b1020]"
        >
          Record Sale
        </button>
      </form>
    </section>
  )
}
