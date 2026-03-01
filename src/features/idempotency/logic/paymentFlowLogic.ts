export type FlowMode = 'manual-composition' | 'temporal';

export type RetryMode = 'manual' | 'auto';

export type EmailDedupPolicy = 'ttl' | 'permanent';

export type StepId = 'db' | 'gateway' | 'email';

export type StepStatus = 'processed' | 'duplicate' | 'failed' | 'skipped' | 'joined';

export type AttemptTrigger = 'start' | 'manual-retry' | 'auto-retry' | 'joined';

export type FlowResult = 'processed' | 'failed' | 'joined';

export type FlowAttemptRecord = {
  attempt: number;
  flowKey: string;
  amount: number;
  trigger: AttemptTrigger;
  steps: Record<StepId, StepStatus>;
  result: FlowResult;
  timestamp: number;
};

export type FailOnceFlags = Record<StepId, boolean>;

export type WorkflowState = {
  status: 'running' | 'completed';
};

export type FlowStores = {
  dbKeys: Record<string, true>;
  gatewayKeys: Record<string, true>;
  emailKeys: Record<string, number>;
  workflows: Record<string, WorkflowState>;
};

export type FlowMetricDelta = {
  processedAmount: number;
  gatewayCharges: number;
  emailsSent: number;
  duplicateNoops: number;
};

export type AttemptExecution = {
  stores: FlowStores;
  failOnce: FailOnceFlags;
  record: FlowAttemptRecord;
  metrics: FlowMetricDelta;
  shouldRetry: boolean;
};

export const PROCESSING_MS = 300;
export const EMAIL_TTL_MS = 8000;
export const AUTO_RETRY_MAX_ATTEMPTS = 5;
export const AUTO_RETRY_BACKOFF_MS = [300, 600, 1200, 2400] as const;

export const createInitialFlowStores = (): FlowStores => ({
  dbKeys: {},
  gatewayKeys: {},
  emailKeys: {},
  workflows: {},
});

export const createInitialFailOnceFlags = (): FailOnceFlags => ({
  db: false,
  gateway: false,
  email: false,
});

export const createEmptySteps = (status: StepStatus = 'skipped'): Record<StepId, StepStatus> => ({
  db: status,
  gateway: status,
  email: status,
});

const cloneStores = (stores: FlowStores): FlowStores => ({
  dbKeys: { ...stores.dbKeys },
  gatewayKeys: { ...stores.gatewayKeys },
  emailKeys: { ...stores.emailKeys },
  workflows: { ...stores.workflows },
});

const cloneFailOnce = (flags: FailOnceFlags): FailOnceFlags => ({ ...flags });

const consumeFailOnce = (flags: FailOnceFlags, step: StepId) => {
  if (!flags[step]) {
    return { shouldFail: false, nextFlags: flags };
  }

  const nextFlags = cloneFailOnce(flags);
  nextFlags[step] = false;
  return { shouldFail: true, nextFlags };
};

const gatewayDedupKey = (flowKey: string) => `gateway:${flowKey}`;

const pruneExpiredEmailKey = (stores: FlowStores, flowKey: string, now: number) => {
  const expiresAt = stores.emailKeys[flowKey];
  if (!expiresAt) return;
  if (Number.isFinite(expiresAt) && expiresAt <= now) {
    delete stores.emailKeys[flowKey];
  }
};

export const getEmailTtlRemainingMs = (stores: FlowStores, flowKey: string, now: number) => {
  const expiresAt = stores.emailKeys[flowKey];
  if (!expiresAt) return 0;
  if (!Number.isFinite(expiresAt)) return null;
  return Math.max(0, expiresAt - now);
};

export const getAutoRetryDelayMs = (attemptNumber: number): number | null => {
  if (attemptNumber >= AUTO_RETRY_MAX_ATTEMPTS) return null;
  return AUTO_RETRY_BACKOFF_MS[attemptNumber - 1] ?? null;
};

