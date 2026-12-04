# Design Document

## Overview

MorphOS Foundation is a composable, AI-assisted adaptive interface engine that transforms user intent into live application workspaces without a page reload. It drives two structurally distinct demo applications — Morph Retail and Morph Command — from a single shared core package, demonstrating that one engine can power completely different domains by swapping module configurations at runtime.

The system is a pnpm monorepo managed with plain pnpm workspaces. The core logic lives in `packages/morphos-core`, which is entirely free of business-domain knowledge. Both applications in `apps/` consume the core as a workspace dependency and register their own domain modules into the engine at startup.

### Key Technology Choices

| Concern | Choice | Rationale |
|---|---|---|
| UI framework | React 18 + TypeScript 5 | Ecosystem maturity, concurrent rendering, strong typing |
| Build/bundler | Vite 5 | Sub-second HMR, native ESM, fast cold starts under 10 s (Req 15.1) |
| Monorepo orchestration | plain pnpm workspaces | Workspace linking, recursive scripts, single `pnpm install` bootstrap (Req 15.2) |
| Schema / validation | Zod 3 | Runtime + compile-time safety in one declaration; `z.infer` exports TypeScript types (Req 15.5) |
| State management | Zustand 4 | Store-factory pattern enables per-workspace store isolation without a provider wrapper; trivial teardown |
| Animation | Motion (formerly Framer Motion) | `AnimatePresence` + `layoutId` FLIP for declarative enter/exit sequences (Req 9.2) |
| Styling | Tailwind CSS 3 | Utility-first; no runtime style injection conflicts with animation |
| Unit/integration tests | Vitest 2 | Native ESM, Vite config reuse, `--run` flag for CI (Req 14.6) |
| Property-based tests | fast-check + @fast-check/vitest | TypeScript-native PBT; composable arbitraries, reproducible seeds (Req 14) |
| E2E tests | Playwright | Cross-browser, component isolation, network interception |

---

## Architecture

### Monorepo Layout

```
morphos-kiroween-2026/
├── package.json                 # pnpm workspace root; recursive scripts
├── pnpm-workspace.yaml
├── packages/
│   └── morphos-core/            # engine, types, schemas — no app logic
│       ├── package.json
│       ├── tsconfig.json
│       └── src/
│           ├── intent/          # IntentSchema, IntentAdapter contract, Deterministic_Fallback
│           ├── registry/        # ModuleRegistry, ModuleContract schema
│           ├── composer/        # Composer, LayoutModel schema
│           ├── permission/      # PermissionChecker, AuthorizationContext
│           ├── eventbus/        # EventBus, useEventBus hook factory
│           ├── workspace/       # WorkspaceState, transformation lifecycle
│           ├── data/            # SimulatedDataStore interface only (no seeded data)
│           └── index.ts         # barrel export
├── apps/
│   ├── morph-retail/
│   │   ├── package.json         # depends on @morphos/core
│   │   ├── vite.config.ts
│   │   └── src/
│   │       ├── modules/         # StockModule, SalesModule, BalancesModule, AlertsModule
│   │       ├── data/            # retail seed data, RetailSimulatedDataStore
│   │       └── main.tsx         # bootstraps engine, registers retail modules
│   └── morph-command/
│       ├── package.json         # depends on @morphos/core
│       ├── vite.config.ts
│       └── src/
│           ├── modules/         # IncidentsModule, ResourcesModule, SeverityModule, TimelineModule
│           ├── data/            # command seed data, CommandSimulatedDataStore
│           └── main.tsx         # bootstraps engine, registers command modules
└── tests/
    ├── unit/                    # morphos-core contract tests
    ├── property/                # fast-check property tests
    └── e2e/                     # Playwright WOW MOMENT scenario
```

### Package Dependency Graph

```mermaid
graph TD
    root["pnpm workspace root"]
    core["@morphos/core\n(packages/morphos-core)"]
    retail["apps/morph-retail"]
    command["apps/morph-command"]
    tests["tests/"]
    zod["zod"]
    zustand["zustand"]
    motion["motion"]
    react["react + react-dom"]

    root --> core
    root --> retail
    root --> command
    root --> tests

    retail -->|workspace dep| core
    command -->|workspace dep| core
    tests -->|workspace dep| core

    core --> zod
    retail --> react
    retail --> motion
    retail --> zustand
    command --> react
    command --> motion
    command --> zustand

    style core fill:#f4a261,stroke:#e76f51
    style retail fill:#457b9d,stroke:#1d3557,color:#fff
    command style command fill:#2a9d8f,stroke:#264653,color:#fff
```

