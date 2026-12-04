# Implementation Plan: MorphOS Foundation

## Overview

Implement the MorphOS Foundation adaptive interface engine as a plain pnpm workspace monorepo, targeting the Kiroween 2026 hackathon 48-hour window (November 23–24, 2026). The plan follows the First Vertical Slice from the design document: scaffold → core contracts → permission → composer → intent → retail app → command app → transformation → tests → polish.

All tasks use TypeScript 5 with strict mode. The monorepo contains `packages/morphos-core` (engine, no app logic), `apps/morph-retail`, `apps/morph-command`, and `tests/`.

## Tasks

- [x] 1. Scaffold monorepo structure and tooling
  - Create root `package.json` with pnpm workspace configuration and pnpm scripts (`build`, `test`, `typecheck`)
  - Create `pnpm-workspace.yaml` listing `packages/*` and `apps/*`
  - Use pnpm recursive scripts for build, test and typecheck; do not create turbo.json
  - Create `packages/morphos-core/` with `package.json`, `tsconfig.json` (`strict: true`, no `any` in exports), and empty `src/index.ts` barrel
  - Create `apps/morph-retail/` with Vite 5 + React 18 + TypeScript 5 + Tailwind CSS 3 — `package.json` depending on `@morphos/core` workspace dep, `vite.config.ts`, `index.html`, `src/main.tsx`
  - Create `apps/morph-command/` with the same Vite 5 + React 18 + TypeScript 5 + Tailwind CSS 3 scaffold
  - Create `tests/` directory with `package.json` depending on `@morphos/core` workspace dep; configure Vitest 2 with `--run` flag support
  - Install `zod`, `zustand`, `motion`, `fast-check`, `@fast-check/vitest`, `vitest` dependencies at appropriate package scopes; defer Playwright to Task 21
  - Create root `.gitignore` excluding `.env`, `*.secret`, `node_modules/`, `dist/`, local dependency caches
  - Verify pnpm install, both Vite builds and bounded loopback startup checks
  - _Requirements: 12.1, 12.2, 13.2, 15.1, 15.2, 15.3_

- [x] 2. Implement `morphos-core` Zod schemas and inferred types
  - [x] 2.1 Implement `IntentSchema` and `Intent` type in `src/intent/`
    - Define Zod schema with fields: `id` (uuid), `raw` (min 1), `workspace` (enum `"retail" | "command"`), `params` (optional record), `source` (enum `"adapter" | "fallback" | "direct"`), `resolvedAt` (datetime)
    - Export inferred `Intent` type via `z.infer<typeof IntentSchema>`
    - Export `StructuredError` interface (`code`, `message`, `fields?`, `context?`)
    - _Requirements: 1.1, 1.2, 1.3, 15.4, 15.5_

  - [x]* 2.2 Write property test: Intent round-trip serialization (Property 1)
    - **Property 1: Intent round-trip serialization**
    - **Validates: Requirements 1.1, 1.2**
    - Use `fc.record` to generate arbitrary valid `Intent` objects; assert `IntentSchema.parse(JSON.parse(JSON.stringify(intent)))` is structurally equivalent to original
    - Tag: `// Feature: morphos-foundation, Property 1: Intent round-trip serialization`

  - [x]* 2.3 Write property test: IntentSchema rejects missing required fields (Property 2)
    - **Property 2: IntentSchema rejects missing required fields**
    - **Validates: Requirements 1.3**
    - Generate valid `Intent` objects then remove one required field at a time; assert `safeParse` returns `success: false` with the missing field identified
    - Tag: `// Feature: morphos-foundation, Property 2: IntentSchema rejects missing required fields`

  - [x] 2.4 Implement `ModuleContractSchema` and `ModuleContract` type in `src/registry/`
    - Define Zod schema with fields: `id`, `displayName`, `version` (semver regex), `capabilities` (array of enum), `requiredPermissions` (string array), `inputSchema` (optional ZodType), `outputSchema` (optional ZodType), `region` (enum `"header" | "main" | "sidebar" | "footer"`), `order` (non-negative int)
    - Export inferred `ModuleContract` type via `z.infer`
    - _Requirements: 2.1, 2.5, 15.5_

  - [x] 2.5 Implement `LayoutRegionSchema`, `LayoutModelSchema`, and inferred types in `src/composer/`
    - Define `LayoutRegionSchema` with `moduleId`, `region`, `order`, `initialProps?`
    - Define `LayoutModelSchema` with `id` (uuid), `workspaceKey`, `regions` (min 1 array), `composedAt` (datetime)
    - Export inferred `Layout`, `LayoutRegion` types and `ComposerResult` interface
    - _Requirements: 4.1, 4.2, 15.5_

  - [x]* 2.6 Write property test: Layout round-trip serialization (Property 4)
    - **Property 4: Layout round-trip serialization**
    - **Validates: Requirements 4.1, 4.2**
    - Generate arbitrary valid `Layout` objects; assert `LayoutModelSchema.parse(JSON.parse(JSON.stringify(layout)))` is structurally equivalent to original
    - Tag: `// Feature: morphos-foundation, Property 4: Layout round-trip serialization`

