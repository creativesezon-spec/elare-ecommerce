import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, Plus, Save, Trash2 } from 'lucide-react';
import { adminService } from '../../services/adminService';
import { useToast } from '../../context/ToastContext';
import BackButton from '../../components/common/BackButton';

const VIEW_LABELS = [
  'Front View',
  'Three-Quarter View',
  'Side View',
  'Back View',
  'Close-Up',
  'Lifestyle',
];

export default function ProductForm() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [categories, setCategories] = useState([]);
  const [media, setMedia] = useState([]);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    name: '',
    sku: '',
    categorySlug: 'face-makeup',
    brand: 'Elaré',
    productType: 'Color Cosmetics',
    status: 'active',
    shortDescription: '',
    fullDescription: '',
    ingredients: '',
    howToUse: '',
    shadeOrSize: '',
    variationsText: '',
    price: 249,
    originalPrice: '',
    costPrice: 120,
    stock: 25,
    lowStockThreshold: 10,
    isFeatured: false,
    isBestseller: false,
    isNewArrival: true,
    images: [{ url: '/images/products/velvet-silk-foundation.png', viewLabel: 'Front View' }],
  });

  useEffect(() => {
    Promise.all([
      adminService.getCategories(),
      adminService.getMedia('all').catch(() => ({ media: [] })),
      isEdit ? adminService.getProductDetail(id) : Promise.resolve(null),
    ])
      .then(([catRes, mediaRes, detailRes]) => {
        setCategories(catRes.categories || []);
        setMedia(mediaRes.media || []);
        if (detailRes?.product) {
          const p = detailRes.product;
          setForm({
            name: p.name,
            sku: p.sku || '',
            categorySlug: p.categorySlug,
            brand: p.brand || 'Elaré',
            productType: p.productType || 'Cosmetics',
            status: p.status || 'active',
            shortDescription: p.shortDescription || '',
            fullDescription: p.fullDescription || '',
            ingredients: p.ingredients || '',
            howToUse: p.howToUse || '',
            shadeOrSize: p.shadeOrSize || '',
            variationsText: (p.variations || [p.shadeOrSize]).join(', '),
            price: p.price,
            originalPrice: p.originalPrice ?? '',
            costPrice: p.costPrice ?? 120,
            stock: p.stock,
            lowStockThreshold: p.lowStockThreshold ?? 10,
            isFeatured: Boolean(p.isFeatured),
            isBestseller: Boolean(p.isBestseller),
            isNewArrival: Boolean(p.isNewArrival),
            images:
              p.images && p.images.length > 0
                ? p.images.map((im) => ({ url: im.url, viewLabel: im.viewLabel }))
                : [{ url: p.imageUrl, viewLabel: 'Front View' }],
          });
        }
      })
      .catch((err) => showToast(err.message || 'Could not load product details.', 'error'));
  }, [id, isEdit]);

  const setField = (key, val) => setForm((prev) => ({ ...prev, [key]: val }));

  const addImageSlot = () => {
    setForm((prev) => ({
      ...prev,
      images: [
        ...prev.images,
        {
          url: media[0]?.url || '/images/products/velvet-silk-foundation.png',
          viewLabel: VIEW_LABELS[prev.images.length % VIEW_LABELS.length],
        },
      ],
    }));
  };

  const moveImage = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= form.images.length) return;
    const next = [...form.images];
    [next[idx], next[target]] = [next[target], next[idx]];
    setField('images', next);
  };

  const removeImage = (idx) => {
    if (form.images.length <= 1) return;
    setField(
      'images',
      form.images.filter((_, i) => i !== idx)
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const numericPrice = Number(form.price);
    if (!Number.isFinite(numericPrice) || numericPrice < 149 || numericPrice > 499) {
      showToast('Selling price must be within ₱149 – ₱499.', 'error');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        ...form,
        price: numericPrice,
        originalPrice: form.originalPrice === '' ? null : Number(form.originalPrice),
        costPrice: Number(form.costPrice || 0),
        stock: Number.parseInt(form.stock, 10) || 0,
        lowStockThreshold: Number.parseInt(form.lowStockThreshold, 10) || 10,
        variations: form.variationsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        imageUrl: form.images[0]?.url || '/images/products/velvet-silk-foundation.png',
      };

      if (isEdit) {
        await adminService.updateProduct(id, payload);
        showToast('Product updated cleanly.', 'success');
      } else {
        await adminService.createProduct(payload);
        showToast('New product registered in catalog.', 'success');
      }
      navigate('/admin/products');
    } catch (err) {
      showToast(err.message || 'Could not save product.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="admin-panel">
      <BackButton fallbackTo="/admin/products" fallbackLabel="Back to Products" />

      <div className="admin-panel-header">
        <div>
          <span className="section-eyebrow" style={{ marginBottom: 4 }}>Catalog Record</span>
          <h2 className="admin-panel-title">{isEdit ? `Edit Product — ${form.name}` : 'Add New Product'}</h2>
        </div>
      </div>

      <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 22 }}>
        {/* Basic Info */}
        <div className="two-col-inputs">
          <div className="form-field">
            <label className="form-label">Product Name *</label>
            <input className="form-input" value={form.name} onChange={(e) => setField('name', e.target.value)} required />
          </div>
          <div className="form-field">
            <label className="form-label">SKU (auto-generated if blank)</label>
            <input className="form-input" value={form.sku} onChange={(e) => setField('sku', e.target.value)} />
          </div>
          <div className="form-field">
            <label className="form-label">Category *</label>
            <select className="form-select" value={form.categorySlug} onChange={(e) => setField('categorySlug', e.target.value)}>
              {categories.map((c) => (
                <option key={c.slug} value={c.slug}>{c.name}</option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label className="form-label">Product Status</label>
            <select className="form-select" value={form.status} onChange={(e) => setField('status', e.target.value)}>
              <option value="active">Active (Published)</option>
              <option value="draft">Draft</option>
              <option value="inactive">Inactive</option>
              <option value="out_of_stock">Out of Stock</option>
            </select>
          </div>
          <div className="form-field">
            <label className="form-label">Brand</label>
            <input className="form-input" value={form.brand} onChange={(e) => setField('brand', e.target.value)} />
          </div>
          <div className="form-field">
            <label className="form-label">Product Type</label>
            <input className="form-input" value={form.productType} onChange={(e) => setField('productType', e.target.value)} />
          </div>
        </div>

        {/* Pricing & Inventory */}
        <div className="two-col-inputs">
          <div className="form-field">
            <label className="form-label">Selling Price (₱149 – ₱499 PHP) *</label>
            <input
              type="number"
              min="149"
              max="499"
              step="1"
              className="form-input"
              value={form.price}
              onChange={(e) => setField('price', e.target.value)}
              required
            />
          </div>
          <div className="form-field">
            <label className="form-label">Original / Compare-at Price (PHP, optional)</label>
            <input
              type="number"
              min="150"
              className="form-input"
              value={form.originalPrice}
              onChange={(e) => setField('originalPrice', e.target.value)}
              placeholder="Leave blank if no compare-at discount"
            />
          </div>
          <div className="form-field">
            <label className="form-label">Cost Price (PHP, Staff Restricted)</label>
            <input
              type="number"
              min="0"
              className="form-input"
              value={form.costPrice}
              onChange={(e) => setField('costPrice', e.target.value)}
            />
          </div>
          <div className="form-field">
            <label className="form-label">Low-Stock Alert Threshold</label>
            <input
              type="number"
              min="1"
              className="form-input"
              value={form.lowStockThreshold}
              onChange={(e) => setField('lowStockThreshold', e.target.value)}
            />
          </div>
          {!isEdit && (
            <div className="form-field">
              <label className="form-label">Initial Stock Quantity</label>
              <input
                type="number"
                min="0"
                className="form-input"
                value={form.stock}
                onChange={(e) => setField('stock', e.target.value)}
              />
            </div>
          )}
          <div className="form-field">
            <label className="form-label">Primary Shade / Size *</label>
            <input
              className="form-input"
              value={form.shadeOrSize}
              onChange={(e) => setField('shadeOrSize', e.target.value)}
              placeholder="e.g. 30 ml / Shade 02 Petal Ivory"
              required
            />
          </div>
        </div>

        <div className="form-field">
          <label className="form-label">All Variations (comma-separated shades/sizes)</label>
          <input
            className="form-input"
            value={form.variationsText}
            onChange={(e) => setField('variationsText', e.target.value)}
            placeholder="01 Porcelain Petal, 02 Petal Ivory, 03 Warm Rose Beige"
          />
        </div>

        <div className="form-field">
          <label className="form-label">Short Description *</label>
          <input
            className="form-input"
            value={form.shortDescription}
            onChange={(e) => setField('shortDescription', e.target.value)}
            required
          />
        </div>

        <div className="form-field">
          <label className="form-label">Full Description</label>
          <textarea
            className="form-textarea"
            rows={3}
            value={form.fullDescription}
            onChange={(e) => setField('fullDescription', e.target.value)}
          />
        </div>

        <div className="two-col-inputs">
          <div className="form-field">
            <label className="form-label">Ingredients</label>
            <textarea
              className="form-textarea"
              rows={2}
              value={form.ingredients}
              onChange={(e) => setField('ingredients', e.target.value)}
            />
          </div>
          <div className="form-field">
            <label className="form-label">How to Use</label>
            <textarea
              className="form-textarea"
              rows={2}
              value={form.howToUse}
              onChange={(e) => setField('howToUse', e.target.value)}
            />
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18 }}>
          <label className="auth-checkbox-label">
            <input type="checkbox" checked={form.isFeatured} onChange={(e) => setField('isFeatured', e.target.checked)} />
            <span>Featured Essential</span>
          </label>
          <label className="auth-checkbox-label">
            <input type="checkbox" checked={form.isBestseller} onChange={(e) => setField('isBestseller', e.target.checked)} />
            <span>Best Seller</span>
          </label>
          <label className="auth-checkbox-label">
            <input type="checkbox" checked={form.isNewArrival} onChange={(e) => setField('isNewArrival', e.target.checked)} />
            <span>New Arrival</span>
          </label>
        </div>

        {/* Multi-Angle Product Image Gallery Builder */}
        <div style={{ border: '1px solid var(--color-card-border)', borderRadius: 'var(--radius-sm)', padding: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div>
              <strong>Multi-Angle Product Images (First image = Primary Product Image)</strong>
              <div style={{ fontSize: '0.78rem', color: 'var(--color-muted-text)' }}>
                Reorder angles or choose URLs from your Media Library.
              </div>
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={addImageSlot}>
              <Plus size={14} /> Add Angle
            </button>
          </div>

          <div style={{ display: 'grid', gap: 10 }}>
            {form.images.map((img, idx) => (
              <div
                key={idx}
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: 10,
                  padding: 10,
                  borderRadius: 10,
                  background: '#fff9fb',
                  border: '1px solid var(--color-subtle-border)',
                }}
              >
                <img
                  src={img.url}
                  alt=""
                  style={{ width: 44, height: 44, borderRadius: 6, objectFit: 'cover' }}
                />
                <select
                  className="form-select"
                  style={{ width: 170 }}
                  value={img.viewLabel}
                  onChange={(e) => {
                    const next = [...form.images];
                    next[idx] = { ...next[idx], viewLabel: e.target.value };
                    setField('images', next);
                  }}
                >
                  {VIEW_LABELS.map((v) => (
                    <option key={v} value={v}>{v}</option>
                  ))}
                </select>
                <input
                  className="form-input"
                  style={{ flex: 1, minWidth: 200 }}
                  value={img.url}
                  onChange={(e) => {
                    const next = [...form.images];
                    next[idx] = { ...next[idx], url: e.target.value };
                    setField('images', next);
                  }}
                  placeholder="/images/products/..."
                />
                {media.length > 0 && (
                  <select
                    className="form-select"
                    style={{ width: 180 }}
                    value=""
                    onChange={(e) => {
                      if (!e.target.value) return;
                      const next = [...form.images];
                      next[idx] = { ...next[idx], url: e.target.value };
                      setField('images', next);
                    }}
                  >
                    <option value="">Pick from Media...</option>
                    {media.map((m) => (
                      <option key={m.id} value={m.url}>{m.filename}</option>
                    ))}
                  </select>
                )}
                <button type="button" className="icon-btn" onClick={() => moveImage(idx, -1)} disabled={idx === 0} title="Move Up">
                  <ArrowUp size={15} />
                </button>
                <button type="button" className="icon-btn" onClick={() => moveImage(idx, 1)} disabled={idx === form.images.length - 1} title="Move Down">
                  <ArrowDown size={15} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => removeImage(idx)}
                  disabled={form.images.length <= 1}
                  title="Remove"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
          <button type="button" className="btn btn-secondary" onClick={() => navigate('/admin/products')}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            <Save size={16} /> {saving ? 'Saving...' : isEdit ? 'Save Product Changes' : 'Create Product'}
          </button>
        </div>
      </form>
    </section>
  );
}
