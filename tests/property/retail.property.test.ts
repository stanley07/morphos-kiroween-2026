// tests/property/retail.property.test.ts
// Feature: morphos-foundation
import { describe } from 'vitest'
import { it, fc } from '@fast-check/vitest'
import {
  createRetailStore,
} from '../../apps/morph-retail/src/data/index'
import type { RetailEvent } from '../../apps/morph-retail/src/data/index'

// ─── Arbitraries ──────────────────────────────────────────────────────────────

const PRODUCT_IDS = [
  'prod-001', 'prod-002', 'prod-003', 'prod-004',
  'prod-005', 'prod-006', 'prod-007', 'prod-008',
]

const arbProductId = fc.constantFrom(...PRODUCT_IDS)
const arbQuantity = fc.integer({ min: 1, max: 5 })

const arbSaleEvent = fc.record({
  productId: arbProductId,
  quantity: arbQuantity,
}).map<RetailEvent>(({ productId, quantity }) => ({
  type: 'SaleRecorded',
  payload: {
    saleId: `sale-test-${Math.random().toString(36).slice(2)}`,
    productId,
    quantity,
    totalValue: quantity * 10,
  },
}))

const arbSaleSequence = fc.array(arbSaleEvent, { minLength: 1, maxLength: 10 })

// ─── Property 12: Balance consistency ────────────────────────────────────────
// Feature: morphos-foundation, Property 12: Balance consistency
// Validates: Requirements 7.3, 7.4

describe('Property 12: Balance consistency', () => {
  it.prop([arbSaleSequence], { numRuns: 100 })(
    'totalRevenue equals sum of all successful sale totalValues',
    (sales) => {
      const store = createRetailStore()
      store.initialize()

      let expectedRevenue = 0
      for (const event of sales) {
        const result = store.dispatch(event)
        if (result.ok && event.type === 'SaleRecorded') {
          expectedRevenue += event.payload.totalValue
        }
      }

      const state = store.getState()
      return Math.abs(state.summary.totalRevenue - expectedRevenue) < 0.0001
    }
  )
})

// ─── Property 13: Stock decrement invariant ───────────────────────────────────
// Feature: morphos-foundation, Property 13: Stock decrement invariant
// Validates: Requirements 7.5

describe('Property 13: Stock decrement invariant', () => {
  it.prop([arbProductId, fc.array(arbQuantity, { minLength: 1, maxLength: 5 })], { numRuns: 100 })(
    'product stock decrements by sum of successful sale quantities',
    (productId, quantities) => {
      const store = createRetailStore()
      store.initialize()

      const initialStock = store.getState().products.find(p => p.id === productId)?.stockLevel ?? 0
      let totalDeducted = 0

      for (const qty of quantities) {
        const result = store.dispatch({
          type: 'SaleRecorded',
          payload: {
            saleId: `sale-${Math.random().toString(36).slice(2)}`,
            productId,
            quantity: qty,
            totalValue: qty * 10,
          },
        })
        if (result.ok) {
          totalDeducted += qty
        }
      }

      const finalStock = store.getState().products.find(p => p.id === productId)?.stockLevel ?? 0
      return finalStock === initialStock - totalDeducted
    }
  )
})

// ─── Property 14: Alert threshold invariant ───────────────────────────────────
// Feature: morphos-foundation, Property 14: Alert threshold invariant
// Validates: Requirements 7.6

describe('Property 14: Alert threshold invariant', () => {
  it.prop([arbSaleSequence], { numRuns: 100 })(
    'lowStockAlerts contains product id if and only if stockLevel < alertThreshold',
    (sales) => {
      const store = createRetailStore()
      store.initialize()

      for (const event of sales) {
        store.dispatch(event)
      }

      const state = store.getState()
      for (const product of state.products) {
        const inAlerts = state.summary.lowStockAlerts.includes(product.id)
        const shouldBeInAlerts = product.stockLevel < product.alertThreshold
        if (inAlerts !== shouldBeInAlerts) return false
      }
      return true
    }
  )
})

// ─── Property 16: Idempotent seeding ─────────────────────────────────────────
// Feature: morphos-foundation, Property 16: SimulatedDataStore idempotent seeding
// Validates: Requirements 11.2, 11.6

describe('Property 16: Idempotent seeding', () => {
  it.prop([fc.constant(null)], { numRuns: 20 })(
    'calling initialize() twice produces same state as once',
    (_) => {
      const store = createRetailStore()
      store.initialize()
      const stateAfterFirst = store.getState()

      store.initialize()
      const stateAfterSecond = store.getState()

      return (
        stateAfterFirst.products.length === stateAfterSecond.products.length &&
        stateAfterFirst.sales.length === 0 &&
        stateAfterSecond.sales.length === 0 &&
        stateAfterFirst.summary.totalRevenue === 0 &&
        stateAfterSecond.summary.totalRevenue === 0 &&
        stateAfterFirst.products.every((p, i) => {
          const q = stateAfterSecond.products[i]
          return q && p.id === q.id && p.stockLevel === q.stockLevel
        })
      )
    }
  )
})

// ─── Property 17: Referential integrity ──────────────────────────────────────
// Feature: morphos-foundation, Property 17: Simulated referential integrity invariant
// Validates: Requirements 11.4, 11.5

describe('Property 17: Referential integrity invariant', () => {
  it.prop(
    [fc.string({ minLength: 1, maxLength: 20 }).filter(s => !PRODUCT_IDS.includes(s))],
    { numRuns: 100 }
  )(
    'dispatching SaleRecorded with unknown productId returns StructuredError and leaves state unchanged',
    (unknownId) => {
      const store = createRetailStore()
      store.initialize()

      const before = store.getState()
      const result = store.dispatch({
        type: 'SaleRecorded',
        payload: { saleId: 'bad-sale', productId: unknownId, quantity: 1, totalValue: 10 },
      })

      const after = store.getState()

      return (
        result.ok === false &&
        result.error.code === 'REFERENTIAL_INTEGRITY' &&
        before.sales.length === after.sales.length &&
        before.summary.totalRevenue === after.summary.totalRevenue
      )
    }
  )
})