The critical constraint is the arrow direction: `morphos-core` does not import from either app. Only apps import from `morphos-core`.

### Intent → Layout Data Flow

```mermaid
sequenceDiagram
    participant UI as Intent Input Bar
    participant Eng as Engine
    participant IA as Intent Adapter (optional)
    participant DF as Deterministic Fallback
    participant Comp as Composer
    participant Reg as Module Registry
    participant Perm as Permission Checker
    participant WS as Workspace

    UI->>Eng: submitIntent(rawText)
    Eng->>Eng: IntentSchema.safeParse(rawText)
    alt Validation fails
        Eng-->>UI: StructuredError (invalid fields)
    end
    alt Intent Adapter reachable
        Eng->>IA: resolve(validatedInput)
        IA-->>Eng: Intent
    else Adapter unavailable
        Eng->>DF: resolve(validatedInput)
        DF-->>Eng: Intent
    end
    Eng->>Comp: compose(intent)
    Comp->>Reg: resolve(moduleId) for each module in plan
    Comp->>Perm: check(principal, moduleId, permissions)
    Perm-->>Comp: allow | deny per module
    Comp-->>Eng: ComposerResult { layout, denied }
    Eng->>Eng: LayoutModel.safeParse(layout)
    Eng->>WS: mountWorkspace(layout)
    WS-->>UI: render
```

---

## Components and Interfaces

### Intent System (`morphos-core/src/intent/`)

```typescript
// IntentSchema — Zod definition (types inferred via z.infer)
const IntentSchema = z.object({
  id:        z.string().uuid(),
  raw:       z.string().min(1),
  workspace: z.enum(["retail", "command"]),
  params:    z.record(z.unknown()).optional(),
  source:    z.enum(["adapter", "fallback", "direct"]),
  resolvedAt: z.string().datetime(),
})
type Intent = z.infer<typeof IntentSchema>

// IntentAdapterContract — optional plug-in interface
interface IntentAdapterContract {
  readonly name: string
  resolve(raw: string, signal: AbortSignal): Promise<Intent>
  healthCheck(): Promise<boolean>
}

// DeterministicFallback — pure function, no I/O
interface DeterministicFallback {
  resolve(raw: string): Intent | StructuredError
  readonly rules: ReadonlyMap<string, WorkspaceKey>
}
// WorkspaceKey is "retail" | "command"
```

The `Deterministic_Fallback` matches lowercased input against a `ReadonlyMap`. It resolves `"retail"` and `"command"` as a minimum. Additional keyword aliases (e.g., `"store"`, `"incident"`) can be added to the map without touching the engine.

### Module Registry (`morphos-core/src/registry/`)

```typescript
const ModuleContractSchema = z.object({
  id:          z.string().min(1),
  displayName: z.string(),
  version:     z.string().regex(/^\d+\.\d+\.\d+$/),
  capabilities: z.array(z.enum([
    "read:data", "write:data", "publish:events", "subscribe:events"
  ])),
  requiredPermissions: z.array(z.string()),
  inputSchema:  z.instanceof(z.ZodType).optional(),
  outputSchema: z.instanceof(z.ZodType).optional(),
  region:       z.enum(["header", "main", "sidebar", "footer"]),
  order:        z.number().int().nonneg(),
})
type ModuleContract = z.infer<typeof ModuleContractSchema>

interface ModuleRegistry {
  register(contract: ModuleContract, component: React.ComponentType<Record<string, unknown>>): void
  resolve(id: string): { contract: ModuleContract; component: React.ComponentType<Record<string, unknown>> } | undefined
  list(): ModuleContract[]
  has(id: string): boolean
}
```

Registration happens at app startup (`main.tsx`) before the engine renders. The registry is a plain `Map` wrapped by this interface. It never performs dynamic imports or `eval`. Failure to pass `ModuleContractSchema` validation throws synchronously at startup (Req 2.5).

### Layout Model (`morphos-core/src/composer/`)