- [x] 3. Implement `EventBus` factory and `useEventBus` hook in `src/eventbus/`
  - [x] 3.1 Implement `createEventBus` factory and `useEventBus` hook
    - Implement `createEventBus<T extends EventMap>()` factory returning `EventBus<T>` with `emit`, `subscribe`, `unsubscribe`, `destroy` methods
    - `destroy()` sets internal `destroyed` flag; subsequent `emit()` calls are silent no-ops
    - Implement `useEventBus<T, K>` React hook that subscribes on mount and unsubscribes on cleanup
    - Export `EventBus`, `EventMap` types and `createEventBus`, `useEventBus` from barrel
    - _Requirements: 5.1, 5.4, 5.5, 5.6_

  - [x]* 3.2 Write property test: Event bus isolation invariant (Property 9)
    - **Property 9: Event bus isolation invariant**
    - **Validates: Requirements 5.1, 5.2, 5.3**
    - Create two independent `EventBus` instances; emit arbitrary events on each; assert no handler on `B2` ever fires when event is emitted on `B1`
    - Tag: `// Feature: morphos-foundation, Property 9: Event bus isolation invariant`

- [x] 4. Implement `ModuleRegistry` in `src/registry/`
  - [x] 4.1 Implement `ModuleRegistry` backed by a plain `Map`
    - `register(contract, component)` calls `ModuleContractSchema.parse(contract)` and throws `RegistrationError` on failure
    - Implement `resolve(id)`, `list()`, `has(id)` methods
    - Export `ModuleRegistry` interface and `createModuleRegistry` factory from barrel
    - _Requirements: 2.1, 2.2, 2.4, 2.5_

  - [x]* 4.2 Write property test: ModuleContract registry integrity (Property 11)
    - **Property 11: ModuleContract registry integrity**
    - **Validates: Requirements 2.1, 2.5**
    - For any module id present in the registry, assert `ModuleContractSchema.parse(registry.resolve(id).contract)` succeeds
    - Tag: `// Feature: morphos-foundation, Property 11: ModuleContract registry integrity`

- [x] 5. Implement `PermissionChecker` and role constants in `src/permission/`
  - [x] 5.1 Implement `PermissionChecker` as pure functions and define role constants
    - Define `Permission` type (string), `AuthorizationContext` interface (`principal`, `grants: Set<Permission>`)
    - Implement `PermissionChecker` with `can`, `canAll`, `missing` as pure functions — no network calls
    - Define role grant constants: `VIEWER_GRANTS`, `OPERATOR_GRANTS`, `ADMIN_GRANTS` as `Set<Permission>` constants
    - Export all types and the checker from barrel
    - _Requirements: 3.1, 3.2, 3.6, 3.7_

  - [x]* 5.2 Write property test: Permission check idempotence (Property 8)
    - **Property 8: Permission check idempotence**
    - **Validates: Requirements 3.6, 3.7**
    - For any `AuthorizationContext` and module contract, calling `canAll` N times with no state mutation between calls always returns the same boolean
    - Tag: `// Feature: morphos-foundation, Property 8: Permission check idempotence`

