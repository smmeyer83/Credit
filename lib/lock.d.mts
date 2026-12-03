export function createSessionGuard(opts: {
  ms: number;
  now: () => number;
  schedule: (fn: () => void, ms: number) => unknown;
  cancel: (id: unknown) => void;
  onCover: () => void;
  onUncover: () => void;
  onLock: () => void;
}): {
  markOpen(): void;
  lock(): void;
  background(): void;
  foreground(): void;
};
