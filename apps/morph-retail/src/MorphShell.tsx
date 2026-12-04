// apps/morph-retail/src/MorphShell.tsx
//
// The single adaptive MorphOS shell, shared by morph-retail and morph-command.
// Both apps boot it with a different initial workspace. Every workspace change
// runs through the core engine:
//
//   resolved Intent → beginTransformation → (yield one task) → compose
//   → validate target and session → commitTransformation
//   → outgoing exit → incoming enter → token-matched, validated completion → unlock
//
// Operational data lives in the Retail and Command data-store singletons and is
// never written here. A session owns only per-mount resources: its core
// lifecycle store and its event bus.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  CoreError,
  DeterministicFallback,
  INTENT_PLANS,
  IntentBar,
  LayoutModelSchema,
  OPERATOR_GRANTS,
  PermissionChecker,
  compose,
  type AuthorizationContext,
  type Intent,
  type Layout,
  type LayoutRegion,
  type ModuleRegistry,
  type Result,
  type StructuredError,
  type WorkspaceKey,
  type WorkspaceStore,
} from '@morphos/core'
import { TransformationModule, WorkspaceTransformationController } from './WorkspaceTransformationController'

// ─── Contracts shared with the workspace definitions ─────────────────────────

/** Read-only view of a session's core WorkspaceStore. */
export interface WorkspaceLifecycle {
  getState(): WorkspaceStore
  subscribe(listener: () => void): () => void
}

/**
 * Resources for one mounted instance of a workspace. `id` is unique per shell
 * run, so two sessions of the same workspace are never confused.
 */
export interface WorkspaceSession {
  readonly id: number
  readonly key: WorkspaceKey
  readonly lifecycle: WorkspaceLifecycle
  /** Props passed to every module of this session (its typed event bus). */
  readonly moduleProps: Readonly<Record<string, unknown>>
  isDisposed(): boolean
  /** Releases the event bus. Idempotent. Never touches operational data. */
  dispose(): void
}

export interface WorkspaceDefinition {
  readonly key: WorkspaceKey
  readonly title: string
  readonly accentClassName: string
  register(registry: ModuleRegistry): void
  /** Seeds the workspace's data store. Call once per running application. */
  initializeData(): void
  createSession(id: number): WorkspaceSession
}

export interface ShellBootOptions {
  readonly registry: ModuleRegistry
  readonly definitions: readonly WorkspaceDefinition[]
  readonly initialWorkspace: WorkspaceKey
}

export interface ShellBoot {
  readonly registry: ModuleRegistry
  readonly definitions: ReadonlyMap<WorkspaceKey, WorkspaceDefinition>
  readonly initialSession: WorkspaceSession
  readonly nextSessionId: () => number
}

// Hackathon demo principal (Task 18): operator grants.
const AUTH: AuthorizationContext = { principal: 'operator', grants: OPERATOR_GRANTS }

// ─── Engine helpers ──────────────────────────────────────────────────────────

function sessionKey(session: WorkspaceSession): string {
  return `${session.key}:${session.id}`
}

function failure(code: string, message: string): StructuredError {
  return { code, message }
}

function resolveIntent(key: WorkspaceKey): Result<Intent> {
  const resolved = DeterministicFallback.resolve(key)
  return 'code' in resolved ? { ok: false, error: resolved } : { ok: true, value: resolved }
}

/** Creates a session and begins its transformation. Disposes it on failure. */
function beginSession(definition: WorkspaceDefinition, intent: Intent, id: number): Result<WorkspaceSession> {
  const session = definition.createSession(id)
  session.lifecycle.getState().beginTransformation(intent)
  const state = session.lifecycle.getState()
  if (state.status !== 'transforming') {
    session.dispose()
    return { ok: false, error: state.error ?? failure('TRANSFORM_NOT_STARTED', 'The transformation could not start.') }
  }
  return { ok: true, value: session }
}