- [x] 6. Implement `Composer` in `src/composer/`
  - [x] 6.1 Implement `compose` function and `INTENT_PLANS` constant
    - Implement `compose(intent, registry, permChecker, authCtx)` using the algorithm from the design: iterate `INTENT_PLANS[intent.workspace].modules`, registry-check each, permission-check each, build `Layout`, sort regions by `(region, order)`, validate with `LayoutModelSchema.parse`
    - Implement `INTENT_PLANS` constant with `retail` and `command` plans
    - Return `ComposerResult { layout, denied, warnings }`
    - Emit bus warning (via callback) when a module id is missing from the registry
    - _Requirements: 2.3, 4.1, 4.3, 4.4, 4.5, 4.6_

  - [x]* 6.2 Write property test: Composer determinism (Property 6)
    - **Property 6: Composer determinism**
    - **Validates: Requirements 4.6**
    - For any `Intent`, `ModuleRegistry`, and `AuthorizationContext` triple, calling `compose` twice with no mutations between calls produces structurally identical `ComposerResult`
    - Tag: `// Feature: morphos-foundation, Property 6: Composer determinism`

  - [x]* 6.3 Write property test: Layout region order preservation (Property 5)
    - **Property 5: Layout region order preservation**
    - **Validates: Requirements 4.4, 4.5**
    - For any two `LayoutRegion` entries `A` and `B` in the same region where `A.order < B.order`, assert `A` appears before `B` in `layout.regions`
    - Tag: `// Feature: morphos-foundation, Property 5: Layout region order preservation`

  - [x]* 6.4 Write property test: Permission model — no silent elevation (Property 7)
    - **Property 7: Permission model — no silent elevation**
    - **Validates: Requirements 3.1, 3.2, 3.3**
    - For any `AuthorizationContext` lacking permission `P` for module `M`, assert `M.id` does not appear in `layout.regions`
    - Tag: `// Feature: morphos-foundation, Property 7: Permission model — no silent elevation`

  - [x]* 6.5 Write property test: Closed-world registry enforcement (Property 10)
    - **Property 10: Closed-world registry enforcement**
    - **Validates: Requirements 2.2, 2.3, 2.4**
    - For any module id not present in the registry, assert it does not appear in `layout.regions` regardless of what the resolved `Intent` requested
    - Tag: `// Feature: morphos-foundation, Property 10: Closed-world registry enforcement`

- [x] 7. Implement `DeterministicFallback` and `WorkspaceState` store in `src/intent/` and `src/workspace/`
  - [x] 7.1 Implement `DeterministicFallback` keyword map and `createWorkspaceStore` Zustand factory
    - Implement `DeterministicFallback` as a pure function with `ReadonlyMap<string, WorkspaceKey>` containing the six keyword aliases from the design (`"retail"`, `"store"`, `"shop"`, `"command"`, `"incident"`, `"emergency"`)
    - Input is lowercased and trimmed before map lookup; unknown input returns `StructuredError`
    - Implement `WorkspaceState` interface and `createWorkspaceStore(key, dataStore)` Zustand store factory with `beginTransformation`, `commitTransformation`, `abortTransformation`, `resetError` actions
    - Export `DeterministicFallback`, `WorkspaceKey`, `WorkspaceState`, `WorkspaceStore`, `createWorkspaceStore` from barrel
    - _Requirements: 1.5, 1.6, 1.7, 1.8, 5.1, 5.5_

  - [x]* 7.2 Write property test: Deterministic Fallback determinism (Property 3)
    - **Property 3: Deterministic Fallback determinism**
    - **Validates: Requirements 1.6**
    - For any intent string matching a known rule, calling `fallback.resolve` N times always returns the same `workspace` key
    - Tag: `// Feature: morphos-foundation, Property 3: Deterministic Fallback determinism`

- [x] 8. Implement `SimulatedDataStore` interface in `src/data/`
  - Define `SimulatedDataStore<TState, TEvent>` interface with `initialize()`, `getState()`, `dispatch(event)`, `subscribe(listener)`, `reset()` methods
  - `initialize()` is synchronous and idempotent — second call resets to seed
  - Export interface and `Result<T, E>` type from barrel; no seed data lives in `morphos-core`
  - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 12.1, 12.3_

- [x] 9. Export `morphos-core` barrel and wire `IntentAdapterContract`
  - Implement `IntentAdapterContract` interface (`name`, `resolve(raw, signal)`, `healthCheck()`) in `src/intent/`
  - Export all public types, schemas, factories, and interfaces from `packages/morphos-core/src/index.ts`
  - Confirm no imports from `apps/` exist in `morphos-core`; confirm `strict: true` and no `any` in public exports
  - _Requirements: 1.4, 1.8, 12.1, 12.2, 15.4_

- [x] 10. Checkpoint — core contracts complete
  - Ensure all tests pass, ask the user if questions arise.

