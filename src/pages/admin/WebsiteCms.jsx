import { useEffect, useState } from 'react';
import { Plus, Save, Trash2, Upload } from 'lucide-react';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useSiteConfig } from '../../context/SiteConfigContext';
import { useToast } from '../../context/ToastContext';
import { adminService } from '../../services/adminService';

export default function WebsiteCms({ initialTab = 'content' }) {
  const { hasPermission } = useAdminAuth();
  const { reloadSiteConfig } = useSiteConfig();
  const { showToast } = useToast();

  const [tab, setTab] = useState(initialTab);
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const [sections, setSections] = useState({});
  const [categories, setCategories] = useState([]);
  const [collections, setCollections] = useState([]);
  const [products, setProducts] = useState([]);
  const [media, setMedia] = useState([]);
  const [cloudinaryConfigured, setCloudinaryConfigured] = useState(true);
  const [mediaError, setMediaError] = useState('');
  const [busy, setBusy] = useState(false);

  const [newCat, setNewCat] = useState({
    name: '',
    description: '',
    imageUrl: '/images/products/petal-veil-blush.png',
    displayOrder: 7,
  });

  const [newCol, setNewCol] = useState({
    title: '',
    description: '',
    imageUrl: '/images/banners/promo-collection.png',
    displayOrder: 5,
    productIds: [],
  });

  const loadAll = async () => {
    try {
      const [cmsRes, catRes, colRes, prodRes, mediaRes] = await Promise.all([
        adminService.getCms().catch(() => ({ sections: {} })),
        adminService.getCategories().catch(() => ({ categories: [] })),
        adminService.getCollections().catch(() => ({ collections: [] })),
        adminService.getProducts().catch(() => ({ products: [] })),
        adminService.getMedia('all').catch(() => ({ media: [] })),
      ]);
      setSections(cmsRes.sections || {});
      setCategories(catRes.categories || []);
      setCollections(colRes.collections || []);
      setProducts(prodRes.products || []);
      setMedia(mediaRes.media || []);
      if (typeof mediaRes.cloudinaryConfigured === 'boolean') {
        setCloudinaryConfigured(mediaRes.cloudinaryConfigured);
      }
    } catch (err) {
      showToast(err.message || 'Could not load CMS workspace.', 'error');
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const saveCmsSection = async (key) => {
    setBusy(true);
    try {
      const s = sections[key];
      const res = await adminService.updateCmsSection(key, {
        title: s.title,
        subtitle: s.subtitle,
        body: s.body,
        imageUrl: s.imageUrl,
        payload: s.payload,
        isActive: s.isActive,
      });
      setSections(res.sections || {});
      await reloadSiteConfig();
      showToast(`CMS "${key}" section published to storefront.`, 'success');
    } catch (err) {
      showToast(err.message || 'Could not save CMS section.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const updateSectionField = (key, field, value) => {
    setSections((prev) => ({
      ...prev,
      [key]: { ...(prev[key] || {}), [field]: value },
    }));
  };

  const handleMediaUpload = async (e) => {
    const inputEl = e.target;
    const file = inputEl.files?.[0];
    if (!file) return;
    setMediaError('');
    if (file.size > 2.5 * 1024 * 1024) {
      const msg = 'Please select an image under 2.5 MB.';
      setMediaError(msg);
      showToast(msg, 'error');
      inputEl.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => {
      const msg = `Could not read ${file.name}. Please choose another image file.`;
      setMediaError(msg);
      showToast(msg, 'error');
      inputEl.value = '';
    };
    reader.onload = async () => {
      try {
        const res = await adminService.uploadMedia({
          filename: file.name,
          dataUrl: reader.result,
          folder: 'uploads',
        });
        setMedia(res.media || []);
        setMediaError('');
        showToast(`${file.name} uploaded securely to Media Library.`, 'success');
      } catch (err) {
        const msg = err.message || 'Media upload failed.';
        setMediaError(msg);
        showToast(msg, 'error');
      } finally {
        inputEl.value = '';
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveCategory = async (cat) => {
    try {
      const res = await adminService.updateCategory(cat.id, {
        name: cat.name,
        description: cat.description,
        imageUrl: cat.image_url,
        displayOrder: cat.display_order,
        isActive: cat.is_active,
      });
      setCategories(res.categories || []);
      await reloadSiteConfig();
      showToast(`${cat.name} saved.`, 'success');
    } catch (err) {
      showToast(err.message || 'Could not save category.', 'error');
    }
  };

  const handleCreateCategory = async (e) => {
    e.preventDefault();
    try {
      const res = await adminService.createCategory(newCat);
      setCategories(res.categories || []);
      setNewCat({ name: '', description: '', imageUrl: '/images/products/petal-veil-blush.png', displayOrder: 7 });
      await reloadSiteConfig();
      showToast('New category created.', 'success');
    } catch (err) {
      showToast(err.message || 'Failed to create category.', 'error');
    }
  };

  const handleSaveCollection = async (col) => {
    try {
      const res = await adminService.updateCollection(col.id, col);
      setCollections(res.collections || []);
      await reloadSiteConfig();
      showToast(`${col.title} updated.`, 'success');
    } catch (err) {
      showToast(err.message || 'Could not save collection.', 'error');
    }
  };

  const handleCreateCollection = async (e) => {
    e.preventDefault();
    try {
      const res = await adminService.createCollection(newCol);
      setCollections(res.collections || []);
      setNewCol({ title: '', description: '', imageUrl: '/images/banners/promo-collection.png', displayOrder: 5, productIds: [] });
      await reloadSiteConfig();
      showToast('New collection published.', 'success');
    } catch (err) {
      showToast(err.message || 'Failed to create collection.', 'error');
    }
  };

  const canWriteCms = hasPermission('cms.write');
  const hero = sections.hero || {};
  const philo = sections.philosophy || {};
  const contact = sections.contact_info || {};
  const atelier = sections.signature_atelier || {};
  const atelierSlides = atelier.payload?.slides || [];

  return (
    <section className="admin-panel">
      <div className="admin-panel-header">
        <div>
          <span className="section-eyebrow" style={{ marginBottom: 4 }}>Storefront Publishing</span>
          <h2 className="admin-panel-title">Website Content Management System (CMS)</h2>
        </div>

        <div className="filter-pills">
          {[
            { id: 'content', label: 'Homepage & Philosophy' },
            { id: 'atelier', label: 'Signature Atelier' },
            { id: 'categories', label: 'Categories' },
            { id: 'collections', label: 'Collections' },
            { id: 'media', label: 'Media Library' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              className={`filter-pill ${tab === t.id ? 'active' : ''}`}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'content' && (
        <div style={{ display: 'grid', gap: 22 }}>
          <div style={{ border: '1px solid var(--color-subtle-border)', borderRadius: 'var(--radius-sm)', padding: 18 }}>
            <h3 style={{ margin: '0 0 12px', fontSize: '1.1rem' }}>Homepage Hero &amp; Welcome Copy</h3>
            <div className="two-col-inputs">
              <div className="form-field">
                <label className="form-label">Hero Badge / Subtitle</label>
                <input className="form-input" value={hero.subtitle || ''} onChange={(e) => updateSectionField('hero', 'subtitle', e.target.value)} />
              </div>
              <div className="form-field">
                <label className="form-label">Hero Headline</label>
                <input className="form-input" value={hero.title || ''} onChange={(e) => updateSectionField('hero', 'title', e.target.value)} />
              </div>
            </div>
            <div className="form-field">
              <label className="form-label">Hero Supporting Copy</label>
              <textarea className="form-textarea" rows={2} value={hero.body || ''} onChange={(e) => updateSectionField('hero', 'body', e.target.value)} />
            </div>
            {canWriteCms && (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => saveCmsSection('hero')} disabled={busy}>
                <Save size={14} /> Save Homepage Hero
              </button>
            )}
          </div>

          <div style={{ border: '1px solid var(--color-subtle-border)', borderRadius: 'var(--radius-sm)', padding: 18 }}>
            <h3 style={{ margin: '0 0 12px', fontSize: '1.1rem' }}>Our Philosophy &amp; Brand Story</h3>
            <div className="two-col-inputs">
              <div className="form-field">
                <label className="form-label">Section Heading</label>
                <input className="form-input" value={philo.title || ''} onChange={(e) => updateSectionField('philosophy', 'title', e.target.value)} />
              </div>
              <div className="form-field">
                <label className="form-label">Campaign Image URL</label>
                <input className="form-input" value={philo.imageUrl || ''} onChange={(e) => updateSectionField('philosophy', 'imageUrl', e.target.value)} />
              </div>
            </div>
            <div className="form-field">
              <label className="form-label">Primary Story Paragraph</label>
              <textarea className="form-textarea" rows={3} value={philo.body || ''} onChange={(e) => updateSectionField('philosophy', 'body', e.target.value)} />
            </div>
            {canWriteCms && (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => saveCmsSection('philosophy')} disabled={busy}>
                <Save size={14} /> Save Our Philosophy
              </button>
            )}
          </div>

          <div style={{ border: '1px solid var(--color-subtle-border)', borderRadius: 'var(--radius-sm)', padding: 18 }}>
            <h3 style={{ margin: '0 0 12px', fontSize: '1.1rem' }}>Contact &amp; Concierge Details</h3>
            <div className="two-col-inputs">
              <div className="form-field">
                <label className="form-label">Contact Heading</label>
                <input className="form-input" value={contact.title || ''} onChange={(e) => updateSectionField('contact_info', 'title', e.target.value)} />
              </div>
              <div className="form-field">
                <label className="form-label">Concierge Email</label>
                <input
                  className="form-input"
                  value={contact.payload?.email || ''}
                  onChange={(e) =>
                    updateSectionField('contact_info', 'payload', { ...(contact.payload || {}), email: e.target.value })
                  }
                />
              </div>
              <div className="form-field">
                <label className="form-label">Atelier Hours</label>
                <input
                  className="form-input"
                  value={contact.payload?.hours || ''}
                  onChange={(e) =>
                    updateSectionField('contact_info', 'payload', { ...(contact.payload || {}), hours: e.target.value })
                  }
                />
              </div>
              <div className="form-field">
                <label className="form-label">Studio Address</label>
                <input
                  className="form-input"
                  value={contact.payload?.address || ''}
                  onChange={(e) =>
                    updateSectionField('contact_info', 'payload', { ...(contact.payload || {}), address: e.target.value })
                  }
                />
              </div>
            </div>
            {canWriteCms && (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => saveCmsSection('contact_info')} disabled={busy}>
                <Save size={14} /> Save Contact Info
              </button>
            )}
          </div>
        </div>
      )}

      {tab === 'atelier' && (
        <div style={{ display: 'grid', gap: 16 }}>
          <label className="auth-checkbox-label">
            <input
              type="checkbox"
              checked={atelier.isActive ?? true}
              onChange={(e) => updateSectionField('signature_atelier', 'isActive', e.target.checked)}
            />
            <span>Signature Atelier Showcase Active on Storefront</span>
          </label>

          {atelierSlides.map((s, idx) => (
            <div
              key={s.id || idx}
              style={{
                padding: 14,
                borderRadius: 'var(--radius-sm)',
                border: '1px solid var(--color-subtle-border)',
                background: '#fff9fb',
                display: 'grid',
                gap: 10,
              }}
            >
              <div className="two-col-inputs">
                <div className="form-field">
                  <label className="form-label">Slide #{idx + 1} Product Name</label>
                  <input
                    className="form-input"
                    value={s.productName || ''}
                    onChange={(e) => {
                      const nextSlides = [...atelierSlides];
                      nextSlides[idx] = { ...s, productName: e.target.value };
                      updateSectionField('signature_atelier', 'payload', { ...atelier.payload, slides: nextSlides });
                    }}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">Target Product Slug</label>
                  <input
                    className="form-input"
                    value={s.slug || ''}
                    onChange={(e) => {
                      const nextSlides = [...atelierSlides];
                      nextSlides[idx] = { ...s, slug: e.target.value };
                      updateSectionField('signature_atelier', 'payload', { ...atelier.payload, slides: nextSlides });
                    }}
                  />
                </div>
              </div>
              <div className="form-field">
                <label className="form-label">Description</label>
                <input
                  className="form-input"
                  value={s.description || ''}
                  onChange={(e) => {
                    const nextSlides = [...atelierSlides];
                    nextSlides[idx] = { ...s, description: e.target.value };
                    updateSectionField('signature_atelier', 'payload', { ...atelier.payload, slides: nextSlides });
                  }}
                />
              </div>
            </div>
          ))}

          {canWriteCms && (
            <div>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => saveCmsSection('signature_atelier')} disabled={busy}>
                <Save size={14} /> Save Signature Atelier
              </button>
            </div>
          )}
        </div>
      )}

      {tab === 'categories' && (
        <div style={{ display: 'grid', gap: 18 }}>
          <div style={{ display: 'grid', gap: 12 }}>
            {categories.map((cat, idx) => (
              <div
                key={cat.id}
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: 10,
                  padding: 12,
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--color-subtle-border)',
                }}
              >
                <img src={cat.image_url} alt="" style={{ width: 46, height: 46, borderRadius: 8, objectFit: 'cover' }} />
                <input
                  className="form-input"
                  style={{ width: 170 }}
                  value={cat.name}
                  onChange={(e) => {
                    const next = [...categories];
                    next[idx] = { ...cat, name: e.target.value };
                    setCategories(next);
                  }}
                />
                <input
                  className="form-input"
                  style={{ flex: 1, minWidth: 200 }}
                  value={cat.description}
                  onChange={(e) => {
                    const next = [...categories];
                    next[idx] = { ...cat, description: e.target.value };
                    setCategories(next);
                  }}
                />
                <input
                  type="number"
                  className="form-input"
                  style={{ width: 70 }}
                  value={cat.display_order}
                  onChange={(e) => {
                    const next = [...categories];
                    next[idx] = { ...cat, display_order: Number(e.target.value) };
                    setCategories(next);
                  }}
                />
                <label className="auth-checkbox-label">
                  <input
                    type="checkbox"
                    checked={Boolean(cat.is_active)}
                    onChange={(e) => {
                      const next = [...categories];
                      next[idx] = { ...cat, is_active: e.target.checked ? 1 : 0 };
                      setCategories(next);
                    }}
                  />
                  <span>Active</span>
                </label>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleSaveCategory(cat)}>
                  Save
                </button>
              </div>
            ))}
          </div>

          <form onSubmit={handleCreateCategory} style={{ padding: 16, background: '#fff9fb', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-card-border)' }}>
            <strong style={{ display: 'block', marginBottom: 10 }}>Create New Category</strong>
            <div className="two-col-inputs">
              <input className="form-input" placeholder="Category Name" value={newCat.name} onChange={(e) => setNewCat((p) => ({ ...p, name: e.target.value }))} required />
              <input className="form-input" placeholder="Image URL" value={newCat.imageUrl} onChange={(e) => setNewCat((p) => ({ ...p, imageUrl: e.target.value }))} />
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
              <input className="form-input" style={{ flex: 1 }} placeholder="Description" value={newCat.description} onChange={(e) => setNewCat((p) => ({ ...p, description: e.target.value }))} required />
              <button type="submit" className="btn btn-primary btn-sm">
                <Plus size={14} /> Add Category
              </button>
            </div>
          </form>
        </div>
      )}

      {tab === 'collections' && (
        <div style={{ display: 'grid', gap: 16 }}>
          {collections.map((col, idx) => (
            <div
              key={col.id}
              style={{
                padding: 14,
                borderRadius: 'var(--radius-sm)',
                border: '1px solid var(--color-subtle-border)',
                display: 'grid',
                gap: 10,
              }}
            >
              <div className="two-col-inputs">
                <input
                  className="form-input"
                  value={col.title}
                  onChange={(e) => {
                    const next = [...collections];
                    next[idx] = { ...col, title: e.target.value };
                    setCollections(next);
                  }}
                />
                <input
                  className="form-input"
                  value={col.imageUrl}
                  onChange={(e) => {
                    const next = [...collections];
                    next[idx] = { ...col, imageUrl: e.target.value };
                    setCollections(next);
                  }}
                />
              </div>
              <input
                className="form-input"
                value={col.description}
                onChange={(e) => {
                  const next = [...collections];
                  next[idx] = { ...col, description: e.target.value };
                  setCollections(next);
                }}
              />
              <div>
                <span style={{ fontSize: '0.78rem', fontWeight: 600, display: 'block', marginBottom: 6 }}>
                  Assigned Products (optional custom selection):
                </span>
                <div className="filter-pills">
                  {products.slice(0, 12).map((p) => {
                    const checked = (col.productIds || []).includes(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        className={`filter-pill ${checked ? 'active' : ''}`}
                        onClick={() => {
                          const nextIds = checked
                            ? col.productIds.filter((x) => x !== p.id)
                            : [...(col.productIds || []), p.id];
                          const next = [...collections];
                          next[idx] = { ...col, productIds: nextIds };
                          setCollections(next);
                        }}
                      >
                        {p.name}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label className="auth-checkbox-label">
                  <input
                    type="checkbox"
                    checked={col.isActive}
                    onChange={(e) => {
                      const next = [...collections];
                      next[idx] = { ...col, isActive: e.target.checked };
                      setCollections(next);
                    }}
                  />
                  <span>Active Collection</span>
                </label>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => handleSaveCollection(col)}>
                  <Save size={14} /> Save Collection
                </button>
              </div>
            </div>
          ))}

          <form onSubmit={handleCreateCollection} style={{ padding: 16, background: '#fff9fb', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-card-border)' }}>
            <strong style={{ display: 'block', marginBottom: 10 }}>Create New Collection</strong>
            <div className="two-col-inputs">
              <input className="form-input" placeholder="Collection Title" value={newCol.title} onChange={(e) => setNewCol((p) => ({ ...p, title: e.target.value }))} required />
              <input className="form-input" placeholder="Cover Image URL" value={newCol.imageUrl} onChange={(e) => setNewCol((p) => ({ ...p, imageUrl: e.target.value }))} />
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
              <input className="form-input" style={{ flex: 1 }} placeholder="Collection Description" value={newCol.description} onChange={(e) => setNewCol((p) => ({ ...p, description: e.target.value }))} required />
              <button type="submit" className="btn btn-primary btn-sm">
                <Plus size={14} /> Add Collection
              </button>
            </div>
          </form>
        </div>
      )}

      {tab === 'media' && (
        <div style={{ display: 'grid', gap: 16 }}>
          {!cloudinaryConfigured && (
            <div
              role="alert"
              style={{
                padding: '12px 14px',
                borderRadius: 'var(--radius-sm)',
                background: '#fff4f6',
                border: '1px solid #e7b5c3',
                color: '#813a54',
                fontSize: '0.84rem',
              }}
            >
              <strong>Cloudinary storage is not configured.</strong> Set{' '}
              <code>CLOUDINARY_CLOUD_NAME</code>, <code>CLOUDINARY_API_KEY</code>, and{' '}
              <code>CLOUDINARY_API_SECRET</code> in your server environment variables before uploading
              or deleting remote cloud media.
            </div>
          )}

          {mediaError && (
            <div
              role="alert"
              style={{
                padding: '12px 14px',
                borderRadius: 'var(--radius-sm)',
                background: '#fff0f2',
                border: '1px solid #d97a93',
                color: '#7a223d',
                fontSize: '0.84rem',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
              }}
            >
              <span>{mediaError}</span>
              <button
                type="button"
                className="btn-secondary"
                style={{ padding: '4px 10px', fontSize: '0.76rem' }}
                onClick={() => setMediaError('')}
              >
                Dismiss
              </button>
            </div>
          )}

          {hasPermission('media.write') && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 14, background: '#fff9fb', borderRadius: 'var(--radius-sm)', border: '1px dashed var(--color-card-border)' }}>
              <Upload size={18} color="var(--color-deep-rose)" />
              <div style={{ flex: 1 }}>
                <strong>Upload Studio Asset</strong>
                <div style={{ fontSize: '0.78rem', color: 'var(--color-muted-text)' }}>
                  Supports PNG, JPEG, WebP, SVG (max 2.5 MB). Saved directly to Elaré Media Library.
                </div>
              </div>
              <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={handleMediaUpload} />
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 12 }}>
            {media.map((m) => (
              <div key={m.id} style={{ border: '1px solid var(--color-subtle-border)', borderRadius: 10, overflow: 'hidden', background: '#fff' }}>
                <img src={m.url} alt={m.altText} style={{ width: '100%', aspectRatio: '1', objectFit: 'cover' }} />
                <div style={{ padding: 8, fontSize: '0.74rem' }}>
                  <div style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {m.filename}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                    <span className="status-pill status-pill--neutral">{m.folder}</span>
                    {(m.url.startsWith('/images/uploads/') || m.url.startsWith('https://res.cloudinary.com/')) && hasPermission('media.write') && (
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 26, height: 26 }}
                        onClick={async () => {
                          setMediaError('');
                          try {
                            const res = await adminService.deleteMedia(m.id);
                            setMedia(res.media || []);
                            showToast('Media removed.', 'info');
                          } catch (err) {
                            const msg = err.message || 'Could not remove media.';
                            setMediaError(msg);
                            showToast(msg, 'error');
                          }
                        }}
                        title="Delete uploaded file"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
