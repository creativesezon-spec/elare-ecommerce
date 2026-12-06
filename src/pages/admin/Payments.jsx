import { useEffect, useState } from 'react';
import { CheckCircle2, Search } from 'lucide-react';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useToast } from '../../context/ToastContext';
import { adminService } from '../../services/adminService';
import { formatCurrency, formatDate } from '../../utils/formatters';
import DataTable from '../../components/admin/DataTable';
import AdminModal from '../../components/admin/AdminModal';

export default function Payments() {
  const { hasPermission } = useAdminAuth();
  const { showToast } = useToast();

  const [payments, setPayments] = useState([]);
  const [search, setSearch] = useState('');
  const [method, setMethod] = useState('all');
  const [paymentStatus, setPaymentStatus] = useState('all');
  const [loading, setLoading] = useState(true);

  const [reconcileTarget, setReconcileTarget] = useState(null);
  const [newStatus, setNewStatus] = useState('Paid');
  const [txRef, setTxRef] = useState('');

  const loadPayments = async () => {
    setLoading(true);
    try {
      const res = await adminService.getPayments({ search, method, paymentStatus });
      setPayments(res.payments || []);
    } catch (err) {
      showToast(err.message || 'Could not load payments.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPayments();
  }, [search, method, paymentStatus]);

  const handleReconcile = async (e) => {
    e.preventDefault();
    try {
      const res = await adminService.reconcilePayment(reconcileTarget.orderNumber, {
        paymentStatus: newStatus,
        transactionRef: txRef.trim(),
      });
      showToast(res.message, 'success');
      setReconcileTarget(null);
      loadPayments();
    } catch (err) {
      showToast(err.message || 'Failed to update payment record.', 'error');
    }
  };

  const canWrite = hasPermission('payments.write');

  const columns = [
    { key: 'orderNumber', label: 'Order #' },
    {
      key: 'customerName',
      label: 'Customer',
      render: (p) => (
        <div>
          <strong>{p.customerName}</strong>
          <div style={{ fontSize: '0.75rem', color: 'var(--color-muted-text)' }}>{p.customerEmail}</div>
        </div>
      ),
    },
    { key: 'paymentMethod', label: 'Method' },
    {
      key: 'amount',
      label: 'Amount (PHP)',
      render: (p) => <strong style={{ color: 'var(--color-deep-rose)' }}>{formatCurrency(p.amount)}</strong>,
    },
    {
      key: 'paymentStatus',
      label: 'Status',
      render: (p) => (
        <span
          className={`status-pill ${
            p.paymentStatus === 'Paid'
              ? 'status-pill--success'
              : p.paymentStatus === 'Failed' || p.paymentStatus === 'Refunded'
              ? 'status-pill--danger'
              : 'status-pill--warning'
          }`}
        >
          {p.paymentStatus}
        </span>
      ),
    },
    { key: 'transactionRef', label: 'Transaction Ref', render: (p) => p.transactionRef || 'Pending' },
    {
      key: 'paymentVerified',
      label: 'Verification',
      render: (p) => (p.paymentVerified ? 'Verified' : 'Awaiting Confirmation'),
    },
    { key: 'createdAt', label: 'Date', render: (p) => formatDate(p.createdAt) },
    {
      key: 'actions',
      label: 'Actions',
      render: (p) =>
        canWrite ? (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              setReconcileTarget(p);
              setNewStatus(p.paymentStatus === 'Paid' ? 'Paid' : 'Paid');
              setTxRef(p.transactionRef || '');
            }}
          >
            <CheckCircle2 size={14} /> Reconcile
          </button>
        ) : (
          <span>View Only</span>
        ),
    },
  ];

  return (
    <section className="admin-panel">
      <div className="admin-panel-header">
        <div>
          <span className="section-eyebrow" style={{ marginBottom: 4 }}>Finance &amp; Reconciliation</span>
          <h2 className="admin-panel-title">Payment Management</h2>
        </div>
      </div>

      <div className="admin-toolbar">
        <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
          <Search size={15} style={{ position: 'absolute', left: 12, top: 12, color: 'var(--color-muted-text)' }} />
          <input
            className="form-input"
            style={{ paddingLeft: 34 }}
            placeholder="Search by order #, customer, or transaction ref..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select className="form-select" style={{ width: 'auto' }} value={method} onChange={(e) => setMethod(e.target.value)}>
          <option value="all">All Payment Methods</option>
          <option value="cod">Cash on Delivery</option>
          <option value="bank_transfer">Bank Transfer</option>
          <option value="sandbox_card">Demo Card Mode</option>
        </select>
        <select className="form-select" style={{ width: 'auto' }} value={paymentStatus} onChange={(e) => setPaymentStatus(e.target.value)}>
          <option value="all">All Payment Statuses</option>
          <option value="Paid">Paid</option>
          <option value="Pending Payment (COD)">Pending Payment (COD)</option>
          <option value="Awaiting Bank Transfer">Awaiting Bank Transfer</option>
          <option value="Failed">Failed</option>
          <option value="Refunded">Refunded</option>
        </select>
      </div>

      {loading ? (
        <div className="skeleton-shimmer" style={{ height: 220, borderRadius: 'var(--radius-sm)' }} />
      ) : (
        <DataTable columns={columns} rows={payments} pageSize={10} />
      )}

      <AdminModal
        open={Boolean(reconcileTarget)}
        onClose={() => setReconcileTarget(null)}
        title={`Reconcile Payment — ${reconcileTarget?.orderNumber || ''}`}
        subtitle="Marking an order as Paid requires a verified payment or courier remittance reference."
      >
        <form onSubmit={handleReconcile} style={{ display: 'grid', gap: 12 }}>
          <div className="form-field">
            <label className="form-label">Payment Status</label>
            <select className="form-select" value={newStatus} onChange={(e) => setNewStatus(e.target.value)}>
              {['Paid', 'Pending Payment (COD)', 'Awaiting Bank Transfer', 'Unpaid', 'Failed', 'Refunded', 'Partially Refunded'].map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label className="form-label">Verified Transaction Reference *</label>
            <input
              className="form-input"
              value={txRef}
              onChange={(e) => setTxRef(e.target.value)}
              placeholder="e.g. GCASH-928371 / COD-RCPT-104"
              required={newStatus === 'Paid'}
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setReconcileTarget(null)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary btn-sm">
              Save Reconciliation
            </button>
          </div>
        </form>
      </AdminModal>
    </section>
  );
}