```typescript
const LayoutRegionSchema = z.object({
  moduleId:     z.string(),
  region:       z.enum(["header", "main", "sidebar", "footer"]),
  order:        z.number().int().nonneg(),
  initialProps: z.record(z.unknown()).optional(),
})

const LayoutModelSchema = z.object({
  id:          z.string().uuid(),
  workspaceKey: z.enum(["retail", "command"]),
  regions:     z.array(LayoutRegionSchema).min(1),
  composedAt:  z.string().datetime(),
})
type Layout    = z.infer<typeof LayoutModelSchema>
type LayoutRegion = z.infer<typeof LayoutRegionSchema>

interface ComposerResult {
  layout:  Layout
  denied:  Array<{ moduleId: string; reason: string }>
  warnings: Array<{ moduleId: string; message: string }>
}
```

### Event Bus (`morphos-core/src/eventbus/`)

The Event Bus is a typed publish/subscribe channel. Each Workspace instantiation gets a **distinct** `EventBus` object; they share no internal state.

```typescript
type EventMap = Record<string, unknown>

interface EventBus<T extends EventMap> {
  emit<K extends keyof T>(event: K, payload: T[K]): void
  subscribe<K extends keyof T>(event: K, handler: (payload: T[K]) => void): () => void
  unsubscribe<K extends keyof T>(event: K, handler: (payload: T[K]) => void): void
  destroy(): void   // tears down all subscriptions; subsequent emit() calls are no-ops
}

// Factory — called once per workspace instantiation
function createEventBus<T extends EventMap>(): EventBus<T>

// React hook — modules consume this, never the EventBus directly
function useEventBus<T extends EventMap, K extends keyof T>(
  bus: EventBus<T>,
  event: K,
  handler: (payload: T[K]) => void
): void
```

The `destroy()` method sets an internal `destroyed` flag; any `emit` after destruction silently no-ops (Req 5.4, 5.5).

### Permission System (`morphos-core/src/permission/`)

```typescript
type Permission = string   // e.g. "stock:read", "sales:write", "incidents:update"

interface AuthorizationContext {
  principal: string        // session identity key
  grants: Set<Permission>
}

interface PermissionChecker {
  can(ctx: AuthorizationContext, permission: Permission): boolean
  canAll(ctx: AuthorizationContext, permissions: Permission[]): boolean
  // Returns all permissions the principal lacks
  missing(ctx: AuthorizationContext, permissions: Permission[]): Permission[]
}
```

**Role definitions for the hackathon demo:**

| Role | Grants |
|---|---|
| `viewer` | `stock:read`, `balances:read`, `alerts:read`, `incidents:read`, `resources:read`, `severity:read`, `timeline:read` |
| `operator` | All viewer grants + `sales:write`, `incidents:update` |
| `admin` | All operator grants + `stock:write`, `resources:write` |

Roles are stored as plain constants in `morphos-core` (the grant sets). The Principal identity in the demo hardcodes to `operator` so all demo paths work.

The checker is a pure function; it performs no network calls (Req 3.6). It is called by the Composer pre-mount and by each Module action handler.

### Workspace State (`morphos-core/src/workspace/`)

```typescript
type TransformationStatus = "idle" | "transforming" | "error"

interface WorkspaceState {
  workspaceKey:     WorkspaceKey | null
  layout:           Layout | null
  status:           TransformationStatus
  error:            StructuredError | null
  previousWorkspace: WorkspaceKey | null
}

interface WorkspaceStore extends WorkspaceState {
  beginTransformation(intent: Intent): void
  commitTransformation(layout: Layout): void
  abortTransformation(error: StructuredError): void
  resetError(): void
}
```

---

## Data Models

### Morph Retail

```typescript
// packages/morphos-core exports schema shapes; seed data lives in apps/morph-retail

interface Product {
  id:             string   // uuid
  name:           string
  sku:            string
  stockLevel:     number   // non-negative integer
  price:          number   // unit price in fictional currency
  alertThreshold: number   // alert fires when stockLevel < alertThreshold
}

interface SaleRecord {
  id:         string
  productId:  string
  quantity:   number   // positive integer
  totalValue: number   // quantity × price at time of sale
  timestamp:  string   // ISO 8601
}

interface RetailSummary {
  totalSales:      number
  totalRevenue:    number
  lowStockAlerts:  string[]   // product ids currently below threshold
}
```

### Morph Command

