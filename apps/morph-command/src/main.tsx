// apps/morph-command/src/main.tsx
// Boots the shared adaptive MorphOS shell, starting in the Command workspace.
import React from 'react'
import ReactDOM from 'react-dom/client'
import { createModuleRegistry } from '@morphos/core'
import { BootFailure, MorphShell, bootMorphShell } from '../../morph-retail/src/MorphShell'
import { retailWorkspace } from '../../morph-retail/src/retailWorkspace'
import { commandWorkspace } from './commandWorkspace'
import './index.css'

// One registry for both workspace families. Every module is registered before
// bootMorphShell runs the first compose(), which seals the registry.
const registry = createModuleRegistry()
retailWorkspace.register(registry)
commandWorkspace.register(registry)

// Operational data is seeded exactly once per running application. Workspace
// transformations never re-initialize it.
retailWorkspace.initializeData()
commandWorkspace.initializeData()

const boot = bootMorphShell({
  registry,
  definitions: [retailWorkspace, commandWorkspace],
  initialWorkspace: 'command',
})

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {boot.ok ? <MorphShell boot={boot.value} /> : <BootFailure error={boot.error} />}
  </React.StrictMode>,
)
