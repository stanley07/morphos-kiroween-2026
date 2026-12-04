# MorphOS

**Your intent becomes your interface.**

MorphOS is an intent-driven operating interface built for **Kiroween 2026** (Skeleton Crew). One shared engine turns a stated intent into a composed, permission-checked workspace and transforms the running interface between two very different operational applications: **Morph Retail** and **Morph Command**.

| | |
|---|---|
| Demo video | _Pending_ |
| Live deployment | _Pending_ |
| License | _Pending — to be confirmed by the project owner_ |

---

## The problem

Operational software is organised around applications, not intent. A shop manager reconciling the day's sales and an incident coordinator triaging an outage both start the same way: find the right app, open the right dashboard, navigate to the right panel. Every domain gets its own hard-wired interface, and changing context means changing tools.

## What MorphOS does

You state the workspace you need in the **Intent Bar**. The engine then:

1. resolves the request into a validated `Intent`,
2. composes a layout from a closed registry of trusted modules, checking each module's required permissions first,
3. commits that layout to a workspace lifecycle store, and
4. animates the outgoing workspace out and the incoming one in.

All of this happens **inside the same running page**. There is no route change, redirect, reload, iframe or second tab.

### How it differs from a dashboard switcher

| Typical dashboard switcher | MorphOS |
|---|---|
| Fixed pages per domain, reached through a menu | The layout is composed at runtime from a resolved intent and registered module contracts |
| Switching means a route or page change | The workspace subtree is replaced in the same React tree |
| Any component can be mounted | A closed-world registry of Zod-validated contracts; unregistered modules are never mounted |
| Permissions are often checked per page | Every module's required permissions are checked before composition |
| Switching often drops in-progress state | Operational data lives in stores independent of the rendered workspace and survives every transformation |

---

## Two workspaces, one engine

### Morph Retail — commercial intelligence

- **Stock** — inventory table of 8 fictional products; 3 start below their alert threshold.
- **Sales** — simulated point-of-sale entry with item and quantity validation.
- **Balances** — revenue, sales count, units sold, average sale and low-stock count.
- **Alerts** — low-stock strip.

### Morph Command — emergency operations

- **Incidents** — 5 fictional incidents (2 open, 2 in progress, 1 resolved) with status updates.
- **Resources** — 8 fictional resources and their incident assignments.
- **Severity** — open incidents by priority.
- **Timeline** — activity history, newest first.

### The eight registered modules

All eight are registered in one registry before the first composition.

| Module id | Workspace | Region | Required permissions |
|---|---|---|---|
| `stock` | Retail | main | `stock:read` |
| `sales` | Retail | sidebar | `sales:write` |
| `balances` | Retail | header | `balances:read` |
| `alerts` | Retail | footer | `alerts:read` |
| `incidents` | Command | main | `incidents:read`, `incidents:update` |
| `resources` | Command | sidebar | `resources:read` |
| `severity` | Command | header | `severity:read` |
| `timeline` | Command | footer | `timeline:read` |

---

## Key capabilities

- **Actual workspace transformation.** Retail ↔ Command runs through the core engine: `beginTransformation` → `compose` → validation → `commitTransformation` → animated replacement.
- **Separate operational data stores.** `retailStore` and `commandStore` are independent, seeded once per application start, and each workspace's modules use only their own store and typed event bus.
- **State preservation.** Replacing a workspace unmounts its components and releases its event bus. It never touches the data stores, so sales, stock, revenue, incidents, resource assignments and activity history survive any number of round trips.
- **Cancellation and rollback.** Pressing <kbd>Esc</kbd> while a transformation is in progress either aborts it before commit or, after commit, restores the previous workspace through the engine.
- **Interaction safety.** The workspace region is locked (`inert`) for the whole transformation, so no sale or incident update can fire mid-transition.
- **Truthful status.** The engine indicator and status line are derived from the shell's real state; "Engine ready" is shown only when the active session passes validation.
- **Accessibility.** <kbd>/</kbd> focuses the Intent Bar, <kbd>Enter</kbd> submits, <kbd>Esc</kbd> cancels. Status changes are announced through live regions, and reduced-motion preferences switch the animation to a short cross-fade.

## Supported intents

MorphOS uses a **deterministic resolver** (`DeterministicFallback`). Input is trimmed and lowercased and must **exactly** match one of these aliases:

| Input | Workspace |
|---|---|
| `retail`, `store`, `shop` | Retail |
| `command`, `incident`, `emergency` | Command |

Anything else is rejected with an inline error and the current workspace is left unchanged. MorphOS does not use an LLM. The core package defines a typed `IntentAdapterContract` for a future server-side adapter, but no adapter is wired in this build.

