import { useCallback, useRef, useState } from 'react';
import {
  AUTO_RETRY_MAX_ATTEMPTS,
  PROCESSING_MS,
  beginTemporalWorkflow,
  createInitialFailOnceFlags,
  createInitialFlowStores,
  executeManualCompositionAttempt,
  finalizeTemporalWorkflowAttempt,
  getAutoRetryDelayMs,
  getEmailTtlRemainingMs,
  randomFlowKey,
  shouldAutoRetry,
  type AttemptTrigger,
  type EmailDedupPolicy,
  type FailOnceFlags,
  type FlowAttemptRecord,
  type FlowMode,
  type FlowStores,
  type RetryMode,
  type StepId,
} from '../logic/paymentFlowLogic';
import { useManagedTimeouts } from './useManagedTimeouts';
import { useTickInterval } from './useTickInterval';

export type {
  AttemptTrigger,
  EmailDedupPolicy,
  FailOnceFlags,
  FlowAttemptRecord,
  FlowMode,
  FlowMetricDelta,
  FlowResult,
  FlowStores,
  RetryMode,
  StepId,
  StepStatus,
} from '../logic/paymentFlowLogic';

export {
  AUTO_RETRY_MAX_ATTEMPTS,
  AUTO_RETRY_BACKOFF_MS,
  EMAIL_TTL_MS,
  PROCESSING_MS,
  beginTemporalWorkflow,
  createInitialFailOnceFlags,
  createInitialFlowStores,
  executeManualCompositionAttempt,
  finalizeTemporalWorkflowAttempt,
  getAutoRetryDelayMs,
  getEmailTtlRemainingMs,
  randomFlowKey,
  shouldAutoRetry,
} from '../logic/paymentFlowLogic';

type Totals = {
  processedAmount: number;
  gatewayCharges: number;
  emailsSent: number;
  duplicateNoops: number;
};

type MetricDeltas = Pick<Totals, 'processedAmount' | 'gatewayCharges' | 'emailsSent'>;

const initialTotals = (): Totals => ({
  processedAmount: 0,
  gatewayCharges: 0,
  emailsSent: 0,
  duplicateNoops: 0,
});

const initialMetricDeltas = (): MetricDeltas => ({
  processedAmount: 0,
  gatewayCharges: 0,
  emailsSent: 0,
});

