import { useCallback, useMemo, useRef, useState } from 'react';
import {
  LOCK_DURATION_MS,
  TTL_DURATION_MS,
  calculateProcessedTotal,
  getRedisRequestOutcome,
  pruneExpiredSeenKeys,
  randomKey,
  type RequestEvent,
  type Strategy,
  type Status,
  type StringSetMap,
} from '../logic/idempotencyLogic';
import { useManagedTimeouts } from './useManagedTimeouts';
import { useTickInterval } from './useTickInterval';

export type {
  RequestEvent,
  RequestOutcome,
  Status,
  Strategy,
  StringSetMap,
} from '../logic/idempotencyLogic';

export {
  LOCK_DURATION_MS,
  TTL_DURATION_MS,
  calculateProcessedTotal,
  getRedisRequestOutcome,
  pruneExpiredSeenKeys,
  randomKey,
} from '../logic/idempotencyLogic';

const mapsEqual = (left: StringSetMap, right: StringSetMap) => {
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  if (leftKeys.length !== rightKeys.length) return false;
  return leftKeys.every((key) => right[key]);
};

export function useIdempotencySimulator() {
  const [amount, setAmount] = useState(100);
  const [idempotencyKey, setIdempotencyKey] = useState(randomKey());
  const [seenKeys, setSeenKeys] = useState<StringSetMap>({});
  const [lockedKeys, setLockedKeys] = useState<StringSetMap>({});
  const [events, setEvents] = useState<RequestEvent[]>([]);
  const [strategy, setStrategy] = useState<Strategy>('db');
  const nextEventIdRef = useRef(1);

  const { registerTimeout, clearTimeouts } = useManagedTimeouts();

  const hasRedisExpiringEvents =
    strategy === 'redis' && events.some((event) => event.expiresAt);
  useTickInterval(hasRedisExpiringEvents, 200);

  const processedTotal = useMemo(() => calculateProcessedTotal(events), [events]);

  const addEvent = useCallback(
    (status: Status, expiresAt?: number) => {
      const id = nextEventIdRef.current;
      nextEventIdRef.current += 1;
      setEvents((prev) => [{ id, key: idempotencyKey, amount, status, expiresAt }, ...prev]);
      return id;
    },
    [idempotencyKey, amount],
  );

  const resetState = useCallback(() => {
    clearTimeouts();
    setSeenKeys({});
    setLockedKeys({});
    setEvents([]);
    nextEventIdRef.current = 1;
  }, [clearTimeouts]);

  const reset = useCallback(() => {
    resetState();
    setIdempotencyKey(randomKey());
  }, [resetState]);

  const changeStrategy = useCallback(
    (next: Strategy) => {
      setStrategy(next);
      reset();
    },
    [reset],
  );

  const simulateRequest = useCallback(() => {
    if (strategy === 'db') {
      const duplicate = Boolean(seenKeys[idempotencyKey]);
      if (!duplicate) {
        setSeenKeys((prev) => ({ ...prev, [idempotencyKey]: true }));
      }
      addEvent(duplicate ? 'duplicate' : 'processed');
      return;
    }

    setSeenKeys((prev) => {
      const next = pruneExpiredSeenKeys(prev, events, Date.now());
      return mapsEqual(prev, next) ? prev : next;
    });

    const key = idempotencyKey;
    const outcome = getRedisRequestOutcome({
      key,
      seenKeys,
      lockedKeys,
      events,
      now: Date.now(),
    });

    if (outcome === 'locked') {
      addEvent('locked');
      return;
    }

    if (outcome === 'duplicate') {
      addEvent('duplicate');
      return;
    }

    if (seenKeys[key]) {
      setSeenKeys((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }

    setLockedKeys((prev) => ({ ...prev, [key]: true }));
    const processingEventId = addEvent('processing');

    registerTimeout(() => {
      setLockedKeys((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      setSeenKeys((prev) => ({ ...prev, [key]: true }));

      setEvents((prev) =>
        prev.map((event) =>
          event.id === processingEventId
            ? {
                ...event,
                status: 'processed',
                expiresAt: Date.now() + TTL_DURATION_MS,
              }
            : event,
        ),
      );
    }, LOCK_DURATION_MS);
  }, [
    strategy,
    seenKeys,
    lockedKeys,
    idempotencyKey,
    addEvent,
    events,
    registerTimeout,
  ]);

  const setNumericAmount = useCallback((value: number) => {
    setAmount(value || 1);
  }, []);

  return {
    amount,
    idempotencyKey,
    events,
    strategy,
    processedTotal,
    setNumericAmount,
    setIdempotencyKey,
    changeStrategy,
    simulateRequest,
    setRandomKey: () => setIdempotencyKey(randomKey()),
    reset,
  };
}
