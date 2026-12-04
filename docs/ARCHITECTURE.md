# MorphOS Architecture

This document describes the architecture as implemented. Interfaces below were checked against the source in `packages/morphos-core/src` and `apps/*/src`.

## Overview

MorphOS is a pnpm monorepo:

- **`@morphos/core`** (`packages/morphos-core`) — the engine: intent schema and resolver, Intent Bar, module registry, permission checker, composer, workspace lifecycle store, event bus and the simulated data-store interface. It contains no retail or emergency business logic.
- **`apps/morph-retail`** and **`apps/morph-command`** — the two application entry points. Each contributes a workspace definition (module contracts, data store, session factory). Both boot the same shared shell.

```mermaid
flowchart TB
  subgraph Entry["Application entry points"]
    RM["morph-retail main.tsx<br/>initialWorkspace: retail"]
    CM["morph-command main.tsx<br/>initialWorkspace: command"]
  end

  subgraph Shell["Shared shell: apps/morph-retail/src/MorphShell.tsx"]
    IB["IntentBar"]
    SM["Shell state machine<br/>idle / pending / animating / stalled"]
    WTC["WorkspaceTransformationController"]
    WV["WorkspaceView<br/>renders composed layout regions"]
  end

  subgraph Core["@morphos/core"]
    DF["DeterministicFallback"]
    REG["ModuleRegistry"]
    PERM["PermissionChecker"]
    COMP["compose"]
    WS["createWorkspaceStore"]
    BUS["createEventBus"]
  end

  subgraph Defs["Workspace definitions"]
    RW["retailWorkspace"]
    CW["commandWorkspace"]
  end

  subgraph Data["Operational data stores"]
    RS["retailStore"]
    CS["commandStore"]
  end

  RM --> SM
  CM --> SM
  IB --> DF
  IB -->|resolved Intent| SM
  SM --> COMP
  COMP --> REG
  COMP --> PERM
  SM -->|createSession| RW
  SM -->|createSession| CW
  RW --> WS
  RW --> BUS
  CW --> WS
  CW --> BUS
  SM --> WTC
  WTC --> WV
  WV -->|registry.resolve| REG
  RW -. Retail modules .-> RS
  CW -. Command modules .-> CS
```

## Application entry points

`apps/morph-retail/src/main.tsx` and `apps/morph-command/src/main.tsx` are identical apart from `initialWorkspace`. Each one:

1. creates one registry with `createModuleRegistry()`;
2. registers **all eight** modules: `retailWorkspace.register(registry)` and `commandWorkspace.register(registry)`;
3. seeds both data stores once: `retailWorkspace.initializeData()` and `commandWorkspace.initializeData()`;
4. calls `bootMorphShell({ registry, definitions, initialWorkspace })`, which opens the initial session through the engine;
5. renders `<MorphShell boot={...} />`, or `<BootFailure />` if booting failed.

Registration must finish before step 4, because the first `compose()` seals the registry.

The Command app imports the shell and `retailWorkspace` from `apps/morph-retail` by relative path; the Retail app imports `commandWorkspace` the same way. The workspace definition files have no side effects, so importing them does not start the other app.

## Persistent MorphShell

`MorphShell` (in `apps/morph-retail/src/MorphShell.tsx`) is the persistent application shell. Its sticky header holds the brand, the Intent Bar, the engine indicator, the workspace indicator and a live status line. Below it, the `WorkspaceTransformationController` renders the active workspace.

The header is **outside** the animated, lockable workspace region, so the Intent Bar stays reachable during transformations.

The shell's exports:

- `bootMorphShell(options): Result<ShellBoot>`
- `MorphShell`, `BootFailure`
- the types `WorkspaceDefinition`, `WorkspaceSession`, `WorkspaceLifecycle`, `ShellBoot` and `ShellBootOptions`

