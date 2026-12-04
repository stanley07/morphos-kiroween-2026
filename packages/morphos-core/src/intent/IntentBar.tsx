// packages/morphos-core/src/intent/IntentBar.tsx
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { CSSProperties, FormEvent } from 'react'
import { DeterministicFallback } from './index'
import type { Intent, WorkspaceKey } from './index'

export interface IntentBarProps {
  onIntent: (intent: Intent) => void
  disabled?: boolean
  placeholder?: string
  className?: string
  /** Show example intents taken from the deterministic resolver's rule table. */
  showExamples?: boolean
}

// Inline styles keep accessibility and state styling independent of which
// Tailwind classes each app happens to generate.
const VISUALLY_HIDDEN: CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  padding: 0,
  margin: -1,
  overflow: 'hidden',
  clip: 'rect(0, 0, 0, 0)',
  whiteSpace: 'nowrap',
  border: 0,
}

const INACTIVE_STYLE: CSSProperties = { opacity: 0.5, cursor: 'not-allowed' }

const EXAMPLE_GROUPS: readonly WorkspaceKey[] = ['retail', 'command']

type Outcome = { ok: true; intent: Intent } | { ok: false; message: string }

interface Notice {
  readonly id: number
  readonly text: string
}

function isEditable(el: Element | null): boolean {
  if (el === null) return false
  if (
    el instanceof HTMLInputElement ||
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement
  ) {
    return true
  }
  return el instanceof HTMLElement && el.isContentEditable
}