- [x] 11. Implement `morph-retail` simulated data layer in `apps/morph-retail/src/data/`
  - [x] 11.1 Implement `RetailSimulatedDataStore` with seed data and event dispatch
    - Define `Product`, `SaleRecord`, `RetailSummary` data model types
    - Seed dataset: 8 fictional inventory items (diverse categories: electronics, apparel, food, tools) with `alertThreshold`; 3 items start below threshold
    - Implement `RetailSimulatedDataStore` conforming to `SimulatedDataStore<RetailState, RetailEvent>` with `SaleRecorded` and `StockUpdated` event dispatch
    - `dispatch(SaleRecorded)` checks `productId` exists before mutating state; returns `StructuredError` on referential integrity violation
    - `initialize()` is synchronous and idempotent
    - Define `RetailEventMap` with `SaleRecorded` and `StockUpdated` payload types
    - _Requirements: 7.1, 7.7, 7.8, 11.1, 11.2, 11.3, 11.4, 11.5, 11.6_

  - [x]* 11.2 Write property test: Balance consistency (Property 12)
    - **Property 12: Balance consistency**
    - **Validates: Requirements 7.3, 7.4**
    - For any sequence of `SaleRecorded` events, assert `getState().summary.totalRevenue` equals the arithmetic sum of all `totalValue` fields in that sequence
    - Tag: `// Feature: morphos-foundation, Property 12: Balance consistency`

  - [x]* 11.3 Write property test: Stock decrement invariant (Property 13)
    - **Property 13: Stock decrement invariant**
    - **Validates: Requirements 7.5**
    - For any product with initial `stockLevel` Q and a sequence of sales with quantities q₁…qN, assert `getState()` stock equals `Q − sum(q₁…qN)`
    - Tag: `// Feature: morphos-foundation, Property 13: Stock decrement invariant`

  - [x]* 11.4 Write property test: Alert threshold invariant (Property 14)
    - **Property 14: Alert threshold invariant**
    - **Validates: Requirements 7.6**
    - For any product with `stockLevel` Q and `alertThreshold` T, assert `lowStockAlerts` contains the product id if and only if `Q < T`
    - Tag: `// Feature: morphos-foundation, Property 14: Alert threshold invariant`

  - [x]* 11.5 Write property test: SimulatedDataStore idempotent seeding (Property 16)
    - **Property 16: SimulatedDataStore idempotent seeding**
    - **Validates: Requirements 11.2, 11.6**
    - Assert calling `initialize()` twice produces the same state snapshot as calling it once — no duplicate records, same seed values
    - Tag: `// Feature: morphos-foundation, Property 16: SimulatedDataStore idempotent seeding`

  - [x]* 11.6 Write property test: Simulated referential integrity invariant (Property 17)
    - **Property 17: Simulated referential integrity invariant**
    - **Validates: Requirements 11.4, 11.5**
    - For any `SaleRecord` whose `productId` does not exist in inventory, assert `dispatch` returns `StructuredError` and store state is unchanged
    - Tag: `// Feature: morphos-foundation, Property 17: Simulated referential integrity invariant`

- [x] 12. Implement Morph Retail React module components in `apps/morph-retail/src/modules/`
  - [x] 12.1 Implement `StockModule` component
    - Display fictional inventory items with name, quantity, unit price from `RetailSimulatedDataStore`
    - Subscribe to `StockUpdated` events via `useEventBus` and re-render on quantity changes
    - Region: `main`, order: `0`
    - _Requirements: 7.2, 7.5_

  - [x] 12.2 Implement `SalesModule` component
    - Render sale form with item selector and quantity input (positive integer validation)
    - On submit: validate item exists and quantity > 0; on failure show inline validation error without submitting
    - On success: `dispatch(SaleRecorded)` to `RetailSimulatedDataStore`, then `emit("SaleRecorded", payload)` on the workspace `EventBus`
    - Region: `sidebar`, order: `0`
    - _Requirements: 7.3, 7.7_

  - [x] 12.3 Implement `BalancesModule` component
    - Subscribe to `SaleRecorded` events via `useEventBus`; display running `totalRevenue` and `totalSales` from store
    - Update displayed balance on each received event without page reload
    - Region: `header`, order: `0`
    - _Requirements: 7.4_

  - [x] 12.4 Implement `AlertsModule` component
    - Read `lowStockAlerts` from `RetailSimulatedDataStore.getState().summary`
    - Re-render on `StockUpdated` events; display low-stock alert per item below threshold
    - Region: `footer`, order: `0`
    - _Requirements: 7.6_

  - [x] 12.5 Register all four retail modules in `apps/morph-retail/src/main.tsx`
    - Create `ModuleRegistry` instance; call `register(contract, component)` for `StockModule`, `SalesModule`, `BalancesModule`, `AlertsModule` with conforming `ModuleContract` objects
    - Call `RetailSimulatedDataStore.initialize()` synchronously before engine start
    - _Requirements: 2.1, 2.5, 2.6, 7.1_

