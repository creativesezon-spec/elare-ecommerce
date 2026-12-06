import { useEffect, useState } from 'react';
import { Plus, Power, Trash2 } from 'lucide-react';
import { useSiteConfig } from '../../context/SiteConfigContext';
import { useToast } from '../../context/ToastContext';
import { adminService } from '../../services/adminService';
import { formatCurrency, formatDate } from '../../utils/formatters';
import DataTable from '../../components/admin/DataTable';
import AdminModal from '../../components/admin/AdminModal';

export default function Promotions() {
  const { showToast } = useToast();
  const { reloadSiteConfig } = useSiteConfig();

  const [promotions, setPromotions] = useState([]);
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [openCreate, setOpenCreate] = useState(false);

  const [form, setForm] = useState({
    name: '',
    description: '',
    discountType: 'percentage',
    discountValue: 15,
    scopeType: 'category',
    categorySlug: 'lip-products',
    productId: '',
    startsAt: new Date().toISOString().slice(0, 16),
    endsAt: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 16),
  });

  const loadData = async () => {
    try {
      const [promoRes, prodRes, catRes] = await Promise.all([
        adminService.getPromotions(),
        adminService.getProducts(),
        adminService.getCategories(),
      ]);
      setPromotions(promoRes.promotions || []);
      setProducts(prodRes.products || []);
      setCategories(catRes.categories || []);
    } catch (err) {
      showToast(err.message || 'Could not load promotions.', 'error');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      const res = await adminService.createPromotion({
        ...form,
        discountValue: Number(form.discountValue),
        startsAt: new Date(form.startsAt).toISOString(),
        endsAt: new Date(form.endsAt).toISOString(),
      });
      setPromotions(res.promotions || []);
      setOpenCreate(false);
      await reloadSiteConfig();
      showToast('Promotional campaign created and activated.', 'success');
    } catch (err) {
      showToast(err.message || 'Could not create promotion.', 'error');
    }
  };

  const handleToggle = async (id) => {
    try {
      const res = await adminService.togglePromotion(id);
      setPromotions(res.promotions || []);
      await reloadSiteConfig();
      showToast('Promotion status updated.', 'info');
    } catch (err) {
      showToast(err.message || 'Failed to update promotion.', 'error');
    }
  };

  const handleDelete = async (id) => {
    try {
      const res = await adminService.deletePromotion(id);
      setPromotions(res.promotions || []);
      await reloadSiteConfig();
      showToast('Promotion removed.', 'info');
    } catch (err) {
      showToast(err.message || 'Failed to delete promotion.', 'error');
    }
  };

  const columns = [
    {
      key: 'name',
      label: 'Campaign',
      render: (p) => (
        <div>
          <strong>{p.name}</strong>
          <div style={{ fontSize: '0.75rem', color: 'var(--color-muted-text)' }}>{p.description}</div>
        </div>
      ),
    },
    {
      key: 'discountValue',
      label: 'Discount',
      render: (p) => (
        <strong style={{ color: 'var(--color-deep-rose)' }}>
          {p.discountType === 'percentage' ? `${p.discountValue}% OFF` : `${formatCurrency(p.discountValue)} OFF`}
        </strong>
      ),
    },
    {
      key: 'scopeType',
      label: 'Target Scope',
      render: (p) => (p.scopeType === 'all' ? 'Storewide' : p.scopeType === 'category' ? `Category: ${p.categorySlug}` : `Product #${p.productId}`),
    },
    {
      key: 'window',
      label: 'Schedule',
      render: (p) => `${formatDate(p.startsAt)} → ${formatDate(p.endsAt)}`,
    },
    {
      key: 'isActive',
      label: 'Status',
      render: (p) => (
        <span className={`status-pill ${p.isActive ? 'status-pill--success' : 'status-pill--neutral'}`}>
          {p.isActive ? 'Active' : 'Paused'}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (p) => (
        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleToggle(p.id)}>
            <Power size={13} /> {p.isActive ? 'Pause' : 'Activate'}
          </button>
          <button type="button" className="btn btn-soft btn-sm" style={{ color: 'var(--color-danger)' }} onClick={() => handleDelete(p.id)}>
            <Trash2 size={13} />
          </button>
        </div>
      ),
    },
  ];

  return (
    <section className="admin-panel">
      <div className="admin-panel-header">
        <div>
          <span className="section-eyebrow" style={{ marginBottom: 4 }}>Seasonal Offers</span>
          <h2 className="admin-panel-title">Promotions &amp; Discount Management</h2>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setOpenCreate(true)}>
          <Plus size={15} /> Create Promotion
        </button>
      </div>

      <DataTable columns={columns} rows={promotions} emptyMessage="No promotional campaigns configured yet." />

      <AdminModal open={openCreate} onClose={() => setOpenCreate(false)} title="Create Promotional Campaign" subtitle="Discounts automatically reflect in customer pricing and checkout calculations.">
        <form onSubmit={handleCreate} style={{ display: 'grid', gap: 12 }}>
          <div className="form-field">
            <label className="form-label">Campaign Name *</label>
            <input className="form-input" value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} placeholder="e.g. Rose Season Glow Edit" required />
          </div>
          <div className="form-field">
            <label className="form-label">Description</label>
            <input className="form-input" value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} />
          </div>
          <div className="two-col-inputs">
            <div className="form-field">
              <label className="form-label">Discount Type</label>
              <select className="form-select" value={form.discountType} onChange={(e) => setForm((p) => ({ ...p, discountType: e.target.value }))}>
                <option value="percentage">Percentage (%)</option>
                <option value="fixed_php">Fixed PHP (₱)</option>
              </select>
            </div>
            <div className="form-field">
              <label className="form-label">Discount Value</label>
              <input type="number" min="1" max={form.discountType === 'percentage' ? 75 : 250} className="form-input" value={form.discountValue} onChange={(e) => setForm((p) => ({ ...p, discountValue: e.target.value }))} required />
            </div>
          </div>
          <div className="two-col-inputs">
            <div className="form-field">
              <label className="form-label">Scope</label>
              <select className="form-select" value={form.scopeType} onChange={(e) => setForm((p) => ({ ...p, scopeType: e.target.value }))}>
                <option value="all">Storewide</option>
                <option value="category">Specific Category</option>
                <option value="product">Specific Product</option>
              </select>
            </div>
            {form.scopeType === 'category' && (
              <div className="form-field">
                <label className="form-label">Eligible Category</label>
                <select className="form-select" value={form.categorySlug} onChange={(e) => setForm((p) => ({ ...p, categorySlug: e.target.value }))}>
                  {categories.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
                </select>
              </div>
            )}
            {form.scopeType === 'product' && (
              <div className="form-field">
                <label className="form-label">Eligible Product</label>
                <select className="form-select" value={form.productId} onChange={(e) => setForm((p) => ({ ...p, productId: e.target.value }))}>
                  <option value="">Select Product...</option>
                  {products.map((p) => <option key={p.id} value={p.id}>{p.name} ({formatCurrency(p.price)})</option>)}
                </select>
              </div>
            )}
          </div>
          <div className="two-col-inputs">
            <div className="form-field">
              <label className="form-label">Start Date</label>
              <input type="datetime-local" className="form-input" value={form.startsAt} onChange={(e) => setForm((p) => ({ ...p, startsAt: e.target.value }))} required />
            </div>
            <div className="form-field">
              <label className="form-label">Expiration Date</label>
              <input type="datetime-local" className="form-input" value={form.endsAt} onChange={(e) => setForm((p) => ({ ...p, endsAt: e.target.value }))} required />
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpenCreate(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary btn-sm">Launch Promotion</button>
          </div>
        </form>
      </AdminModal>
    </section>
  );
}
