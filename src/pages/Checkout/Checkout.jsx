import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Info,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import { orderService } from '../../services/orderService';
import { customerService } from '../../services/customerService';
import { formatCurrency } from '../../utils/formatters';
import BackButton from '../../components/common/BackButton';

const DRAFT_KEY_PREFIX = 'elare_checkout_draft_';

const STEPS = [
  'Customer Info',
  'Shipping Address',
  'Delivery Method',
  'Payment Method',
  'Order Review',
  'Confirmation',
];

const DELIVERY_METHODS = [
  {
    id: 'standard',
    label: 'Standard Courier Delivery',
    eta: 'Estimated 3–5 business days',
    cost: 45,
  },
  {
    id: 'express',
    label: 'Express Atelier Delivery',
    eta: 'Estimated 1–2 business days',
    cost: 95,
  },
];

const PAYMENT_METHODS = [
  {
    id: 'cod',
    label: 'Cash on Delivery',
    instructions:
      'Pay in cash directly to the courier upon delivery. No online card details required.',
  },
  {
    id: 'bank_transfer',
    label: 'Bank Transfer (Order Hold)',
    instructions:
      'Order is recorded in Pending Payment status. Transfer instructions are displayed with your order reference.',
  },
  {
    id: 'sandbox_card',
    label: 'Demo Card Checkout (Local Test Mode)',
    instructions:
      'Sandbox test option for local demonstration—no live payment card is processed.',
  },
];