- [x] 13. Implement `morph-command` simulated data layer in `apps/morph-command/src/data/`
  - [x] 13.1 Implement `CommandSimulatedDataStore` with seed data and event dispatch
    - Define `Incident`, `Resource`, `ActivityEntry` data model types with correct status/priority/resource-type enums
    - Seed dataset: 5 fictional incidents (2 `open`, 2 `in-progress`, 1 `resolved`), 8 fictional resources, 3 pre-seeded `ActivityEntry` records
    - Implement `CommandSimulatedDataStore` conforming to `SimulatedDataStore<CommandState, CommandEvent>` with `IncidentUpdated` and `ResourceAssigned` event dispatch
    - `dispatch(IncidentUpdated)` checks `incidentId` exists before mutating; returns `StructuredError` on integrity violation
    - `initialize()` is synchronous and idempotent
    - Define `CommandEventMap` with `IncidentUpdated` and `ResourceAssigned` payload types
    - _Requirements: 8.1, 8.7, 11.1, 11.2, 11.3, 11.4, 11.5, 11.6_

  - [x]* 13.2 Write property test: Severity count invariant (Property 15)
    - **Property 15: Severity count invariant**
    - **Validates: Requirements 8.6**
    - For any priority level `P`, assert `getState().severityCounts[P]` equals the count of incidents with `status === "open"` and `priority === P` at that point
    - Tag: `// Feature: morphos-foundation, Property 15: Severity count invariant`

- [x] 14. Implement Morph Command React module components in `apps/morph-command/src/modules/`
  - [x] 14.1 Implement `IncidentsModule` component
    - Display at least 3 fictional incidents with name, status badge, priority indicator from `CommandSimulatedDataStore`
    - Render status update control per incident; on update: `dispatch(IncidentUpdated)` then `emit("IncidentUpdated", payload)` on workspace `EventBus`
    - Region: `main`, order: `0`
    - _Requirements: 8.2, 8.3_

  - [x] 14.2 Implement `ResourcesModule` component
    - Display fictional resource records with name, type, and assigned incident id from seed data
    - Subscribe to `ResourceAssigned` events and re-render on assignment changes
    - Region: `sidebar`, order: `0`
    - _Requirements: 8.5_

  - [x] 14.3 Implement `SeverityModule` component
    - Display count of open incidents grouped by priority level (`low`, `medium`, `high`, `critical`)
    - Subscribe to `IncidentUpdated` via `useEventBus`; recompute counts on each event
    - Region: `header`, order: `0`
    - _Requirements: 8.6_

  - [x] 14.4 Implement `TimelineModule` component
    - Subscribe to `IncidentUpdated` events via `useEventBus`; prepend a new `ActivityEntry` to the feed with timestamp, incident name, and status transition
    - Render entries in most-recent-first order
    - Region: `footer`, order: `0`
    - _Requirements: 8.4_

  - [x] 14.5 Register all four command modules in `apps/morph-command/src/main.tsx`
    - Create `ModuleRegistry` instance; call `register` for `IncidentsModule`, `ResourcesModule`, `SeverityModule`, `TimelineModule`
    - Call `CommandSimulatedDataStore.initialize()` synchronously before engine start
    - _Requirements: 2.1, 2.5, 2.6, 8.1_

- [x] 15. Checkpoint — both applications render seed data
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 16. Implement intent input bar in `apps/morph-retail/src/` and `apps/morph-command/src/` (shared component in `morphos-core` or a shared UI layer)
  - Render a persistent intent input `<input>` element visible in every workspace state including during transformation
  - On form submit: pass raw text to `DeterministicFallback.resolve`; show loading indicator while resolving; show inline error on `StructuredError` without hiding the input
  - Implement `/` keyboard shortcut: when no other input is focused, focus the intent bar
  - Add `aria-label` to the intent input; mark it `aria-busy` during resolution
  - _Requirements: 16.1, 16.2, 16.3, 16.4, 16.5_

