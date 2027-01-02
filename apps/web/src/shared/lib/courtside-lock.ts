import { useSyncExternalStore } from "react";

let lockedCount = 0;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) {
    listener();
  }
}

export function enterCourtsideLock(): () => void {
  lockedCount += 1;
  notify();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    lockedCount = Math.max(0, lockedCount - 1);
    notify();
  };
}

export function isCourtsideLockActive(): boolean {
  return lockedCount > 0;
}

export function useCourtsideLockActive(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    isCourtsideLockActive,
    () => false,
  );
}
