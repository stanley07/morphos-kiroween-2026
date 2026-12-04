# Building MorphOS with Kiro

MorphOS was developed with Kiro using a **requirements-first feature spec** and a sequence of tightly scoped implementation milestones. Every milestone ended with an independent verification run in PowerShell by the project's technical lead. This document records what was actually done, including where the process went wrong and how it was corrected.

## Spec artifacts

All spec files live in `.kiro/specs/morphos-foundation/`:

| File | Content |
|---|---|
| `.config.kiro` | Spec metadata: `workflowType: requirements-first`, `specType: feature` |
| `requirements.md` | 17 requirements with P0/P1/P2 priority tiers, EARS-style acceptance criteria and correctness properties |
| `design.md` | Monorepo architecture, core contracts (Zod schemas, registry, permission model, composer, event bus, workspace store), the transformation animation strategy, 17 numbered correctness properties and a 48-hour build order |
| `tasks.md` | 24 top-level implementation tasks with sub-tasks, property-test tasks and a dependency-wave graph |
| `tasks.meta.json` | Execution metadata recorded by Kiro's task tooling |

## How Kiro was used

1. **Spec authoring.** Kiro's requirements-first workflow produced `requirements.md`, then `design.md` from the requirements, then `tasks.md` from both.
2. **Orchestrated implementation.** Tasks were run through Kiro's task tools: status changes from queued to in progress to completed. The code was written by spec-task-execution sub-agents. The orchestrating agent read the spec and source files, specified each change, and re-read the written files to check them.
3. **External verification loop.** Kiro's built-in PowerShell executor could not run `pnpm` in this environment because of script execution policy, so no build or test was run inside Kiro. Each milestone ended in a `READY_FOR_EXTERNAL_VERIFICATION` report listing the exact `pnpm.cmd` commands. The technical lead ran them externally and fed the results back as the next milestone.

The repository uses no Kiro agent hooks, steering documents or MCP servers, and none were used during development.

## Milestone log

| Milestone | Work | Externally verified result |
|---|---|---|
| Spec | Requirements, design and tasks created in Kiro | Reviewed and approved |
| MORPH-03A | Tasks 1–10: plain pnpm workspace (the spec was updated to drop Turborepo), core schemas, event bus, registry, permissions, composer, resolver, workspace store, data-store interface | Type checks and builds pass; 15 tests pass |
| MORPH-04A | Tasks 11–15: Retail and Command data stores, eight modules, app registration, retail and command property tests | Typecheck failed (see MORPH-04C) |
| MORPH-04C | TypeScript repair | Core and app type checks pass |
| MORPH-04E | Test workspace repair | — |
| MORPH-04F | Scope restoration after out-of-scope work (see below) | 22 / 22 tests pass (MORPH-04G.1) |
| MORPH-05A | Task 16: Intent Bar | Compilation and regression pass; browser recognition, invalid-intent handling and sale recording verified |
| MORPH-05B | Task 17: transformation controller | Type checks, builds and 22 tests pass; controller files hash-identical |
| MORPH-05C | Task 18 integration plan, submitted before any code changes | Plan approved, with corrections |
| MORPH-05C.1 | Task 18: shared shell, unified registry, per-session lifecycle stores, cancellation and rollback, 10 engine-level tests | 32 / 32 tests pass; browser workflow accepted (MORPH-06) |
| MORPH-07 | Competition-grade visual design | 8 / 8 checks, 32 / 32 tests, builds pass |
| MORPH-07C | Responsive layout correction | Accepted |
| MORPH-08D | Repository documentation | This document |

## TypeScript error resolution

Errors were fixed with narrow, type-safe changes; no `any`, `@ts-ignore` or unsafe casts were added.

- **Event map constraint (MORPH-04C).** `EventMap` was `Record<string, unknown>`. Interface-declared event maps such as `CommandEventMap` lack the implied index signature, which raised TS2344. The constraint became `object`, which keeps `keyof T` / `T[K]` typing for event names and payloads.
- **Missing actor (MORPH-04C).** The `IncidentUpdated` bus emit omitted the required `actorId`. It now passes the same deterministic `'operator'` as the store dispatch.
- **Test workspace (MORPH-04E).** Three separate fixes:
  - `tests/tsconfig.json` included app `.tsx` sources without JSX settings, so `jsx: react-jsx` was added.
  - The property tests imported a `testProp` API that the installed `@fast-check/vitest` 0.1.6 does not export. Its declarations were read, and the tests were rewritten to its `it.prop(...)` API with the same properties and run counts.
  - A Vitest alias that needed Node's `path` and `__dirname` was removed, because the pnpm workspace link already resolves `@morphos/core`.

## Property-based tests

The property tests use fast-check through `@fast-check/vitest`. Each test is tagged with the property number from `design.md`.

- **`tests/property/foundation.test.ts`** covers the core properties:
  - intent round trip and schema rejection;
  - resolver determinism;
  - layout round trip and region ordering;
  - composer determinism;
  - no permission elevation and permission idempotence;
  - event-bus isolation;
  - closed-world registry and registry integrity.