```typescript
type IncidentStatus   = "open" | "in-progress" | "resolved"
type IncidentPriority = "low" | "medium" | "high" | "critical"
type ResourceType     = "personnel" | "vehicle" | "equipment"
type ResourceStatus   = "available" | "deployed" | "unavailable"

interface Incident {
  id:        string
  title:     string
  severity:  IncidentPriority
  status:    IncidentStatus
  createdAt: string   // ISO 8601
  updatedAt: string   // ISO 8601
}

interface Resource {
  id:         string
  name:       string
  type:       ResourceType
  assignedTo: string | null   // incident id or null
  status:     ResourceStatus
}

interface ActivityEntry {
  id:         string
  incidentId: string
  actorId:    string
  action:     string   // human-readable description of the status transition
  timestamp:  string   // ISO 8601
}
```

### Event Payload Types

```typescript
// Retail workspace events
interface RetailEventMap {
  SaleRecorded: {
    saleId:     string
    productId:  string
    quantity:   number
    totalValue: number
  }
  StockUpdated: {
    productId:  string
    newLevel:   number
  }
}

// Command workspace events
interface CommandEventMap {
  IncidentUpdated: {
    incidentId: string
    oldStatus:  IncidentStatus
    newStatus:  IncidentStatus
  }
  ResourceAssigned: {
    resourceId:  string
    incidentId:  string
  }
}
```

---

## Simulated Data Layer

The `SimulatedDataStore` interface lives in `morphos-core`. Each app provides a concrete implementation with its own seed data. No real network calls are ever made.

### Interface (in `morphos-core`)

```typescript
interface SimulatedDataStore<TState, TEvent> {
  initialize(): void              // synchronous seed; idempotent — second call resets to seed
  getState(): Readonly<TState>
  dispatch(event: TEvent): Result<TState, StructuredError>
  subscribe(listener: () => void): () => void  // returns unsubscribe
  reset(): void
}
```

### Retail Seed Data (in `apps/morph-retail/src/data/`)

Eight fictional inventory items covering diverse categories (electronics, apparel, food, tools). Each item has a pre-configured `alertThreshold`. Three items start below threshold to exercise the Alerts_Module immediately.

### Command Seed Data (in `apps/morph-command/src/data/`)

Five fictional incidents in mixed statuses (two `open`, two `in-progress`, one `resolved`). Eight fictional resources assigned across incidents. Three pre-seeded `ActivityEntry` records giving the Timeline something to render at startup.

### Mutation and Referential Integrity

Before committing a `SaleRecord`, the store checks that `productId` exists in inventory. Before an `IncidentUpdated` dispatch, it checks that `incidentId` exists. Violations return a `StructuredError` without modifying state (Req 11.4–11.5).

### Reset / Seed Lifecycle

`initialize()` is called once in the app's `main.tsx`. It is idempotent: calling it again replaces state with the seed dataset (useful for Playwright test resets). The function is synchronous so modules receive data on first render without awaiting anything (Req 11.2).

---

## Intent Adapter Design

### Deterministic Fallback

The fallback is a pure function with a `ReadonlyMap<string, WorkspaceKey>`. It lowercases the raw input, trims whitespace, and scans the map for the first match.

```
"retail"  → { workspace: "retail" }
"store"   → { workspace: "retail" }
"shop"    → { workspace: "retail" }
"command" → { workspace: "command" }
"incident"→ { workspace: "command" }
"emergency"→{ workspace: "command" }
```

No network call is made. The map is a constant exported from `morphos-core`. Extending it requires editing one file and no engine changes (Req 1.6, 1.8).

### Optional AI Adapter

The `IntentAdapterContract` interface requires two methods: `resolve(raw, signal)` and `healthCheck()`. The engine calls `healthCheck()` on startup; if it returns `false` or throws, the engine marks the adapter unavailable and uses the fallback for the session. Future provider credentials stay server-side only, never in Vite environment variables or client bundles. This milestone implements the interface only; no network adapter or API keys are required.

---

## Module Registry Design

### Closed-World Pattern

The registry is populated exclusively at app startup. No dynamic import, `eval`, or network fetch of module code is ever performed. If a module identifier appears in a resolved `Intent` that is not in the registry, the Composer omits it and emits a warning event on the bus (Req 2.3, 2.4).

### Registration Flow

```mermaid
sequenceDiagram
    participant App as main.tsx (app)
    participant Reg as ModuleRegistry
    participant Eng as Engine

    App->>Reg: register(StockModuleContract, StockModule)
    Reg->>Reg: ModuleContractSchema.parse(contract)
    alt Validation fails
        Reg--xApp: throw RegistrationError (Req 2.5)
    end
    Reg->>Reg: map.set(contract.id, { contract, component })
    App->>Eng: start(registry, authContext, intentBar)
    Eng->>Eng: ready
```

