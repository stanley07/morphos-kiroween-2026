// WorkspaceTransformationController.tsx
// Identical copies live in apps/morph-retail/src and apps/morph-command/src.
// Keep them in sync until a shared UI package is authorized.
//
// Animates replacement of one workspace subtree by another inside the same
// running app (no navigation, no reload). The parent owns all workspace state;
// this component only animates, locks interaction while a transformation is in
// flight, routes Escape to onAbort, and moves focus when the incoming workspace
// is ready and unlocked. The scan overlay is shown only while locked, so it is
// driven by the real transformation lifecycle.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import type { Variants } from 'motion/react'

export type TransformationStatus = 'idle' | 'transforming' | 'error'

export interface WorkspaceTransformationControllerProps {
  /**
   * Identity of the workspace to display. Changing this value replaces the
   * whole subtree: the outgoing workspace exits, then the incoming one enters
   * (mode="wait"). `null` renders `emptyState`.
   */
  workspaceKey: string | null
  /**
   * `transforming` locks the region. A parent that must validate the incoming
   * workspace before unlocking keeps this at `transforming` until it has done so.
   */
  status: TransformationStatus
  /** Workspace content for `workspaceKey`. Wrap modules in <TransformationModule> to stagger them. */
  children?: ReactNode
  /** Shown while `workspaceKey` is null (the empty starting workspace). */
  emptyState?: ReactNode
  /**
   * Escape pressed while the region is locked. The parent must restore the
   * previous workspace. Not called when unlocked.
   */
  onAbort?: () => void
  /** The outgoing workspace finished its exit animation. */
  onOutgoingExited?: () => void
  /** The incoming workspace reported its enter animation complete. */
  onTransitionComplete?: (workspaceKey: string | null) => void
  /**
   * The safety timer expired before the incoming workspace reported
   * completion. This never unlocks anything by itself: the region stays locked
   * while `status` is `transforming`, and the parent decides what to do.
   */
  onStalled?: (workspaceKey: string | null) => void
  /** Region is locked or unlocked. */
  onBusyChange?: (busy: boolean) => void
  /** Accessible name of the workspace region. */
  label?: string
  className?: string
  /** Class for the animated wrapper around the workspace content. */
  contentClassName?: string
}

// Timing budget (normal motion), 4 modules:
//   exit 300 ms + enter: last module starts at 3 × 50 ms and runs 250 ms = 400 ms
//   total ≈ 700 ms ≤ 800 ms. Stays within budget for up to 6 staggered modules.
const EXIT_S = 0.3
const ENTER_S = 0.3
const MODULE_S = 0.25
const MODULE_EXIT_S = 0.2
const STAGGER_S = 0.05
const EXIT_STAGGER_S = 0.03
const REDUCED_S = 0.15
// After this long without a completion report, the transition is reported as stalled.
const SAFETY_MS = 1500

const EMPTY_KEY = '__morphos-empty-workspace__'

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), ' +
  'select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

const BASE_STYLE: CSSProperties = { position: 'relative' }
const LOCKED_STYLE: CSSProperties = { position: 'relative', pointerEvents: 'none' }

function workspaceVariants(reduced: boolean): Variants {
  if (reduced) {
    return {
      initial: { opacity: 0 },
      enter: { opacity: 1, transition: { duration: REDUCED_S } },
      exit: { opacity: 0, transition: { duration: REDUCED_S } },
    }
  }
  return {
    initial: { opacity: 0, y: 20, scale: 0.99, filter: 'blur(6px)' },
    enter: {
      opacity: 1,
      y: 0,
      scale: 1,
      filter: 'blur(0px)',
      transition: { duration: ENTER_S, ease: 'easeOut', staggerChildren: STAGGER_S },
    },
    exit: {
      opacity: 0,
      y: -16,
      scale: 0.985,
      filter: 'blur(6px)',
      transition: {
        duration: EXIT_S,
        ease: 'easeIn',
        staggerChildren: EXIT_STAGGER_S,
        staggerDirection: -1,
      },
    },
  }
}

function moduleVariants(reduced: boolean): Variants {
  if (reduced) {
    return { initial: { opacity: 1 }, enter: { opacity: 1 }, exit: { opacity: 1 } }
  }
  return {
    initial: { opacity: 0, y: 18, scale: 0.98 },
    enter: { opacity: 1, y: 0, scale: 1, transition: { duration: MODULE_S, ease: 'easeOut' } },
    exit: { opacity: 0, y: -10, scale: 0.98, transition: { duration: MODULE_EXIT_S, ease: 'easeIn' } },
  }
}

function focusFirst(root: HTMLElement): void {
  const target = root.querySelector<HTMLElement>(FOCUSABLE) ?? root
  target.focus()
}

// Focus is "unclaimed" when nothing meaningful holds it: no element, the body
// (e.g. a disabled control dropped it), or something inside the region. If the
// user deliberately moved focus to another control, it is left alone.
function focusIsUnclaimed(root: HTMLElement): boolean {
  const active = document.activeElement
  return active === null || active === document.body || root.contains(active)
}