export function IntentBar({
  onIntent,
  disabled = false,
  placeholder = 'Describe the workspace you need, e.g. "emergency" or "retail"',
  className = '',
  showExamples = true,
}: IntentBarProps) {
  const [raw, setRaw] = useState('')
  const [busy, setBusy] = useState(false)
  // Each error gets a new id, so an identical repeated error is re-announced.
  const [error, setError] = useState<Notice | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  // A ref, not state, so a second submit in the same tick is rejected.
  const inFlight = useRef(false)
  const mounted = useRef(true)
  const errorSeq = useRef(0)
  const errorId = useId()
  const hintId = useId()

  // Examples come straight from the resolver's rule table, so the bar never
  // advertises an intent it cannot resolve.
  const examples = useMemo(() => {
    const groups: Record<WorkspaceKey, string[]> = { retail: [], command: [] }
    for (const [phrase, workspace] of DeterministicFallback.rules) groups[workspace].push(phrase)
    return groups
  }, [])

  const showError = useCallback((text: string) => {
    errorSeq.current += 1
    setError({ id: errorSeq.current, text })
  }, [])

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  // "/" focuses the bar unless the user is typing in another editable element.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (disabled || e.defaultPrevented || e.key !== '/') return
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (isEditable(document.activeElement)) return
      e.preventDefault()
      inputRef.current?.focus()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [disabled])

  const submit = useCallback(
    (value: string) => {
      if (disabled || inFlight.current) return

      const text = value.trim()
      if (text.length === 0) {
        showError('Enter a workspace request, for example "retail" or "command".')
        return
      }

      inFlight.current = true
      setBusy(true)
      setError(null)

      // DeterministicFallback is synchronous. Resolving on a later task keeps
      // the same busy/announce lifecycle an async Intent_Adapter will need.
      window.setTimeout(() => {
        let outcome: Outcome
        try {
          const result = DeterministicFallback.resolve(text)
          outcome = 'code' in result
            ? { ok: false, message: result.message }
            : { ok: true, intent: result }
        } catch {
          outcome = {
            ok: false,
            message: 'That request could not be interpreted. Try "retail" or "command".',
          }
        }

        inFlight.current = false
        if (!mounted.current) return
        setBusy(false)

        if (!outcome.ok) {
          showError(outcome.message)
          return
        }
        setRaw('')
        onIntent(outcome.intent)
      }, 0)
    },
    [disabled, onIntent, showError],
  )

  const handleSubmit = useCallback(
    (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault()
      submit(raw)
    },
    [raw, submit],
  )

  const runExample = (phrase: string) => {
    if (disabled || inFlight.current) return
    setRaw(phrase)
    submit(phrase)
  }

  const inactive = disabled || busy
  const describedBy = error !== null ? `${hintId} ${errorId}` : hintId
  const allPhrases = EXAMPLE_GROUPS.flatMap(group => examples[group]).join(', ')

  return (
    <div className={`w-full ${className}`.trim()}>
      <form
        onSubmit={handleSubmit}
        role="search"
        aria-label="Workspace intent"
        aria-busy={busy}
        className="relative flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] py-1.5 pl-4 pr-1.5 shadow-[0_12px_40px_-20px_rgba(124,58,237,0.65)] transition-colors focus-within:border-violet-400/60 focus-within:bg-white/[0.06] focus-within:ring-2 focus-within:ring-violet-500/30"
      >
        <svg aria-hidden="true" viewBox="0 0 20 20" className="h-5 w-5 shrink-0 text-violet-300">
          <path
            fill="currentColor"
            d="M10 2l1.6 4.4L16 8l-4.4 1.6L10 14l-1.6-4.4L4 8l4.4-1.6L10 2zM15.5 13l.8 1.7 1.7.8-1.7.8-.8 1.7-.8-1.7-1.7-.8 1.7-.8.8-1.7z"
          />
        </svg>
        <input
          ref={inputRef}
          type="text"
          name="intent"
          autoComplete="off"
          spellCheck={false}
          aria-label="Workspace intent. Press slash to focus."
          aria-keyshortcuts="/"
          aria-busy={busy}
          aria-invalid={error !== null}
          aria-describedby={describedBy}
          disabled={disabled}
          readOnly={busy}
          value={raw}
          onChange={e => {
            setRaw(e.target.value)
            if (error !== null) setError(null)
          }}
          placeholder={placeholder}
          style={disabled ? INACTIVE_STYLE : undefined}
          className="min-w-0 flex-1 bg-transparent py-2 text-base text-white placeholder:text-slate-500 focus:outline-none"
        />
        <kbd
          aria-hidden="true"
          className="hidden shrink-0 items-center rounded-md border border-white/15 bg-white/5 px-2 py-0.5 font-mono text-xs text-slate-400 sm:inline-flex"
        >
          /
        </kbd>
        <button
          type="submit"
          disabled={inactive}
          aria-label="Submit workspace intent"
          style={inactive ? INACTIVE_STYLE : undefined}
          className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-gradient-to-r from-violet-500 to-cyan-500 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-violet-900/40 transition hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#070a12]"
        >
          {busy ? (
            <>
              <span
                aria-hidden="true"
                className="morph-spinner inline-block h-4 w-4 rounded-full border-2 border-white/30 border-t-white"
              />
              Resolving…
            </>
          ) : (
            'Morph'
          )}
        </button>
        <span role="status" aria-live="polite" style={VISUALLY_HIDDEN}>
          {busy ? 'Resolving workspace intent…' : ''}
        </span>
      </form>

      <p id={hintId} style={VISUALLY_HIDDEN}>
        Press slash to focus. Supported intents: {allPhrases}.
      </p>

      {error !== null && (
        <p
          key={error.id}
          id={errorId}
          role="alert"
          className="mt-2 flex items-center gap-2 text-sm text-rose-300"
        >
          <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4 shrink-0">
            <circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" strokeWidth="1.6" />
            <path d="M10 6v5M10 13.5v.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
          {error.text}
        </p>
      )}

      {showExamples && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-400">
          <span>Supported intents</span>
          {EXAMPLE_GROUPS.map(group => (
            <span key={group} className="flex items-center gap-1.5">
              {examples[group].map(phrase => (
                <button
                  key={phrase}
                  type="button"
                  disabled={inactive}
                  onClick={() => runExample(phrase)}
                  aria-label={`Submit example intent: ${phrase}`}
                  style={inactive ? INACTIVE_STYLE : undefined}
                  className={`rounded-full border px-2.5 py-0.5 font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${
                    group === 'retail'
                      ? 'border-cyan-400/25 text-cyan-200 hover:bg-cyan-400/10'
                      : 'border-amber-400/25 text-amber-200 hover:bg-amber-400/10'
                  }`}
                >
                  {phrase}
                </button>
              ))}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