Each app calls `register()` for every module before calling `engine.start()`. The registry reference is passed to the engine; the engine never calls `register()` itself.

---

## Permission Model

### Pre-Composition Check

For every module in the resolved intent plan, the Composer calls `permissionChecker.canAll(authCtx, module.requiredPermissions)`. Modules that fail are excluded from the `Layout` and recorded in `ComposerResult.denied`. The workspace renders with the permitted modules only; denied modules are not visible (Req 3.1–3.3).

### Per-Action Check

Each Module action handler calls `permissionChecker.can(authCtx, actionPermission)` before mutating state. On denial, the handler returns a `StructuredError` with `code: "PERMISSION_DENIED"`. The Module renders an inline error; the Engine is not involved in the UI presentation of the denial (Req 3.4–3.5).

### Authorization Context Lifecycle

The `AuthorizationContext` is created once per session and passed down through the React context. It is not re-evaluated unless the user's session changes. For the hackathon demo there is no login screen; the context is hardcoded to the `operator` role.

---

## Composer and Layout Engine

### Composition Algorithm

```
function compose(intent, registry, permChecker, authCtx):
  plan = intentToPlan(intent)                     // maps workspace key to ordered module list
  layout = { id: intent.id, workspaceKey: intent.workspace, regions: [], composedAt: intent.resolvedAt }
  denied = [], warnings = []

  for each moduleId in plan.modules:
    if not registry.has(moduleId):
      warnings.push({ moduleId, message: "not in registry" })
      continue
    { contract } = registry.resolve(moduleId)
    if not permChecker.canAll(authCtx, contract.requiredPermissions):
      denied.push({ moduleId, reason: "permission denied" })
      continue
    layout.regions.push({
      moduleId,
      region:       contract.region,
      order:        contract.order,
      initialProps: plan.initialProps[moduleId] ?? {}
    })

  sort layout.regions by (region, order) ascending
  LayoutModelSchema.parse(layout)                 // throws if invalid (Req 4.3)
  return { layout, denied, warnings }
```

The composition is deterministic: same intent + same registry + same permission state → same layout (Req 4.6).

### IntentPlan Structure

```typescript
interface IntentPlan {
  workspaceKey: WorkspaceKey
  modules: string[]                        // ordered module ids
  initialProps: Record<string, Record<string, unknown>>
}

// Static plans — defined in morphos-core, no business logic
const INTENT_PLANS: Record<WorkspaceKey, IntentPlan> = {
  retail: {
    workspaceKey: "retail",
    modules: ["stock", "sales", "balances", "alerts"],
    initialProps: {}
  },
  command: {
    workspaceKey: "command",
    modules: ["incidents", "resources", "severity", "timeline"],
    initialProps: {}
  }
}
```

### Slot Assignment

Each `LayoutRegion` has a `region` name and an `order` integer. The rendering component iterates the sorted `regions` array and mounts each module's React component into the appropriate CSS grid area. The grid has four named areas: `header`, `main`, `sidebar`, `footer`. Modules receive their `initialProps` as component props; they source live data from the workspace Zustand store.

---

## State Isolation

### Per-Workspace Zustand Store

Zustand's `createStore` factory (not the global singleton pattern) creates a fresh store for each workspace. The store reference is passed into the workspace's React subtree via context.

```typescript
// Called once per workspace mount — produces an isolated store instance
function createWorkspaceStore(key: WorkspaceKey, dataStore: SimulatedDataStore): WorkspaceStoreApi
```

The old store is dereferenced when the workspace unmounts. React's garbage collector reclaims it. No global state is mutated (Req 5.1, 5.5).

### Event Bus Cleanup

The Event Bus instance is created with `createEventBus()` per workspace and stored in the workspace context. On workspace unmount (triggered by the transformation lifecycle), `bus.destroy()` is called before the new workspace mounts. Any subscriber that survived in a closure receives no further events because `emit()` checks the `destroyed` flag (Req 5.4).

### Transformation Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Transforming: new intent (different workspace)
    Transforming --> Animating: ComposerResult ready
    Animating --> Mounting: exit animation complete
    Mounting --> Idle: enter animation complete
    Transforming --> Idle: transformation fails (restore previous)
    Animating --> Idle: ESC pressed (cancel, restore previous)

    note right of Transforming
      Engine ignores new intents
      during this window (Req 6.6)
    end note
