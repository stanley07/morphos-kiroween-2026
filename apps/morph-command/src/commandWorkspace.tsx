// apps/morph-command/src/commandWorkspace.tsx
// Command workspace family: module contracts, registration, data seeding and
// per-session resources. Free of side effects so other apps can import it.
import {
  createEventBus,
  createWorkspaceStore,
  type ModuleContract,
  type ModuleRegistry,
  type RegisteredModule,
} from '@morphos/core'
import { commandStore } from './data'
import type { CommandEventMap } from './data'
import { IncidentsModule } from './modules/IncidentsModule'
import { ResourcesModule } from './modules/ResourcesModule'
import { SeverityModule } from './modules/SeverityModule'
import { TimelineModule } from './modules/TimelineModule'
import type { WorkspaceDefinition, WorkspaceSession } from '../../morph-retail/src/MorphShell'

// Contracts are unchanged from the accepted Task 14.5 registration.
const MODULES: ReadonlyArray<{ contract: ModuleContract; component: RegisteredModule['component'] }> = [
  {
    contract: {
      id: 'incidents',
      displayName: 'Incidents',
      version: '1.0.0',
      capabilities: ['read:data', 'write:data', 'publish:events'],
      requiredPermissions: ['incidents:read', 'incidents:update'],
      region: 'main',
      order: 0,
    },
    component: IncidentsModule as RegisteredModule['component'],
  },
  {
    contract: {
      id: 'resources',
      displayName: 'Resources',
      version: '1.0.0',
      capabilities: ['read:data', 'subscribe:events'],
      requiredPermissions: ['resources:read'],
      region: 'sidebar',
      order: 0,
    },
    component: ResourcesModule as RegisteredModule['component'],
  },
  {
    contract: {
      id: 'severity',
      displayName: 'Severity',
      version: '1.0.0',
      capabilities: ['read:data', 'subscribe:events'],
      requiredPermissions: ['severity:read'],
      region: 'header',
      order: 0,
    },
    component: SeverityModule as RegisteredModule['component'],
  },
  {
    contract: {
      id: 'timeline',
      displayName: 'Timeline',
      version: '1.0.0',
      capabilities: ['read:data', 'subscribe:events'],
      requiredPermissions: ['timeline:read'],
      region: 'footer',
      order: 0,
    },
    component: TimelineModule as RegisteredModule['component'],
  },
]

export const commandWorkspace: WorkspaceDefinition = {
  key: 'command',
  title: 'Command',
  accentClassName: 'text-red-400',

  register(registry: ModuleRegistry): void {
    for (const { contract, component } of MODULES) registry.register(contract, component)
  },

  initializeData(): void {
    commandStore.initialize()
  },

  createSession(id: number): WorkspaceSession {
    // The lifecycle store is always bound to commandStore, and only ever begins
    // and commits the Command workspace.
    const lifecycle = createWorkspaceStore('command', commandStore)
    const bus = createEventBus<CommandEventMap>()
    let disposed = false
    return {
      id,
      key: 'command',
      lifecycle: {
        getState: () => lifecycle.getState(),
        subscribe: listener => lifecycle.subscribe(() => listener()),
      },
      moduleProps: { bus },
      isDisposed: () => disposed,
      dispose(): void {
        if (disposed) return
        disposed = true
        // Releases only the bus. commandStore (incidents, resources, activity) is untouched.
        bus.destroy()
      },
    }
  },
}