- [ ] 17. Implement `WorkspaceTransformationController` with Motion `AnimatePresence`
  - Create `WorkspaceTransformationController` component in each app's `src/` that wraps the workspace render tree in `<AnimatePresence mode="wait">`
  - Outgoing workspace: `exit={{ opacity: 0, y: -20 }}`, duration 300 ms
  - Incoming workspace: `initial={{ opacity: 0, y: 20 }}`, `animate={{ opacity: 1, y: 0 }}`, duration 300 ms; modules staggered by `index * 50 ms`
  - Use `useReducedMotion()` hook: when `true`, set all durations to 150 ms and remove transform (`y`) animations — opacity only
  - Register `keydown` listener for `Escape` via `useEffect`; if `status === "transforming"`, call `abortTransformation()` and restore previous workspace
  - Total transformation (exit + settle + enter) ≤ 800 ms
  - Lock the intent input bar (`aria-disabled`) during transformation; unlock and move focus to first focusable element of incoming workspace on `commitTransformation`
  - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 9.1, 9.2, 9.3, 9.4, 10.2_

- [-] 18. Wire engine: connect intent bar → fallback → composer → workspace transformation → module mount
  - Connect `DeterministicFallback` output to `WorkspaceTransformationController`: on new intent resolving to a different workspace, call `beginTransformation(intent)`, run `compose(intent, registry, permChecker, authCtx)`, then `commitTransformation(layout)` or `abortTransformation(error)` on failure
  - Hardcode `AuthorizationContext` to `operator` role grants for hackathon demo
  - On transformation failure (all modules denied, schema error): call `abortTransformation`, restore previous workspace, display error notification
  - Ignore additional intents while `status === "transforming"` (Req 6.6)
  - On workspace unmount: call `bus.destroy()` and dereference the Zustand store; mount new workspace with fresh bus and store
  - Verify full WOW MOMENT scenario works end-to-end in the browser
  - _Requirements: 1.4, 1.5, 3.1, 3.3, 5.4, 5.5, 6.6, 6.7_

- [ ] 19. Checkpoint — WOW MOMENT scenario works in browser
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 20. Write Vitest unit tests in `tests/unit/`
  - [ ] 20.1 Write unit tests for `IntentSchema`
    - One valid case, one missing-required-field case, one extra-field case
    - _Requirements: 14.1_

  - [ ] 20.2 Write unit tests for `ModuleContractSchema`
    - Valid registration succeeds; schema failure throws `RegistrationError` at registration time
    - _Requirements: 2.5, 14.1_

  - [ ] 20.3 Write unit tests for `PermissionChecker`
    - One allow and one deny per module for `viewer`, `operator`, `admin` roles
    - _Requirements: 3.1, 3.4, 14.2_

  - [ ] 20.4 Write unit tests for `Composer`
    - Correct `Layout` satisfies `LayoutModelSchema` for `retail` intent
    - Correct `Layout` satisfies `LayoutModelSchema` for `command` intent
    - _Requirements: 4.1, 14.4_

  - [ ] 20.5 Write unit tests for `DeterministicFallback`
    - All six keyword aliases (`"retail"`, `"store"`, `"shop"`, `"command"`, `"incident"`, `"emergency"`) resolve correctly
    - Unknown input returns `StructuredError`
    - _Requirements: 1.6, 1.7_

  - [ ] 20.6 Write unit tests for `EventBus`
    - Publish/subscribe deliver event to subscriber
    - `destroy()` prevents delivery of subsequent events
    - Two distinct `EventBus` instances do not share events
    - _Requirements: 5.2, 5.3, 5.4, 14.3_

  - [ ] 20.7 Write unit tests for `SimulatedDataStore` (retail and command)
    - Referential integrity: sale with unknown `productId` returns `StructuredError`, state unchanged
    - `initialize()` is idempotent: calling twice produces same state as calling once
    - _Requirements: 11.4, 11.5_