export function usePaymentFlowSimulator() {
  const [amount, setAmount] = useState(100);
  const [flowKey, setFlowKey] = useState(randomFlowKey());
  const [mode, setMode] = useState<FlowMode>('manual-composition');
  const [retryMode, setRetryMode] = useState<RetryMode>('manual');
  const [emailDedupPolicy, setEmailDedupPolicy] = useState<EmailDedupPolicy>('ttl');
  const [failOnce, setFailOnce] = useState<FailOnceFlags>(createInitialFailOnceFlags());
  const [stores, setStores] = useState<FlowStores>(createInitialFlowStores());
  const [attempts, setAttempts] = useState<FlowAttemptRecord[]>([]);
  const [totals, setTotals] = useState<Totals>(initialTotals());
  const [metricDeltas, setMetricDeltas] = useState<MetricDeltas>(initialMetricDeltas());
  const [graphPulseKey, setGraphPulseKey] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);
  const [autoRetryScheduled, setAutoRetryScheduled] = useState(false);

  const attemptCounterRef = useRef(1);
  const modeRef = useRef<FlowMode>(mode);
  const retryModeRef = useRef<RetryMode>(retryMode);
  const storesRef = useRef<FlowStores>(stores);
  const failOnceRef = useRef<FailOnceFlags>(failOnce);
  const emailDedupPolicyRef = useRef<EmailDedupPolicy>(emailDedupPolicy);
  const flowKeyRef = useRef(flowKey);
  const amountRef = useRef(amount);
  const isProcessingRef = useRef(isProcessing);

  modeRef.current = mode;
  retryModeRef.current = retryMode;
  storesRef.current = stores;
  failOnceRef.current = failOnce;
  emailDedupPolicyRef.current = emailDedupPolicy;
  flowKeyRef.current = flowKey;
  amountRef.current = amount;
  isProcessingRef.current = isProcessing;

  const { registerTimeout, clearTimeouts } = useManagedTimeouts();

  const ttlRemainingMs =
    mode === 'manual-composition' && emailDedupPolicy === 'ttl'
      ? (getEmailTtlRemainingMs(stores, flowKey, Date.now()) ?? 0)
      : 0;

  useTickInterval(
    mode === 'manual-composition' && emailDedupPolicy === 'ttl' && ttlRemainingMs > 0,
    200,
  );

  const applyAttempt = useCallback((record: FlowAttemptRecord, metrics: Totals) => {
    setAttempts((prev) => [record, ...prev]);
    setTotals((prev) => ({
      processedAmount: prev.processedAmount + metrics.processedAmount,
      gatewayCharges: prev.gatewayCharges + metrics.gatewayCharges,
      emailsSent: prev.emailsSent + metrics.emailsSent,
      duplicateNoops: prev.duplicateNoops + metrics.duplicateNoops,
    }));
    setMetricDeltas({
      processedAmount: metrics.processedAmount,
      gatewayCharges: metrics.gatewayCharges,
      emailsSent: metrics.emailsSent,
    });
    setGraphPulseKey((previous) => previous + 1);
  }, []);

  const resetSimulation = useCallback(() => {
    clearTimeouts();
    setStores(createInitialFlowStores());
    setAttempts([]);
    setTotals(initialTotals());
    setMetricDeltas(initialMetricDeltas());
    setGraphPulseKey(0);
    setFailOnce(createInitialFailOnceFlags());
    setAutoRetryScheduled(false);
    setIsProcessing(false);
    attemptCounterRef.current = 1;
  }, [clearTimeouts]);

  const runAttempt = useRef<
    ((trigger: Exclude<AttemptTrigger, 'joined'>, chainAttempt: number) => void) | null
  >(null);

  runAttempt.current = (trigger, chainAttempt) => {
    const currentMode = modeRef.current;
    const currentFlowKey = flowKeyRef.current.trim();
    const currentAmount = amountRef.current;

    if (!currentFlowKey) return;

    if (currentMode === 'manual-composition' && isProcessingRef.current) {
      return;
    }

    const attempt = attemptCounterRef.current;
    attemptCounterRef.current += 1;

    if (currentMode === 'temporal') {
      const now = Date.now();
      const begin = beginTemporalWorkflow({
        stores: storesRef.current,
        flowKey: currentFlowKey,
        attempt,
        amount: currentAmount,
        now,
      });

      storesRef.current = begin.stores;
      setStores(begin.stores);

      if (begin.joined) {
        applyAttempt(begin.record, {
          processedAmount: 0,
          gatewayCharges: 0,
          emailsSent: 0,
          duplicateNoops: 1,
        });
        return;
      }

      setIsProcessing(true);

      registerTimeout(() => {
        const result = finalizeTemporalWorkflowAttempt({
          stores: storesRef.current,
          failOnce: failOnceRef.current,
          emailDedupPolicy: emailDedupPolicyRef.current,
          flowKey: currentFlowKey,
          amount: currentAmount,
          attempt,
          trigger,
          now: Date.now(),
        });

        storesRef.current = result.stores;
        failOnceRef.current = result.failOnce;
        setStores(result.stores);
        setFailOnce(result.failOnce);
        applyAttempt(result.record, result.metrics);
        setIsProcessing(false);
      }, PROCESSING_MS);

      return;
    }

    setIsProcessing(true);

    registerTimeout(() => {
      const result = executeManualCompositionAttempt({
        stores: storesRef.current,
        failOnce: failOnceRef.current,
        emailDedupPolicy: emailDedupPolicyRef.current,
        flowKey: currentFlowKey,
        amount: currentAmount,
        attempt,
        trigger,
        now: Date.now(),
      });

      storesRef.current = result.stores;
      failOnceRef.current = result.failOnce;
      setStores(result.stores);
      setFailOnce(result.failOnce);
      applyAttempt(result.record, result.metrics);
      setIsProcessing(false);

      if (
        !shouldAutoRetry({
          retryMode: retryModeRef.current,
          mode: currentMode,
          record: result.record,
        })
      ) {
        setAutoRetryScheduled(false);
        return;
      }

      const delayMs = getAutoRetryDelayMs(chainAttempt);
      if (delayMs === null || chainAttempt >= AUTO_RETRY_MAX_ATTEMPTS) {
        setAutoRetryScheduled(false);
        return;
      }

      setAutoRetryScheduled(true);
      registerTimeout(() => {
        setAutoRetryScheduled(false);
        runAttempt.current?.('auto-retry', chainAttempt + 1);
      }, delayMs);
    }, PROCESSING_MS);
  };

  const startFlow = useCallback(() => runAttempt.current?.('start', 1), []);

  const retryFlow = useCallback(() => runAttempt.current?.('manual-retry', 1), []);

  const toggleFailOnce = useCallback((step: StepId) => {
    setFailOnce((prev) => ({
      ...prev,
      [step]: !prev[step],
    }));
  }, []);

  const setNumericAmount = useCallback((value: number) => {
    setAmount(value || 1);
  }, []);

  const changeMode = useCallback(
    (nextMode: FlowMode) => {
      if (nextMode === modeRef.current) return;
      setMode(nextMode);
      resetSimulation();
    },
    [resetSimulation],
  );

  const changeRetryMode = useCallback((next: RetryMode) => {
    setRetryMode(next);
  }, []);

  const changeEmailDedupPolicy = useCallback(
    (nextPolicy: EmailDedupPolicy) => {
      if (nextPolicy === emailDedupPolicyRef.current) return;
      setEmailDedupPolicy(nextPolicy);
      resetSimulation();
    },
    [resetSimulation],
  );

  const latestAttempt = attempts[0];
  const canRetryManual =
    mode === 'manual-composition' &&
    retryMode === 'manual' &&
    !isProcessing &&
    latestAttempt?.result === 'failed';

  const statusParts = [`Attempts: ${attempts.length}`];
  if (mode === 'manual-composition') {
    if (emailDedupPolicy === 'ttl') {
      const ttlSeconds = Math.ceil(ttlRemainingMs / 1000);
      statusParts.push(`TTL: ${ttlSeconds > 0 ? `${ttlSeconds}s remaining` : 'expired'}`);
    } else {
      statusParts.push('Email dedup: permanent');
    }
  }
  if (autoRetryScheduled) {
    statusParts.push('Auto retry scheduled');
  }
  const graphStatusLabel = statusParts.join(' · ');

  return {
    amount,
    flowKey,
    mode,
    retryMode,
    emailDedupPolicy,
    failOnce,
    attempts,
    totals,
    metricDeltas,
    graphPulseKey,
    graphStatusLabel,
    isProcessing,
    autoRetryScheduled,
    ttlRemainingMs,
    setNumericAmount,
    setFlowKey,
    setRandomFlowKey: () => setFlowKey(randomFlowKey()),
    changeMode,
    changeRetryMode,
    changeEmailDedupPolicy,
    toggleFailOnce,
    startFlow,
    retryFlow,
    resetSimulation,
    canRetryManual,
  };
}