/**
 * Stagger wrapper for one module. Inherits variant labels from the controller,
 * so it must be rendered inside <WorkspaceTransformationController>.
 */
export function TransformationModule({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  const reduced = useReducedMotion() === true
  return (
    <motion.div variants={moduleVariants(reduced)} className={className}>
      {children}
    </motion.div>
  )
}

export function WorkspaceTransformationController({
  workspaceKey,
  status,
  children,
  emptyState,
  onAbort,
  onOutgoingExited,
  onTransitionComplete,
  onStalled,
  onBusyChange,
  label = 'Workspace',
  className,
  contentClassName,
}: WorkspaceTransformationControllerProps) {
  const reduced = useReducedMotion() === true
  const containerRef = useRef<HTMLDivElement>(null)

  // Latest callbacks, so listeners and effects never hold stale props.
  const onAbortRef = useRef(onAbort)
  const onOutgoingExitedRef = useRef(onOutgoingExited)
  const onTransitionCompleteRef = useRef(onTransitionComplete)
  const onStalledRef = useRef(onStalled)
  const onBusyChangeRef = useRef(onBusyChange)
  useLayoutEffect(() => {
    onAbortRef.current = onAbort
    onOutgoingExitedRef.current = onOutgoingExited
    onTransitionCompleteRef.current = onTransitionComplete
    onStalledRef.current = onStalled
    onBusyChangeRef.current = onBusyChange
  })

  // A transformation is "animating" from the moment workspaceKey changes until
  // the incoming workspace reports its enter animation complete, or the safety
  // timer reports a stall. Each change gets a new id so the timer restarts.
  const [animationId, setAnimationId] = useState<number | null>(null)
  const nextId = useRef(0)
  const renderedKey = useRef(workspaceKey)
  const pendingFocus = useRef(false)
  const settleReason = useRef<'complete' | 'stalled'>('complete')

  // Layout effect: lock before the browser paints the first exit frame.
  useLayoutEffect(() => {
    if (renderedKey.current === workspaceKey) return
    renderedKey.current = workspaceKey
    pendingFocus.current = workspaceKey !== null
    settleReason.current = 'complete'
    nextId.current += 1
    setAnimationId(nextId.current)
  }, [workspaceKey])

  const animating = animationId !== null
  const locked = animating || status === 'transforming'

  const finish = useCallback(() => {
    setAnimationId(null)
  }, [])

  useEffect(() => {
    if (animationId === null) return
    const timer = window.setTimeout(() => {
      settleReason.current = 'stalled'
      setAnimationId(null)
    }, SAFETY_MS)
    return () => window.clearTimeout(timer)
  }, [animationId])

  // Lock the region so no sale or incident action can fire mid-transition.
  // `inert` blocks focus, clicks and keyboard activation; the pointer-events
  // style is a fallback. The intent bar lives outside this region (Req 9.5).
  // Focus moves only once the region is actually unlocked (Req 10.2).
  useEffect(() => {
    const el = containerRef.current
    if (el !== null) el.toggleAttribute('inert', locked)
    onBusyChangeRef.current?.(locked)
    if (locked || !pendingFocus.current) return
    pendingFocus.current = false
    if (el !== null && focusIsUnclaimed(el)) focusFirst(el)
  }, [locked])

  // Report how the animation phase ended. A stall is reported, never treated as success.
  const wasAnimating = useRef(false)
  useEffect(() => {
    const was = wasAnimating.current
    wasAnimating.current = animating
    if (!was || animating) return
    if (settleReason.current === 'stalled') onStalledRef.current?.(renderedKey.current)
    else onTransitionCompleteRef.current?.(renderedKey.current)
  }, [animating])

  // Escape cancels while the region is locked (Req 9.3). The listener exists
  // only during that window and is always removed.
  useEffect(() => {
    if (!locked) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      const abort = onAbortRef.current
      if (abort === undefined) return
      e.preventDefault()
      abort()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [locked])

  const handleExitComplete = useCallback(() => {
    onOutgoingExitedRef.current?.()
  }, [])

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label={label}
      aria-busy={locked}
      tabIndex={-1}
      className={className}
      style={locked ? LOCKED_STYLE : BASE_STYLE}
    >
      <AnimatePresence mode="wait" onExitComplete={handleExitComplete}>
        <motion.div
          key={workspaceKey ?? EMPTY_KEY}
          className={contentClassName}
          variants={workspaceVariants(reduced)}
          initial="initial"
          animate="enter"
          exit="exit"
          onAnimationComplete={definition => {
            if (definition === 'enter') finish()
          }}
        >
          {workspaceKey === null ? emptyState : children}
        </motion.div>
      </AnimatePresence>
      {locked && <div aria-hidden="true" className="morph-scan" />}
    </div>
  )
}