- [ ] 21. Write Playwright E2E WOW MOMENT test in `tests/e2e/`
  - Write a single Playwright spec covering the full scenario against `vite preview` build:
    1. Load empty workspace (neither retail nor command active)
    2. Type `"retail"` in intent bar, press Enter
    3. Assert all four retail modules render (`StockModule`, `SalesModule`, `BalancesModule`, `AlertsModule`)
    4. Record a sale in `SalesModule` for one item
    5. Assert `BalancesModule` total revenue increases
    6. Assert `StockModule` quantity for sold item decrements
    7. Type `"command"` in intent bar, press Enter
    8. Wait for transformation to complete (`status: idle`)
    9. Assert all four command modules render (`IncidentsModule`, `ResourcesModule`, `SeverityModule`, `TimelineModule`)
    10. Assert no retail module is visible in the DOM
    11. Assert no retail `EventBus` handler receives further events (use test double / event spy)
  - _Requirements: 6.5, 14.5_

- [ ] 22. Checkpoint — all tests pass
  - Run `pnpm vitest --run` and Playwright suite; ensure zero failures. Ask the user if questions arise.

- [ ] 23. Accessibility and reduced-motion polish
  - [ ] 23.1 Add `aria-label` or `aria-labelledby` to every interactive element in every module
    - Covers buttons, inputs, selects, and status badges in both apps
    - _Requirements: 10.1_

  - [ ]* 23.2 Write unit tests for accessibility labels
    - Assert all interactive elements in each module have accessible names (use `@testing-library/react`)
    - _Requirements: 10.1_

  - [ ] 23.3 Add `aria-live` regions for workspace transitions and error surfaces
    - Announce new workspace name via `aria-live="polite"` on `commitTransformation`
    - Mark error messages in modules with `aria-live="polite"` or `aria-live="assertive"` as appropriate
    - _Requirements: 10.2, 10.4_

  - [ ] 23.4 Verify keyboard navigation and visible focus indicators
    - Ensure all modules are fully operable by keyboard alone
    - Add visible focus ring styles via Tailwind CSS to all interactive elements
    - _Requirements: 10.3, 10.5_

- [ ] 24. Final checkpoint — demo ready
  - Run full test suite (`pnpm vitest --run` and Playwright); verify zero failures. Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP, but each maps to a named correctness property in the design document
- P0 requirements (1–4, 5, 6, 7, 8, 12, 13, 15, 16) are fully covered by non-optional tasks
- P1 requirements (9, 10, 11, 14, 15) appear in tasks 23, 20–21, and 11–14
- All property-based tests use `fast-check` with `@fast-check/vitest`; each `testProp` call runs at minimum 100 iterations
- Playwright tests run against `vite preview` builds — not the dev server — to test the actual bundle
- The `morphos-core` package must never import from `apps/`; verify with the TypeScript compiler and workspace import-boundary check
- Hardcoded `operator` role for the hackathon demo means all 8 MVP modules will mount successfully
- Run long-running servers manually: `pnpm run dev` (dev server) or `pnpm run preview` (Playwright target); do not run these as automated tasks

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1"] },
    { "id": 2, "tasks": ["2.2", "2.3", "2.4"] },
    { "id": 3, "tasks": ["2.5", "2.6", "3.1"] },
    { "id": 4, "tasks": ["3.2", "4.1"] },
    { "id": 5, "tasks": ["4.2", "5.1"] },
    { "id": 6, "tasks": ["5.2", "6.1"] },
    { "id": 7, "tasks": ["6.2", "6.3", "6.4", "6.5", "7.1"] },
    { "id": 8, "tasks": ["7.2", "8"] },
    { "id": 9, "tasks": ["9"] },
    { "id": 10, "tasks": ["10"] },
    { "id": 11, "tasks": ["11.1", "13.1"] },
    { "id": 12, "tasks": ["11.2", "11.3", "11.4", "11.5", "11.6", "12.1", "12.2", "12.3", "12.4", "13.2", "14.1", "14.2", "14.3", "14.4"] },
    { "id": 13, "tasks": ["12.5", "14.5"] },
    { "id": 14, "tasks": ["15"] },
    { "id": 15, "tasks": ["16"] },
    { "id": 16, "tasks": ["17"] },
    { "id": 17, "tasks": ["18"] },
    { "id": 18, "tasks": ["19"] },
    { "id": 19, "tasks": ["20.1", "20.2", "20.3", "20.4", "20.5", "20.6", "20.7"] },
    { "id": 20, "tasks": ["21"] },
    { "id": 21, "tasks": ["22"] },
    { "id": 22, "tasks": ["23.1", "23.3", "23.4"] },
    { "id": 23, "tasks": ["23.2"] },
    { "id": 24, "tasks": ["24"] }
  ]
}
```