```ts
interface WorkspaceDefinition {
  key: WorkspaceKey                 // 'retail' | 'command'
  title: string
  accentClassName: string
  register(registry: ModuleRegistry): void
  initializeData(): void
  createSession(id: number): WorkspaceSession
}

interface WorkspaceSession {
  id: number                        // unique per shell run
  key: WorkspaceKey
  lifecycle: WorkspaceLifecycle     // read-only view of a core WorkspaceStore
  moduleProps: Record<string, unknown>   // { bus } for this session
  isDisposed(): boolean
  dispose(): void                   // idempotent; destroys the bus only
}
```

## Intent Bar

`IntentBar` (`packages/morphos-core/src/intent/IntentBar.tsx`) is a controlled input with props `onIntent`, `disabled`, `placeholder`, `className` and `showExamples`.

- **Submission:** submitting text calls `DeterministicFallback.resolve` on a later task and shows a busy state.
- **Errors:** an error `StructuredError` is shown inline (`role="alert"`, linked through `aria-describedby`); repeated identical errors are re-announced. A successful `Intent` is passed to `onIntent`.
- **Duplicate submits:** a ref-based in-flight guard prevents them.
- **Slash shortcut:** <kbd>/</kbd> focuses the bar unless another editable element has focus.
- **Example intents:** shown as buttons generated from `DeterministicFallback.rules`, so the bar advertises only aliases the resolver accepts.

## DeterministicFallback and the intent schema

```ts
IntentSchema = z.object({
  id: z.string().uuid(),
  raw: z.string().min(1),
  workspace: z.enum(['retail', 'command']),
  params: z.record(z.unknown()).optional(),
  source: z.enum(['adapter', 'fallback', 'direct']),
  resolvedAt: z.string().datetime(),
}).strict()
```

`DeterministicFallback.resolve(raw): Intent | StructuredError` behaves as follows:

- **Normalisation:** the input is trimmed and lowercased, then looked up in a six-entry rule map (`retail`, `store`, `shop` → retail; `command`, `incident`, `emergency` → command).
- **Fixed output:** each workspace resolves to a fixed `id` and `resolvedAt`, so resolution is fully deterministic.
- **Unknown input:** returns `{ code: 'UNRESOLVABLE_INTENT', ... }`.

`IntentAdapterContract { name; resolve(raw, signal); healthCheck() }` is defined for a future server-side adapter but is not used in this build.

## Module registry

```ts
ModuleContractSchema = z.object({
  id, displayName, version /* semver */, capabilities, requiredPermissions,
  inputSchema?, outputSchema?, region /* header | main | sidebar | footer */, order,
}).strict()
```

`createModuleRegistry()` returns `register(contract, component)`, `resolve(id)`, `list()`, `has(id)` and `seal()`.

- **Rejected registrations:** `register` validates the contract and throws `RegistrationError` for an invalid contract, a duplicate id, a non-function component, or any registration after the registry is sealed.
- **Defensive reads:** `resolve` and `list` re-parse the stored contracts, so callers cannot mutate them.
- **Closed world:** `compose()` seals the registry. Only registered components are ever mounted.

## Permission checking

```ts
interface AuthorizationContext { principal: string; grants: ReadonlySet<Permission> }
PermissionChecker: can(ctx, p), canAll(ctx, ps), missing(ctx, ps)   // pure functions
VIEWER_GRANTS ⊂ OPERATOR_GRANTS ⊂ ADMIN_GRANTS
executeAuthorizedAction(ctx, permissions, action): Result<T>
```

The shell composes with a fixed demo principal: `{ principal: 'operator', grants: OPERATOR_GRANTS }`. During composition, every module whose `requiredPermissions` are not all granted is excluded and listed in `denied`. The shell treats any `denied` or `warnings` entry as a failed transformation (`INCOMPLETE_WORKSPACE`), so a partially authorised workspace is never mounted.

`executeAuthorizedAction` exists in core, but module actions do not call it in this build.

## Composition engine

```ts
compose(intent, registry, checker, ctx, onWarning?): ComposerResult
// ComposerResult = { layout: Layout; denied: {moduleId, reason}[]; warnings: {moduleId, message}[] }
INTENT_PLANS = {
  retail:  ['stock', 'sales', 'balances', 'alerts'],
  command: ['incidents', 'resources', 'severity', 'timeline'],
}
```

`compose` runs these steps:

