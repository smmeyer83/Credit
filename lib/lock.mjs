/**
 * Covers the report as soon as the page is hidden, then locks it after `ms`
 * away. The clock is injected so a frozen timer still locks on return:
 * foreground checks the timestamp, not only the timer.
 */
export function createSessionGuard({ ms, now, schedule, cancel, onCover, onUncover, onLock }) {
  let timer = null;
  let open = false;
  let hiddenAt = null;

  function clearTimer() {
    if (timer != null) {
      cancel(timer);
      timer = null;
    }
  }

  function lock() {
    clearTimer();
    hiddenAt = null;
    if (!open) return;
    open = false;
    onLock();
  }

  return {
    markOpen() {
      open = true;
    },
    lock,
    background() {
      if (!open) return;
      if (hiddenAt == null) {
        hiddenAt = now();
        onCover();
      }
      clearTimer();
      const remaining = ms - (now() - hiddenAt);
      if (remaining <= 0) {
        open = false;
        hiddenAt = null;
        onLock();
        return;
      }
      timer = schedule(() => {
        timer = null;
        if (!open) return;
        open = false;
        hiddenAt = null;
        onLock();
      }, remaining);
    },
    foreground() {
      if (!open) return;
      const away = hiddenAt == null ? 0 : now() - hiddenAt;
      clearTimer();
      hiddenAt = null;
      if (away >= ms) {
        open = false;
        onLock();
        return;
      }
      onUncover();
    },
  };
}
