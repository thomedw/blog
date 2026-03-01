import { expect, test } from '@playwright/test';
import {
  AUTO_RETRY_BACKOFF_MS,
  AUTO_RETRY_MAX_ATTEMPTS,
  beginTemporalWorkflow,
  createInitialFailOnceFlags,
  createInitialFlowStores,
  executeManualCompositionAttempt,
  finalizeTemporalWorkflowAttempt,
  getAutoRetryDelayMs,
  getEmailTtlRemainingMs,
} from '../../src/features/idempotency/logic/paymentFlowLogic';

test('manual composition: duplicate DB request is no-op and does not increase side effects', async () => {
  const first = executeManualCompositionAttempt({
    stores: createInitialFlowStores(),
    failOnce: createInitialFailOnceFlags(),
    emailDedupPolicy: 'ttl',
    flowKey: 'flow-db-duplicate',
    amount: 100,
    attempt: 1,
    trigger: 'start',
    now: 1,
  });

  const second = executeManualCompositionAttempt({
    stores: first.stores,
    failOnce: first.failOnce,
    emailDedupPolicy: 'ttl',
    flowKey: 'flow-db-duplicate',
    amount: 100,
    attempt: 2,
    trigger: 'manual-retry',
    now: 100,
  });

  expect(second.record.result).toBe('processed');
  expect(second.record.steps).toEqual({
    db: 'duplicate',
    gateway: 'duplicate',
    email: 'duplicate',
  });
  expect(second.metrics).toEqual({
    processedAmount: 0,
    gatewayCharges: 0,
    emailsSent: 0,
    duplicateNoops: 3,
  });
});

test('manual composition: gateway fail-once then retry yields one net charge', async () => {
  const failOnce = createInitialFailOnceFlags();
  failOnce.gateway = true;

  const first = executeManualCompositionAttempt({
    stores: createInitialFlowStores(),
    failOnce,
    emailDedupPolicy: 'ttl',
    flowKey: 'flow-gateway-fail-once',
    amount: 125,
    attempt: 1,
    trigger: 'start',
    now: 1,
  });

  expect(first.record.result).toBe('failed');
  expect(first.record.steps).toEqual({ db: 'processed', gateway: 'failed', email: 'skipped' });
  expect(first.metrics.gatewayCharges).toBe(0);

  const second = executeManualCompositionAttempt({
    stores: first.stores,
    failOnce: first.failOnce,
    emailDedupPolicy: 'ttl',
    flowKey: 'flow-gateway-fail-once',
    amount: 125,
    attempt: 2,
    trigger: 'manual-retry',
    now: 2,
  });

  expect(second.record.result).toBe('processed');
  expect(second.record.steps).toEqual({
    db: 'duplicate',
    gateway: 'processed',
    email: 'processed',
  });
  expect(second.metrics).toEqual({
    processedAmount: 125,
    gatewayCharges: 1,
    emailsSent: 1,
    duplicateNoops: 1,
  });
});

test('manual composition: email fail-once then retry sends exactly once', async () => {
  const failOnce = createInitialFailOnceFlags();
  failOnce.email = true;

  const first = executeManualCompositionAttempt({
    stores: createInitialFlowStores(),
    failOnce,
    emailDedupPolicy: 'ttl',
    flowKey: 'flow-email-fail-once',
    amount: 90,
    attempt: 1,
    trigger: 'start',
    now: 1,
  });

  expect(first.record.result).toBe('failed');
  expect(first.record.steps).toEqual({ db: 'processed', gateway: 'processed', email: 'failed' });
  expect(first.metrics).toEqual({
    processedAmount: 90,
    gatewayCharges: 1,
    emailsSent: 0,
    duplicateNoops: 0,
  });

  const second = executeManualCompositionAttempt({
    stores: first.stores,
    failOnce: first.failOnce,
    emailDedupPolicy: 'ttl',
    flowKey: 'flow-email-fail-once',
    amount: 90,
    attempt: 2,
    trigger: 'manual-retry',
    now: 2,
  });

  expect(second.record.result).toBe('processed');
  expect(second.record.steps).toEqual({
    db: 'duplicate',
    gateway: 'duplicate',
    email: 'processed',
  });
  expect(second.metrics).toEqual({
    processedAmount: 0,
    gatewayCharges: 0,
    emailsSent: 1,
    duplicateNoops: 2,
  });
});