1. Validate the intent; an invalid intent throws `CoreError('INVALID_INTENT')`.
2. Seal the registry.
3. For each planned module id:
   - an unregistered id produces a warning;
   - a module whose permissions are not all granted is denied;
   - every other module becomes a layout region `{ moduleId, region, order }`.
4. Sort the regions by region name, then by order.
5. Validate the result with `LayoutModelSchema`. An empty or invalid layout throws `CoreError('INVALID_LAYOUT')`.

The layout's `id` and `composedAt` come from the intent, so composition is deterministic.

`WorkspaceView` renders the committed layout: it groups `layout.regions` by region and mounts each region through `registry.resolve(moduleId).component`, passing `{ ...initialProps, bus }`.

## Workspace lifecycle stores

```ts
createWorkspaceStore(key, dataStore)    // Zustand vanilla store
state:   workspaceKey, layout, status ('idle' | 'transforming' | 'error'), error, previousWorkspace
actions: beginTransformation(intent)    // ignored while already transforming
         commitTransformation(layout)   // rejects a layout whose workspaceKey ≠ the pending intent
         abortTransformation(error)     // leaves workspaceKey and layout unchanged
         resetError()
```

A store is bound to exactly one data store. MorphOS therefore creates **one lifecycle store per session**, inside the workspace definition and bound to the correct data store: `('retail', retailStore)` or `('command', commandStore)`. Each store only ever begins and commits its own workspace.

The shell keeps a separate pointer to the active session. That pointer changes only after the target session's own commit has succeeded.

## Transformation controller

`WorkspaceTransformationController` renders the active workspace inside `AnimatePresence mode="wait"`, keyed by the session identity (`<key>:<id>`). It owns no workspace state.

Props: `workspaceKey`, `status`, `children`, `emptyState`, `onAbort`, `onOutgoingExited`, `onTransitionComplete`, `onStalled`, `onBusyChange`, `label`, `className` and `contentClassName`.

- **Locking.** The region is locked while the parent reports `status="transforming"` or while the controller is animating a key change. The region gets `inert`, `aria-busy` and `pointer-events: none`, and a scan overlay is shown.
- **Escape.** A `keydown` listener exists only while the region is locked and calls `onAbort`.
- **Completion.** Motion's enter completion calls `onTransitionComplete`. If nothing completes within the 1.5 s safety timer, `onStalled` is called instead. Neither callback unlocks anything on its own; the parent decides.
- **Focus.** After the region unlocks, focus moves to the first focusable element of the incoming workspace. This only happens if focus is unclaimed: on the body, inside the region, or nowhere. Focus the user moved elsewhere is left alone.
- **Motion.** The outgoing workspace exits (fade, displacement, blur) before the incoming one enters, with modules staggered by `TransformationModule`. The design budget is about 700 ms for four modules. With reduced motion, the transition becomes a 150 ms cross-fade without transforms.

The file exists as identical copies in both apps. At runtime both apps use the Retail copy, because they both import the shell from `apps/morph-retail`.

## Shell state machine

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> pending: intent for another workspace, beginTransformation
  pending --> idle: Esc (abortTransformation) or compose/commit failure
  pending --> animating: commitTransformation succeeded
  animating --> idle: completion validated
  animating --> animating: Esc, rollback to previous workspace
  animating --> stalled: validation failed or safety timer
  stalled --> animating: Esc, rollback to previous workspace
