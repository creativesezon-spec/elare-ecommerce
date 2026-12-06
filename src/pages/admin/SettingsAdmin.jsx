import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { useSiteConfig } from '../../context/SiteConfigContext';
import { useToast } from '../../context/ToastContext';
import { adminService } from '../../services/adminService';

export default function SettingsAdmin() {
  const { showToast } = useToast();
  const { reloadSiteConfig } = useSiteConfig();
  const [settings, setSettings] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    adminService
      .getSettings()
      .then((res) => setSettings(res.settings))
      .catch((err) => showToast(err.message || 'Could not load settings.', 'error'));
  }, []);

  const updateGroup = (group, field, value) => {
    setSettings((prev) => ({
      ...prev,
      [group]: { ...(prev?.[group] || {}), [field]: value },
    }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await adminService.updateSettings(settings);
      setSettings(res.settings);
      await reloadSiteConfig();
      showToast('System settings saved cleanly.', 'success');
    } catch (err) {
      showToast(err.message || 'Failed to save settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (!settings) {
    return (
      <div className="admin-panel">
        <div className="skeleton-shimmer" style={{ height: 220, borderRadius: 'var(--radius-sm)' }} />
      </div>
    );
  }

  return (
    <section className="admin-panel">
      <div className="admin-panel-header">
        <div>
          <span className="section-eyebrow" style={{ marginBottom: 4 }}>Store Architecture</span>
          <h2 className="admin-panel-title">System Settings &amp; Configuration</h2>
        </div>
      </div>

      <form onSubmit={handleSave} style={{ display: 'grid', gap: 22 }}>
        <div style={{ border: '1px solid var(--color-subtle-border)', borderRadius: 'var(--radius-sm)', padding: 16 }}>
          <h3 style={{ margin: '0 0 12px', fontSize: '1.08rem' }}>Store Information</h3>
          <div className="two-col-inputs">
            <div className="form-field">
              <label className="form-label">Store Name</label>
              <input className="form-input" value={settings.store?.storeName || ''} onChange={(e) => updateGroup('store', 'storeName', e.target.value)} />
            </div>
            <div className="form-field">
              <label className="form-label">Official Tagline</label>
              <input className="form-input" value={settings.store?.tagline || ''} onChange={(e) => updateGroup('store', 'tagline', e.target.value)} />
            </div>
            <div className="form-field">
              <label className="form-label">Contact Email</label>
              <input className="form-input" value={settings.store?.contactEmail || ''} onChange={(e) => updateGroup('store', 'contactEmail', e.target.value)} />
            </div>
            <div className="form-field">
              <label className="form-label">Store Address</label>
              <input className="form-input" value={settings.store?.storeAddress || ''} onChange={(e) => updateGroup('store', 'storeAddress', e.target.value)} />
            </div>
          </div>
        </div>

        <div className="two-col-inputs">
          <div style={{ border: '1px solid var(--color-subtle-border)', borderRadius: 'var(--radius-sm)', padding: 16 }}>
            <h3 style={{ margin: '0 0 12px', fontSize: '1.08rem' }}>Currency &amp; Pricing Rules</h3>
            <div className="form-field">
              <label className="form-label">Currency &amp; Symbol (Read-Only Store Policy)</label>
              <input className="form-input" readOnly value={`${settings.currency?.code || 'PHP'} (${settings.currency?.symbol || '₱'}) • ${settings.currency?.locale || 'en-PH'}`} />
            </div>
            <div className="form-field">
              <label className="form-label">Catalog Selling Price Range</label>
              <input className="form-input" readOnly value={`₱${settings.currency?.minProductPrice || 149} – ₱${settings.currency?.maxProductPrice || 499}`} />
            </div>
          </div>

          <div style={{ border: '1px solid var(--color-subtle-border)', borderRadius: 'var(--radius-sm)', padding: 16 }}>
            <h3 style={{ margin: '0 0 12px', fontSize: '1.08rem' }}>Inventory &amp; Order Policies</h3>
            <div className="two-col-inputs">
              <div className="form-field">
                <label className="form-label">Default Low-Stock Threshold</label>
                <input type="number" min="1" className="form-input" value={settings.inventory?.defaultLowStockThreshold ?? 10} onChange={(e) => updateGroup('inventory', 'defaultLowStockThreshold', Number(e.target.value))} />
              </div>
              <div className="form-field">
                <label className="form-label">Standard Shipping Fee (₱)</label>
                <input type="number" min="0" className="form-input" value={settings.orders?.standardShippingFee ?? 45} onChange={(e) => updateGroup('orders', 'standardShippingFee', Number(e.target.value))} />
              </div>
            </div>
            <div className="form-field">
              <label className="form-label">Express Shipping Fee (₱)</label>
              <input type="number" min="0" className="form-input" value={settings.orders?.expressShippingFee ?? 95} onChange={(e) => updateGroup('orders', 'expressShippingFee', Number(e.target.value))} />
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            <Save size={16} /> {saving ? 'Saving...' : 'Save Configuration'}
          </button>
        </div>
      </form>
    </section>
  );
}