export default function Checkout() {
  const { user, refreshNotifications } = useAuth();
  const { items, subtotal, clearCart } = useCart();
  const { showToast } = useToast();

  const draftKey = `${DRAFT_KEY_PREFIX}${user?.id || 'guest'}`;

  const readDraft = () => {
    try {
      const raw = sessionStorage.getItem(draftKey);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  };
  const initialDraft = readDraft();

  const [step, setStep] = useState(() => {
    const s = Number(initialDraft.step);
    return s >= 1 && s <= 5 ? s : 1;
  });
  const [savedAddresses, setSavedAddresses] = useState([]);
  const [confirmedOrder, setConfirmedOrder] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Step 1: Customer Info
  const [fullName, setFullName] = useState(initialDraft.fullName || user?.fullName || '');
  const [email, setEmail] = useState(initialDraft.email || user?.email || '');
  const [contactPhone, setContactPhone] = useState(initialDraft.contactPhone || user?.phone || '');

  // Step 2: Shipping Address
  const [address, setAddress] = useState(initialDraft.address || '');
  const [barangay, setBarangay] = useState(initialDraft.barangay || '');
  const [city, setCity] = useState(initialDraft.city || '');
  const [province, setProvince] = useState(initialDraft.province || '');
  const [postalCode, setPostalCode] = useState(initialDraft.postalCode || '');
  const [country, setCountry] = useState(initialDraft.country || 'United States');

  // Step 3 & 4: Delivery & Payment
  const [deliveryMethod, setDeliveryMethod] = useState(initialDraft.deliveryMethod || 'standard');
  const [paymentMethod, setPaymentMethod] = useState(initialDraft.paymentMethod || 'cod');

  useEffect(() => {
    if (step >= 6) return;
    try {
      sessionStorage.setItem(
        draftKey,
        JSON.stringify({
          step,
          fullName,
          email,
          contactPhone,
          address,
          barangay,
          city,
          province,
          postalCode,
          country,
          deliveryMethod,
          paymentMethod,
        })
      );
    } catch {
      // Ignore quota errors
    }
  }, [
    draftKey,
    step,
    fullName,
    email,
    contactPhone,
    address,
    barangay,
    city,
    province,
    postalCode,
    country,
    deliveryMethod,
    paymentMethod,
  ]);

  useEffect(() => {
    customerService
      .getAddresses()
      .then((res) => {
        const list = res.addresses || [];
        setSavedAddresses(list);
        const def = list.find((a) => a.isDefault) || list[0];
        if (def && !initialDraft.address) {
          setFullName((prev) => prev || def.recipientName);
          setContactPhone((prev) => prev || def.phone);
          setAddress((prev) => prev || def.streetAddress);
          setBarangay((prev) => prev || def.barangay || '');
          setCity((prev) => prev || def.city);
          setProvince((prev) => prev || def.province || '');
          setPostalCode((prev) => prev || def.postalCode);
          setCountry((prev) => prev || def.country);
        }
      })
      .catch(() => {});
  }, []);

  const selectedDelivery =
    DELIVERY_METHODS.find((d) => d.id === deliveryMethod) || DELIVERY_METHODS[0];
  const selectedPayment =
    PAYMENT_METHODS.find((p) => p.id === paymentMethod) || PAYMENT_METHODS[0];

  const shippingCost = selectedDelivery.cost;
  const taxAmount = Number((subtotal * 0.08).toFixed(2));
  const totalAmount = Number((subtotal + shippingCost + taxAmount).toFixed(2));

  const applySavedAddress = (addr) => {
    setFullName(addr.recipientName);
    setContactPhone(addr.phone);
    setAddress(addr.streetAddress);
    setBarangay(addr.barangay || '');
    setCity(addr.city);
    setProvince(addr.province || '');
    setPostalCode(addr.postalCode);
    setCountry(addr.country);
  };

  const validateStep = () => {
    setError('');
    if (step === 1) {
      if (
        fullName.trim().length < 2 ||
        !email.includes('@') ||
        contactPhone.trim().length < 5
      ) {
        setError('Please enter your full name, valid email, and contact number.');
        return false;
      }
    }
    if (step === 2) {
      if (
        address.trim().length < 5 ||
        city.trim().length < 2 ||
        postalCode.trim().length < 2 ||
        country.trim().length < 2
      ) {
        setError(
          'Please enter your street address, city, postal code, and country.'
        );
        return false;
      }
    }
    return true;
  };

  const handleNext = () => {
    if (!validateStep()) return;
    setStep((s) => Math.min(5, s + 1));
  };

  const handlePlaceOrder = async () => {
    if (submitting) return;
    setError('');
    setSubmitting(true);

    try {
      const res = await orderService.placeOrder({
        items: items.map((i) => ({
          productId: i.productId,
          variantId: i.variantId || null,
          quantity: i.quantity,
          selectedVariant: i.shadeOrSize,
        })),
        deliveryMethod,
        paymentMethod,
        shipping: {
          fullName: fullName.trim(),
          email: email.trim(),
          contactPhone: contactPhone.trim(),
          address: address.trim(),
          barangay: barangay.trim(),
          city: city.trim(),
          province: province.trim(),
          postalCode: postalCode.trim(),
          country: country.trim(),
        },
      });
      await clearCart();
      await refreshNotifications();
      try {
        sessionStorage.removeItem(draftKey);
      } catch {}
      setConfirmedOrder(res.order);
      setStep(6);
      showToast('Your Elaré order has been placed!', 'success');
    } catch (err) {
      setError(err.message || 'Unable to place order.');
    } finally {
      setSubmitting(false);
    }
  };

  if (items.length === 0 && step !== 6) {
    return (
      <section className="section section-blush">
        <div className="container" style={{ textAlign: 'center' }}>
          <h1 className="section-title">No Items to Checkout</h1>
          <p style={{ color: 'var(--color-muted-text)', marginBottom: 22 }}>
            Add beauty essentials to your bag before checking out.
          </p>
          <Link to="/shop" className="btn btn-primary">
            Shop Collection
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="section section-blush">
      <div className="container">
        {step < 6 && <BackButton fallbackTo="/cart" label="Back to Cart" />}
        <span className="section-eyebrow">Elaré Checkout</span>
        <h1 className="section-title" style={{ marginBottom: 22 }}>
          Complete Your Order
        </h1>

        {/* 6-Step Progress Bar */}
        <div className="checkout-stepper" aria-label="Checkout progress">
          {STEPS.map((label, idx) => {
            const num = idx + 1;
            const active = num === step;
            const done = num < step;
            return (
              <div
                key={label}
                className={`checkout-step-item ${active ? 'active' : ''} ${
                  done ? 'done' : ''
                }`}
              >
                <span className="checkout-step-num">{num}</span>
                <span className="checkout-step-label">{label}</span>
              </div>
            );
          })}
        </div>

        {step === 6 && confirmedOrder ? (
          <div
            className="surface-card"
            style={{ maxWidth: 740, marginInline: 'auto', padding: '40px 32px' }}
          >
            <div style={{ textAlign: 'center', marginBottom: 28 }}>
              <CheckCircle2
                size={48}
                color="var(--color-success)"
                style={{ marginInline: 'auto', marginBottom: 12 }}
              />
              <h2
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: '2.2rem',
                  margin: '0 0 8px',
                }}
              >
                Your Elaré order has been placed!
              </h2>
              <p style={{ margin: 0, color: 'var(--color-muted-text)' }}>
                Order Number:{' '}
                <strong style={{ color: 'var(--color-deep-rose)' }}>
                  {confirmedOrder.orderNumber}
                </strong>{' '}
                &bull; Tracking Ref: <strong>{confirmedOrder.trackingReference}</strong>
              </p>
            </div>

            <div
              className="two-col-inputs"
              style={{
                gap: 18,
                padding: 18,
                borderRadius: 'var(--radius-md)',
                background: 'var(--color-light-pink)',
                marginBottom: 22,
                fontSize: '0.9rem',
              }}
            >
              <div>
                <strong>Payment Status</strong>
                <div>{confirmedOrder.paymentStatus}</div>
              </div>
              <div>
                <strong>Delivery &amp; ETA</strong>
                <div>
                  {selectedDelivery.label} ({confirmedOrder.estimatedDelivery})
                </div>
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <strong>Shipping Destination</strong>
                <div>
                  {confirmedOrder.shipping.fullName} &bull;{' '}
                  {confirmedOrder.shipping.address}
                  {confirmedOrder.shipping.barangay
                    ? `, ${confirmedOrder.shipping.barangay}`
                    : ''}
                  , {confirmedOrder.shipping.city}
                  {confirmedOrder.shipping.province
                    ? `, ${confirmedOrder.shipping.province}`
                    : ''}{' '}
                  {confirmedOrder.shipping.postalCode},{' '}
                  {confirmedOrder.shipping.country}
                </div>
              </div>
            </div>

            <div style={{ display: 'grid', gap: 10, marginBottom: 24 }}>
              {confirmedOrder.items.map((item) => (
                <div
                  key={item.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: '0.92rem',
                  }}
                >
                  <span>
                    {item.productName} ({item.selectedVariant}) &times;{' '}
                    {item.quantity}
                  </span>
                  <strong>
                    {formatCurrency(item.unitPrice * item.quantity)}
                  </strong>
                </div>
              ))}
              <hr
                style={{
                  border: 0,
                  borderTop: '1px solid var(--color-subtle-border)',
                }}
              />
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: '1.15rem',
                }}
              >
                <strong>Total</strong>
                <strong style={{ color: 'var(--color-deep-rose)' }}>
                  {formatCurrency(confirmedOrder.totalAmount)}
                </strong>
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, justifyContent: 'center' }}>
              <Link to="/orders" className="btn btn-primary">
                View My Orders
              </Link>
              <Link
                to={`/orders/${confirmedOrder.orderNumber}`}
                className="btn btn-secondary"
              >
                Track Order
              </Link>
            </div>
          </div>
        ) : (
          <div className="checkout-layout">
            <div className="surface-card">
              {error && (
                <div className="auth-alert auth-alert--error" role="alert">
                  <span>{error}</span>
                </div>
              )}

              {step === 1 && (
                <div>
                  <h2 className="checkout-step-heading">
                    Step 1 — Customer Information
                  </h2>
                  <div className="form-field">
                    <label className="form-label" htmlFor="chk-name">
                      Full Name
                    </label>
                    <input
                      id="chk-name"
                      className="form-input"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      required
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label" htmlFor="chk-email">
                      Email Address
                    </label>
                    <input
                      id="chk-email"
                      type="email"
                      className="form-input"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label" htmlFor="chk-phone">
                      Contact Number
                    </label>
                    <input
                      id="chk-phone"
                      type="tel"
                      className="form-input"
                      placeholder="+1 (555) 000-0000"
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                      required
                    />
                  </div>
                </div>
              )}

              {step === 2 && (
                <div>
                  <h2 className="checkout-step-heading">
                    Step 2 — Shipping Address
                  </h2>
                  {savedAddresses.length > 0 && (
                    <div style={{ marginBottom: 18 }}>
                      <span
                        className="form-label"
                        style={{ display: 'block', marginBottom: 8 }}
                      >
                        Choose Saved Address
                      </span>
                      <div className="filter-pills">
                        {savedAddresses.map((a) => (
                          <button
                            key={a.id}
                            type="button"
                            className="filter-pill"
                            onClick={() => applySavedAddress(a)}
                          >
                            {a.label}: {a.streetAddress}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="form-field">
                    <label className="form-label" htmlFor="chk-street">
                      Street Address
                    </label>
                    <input
                      id="chk-street"
                      className="form-input"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      required
                    />
                  </div>

                  <div className="two-col-inputs">
                    <div className="form-field">
                      <label className="form-label" htmlFor="chk-brgy">
                        Barangay / District
                      </label>
                      <input
                        id="chk-brgy"
                        className="form-input"
                        value={barangay}
                        onChange={(e) => setBarangay(e.target.value)}
                      />
                    </div>
                    <div className="form-field">
                      <label className="form-label" htmlFor="chk-city">
                        City or Municipality
                      </label>
                      <input
                        id="chk-city"
                        className="form-input"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        required
                      />
                    </div>
                  </div>

                  <div className="two-col-inputs">
                    <div className="form-field">
                      <label className="form-label" htmlFor="chk-prov">
                        Province / State
                      </label>
                      <input
                        id="chk-prov"
                        className="form-input"
                        value={province}
                        onChange={(e) => setProvince(e.target.value)}
                      />
                    </div>
                    <div className="form-field">
                      <label className="form-label" htmlFor="chk-postal">
                        Postal Code
                      </label>
                      <input
                        id="chk-postal"
                        className="form-input"
                        value={postalCode}
                        onChange={(e) => setPostalCode(e.target.value)}
                        required
                      />
                    </div>
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="chk-country">
                      Country
                    </label>
                    <input
                      id="chk-country"
                      className="form-input"
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      required
                    />
                  </div>
                </div>
              )}

              {step === 3 && (
                <div>
                  <h2 className="checkout-step-heading">
                    Step 3 — Delivery Method
                  </h2>
                  <div style={{ display: 'grid', gap: 12 }}>
                    {DELIVERY_METHODS.map((opt) => (
                      <label
                        key={opt.id}
                        className={`checkout-option-card ${
                          deliveryMethod === opt.id ? 'selected' : ''
                        }`}
                      >
                        <input
                          type="radio"
                          name="deliveryMethod"
                          value={opt.id}
                          checked={deliveryMethod === opt.id}
                          onChange={() => setDeliveryMethod(opt.id)}
                        />
                        <div style={{ flex: 1 }}>
                          <strong>{opt.label}</strong>
                          <div
                            style={{
                              fontSize: '0.84rem',
                              color: 'var(--color-muted-text)',
                            }}
                          >
                            {opt.eta}
                          </div>
                        </div>
                        <strong style={{ color: 'var(--color-deep-rose)' }}>
                          {formatCurrency(opt.cost)}
                        </strong>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {step === 4 && (
                <div>
                  <h2 className="checkout-step-heading">
                    Step 4 — Payment Method
                  </h2>
                  <div
                    className="auth-alert auth-alert--warning"
                    style={{ marginBottom: 16 }}
                  >
                    <Info size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>
                      Online card processing is not connected to a live merchant
                      gateway in this local environment. Choose Cash on
                      Delivery, Bank Transfer, or Demo Card Mode.
                    </span>
                  </div>
                  <div style={{ display: 'grid', gap: 12 }}>
                    {PAYMENT_METHODS.map((pm) => (
                      <label
                        key={pm.id}
                        className={`checkout-option-card ${
                          paymentMethod === pm.id ? 'selected' : ''
                        }`}
                      >
                        <input
                          type="radio"
                          name="paymentMethod"
                          value={pm.id}
                          checked={paymentMethod === pm.id}
                          onChange={() => setPaymentMethod(pm.id)}
                        />
                        <div style={{ flex: 1 }}>
                          <strong>{pm.label}</strong>
                          <div
                            style={{
                              fontSize: '0.84rem',
                              color: 'var(--color-muted-text)',
                            }}
                          >
                            {pm.instructions}
                          </div>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {step === 5 && (
                <div>
                  <h2 className="checkout-step-heading">
                    Step 5 — Order Review
                  </h2>
                  <div
                    style={{
                      background: 'var(--color-light-pink)',
                      padding: 16,
                      borderRadius: 'var(--radius-sm)',
                      marginBottom: 18,
                      fontSize: '0.9rem',
                      display: 'grid',
                      gap: 8,
                    }}
                  >
                    <div>
                      <strong>Recipient:</strong> {fullName} ({email} &bull;{' '}
                      {contactPhone})
                    </div>
                    <div>
                      <strong>Ship To:</strong> {address}
                      {barangay ? `, ${barangay}` : ''}, {city}
                      {province ? `, ${province}` : ''} {postalCode}, {country}
                    </div>
                    <div>
                      <strong>Delivery:</strong> {selectedDelivery.label} (
                      {selectedDelivery.eta})
                    </div>
                    <div>
                      <strong>Payment:</strong> {selectedPayment.label}
                    </div>
                  </div>

                  <div style={{ display: 'grid', gap: 10 }}>
                    {items.map((item) => (
                      <div
                        key={item.cartItemId || `${item.productId}-${item.shadeOrSize}`}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontSize: '0.92rem',
                        }}
                      >
                        <span>
                          {item.name} ({item.shadeOrSize}) &times;{' '}
                          {item.quantity}
                        </span>
                        <strong>
                          {formatCurrency(item.price * item.quantity)}
                        </strong>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  marginTop: 26,
                  gap: 12,
                }}
              >
                {step > 1 ? (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      setError('');
                      setStep((s) => s - 1);
                    }}
                  >
                    <ArrowLeft size={16} />{' '}
                    {step === 2
                      ? 'Back to Customer Info'
                      : step === 3
                      ? 'Back to Shipping Information'
                      : step === 4
                      ? 'Back to Delivery Method'
                      : 'Back to Payment Method'}
                  </button>
                ) : (
                  <Link to="/cart" className="btn btn-secondary">
                    <ArrowLeft size={16} /> Back to Cart
                  </Link>
                )}

                {step < 5 ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleNext}
                  >
                    Continue <ArrowRight size={16} />
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary btn-lg"
                    onClick={handlePlaceOrder}
                    disabled={submitting}
                  >
                    <ShieldCheck size={18} />
                    {submitting ? 'Confirming Order...' : 'Place Order'}
                  </button>
                )}
              </div>
            </div>

            <aside className="surface-card">
              <h2
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: '1.6rem',
                  margin: '0 0 16px',
                }}
              >
                Order Summary ({items.length})
              </h2>

              <div style={{ display: 'grid', gap: 12, marginBottom: 18 }}>
                {items.map((item) => (
                  <div
                    key={item.cartItemId || `${item.productId}-${item.shadeOrSize}`}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: 10,
                      fontSize: '0.9rem',
                    }}
                  >
                    <span>
                      {item.name} &times; {item.quantity}
                    </span>
                    <strong>{formatCurrency(item.price * item.quantity)}</strong>
                  </div>
                ))}
              </div>

              <hr
                style={{
                  border: 0,
                  borderTop: '1px solid var(--color-subtle-border)',
                  marginBlock: 12,
                }}
              />

              <div style={{ display: 'grid', gap: 8, fontSize: '0.92rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Subtotal</span>
                  <span>{formatCurrency(subtotal)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Shipping ({selectedDelivery.label})</span>
                  <span>{formatCurrency(shippingCost)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Estimated Tax (8%)</span>
                  <span>{formatCurrency(taxAmount)}</span>
                </div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: '1.15rem',
                    marginTop: 6,
                  }}
                >
                  <strong>Final Total</strong>
                  <strong style={{ color: 'var(--color-deep-rose)' }}>
                    {formatCurrency(totalAmount)}
                  </strong>
                </div>
              </div>
            </aside>
          </div>
        )}
      </div>
    </section>
  );
}
