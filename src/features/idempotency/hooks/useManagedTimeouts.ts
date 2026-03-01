import { useCallback, useEffect, useRef } from 'react';

export function useManagedTimeouts() {
  const timeoutsRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const registerTimeout = useCallback(
    (callback: () => void, delayMs: number) => {
      const timeout = setTimeout(() => {
        callback();
        timeoutsRef.current = timeoutsRef.current.filter(
          (pendingTimeout) => pendingTimeout !== timeout,
        );
      }, delayMs);

      timeoutsRef.current.push(timeout);
      return timeout;
    },
    [],
  );

  const clearTimeouts = useCallback(() => {
    timeoutsRef.current.forEach((timeout) => clearTimeout(timeout));
    timeoutsRef.current = [];
  }, []);

  useEffect(() => () => clearTimeouts(), [clearTimeouts]);

  return { registerTimeout, clearTimeouts };
}