export const shouldAutoRetry = ({
  retryMode,
  mode,
  record,
}: {
  retryMode: RetryMode;
  mode: FlowMode;
  record: FlowAttemptRecord;
}) => mode === 'manual-composition' && retryMode === 'auto' && record.result === 'failed';

export const createJoinedAttempt = ({
  attempt,
  flowKey,
  amount,
  now,
}: {
  attempt: number;
  flowKey: string;
  amount: number;
  now: number;
}): FlowAttemptRecord => ({
  attempt,
  flowKey,
  amount,
  trigger: 'joined',
  steps: createEmptySteps('joined'),
  result: 'joined',
  timestamp: now,
});

export const beginTemporalWorkflow = ({
  stores,
  flowKey,
  attempt,
  amount,
  now,
}: {
  stores: FlowStores;
  flowKey: string;
  attempt: number;
  amount: number;
  now: number;
}):
  | { joined: true; stores: FlowStores; record: FlowAttemptRecord }
  | { joined: false; stores: FlowStores } => {
  const nextStores = cloneStores(stores);
  const existing = nextStores.workflows[flowKey];

  if (existing) {
    return {
      joined: true,
      stores: nextStores,
      record: createJoinedAttempt({ attempt, flowKey, amount, now }),
    };
  }

  nextStores.workflows[flowKey] = { status: 'running' };
  return {
    joined: false,
    stores: nextStores,
  };
};

export const executeManualCompositionAttempt = ({
  stores,
  failOnce,
  emailDedupPolicy,
  flowKey,
  amount,
  attempt,
  trigger,
  now,
}: {
  stores: FlowStores;
  failOnce: FailOnceFlags;
  emailDedupPolicy: EmailDedupPolicy;
  flowKey: string;
  amount: number;
  attempt: number;
  trigger: Exclude<AttemptTrigger, 'joined'>;
  now: number;
}): AttemptExecution => {
  const nextStores = cloneStores(stores);
  let nextFailOnce = cloneFailOnce(failOnce);

  if (emailDedupPolicy === 'ttl') {
    pruneExpiredEmailKey(nextStores, flowKey, now);
  }

  const steps = createEmptySteps();
  const metrics: FlowMetricDelta = {
    processedAmount: 0,
    gatewayCharges: 0,
    emailsSent: 0,
    duplicateNoops: 0,
  };

  const dbFail = consumeFailOnce(nextFailOnce, 'db');
  nextFailOnce = dbFail.nextFlags;

  if (nextStores.dbKeys[flowKey]) {
    steps.db = 'duplicate';
    metrics.duplicateNoops += 1;
  } else if (dbFail.shouldFail) {
    steps.db = 'failed';
    const record: FlowAttemptRecord = {
      attempt,
      flowKey,
      amount,
      trigger,
      steps,
      result: 'failed',
      timestamp: now,
    };

    return {
      stores: nextStores,
      failOnce: nextFailOnce,
      record,
      metrics,
      shouldRetry: true,
    };
  } else {
    steps.db = 'processed';
    nextStores.dbKeys[flowKey] = true;
  }

  const gatewayKey = gatewayDedupKey(flowKey);
  const gatewayFail = consumeFailOnce(nextFailOnce, 'gateway');
  nextFailOnce = gatewayFail.nextFlags;

  if (nextStores.gatewayKeys[gatewayKey]) {
    steps.gateway = 'duplicate';
    metrics.duplicateNoops += 1;
  } else if (gatewayFail.shouldFail) {
    steps.gateway = 'failed';
    const record: FlowAttemptRecord = {
      attempt,
      flowKey,
      amount,
      trigger,
      steps,
      result: 'failed',
      timestamp: now,
    };

    return {
      stores: nextStores,
      failOnce: nextFailOnce,
      record,
      metrics,
      shouldRetry: true,
    };
  } else {
    steps.gateway = 'processed';
    nextStores.gatewayKeys[gatewayKey] = true;
    metrics.gatewayCharges += 1;
    metrics.processedAmount += amount;
  }

  const emailFail = consumeFailOnce(nextFailOnce, 'email');
  nextFailOnce = emailFail.nextFlags;
  const existingEmailExpiry = nextStores.emailKeys[flowKey];

  if (existingEmailExpiry && (!Number.isFinite(existingEmailExpiry) || existingEmailExpiry > now)) {
    steps.email = 'duplicate';
    metrics.duplicateNoops += 1;
  } else if (emailFail.shouldFail) {
    steps.email = 'failed';
    const record: FlowAttemptRecord = {
      attempt,
      flowKey,
      amount,
      trigger,
      steps,
      result: 'failed',
      timestamp: now,
    };

    return {
      stores: nextStores,
      failOnce: nextFailOnce,
      record,
      metrics,
      shouldRetry: true,
    };
  } else {
    steps.email = 'processed';
    nextStores.emailKeys[flowKey] =
      emailDedupPolicy === 'permanent' ? Number.POSITIVE_INFINITY : now + EMAIL_TTL_MS;
    metrics.emailsSent += 1;
  }

  const record: FlowAttemptRecord = {
    attempt,
    flowKey,
    amount,
    trigger,
    steps,
    result: 'processed',
    timestamp: now,
  };

  return {
    stores: nextStores,
    failOnce: nextFailOnce,
    record,
    metrics,
    shouldRetry: false,
  };
};