test('manual composition: email can be sent again after TTL expiry', async () => {
  const first = executeManualCompositionAttempt({
    stores: createInitialFlowStores(),
    failOnce: createInitialFailOnceFlags(),
    emailDedupPolicy: 'ttl',
    flowKey: 'flow-email-ttl',
    amount: 60,
    attempt: 1,
    trigger: 'start',
    now: 0,
  });

  const second = executeManualCompositionAttempt({
    stores: first.stores,
    failOnce: first.failOnce,
    emailDedupPolicy: 'ttl',
    flowKey: 'flow-email-ttl',
    amount: 60,
    attempt: 2,
    trigger: 'manual-retry',
    now: 1000,
  });

  expect(second.record.steps.email).toBe('duplicate');
  expect(second.metrics.emailsSent).toBe(0);

  const third = executeManualCompositionAttempt({
    stores: second.stores,
    failOnce: second.failOnce,
    emailDedupPolicy: 'ttl',
    flowKey: 'flow-email-ttl',
    amount: 60,
    attempt: 3,
    trigger: 'manual-retry',
    now: 9000,
  });

  expect(third.record.result).toBe('processed');
  expect(third.record.steps).toEqual({ db: 'duplicate', gateway: 'duplicate', email: 'processed' });
  expect(third.metrics).toEqual({
    processedAmount: 0,
    gatewayCharges: 0,
    emailsSent: 1,
    duplicateNoops: 2,
  });
});

test('auto retry delay schedule is exponential and capped at five attempts', async () => {
  expect(AUTO_RETRY_BACKOFF_MS).toEqual([300, 600, 1200, 2400]);
  expect(AUTO_RETRY_MAX_ATTEMPTS).toBe(5);
  expect(getAutoRetryDelayMs(1)).toBe(300);
  expect(getAutoRetryDelayMs(2)).toBe(600);
  expect(getAutoRetryDelayMs(3)).toBe(1200);
  expect(getAutoRetryDelayMs(4)).toBe(2400);
  expect(getAutoRetryDelayMs(5)).toBeNull();
});

test('manual composition: permanent email dedup blocks resend after long delay', async () => {
  const first = executeManualCompositionAttempt({
    stores: createInitialFlowStores(),
    failOnce: createInitialFailOnceFlags(),
    emailDedupPolicy: 'permanent',
    flowKey: 'flow-email-permanent',
    amount: 88,
    attempt: 1,
    trigger: 'start',
    now: 0,
  });

  const second = executeManualCompositionAttempt({
    stores: first.stores,
    failOnce: first.failOnce,
    emailDedupPolicy: 'permanent',
    flowKey: 'flow-email-permanent',
    amount: 88,
    attempt: 2,
    trigger: 'manual-retry',
    now: 60_000,
  });

  expect(second.record.steps).toEqual({
    db: 'duplicate',
    gateway: 'duplicate',
    email: 'duplicate',
  });
  expect(second.metrics.emailsSent).toBe(0);
  expect(getEmailTtlRemainingMs(second.stores, 'flow-email-permanent', Date.now())).toBeNull();
});

test('temporal mode: duplicate workflow start joins without side effects', async () => {
  const initialStores = createInitialFlowStores();

  const firstStart = beginTemporalWorkflow({
    stores: initialStores,
    flowKey: 'temporal-flow',
    attempt: 1,
    amount: 110,
    now: 1,
  });

  expect(firstStart.joined).toBe(false);

  const secondStart = beginTemporalWorkflow({
    stores: firstStart.stores,
    flowKey: 'temporal-flow',
    attempt: 2,
    amount: 110,
    now: 2,
  });

  expect(secondStart.joined).toBe(true);
  if (!secondStart.joined) {
    throw new Error('Expected joined attempt');
  }

  expect(secondStart.record.result).toBe('joined');
  expect(secondStart.record.steps).toEqual({ db: 'joined', gateway: 'joined', email: 'joined' });

  const completion = finalizeTemporalWorkflowAttempt({
    stores: secondStart.stores,
    failOnce: createInitialFailOnceFlags(),
    emailDedupPolicy: 'ttl',
    flowKey: 'temporal-flow',
    amount: 110,
    attempt: 1,
    trigger: 'start',
    now: 100,
  });

  expect(completion.record.result).toBe('processed');
  expect(completion.metrics).toEqual({
    processedAmount: 110,
    gatewayCharges: 1,
    emailsSent: 1,
    duplicateNoops: 0,
  });
});

test('temporal mode: fail-once activity succeeds through platform-managed retry', async () => {
  const failOnce = createInitialFailOnceFlags();
  failOnce.db = true;
  failOnce.gateway = true;
  failOnce.email = true;

  const started = beginTemporalWorkflow({
    stores: createInitialFlowStores(),
    flowKey: 'temporal-retries',
    attempt: 1,
    amount: 77,
    now: 0,
  });

  if (started.joined) {
    throw new Error('Unexpected joined state for first workflow start');
  }

  const completion = finalizeTemporalWorkflowAttempt({
    stores: started.stores,
    failOnce,
    emailDedupPolicy: 'ttl',
    flowKey: 'temporal-retries',
    amount: 77,
    attempt: 1,
    trigger: 'start',
    now: 1,
  });

  expect(completion.record.result).toBe('processed');
  expect(completion.record.steps).toEqual({
    db: 'processed',
    gateway: 'processed',
    email: 'processed',
  });
  expect(completion.failOnce).toEqual({ db: false, gateway: false, email: false });
});
