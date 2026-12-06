import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Edit3, Eye, Plus, Search, Trash2, Boxes } from 'lucide-react';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useToast } from '../../context/ToastContext';
import { adminService } from '../../services/adminService';
import { formatCurrency, formatDate } from '../../utils/formatters';
import DataTable from '../../components/admin/DataTable';
import AdminModal from '../../components/admin/AdminModal';

export default function Products() {
  const { hasPermission } = useAdminAuth();
  const { showToast } = useToast();

  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [status, setStatus] = useState('all');
  const [stockStatus, setStockStatus] = useState('all');
  const [sort, setSort] = useState('featured');
  const [loading, setLoading] = useState(true);

  const [stockModalProd, setStockModalProd] = useState(null);
  const [restockQty, setRestockQty] = useState(15);
  const [confirmDelete, setConfirmDelete] = useState(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [prodRes, catRes] = await Promise.all([
        adminService.getProducts({ category, search, status, stockStatus, sort }),
        adminService.getCategories(),
      ]);
      setProducts(prodRes.products || []);
      setCategories(catRes.categories || []);
    } catch (err) {
      showToast(err.message || 'Could not load products.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [category, search, status, stockStatus, sort]);

  const handleToggleActive = async (prod) => {
    const nextStatus = prod.status === 'active' ? 'inactive' : 'active';
    try {
      await adminService.updateProduct(prod.id, { status: nextStatus });
      showToast(`${prod.name} marked as ${nextStatus}.`, 'success');
      loadData();
    } catch (err) {
      showToast(err.message || 'Could not update product status.', 'error');
    }
  };

  const handleQuickRestock = async (e) => {
    e.preventDefault();
    if (!stockModalProd) return;
    try {
      const res = await adminService.restock({
        productId: stockModalProd.id,
        quantity: Number(restockQty),
        supplier: 'Quick Replenishment',
      });
      showToast(res.message, 'success');
      setStockModalProd(null);
      loadData();
    } catch (err) {
      showToast(err.message || 'Failed to add stock.', 'error');
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    try {
      const res = await adminService.deleteProduct(confirmDelete.id);
      showToast(res.message, 'info');
      setConfirmDelete(null);
      loadData();
    } catch (err) {
      showToast(err.message || 'Failed to delete product.', 'error');
    }
  };

  const canWriteProd = hasPermission('products.write');
  const canWriteInv = hasPermission('inventory.write');

  const columns = [
    {
      key: 'product',
      label: 'Product',
      render: (p) => (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <img
            src={p.imageUrl}
            alt={p.name}
            style={{ width: 42, height: 42, borderRadius: 8, objectFit: 'cover' }}
          />
          <div>
            <strong style={{ display: 'block' }}>{p.name}</strong>
            <span style={{ fontSize: '0.75rem', color: 'var(--color-muted-text)' }}>
              {p.shadeOrSize}
            </span>
          </div>
        </div>
      ),
    },
    { key: 'sku', label: 'SKU' },
    { key: 'categoryName', label: 'Category' },
    {
      key: 'price',
      label: 'Price (PHP)',
      render: (p) => (
        <div>
          <strong style={{ color: 'var(--color-deep-rose)' }}>{formatCurrency(p.price)}</strong>
          {p.originalPrice && (
            <div style={{ fontSize: '0.74rem', textDecoration: 'line-through', color: 'var(--color-muted-text)' }}>
              {formatCurrency(p.originalPrice)}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'stock',
      label: 'Available Stock',
      render: (p) => (
        <span
          className={`status-pill ${
            p.stock <= 0
              ? 'status-pill--danger'
              : p.stock <= p.lowStockThreshold
              ? 'status-pill--warning'
              : 'status-pill--success'
          }`}
        >
          {p.stock} units
        </span>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (p) => (
        <span
          className={`status-pill ${
            p.status === 'active'
              ? 'status-pill--success'
              : p.status === 'out_of_stock'
              ? 'status-pill--danger'
              : 'status-pill--neutral'
          }`}
        >
          {p.status}
        </span>
      ),
    },
    {
      key: 'createdAt',
      label: 'Date Added',
      render: (p) => formatDate(p.createdAt),
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (p) => (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <Link to={`/product/${p.slug}`} className="btn btn-soft btn-sm" title="View on Storefront">
            <Eye size={14} />
          </Link>
          {canWriteProd && (
            <Link to={`/admin/products/${p.id}/edit`} className="btn btn-secondary btn-sm" title="Edit Product">
              <Edit3 size={14} /> Edit
            </Link>
          )}
          {canWriteInv && (
            <button
              type="button"
              className="btn btn-soft btn-sm"
              onClick={() => {
                setRestockQty(15);
                setStockModalProd(p);
              }}
              title="Update Stock"
            >
              <Boxes size={14} /> Stock
            </button>
          )}
          {canWriteProd && (
            <>
              <button
                type="button"
                className="btn btn-soft btn-sm"
                onClick={() => handleToggleActive(p)}
              >
                {p.status === 'active' ? 'Deactivate' : 'Activate'}
              </button>
              <button
                type="button"
                className="btn btn-soft btn-sm"
                style={{ color: 'var(--color-danger)' }}
                onClick={() => setConfirmDelete(p)}
                title="Archive or Delete"
              >
                <Trash2 size={14} />
              </button>
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <section className="admin-panel">
      <div className="admin-panel-header">
        <div>
          <span className="section-eyebrow" style={{ marginBottom: 4 }}>Catalog Operations</span>
          <h2 className="admin-panel-title">Product Management</h2>
        </div>

        {canWriteProd && (
          <Link to="/admin/products/new" className="btn btn-primary btn-sm">
            <Plus size={16} /> Add New Product
          </Link>
        )}
      </div>

      <div className="admin-toolbar">
        <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
          <Search size={15} style={{ position: 'absolute', left: 12, top: 12, color: 'var(--color-muted-text)' }} />
          <input
            className="form-input"
            style={{ paddingLeft: 34 }}
            placeholder="Search by product name or SKU..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <select className="form-select" style={{ width: 'auto' }} value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="all">All Categories</option>
          {categories.map((c) => (
            <option key={c.slug} value={c.slug}>{c.name}</option>
          ))}
        </select>

        <select className="form-select" style={{ width: 'auto' }} value={stockStatus} onChange={(e) => setStockStatus(e.target.value)}>
          <option value="all">All Stock Levels</option>
          <option value="in_stock">In Stock</option>
          <option value="low_stock">Low Stock</option>
          <option value="out_of_stock">Out of Stock</option>
        </select>

        <select className="form-select" style={{ width: 'auto' }} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="all">All Published &amp; Drafts</option>
          <option value="active">Active</option>
          <option value="draft">Draft</option>
          <option value="inactive">Inactive</option>
          <option value="out_of_stock">Out of Stock</option>
          <option value="archived">Archived</option>
        </select>

        <select className="form-select" style={{ width: 'auto' }} value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="featured">Sort: Featured</option>
          <option value="price-asc">Price: Low to High</option>
          <option value="price-desc">Price: High to Low</option>
          <option value="newest">Newest First</option>
        </select>
      </div>

      {loading ? (
        <div className="skeleton-shimmer" style={{ height: 240, borderRadius: 'var(--radius-sm)' }} />
      ) : (
        <DataTable columns={columns} rows={products} pageSize={8} />
      )}

      {/* Quick Add Stock Modal */}
      <AdminModal
        open={Boolean(stockModalProd)}
        onClose={() => setStockModalProd(null)}
        title={`Replenish Stock — ${stockModalProd?.name || ''}`}
        subtitle={`Current stock: ${stockModalProd?.stock ?? 0} units • SKU: ${stockModalProd?.sku || ''}`}
      >
        <form onSubmit={handleQuickRestock}>
          <div className="form-field">
            <label className="form-label" htmlFor="quick-restock-qty">Incoming Units Added</label>
            <input
              id="quick-restock-qty"
              type="number"
              min="1"
              max="5000"
              className="form-input"
              value={restockQty}
              onChange={(e) => setRestockQty(e.target.value)}
              required
            />
          </div>
          <p style={{ fontSize: '0.84rem', color: 'var(--color-muted-text)' }}>
            Updated Stock Preview: <strong>{(stockModalProd?.stock ?? 0) + (Number(restockQty) || 0)} units</strong>
          </p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setStockModalProd(null)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary btn-sm">
              Confirm Restock
            </button>
          </div>
        </form>
      </AdminModal>

      {/* Delete / Archive Confirmation Modal */}
      <AdminModal
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        title="Confirm Product Removal"
        subtitle={`Are you sure you want to remove "${confirmDelete?.name}"? Products linked to past orders are automatically archived to preserve order history.`}
      >
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirmDelete(null)}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            style={{ background: 'var(--color-danger)' }}
            onClick={handleDelete}
          >
            Confirm Archive / Delete
          </button>
        </div>
      </AdminModal>
    </section>
  );
}