/** Composes, validates and commits a begun session. Aborts and disposes it on failure. */
function commitSession(session: WorkspaceSession, intent: Intent, registry: ModuleRegistry): Result<WorkspaceSession> {
  const fail = (error: StructuredError): Result<WorkspaceSession> => {
    if (session.lifecycle.getState().status === 'transforming') {
      session.lifecycle.getState().abortTransformation(error)
    }
    session.dispose()
    return { ok: false, error }
  }
  if (session.isDisposed()) return fail(failure('SESSION_DISPOSED', 'The workspace session was released.'))

  let layout: Layout
  try {
    const result = compose(intent, registry, PermissionChecker, AUTH)
    if (result.denied.length > 0 || result.warnings.length > 0) {
      return fail({
        code: 'INCOMPLETE_WORKSPACE',
        message: 'Some workspace modules are unavailable or not permitted.',
        context: { denied: result.denied, warnings: result.warnings },
      })
    }
    layout = result.layout
  } catch (err) {
    return fail(err instanceof CoreError ? err.error : failure('TRANSFORM_FAILED', 'The workspace could not be composed.'))
  }
  if (layout.workspaceKey !== session.key) {
    return fail(failure('TARGET_MISMATCH', 'The composed layout does not match the requested workspace.'))
  }

  session.lifecycle.getState().commitTransformation(layout)
  const state = session.lifecycle.getState()
  if (state.status !== 'idle' || state.layout === null || state.workspaceKey !== session.key) {
    // commitTransformation already aborted the store; only the bus remains to release.
    session.dispose()
    return { ok: false, error: state.error ?? failure('COMMIT_REJECTED', 'The workspace layout was rejected.') }
  }
  return { ok: true, value: session }
}

/** begin → compose → commit in one step (boot and rollback). */
function openSession(
  definitions: ReadonlyMap<WorkspaceKey, WorkspaceDefinition>,
  key: WorkspaceKey,
  id: number,
  registry: ModuleRegistry,
): Result<WorkspaceSession> {
  const definition = definitions.get(key)
  if (definition === undefined) return { ok: false, error: failure('UNKNOWN_WORKSPACE', `No ${key} workspace is registered.`) }
  const intent = resolveIntent(key)
  if (!intent.ok) return intent
  const begun = beginSession(definition, intent.value, id)
  if (!begun.ok) return begun
  return commitSession(begun.value, intent.value, registry)
}

function cancelSession(session: WorkspaceSession, error: StructuredError): void {
  if (session.lifecycle.getState().status === 'transforming') {
    session.lifecycle.getState().abortTransformation(error)
  }
  session.dispose()
}

/** The session is live and its committed layout is valid, complete and registered. */
function isSessionValid(session: WorkspaceSession, registry: ModuleRegistry): boolean {
  if (session.isDisposed()) return false
  const state = session.lifecycle.getState()
  if (state.status !== 'idle' || state.workspaceKey !== session.key) return false
  const parsed = LayoutModelSchema.safeParse(state.layout)
  if (!parsed.success || parsed.data.workspaceKey !== session.key) return false
  const present = new Set(parsed.data.regions.map(region => region.moduleId))
  return INTENT_PLANS[session.key].modules.every(id => present.has(id) && registry.has(id))
}

/**
 * Builds the initial session through the engine. Call once per running app,
 * after every module is registered.
 */
export function bootMorphShell(options: ShellBootOptions): Result<ShellBoot> {
  const definitions = new Map<WorkspaceKey, WorkspaceDefinition>()
  for (const definition of options.definitions) definitions.set(definition.key, definition)
  let lastId = 0
  const nextSessionId = (): number => {
    lastId += 1
    return lastId
  }
  const initial = openSession(definitions, options.initialWorkspace, nextSessionId(), options.registry)
  if (!initial.ok) return initial
  return {
    ok: true,
    value: { registry: options.registry, definitions, initialSession: initial.value, nextSessionId },
  }
}

export function BootFailure({ error }: { error: StructuredError }) {
  return (
    <div role="alert" className="min-h-screen bg-gray-950 text-red-300 p-6">
      MorphOS could not start: {error.message}
    </div>
  )
}

// ─── Shell state ─────────────────────────────────────────────────────────────