```

Steps in detail:
1. `beginTransformation(intent)` — sets `status: "transforming"`, locks intent input bar
2. Composer runs synchronously; produces `ComposerResult`
3. If composition fails entirely, `abortTransformation(error)` restores previous workspace
4. Animation phase: Motion `AnimatePresence` plays exit on old workspace modules (opacity 0, y+20, 300 ms)
5. Old workspace unmounts: `bus.destroy()`, Zustand store dereferenced
6. New workspace mounts with fresh bus and store
7. Enter animation plays (opacity 1, y0, 300 ms, staggered by module index × 50 ms)
8. Total ≤ 800 ms (Req 6.3): exit 300 ms + layout settle 100 ms + enter 300 ms + buffer 100 ms
9. `commitTransformation(layout)` — sets `status: "idle"`, unlocks intent input bar, moves focus (Req 10.2)

---

## Transformation Animation

### Strategy

Motion's `AnimatePresence` wraps the workspace render tree. When the workspace key changes, the outgoing tree triggers its `exit` variants, then unmounts; the incoming tree plays its `initial → animate` variants.

```tsx
// Pseudocode — not implementation
<AnimatePresence mode="wait">
  <motion.div
    key={workspaceKey}
    initial={{ opacity: 0, y: 20 }}
    animate={{ opacity: 1, y: 0 }}
    exit={{ opacity: 0, y: -20 }}
    transition={{ duration: 0.3, ease: "easeInOut" }}
  >
    {modules.map((m, i) => (
      <motion.div
        key={m.id}
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: i * 0.05, duration: 0.25 }}
      >
        <ModuleComponent {...m.props} />
      </motion.div>
    ))}
  </motion.div>