---

## Technology stack

Declared ranges come from the package files; installed versions come from `pnpm-lock.yaml`.

| Concern | Technology | Declared | Installed |
|---|---|---|---|
| Package manager | pnpm (plain workspaces, no Turborepo) | `packageManager: pnpm@9.15.9` | 9.15.9 |
| Language | TypeScript, strict mode | `^5.5.3` | — |
| UI | React + React DOM | `^18.3.1` | 18.3.1 |
| Build / dev server | Vite + `@vitejs/plugin-react` | `^5.3.5` / `^4.3.1` | Vite 5.4.21 |
| Styling | Tailwind CSS, PostCSS, Autoprefixer | `^3.4.7` | Tailwind 3.4.19 |
| Animation | Motion (`motion/react`) | `^11.3.17` | 11.18.2 |
| Validation | Zod | `^3.23.8` | 3.25.76 |
| State | Zustand (vanilla stores) | `^4.5.4` | 4.5.7 |
| Tests | Vitest, fast-check, `@fast-check/vitest` | `^2.0.5`, `^3.21.0`, `^0.1.1` | Vitest 2.1.9, `@fast-check/vitest` 0.1.6 |

---

## Getting started

### Prerequisites

- Node.js (the project was developed on Node 24).
- pnpm 9. The repository pins `pnpm@9.15.9` through `packageManager`; `corepack enable` can provide it.

On Windows PowerShell, call `pnpm.cmd` if the execution policy blocks the `pnpm.ps1` shim.

### Install

```powershell
pnpm.cmd install
```

### Run in development

```powershell
pnpm.cmd dev:retail     # the adaptive shell, starting in Retail
pnpm.cmd dev:command    # the same shell, starting in Command
pnpm.cmd dev            # both apps in parallel
```

Vite prints the local URL; by default the first server uses port 5173 and a second server takes the next free port. Both apps run the same shell and can transform into either workspace.

### Demonstration script

1. Start `pnpm.cmd dev:retail` and open the printed URL.
2. In **Record Sale**, choose *Arc Wireless Keyboard*, quantity `2`, and record the sale.
3. Revenue becomes **$179.98**, sales count **1**, keyboard stock **40**.
4. Type `emergency` in the Intent Bar and press Enter — the interface transforms into Command.
5. Set *Grid Sector 7 Power Anomaly* to `in-progress` and press **Update**.
6. Type `retail` — the interface transforms back; the sale and stock values are unchanged.
7. Type `command` — the incident update and its timeline entry are still there.
8. Start another transformation and press <kbd>Esc</kbd> during the animation — the previous workspace is restored.
9. Type an unsupported request (for example `banana`) — an inline error appears and nothing changes.

### Production build

```powershell
pnpm.cmd build
pnpm.cmd --filter morph-retail preview
pnpm.cmd --filter morph-command preview
```

`build` compiles `@morphos/core` with `tsc`, then runs `tsc && vite build` for each app. The output goes to `apps/morph-retail/dist` and `apps/morph-command/dist`.

### Type checking and tests

```powershell
pnpm.cmd typecheck
pnpm.cmd test
```

`test` runs `vitest run` in the `tests` workspace:

| File | Covers |
|---|---|
| `tests/property/foundation.test.ts` | Core contracts and property tests: intent and layout round trips, schema rejection, resolver determinism, composer determinism and ordering, no permission elevation, permission idempotence, event-bus isolation, closed-world registry, registry integrity |
| `tests/property/retail.property.test.ts` | Balance consistency, stock decrement, alert threshold, idempotent seeding, referential integrity |
| `tests/property/command.property.test.ts` | Severity count invariant and idempotent seeding |
| `tests/unit/transformation-flow.test.ts` | Engine-level transformation flow: both directions, abort before commit, duplicate begin, composition failure, wrong-target commit, rollback, idempotent disposal, Retail and Command round trips |

There is also an optional smoke check, `node scripts/smoke-scaffolds.mjs`, which starts each app's Vite dev server on loopback and checks that the HTML and the TSX entry transform load.

---

## Verified acceptance evidence

The following was verified externally by the project's technical lead in PowerShell. The Kiro agent's own terminal could not run pnpm, so no result below was produced inside Kiro.

- **32 / 32 automated tests passing** across the four test files.
- All eight integrated checks passing: four type checks, three builds (core and both apps) and the test run.
- Both production applications build successfully.
- In the browser, recorded as a continuous workflow video:
  - transformation from Retail to Command and back;
  - the Retail sale ($179.98 revenue, keyboard stock 40) surviving transformations;
  - the Command incident update surviving transformations;
  - cancellation restoring the previous workspace, followed by a successful transformation;
  - invalid intents being rejected without disturbing the workspace.
