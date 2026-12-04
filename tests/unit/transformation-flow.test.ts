// tests/unit/transformation-flow.test.ts
//
// ENGINE-LEVEL tests for the Task 18 transformation path. They drive the real
// core APIs (DeterministicFallback, createModuleRegistry, compose and the core
// WorkspaceStore created by each workspace definition) together with the real
// Retail and Command data stores. Nothing is mocked.
//
// They do NOT cover the React shell, animation, Escape handling, focus or
// accessibility. Those require the browser acceptance run.
import { beforeEach, describe, expect, it } from 'vitest'
import {
  CoreError,
  DeterministicFallback,
  INTENT_PLANS,
  LayoutModelSchema,
  OPERATOR_GRANTS,
  PermissionChecker,
  compose,
  createModuleRegistry,
  type AuthorizationContext,
  type Intent,
  type ModuleRegistry,
  type WorkspaceKey,
} from '@morphos/core'
import { retailWorkspace } from '../../apps/morph-retail/src/retailWorkspace'
import { commandWorkspace } from '../../apps/morph-command/src/commandWorkspace'
import type { WorkspaceDefinition, WorkspaceSession } from '../../apps/morph-retail/src/MorphShell'
import { retailStore } from '../../apps/morph-retail/src/data'
import { commandStore } from '../../apps/morph-command/src/data'

const AUTH: AuthorizationContext = { principal: 'operator', grants: OPERATOR_GRANTS }
const DEFINITIONS: Record<WorkspaceKey, WorkspaceDefinition> = {
  retail: retailWorkspace,
  command: commandWorkspace,
}

function intentFor(key: WorkspaceKey): Intent {
  const resolved = DeterministicFallback.resolve(key)
  if ('code' in resolved) throw new Error(resolved.message)
  return resolved
}

/** A fresh registry per test, with all eight modules registered before any compose. */
function freshRegistry(): ModuleRegistry {
  const registry = createModuleRegistry()
  retailWorkspace.register(registry)
  commandWorkspace.register(registry)
  return registry
}

let lastSessionId = 0
function nextId(): number {
  lastSessionId += 1
  return lastSessionId
}

/** begin → compose → commit, as the shell does after its scheduling boundary. */
function openSession(key: WorkspaceKey, registry: ModuleRegistry): WorkspaceSession {
  const session = DEFINITIONS[key].createSession(nextId())
  const intent = intentFor(key)
  session.lifecycle.getState().beginTransformation(intent)
  const { layout } = compose(intent, registry, PermissionChecker, AUTH)
  session.lifecycle.getState().commitTransformation(layout)
  return session
}

function moduleIds(session: WorkspaceSession): string[] {
  return (session.lifecycle.getState().layout?.regions ?? []).map(region => region.moduleId).sort()
}

// The data stores are module singletons; reseed them so each test starts clean.
beforeEach(() => {
  retailStore.initialize()
  commandStore.initialize()
})

