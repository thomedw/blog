import {
  type RequestEvent,
  type Status,
  useIdempotencySimulator,
} from './hooks/useIdempotencySimulator';

export default function IdempotencyDemo() {
  const {
    amount,
    idempotencyKey,
    events,
    strategy,
    processedTotal,
    setNumericAmount,
    setIdempotencyKey,
    changeStrategy,
    simulateRequest,
    setRandomKey,
    reset,
  } = useIdempotencySimulator();

  const statusColor = (status: Status) =>
    status === 'processed'
      ? 'var(--status-ok, #0f766e)'
      : status === 'processing'
        ? 'var(--status-info, #334155)'
        : status === 'locked'
          ? 'var(--status-warn, #b45309)'
          : 'var(--status-err, #b91c1c)';

  const statusLabel = (event: RequestEvent) => {
    if (event.status === 'processing') return 'processing...';
    if (event.status === 'locked') return 'locked';
    if (event.status === 'duplicate') return 'duplicate';
    if (strategy === 'redis' && event.expiresAt) {
      const remaining = Math.max(0, Math.ceil((event.expiresAt - Date.now()) / 1000));
      if (remaining > 0) return `processed (${remaining}s)`;
      return 'processed (expired)';
    }
    return 'processed';
  };

  return (
    <section
      style={{
        border: '1px solid var(--border)',
        borderRadius: 16,
        padding: 16,
        background: 'var(--paper)',
      }}
    >
      <h3 style={{ marginTop: 0 }}>Interactive Idempotency Simulator</h3>

      <fieldset
        style={{
          border: '1px solid var(--border)',
          borderRadius: 8,
          padding: '8px 12px',
          marginBottom: 12,
        }}
      >
        <legend style={{ fontSize: '0.85rem', color: 'var(--muted)', fontWeight: 500 }}>
          Strategy
        </legend>
        <label style={{ marginRight: 16, cursor: 'pointer' }}>
          <input
            type="radio"
            name="strategy"
            checked={strategy === 'db'}
            onChange={() => {
              changeStrategy('db');
            }}
          />{' '}
          Database PK (no TTL)
        </label>
        <label style={{ cursor: 'pointer' }}>
          <input
            type="radio"
            name="strategy"
            checked={strategy === 'redis'}
            onChange={() => {
              changeStrategy('redis');
            }}
          />{' '}
          Redis lock + key (8s TTL)
        </label>
      </fieldset>

      <div
        style={{
          display: 'grid',
          gap: 12,
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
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
          Idempotency key
          <input
            type="text"
            value={idempotencyKey}
            onChange={(event) => setIdempotencyKey(event.target.value.trim())}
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

      <div className="sim-actions sim-actions--top">
        <button type="button" onClick={simulateRequest} className="sim-btn sim-btn--primary">
          Send request
        </button>
        <button type="button" onClick={setRandomKey} className="sim-btn sim-btn--secondary">
          New key
        </button>
        <button type="button" onClick={reset} className="sim-btn sim-btn--secondary">
          Reset
        </button>
      </div>

      <p>
        <strong>Total processed:</strong> ${processedTotal}
        {strategy === 'redis' && (
          <span style={{ color: 'var(--muted)', fontSize: '0.85rem', marginLeft: 8 }}>
            (watch for TTL expiry causing re-processing)
          </span>
        )}
      </p>

      <div
        style={{
          maxHeight: 260,
          overflow: 'auto',
          borderTop: '1px solid var(--border)',
          paddingTop: 8,
        }}
      >
        {events.length === 0 ? (
          <p style={{ color: 'var(--muted)' }}>No requests yet.</p>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
            <thead>
              <tr>
                <th align="left">#</th>
                <th align="left">Key</th>
                <th align="left">Amount</th>
                <th align="left">Result</th>
              </tr>
            </thead>
            <tbody>
              {events.map((event, index) => (
                <tr
                  key={event.id}
                  style={{
                    animation: index === 0 ? 'fadeIn 0.3s ease-out' : undefined,
                  }}
                >
                  <td>{event.id}</td>
                  <td>
                    <code>{event.key}</code>
                  </td>
                  <td>${event.amount}</td>
                  <td style={{ color: statusColor(event.status), fontWeight: 500 }}>
                    {statusLabel(event)}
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