- The visual design and the responsive layout correction were accepted.
- Publication screening covered 64 candidate files with zero credential-pattern matches.

No performance benchmarks were measured. Animation timings quoted in the documentation are design budgets, not measurements.

---

## Repository structure

```text
morphos-kiroween-2026/
├── .kiro/specs/morphos-foundation/   Kiro spec: requirements, design, tasks
├── apps/
│   ├── morph-retail/                 Retail entry point and the shared shell
│   │   └── src/
│   │       ├── main.tsx              Boots the shell in Retail
│   │       ├── MorphShell.tsx        Shared adaptive shell (imported by both apps)
│   │       ├── WorkspaceTransformationController.tsx
│   │       ├── retailWorkspace.tsx   Retail contracts, registration, sessions
│   │       ├── data/                 retailStore (synthetic seed data)
│   │       └── modules/              Stock, Sales, Balances, Alerts
│   └── morph-command/                Command entry point
│       └── src/
│           ├── main.tsx              Boots the shell in Command
│           ├── WorkspaceTransformationController.tsx   (identical copy)
│           ├── commandWorkspace.tsx  Command contracts, registration, sessions
│           ├── data/                 commandStore (synthetic seed data)
│           └── modules/              Incidents, Resources, Severity, Timeline
├── packages/morphos-core/src/        Engine — no business logic
│   ├── intent/                       IntentSchema, DeterministicFallback, IntentBar
│   ├── registry/                     ModuleContractSchema, createModuleRegistry
│   ├── permission/                   PermissionChecker, role grant sets
│   ├── composer/                     compose, INTENT_PLANS, LayoutModelSchema
│   ├── workspace/                    createWorkspaceStore
│   ├── eventbus/                     createEventBus, useEventBus
│   ├── data/                         SimulatedDataStore interface
│   └── errors.ts                     StructuredError, Result, CoreError
├── tests/                            Vitest unit and property tests
├── scripts/smoke-scaffolds.mjs       Optional Vite startup smoke check
└── docs/                             Architecture and Kiro development notes
```

More detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Built with Kiro specs

MorphOS was planned and built through a Kiro requirements-first feature spec in `.kiro/specs/morphos-foundation/` (requirements, design, tasks). Implementation ran as controlled milestones that each ended in an external verification run. See [docs/KIRO_DEVELOPMENT.md](docs/KIRO_DEVELOPMENT.md).

## Synthetic data disclosure

All data in MorphOS is fictional and simulated. Products, prices, sales, incidents, resources and activity are synthetic seed data. MorphOS makes no network calls and never contacts real financial, payment or emergency services. Operational state is held in memory and resets when the page reloads. MorphOS is a hackathon demonstration and is **not** production-ready for retail, financial or emergency operations.

---

## Current limitations

- **Exact aliases only.** The resolver accepts the six aliases above; free-form sentences are rejected.
- **No intent adapter.** `IntentAdapterContract` is defined but not implemented or wired.
- **Single demo principal.** A hardcoded `operator` grant set is used; there is no sign-in or role switching. Viewer and admin grant sets exist in core but are unused.
- **Per-action permissions not enforced in modules.** Permissions are enforced at composition time. Module actions (recording a sale, updating an incident) are not routed through the core `executeAuthorizedAction` helper.
- **In-memory state.** Data is lost on reload.
- **No end-to-end browser tests.** The planned Playwright suite was not implemented; browser acceptance was manual and recorded.
- **Shared code by relative import.** The shell lives in `apps/morph-retail` and is imported by `apps/morph-command`; the transformation controller exists as two identical copies.
- **Pre-commit cancellation window.** With the synchronous resolver, the window between begin and commit is a single event-loop task, so in practice Esc cancels during the animation (after commit).
- **Browser support.** Full keyboard locking during transformation relies on the `inert` attribute; older browsers fall back to pointer-event blocking only.
- **Desktop focus.** Layout was tuned for desktop viewports; mobile layouts were not tested.

## Roadmap

- A server-side intent adapter behind `IntentAdapterContract`, keeping the deterministic resolver as fallback.
- More workspace families as additional registered definitions.
- Per-action permission enforcement and role switching.
- Playwright end-to-end tests for the demonstration scenario.
- A shared UI package for the shell and controller.
- Optional persistence of operational state.
- Stretch ideas from the spec: command palette and a debug panel.

## Open-source license

MorphOS is released under the [MIT License](LICENSE).
