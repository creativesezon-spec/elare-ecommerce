import { useEffect, useState } from 'react';
import { Check, Edit3, MapPin, Plus, Trash2 } from 'lucide-react';
import { customerService } from '../../services/customerService';
import { useToast } from '../../context/ToastContext';
import BackButton from '../../components/common/BackButton';

const EMPTY_FORM = {
  label: 'Home',
  recipientName: '',
  phone: '',
  streetAddress: '',
  barangay: '',
  city: '',
  province: '',
  postalCode: '',
  country: 'United States',
  isDefault: false,
};

export default function MyAddresses() {
  const { showToast } = useToast();
  const [addresses, setAddresses] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadAddresses = () => {
    customerService
      .getAddresses()
      .then((res) => setAddresses(res.addresses || []))
      .catch(() => setAddresses([]));
  };

  useEffect(() => {
    loadAddresses();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      if (editingId) {
        await customerService.updateAddress(editingId, form);
        showToast('Shipping address updated.', 'success');
      } else {
        await customerService.addAddress(form);
        showToast('New shipping address added.', 'success');
      }
      setForm(EMPTY_FORM);
      setEditingId(null);
      setShowForm(false);
      loadAddresses();
    } catch (err) {
      showToast(err.message || 'Could not save address.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleEdit = (addr) => {
    setForm({
      label: addr.label,
      recipientName: addr.recipientName,
      phone: addr.phone,
      streetAddress: addr.streetAddress,
      barangay: addr.barangay || '',
      city: addr.city,
      province: addr.province || '',
      postalCode: addr.postalCode,
      country: addr.country,
      isDefault: addr.isDefault,
    });
    setEditingId(addr.id);
    setShowForm(true);
  };

  const handleDelete = async (id) => {
    await customerService.deleteAddress(id);
    showToast('Address removed.', 'info');
    loadAddresses();
  };

  const handleSetDefault = async (id) => {
    await customerService.setDefaultAddress(id);
    showToast('Default shipping address updated.', 'success');
    loadAddresses();
  };

  return (
    <section className="section section-blush">
      <div className="container">
        <BackButton fallbackTo="/account" fallbackLabel="Back to My Account" />
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 14,
            marginBottom: 28,
          }}
        >
          <div>
            <span className="section-eyebrow">Delivery Book</span>
            <h1 className="section-title">My Addresses</h1>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setEditingId(null);
              setForm(EMPTY_FORM);
              setShowForm((p) => !p);
            }}
          >
            <Plus size={16} />
            {showForm ? 'Close Form' : 'Add New Address'}
          </button>
        </div>

        {showForm && (
          <form
            className="surface-card"
            style={{ marginBottom: 28, maxWidth: 680 }}
            onSubmit={handleSubmit}
          >
            <h2
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: '1.5rem',
                margin: '0 0 16px',
              }}
            >
              {editingId ? 'Edit Address' : 'New Delivery Address'}
            </h2>

            <div className="two-col-inputs">
              <div className="form-field">
                <label className="form-label" htmlFor="addr-label">
                  Label (e.g., Home, Work)
                </label>
                <input
                  id="addr-label"
                  className="form-input"
                  value={form.label}
                  onChange={(e) => setForm({ ...form, label: e.target.value })}
                  required
                />
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="addr-rec">
                  Recipient Name
                </label>
                <input
                  id="addr-rec"
                  className="form-input"
                  value={form.recipientName}
                  onChange={(e) =>
                    setForm({ ...form, recipientName: e.target.value })
                  }
                  required
                />
              </div>
            </div>

            <div className="two-col-inputs">
              <div className="form-field">
                <label className="form-label" htmlFor="addr-phone">
                  Contact Number
                </label>
                <input
                  id="addr-phone"
                  className="form-input"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  required
                />
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="addr-street">
                  Street Address
                </label>
                <input
                  id="addr-street"
                  className="form-input"
                  value={form.streetAddress}
                  onChange={(e) =>
                    setForm({ ...form, streetAddress: e.target.value })
                  }
                  required
                />
              </div>
            </div>

            <div className="two-col-inputs">
              <div className="form-field">
                <label className="form-label" htmlFor="addr-brgy">
                  Barangay / District
                </label>
                <input
                  id="addr-brgy"
                  className="form-input"
                  value={form.barangay}
                  onChange={(e) => setForm({ ...form, barangay: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="addr-city">
                  City / Municipality
                </label>
                <input
                  id="addr-city"
                  className="form-input"
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                  required
                />
              </div>
            </div>

            <div className="two-col-inputs">
              <div className="form-field">
                <label className="form-label" htmlFor="addr-prov">
                  Province / State
                </label>
                <input
                  id="addr-prov"
                  className="form-input"
                  value={form.province}
                  onChange={(e) => setForm({ ...form, province: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="addr-postal">
                  Postal Code
                </label>
                <input
                  id="addr-postal"
                  className="form-input"
                  value={form.postalCode}
                  onChange={(e) =>
                    setForm({ ...form, postalCode: e.target.value })
                  }
                  required
                />
              </div>
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="addr-country">
                Country
              </label>
              <input
                id="addr-country"
                className="form-input"
                value={form.country}
                onChange={(e) => setForm({ ...form, country: e.target.value })}
                required
              />
            </div>

            <label className="auth-checkbox-label" style={{ marginBottom: 18 }}>
              <input
                type="checkbox"
                checked={form.isDefault}
                onChange={(e) =>
                  setForm({ ...form, isDefault: e.target.checked })
                }
              />
              <span>Set as default shipping address</span>
            </label>

            <div>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? 'Saving...' : editingId ? 'Update Address' : 'Save Address'}
              </button>
            </div>
          </form>
        )}

        {addresses.length === 0 ? (
          <div className="surface-card" style={{ textAlign: 'center', padding: 44 }}>
            <MapPin
              size={30}
              color="var(--color-dusty-rose)"
              style={{ marginInline: 'auto', marginBottom: 10 }}
            />
            <p style={{ margin: 0, color: 'var(--color-muted-text)' }}>
              You haven&apos;t saved any delivery addresses yet.
            </p>
          </div>
        ) : (
          <div className="testimonials-grid">
            {addresses.map((addr) => (
              <article key={addr.id} className="surface-card">
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: 10,
                  }}
                >
                  <strong style={{ color: 'var(--color-deep-rose)' }}>
                    {addr.label}
                  </strong>
                  {addr.isDefault && <span className="badge-tag">Default</span>}
                </div>
                <div style={{ fontWeight: 600 }}>{addr.recipientName}</div>
                <div style={{ fontSize: '0.88rem', color: 'var(--color-muted-text)' }}>
                  <div>{addr.phone}</div>
                  <div>
                    {addr.streetAddress}
                    {addr.barangay ? `, ${addr.barangay}` : ''}
                  </div>
                  <div>
                    {addr.city}
                    {addr.province ? `, ${addr.province}` : ''} {addr.postalCode}
                  </div>
                  <div>{addr.country}</div>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
                  {!addr.isDefault && (
                    <button
                      type="button"
                      className="btn btn-soft btn-sm"
                      onClick={() => handleSetDefault(addr.id)}
                    >
                      <Check size={14} /> Set Default
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => handleEdit(addr)}
                  >
                    <Edit3 size={14} /> Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn-soft btn-sm"
                    onClick={() => handleDelete(addr.id)}
                  >
                    <Trash2 size={14} /> Delete
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
