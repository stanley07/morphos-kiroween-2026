# MORPH-03A completion

PASS: Tasks 1-10 only. Tasks 11-24 remain unchecked and unimplemented.
Existing React/Vite/Tailwind app scaffolds are preserved; no demo modules, data sets,
intent bar, animation controller, server LLM integration or E2E application were built.

## Verification
- Plain pnpm 9.15.9 workspace install succeeded; lockfile created (173 packages including transitive dependencies).
- Typecheck: all four workspace packages passed with strict TypeScript.
- Build: core declaration/JavaScript build and both Vite production builds passed.
- Tests: 15 passed, 0 final failures; 11 fast-check properties, 100 runs each.
- Short-lived loopback smoke check: both scaffold HTML and TSX responses 200; servers closed.
- No explicit any in core source/generated declarations and no app imports in core.

Initial issues resolved: Windows UTF-8 file reading and PowerShell npm wrapper policy
(use npm.cmd); a property callback returned the assertion result rather than void;
Vite's initial short-lived smoke optimizer shutdown was corrected. No unresolved
build/type/test failure remains. No browser visual QA or full application workflow is
claimed; these are later milestones. No API keys or external application services.

## Commands (PowerShell, this project only)
```powershell
$env:NPM_CONFIG_CACHE="$PWD/.cache/npm"
npm.cmd exec --yes --package=pnpm@9.15.9 -- pnpm install --store-dir .pnpm-store
npm.cmd exec --yes --package=pnpm@9.15.9 -- pnpm typecheck
npm.cmd exec --yes --package=pnpm@9.15.9 -- pnpm test
npm.cmd exec --yes --package=pnpm@9.15.9 -- pnpm build
node scripts/smoke-scaffolds.mjs
```
No global pnpm installation or system execution-policy change was made. Package
cache/store and generated build artifacts are inside this project and ignored by Git.

## Files created or modified
- .gitignore; package.json; pnpm-lock.yaml
- packages/morphos-core/package.json
- packages/morphos-core/src/index.ts; errors.ts
- packages/morphos-core/src/{intent,eventbus,registry,permission,composer,data,workspace}/index.ts
- tests/package.json; tests/property/foundation.test.ts
- scripts/smoke-scaffolds.mjs
- .kiro/specs/morphos-foundation/{requirements,design,tasks}.md
- MORPH-03A.md
Generated: core dist, both apps' dist, workspace node_modules and project-local caches.
Existing pnpm-workspace.yaml, app scaffolds and strict tsconfigs were reused.

## Installed direct dependency families
React/React DOM 18.3.1, TypeScript 5.9.3, Vite 5.4.21, Zod 3,
Zustand 4.5.7, Motion 11.18.2, Vitest 2.1.9, fast-check 3.23.2,
@fast-check/vitest, React typings, @vitejs/plugin-react 4.7.0,
Tailwind 3.4.19, PostCSS and Autoprefixer. Exact resolutions are in pnpm-lock.yaml.
Playwright and Turborepo were not installed. Motion is installed for the scaffold;
animation wiring remains Task 17.

## Scope and next step
Registry is trusted-startup-only and seals on composition. Composition validates
intent, uses fixed plans, rejects all-denied layouts, and reports omissions/denials.
Action callbacks require fresh permission evaluation. Workspace factories and event
buses are independent; later app wiring must create separate instances per workspace.
Fallback UUID/time metadata is deliberately stable (plan identity, not session ID or
audit timestamp). Future adapters must run provider calls server-side and validate
returned intents; the interface does not grant permission to execute generated code.
The client demo permission model is not a production authentication/security boundary.

Next recommended task: 11.1, RetailSimulatedDataStore with synthetic seed data and
event dispatch, ONLY after CTO review/authorization. No deployment, publishing, remote
repository, commit or other-project access occurred. Stop here for review.
