// apps/morph-retail/src/data/index.ts
import type { SimulatedDataStore, Result, StructuredError } from '@morphos/core'

// ─── Data model types ────────────────────────────────────────────────────────

export interface Product {
  id: string
  name: string
  sku: string
  stockLevel: number
  price: number
  alertThreshold: number
}

export interface SaleRecord {
  id: string
  productId: string
  quantity: number
  totalValue: number
  timestamp: string
}

export interface RetailSummary {
  totalSales: number
  totalRevenue: number
  lowStockAlerts: string[]
}

export interface RetailState {
  products: Product[]
  sales: SaleRecord[]
  summary: RetailSummary
}

// ─── Event types ─────────────────────────────────────────────────────────────

export interface SaleRecordedPayload {
  saleId: string
  productId: string
  quantity: number
  totalValue: number
}

export interface StockUpdatedPayload {
  productId: string
  newLevel: number
}

export type RetailEvent =
  | { type: 'SaleRecorded'; payload: SaleRecordedPayload }
  | { type: 'StockUpdated'; payload: StockUpdatedPayload }

export interface RetailEventMap {
  SaleRecorded: SaleRecordedPayload
  StockUpdated: StockUpdatedPayload
}

// ─── Seed data ────────────────────────────────────────────────────────────────
// 8 fictional items, 3 start below alertThreshold

const SEED_PRODUCTS: Product[] = [
  { id: 'prod-001', name: 'Arc Wireless Keyboard', sku: 'ELEC-KBD-001', stockLevel: 42, price: 89.99, alertThreshold: 10 },
  { id: 'prod-002', name: 'Volta USB-C Hub',       sku: 'ELEC-HUB-002', stockLevel: 7,  price: 49.99, alertThreshold: 10 },
  { id: 'prod-003', name: 'Drift Running Jacket',  sku: 'APRL-JKT-003', stockLevel: 18, price: 129.00, alertThreshold: 5 },
  { id: 'prod-004', name: 'Nomad Trail Boots',     sku: 'APRL-BTS-004', stockLevel: 3,  price: 219.00, alertThreshold: 8 },
  { id: 'prod-005', name: 'Harvest Granola Mix',   sku: 'FOOD-GRN-005', stockLevel: 150,price: 8.99,  alertThreshold: 20 },
  { id: 'prod-006', name: 'Meridian Coffee Blend', sku: 'FOOD-COF-006', stockLevel: 4,  price: 18.50, alertThreshold: 15 },
  { id: 'prod-007', name: 'Forge Hex Key Set',     sku: 'TOOL-HEX-007', stockLevel: 55, price: 24.99, alertThreshold: 10 },
  { id: 'prod-008', name: 'Apex Cordless Drill',   sku: 'TOOL-DRL-008', stockLevel: 11, price: 189.00, alertThreshold: 5 },
]

// ─── Helper ───────────────────────────────────────────────────────────────────

function computeSummary(products: Product[], sales: SaleRecord[]): RetailSummary {
  const totalSales = sales.length
  const totalRevenue = sales.reduce((acc, s) => acc + s.totalValue, 0)
  const lowStockAlerts = products
    .filter(p => p.stockLevel < p.alertThreshold)
    .map(p => p.id)
  return { totalSales, totalRevenue, lowStockAlerts }
}

function deepCloneProducts(products: Product[]): Product[] {
  return products.map(p => ({ ...p }))
}

// ─── Store factory ────────────────────────────────────────────────────────────

function createRetailStore(): SimulatedDataStore<RetailState, RetailEvent> {
  let products: Product[] = deepCloneProducts(SEED_PRODUCTS)
  let sales: SaleRecord[] = []
  const listeners = new Set<() => void>()
  let saleCounter = 0

  function notify() {
    for (const l of listeners) l()
  }

  function seed() {
    products = deepCloneProducts(SEED_PRODUCTS)
    sales = []
    saleCounter = 0
  }

  return {
    initialize() {
      seed()
      notify()
    },

    getState(): Readonly<RetailState> {
      return Object.freeze({
        products: products.map(p => ({ ...p })),
        sales: sales.map(s => ({ ...s })),
        summary: computeSummary(products, sales),
      })
    },

    dispatch(event: RetailEvent): Result<RetailState, StructuredError> {
      if (event.type === 'SaleRecorded') {
        const { saleId, productId, quantity, totalValue } = event.payload
        const idx = products.findIndex(p => p.id === productId)
        if (idx === -1) {
          return {
            ok: false,
            error: {
              code: 'REFERENTIAL_INTEGRITY',
              message: `Product '${productId}' does not exist`,
              fields: { productId: ['Unknown product id'] },
            },
          }
        }
        const product = products[idx]!
        const newLevel = product.stockLevel - quantity
        products[idx] = { ...product, stockLevel: newLevel }
        saleCounter++
        sales.push({ id: saleId, productId, quantity, totalValue, timestamp: new Date().toISOString() })
        notify()
        return { ok: true, value: this.getState() as RetailState }
      }

      if (event.type === 'StockUpdated') {
        const { productId, newLevel } = event.payload
        const idx = products.findIndex(p => p.id === productId)
        if (idx === -1) {
          return {
            ok: false,
            error: {
              code: 'REFERENTIAL_INTEGRITY',
              message: `Product '${productId}' does not exist`,
              fields: { productId: ['Unknown product id'] },
            },
          }
        }
        products[idx] = { ...products[idx]!, stockLevel: newLevel }
        notify()
        return { ok: true, value: this.getState() as RetailState }
      }

      return {
        ok: false,
        error: { code: 'UNKNOWN_EVENT', message: 'Unrecognised event type' },
      }
    },

    subscribe(listener: () => void): () => void {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },

    reset() {
      seed()
      notify()
    },
  }
}

// ─── Singleton for the retail app ─────────────────────────────────────────────

export const retailStore = createRetailStore()
export { createRetailStore }
