import { useMemo, useState } from 'react';

type RequestEvent = {
  id: number;
  key: string;
  amount: number;
  status: 'processed' | 'duplicate';
};

const randomKey = () => Math.random().toString(36).slice(2, 8);

export default function IdempotencyDemo() {
  const [requestCount, setRequestCount] = useState(0);
  const [amount, setAmount] = useState(100);
  const [idempotencyKey, setIdempotencyKey] = useState(randomKey());
  const [seenKeys, setSeenKeys] = useState<Record<string, true>>({});
  const [events, setEvents] = useState<RequestEvent[]>([]);

  const processedTotal = useMemo(
    () => events.filter((event) => event.status === 'processed').reduce((sum, event) => sum + event.amount, 0),
    [events]
  );

  const simulateRequest = () => {
    const duplicate = Boolean(seenKeys[idempotencyKey]);
    const status: RequestEvent['status'] = duplicate ? 'duplicate' : 'processed';

    if (!duplicate) {
      setSeenKeys((current) => ({ ...current, [idempotencyKey]: true }));
    }

    setRequestCount((count) => count + 1);
    setEvents((current) => [
      {
        id: requestCount + 1,
        key: idempotencyKey,
        amount,
        status
      },
      ...current
    ]);
  };

  const reset = () => {
    setRequestCount(0);
    setSeenKeys({});
    setEvents([]);
    setIdempotencyKey(randomKey());
  };

  return (
    <section style={{ border: '1px solid var(--border)', borderRadius: 16, padding: 16, background: 'white' }}>
      <h3 style={{ marginTop: 0 }}>Interactive Idempotency Demo</h3>
      <p style={{ marginTop: 0 }}>Send repeated payment requests and watch duplicates get ignored by idempotency key.</p>

      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
        <label>
          Payment amount
          <input
            type="number"
            min={1}
            value={amount}
            onChange={(event) => setAmount(Number(event.target.value) || 1)}
            style={{ width: '100%' }}
          />
        </label>

        <label>
          Idempotency key
          <input
            type="text"
            value={idempotencyKey}
            onChange={(event) => setIdempotencyKey(event.target.value.trim())}
            style={{ width: '100%' }}
          />
        </label>
      </div>

      <div style={{ marginTop: 12, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button onClick={simulateRequest}>Send request</button>
        <button onClick={() => setIdempotencyKey(randomKey())}>Generate new key</button>
        <button onClick={reset}>Reset</button>
      </div>

      <p>
        <strong>Total actually processed:</strong> ${processedTotal}
      </p>

      <div style={{ maxHeight: 220, overflow: 'auto', borderTop: '1px solid var(--border)', paddingTop: 8 }}>
        {events.length === 0 ? (
          <p style={{ color: 'var(--muted)' }}>No requests yet.</p>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th align="left">#</th>
                <th align="left">Key</th>
                <th align="left">Amount</th>
                <th align="left">Result</th>
              </tr>
            </thead>
            <tbody>
              {events.map((event) => (
                <tr key={event.id}>
                  <td>{event.id}</td>
                  <td>
                    <code>{event.key}</code>
                  </td>
                  <td>${event.amount}</td>
                  <td style={{ color: event.status === 'processed' ? '#0f766e' : '#b91c1c' }}>{event.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
