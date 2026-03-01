import {
  type FlowAttemptRecord,
  type StepStatus,
  usePaymentFlowSimulator,
} from './hooks/usePaymentFlowSimulator';

const statusColor = (status: StepStatus) => {
  if (status === 'processed') return 'var(--status-ok, #0f766e)';
  if (status === 'duplicate' || status === 'joined') return 'var(--status-info, #334155)';
  if (status === 'skipped') return 'var(--muted)';
  return 'var(--status-err, #b91c1c)';
};

const stepCell = (status: StepStatus) => (
  <span style={{ color: statusColor(status), fontWeight: 500 }}>{status}</span>
);

const triggerLabel = (record: FlowAttemptRecord) =>
  record.trigger === 'joined' ? 'joined' : record.trigger;

export default function PaymentFlowSimulator() {
  const {
    amount,
    flowKey,
    mode,
    retryMode,
    emailDedupPolicy,
    failOnce,
    attempts,
    totals,
    isProcessing,
    autoRetryScheduled,
    ttlRemainingMs,
    setNumericAmount,
    setFlowKey,
    setRandomFlowKey,
    changeMode,
    changeRetryMode,
    changeEmailDedupPolicy,
    toggleFailOnce,
    startFlow,
    retryFlow,
    resetSimulation,
    canRetryManual,
  } = usePaymentFlowSimulator();

  const ttlSeconds = Math.ceil(ttlRemainingMs / 1000);

  return (
    <section
      style={{
        border: '1px solid var(--border)',
        borderRadius: 16,
        padding: 16,
        background: 'var(--paper)',
      }}
    >
      <h3 style={{ marginTop: 0 }}>Payment Flow Idempotency Simulator</h3>
      <p style={{ marginTop: 0, color: 'var(--muted)' }}>
        Simulates a 3-step flow (DB insert → gateway charge → confirmation email) to show manual
        idempotency composition versus Temporal workflow-level deduplication.
      </p>

      <fieldset
        style={{
          border: '1px solid var(--border)',
          borderRadius: 8,
          padding: '8px 12px',
          marginBottom: 12,
        }}
      >
        <legend style={{ fontSize: '0.85rem', color: 'var(--muted)', fontWeight: 500 }}>
          Mode
        </legend>
        <label style={{ marginRight: 16, cursor: 'pointer' }}>
          <input
            type="radio"
            name="flow-mode"
            checked={mode === 'manual-composition'}
            onChange={() => {
              changeMode('manual-composition');
            }}
          />{' '}
          Manual Composition
        </label>
        <label style={{ cursor: 'pointer' }}>
          <input
            type="radio"
            name="flow-mode"
            checked={mode === 'temporal'}
            onChange={() => {
              changeMode('temporal');
            }}
          />{' '}
          Temporal
        </label>
      </fieldset>

      <fieldset
        style={{
          border: '1px solid var(--border)',
          borderRadius: 8,
          padding: '8px 12px',
          marginBottom: 12,
        }}
      >
        <legend style={{ fontSize: '0.85rem', color: 'var(--muted)', fontWeight: 500 }}>
          Retry mode
        </legend>
        <label style={{ marginRight: 16, cursor: mode === 'temporal' ? 'not-allowed' : 'pointer' }}>
          <input
            type="radio"
            name="retry-mode"
            checked={retryMode === 'manual'}
            onChange={() => {
              changeRetryMode('manual');
            }}
            disabled={mode === 'temporal'}
          />{' '}
          Manual
        </label>
        <label style={{ cursor: mode === 'temporal' ? 'not-allowed' : 'pointer' }}>
          <input
            type="radio"
            name="retry-mode"
            checked={retryMode === 'auto'}
            onChange={() => {
              changeRetryMode('auto');
            }}
            disabled={mode === 'temporal'}
          />{' '}
          Auto (max 5, exponential backoff)
        </label>
        {mode === 'temporal' && (
          <p style={{ margin: '8px 0 0', color: 'var(--muted)', fontSize: '0.85rem' }}>
            Temporal retries are platform-managed.
          </p>
        )}
      </fieldset>

      <fieldset
        style={{
          border: '1px solid var(--border)',
          borderRadius: 8,
          padding: '8px 12px',
          marginBottom: 12,
        }}
      >
        <legend style={{ fontSize: '0.85rem', color: 'var(--muted)', fontWeight: 500 }}>
          Email dedup
        </legend>
        <label style={{ marginRight: 16, cursor: 'pointer' }}>
          <input
            type="radio"
            name="email-dedup-policy"
            checked={emailDedupPolicy === 'ttl'}
            onChange={() => {
              changeEmailDedupPolicy('ttl');
            }}
          />{' '}
          TTL (8s)
        </label>
        <label style={{ cursor: 'pointer' }}>
          <input
            type="radio"
            name="email-dedup-policy"
            checked={emailDedupPolicy === 'permanent'}
            onChange={() => {
              changeEmailDedupPolicy('permanent');
            }}
          />{' '}
          Permanent
        </label>
      </fieldset>

      <div
        style={{
          display: 'grid',
          gap: 12,
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          marginBottom: 12,
        }}
      >
        <label>
          Payment amount
          <input
            type="number"
            min={1}
            value={amount}
            onChange={(event) => setNumericAmount(Number(event.target.value))}
            style={{
              width: '100%',
              background: 'var(--bg)',
              color: 'var(--ink)',
              border: '1px solid var(--border)',
              borderRadius: 6,
              padding: '4px 8px',
            }}
          />
        </label>
        <label>
          Flow key
          <input
            type="text"
            value={flowKey}
            onChange={(event) => setFlowKey(event.target.value.trim())}
            style={{
              width: '100%',
              background: 'var(--bg)',
              color: 'var(--ink)',
              border: '1px solid var(--border)',
              borderRadius: 6,
              padding: '4px 8px',
            }}
          />
        </label>
      </div>

      <fieldset
        style={{
          border: '1px solid var(--border)',
          borderRadius: 8,
          padding: '8px 12px',
          marginBottom: 12,
        }}
      >
        <legend style={{ fontSize: '0.85rem', color: 'var(--muted)', fontWeight: 500 }}>
          Fail once
        </legend>
        <label style={{ marginRight: 16, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={failOnce.db}
            onChange={() => {
              toggleFailOnce('db');
            }}
          />{' '}
          DB
        </label>
        <label style={{ marginRight: 16, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={failOnce.gateway}
            onChange={() => {
              toggleFailOnce('gateway');
            }}
          />{' '}
          Gateway
        </label>
        <label style={{ cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={failOnce.email}
            onChange={() => {
              toggleFailOnce('email');
            }}
          />{' '}
          Email
        </label>
      </fieldset>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        <button
          type="button"
          onClick={startFlow}
          disabled={mode === 'manual-composition' && isProcessing}
        >
          Start flow
        </button>
        <button type="button" onClick={retryFlow} disabled={!canRetryManual}>
          Retry attempt
        </button>
        <button type="button" onClick={setRandomFlowKey}>
          New key
        </button>
        <button type="button" onClick={resetSimulation}>
          Reset
        </button>
      </div>

      <div
        style={{
          display: 'grid',
          gap: 8,
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
        }}
      >
        <p style={{ margin: 0 }}>
          <strong>Total processed amount:</strong> ${totals.processedAmount}
        </p>
        <p style={{ margin: 0 }}>
          <strong>Gateway charges:</strong> {totals.gatewayCharges}
        </p>
        <p style={{ margin: 0 }}>
          <strong>Emails sent:</strong> {totals.emailsSent}
        </p>
        <p style={{ margin: 0 }}>
          <strong>Duplicate/no-op count:</strong> {totals.duplicateNoops}
        </p>
        <p style={{ margin: 0 }}>
          <strong>Attempts:</strong> {attempts.length}
        </p>
        {mode === 'manual-composition' && emailDedupPolicy === 'ttl' && (
          <p style={{ margin: 0 }}>
            <strong>Email TTL:</strong> {ttlSeconds > 0 ? `${ttlSeconds}s remaining` : 'expired'}
          </p>
        )}
        {mode === 'manual-composition' && emailDedupPolicy === 'permanent' && (
          <p style={{ margin: 0 }}>
            <strong>Email dedup:</strong> permanent
          </p>
        )}
      </div>

      {autoRetryScheduled && mode === 'manual-composition' && retryMode === 'auto' && (
        <p style={{ color: 'var(--muted)', fontSize: '0.85rem', marginBottom: 0 }}>
          Auto retry scheduled...
        </p>
      )}

      <div
        style={{
          marginTop: 12,
          maxHeight: 300,
          overflow: 'auto',
          borderTop: '1px solid var(--border)',
          paddingTop: 8,
        }}
      >
        {attempts.length === 0 ? (
          <p style={{ color: 'var(--muted)' }}>No flow attempts yet.</p>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
            <thead>
              <tr>
                <th align="left">Attempt</th>
                <th align="left">Trigger</th>
                <th align="left">DB</th>
                <th align="left">Gateway</th>
                <th align="left">Email</th>
                <th align="left">Result</th>
              </tr>
            </thead>
            <tbody>
              {attempts.map((record, index) => (
                <tr
                  key={`${record.flowKey}-${record.attempt}-${record.timestamp}`}
                  style={{
                    animation: index === 0 ? 'fadeIn 0.3s ease-out' : undefined,
                  }}
                >
                  <td>{record.attempt}</td>
                  <td>{triggerLabel(record)}</td>
                  <td>{stepCell(record.steps.db)}</td>
                  <td>{stepCell(record.steps.gateway)}</td>
                  <td>{stepCell(record.steps.email)}</td>
                  <td
                    style={{
                      color: statusColor(
                        record.result === 'joined'
                          ? 'joined'
                          : record.result === 'failed'
                            ? 'failed'
                            : 'processed',
                      ),
                      fontWeight: 600,
                    }}
                  >
                    {record.result}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <style>{`
        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(-4px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </section>
  );
}
