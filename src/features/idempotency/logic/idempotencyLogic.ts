export type Status = 'processed' | 'processing' | 'duplicate' | 'locked';

export type RequestEvent = {
  id: number;
  key: string;
  amount: number;
  status: Status;
  expiresAt?: number;
};

export type Strategy = 'db' | 'redis';

export type RequestOutcome = 'locked' | 'duplicate' | 'process';

export type StringSetMap = Record<string, true>;

export const LOCK_DURATION_MS = 1000;
export const TTL_DURATION_MS = 5000;

const fallbackUuid = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const randomNibble = Math.floor(Math.random() * 16);
    const value = char === 'x' ? randomNibble : (randomNibble & 0x3) | 0x8;
    return value.toString(16);
  });

export const randomKey = () =>
  typeof globalThis.crypto?.randomUUID === 'function'
    ? globalThis.crypto.randomUUID()
    : fallbackUuid();

export const calculateProcessedTotal = (events: RequestEvent[]) =>
  events
    .filter((event) => event.status === 'processed')
    .reduce((sum, event) => sum + event.amount, 0);

export const pruneExpiredSeenKeys = (
  seenKeys: StringSetMap,
  events: RequestEvent[],
  now: number,
): StringSetMap => {
  const next = { ...seenKeys };
  for (const event of events) {
    if (event.status === 'processed' && event.expiresAt && event.expiresAt <= now) {
      delete next[event.key];
    }
  }
  return next;
};

export const getRedisRequestOutcome = ({
  key,
  seenKeys,
  lockedKeys,
  events,
  now,
}: {
  key: string;
  seenKeys: StringSetMap;
  lockedKeys: StringSetMap;
  events: RequestEvent[];
  now: number;
}): RequestOutcome => {
  if (lockedKeys[key]) return 'locked';
  if (!seenKeys[key]) return 'process';

  const existing = events.find(
    (event) => event.key === key && event.status === 'processed' && event.expiresAt,
  );

  if (!existing) return 'duplicate';
  const expiresAt = existing.expiresAt;
  if (!expiresAt) return 'duplicate';

  return expiresAt > now ? 'duplicate' : 'process';
};
