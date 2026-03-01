import type { FlowMode } from './hooks/usePaymentFlowSimulator';

type MetricTotals = {
  processedAmount: number;
  gatewayCharges: number;
  emailsSent: number;
};

type MetricDeltas = {
  processedAmount: number;
  gatewayCharges: number;
  emailsSent: number;
};

type Props = {
  totals: MetricTotals;
  metricDeltas: MetricDeltas;
  graphPulseKey: number;
  graphStatusLabel: string;
  mode: FlowMode;
};

type NodeKey = keyof MetricTotals;

type NodeDefinition = {
  key: NodeKey;
  label: string;
  x: number;
  y: number;
  formatValue: (value: number) => string;
};

const nodes: NodeDefinition[] = [
  {
    key: 'processedAmount',
    label: 'Processed Amount',
    x: 150,
    y: 92,
    formatValue: (value) => `$${value}`,
  },
  {
    key: 'gatewayCharges',
    label: 'Gateway Charges',
    x: 450,
    y: 92,
    formatValue: (value) => `${value}`,
  },
  {
    key: 'emailsSent',
    label: 'Emails Sent',
    x: 750,
    y: 92,
    formatValue: (value) => `${value}`,
  },
];

const deltaLabel = (key: NodeKey, value: number) => {
  if (value <= 0) return '';
  if (key === 'processedAmount') return `+$${value}`;
  return `+${value}`;
};

export default function PaymentFlowMetricGraph({
  totals,
  metricDeltas,
  graphPulseKey,
  graphStatusLabel,
  mode,
}: Props) {
  const modeLabel = mode === 'temporal' ? 'Temporal mode' : 'Manual composition mode';
  const ariaLabel = `${modeLabel}. Processed amount ${totals.processedAmount} dollars, gateway charges ${totals.gatewayCharges}, emails sent ${totals.emailsSent}. ${graphStatusLabel}.`;

  return (
    <div
      role="img"
      aria-label={ariaLabel}
      style={{
        marginBottom: 12,
        border: '1px solid var(--border)',
        borderRadius: 12,
        background: 'var(--bg)',
        padding: 8,
      }}
      data-testid="payment-flow-metric-graph"
    >
      <svg viewBox="0 0 900 220" width="100%" preserveAspectRatio="xMidYMid meet">
        <title>Payment flow metrics graph</title>
        <defs>
          <marker
            id="graph-arrow"
            markerWidth="10"
            markerHeight="10"
            refX="8"
            refY="3"
            orient="auto"
            markerUnits="strokeWidth"
          >
            <path d="M0,0 L0,6 L9,3 z" fill="var(--muted)" />
          </marker>
        </defs>

        <text x="20" y="22" fill="var(--muted)" fontSize="14" fontWeight="600">
          Metric Graph
        </text>
        <text x="880" y="22" fill="var(--muted)" fontSize="13" textAnchor="end">
          {modeLabel}
        </text>

        <line
          x1="220"
          y1="92"
          x2="380"
          y2="92"
          stroke="var(--muted)"
          strokeWidth="2"
          markerEnd="url(#graph-arrow)"
        />
        <line
          x1="520"
          y1="92"
          x2="680"
          y2="92"
          stroke="var(--muted)"
          strokeWidth="2"
          markerEnd="url(#graph-arrow)"
        />

        {nodes.map((node) => {
          const value = totals[node.key];
          const delta = metricDeltas[node.key];
          const shouldPulse = delta > 0;
          const label = deltaLabel(node.key, delta);

          return (
            <g key={`${node.key}-${shouldPulse ? graphPulseKey : 'stable'}`}>
              <circle
                cx={node.x}
                cy={node.y}
                r="64"
                fill="var(--paper)"
                stroke="var(--border)"
                strokeWidth="2"
                className={shouldPulse ? 'metric-node-pulse' : undefined}
              />
              <text
                x={node.x}
                y={node.y - 14}
                textAnchor="middle"
                fill="var(--muted)"
                fontSize="13"
                fontWeight="600"
              >
                {node.label}
              </text>
              <text
                x={node.x}
                y={node.y + 12}
                textAnchor="middle"
                fill="var(--ink)"
                fontSize="22"
                fontWeight="700"
                data-testid={`graph-value-${node.key}`}
              >
                {node.formatValue(value)}
              </text>
              {label && (
                <text
                  x={node.x}
                  y={node.y + 36}
                  textAnchor="middle"
                  fill="var(--status-ok, #0f766e)"
                  fontSize="12"
                  fontWeight="600"
                >
                  {label}
                </text>
              )}
            </g>
          );
        })}

        <text
          x="450"
          y="198"
          textAnchor="middle"
          fill="var(--muted)"
          fontSize="13"
          data-testid="graph-status-label"
        >
          {graphStatusLabel}
        </text>
      </svg>

      <style>{`
        .metric-node-pulse {
          animation: metricNodePulse 0.45s ease-out;
        }

        @keyframes metricNodePulse {
          0% { stroke: var(--status-ok, #0f766e); stroke-width: 4; }
          100% { stroke: var(--border); stroke-width: 2; }
        }
      `}</style>
    </div>
  );
}