</AnimatePresence>
```

`mode="wait"` ensures the exit animation finishes before the enter animation begins, keeping the two workspaces off-screen simultaneously only during the crossover instant.

### Reduced Motion

A `useReducedMotion()` hook (provided by Motion) is read at the animation root. When `true`, all durations are set to 150 ms and transforms are removed, leaving only opacity (Req 9.4).

### Escape Key Cancellation

A `useEffect` in the Engine's root registers a `keydown` listener for `Escape`. If `status === "transforming"`, it calls `abortTransformation()` and restores the previous workspace (Req 9.3). The listener is removed when the Engine unmounts.

---

## First Vertical Slice (48-Hour Build Order)

This sequence delivers the WOW MOMENT demo with the minimum viable set of P0 pieces.

### Hour 0–4: Monorepo Scaffold

1. `pnpm init` at root, add `pnpm-workspace.yaml`
2. Create `packages/morphos-core` with strict `tsconfig.json`
3. Create `apps/morph-retail` and `apps/morph-command` with Vite + React + Tailwind
4. Wire workspace dependencies in `package.json` files
5. Verify `pnpm install and both Vite build/startup checks` boots both apps

### Hour 4–10: morphos-core Contracts

6. Write `IntentSchema`, `ModuleContractSchema`, `LayoutModelSchema` (all Zod)
7. Export inferred TypeScript types from each schema
8. Write `createEventBus` factory with typed channels and `destroy()`
9. Write `ModuleRegistry` (Map wrapper with validation)
10. Write `PermissionChecker` (pure function, role constants)
11. Write `Composer` (deterministic algorithm above)
12. Write `DeterministicFallback` (keyword map)
13. Write `WorkspaceState` Zustand store factory
14. **Run unit tests** — all core contracts pass

### Hour 10–16: Retail App

15. Write retail data models and seed dataset (8 items, 3 below threshold)
16. Implement `RetailSimulatedDataStore`
17. Implement `StockModule`, `SalesModule`, `Balances_Module`, `AlertsModule` as React components
18. Register all four modules in `morph-retail/main.tsx`
19. Wire `SaleRecorded` → EventBus → BalancesModule + StockModule updates
20. Verify retail workspace renders and sale events propagate live

### Hour 16–20: Command App

21. Write command data models and seed dataset (5 incidents, 8 resources)
22. Implement `CommandSimulatedDataStore`
23. Implement `IncidentsModule`, `ResourcesModule`, `SeverityModule`, `TimelineModule`
24. Register all four modules in `morph-command/main.tsx`
25. Wire `IncidentUpdated` → EventBus → TimelineModule + SeverityModule updates

### Hour 20–26: Transformation and Intent Bar

26. Implement intent input bar (persistent across workspaces, keyboard shortcut `/`)
27. Implement `WorkspaceTransformationController` using `AnimatePresence`
28. Implement escape key cancellation
29. Connect Deterministic_Fallback to input bar
30. Verify full WOW MOMENT scenario end-to-end in browser

### Hour 26–36: Tests

31. Unit tests for IntentSchema, ModuleRegistry, PermissionChecker, Composer
32. Property tests (fast-check): serialization round-trip, isolation invariant, closed-world enforcement
33. Playwright E2E: empty → retail → sale → command → verify isolation

### Hour 36–48: Polish

34. Tailwind styling pass, reduced-motion support
35. Accessibility pass: aria labels, aria-live regions, focus management
36. P1 cleanup: accessibility, simulated data layer refinements
37. Final demo rehearsal

---

## Error Handling

### StructuredError Type

All errors the engine returns to callers are `StructuredError` objects, never bare `Error` instances:

```typescript
interface StructuredError {
  code:    string    // e.g. "INTENT_INVALID", "MODULE_NOT_FOUND", "PERMISSION_DENIED", "TRANSFORM_FAILED"
  message: string
  fields?: string[]  // for validation errors: which fields failed
  context?: unknown  // additional debugging data
}
```

### Error Surfaces

| Scenario | Behavior |
|---|---|
| IntentSchema validation fails | Returns `StructuredError`; intent input bar shows inline message |
| Module not in registry | Omits module, adds warning; workspace renders without it |
| All modules denied (permission) | `abortTransformation`; previous workspace restored; error notification shown |
| Composer output fails LayoutModel schema | `abortTransformation`; previous workspace restored |
| Transformation in progress and new intent arrives | New intent silently ignored until `status === "idle"` |
| Simulated store referential integrity violation | Returns `StructuredError`; Module shows inline validation error |
| Environment variable absent at startup | Logs warning; activates Deterministic_Fallback; no uncaught exception |

---

## Testing Strategy

### Unit Tests (Vitest)

Unit tests live in `tests/unit/` and cover discrete, deterministic functions from `morphos-core`:

- `IntentSchema`: one valid case, one missing-required-field, one extra-field
- `ModuleContractSchema`: valid registration, schema failure throws at startup
- `PermissionChecker`: one allow and one deny per module (Req 14.2)
- `Composer`: correct layout for `retail` and `command` intents (Req 14.4)
- `DeterministicFallback`: all six keyword aliases resolve correctly; unknown input returns error
- `EventBus`: publish/subscribe, destroy prevents delivery, cross-instance isolation
- `SimulatedDataStore`: referential integrity rejection, idempotent `initialize()`

### Property-Based Tests (fast-check + @fast-check/vitest)

Library: `fast-check` with `@fast-check/vitest` integration. Each `testProp` call runs 100 iterations minimum.

Tag format per design property: `// Feature: morphos-foundation, Property N: <property_text>`

See Correctness Properties section for the full list of properties. Each property maps to exactly one `testProp` call.

### End-to-End Tests (Playwright)

One spec file covers the WOW MOMENT scenario (Req 14.5):

1. Load empty workspace
2. Type `"retail"` in intent bar, press Enter
3. Assert all four retail modules render
4. Record a sale in SalesModule
5. Assert Balances_Module total updated, Stock_Module quantity decremented
6. Type `"command"` in intent bar, press Enter
7. Assert transformation animation completes (wait for `status: idle`)
8. Assert all four command modules render
9. Assert no retail module is visible
10. Assert no retail event handler receives further events (isolation check via test double)

Playwright tests run against `vite preview` builds so they test the actual bundle, not the dev server.

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Intent round-trip serialization

*For any* `Intent` object that satisfies `IntentSchema`, serializing it to JSON and parsing it back through `IntentSchema.parse` SHALL produce a value that is structurally equivalent to the original.

**Validates: Requirements 1.1, 1.2**

### Property 2: IntentSchema rejects missing required fields

*For any* input object derived from a valid `Intent` with one required field removed, `IntentSchema.safeParse` SHALL return `success: false` and SHALL identify the missing field in its error list.

**Validates: Requirements 1.3**

### Property 3: Deterministic Fallback determinism

*For any* intent string that matches a Deterministic_Fallback rule, calling `fallback.resolve` any number of times with that string SHALL always return the same `Intent` workspace key regardless of invocation count or order.

**Validates: Requirements 1.6**

### Property 4: Layout round-trip serialization

