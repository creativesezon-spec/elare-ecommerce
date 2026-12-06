import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { adminService } from '../../services/adminService';
import { useToast } from '../../context/ToastContext';
import { formatDate } from '../../utils/formatters';
import DataTable from '../../components/admin/DataTable';
import BackButton from '../../components/common/BackButton';

export default function StockMovements() {
  const { showToast } = useToast();
  const [movements, setMovements] = useState([]);
  const [type, setType] = useState('all');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    adminService
      .getStockMovements({ type })
      .then((res) => setMovements(res.movements || []))
      .catch((err) => showToast(err.message || 'Failed to load stock history.', 'error'))
      .finally(() => setLoading(false));
  }, [type]);

  const exportCsv = () => {
    const header = ['Date', 'SKU', 'Product', 'Type', 'Previous', 'Delta', 'Updated', 'Reason', 'Reference', 'Admin'];
    const lines = movements.map((m) =>
      [m.createdAt, m.productSku, m.productName, m.movementType, m.previousStock, m.quantityDelta, m.newStock, m.reason, m.referenceNumber, m.adminName]
        .map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`)
        .join(',')
    );
    const blob = new Blob([[header.join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `elare-stock-movements-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const columns = [
    { key: 'productName', label: 'Product' },
    {
      key: 'movementType',
      label: 'Transaction Type',
      render: (m) => <span className="status-pill status-pill--rose">{m.movementType}</span>,
    },
    { key: 'previousStock', label: 'Previous' },
    {
      key: 'quantityDelta',
      label: 'Change',
      render: (m) => (
        <strong style={{ color: m.quantityDelta >= 0 ? '#1f6d43' : '#a12344' }}>
          {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
        </strong>
      ),
    },
    { key: 'newStock', label: 'Updated Stock' },
    { key: 'reason', label: 'Reason' },
    { key: 'referenceNumber', label: 'Order / Ref', render: (m) => m.referenceNumber || '—' },
    { key: 'adminName', label: 'Responsible' },
    {
      key: 'createdAt',
      label: 'Date & Time',
      render: (m) => `${formatDate(m.createdAt)} ${m.createdAt?.slice(11, 16) || ''}`,
    },
  ];

  return (
    <section className="admin-panel">
      <BackButton fallbackTo="/admin/inventory" fallbackLabel="Back to Inventory" />
      <div className="admin-panel-header">
        <div>
          <span className="section-eyebrow" style={{ marginBottom: 4 }}>Inventory Ledger</span>
          <h2 className="admin-panel-title">Stock Movement History</h2>
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          <select className="form-select" style={{ width: 'auto' }} value={type} onChange={(e) => setType(e.target.value)}>
            <option value="all">All Movements</option>
            <option value="restock">Supplier Restocks</option>
            <option value="manual_adjustment">Manual Adjustments</option>
            <option value="sale_deduction">Customer Order Deductions</option>
            <option value="cancellation_restore">Cancellation Restores</option>
          </select>
          <button type="button" className="btn btn-secondary btn-sm" onClick={exportCsv}>
            <Download size={14} /> Export CSV
          </button>
        </div>
      </div>

      {loading ? (
        <div className="skeleton-shimmer" style={{ height: 220, borderRadius: 'var(--radius-sm)' }} />
      ) : (
        <DataTable columns={columns} rows={movements} pageSize={12} />
      )}
    </section>
  );
}