export const finalizeTemporalWorkflowAttempt = ({
  stores,
  failOnce,
  emailDedupPolicy,
  flowKey,
  amount,
  attempt,
  trigger,
  now,
}: {
  stores: FlowStores;
  failOnce: FailOnceFlags;
  emailDedupPolicy: EmailDedupPolicy;
  flowKey: string;
  amount: number;
  attempt: number;
  trigger: Exclude<AttemptTrigger, 'joined'>;
  now: number;
}): AttemptExecution => {
  const nextStores = cloneStores(stores);
  let nextFailOnce = cloneFailOnce(failOnce);
  const steps = createEmptySteps();

  const metrics: FlowMetricDelta = {
    processedAmount: 0,
    gatewayCharges: 0,
    emailsSent: 0,
    duplicateNoops: 0,
  };

  const dbFail = consumeFailOnce(nextFailOnce, 'db');
  nextFailOnce = dbFail.nextFlags;
  steps.db = 'processed';
  nextStores.dbKeys[flowKey] = true;

  const gatewayKey = gatewayDedupKey(flowKey);
  const gatewayFail = consumeFailOnce(nextFailOnce, 'gateway');
  nextFailOnce = gatewayFail.nextFlags;
  steps.gateway = 'processed';
  nextStores.gatewayKeys[gatewayKey] = true;
  metrics.gatewayCharges += 1;
  metrics.processedAmount += amount;

  const emailFail = consumeFailOnce(nextFailOnce, 'email');
  nextFailOnce = emailFail.nextFlags;
  steps.email = 'processed';
  nextStores.emailKeys[flowKey] =
    emailDedupPolicy === 'permanent' ? Number.POSITIVE_INFINITY : now + EMAIL_TTL_MS;
  metrics.emailsSent += 1;

  nextStores.workflows[flowKey] = { status: 'completed' };

  const record: FlowAttemptRecord = {
    attempt,
    flowKey,
    amount,
    trigger,
    steps,
    result: 'processed',
    timestamp: now,
  };

  return {
    stores: nextStores,
    failOnce: nextFailOnce,
    record,
    metrics,
    shouldRetry: false,
  };
};

export const randomFlowKey = () =>
  typeof globalThis.crypto?.randomUUID === 'function'
    ? globalThis.crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
        const randomNibble = Math.floor(Math.random() * 16);
        const value = char === 'x' ? randomNibble : (randomNibble & 0x3) | 0x8;
        return value.toString(16);
      });