*For any* `Layout` produced by the Composer, serializing it to JSON and parsing it back through `LayoutModelSchema.parse` SHALL produce a value structurally equivalent to the original.

**Validates: Requirements 4.1, 4.2**

### Property 5: Layout region order preservation

*For any* two `LayoutRegion` entries `A` and `B` in the same region where `A.order < B.order`, the composed `Layout`'s `regions` array SHALL list `A` before `B`.

**Validates: Requirements 4.4, 4.5**

### Property 6: Composer determinism

*For any* `Intent`, `ModuleRegistry`, and `AuthorizationContext` triple with no mutations between calls, invoking `compose` twice SHALL produce structurally identical `ComposerResult` values.

**Validates: Requirements 4.6**

### Property 7: Permission model — no silent elevation

*For any* `AuthorizationContext` that lacks permission `P` and any module `M` requiring `P`, the composed `Layout` SHALL not contain a `LayoutRegion` with `moduleId === M.id`.

**Validates: Requirements 3.1, 3.2, 3.3**

### Property 8: Permission check idempotence

*For any* `AuthorizationContext` and module `M`, calling `permissionChecker.canAll(ctx, M.requiredPermissions)` any number of times with no state change between calls SHALL return the same boolean value each time.

**Validates: Requirements 3.6, 3.7**

### Property 9: Event bus isolation invariant

*For any* two distinct `EventBus` instances `B1` and `B2` created by `createEventBus`, an event emitted on `B1` SHALL never be received by any handler subscribed on `B2`, regardless of event name or publish order.

**Validates: Requirements 5.1, 5.2, 5.3**

### Property 10: Closed-world registry enforcement

*For any* module identifier not present in the `ModuleRegistry`, the Composer's output `Layout.regions` SHALL not contain any entry with that `moduleId`, regardless of what the resolved `Intent` requested.

**Validates: Requirements 2.2, 2.3, 2.4**

### Property 11: ModuleContract registry integrity

*For any* module identifier present in the `ModuleRegistry`, parsing its stored `ModuleContract` through `ModuleContractSchema` SHALL always succeed.

**Validates: Requirements 2.1, 2.5**

### Property 12: Balance consistency

*For any* sequence of `SaleRecorded` events, the value returned by `RetailSimulatedDataStore.getState().summary.totalRevenue` SHALL equal the arithmetic sum of all `totalValue` fields across every event in that sequence.

**Validates: Requirements 7.3, 7.4**

### Property 13: Stock decrement invariant

*For any* product with initial `stockLevel` Q and any sequence of `SaleRecorded` events for that product with quantities q₁, q₂, … qN, the `stockLevel` returned by `getState()` SHALL equal `Q − (q₁ + q₂ + … + qN)`.

**Validates: Requirements 7.5**

### Property 14: Alert threshold invariant

*For any* product with current `stockLevel` Q and `alertThreshold` T, `getState().summary.lowStockAlerts` SHALL contain that product's id if and only if `Q < T`.

**Validates: Requirements 7.6**

### Property 15: Severity count invariant

*For any* priority level P, `CommandSimulatedDataStore.getState().severityCounts[P]` SHALL equal the count of incidents whose `status === "open"` and `priority === P` at that point in time.

**Validates: Requirements 8.6**

### Property 16: SimulatedDataStore idempotent seeding

*For any* `SimulatedDataStore`, calling `initialize()` once and calling it twice SHALL produce identical state snapshots (no duplicate records, same seed values).

**Validates: Requirements 11.2, 11.6**

### Property 17: Simulated referential integrity invariant

*For any* `SaleRecord` where `productId` does not exist in the current `RetailSimulatedDataStore` inventory, dispatching that record SHALL return a `StructuredError` and the store state SHALL remain unchanged.

**Validates: Requirements 11.4, 11.5**

## MORPH-03A controlled milestone decisions
Tasks 1-10 only. Playwright installation and all app modules/transformations stay deferred. Registry seals on first composition; registration is trusted startup code only. Composer does not accept executable code or module selection from intent params. To satisfy determinism, fallback uses stable per-workspace UUIDs and epoch metadata, not invocation timestamps; compose reuses validated intent metadata. These IDs identify plans, not runtime instances. Each workspace gets a distinct store and event bus. CoreError carries structured validation details. executeAuthorizedAction rechecks current grants against trusted action declarations before invoking a callback. Concrete data stores and render-time mounting belong to later tasks. Provider credentials remain server-side only; this milestone contains an adapter interface, no provider calls.
