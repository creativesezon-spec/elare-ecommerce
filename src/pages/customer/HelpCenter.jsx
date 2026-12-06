import { useState } from 'react';
import { ChevronDown, Mail, MapPin, Phone, Send } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { orderService } from '../../services/orderService';
import { useToast } from '../../context/ToastContext';
import BackButton from '../../components/common/BackButton';

const FAQS = [
  {
    q: 'How do I place an order?',
    a: 'Browse the Elaré catalog, select your desired shade or variation, and add items to your beauty bag. Proceed to Checkout to enter your customer details, shipping address, delivery method, and payment preference, then confirm your order.',
  },
  {
    q: 'How can I track my order?',
    a: 'Open My Orders or Order Tracking from your profile menu. Select any order to see its live fulfillment timeline (Confirmed, Processing, Shipped, Out for Delivery, Delivered) and tracking reference.',
  },
  {
    q: 'How do I update my shipping address?',
    a: 'Visit My Addresses from your profile dropdown to add a new address, edit an existing address, delete old entries, or choose your default delivery destination.',
  },
  {
    q: 'What payment methods are accepted?',
    a: 'During checkout you can choose Cash on Delivery, Bank Transfer (Order Hold), or the Demo Card Checkout option for local order testing.',
  },
  {
    q: 'How can I contact customer support?',
    a: 'You can reach our concierge team directly using the support form on this page or by emailing concierge@elarebeauty.com during atelier hours (Mon–Fri, 9:00 AM – 6:00 PM EST).',
  },
  {
    q: 'How do I report a problem with my order?',
    a: 'Select "Order Issue" as your inquiry category in the form below and include your ELR order number so our concierge team can review it promptly.',
  },
];

export default function HelpCenter() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [openFaq, setOpenFaq] = useState(0);
  const [name, setName] = useState(user?.fullName || '');
  const [email, setEmail] = useState(user?.email || '');
  const [category, setCategory] = useState('Order Issue');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const res = await orderService.submitContact({
        name: name.trim(),
        email: email.trim(),
        category,
        subject: subject.trim(),
        message: message.trim(),
      });
      showToast(res.message, 'success');
      setSubject('');
      setMessage('');
    } catch (err) {
      showToast(err.message || 'Unable to submit support request.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="section section-blush">
      <div className="container">
        <BackButton fallbackTo="/account" fallbackLabel="Back to My Account" />
        <span className="section-eyebrow">Elaré Client Care</span>
        <h1 className="section-title" style={{ marginBottom: 12 }}>
          Help Center &amp; Support
        </h1>
        <p className="section-subtitle" style={{ marginBottom: 36 }}>
          Find answers to common questions about ordering, tracking, and account
          management, or write directly to our concierge.
        </p>

        <div className="two-col-detail">
          {/* Frequently Asked Questions */}
          <div>
            <h2
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: '1.75rem',
                margin: '0 0 18px',
              }}
            >
              Frequently Asked Questions
            </h2>
            <div style={{ display: 'grid', gap: 12 }}>
              {FAQS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q} className="surface-card" style={{ padding: 18 }}>
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                      aria-expanded={isOpen}
                      style={{
                        width: '100%',
                        border: 'none',
                        background: 'transparent',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        textAlign: 'left',
                        fontWeight: 600,
                        fontSize: '0.96rem',
                        color: 'var(--color-dark-text)',
                        padding: 0,
                      }}
                    >
                      <span>{item.q}</span>
                      <ChevronDown
                        size={18}
                        style={{
                          transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                          transition: 'transform 200ms ease',
                          color: 'var(--color-deep-rose)',
                          flexShrink: 0,
                        }}
                      />
                    </button>
                    {isOpen && (
                      <p
                        style={{
                          margin: '12px 0 0',
                          color: 'var(--color-muted-text)',
                          fontSize: '0.9rem',
                          lineHeight: 1.6,
                        }}
                      >
                        {item.a}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="surface-card" style={{ marginTop: 22, display: 'grid', gap: 10 }}>
              <strong>Elaré Official Concierge</strong>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.88rem' }}>
                <Mail size={16} color="var(--color-deep-rose)" />
                <span>pamela@elarebeauty.com</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.88rem' }}>
                <Phone size={16} color="var(--color-deep-rose)" />
                <span>Mon – Fri, 9:00 AM – 6:00 PM EST</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.88rem' }}>
                <MapPin size={16} color="var(--color-deep-rose)" />
                <span>Cabuyao City, Laguna, Philippines</span>
              </div>
            </div>
          </div>

          {/* Contact Support Form */}
          <form className="surface-card" onSubmit={handleSubmit}>
            <h2
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: '1.75rem',
                margin: '0 0 18px',
              }}
            >
              Contact Support
            </h2>
            <div className="form-field">
              <label className="form-label" htmlFor="help-name">
                Your Name
              </label>
              <input
                id="help-name"
                className="form-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="help-email">
                Email Address
              </label>
              <input
                id="help-email"
                type="email"
                className="form-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="help-cat">
                Inquiry Category
              </label>
              <select
                id="help-cat"
                className="form-select"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="Order Issue">Order Issue</option>
                <option value="Delivery & Tracking">Delivery &amp; Tracking</option>
                <option value="Shade & Product Advice">Shade &amp; Product Advice</option>
                <option value="Account Support">Account Support</option>
              </select>
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="help-sub">
                Subject
              </label>
              <input
                id="help-sub"
                className="form-input"
                placeholder="Include your ELR order number if applicable"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                required
              />
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="help-msg">
                Message
              </label>
              <textarea
                id="help-msg"
                rows={4}
                className="form-textarea"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                required
              />
            </div>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              <Send size={16} />
              {busy ? 'Sending...' : 'Submit Inquiry'}
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