describe('Task 18 transformation flow (engine level)', () => {
  it('composes and commits Retail → Command', () => {
    const registry = freshRegistry()
    const retail = openSession('retail', registry)
    const retailLayout = retail.lifecycle.getState().layout

    const command = openSession('command', registry)
    const state = command.lifecycle.getState()
    expect(state.status).toBe('idle')
    expect(state.workspaceKey).toBe('command')
    expect(LayoutModelSchema.safeParse(state.layout).success).toBe(true)
    expect(moduleIds(command)).toEqual([...INTENT_PLANS.command.modules].sort())
    expect(retail.lifecycle.getState().layout).toBe(retailLayout)
  })

  it('composes and commits Command → Retail', () => {
    const registry = freshRegistry()
    const command = openSession('command', registry)
    const commandLayout = command.lifecycle.getState().layout

    const retail = openSession('retail', registry)
    const state = retail.lifecycle.getState()
    expect(state.status).toBe('idle')
    expect(state.workspaceKey).toBe('retail')
    expect(LayoutModelSchema.safeParse(state.layout).success).toBe(true)
    expect(moduleIds(retail)).toEqual([...INTENT_PLANS.retail.modules].sort())
    expect(command.lifecycle.getState().layout).toBe(commandLayout)
  })

  it('abort before commit preserves the original layout', () => {
    const registry = freshRegistry()
    const retail = openSession('retail', registry)
    const before = retail.lifecycle.getState().layout

    const target = commandWorkspace.createSession(nextId())
    target.lifecycle.getState().beginTransformation(intentFor('command'))
    expect(target.lifecycle.getState().status).toBe('transforming')
    target.lifecycle.getState().abortTransformation({ code: 'TRANSFORM_CANCELLED', message: 'Cancelled' })
    target.dispose()

    expect(target.lifecycle.getState().status).toBe('error')
    expect(target.lifecycle.getState().layout).toBeNull()
    expect(retail.lifecycle.getState().status).toBe('idle')
    expect(retail.lifecycle.getState().layout).toBe(before)
  })

  it('ignores a second begin while a transformation is pending', () => {
    const registry = freshRegistry()
    const target = commandWorkspace.createSession(nextId())
    const first = intentFor('command')
    target.lifecycle.getState().beginTransformation(first)
    target.lifecycle.getState().beginTransformation(intentFor('retail'))

    // The pending target is still Command, so the Command layout commits.
    target.lifecycle.getState().commitTransformation(compose(first, registry, PermissionChecker, AUTH).layout)
    expect(target.lifecycle.getState().status).toBe('idle')
    expect(target.lifecycle.getState().workspaceKey).toBe('command')
  })

  it('composition failure leaves the current workspace in place', () => {
    const registry = freshRegistry()
    const retail = openSession('retail', registry)
    const before = retail.lifecycle.getState().layout

    const target = commandWorkspace.createSession(nextId())
    const intent = intentFor('command')
    target.lifecycle.getState().beginTransformation(intent)
    const noGrants: AuthorizationContext = { principal: 'operator', grants: new Set() }
    let caught: unknown
    try {
      compose(intent, registry, PermissionChecker, noGrants)
    } catch (err) {
      caught = err
    }
    expect(caught).toBeInstanceOf(CoreError)
    if (!(caught instanceof CoreError)) return
    target.lifecycle.getState().abortTransformation(caught.error)
    target.dispose()

    expect(target.lifecycle.getState().layout).toBeNull()
    expect(retail.lifecycle.getState().layout).toBe(before)
  })

  it('rejects committing a layout for a different workspace', () => {
    const registry = freshRegistry()
    const target = commandWorkspace.createSession(nextId())
    target.lifecycle.getState().beginTransformation(intentFor('command'))
    const wrong = compose(intentFor('retail'), registry, PermissionChecker, AUTH).layout
    target.lifecycle.getState().commitTransformation(wrong)

    expect(target.lifecycle.getState().status).toBe('error')
    expect(target.lifecycle.getState().layout).toBeNull()
    expect(target.lifecycle.getState().workspaceKey).toBe('command')
  })

  it('rollback after commit restores the previous valid workspace', () => {
    const registry = freshRegistry()
    const retail = openSession('retail', registry)
    const retailLayout = retail.lifecycle.getState().layout
    const command = openSession('command', registry)

    // Rollback while the outgoing session is still alive: it is reused unchanged.
    command.dispose()
    expect(retail.isDisposed()).toBe(false)
    expect(retail.lifecycle.getState().layout).toBe(retailLayout)
    expect(LayoutModelSchema.safeParse(retailLayout).success).toBe(true)

    // Rollback after the outgoing session was released: a fresh session is
    // composed through the engine and yields the same layout.
    retail.dispose()
    const restored = openSession('retail', registry)
    expect(restored.id).not.toBe(retail.id)
    expect(restored.lifecycle.getState().layout).toEqual(retailLayout)
  })

  it('disposing a session is idempotent and does not touch operational data', () => {
    const registry = freshRegistry()
    const session = openSession('retail', registry)
    const before = retailStore.getState()
    session.dispose()
    session.dispose()
    expect(session.isDisposed()).toBe(true)
    expect(retailStore.getState()).toEqual(before)
  })

  it('Retail sale survives a Retail → Command → Retail round trip', () => {
    const registry = freshRegistry()
    const first = openSession('retail', registry)
    const sale = retailStore.dispatch({
      type: 'SaleRecorded',
      payload: { saleId: 'sale-0001', productId: 'prod-001', quantity: 2, totalValue: 179.98 },
    })
    expect(sale.ok).toBe(true)

    const command = openSession('command', registry)
    first.dispose()
    const back = openSession('retail', registry)
    command.dispose()

    const state = retailStore.getState()
    expect(back.lifecycle.getState().workspaceKey).toBe('retail')
    expect(state.products.find(product => product.id === 'prod-001')?.stockLevel).toBe(40)
    expect(state.summary.totalRevenue).toBeCloseTo(179.98, 2)
    expect(state.summary.totalSales).toBe(1)
    expect(state.sales.map(record => record.id)).toEqual(['sale-0001'])
  })

  it('Command incident update survives a Command → Retail → Command round trip', () => {
    const registry = freshRegistry()
    const first = openSession('command', registry)
    const update = commandStore.dispatch({
      type: 'IncidentUpdated',
      payload: { incidentId: 'inc-001', oldStatus: 'open', newStatus: 'in-progress', actorId: 'operator' },
    })
    expect(update.ok).toBe(true)

    const retail = openSession('retail', registry)
    first.dispose()
    const back = openSession('command', registry)
    retail.dispose()

    const state = commandStore.getState()
    expect(back.lifecycle.getState().workspaceKey).toBe('command')
    expect(state.incidents.find(incident => incident.id === 'inc-001')?.status).toBe('in-progress')
    expect(state.activity).toHaveLength(4)
    expect(state.activity[0]?.incidentId).toBe('inc-001')
    expect(state.severityCounts.critical).toBe(0)
  })
})
