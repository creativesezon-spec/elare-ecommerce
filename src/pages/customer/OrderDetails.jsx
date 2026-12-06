import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CheckCircle2, Truck } from 'lucide-react';
import { orderService } from '../../services/orderService';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { formatCurrency, formatDate } from '../../utils/formatters';
import BackButton from '../../components/common/BackButton';

export default function OrderDetails() {
  const { orderNumber } = useParams();
  const { refreshNotifications } = useAuth();
  const { showToast } = useToast();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    setLoading(true);
    orderService
      .getOrderByNumber(orderNumber)
      .then((res) => setOrder(res.order))
      .catch(() => setOrder(null))
      .finally(() => setLoading(false));
  }, [orderNumber]);

  const handleCancel = async () => {
    if (cancelling) return;
    setCancelling(true);
    try {
      const res = await orderService.cancelOrder(order.orderNumber);
      setOrder(res.order);
      await refreshNotifications();
      showToast(res.message, 'info');
    } catch (err) {
      showToast(err.message || 'Unable to cancel order.', 'error');
    } finally {
      setCancelling(false);
    }
  };

  if (loading) {
    return (
      <div className="container section">
        <div
          className="skeleton-shimmer"
          style={{ height: 300, borderRadius: 'var(--radius-md)' }}
        />
      </div>
    );
  }

  if (!order) {
    return (
      <div className="container section" style={{ textAlign: 'center' }}>
        <h1 className="section-title">Order Not Found</h1>
        <Link to="/orders" className="btn btn-primary" style={{ marginTop: 18 }}>
          Back to My Orders
        </Link>
      </div>
    );
  }

  const canCancel = ['Pending', 'Confirmed'].includes(order.fulfillmentStatus);

  return (
    <section className="section section-blush">
      <div className="container">
        <BackButton fallbackTo="/orders" fallbackLabel="Back to My Orders" />

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 16,
            marginBottom: 24,
          }}
        >
          <div>
            <span className="section-eyebrow">Order &amp; Tracking</span>
            <h1 className="section-title">{order.orderNumber}</h1>
            <p style={{ margin: '4px 0 0', color: 'var(--color-muted-text)' }}>
              Placed on {formatDate(order.createdAt)} &bull; Tracking Ref:{' '}
              <strong>{order.trackingReference}</strong> &bull; ETA:{' '}
              {order.estimatedDelivery}
            </p>
          </div>
          {canCancel && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleCancel}
              disabled={cancelling}
            >
              {cancelling ? 'Cancelling...' : 'Cancel Order'}
            </button>
          )}
        </div>

        {/* Visual Order Tracking Timeline */}
        <div className="surface-card" style={{ marginBottom: 26 }}>
          <h2
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: '1.5rem',
              margin: '0 0 18px',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
            }}
          >
            <Truck size={20} color="var(--color-deep-rose)" />
            Delivery Progress
          </h2>
          <div className="tracking-timeline">
            {(order.timeline || []).map((stage) => (
              <div
                key={stage.key}
                className={`tracking-stage ${stage.completed ? 'completed' : ''} ${
                  stage.current ? 'current' : ''
                }`}
              >
                <div className="tracking-dot">
                  {stage.completed && <CheckCircle2 size={16} />}
                </div>
                <strong>{stage.label}</strong>
              </div>
            ))}
          </div>
        </div>

        <div className="checkout-layout">
          <div className="surface-card">
            <h2
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: '1.5rem',
                margin: '0 0 16px',
              }}
            >
              Ordered Products
            </h2>
            <div style={{ display: 'grid', gap: 14 }}>
              {order.items.map((item) => (
                <div
                  key={item.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 14,
                    paddingBottom: 14,
                    borderBottom: '1px solid var(--color-subtle-border)',
                  }}
                >
                  <img
                    src={item.productImage}
                    alt={item.productName}
                    style={{
                      width: 68,
                      height: 68,
                      borderRadius: 10,
                      objectFit: 'cover',
                    }}
                  />
                  <div style={{ flex: 1 }}>
                    <strong>{item.productName}</strong>
                    <div
                      style={{
                        fontSize: '0.82rem',
                        color: 'var(--color-muted-text)',
                      }}
                    >
                      {item.selectedVariant} &bull; Qty: {item.quantity}
                    </div>
                  </div>
                  <strong style={{ color: 'var(--color-deep-rose)' }}>
                    {formatCurrency(item.unitPrice * item.quantity)}
                  </strong>
                </div>
              ))}
            </div>
          </div>

          <aside className="surface-card" style={{ display: 'grid', gap: 14 }}>
            <h2
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: '1.5rem',
                margin: 0,
              }}
            >
              Delivery &amp; Summary
            </h2>
            <div style={{ fontSize: '0.9rem', color: 'var(--color-muted-text)' }}>
              <strong style={{ color: 'var(--color-dark-text)', display: 'block' }}>
                {order.shipping.fullName}
              </strong>
              <div>{order.shipping.contactPhone}</div>
              <div>
                {order.shipping.address}
                {order.shipping.barangay ? `, ${order.shipping.barangay}` : ''}
              </div>
              <div>
                {order.shipping.city}
                {order.shipping.province ? `, ${order.shipping.province}` : ''}{' '}
                {order.shipping.postalCode}
              </div>
              <div>{order.shipping.country}</div>
            </div>

            <div style={{ fontSize: '0.88rem' }}>
              <div>
                <strong>Payment Status:</strong> {order.paymentStatus}
              </div>
              <div>
                <strong>Fulfillment:</strong> {order.fulfillmentStatus}
              </div>
            </div>

            <hr
              style={{
                border: 0,
                borderTop: '1px solid var(--color-subtle-border)',
                marginBlock: 4,
              }}
            />

            <div style={{ display: 'grid', gap: 8, fontSize: '0.92rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Subtotal</span>
                <span>{formatCurrency(order.subtotal)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Shipping</span>
                <span>{formatCurrency(order.shippingCost)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Tax</span>
                <span>{formatCurrency(order.taxAmount)}</span>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: '1.15rem',
                }}
              >
                <strong>Total</strong>
                <strong style={{ color: 'var(--color-deep-rose)' }}>
                  {formatCurrency(order.totalAmount)}
                </strong>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