```

- **Tokens.** Every phase carries a token and the exact target session. Commit, completion and stall callbacks from a superseded or cancelled transformation are ignored.
- **Duplicate and same-workspace intents.** Intents that arrive while the shell is not idle are refused. An intent for the workspace that is already active is a no-op.
- **Unlock condition.** The shell unlocks only when `isSessionValid(session)` holds and the session's view is actually mounted. `isSessionValid` requires all of the following:
  - the session is not disposed;
  - its store is idle for its own key;
  - its layout passes `LayoutModelSchema`;
  - every planned module is present and registered.

## Transformation sequence

```mermaid
sequenceDiagram
  actor User
  participant IB as IntentBar
  participant DF as DeterministicFallback
  participant Shell as MorphShell
  participant Store as Target lifecycle store
  participant Engine as compose
  participant Ctrl as TransformationController
  User->>IB: types "emergency" and presses Enter
  IB->>DF: resolve("emergency")
  DF-->>IB: Intent (workspace = command)
  IB->>Shell: onIntent(intent)
  Shell->>Shell: refuse if busy, no-op if same workspace
  Shell->>Store: createSession, beginTransformation(intent)
  Note over Shell: phase pending, region locked, Esc armed
  Shell->>Shell: yield one task (setTimeout 0)
  Shell->>Engine: compose(intent, registry, PermissionChecker, operator)
  Engine-->>Shell: layout, denied, warnings
  Shell->>Store: commitTransformation(layout)
  Shell->>Ctrl: new workspaceKey (command:N)
  Ctrl->>Ctrl: outgoing exit, then incoming staggered enter
  Ctrl-->>Shell: onOutgoingExited
  Ctrl-->>Shell: onTransitionComplete(command:N)
  Shell->>Shell: validate session and mount, then idle and announce ready
```

## Event bus and session lifecycle

```ts
createEventBus<T extends object>(): EventBus<T>
// emit, subscribe (returns unsubscribe), unsubscribe, destroy
// after destroy(), emit is a no-op and subscribe returns a no-op unsubscribe
useEventBus(bus, event, handler)    // React hook; subscribes on mount, unsubscribes on cleanup
```

Each session owns one typed bus: `EventBus<RetailEventMap>` or `EventBus<CommandEventMap>`. The bus is passed to the session's modules as a prop.

- **Outgoing session.** While a session is leaving, `AnimatePresence` keeps rendering it, so its bus must stay alive. The shell records it as `exiting` and disposes it only once it is no longer active and its view has unmounted. Disposal is triggered from both the unmount effect and `onOutgoingExited`, and is idempotent.
- **Never disposed.** The active session, and a session restored by rollback, are never disposed. StrictMode effect replay cannot dispose the active session.
- **Data is unaffected.** Disposal destroys the bus only; operational data is not touched.

## Independent operational data stores

Both stores implement the core `SimulatedDataStore<S, E>` interface: `initialize()`, `getState()`, `dispatch(event): Result`, `subscribe(listener)` and `reset()`.

| Store | Location | Seed data | Events |
|---|---|---|---|
| `retailStore` | `apps/morph-retail/src/data` | 8 products, 3 below threshold | `SaleRecorded`, `StockUpdated` |
| `commandStore` | `apps/morph-command/src/data` | 5 incidents, 8 resources, 3 activity entries | `IncidentUpdated`, `ResourceAssigned` |

`dispatch` checks referential integrity: an unknown product, incident or resource returns `REFERENTIAL_INTEGRITY` and leaves state unchanged. Modules subscribe to their store directly and react to their session's bus events.

## State preservation

The data stores are module-level singletons. Each app's `main.tsx` seeds them exactly once, and nothing in the transformation path calls `initialize()` or `dispatch()`.

A transformation only creates and disposes sessions: a lifecycle store and a bus. It also mounts and unmounts module components, which re-read their store when they mount. That is why sales, stock, revenue, incident status, resource assignments and activity history survive any number of round trips. `SalesModule`'s module-level sale counter also persists, so sale ids stay unique.

## Cancellation and rollback

- **Before commit (phase `pending`).** <kbd>Esc</kbd> clears the scheduled commit, calls `abortTransformation` on the target store and disposes the target session. The active workspace never changed.
- **After commit (phase `animating` or `stalled`).**
  - If the previous session is still valid (it has not finished exiting), it is re-activated with its own bus.
  - Otherwise a fresh session for the previous workspace is opened through `beginTransformation` → `compose` → `commitTransformation`.
  - The cancelled session is disposed immediately if it never mounted, or after it unmounts.
  - A rollback itself cannot be cancelled.
- **Composition failures.** A failure before commit leaves the current workspace in place and reports the reason in the status line.

With the synchronous resolver, the pending phase lasts a single event-loop task, so in practice <kbd>Esc</kbd> cancels during the animation, after commit.
