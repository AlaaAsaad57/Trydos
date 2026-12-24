/**
 * The load that follows a pick: the flow ended there with a full load, so
 * that load must not start it again. A mark in sessionStorage, good for
 * AFTER_PICK_MS: the proxy may drop the address's own flag on the way.
 */
export const AFTER_PICK_KEY = "start-flow-after-pick";
const AFTER_PICK_MS = 60_000;

export function markAfterPick() {
  try {
    sessionStorage.setItem(AFTER_PICK_KEY, String(Date.now()));
  } catch {
    // No storage (a private mode): the next load shows the splash again.
  }
}

/** True on the load after a pick. With `take`, the mark goes, so only one load skips the flow. */
export function readAfterPick(take: boolean): boolean {
  try {
    const at = Number(sessionStorage.getItem(AFTER_PICK_KEY));
    if (take) sessionStorage.removeItem(AFTER_PICK_KEY);
    return Number.isFinite(at) && at > 0 && Date.now() - at < AFTER_PICK_MS;
  } catch {
    return false;
  }
}
