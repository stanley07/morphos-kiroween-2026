// tests/property/command.property.test.ts
// Feature: morphos-foundation, Property 15: Severity count invariant
// Validates: Requirements 8.6

import { describe } from 'vitest'
import { it, fc } from '@fast-check/vitest'
import {
  createCommandStore,
} from '../../apps/morph-command/src/data/index'
import type { IncidentStatus } from '../../apps/morph-command/src/data/index'

const INCIDENT_IDS = ['inc-001', 'inc-002', 'inc-003', 'inc-004', 'inc-005']
const STATUS_OPTIONS: IncidentStatus[] = ['open', 'in-progress', 'resolved']

const arbIncidentUpdate = fc.record({
  incidentId: fc.constantFrom(...INCIDENT_IDS),
  newStatus: fc.constantFrom(...STATUS_OPTIONS),
})

const arbUpdateSequence = fc.array(arbIncidentUpdate, { minLength: 0, maxLength: 15 })

describe('Property 15: Severity count invariant', () => {
  it.prop([arbUpdateSequence], { numRuns: 100 })(
    'severityCounts[P] equals count of open incidents with priority P after any sequence of updates',
    (updates) => {
      const store = createCommandStore()
      store.initialize()

      for (const update of updates) {
        const currentState = store.getState()
        const incident = currentState.incidents.find(i => i.id === update.incidentId)
        if (!incident) continue

        store.dispatch({
          type: 'IncidentUpdated',
          payload: {
            incidentId: update.incidentId,
            oldStatus: incident.status,
            newStatus: update.newStatus,
            actorId: 'test',
          },
        })
      }

      const state = store.getState()
      const priorities = ['low', 'medium', 'high', 'critical'] as const

      for (const priority of priorities) {
        const actual = state.severityCounts[priority]
        const expected = state.incidents.filter(
          i => i.status === 'open' && i.priority === priority
        ).length
        if (actual !== expected) return false
      }

      return true
    }
  )

  it.prop([fc.constant(null)], { numRuns: 20 })(
    'calling initialize() twice gives same severity counts as once',
    (_) => {
      const store = createCommandStore()
      store.initialize()
      const counts1 = { ...store.getState().severityCounts }

      store.initialize()
      const counts2 = { ...store.getState().severityCounts }

      return (
        counts1.low === counts2.low &&
        counts1.medium === counts2.medium &&
        counts1.high === counts2.high &&
        counts1.critical === counts2.critical
      )
    }
  )
})
