import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search, Truck } from 'lucide-react';
import { orderService } from '../../services/orderService';
import { formatCurrency, formatDate } from '../../utils/formatters';
import BackButton from '../../components/common/BackButton';

export default function OrderTracking() {
  const [orders, setOrders] = useState([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    orderService
      .getMyOrders()
      .then((res) => setOrders(res.orders || []))
      .catch(() => setOrders([]))
      .finally(() => setLoading(false));
  }, []);

  const handleLookup = (e) => {
    e.preventDefault();
    const cleaned = query.trim();
    if (!cleaned) return;
    navigate(`/orders/${encodeURIComponent(cleaned)}`);
  };

  return (
    <section className="section section-blush">
      <div className="container">
        <BackButton fallbackTo="/orders" fallbackLabel="Back to My Orders" />
        <span className="section-eyebrow">Live Order Status</span>
        <h1 className="section-title" style={{ marginBottom: 12 }}>
          Order Tracking
        </h1>
        <p className="section-subtitle" style={{ marginBottom: 28 }}>
          Enter your Elaré order number or select an active order below to view
          fulfillment and delivery progress.
        </p>

        <form
          onSubmit={handleLookup}
          className="surface-card"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 12,
            marginBottom: 28,
            maxWidth: 640,
          }}
        >
          <input
            className="form-input"
            style={{ flex: 1, minWidth: 220 }}
            placeholder="Enter order number (e.g. ELR-...)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button type="submit" className="btn btn-primary">
            <Search size={16} /> Track Order
          </button>
        </form>

        {loading ? (
          <div
            className="skeleton-shimmer"
            style={{ height: 180, borderRadius: 'var(--radius-md)' }}
          />
        ) : orders.length === 0 ? (
          <div className="surface-card" style={{ textAlign: 'center', padding: 36 }}>
            <p style={{ margin: 0, color: 'var(--color-muted-text)' }}>
              You have no active orders to track yet.
            </p>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 16 }}>
            {orders.map((order) => (
              <div
                key={order.id}
                className="surface-card"
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 14,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                  <Truck size={22} color="var(--color-deep-rose)" />
                  <div>
                    <strong>{order.orderNumber}</strong>
                    <div style={{ fontSize: '0.84rem', color: 'var(--color-muted-text)' }}>
                      {order.fulfillmentStatus} &bull; Ref: {order.trackingReference}{' '}
                      &bull; {formatDate(order.createdAt)}
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                  <strong>{formatCurrency(order.totalAmount)}</strong>
                  <Link
                    to={`/orders/${order.orderNumber}`}
                    className="btn btn-secondary btn-sm"
                  >
                    View Timeline
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
