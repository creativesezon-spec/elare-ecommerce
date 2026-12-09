import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Package } from 'lucide-react';
import { orderService } from '../../services/orderService';
import { formatCurrency, formatDate } from '../../utils/formatters';
import BackButton from '../../components/common/BackButton';

export default function MyOrders() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    orderService
      .getMyOrders()
      .then((res) => setOrders(res.orders || []))
      .catch(() => setOrders([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <section className="section section-blush">
      <div className="container">
        <BackButton fallbackTo="/account" fallbackLabel="Back to My Account" />
        <div style={{ marginBottom: 28 }}>
          <span className="section-eyebrow">Customer Orders</span>
          <h1 className="section-title">My Orders</h1>
        </div>

        {loading ? (
          <div
            className="skeleton-shimmer"
            style={{ height: 220, borderRadius: 'var(--radius-md)' }}
          />
        ) : orders.length === 0 ? (
          <div
            className="surface-card"
            style={{ textAlign: 'center', padding: '56px 24px' }}
          >
            <Package
              size={36}
              color="var(--color-dusty-rose)"
              style={{ marginInline: 'auto', marginBottom: 12 }}
            />
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.8rem' }}>
              No Orders Yet
            </h2>
            <p style={{ color: 'var(--color-muted-text)', marginBottom: 20 }}>
              Once you place an order, you can track its progress and review
              receipts here.
            </p>
            <Link to="/shop" className="btn btn-primary">
              Start Shopping
            </Link>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 18 }}>
            {orders.map((order) => (
              <article key={order.id} className="surface-card">
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 12,
                    paddingBottom: 14,
                    borderBottom: '1px solid var(--color-subtle-border)',
                    marginBottom: 14,
                  }}
                >
                  <div>
                    <strong style={{ color: 'var(--color-deep-rose)', fontSize: '1.05rem' }}>
                      {order.orderNumber}
                    </strong>
                    <div
                      style={{
                        fontSize: '0.84rem',
                        color: 'var(--color-muted-text)',
                      }}
                    >
                      Placed {formatDate(order.createdAt)} &bull; Tracking:{' '}
                      {order.trackingReference || 'Pending'}
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                    <span className="badge-tag">{order.fulfillmentStatus}</span>
                    <span className="badge-tag">{order.paymentStatus}</span>
                    <strong style={{ fontSize: '1.15rem', marginLeft: 8 }}>
                      {formatCurrency(order.totalAmount)}
                    </strong>
                  </div>
                </div>

                <div style={{ display: 'grid', gap: 10, marginBottom: 16 }}>
                  {order.items.map((item) => (
                    <div
                      key={item.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        fontSize: '0.9rem',
                      }}
                    >
                      <img
                        src={item.productImage}
                        alt={item.productName}
                        style={{
                          width: 52,
                          height: 52,
                          borderRadius: 10,
                          objectFit: 'cover',
                        }}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ overflowWrap: 'break-word' }}>
                          {item.productName} &times; {item.quantity}
                        </div>
                        {item.selectedVariant && (
                          <div style={{ fontSize: '0.78rem', color: 'var(--color-muted-text)' }}>
                            {item.selectedVariant}
                          </div>
                        )}
                      </div>
                      <strong style={{ flexShrink: 0 }}>
                        {formatCurrency(item.unitPrice * item.quantity)}
                      </strong>
                    </div>
                  ))}
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                  <Link
                    to={`/orders/${order.orderNumber}`}
                    className="btn btn-secondary btn-sm"
                  >
                    View Details &amp; Track
                    <ArrowRight size={15} />
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