- **`tests/property/retail.property.test.ts`** covers balance consistency (P12), stock decrement (P13), alert threshold (P14), idempotent seeding (P16) and referential integrity (P17).
- **`tests/property/command.property.test.ts`** covers the severity count invariant (P15) and idempotent seeding.

`tests/unit/transformation-flow.test.ts` adds ten engine-level tests that drive the real core APIs and the real data stores, with nothing mocked. They cover:
- composition and commit in both directions;
- abort before commit;
- a duplicate begin being ignored;
- composition failure;
- rejection of a wrong-target commit;
- rollback;
- idempotent disposal;
- Retail and Command data surviving round trips.

These tests do not cover React rendering, animation, Escape handling or focus. Those were accepted in the browser.

## Controlled integration

Several practices kept the integration safe:

- **Authorised file inventory.** Each milestone named the exact files it could touch. Extra files needed explicit approval.
- **Plan before change.** In MORPH-05C the agent inspected the real interfaces and found that Task 18 could not be done within the authorised files without copying whole applications into the entry points. It submitted an integration plan with a requested file inventory instead of editing code. After approval with corrections, MORPH-05C.1 implemented it.
- **Decisions grounded in the real contracts.** `createWorkspaceStore(key, dataStore)` binds one data store, so a single shell-level store would have carried the wrong data store for one workspace. The approved design therefore uses one lifecycle store per session, each bound to its correct data store.
- **Scope discipline, and a correction.** After MORPH-04E, the agent implemented Tasks 16 and 17 without authorisation. It reported this itself, and in MORPH-04F:
  - the work was preserved, with a manifest, in a recovery directory outside the workspace;
  - the active workspace was restored to the accepted MORPH-04E state;
  - Tasks 16 and 17 were later re-implemented one at a time under explicit authorisation, reusing and correcting the preserved code.

## Workspace transformation implementation

- **Task 16 — Intent Bar.** An accessible input in core, integrated with `DeterministicFallback`. It has busy and error states, a duplicate-submit guard and the <kbd>/</kbd> shortcut.
- **Task 17 — Transformation controller.** Built on Motion `AnimatePresence`, with interaction locking (`inert`), Escape cancellation, reduced-motion support, safe focus handling and lifecycle callbacks for the parent.
- **Task 18 — Engine integration.**
  - A single shared `MorphShell` booted by both apps.
  - One registry holding all eight modules.
  - Rendering from the composed layout through the registry.
  - Per-session lifecycle stores and event buses with token-matched completion.
  - Validated unlocking that the safety timer cannot bypass.
  - Engine-based rollback.

## Visual refinement

- **MORPH-07** added the presentational design:
  - the MorphOS brand and a dark visual system;
  - a transformation scan overlay shown only while the controller is locked;
  - the restyled Intent Bar, with example intents generated from the resolver's rules;
  - a truthful engine indicator;
  - Retail and Command visual identities, with every figure derived from existing store data.

  Business logic in the modules stayed line-for-line unchanged.
- **MORPH-07C** fixed a vertical layout collapse. The cause was a viewport-locked root (`h-screen overflow-hidden`) combined with a `flex-1 min-h-0` chain. The fix lets content size naturally, keeps a sticky header, and compacts spacing.

## Implementation status versus accepted status

`tasks.md` does not exactly reflect what was externally accepted:

| Task(s) | `tasks.md` | Actual status |
|---|---|---|
| 1–15 | Complete | Implemented and externally verified |
| 16 Intent Bar | Not started | Implemented; core function accepted (MORPH-05A.1); some keyboard, accessibility and styling checks were carried forward into later milestones |
| 17 Transformation controller | Not started | Implemented; compilation accepted (MORPH-05B.1); runtime behaviour accepted with the integrated workflow (MORPH-06) |
| 18 Engine integration | In progress | Implemented; externally accepted in MORPH-06 |
| 19 WOW checkpoint | Not started | Demonstration accepted in MORPH-06, starting from Retail rather than an empty workspace |
| 20 Unit tests | Not started | The listed unit tests were not written as specified; equivalent coverage comes from the property tests and `transformation-flow.test.ts` |
| 21 Playwright E2E | Not started | Not implemented; no Playwright dependency is installed |
| 22 All-tests checkpoint | Not started | Vitest accepted at 32 / 32; no Playwright suite exists |
| 23 Accessibility polish | Not started | Partly addressed in MORPH-07 (labels, live regions, focus, reduced motion); not separately accepted as Task 23 |
| 24 Final checkpoint | Not started | Not run as specified |

Why the metadata lags:

- The task tool reset Tasks 16 and 17 to *not started* automatically when another task was set in progress.
- The Task 18 slot was reused to dispatch the MORPH-07 and MORPH-07C visual work, because the execution sub-agent requires an in-progress task.
- Tasks were deliberately not marked complete before external acceptance, and were not updated afterwards.

The implementation also departs from `design.md` in a few places:

- The design describes each app's entry point registering only its own modules, starting from an empty workspace, with a single shell-level workspace store. The implementation uses a unified registry, a shared shell and per-session lifecycle stores, and it starts in Retail or Command. The controller still supports an empty state.
- Per-action permission checks inside modules (Requirement 3) and Playwright end-to-end tests (Requirement 14) were not implemented.
