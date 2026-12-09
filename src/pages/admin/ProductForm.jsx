import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, Palette, Plus, Save, Trash2, Upload } from 'lucide-react';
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

const FINISH_OPTIONS = [
  '',
  'Satin-Matte',
  'Matte',
  'Satin',
  'Glossy',
  'Shimmer',
  'Cream',
  'Powder',
  'Liquid',
  'Gel',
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
    swatchCompositionImage: '',
    images: [{ url: '/images/products/velvet-silk-foundation.png', viewLabel: 'Front View' }],
    variants: [],
  });
  const [confirmRemoveIdx, setConfirmRemoveIdx] = useState(null);
  const [placingVariantIdx, setPlacingVariantIdx] = useState(0);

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
            swatchCompositionImage: p.swatchCompositionImage || '',
            images:
              p.images && p.images.length > 0
                ? p.images.map((im) => ({ url: im.url, viewLabel: im.viewLabel }))
                : [{ url: p.imageUrl, viewLabel: 'Front View' }],
            variants: Array.isArray(p.variants)
              ? p.variants.map((v) => ({
                  id: v.id,
                  variantName: v.variantName || '',
                  shadeName: v.shadeName || '',
                  shadeDescription: v.shadeDescription || '',
                  sku: v.sku || '',
                  swatchColor: v.swatchColor || '#B65D78',
                  finishType: v.finishType || '',
                  price: v.price ?? '',
                  stock: v.stock ?? 0,
                  lowStockThreshold: v.lowStockThreshold ?? 8,
                  isActive: v.isActive !== false,
                  productImageUrl: v.productImageUrl || p.imageUrl,
                  swatchImageUrl: v.swatchImageUrl || '',
                  textureImageUrl: v.textureImageUrl || '',
                  applicationImageUrl: v.applicationImageUrl || '',
                  swatchPosX: v.swatchPosX ?? '',
                  swatchPosY: v.swatchPosY ?? '',
                  swatchAngle: v.swatchAngle ?? -42,
                }))
              : [],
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

  const addVariant = () => {
    setForm((prev) => ({
      ...prev,
      variants: [
        ...prev.variants,
        {
          id: null,
          variantName: '',
          shadeName: '',
          shadeDescription: '',
          sku: prev.sku ? `${prev.sku}-V${prev.variants.length + 1}` : '',
          swatchColor: '#B65D78',
          finishType: 'Satin-Matte',
          price: '',
          stock: 15,
          lowStockThreshold: 8,
          isActive: true,
          productImageUrl: prev.images[0]?.url || '',
          swatchImageUrl: '',
          textureImageUrl: '',
          applicationImageUrl: '',
          swatchPosX: '',
          swatchPosY: '',
          swatchAngle: -42,
        },
      ],
    }));
  };

  const updateVariantField = (idx, key, val) => {
    setForm((prev) => {
      const next = [...prev.variants];
      next[idx] = { ...next[idx], [key]: val };
      if (key === 'variantName' && !next[idx].shadeName) {
        next[idx].shadeName = val;
      }
      return { ...prev, variants: next };
    });
  };

  const handleUploadVariantImage = async (idx, fieldKey, file) => {
    if (!file) return;
    if (file.size > 2.5 * 1024 * 1024) {
      showToast('Please select an image under 2.5 MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await adminService.uploadMedia({
          filename: file.name,
          dataUrl: reader.result,
          folder: 'textures',
        });
        setMedia(res.media || []);
        if (res.uploadedUrl) {
          updateVariantField(idx, fieldKey, res.uploadedUrl);
        }
        showToast('Variant image uploaded cleanly.', 'success');
      } catch (err) {
        showToast(err.message || 'Image upload failed.', 'error');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleUploadComposition = async (file) => {
    if (!file) return;
    if (file.size > 2.5 * 1024 * 1024) {
      showToast('Please select an image under 2.5 MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await adminService.uploadMedia({
          filename: file.name,
          dataUrl: reader.result,
          folder: 'swatches',
        });
        setMedia(res.media || []);
        if (res.uploadedUrl) {
          setField('swatchCompositionImage', res.uploadedUrl);
        }
        showToast('Skin swatch composition uploaded cleanly.', 'success');
      } catch (err) {
        showToast(err.message || 'Upload failed.', 'error');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCompositionClick = (e) => {
    if (form.variants.length === 0) return;
    const targetIdx = Math.min(placingVariantIdx, form.variants.length - 1);
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = Number((((e.clientX - rect.left) / rect.width) * 100).toFixed(2));
    const yPct = Number((((e.clientY - rect.top) / rect.height) * 100).toFixed(2));
    setForm((prev) => {
      const next = [...prev.variants];
      next[targetIdx] = {
        ...next[targetIdx],
        swatchPosX: Math.min(96, Math.max(4, xPct)),
        swatchPosY: Math.min(96, Math.max(4, yPct)),
      };
      return { ...prev, variants: next };
    });
    showToast(
      `Placed "${form.variants[targetIdx]?.shadeName || form.variants[targetIdx]?.variantName}" label at (${xPct}%, ${yPct}%).`,
      'info'
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const numericPrice = Number(form.price);
    if (!Number.isFinite(numericPrice) || numericPrice < 149 || numericPrice > 499) {
      showToast('Selling price must be within ₱149 – ₱499.', 'error');
      return;
    }

    for (const v of form.variants) {
      if (!v.variantName.trim() || !v.shadeName.trim()) {
        showToast('Every variant requires a Variant Name and Shade Name.', 'error');
        return;
      }
      if (v.price !== '' && v.price !== null) {
        const vp = Number(v.price);
        if (!Number.isFinite(vp) || vp < 149 || vp > 499) {
          showToast(`Variant "${v.variantName}" price must be ₱149 – ₱499.`, 'error');
          return;
        }
      }
      if (v.isActive && form.status === 'active' && !v.productImageUrl && !v.textureImageUrl) {
        showToast(
          `Active variant "${v.variantName}" needs a variant product or texture image before publishing.`,
          'error'
        );
        return;
      }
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
        variations:
          form.variants.length > 0
            ? form.variants.map((v) => v.variantName.trim())
            : form.variationsText
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean),
        variants: form.variants.map((v) => ({
          ...v,
          price: v.price === '' || v.price === null ? null : Number(v.price),
          stock: Math.max(0, Number.parseInt(v.stock, 10) || 0),
          lowStockThreshold: Math.max(1, Number.parseInt(v.lowStockThreshold, 10) || 8),
        })),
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

        {/* Skin-Swatch Composition Studio */}
        <div className="admin-panel" style={{ background: '#fffdfd', padding: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 10 }}>
            <div>
              <strong>Skin-Based Swatch Composition &amp; Live Shade Labels</strong>
              <div style={{ fontSize: '0.78rem', color: 'var(--color-muted-text)' }}>
                Upload an unmarked forearm skin swatch photograph, select a shade below, then click directly on the stroke to position its dynamic HTML/SVG label.
              </div>
            </div>
            <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
              <Upload size={14} /> Upload Composition Image
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleUploadComposition(f);
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 14, alignItems: 'center' }}>
            <input
              className="form-input"
              style={{ flex: 1, minWidth: 220 }}
              value={form.swatchCompositionImage}
              onChange={(e) => setField('swatchCompositionImage', e.target.value)}
              placeholder="/images/swatches/swatch-comp-..."
            />
            {media.length > 0 && (
              <select
                className="form-select"
                style={{ width: 220 }}
                value=""
                onChange={(e) => {
                  if (e.target.value) setField('swatchCompositionImage', e.target.value);
                }}
              >
                <option value="">Choose from Media Library...</option>
                {media.map((m) => (
                  <option key={m.id} value={m.url}>
                    {m.folder ? `[${m.folder}] ` : ''}{m.filename}
                  </option>
                ))}
              </select>
            )}
            {form.swatchCompositionImage && (
              <button
                type="button"
                className="btn btn-soft btn-sm"
                onClick={() => setField('swatchCompositionImage', '')}
              >
                Remove Composition
              </button>
            )}
          </div>

          {form.swatchCompositionImage && (
            <div className="two-col-detail" style={{ alignItems: 'start', gap: 18 }}>
              <div>
                <div
                  onClick={handleCompositionClick}
                  style={{
                    position: 'relative',
                    aspectRatio: '1',
                    maxWidth: 420,
                    borderRadius: 16,
                    overflow: 'hidden',
                    cursor: form.variants.length > 0 ? 'crosshair' : 'default',
                    border: '1.5px solid var(--color-card-border)',
                  }}
                  title="Click directly on a pigment stroke to position the active shade label"
                >
                  <img
                    src={form.swatchCompositionImage}
                    alt="Admin Swatch Composition Preview"
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  />
                  {form.variants.map((v, idx) =>
                    v.swatchPosX !== '' &&
                    v.swatchPosX !== null &&
                    v.swatchPosY !== '' &&
                    v.swatchPosY !== null ? (
                      <div
                        key={v.id || `overlay-${idx}`}
                        style={{
                          position: 'absolute',
                          left: `${v.swatchPosX}%`,
                          top: `${v.swatchPosY}%`,
                          transform: `translate(-50%, -50%) rotate(${Number(v.swatchAngle ?? -42)}deg)`,
                          padding: '3px 10px',
                          borderRadius: 999,
                          background: idx === placingVariantIdx ? 'rgba(129, 58, 84, 0.86)' : 'rgba(48, 35, 42, 0.56)',
                          color: '#fff',
                          fontSize: '0.78rem',
                          fontWeight: 600,
                          whiteSpace: 'nowrap',
                          pointerEvents: 'none',
                          border: idx === placingVariantIdx ? '1.5px solid #fff' : '1px solid rgba(255,255,255,0.45)',
                        }}
                      >
                        {v.shadeName || v.variantName || `Shade #${idx + 1}`}
                      </div>
                    ) : null
                  )}
                </div>
              </div>

              <div style={{ display: 'grid', gap: 10 }}>
                <div className="form-field">
                  <label className="form-label">Select Shade to Position on Image</label>
                  <select
                    className="form-select"
                    value={Math.min(placingVariantIdx, Math.max(0, form.variants.length - 1))}
                    onChange={(e) => setPlacingVariantIdx(Number(e.target.value))}
                    disabled={form.variants.length === 0}
                  >
                    {form.variants.length === 0 ? (
                      <option value={0}>Add a variant below first</option>
                    ) : (
                      form.variants.map((v, idx) => (
                        <option key={v.id || idx} value={idx}>
                          #{idx + 1} — {v.shadeName || v.variantName || 'Untitled Shade'}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                {form.variants[placingVariantIdx] && (
                  <div className="two-col-inputs">
                    <div className="form-field">
                      <label className="form-label">Label X (%) / Y (%)</label>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <input
                          type="number"
                          step="0.5"
                          min="2"
                          max="98"
                          className="form-input"
                          value={form.variants[placingVariantIdx].swatchPosX}
                          onChange={(e) => updateVariantField(placingVariantIdx, 'swatchPosX', e.target.value)}
                          placeholder="X %"
                        />
                        <input
                          type="number"
                          step="0.5"
                          min="2"
                          max="98"
                          className="form-input"
                          value={form.variants[placingVariantIdx].swatchPosY}
                          onChange={(e) => updateVariantField(placingVariantIdx, 'swatchPosY', e.target.value)}
                          placeholder="Y %"
                        />
                      </div>
                    </div>
                    <div className="form-field">
                      <label className="form-label">Stroke Angle (deg)</label>
                      <input
                        type="number"
                        step="1"
                        min="-90"
                        max="90"
                        className="form-input"
                        value={form.variants[placingVariantIdx].swatchAngle}
                        onChange={(e) => updateVariantField(placingVariantIdx, 'swatchAngle', e.target.value)}
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Product Variants, Swatches & Texture Previews */}
        <div className="admin-panel" style={{ background: '#fffdfd', padding: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
            <div>
              <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <Palette size={16} color="var(--color-deep-rose)" />
                Product Variants, Shade Swatches &amp; Texture Previews ({form.variants.length})
              </strong>
              <div style={{ fontSize: '0.78rem', color: 'var(--color-muted-text)' }}>
                Manage shade names, SKUs, swatch colors, finish labels, variant-specific stock, and macro texture images.
              </div>
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={addVariant}>
              <Plus size={14} /> Add Shade / Variant
            </button>
          </div>

          {form.variants.length === 0 ? (
            <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--color-muted-text)' }}>
              No individual shade variants configured yet. Click &ldquo;Add Shade / Variant&rdquo; to attach color swatches and texture close-ups.
            </p>
          ) : (
            <div style={{ display: 'grid', gap: 14 }}>
              {form.variants.map((v, idx) => (
                <div
                  key={v.id || `new-${idx}`}
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    border: '1px solid var(--color-card-border)',
                    background: v.isActive ? '#fff9fb' : '#f7f4f5',
                    display: 'grid',
                    gap: 12,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: '50%',
                          background: v.swatchColor || '#B65D78',
                          border: '2px solid #fff',
                          boxShadow: '0 0 0 1px rgba(129,58,84,0.35)',
                          display: 'inline-block',
                        }}
                      />
                      <strong>{v.variantName || `New Variant #${idx + 1}`}</strong>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.82rem' }}>
                        <input
                          type="checkbox"
                          checked={v.isActive}
                          onChange={(e) => updateVariantField(idx, 'isActive', e.target.checked)}
                        />
                        Active
                      </label>
                    </div>

                    {confirmRemoveIdx === idx ? (
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => {
                            setField('variants', form.variants.filter((_, i) => i !== idx));
                            setConfirmRemoveIdx(null);
                          }}
                        >
                          Confirm Remove
                        </button>
                        <button
                          type="button"
                          className="btn btn-soft btn-sm"
                          onClick={() => setConfirmRemoveIdx(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        onClick={() => setConfirmRemoveIdx(idx)}
                      >
                        <Trash2 size={14} /> Remove
                      </button>
                    )}
                  </div>

                  <div className="two-col-inputs">
                    <div className="form-field">
                      <label className="form-label">Variant Name *</label>
                      <input
                        className="form-input"
                        value={v.variantName}
                        onChange={(e) => updateVariantField(idx, 'variantName', e.target.value)}
                        placeholder="e.g. #104 Rosewood Whisper"
                        required
                      />
                    </div>
                    <div className="form-field">
                      <label className="form-label">Shade Name *</label>
                      <input
                        className="form-input"
                        value={v.shadeName}
                        onChange={(e) => updateVariantField(idx, 'shadeName', e.target.value)}
                        placeholder="e.g. Rosewood Whisper"
                        required
                      />
                    </div>
                  </div>

                  <div className="two-col-inputs">
                    <div className="form-field">
                      <label className="form-label">Variant SKU</label>
                      <input
                        className="form-input"
                        value={v.sku}
                        onChange={(e) => updateVariantField(idx, 'sku', e.target.value)}
                        placeholder="e.g. ELR-LIP-104"
                      />
                    </div>
                    <div className="form-field">
                      <label className="form-label">Finish Type</label>
                      <select
                        className="form-select"
                        value={v.finishType}
                        onChange={(e) => updateVariantField(idx, 'finishType', e.target.value)}
                      >
                        {FINISH_OPTIONS.map((opt) => (
                          <option key={opt || 'none'} value={opt}>
                            {opt || 'None / Standard'}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="two-col-inputs">
                    <div className="form-field">
                      <label className="form-label">Swatch Color Indicator</label>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <input
                          type="color"
                          value={v.swatchColor || '#B65D78'}
                          onChange={(e) => updateVariantField(idx, 'swatchColor', e.target.value)}
                          style={{ width: 46, height: 40, borderRadius: 8, border: '1px solid var(--color-card-border)', cursor: 'pointer' }}
                        />
                        <input
                          className="form-input"
                          value={v.swatchColor}
                          onChange={(e) => updateVariantField(idx, 'swatchColor', e.target.value)}
                          placeholder="#B65D78"
                        />
                      </div>
                    </div>
                    <div className="two-col-inputs">
                      <div className="form-field">
                        <label className="form-label">Variant Stock *</label>
                        <input
                          type="number"
                          min="0"
                          className="form-input"
                          value={v.stock}
                          onChange={(e) => updateVariantField(idx, 'stock', e.target.value)}
                        />
                      </div>
                      <div className="form-field">
                        <label className="form-label">Variant Price (₱, optional)</label>
                        <input
                          type="number"
                          min="149"
                          max="499"
                          step="1"
                          className="form-input"
                          value={v.price}
                          onChange={(e) => updateVariantField(idx, 'price', e.target.value)}
                          placeholder="Inherit"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="form-field">
                    <label className="form-label">Factual Shade Description</label>
                    <input
                      className="form-input"
                      value={v.shadeDescription}
                      onChange={(e) => updateVariantField(idx, 'shadeDescription', e.target.value)}
                      placeholder="Concise description matching verified shade tones"
                    />
                  </div>

                  {/* Variant Assets: Main Variant Photo, Swatch Close-Up, Texture Close-Up, Application Image */}
                  <div className="two-col-inputs">
                    {[
                      { key: 'productImageUrl', label: 'Main Variant Product Image' },
                      { key: 'swatchImageUrl', label: 'Swatch Close-Up Image' },
                      { key: 'textureImageUrl', label: 'Texture Preview Image' },
                      { key: 'applicationImageUrl', label: 'Application / Lifestyle Image' },
                    ].map((asset) => (
                      <div key={asset.key} className="form-field" style={{ background: '#fff', padding: 10, borderRadius: 10, border: '1px solid var(--color-subtle-border)' }}>
                        <label className="form-label">{asset.label}</label>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                          {v[asset.key] ? (
                            <img
                              src={v[asset.key]}
                              alt=""
                              style={{ width: 42, height: 42, borderRadius: 8, objectFit: 'cover', border: '1px solid var(--color-card-border)' }}
                            />
                          ) : (
                            <div style={{ width: 42, height: 42, borderRadius: 8, background: 'var(--color-light-pink)', flexShrink: 0 }} />
                          )}
                          <input
                            className="form-input"
                            value={v[asset.key]}
                            onChange={(e) => updateVariantField(idx, asset.key, e.target.value)}
                            placeholder="/images/textures/..."
                          />
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                          {media.length > 0 && (
                            <select
                              className="form-select"
                              style={{ flex: 1, minWidth: 130 }}
                              value=""
                              onChange={(e) => {
                                if (e.target.value) updateVariantField(idx, asset.key, e.target.value);
                              }}
                            >
                              <option value="">Choose from Media...</option>
                              {media.map((m) => (
                                <option key={m.id} value={m.url}>
                                  {m.folder ? `[${m.folder}] ` : ''}{m.filename}
                                </option>
                              ))}
                            </select>
                          )}
                          <label className="btn btn-soft btn-sm" style={{ cursor: 'pointer' }}>
                            <Upload size={13} /> Upload
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              style={{ display: 'none' }}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) handleUploadVariantImage(idx, asset.key, file);
                                e.target.value = '';
                              }}
                            />
                          </label>
                          {v[asset.key] && (
                            <button
                              type="button"
                              className="btn btn-soft btn-sm"
                              onClick={() => updateVariantField(idx, asset.key, '')}
                            >
                              Clear
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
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
