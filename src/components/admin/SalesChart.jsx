import { formatCurrency } from '../../utils/formatters';

export default function SalesChart({ data = [], emptyText = 'No sales activity recorded in this period yet.' }) {
  if (!data || data.length === 0) {
    return (
      <div
        style={{
          padding: '44px 18px',
          textAlign: 'center',
          background: '#fff9fb',
          borderRadius: 'var(--radius-sm)',
          border: '1px dashed var(--color-card-border)',
          color: 'var(--color-muted-text)',
          fontSize: '0.88rem',
        }}
      >
        {emptyText}
      </div>
    );
  }

  const maxSales = Math.max(...data.map((d) => Number(d.sales || 0)), 1);

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${Math.min(data.length, 14)}, minmax(22px, 1fr))`,
          alignItems: 'end',
          gap: 8,
          height: 185,
          padding: '16px 12px 10px',
          background: '#fff9fb',
          borderRadius: 'var(--radius-sm)',
          border: '1px solid var(--color-subtle-border)',
        }}
      >
        {data.slice(-14).map((point) => {
          const val = Number(point.sales || 0);
          const pct = Math.max(8, Math.round((val / maxSales) * 100));
          return (
            <div
              key={point.label}
              title={`${point.label}: ${formatCurrency(val)} (${point.orders} orders)`}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'flex-end',
                height: '100%',
                gap: 6,
              }}
            >
              <span style={{ fontSize: '0.68rem', fontWeight: 600, color: 'var(--color-deep-rose)' }}>
                {formatCurrency(val)}
              </span>
              <div
                style={{
                  width: '100%',
                  maxWidth: 34,
                  height: `${pct}%`,
                  borderRadius: '8px 8px 3px 3px',
                  background: 'linear-gradient(180deg, var(--color-deep-rose), var(--color-rose-pink))',
                  transition: 'height 300ms ease',
                }}
              />
              <span
                style={{
                  fontSize: '0.66rem',
                  color: 'var(--color-muted-text)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  maxWidth: '100%',
                }}
              >
                {point.label.slice(-5)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