type Phase =
  | { readonly kind: 'idle' }
  | {
      readonly kind: 'pending'
      readonly token: number
      readonly intent: Intent
      readonly target: WorkspaceSession
      readonly timer: number
    }
  | {
      readonly kind: 'animating' | 'stalled'
      readonly token: number
      readonly from: WorkspaceSession
      readonly to: WorkspaceSession
      readonly rollback: boolean
    }

interface Machine {
  /** The committed session currently rendered as the workspace. */
  readonly active: WorkspaceSession
  /** A session still rendered while it leaves. Released once it has unmounted. */
  readonly exiting: WorkspaceSession | null
  readonly phase: Phase
}

// ─── Presentation ────────────────────────────────────────────────────────────

interface WorkspaceTheme {
  readonly descriptor: string
  readonly eyebrow: string
  readonly pill: string
  readonly dot: string
  readonly bar: string
}

const THEMES: Record<WorkspaceKey, WorkspaceTheme> = {
  retail: {
    descriptor: 'Commercial intelligence',
    eyebrow: 'text-cyan-300',
    pill: 'border-cyan-400/40 bg-cyan-400/10 text-cyan-100',
    dot: 'bg-cyan-400',
    bar: 'from-cyan-300 via-sky-500 to-blue-600',
  },
  command: {
    descriptor: 'Emergency operations',
    eyebrow: 'text-amber-300',
    pill: 'border-red-400/40 bg-red-500/10 text-red-100',
    dot: 'bg-red-400',
    bar: 'from-amber-300 via-orange-500 to-red-600',
  },
}

// Derived from the real shell phase and session validation, never simulated.
type EngineState = 'ready' | 'recomposing' | 'attention' | 'fault'

const ENGINE: Record<EngineState, { readonly label: string; readonly dot: string; readonly text: string }> = {
  ready: { label: 'Engine ready', dot: 'bg-emerald-400', text: 'text-emerald-200' },
  recomposing: { label: 'Recomposing workspace', dot: 'bg-violet-400 morph-dot-live', text: 'text-violet-200' },
  attention: { label: 'Transformation needs attention', dot: 'bg-amber-400', text: 'text-amber-200' },
  fault: { label: 'Workspace check failed', dot: 'bg-rose-400', text: 'text-rose-200' },
}

const STATUS_TONE: Record<EngineState, string> = {
  ready: 'text-cyan-200',
  recomposing: 'text-violet-200',
  attention: 'text-amber-200',
  fault: 'text-rose-200',
}

function Brand() {
  return (
    <div className="flex shrink-0 items-center gap-3">
      <svg aria-hidden="true" viewBox="0 0 32 32" className="h-9 w-9">
        <defs>
          <linearGradient id="morph-brand-gradient" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#a78bfa" />
            <stop offset="1" stopColor="#22d3ee" />
          </linearGradient>
        </defs>
        <rect x="4" y="4" width="24" height="24" rx="7" fill="none" stroke="url(#morph-brand-gradient)" strokeWidth="2.5" />
        <rect
          x="10.5"
          y="10.5"
          width="11"
          height="11"
          rx="2.5"
          fill="url(#morph-brand-gradient)"
          transform="rotate(45 16 16)"
        />
      </svg>
      <div className="leading-tight">
        <h1 className="text-xl font-semibold tracking-tight text-white">
          Morph
          <span className="bg-gradient-to-r from-violet-300 to-cyan-300 bg-clip-text text-transparent">OS</span>
        </h1>
        <p className="text-xs text-slate-400">Your intent becomes your interface.</p>
      </div>
    </div>
  )
}

function EngineIndicator({
  state,
  moduleCount,
  workspaceCount,
}: {
  state: EngineState
  moduleCount: number
  workspaceCount: number
}) {
  const engine = ENGINE[state]
  return (
    <div className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-xs">
      <span aria-hidden="true" className={`h-2 w-2 rounded-full ${engine.dot}`} />
      <span className={`font-medium ${engine.text}`}>{engine.label}</span>
      <span className="text-slate-400">
        · {moduleCount} modules · {workspaceCount} workspaces
      </span>
    </div>
  )
}

