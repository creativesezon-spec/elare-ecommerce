import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, Search } from 'lucide-react';
import { adminService } from '../../services/adminService';
import { useToast } from '../../context/ToastContext';
import { formatCurrency, formatDate } from '../../utils/formatters';
import DataTable from '../../components/admin/DataTable';

export default function Orders() {
  const { showToast } = useToast();
  const [orders, setOrders] = useState([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [paymentStatus, setPaymentStatus] = useState('all');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    adminService
      .getOrders({ search, status, paymentStatus })
      .then((res) => setOrders(res.orders || []))
      .catch((err) => showToast(err.message || 'Failed to load orders.', 'error'))
      .finally(() => setLoading(false));
  }, [search, status, paymentStatus]);

  const columns = [
    {
      key: 'orderNumber',
      label: 'Order #',
      render: (o) => <strong style={{ color: 'var(--color-deep-rose)' }}>{o.orderNumber}</strong>,
    },
    {
      key: 'customer',
      label: 'Customer',
      render: (o) => (
        <div>
          <strong>{o.shipping.fullName}</strong>
          <div style={{ fontSize: '0.75rem', color: 'var(--color-muted-text)' }}>{o.shipping.email}</div>
        </div>
      ),
    },
    { key: 'createdAt', label: 'Order Date', render: (o) => formatDate(o.createdAt) },
    {
      key: 'items',
      label: 'Products Ordered',
      render: (o) => `${o.items.length} item(s) • ${o.items.map((i) => `${i.productName} ×${i.quantity}`).slice(0, 2).join(', ')}`,
    },
    {
      key: 'totalAmount',
      label: 'Total (PHP)',
      render: (o) => <strong>{formatCurrency(o.totalAmount)}</strong>,
    },
    {
      key: 'paymentStatus',
      label: 'Payment',
      render: (o) => (
        <span className={`status-pill ${o.paymentStatus === 'Paid' ? 'status-pill--success' : 'status-pill--warning'}`}>
          {o.paymentStatus}
        </span>
      ),
    },
    {
      key: 'fulfillmentStatus',
      label: 'Fulfillment',
      render: (o) => (
        <span
          className={`status-pill ${
            o.fulfillmentStatus === 'Delivered'
              ? 'status-pill--success'
              : o.fulfillmentStatus === 'Cancelled'
              ? 'status-pill--danger'
              : 'status-pill--rose'
          }`}
        >
          {o.fulfillmentStatus}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (o) => (
        <Link to={`/admin/orders/${o.orderNumber}`} className="btn btn-secondary btn-sm">
          <Eye size={14} /> Manage
        </Link>
      ),
    },
  ];

  return (
    <section className="admin-panel">
      <div className="admin-panel-header">
        <div>
          <span className="section-eyebrow" style={{ marginBottom: 4 }}>Order Operations</span>
          <h2 className="admin-panel-title">Customer Orders Management</h2>
        </div>
      </div>

      <div className="admin-toolbar">
        <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
          <Search size={15} style={{ position: 'absolute', left: 12, top: 12, color: 'var(--color-muted-text)' }} />
          <input
            className="form-input"
            style={{ paddingLeft: 34 }}
            placeholder="Search order #, customer name, email, or tracking ref..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <select className="form-select" style={{ width: 'auto' }} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="all">All Fulfillment Statuses</option>
          {['Pending', 'Confirmed', 'Processing', 'Ready to Ship', 'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled'].map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>

        <select className="form-select" style={{ width: 'auto' }} value={paymentStatus} onChange={(e) => setPaymentStatus(e.target.value)}>
          <option value="all">All Payment Statuses</option>
          <option value="Paid">Paid</option>
          <option value="Pending Payment (COD)">Pending Payment (COD)</option>
          <option value="Awaiting Bank Transfer">Awaiting Bank Transfer</option>
          <option value="Authorized (Demo Mode)">Authorized (Demo Mode)</option>
          <option value="Refunded">Refunded</option>
        </select>
      </div>

      {loading ? (
        <div className="skeleton-shimmer" style={{ height: 240, borderRadius: 'var(--radius-sm)' }} />
      ) : (
        <DataTable columns={columns} rows={orders} pageSize={10} />
      )}
    </section>
  );
}
