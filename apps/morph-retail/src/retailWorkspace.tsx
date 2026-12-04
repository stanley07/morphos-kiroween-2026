// apps/morph-retail/src/retailWorkspace.tsx
// Retail workspace family: module contracts, registration, data seeding and
// per-session resources. Free of side effects so other apps can import it.
import {
  createEventBus,
  createWorkspaceStore,
  type ModuleContract,
  type ModuleRegistry,
  type RegisteredModule,
} from '@morphos/core'
import { retailStore } from './data'
import type { RetailEventMap } from './data'
import { StockModule } from './modules/StockModule'
import { SalesModule } from './modules/SalesModule'
import { BalancesModule } from './modules/BalancesModule'
import { AlertsModule } from './modules/AlertsModule'
import type { WorkspaceDefinition, WorkspaceSession } from './MorphShell'

// Contracts are unchanged from the accepted Task 12.5 registration.
const MODULES: ReadonlyArray<{ contract: ModuleContract; component: RegisteredModule['component'] }> = [
  {
    contract: {
      id: 'stock',
      displayName: 'Stock',
      version: '1.0.0',
      capabilities: ['read:data', 'subscribe:events'],
      requiredPermissions: ['stock:read'],
      region: 'main',
      order: 0,
    },
    component: StockModule as RegisteredModule['component'],
  },
  {
    contract: {
      id: 'sales',
      displayName: 'Sales',
      version: '1.0.0',
      capabilities: ['write:data', 'publish:events'],
      requiredPermissions: ['sales:write'],
      region: 'sidebar',
      order: 0,
    },
    component: SalesModule as RegisteredModule['component'],
  },
  {
    contract: {
      id: 'balances',
      displayName: 'Balances',
      version: '1.0.0',
      capabilities: ['read:data', 'subscribe:events'],
      requiredPermissions: ['balances:read'],
      region: 'header',
      order: 0,
    },
    component: BalancesModule as RegisteredModule['component'],
  },
  {
    contract: {
      id: 'alerts',
      displayName: 'Alerts',
      version: '1.0.0',
      capabilities: ['read:data', 'subscribe:events'],
      requiredPermissions: ['alerts:read'],
      region: 'footer',
      order: 0,
    },
    component: AlertsModule as RegisteredModule['component'],
  },
]

export const retailWorkspace: WorkspaceDefinition = {
  key: 'retail',
  title: 'Retail',
  accentClassName: 'text-blue-400',

  register(registry: ModuleRegistry): void {
    for (const { contract, component } of MODULES) registry.register(contract, component)
  },

  initializeData(): void {
    retailStore.initialize()
  },

  createSession(id: number): WorkspaceSession {
    // The lifecycle store is always bound to retailStore, and only ever begins
    // and commits the Retail workspace.
    const lifecycle = createWorkspaceStore('retail', retailStore)
    const bus = createEventBus<RetailEventMap>()
    let disposed = false
    return {
      id,
      key: 'retail',
      lifecycle: {
        getState: () => lifecycle.getState(),
        subscribe: listener => lifecycle.subscribe(() => listener()),
      },
      moduleProps: { bus },
      isDisposed: () => disposed,
      dispose(): void {
        if (disposed) return
        disposed = true
        // Releases only the bus. retailStore (inventory, sales, revenue) is untouched.
        bus.destroy()
      },
    }
  },
}
