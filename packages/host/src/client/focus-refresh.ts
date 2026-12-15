/**
 * dsh-gitkit — focus / visibility refresh trigger (0.5.0 iteration).
 *
 * The host's fs watch is depth 0 at the repository root, so edits inside nested
 * directories are only picked up by the fallback poll (default 60s). Returning to the
 * browser tab is a strong signal that the user wants fresh state now; issue one
 * debounced R5 manual refresh for every pooled session without changing the host's
 * polling cost. Kept as a pure callback adapter so the event/timer behavior is testable
 * without a DOM.
 */

/** Minimal browser surface consumed by {@link installFocusRefresh}. */
export interface FocusRefreshTargets {
  addWindowListener(type: 'focus', listener: () => void): void
  removeWindowListener(type: 'focus', listener: () => void): void
  addDocumentListener(type: 'visibilitychange', listener: () => void): void
  removeDocumentListener(type: 'visibilitychange', listener: () => void): void
  isVisible(): boolean
  setTimeout(callback: () => void, delayMs: number): unknown
  clearTimeout(handle: unknown): void
}

/** Debounce window for coalescing focus + visibilitychange bursts. */
export const FOCUS_REFRESH_DEBOUNCE_MS = 150

/**
 * Install focus/visibility refresh listeners; returns the disposer. When the document
 * is hidden at event time nothing is scheduled (the page is about to lose focus);
 * repeated events inside the debounce window keep only the last timer.
 */
export function installFocusRefresh(
  refresh: () => void,
  targets: FocusRefreshTargets,
  delayMs = FOCUS_REFRESH_DEBOUNCE_MS,
): () => void {
  let pending: unknown = null
  const schedule = (): void => {
    if (!targets.isVisible()) return
    if (pending !== null) targets.clearTimeout(pending)
    pending = targets.setTimeout(() => {
      pending = null
      refresh()
    }, delayMs)
  }
  targets.addWindowListener('focus', schedule)
  targets.addDocumentListener('visibilitychange', schedule)
  return () => {
    targets.removeWindowListener('focus', schedule)
    targets.removeDocumentListener('visibilitychange', schedule)
    if (pending !== null) {
      targets.clearTimeout(pending)
      pending = null
    }
  }
}
