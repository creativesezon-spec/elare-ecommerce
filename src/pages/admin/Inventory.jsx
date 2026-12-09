import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { History, Minus, Plus, Search } from 'lucide-react';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useToast } from '../../context/ToastContext';
import { adminService } from '../../services/adminService';
import { formatDate } from '../../utils/formatters';
import DataTable from '../../components/admin/DataTable';
import AdminModal from '../../components/admin/AdminModal';

const ADJUSTMENT_REASONS = [
  'Damaged products',
  'Expired products',
  'Returned products',
  'Missing inventory',
  'Stock count correction',
  'Supplier delivery',
  'Administrative adjustment',
];

export default function Inventory() {
  const { hasPermission } = useAdminAuth();
  const { showToast } = useToast();

  const [rows, setRows] = useState([]);
  const [search, setSearch] = useState('');
  const [stockStatus, setStockStatus] = useState('all');
  const [loading, setLoading] = useState(true);

  const [restockModal, setRestockModal] = useState(null);
  const [restockForm, setRestockForm] = useState({
    variantId: '',
    quantity: 20,
    supplier: 'Elaré Maison Lab',
    referenceNumber: '',
    notes: '',
  });

  const [adjustModal, setAdjustModal] = useState(null);
  const [adjustForm, setAdjustForm] = useState({
    variantId: '',
    delta: -1,
    reason: ADJUSTMENT_REASONS[0],
    notes: '',
  });

  const loadInventory = async () => {
    setLoading(true);
    try {
      const res = await adminService.getInventory({ search, stockStatus });
      setRows(res.inventory || []);
    } catch (err) {
      showToast(err.message || 'Could not load inventory.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInventory();
  }, [search, stockStatus]);

  const handleRestock = async (e) => {
    e.preventDefault();
    try {
      const res = await adminService.restock({
        productId: restockModal.id,
        variantId: restockForm.variantId ? Number(restockForm.variantId) : null,
        quantity: Number(restockForm.quantity),
        supplier: restockForm.supplier,
        referenceNumber: restockForm.referenceNumber,
        notes: restockForm.notes,
      });
      showToast(res.message, 'success');
      setRestockModal(null);
      loadInventory();
    } catch (err) {
      showToast(err.message || 'Restock failed.', 'error');
    }
  };

  const handleAdjust = async (e) => {
    e.preventDefault();
    try {
      const res = await adminService.adjustStock({
        productId: adjustModal.id,
        variantId: adjustForm.variantId ? Number(adjustForm.variantId) : null,
        delta: Number(adjustForm.delta),
        reason: adjustForm.reason,
        notes: adjustForm.notes,
      });
      showToast(res.message, 'success');
      setAdjustModal(null);
      loadInventory();
    } catch (err) {
      showToast(err.message || 'Adjustment failed.', 'error');
    }
  };

  const canWrite = hasPermission('inventory.write');

  const columns = [
    {
      key: 'product',
      label: 'Product & Variants',
      render: (r) => (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <img src={r.imageUrl} alt="" style={{ width: 38, height: 38, borderRadius: 6, objectFit: 'cover' }} />
          <div>
            <strong>{r.name}</strong>
            {Array.isArray(r.variants) && r.variants.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
                {r.variants.map((v) => (
                  <span
                    key={v.id}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      fontSize: '0.7rem',
                      padding: '1px 6px',
                      borderRadius: 999,
                      background: v.stock <= 0 ? '#fdecef' : v.stock <= v.lowStockThreshold ? '#fff4e5' : '#f7f2f4',
                      color: v.stock <= 0 ? '#a12344' : v.stock <= v.lowStockThreshold ? '#9c5320' : '#4a3740',
                    }}
                  >
                    <span
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: '50%',
                        background: v.swatchColor || '#B65D78',
                      }}
                    />
                    {v.shadeName}: {v.stock}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      ),
    },
    { key: 'sku', label: 'SKU' },
    { key: 'categoryName', label: 'Category' },
    { key: 'stock', label: 'Current Stock' },
    { key: 'reservedStock', label: 'Reserved' },
    { key: 'availableStock', label: 'Available' },
    { key: 'lowStockThreshold', label: 'Threshold' },
    {
      key: 'inventoryStatus',
      label: 'Inventory Status',
      render: (r) => (
        <span
          className={`status-pill ${
            r.inventoryStatus === 'Out of Stock'
              ? 'status-pill--danger'
              : r.inventoryStatus === 'Low Stock'
              ? 'status-pill--warning'
              : 'status-pill--success'
          }`}
        >
          {r.inventoryStatus}
        </span>
      ),
    },
    {
      key: 'updatedAt',
      label: 'Last Updated',
      render: (r) => formatDate(r.updatedAt),
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (r) =>
        canWrite ? (
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                const firstVarId = r.variants?.[0]?.id ? String(r.variants[0].id) : '';
                setRestockForm({ variantId: firstVarId, quantity: 20, supplier: 'Elaré Maison Lab', referenceNumber: '', notes: '' });
                setRestockModal(r);
              }}
            >
              <Plus size={14} /> Add Stock
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                const firstVarId = r.variants?.[0]?.id ? String(r.variants[0].id) : '';
                setAdjustForm({ variantId: firstVarId, delta: -1, reason: ADJUSTMENT_REASONS[0], notes: '' });
                setAdjustModal(r);
              }}
            >
              <Minus size={14} /> Adjust
            </button>
          </div>
        ) : (
          <span>Read-only</span>
        ),
    },
  ];

  return (
    <section className="admin-panel">
      <div className="admin-panel-header">
        <div>
          <span className="section-eyebrow" style={{ marginBottom: 4 }}>Warehouse Control</span>
          <h2 className="admin-panel-title">Inventory &amp; Stock Management</h2>
        </div>

        <Link to="/admin/stock-movements" className="btn btn-secondary btn-sm">
          <History size={15} /> Stock Movement History
        </Link>
      </div>

      <div className="admin-toolbar">
        <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
          <Search size={15} style={{ position: 'absolute', left: 12, top: 12, color: 'var(--color-muted-text)' }} />
          <input
            className="form-input"
            style={{ paddingLeft: 34 }}
            placeholder="Filter by product name, SKU, or category..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <select className="form-select" style={{ width: 'auto' }} value={stockStatus} onChange={(e) => setStockStatus(e.target.value)}>
          <option value="all">All Statuses</option>
          <option value="in_stock">In Stock</option>
          <option value="low_stock">Low Stock Alerts</option>
          <option value="out_of_stock">Out of Stock</option>
        </select>
      </div>

      {loading ? (
        <div className="skeleton-shimmer" style={{ height: 240, borderRadius: 'var(--radius-sm)' }} />
      ) : (
        <DataTable columns={columns} rows={rows} pageSize={10} />
      )}

      {/* Restock Modal */}
      <AdminModal
        open={Boolean(restockModal)}
        onClose={() => setRestockModal(null)}
        title={`Add New Stock — ${restockModal?.name || ''}`}
        subtitle={`SKU: ${restockModal?.sku || ''} • Product Total Stock: ${restockModal?.stock ?? 0} units`}
      >
        <form onSubmit={handleRestock} style={{ display: 'grid', gap: 12 }}>
          {Array.isArray(restockModal?.variants) && restockModal.variants.length > 0 && (
            <div className="form-field">
              <label className="form-label">Shade / Variant to Restock *</label>
              <select
                className="form-select"
                value={restockForm.variantId}
                onChange={(e) => setRestockForm((p) => ({ ...p, variantId: e.target.value }))}
              >
                {restockModal.variants.map((v) => (
                  <option key={v.id} value={String(v.id)}>
                    {v.variantName} ({v.sku || 'No SKU'}) — Current Stock: {v.stock}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="two-col-inputs">
            <div className="form-field">
              <label className="form-label">Quantity Received *</label>
              <input
                type="number"
                min="1"
                max="10000"
                className="form-input"
                value={restockForm.quantity}
                onChange={(e) => setRestockForm((p) => ({ ...p, quantity: e.target.value }))}
                required
              />
            </div>
            <div className="form-field">
              <label className="form-label">Calculated New Stock</label>
              <input
                className="form-input"
                readOnly
                value={`${
                  ((restockForm.variantId &&
                    restockModal?.variants?.find((v) => String(v.id) === String(restockForm.variantId))?.stock) ??
                    restockModal?.stock ??
                    0) + (Number(restockForm.quantity) || 0)
                } units`}
              />
            </div>
          </div>
          <div className="two-col-inputs">
            <div className="form-field">
              <label className="form-label">Supplier</label>
              <input
                className="form-input"
                value={restockForm.supplier}
                onChange={(e) => setRestockForm((p) => ({ ...p, supplier: e.target.value }))}
              />
            </div>
            <div className="form-field">
              <label className="form-label">Reference / Delivery No.</label>
              <input
                className="form-input"
                value={restockForm.referenceNumber}
                onChange={(e) => setRestockForm((p) => ({ ...p, referenceNumber: e.target.value }))}
                placeholder="e.g. PO-2026-041"
              />
            </div>
          </div>
          <div className="form-field">
            <label className="form-label">Notes</label>
            <input
              className="form-input"
              value={restockForm.notes}
              onChange={(e) => setRestockForm((p) => ({ ...p, notes: e.target.value }))}
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setRestockModal(null)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary btn-sm">
              Record Stock Intake
            </button>
          </div>
        </form>
      </AdminModal>

      {/* Manual Adjustment Modal */}
      <AdminModal
        open={Boolean(adjustModal)}
        onClose={() => setAdjustModal(null)}
        title={`Manual Stock Adjustment — ${adjustModal?.name || ''}`}
        subtitle={`Product Total Stock: ${adjustModal?.stock ?? 0} units. Every adjustment requires an audit reason.`}
      >
        <form onSubmit={handleAdjust} style={{ display: 'grid', gap: 12 }}>
          {Array.isArray(adjustModal?.variants) && adjustModal.variants.length > 0 && (
            <div className="form-field">
              <label className="form-label">Shade / Variant *</label>
              <select
                className="form-select"
                value={adjustForm.variantId}
                onChange={(e) => setAdjustForm((p) => ({ ...p, variantId: e.target.value }))}
              >
                {adjustModal.variants.map((v) => (
                  <option key={v.id} value={String(v.id)}>
                    {v.variantName} ({v.sku || 'No SKU'}) — Current Stock: {v.stock}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="two-col-inputs">
            <div className="form-field">
              <label className="form-label">Adjustment Quantity (+ to add, - to deduct) *</label>
              <input
                type="number"
                className="form-input"
                value={adjustForm.delta}
                onChange={(e) => setAdjustForm((p) => ({ ...p, delta: e.target.value }))}
                required
              />
            </div>
            <div className="form-field">
              <label className="form-label">New Stock Preview</label>
              <input
                className="form-input"
                readOnly
                value={`${Math.max(
                  0,
                  ((adjustForm.variantId &&
                    adjustModal?.variants?.find((v) => String(v.id) === String(adjustForm.variantId))?.stock) ??
                    adjustModal?.stock ??
                    0) + (Number(adjustForm.delta) || 0)
                )} units`}
              />
            </div>
          </div>
          <div className="form-field">
            <label className="form-label">Adjustment Reason *</label>
            <select
              className="form-select"
              value={adjustForm.reason}
              onChange={(e) => setAdjustForm((p) => ({ ...p, reason: e.target.value }))}
              required
            >
              {ADJUSTMENT_REASONS.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label className="form-label">Additional Notes</label>
            <input
              className="form-input"
              value={adjustForm.notes}
              onChange={(e) => setAdjustForm((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Explain discrepancy or inspection note..."
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAdjustModal(null)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary btn-sm">
              Apply &amp; Log Adjustment
            </button>
          </div>
        </form>
      </AdminModal>
    </section>
  );
}
