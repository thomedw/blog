import { useEffect, useRef, useState } from 'react';

export function useTickInterval(enabled: boolean, intervalMs: number) {
  const [, setTick] = useState(0);
  const intervalRef = useRef<ReturnType<typeof setInterval>>(undefined);

  useEffect(() => {
    if (!enabled) {
      clearInterval(intervalRef.current);
      return;
    }

    intervalRef.current = setInterval(() => setTick((tick) => tick + 1), intervalMs);
    return () => clearInterval(intervalRef.current);
  }, [enabled, intervalMs]);
}
