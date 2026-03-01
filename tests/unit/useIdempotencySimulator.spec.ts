import { expect, test } from '@playwright/test';
import {
  calculateProcessedTotal,
  getRedisRequestOutcome,
  pruneExpiredSeenKeys,
  type RequestEvent,
} from '../../src/features/idempotency/logic/idempotencyLogic';

const sampleEvents = (overrides?: Partial<RequestEvent>): RequestEvent[] => [
  {
    id: 1,
    key: 'abc123',
    amount: 100,
    status: 'processed',
    expiresAt: 10_000,
    ...overrides,
  },
];

test('redis outcome is locked when key is currently locked', async () => {
  const outcome = getRedisRequestOutcome({
    key: 'abc123',
    seenKeys: {},
    lockedKeys: { abc123: true },
    events: [],
    now: 5_000,
  });

  expect(outcome).toBe('locked');
});

test('redis outcome is duplicate while TTL is still active', async () => {
  const outcome = getRedisRequestOutcome({
    key: 'abc123',
    seenKeys: { abc123: true },
    lockedKeys: {},
    events: sampleEvents(),
    now: 9_000,
  });

  expect(outcome).toBe('duplicate');
});

test('redis outcome is process once TTL has expired', async () => {
  const outcome = getRedisRequestOutcome({
    key: 'abc123',
    seenKeys: { abc123: true },
    lockedKeys: {},
    events: sampleEvents(),
    now: 11_000,
  });

  expect(outcome).toBe('process');
});

test('pruneExpiredSeenKeys removes only processed keys whose TTL has elapsed', async () => {
  const now = 10_000;
  const seen: Record<string, true> = { a: true, b: true, c: true };
  const events: RequestEvent[] = [
    { id: 1, key: 'a', amount: 10, status: 'processed', expiresAt: 9_999 },
    { id: 2, key: 'b', amount: 10, status: 'processed', expiresAt: 10_001 },
    { id: 3, key: 'c', amount: 10, status: 'duplicate', expiresAt: 1 },
  ];

  const next = pruneExpiredSeenKeys(seen, events, now);

  expect(next).toEqual({ b: true, c: true });
});

test('calculateProcessedTotal sums only processed events', async () => {
  const total = calculateProcessedTotal([
    { id: 1, key: 'a', amount: 100, status: 'processed' },
    { id: 2, key: 'b', amount: 200, status: 'duplicate' },
    { id: 3, key: 'c', amount: 300, status: 'locked' },
    { id: 4, key: 'd', amount: 400, status: 'processing' },
    { id: 5, key: 'e', amount: 500, status: 'processed' },
  ]);

  expect(total).toBe(600);
});
