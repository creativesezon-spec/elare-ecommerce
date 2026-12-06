import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Check, Truck } from 'lucide-react';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useToast } from '../../context/ToastContext';
import { adminService } from '../../services/adminService';
import { formatCurrency, formatDate } from '../../utils/formatters';
import BackButton from '../../components/common/BackButton';

export default function OrderDetailAdmin() {
  const { orderNumber } = useParams();
  const { hasPermission } = useAdminAuth();
  const { showToast } = useToast();

  const [detail, setDetail] = useState(null);
  const [nextStatus, setNextStatus] = useState('');
  const [trackingRef, setTrackingRef] = useState('');
  const [busy, setBusy] = useState(false);

  const loadOrder = () => {
    adminService
      .getOrderDetail(orderNumber)
      .then((res) => {
        setDetail(res);
        setNextStatus(res.validNextStatuses?.[0] || res.order.fulfillmentStatus);
        setTrackingRef(res.order.trackingReference || '');
      })
      .catch((err) => showToast(err.message || 'Order not found.', 'error'));
  };

  useEffect(() => {
    loadOrder();
  }, [orderNumber]);

  const handleStatusSave = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await adminService.updateOrderStatus(orderNumber, {
        status: nextStatus,
        trackingReference: trackingRef.trim(),
      });
      setDetail(res);
      setNextStatus(res.validNextStatuses?.[0] || res.order.fulfillmentStatus);
      showToast('Order fulfillment and tracking updated.', 'success');
    } catch (err) {
      showToast(err.message || 'Could not update order.', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!detail) {
    return (
      <div className="admin-panel">
        <div className="skeleton-shimmer" style={{ height: 220, borderRadius: 'var(--radius-sm)' }} />
      </div>
    );
  }

  const { order, validNextStatuses, history } = detail;
  const canEdit = hasPermission('orders.write');

  return (
    <section className="admin-panel">
      <BackButton fallbackTo="/admin/orders" fallbackLabel="Back to Orders" />

      <div className="admin-panel-header">
        <div>
          <span className="section-eyebrow" style={{ marginBottom: 4 }}>Order Dossier</span>
          <h2 className="admin-panel-title">{order.orderNumber}</h2>
          <p style={{ margin: '2px 0 0', fontSize: '0.84rem', color: 'var(--color-muted-text)' }}>
            Placed {formatDate(order.createdAt)} &bull; Status: <strong>{order.fulfillmentStatus}</strong> &bull; Payment:{' '}
            <strong>{order.paymentStatus}</strong>
          </p>
        </div>
        <strong style={{ fontSize: '1.45rem', color: 'var(--color-deep-rose)' }}>
          {formatCurrency(order.totalAmount)}
        </strong>
      </div>

      <div className="admin-two-col">
        <div style={{ display: 'grid', gap: 16 }}>
          <div style={{ border: '1px solid var(--color-subtle-border)', borderRadius: 'var(--radius-sm)', padding: 16 }}>
            <h3 style={{ margin: '0 0 12px', fontSize: '1.05rem' }}>Ordered Items</h3>
            <div style={{ display: 'grid', gap: 10 }}>
              {order.items.map((item) => (
                <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <img src={item.productImage} alt="" style={{ width: 40, height: 40, borderRadius: 6, objectFit: 'cover' }} />
                    <div>
                      <strong>{item.productName}</strong>
                      <div style={{ fontSize: '0.76rem', color: 'var(--color-muted-text)' }}>
                        {item.selectedVariant} &bull; {formatCurrency(item.unitPrice)} × {item.quantity}
                      </div>
                    </div>
                  </div>
                  <strong>{formatCurrency(item.unitPrice * item.quantity)}</strong>
                </div>
              ))}
            </div>
            <hr style={{ border: 0, borderTop: '1px solid var(--color-subtle-border)', marginBlock: 12 }} />
            <div style={{ display: 'grid', gap: 4, fontSize: '0.88rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Subtotal</span>
                <span>{formatCurrency(order.subtotal)}</span>
              </div>
              {order.discountAmount > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', color: '#1f6d43' }}>
                  <span>Promotional Discount</span>
                  <span>-{formatCurrency(order.discountAmount)}</span>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Shipping ({order.deliveryMethod})</span>
                <span>{formatCurrency(order.shippingCost)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Estimated Tax</span>
                <span>{formatCurrency(order.taxAmount)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '1.05rem', marginTop: 4 }}>
                <strong>Total</strong>
                <strong style={{ color: 'var(--color-deep-rose)' }}>{formatCurrency(order.totalAmount)}</strong>
              </div>
            </div>
          </div>

          <div style={{ border: '1px solid var(--color-subtle-border)', borderRadius: 'var(--radius-sm)', padding: 16 }}>
            <h3 style={{ margin: '0 0 10px', fontSize: '1.05rem' }}>Customer &amp; Shipping Information</h3>
            <div style={{ fontSize: '0.88rem', display: 'grid', gap: 4 }}>
              <div><strong>Recipient:</strong> {order.shipping.fullName}</div>
              <div><strong>Email:</strong> {order.shipping.email} &bull; <strong>Phone:</strong> {order.shipping.contactPhone || 'N/A'}</div>
              <div>
                <strong>Address:</strong> {order.shipping.address}
                {order.shipping.barangay ? `, ${order.shipping.barangay}` : ''}, {order.shipping.city}
                {order.shipping.province ? `, ${order.shipping.province}` : ''} {order.shipping.postalCode}, {order.shipping.country}
              </div>
              <div><strong>Payment Method:</strong> {order.paymentMethod} &bull; <strong>Ref:</strong> {order.transactionRef || order.trackingReference}</div>
            </div>
          </div>
        </div>

        {/* Status Transition Panel */}
        <div style={{ display: 'grid', gap: 16 }}>
          {canEdit && (
            <form
              onSubmit={handleStatusSave}
              style={{ border: '1px solid var(--color-card-border)', borderRadius: 'var(--radius-sm)', padding: 16, background: '#fff9fb' }}
            >
              <h3 style={{ margin: '0 0 12px', fontSize: '1.05rem', display: 'flex', alignItems: 'center', gap: 8 }}>
                <Truck size={18} color="var(--color-deep-rose)" /> Fulfillment &amp; Tracking
              </h3>
              <div className="form-field">
                <label className="form-label">Fulfillment Status</label>
                <select className="form-select" value={nextStatus} onChange={(e) => setNextStatus(e.target.value)}>
                  <option value={order.fulfillmentStatus}>Keep Current ({order.fulfillmentStatus})</option>
                  {validNextStatuses.map((st) => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </select>
              </div>
              <div className="form-field">
                <label className="form-label">Courier Tracking Reference</label>
                <input
                  className="form-input"
                  value={trackingRef}
                  onChange={(e) => setTrackingRef(e.target.value)}
                />
              </div>
              <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
                <Check size={15} /> {busy ? 'Updating...' : 'Update Fulfillment'}
              </button>
            </form>
          )}

          <div style={{ border: '1px solid var(--color-subtle-border)', borderRadius: 'var(--radius-sm)', padding: 16 }}>
            <h3 style={{ margin: '0 0 10px', fontSize: '1.05rem' }}>Admin Status Log</h3>
            {history.length === 0 ? (
              <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--color-muted-text)' }}>
                No administrative status changes logged yet.
              </p>
            ) : (
              <div style={{ display: 'grid', gap: 8, fontSize: '0.82rem' }}>
                {history.map((h) => (
                  <div key={h.id} style={{ paddingBottom: 8, borderBottom: '1px solid var(--color-subtle-border)' }}>
                    <strong>{h.action}</strong> by {h.admin_name}
                    <div style={{ color: 'var(--color-muted-text)' }}>{h.created_at}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
