import { useEffect, useState } from 'react';
import { Eye, Search, UserCheck, UserX } from 'lucide-react';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useToast } from '../../context/ToastContext';
import { adminService } from '../../services/adminService';
import { formatCurrency, formatDate } from '../../utils/formatters';
import DataTable from '../../components/admin/DataTable';
import AdminModal from '../../components/admin/AdminModal';

export default function Customers() {
  const { hasPermission } = useAdminAuth();
  const { showToast } = useToast();

  const [customers, setCustomers] = useState([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState(null);

  const loadCustomers = async () => {
    setLoading(true);
    try {
      const res = await adminService.getCustomers({ search, status });
      setCustomers(res.customers || []);
    } catch (err) {
      showToast(err.message || 'Could not load customers.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCustomers();
  }, [search, status]);

  const handleOpenDetail = async (id) => {
    try {
      const res = await adminService.getCustomerDetail(id);
      setDetail(res);
    } catch (err) {
      showToast(err.message || 'Could not load customer profile.', 'error');
    }
  };

  const handleStatusToggle = async (cust) => {
    const next = cust.accountStatus === 'active' ? 'deactivated' : 'active';
    try {
      const res = await adminService.updateCustomerStatus(cust.id, next);
      showToast(res.message, 'info');
      setDetail(null);
      loadCustomers();
    } catch (err) {
      showToast(err.message || 'Could not update customer status.', 'error');
    }
  };

  const canModify = hasPermission('customers.write');

  const columns = [
    {
      key: 'fullName',
      label: 'Customer',
      render: (c) => (
        <div>
          <strong>{c.fullName}</strong>
          <div style={{ fontSize: '0.75rem', color: 'var(--color-muted-text)' }}>{c.email}</div>
        </div>
      ),
    },
    { key: 'phone', label: 'Contact', render: (c) => c.phone || '—' },
    { key: 'createdAt', label: 'Registered', render: (c) => formatDate(c.createdAt) },
    { key: 'totalOrders', label: 'Orders' },
    {
      key: 'totalSpent',
      label: 'Total Spent (PHP)',
      render: (c) => <strong style={{ color: 'var(--color-deep-rose)' }}>{formatCurrency(c.totalSpent)}</strong>,
    },
    {
      key: 'accountStatus',
      label: 'Account Status',
      render: (c) => (
        <span className={`status-pill ${c.accountStatus === 'active' ? 'status-pill--success' : 'status-pill--danger'}`}>
          {c.accountStatus}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (c) => (
        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleOpenDetail(c.id)}>
            <Eye size={14} /> Profile
          </button>
          {canModify && (
            <button
              type="button"
              className="btn btn-soft btn-sm"
              onClick={() => handleStatusToggle(c)}
            >
              {c.accountStatus === 'active' ? <><UserX size={14} /> Deactivate</> : <><UserCheck size={14} /> Restore</>}
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <section className="admin-panel">
      <div className="admin-panel-header">
        <div>
          <span className="section-eyebrow" style={{ marginBottom: 4 }}>Client Directory</span>
          <h2 className="admin-panel-title">Customer Management</h2>
        </div>
      </div>

      <div className="admin-toolbar">
        <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
          <Search size={15} style={{ position: 'absolute', left: 12, top: 12, color: 'var(--color-muted-text)' }} />
          <input
            className="form-input"
            style={{ paddingLeft: 34 }}
            placeholder="Search customers by name, email, or phone..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <select className="form-select" style={{ width: 'auto' }} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="all">All Accounts</option>
          <option value="active">Active</option>
          <option value="deactivated">Deactivated</option>
        </select>
      </div>

      {loading ? (
        <div className="skeleton-shimmer" style={{ height: 220, borderRadius: 'var(--radius-sm)' }} />
      ) : (
        <DataTable columns={columns} rows={customers} pageSize={10} />
      )}

      <AdminModal
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={detail?.customer?.fullName || 'Customer Profile'}
        subtitle={`${detail?.customer?.email || ''} • Member since ${formatDate(detail?.customer?.createdAt)}`}
        maxWidth={720}
      >
        {detail && (
          <div style={{ display: 'grid', gap: 16 }}>
            <div style={{ padding: 12, background: '#fff9fb', borderRadius: 10, border: '1px solid var(--color-subtle-border)', fontSize: '0.86rem' }}>
              <div><strong>Phone:</strong> {detail.customer.phone || 'Not provided'} &bull; <strong>Status:</strong> {detail.customer.accountStatus}</div>
              <div><strong>Saved Addresses:</strong> {detail.addresses?.length || 0} &bull; <strong>Support Inquiries:</strong> {detail.inquiries?.length || 0}</div>
            </div>

            <div>
              <strong style={{ display: 'block', marginBottom: 8 }}>Order History ({detail.orders.length})</strong>
              {detail.orders.length === 0 ? (
                <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--color-muted-text)' }}>No orders placed yet.</p>
              ) : (
                <div style={{ display: 'grid', gap: 8 }}>
                  {detail.orders.map((o) => (
                    <div
                      key={o.orderNumber}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        padding: '8px 12px',
                        borderRadius: 8,
                        border: '1px solid var(--color-subtle-border)',
                        fontSize: '0.84rem',
                      }}
                    >
                      <span>
                        <strong>{o.orderNumber}</strong> &bull; {o.fulfillmentStatus} ({formatDate(o.createdAt)})
                      </span>
                      <strong style={{ color: 'var(--color-deep-rose)' }}>{formatCurrency(o.totalAmount)}</strong>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </AdminModal>
    </section>
  );
}