function WorkspaceIndicator({
  definitions,
  activeKey,
  targetKey,
}: {
  definitions: readonly WorkspaceDefinition[]
  activeKey: WorkspaceKey
  targetKey: WorkspaceKey | null
}) {
  return (
    <ul aria-label="Workspaces" className="flex items-center gap-1.5">
      {definitions.map(definition => {
        const theme = THEMES[definition.key]
        const active = definition.key === activeKey
        const target = targetKey === definition.key && !active
        const tone = active
          ? theme.pill
          : target
            ? 'border-violet-400/40 text-violet-200'
            : 'border-white/10 text-slate-400'
        const dot = active ? theme.dot : target ? 'bg-violet-400 morph-dot-live' : 'bg-slate-600'
        return (
          <li
            key={definition.key}
            aria-current={active ? 'true' : undefined}
            className={`flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors ${tone}`}
          >
            <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${dot}`} />
            {definition.title}
            {target && <span className="sr-only"> (transformation target)</span>}
          </li>
        )
      })}
    </ul>
  )
}

// ─── Workspace rendering from the composed layout ────────────────────────────

function ModuleSlot({
  region,
  registry,
  moduleProps,
}: {
  region: LayoutRegion
  registry: ModuleRegistry
  moduleProps: Readonly<Record<string, unknown>>
}) {
  const found = registry.resolve(region.moduleId)
  if (found === undefined) return null
  const Component = found.component
  return (
    <TransformationModule className="h-full">
      <Component {...(region.initialProps ?? {})} {...moduleProps} />
    </TransformationModule>
  )
}

function WorkspaceView({
  session,
  definition,
  theme,
  registry,
  onMountedChange,
}: {
  session: WorkspaceSession
  definition: WorkspaceDefinition
  theme: WorkspaceTheme
  registry: ModuleRegistry
  onMountedChange: (id: number, mounted: boolean) => void
}) {
  const layout = useSyncExternalStore(session.lifecycle.subscribe, () => session.lifecycle.getState().layout)

  useEffect(() => {
    onMountedChange(session.id, true)
    return () => onMountedChange(session.id, false)
  }, [session.id, onMountedChange])

  if (layout === null) return null

  const slot = (name: LayoutRegion['region']) =>
    layout.regions
      .filter(region => region.region === name)
      .map(region => (
        <ModuleSlot key={region.moduleId} region={region} registry={registry} moduleProps={session.moduleProps} />
      ))

  return (
    <div className="morph-grid flex flex-1 flex-col gap-3 px-6 py-3" data-workspace={session.key}>
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className={`h-6 w-1 rounded-full bg-gradient-to-b ${theme.bar}`} />
        <h2 className="text-lg font-semibold tracking-tight text-white">{definition.title} workspace</h2>
        <p className={`text-[11px] font-semibold uppercase tracking-[0.28em] ${theme.eyebrow}`}>
          {theme.descriptor}
        </p>
      </div>
      <div>{slot('header')}</div>
      <div className="grid flex-1 grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div>{slot('main')}</div>
        <div>{slot('sidebar')}</div>
      </div>
      <div>{slot('footer')}</div>
    </div>
  )
}

// ─── Shell ───────────────────────────────────────────────────────────────────

export function MorphShell({ boot }: { boot: ShellBoot }) {
  const { registry, definitions, nextSessionId } = boot
  // The machine lives in a ref so every callback reads the latest state; a
  // revision counter re-renders after each update.
  const machine = useRef<Machine>({ active: boot.initialSession, exiting: null, phase: { kind: 'idle' } })
  const [, setRevision] = useState(0)
  // Each message gets a new id, so an identical repeated message is re-announced.
  const [notice, setNotice] = useState<{ readonly id: number; readonly text: string }>({ id: 0, text: '' })
  const setMessage = useCallback((text: string) => {
    setNotice(previous => ({ id: previous.id + 1, text }))
  }, [])
  const lastToken = useRef(0)
  const mounted = useRef(new Set<number>())

  const update = useCallback((next: Machine) => {
    machine.current = next
    setRevision(revision => revision + 1)
  }, [])

  const newToken = useCallback((): number => {
    lastToken.current += 1
    return lastToken.current
  }, [])

  const titleOf = useCallback((key: WorkspaceKey) => definitions.get(key)?.title ?? key, [definitions])

  // Release the leaving session only once it is detached: not active and no
  // longer mounted. Safe against repeated calls and StrictMode effect replay.
  const releaseExiting = useCallback(() => {
    const m = machine.current
    const leaving = m.exiting
    if (leaving === null || leaving === m.active || mounted.current.has(leaving.id)) return
    leaving.dispose()
    update({ ...m, exiting: null })
  }, [update])

  const handleMountedChange = useCallback(
    (id: number, isMounted: boolean) => {
      if (isMounted) {
        mounted.current.add(id)
        return
      }
      mounted.current.delete(id)
      releaseExiting()
    },
    [releaseExiting],
  )

  // Unlock only when the controller reports for the current transformation AND
  // the active session is valid and actually mounted. Otherwise stay locked.
  const settle = useCallback(
    (key: string | null) => {
      const m = machine.current
      const p = m.phase
      if (p.kind !== 'animating' || key !== sessionKey(p.to) || m.active !== p.to) return
      if (isSessionValid(p.to, registry) && mounted.current.has(p.to.id)) {
        update({ ...m, phase: { kind: 'idle' } })
        setMessage(
          p.rollback
            ? `Transformation cancelled. ${titleOf(p.to.key)} workspace restored.`
            : `${titleOf(p.to.key)} workspace ready.`,
        )
        return
      }
      update({ ...m, phase: { ...p, kind: 'stalled' } })
      setMessage(
        p.rollback
          ? `The ${titleOf(p.to.key)} workspace could not be restored. The workspace stays locked.`
          : `The ${titleOf(p.to.key)} workspace did not finish loading. Press Escape to restore ${titleOf(p.from.key)}.`,
      )
    },
    [registry, titleOf, update],
  )

  // Runs one task after begin, so input queued in between (e.g. Escape) is
  // processed first. A cancelled or superseded token makes this a no-op.
  const runCommit = useCallback(
    (token: number) => {
      const m = machine.current
      const p = m.phase
      if (p.kind !== 'pending' || p.token !== token) return
      const committed = commitSession(p.target, p.intent, registry)
      if (!committed.ok) {
        update({ ...m, phase: { kind: 'idle' } })
        setMessage(
          `Could not open ${titleOf(p.target.key)}: ${committed.error.message} ${titleOf(m.active.key)} is still active.`,
        )
        return
      }
      update({
        active: committed.value,
        exiting: m.active,
        phase: { kind: 'animating', token, from: m.active, to: committed.value, rollback: false },
      })
    },
    [registry, titleOf, update],
  )

  const handleIntent = useCallback(
    (intent: Intent) => {
      const m = machine.current
      if (m.phase.kind !== 'idle') {
        setMessage('A workspace transformation is already in progress.')
        return
      }
      if (intent.workspace === m.active.key) {
        setMessage(`${titleOf(intent.workspace)} is already the active workspace.`)
        return
      }
      const definition = definitions.get(intent.workspace)
      if (definition === undefined) {
        setMessage(`No ${intent.workspace} workspace is registered. ${titleOf(m.active.key)} is still active.`)
        return
      }
      const begun = beginSession(definition, intent, nextSessionId())
      if (!begun.ok) {
        setMessage(`Could not start ${definition.title}: ${begun.error.message}`)
        return
      }
      const token = newToken()
      const timer = window.setTimeout(() => runCommit(token), 0)
      update({ ...m, phase: { kind: 'pending', token, intent, target: begun.value, timer } })
      setMessage(`Transforming to ${definition.title}…`)
    },
    [definitions, nextSessionId, newToken, runCommit, titleOf, update],
  )

  const handleAbort = useCallback(() => {
    const m = machine.current
    const p = m.phase
    if (p.kind === 'pending') {
      window.clearTimeout(p.timer)
      cancelSession(p.target, failure('TRANSFORM_CANCELLED', 'The transformation was cancelled.'))
      update({ ...m, phase: { kind: 'idle' } })
      setMessage(`Transformation cancelled. ${titleOf(m.active.key)} is still active.`)
      return
    }
    if (p.kind === 'idle' || p.rollback) return

    // After commit: restore the previous workspace through the engine.
    const cancelled = p.to
    let restored: WorkspaceSession
    if (isSessionValid(p.from, registry)) {
      // Still alive (it has not finished exiting): it re-enters with its own bus.
      restored = p.from
    } else {
      const reopened = openSession(definitions, p.from.key, nextSessionId(), registry)
      if (!reopened.ok) {
        setMessage(`Could not restore ${titleOf(p.from.key)}: ${reopened.error.message}`)
        return
      }
      restored = reopened.value
    }

    // Release the cancelled session after it unmounts, or now if it never mounted.
    let exiting: WorkspaceSession | null = null
    if (mounted.current.has(cancelled.id)) exiting = cancelled
    else cancelled.dispose()

    update({
      active: restored,
      exiting,
      phase: { kind: 'animating', token: newToken(), from: cancelled, to: restored, rollback: true },
    })
    setMessage(`Cancelling. Restoring ${titleOf(restored.key)}…`)
  }, [definitions, nextSessionId, newToken, registry, titleOf, update])

  // A pending commit timer must not fire after the shell is gone.
  useEffect(
    () => () => {
      const p = machine.current.phase
      if (p.kind === 'pending') window.clearTimeout(p.timer)
    },
    [],
  )

  const m = machine.current
  const phase = m.phase
  const busy = phase.kind !== 'idle'
  const activeDefinition = definitions.get(m.active.key)
  const theme = THEMES[m.active.key]
  const engine: EngineState =
    phase.kind === 'idle'
      ? isSessionValid(m.active, registry)
        ? 'ready'
        : 'fault'
      : phase.kind === 'stalled'
        ? 'attention'
        : 'recomposing'
  const targetKey: WorkspaceKey | null =
    phase.kind === 'pending' ? phase.target.key : phase.kind === 'idle' ? null : phase.to.key
  const cancellable =
    phase.kind === 'pending' || ((phase.kind === 'animating' || phase.kind === 'stalled') && !phase.rollback)

  return (
    <div className="morph-backdrop flex min-h-screen flex-col text-slate-100">
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-[#070a12]/90 px-6 py-2 backdrop-blur">
        <div className="flex items-start gap-6">
          <Brand />
          <IntentBar onIntent={handleIntent} disabled={busy} className="max-w-3xl flex-1" />
          <div className="ml-auto flex shrink-0 flex-col items-end gap-1.5 pt-0.5">
            <EngineIndicator state={engine} moduleCount={registry.list().length} workspaceCount={definitions.size} />
            <WorkspaceIndicator
              definitions={[...definitions.values()]}
              activeKey={m.active.key}
              targetKey={targetKey}
            />
          </div>
        </div>
        <div className="mt-1 flex min-h-[1.25rem] items-center gap-3 text-xs">
          <p role="status" aria-live="polite" className={STATUS_TONE[engine]}>
            {notice.text !== '' && (
              <span key={notice.id} className="morph-flash rounded px-1.5 py-0.5">
                {notice.text}
              </span>
            )}
          </p>
          {cancellable && (
            <span className="text-slate-400">
              Press <kbd className="morph-kbd">Esc</kbd> to cancel
            </span>
          )}
          <span className="ml-auto text-slate-400">Synthetic demo data · no real financial or emergency services</span>
        </div>
      </header>

      <WorkspaceTransformationController
        workspaceKey={sessionKey(m.active)}
        status={busy ? 'transforming' : 'idle'}
        onAbort={handleAbort}
        onOutgoingExited={releaseExiting}
        onTransitionComplete={settle}
        onStalled={settle}
        label={`${activeDefinition?.title ?? m.active.key} workspace`}
        className="flex flex-1 flex-col"
        contentClassName="flex flex-1 flex-col"
      >
        {activeDefinition !== undefined && (
          <WorkspaceView
            session={m.active}
            definition={activeDefinition}
            theme={theme}
            registry={registry}
            onMountedChange={handleMountedChange}
          />
        )}
      </WorkspaceTransformationController>
    </div>
  )
}
