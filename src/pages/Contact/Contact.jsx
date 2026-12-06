import { useState } from 'react';
import { Mail, MapPin, Phone, Send } from 'lucide-react';
import { orderService } from '../../services/orderService';
import { useToast } from '../../context/ToastContext';
import { useSiteConfig } from '../../context/SiteConfigContext';

export default function Contact() {
  const { showToast } = useToast();
  const { cms } = useSiteConfig();
  const contactCms = cms?.contact_info || {};
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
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
        subject: subject.trim(),
        message: message.trim(),
      });
      showToast(res.message, 'success');
      setName('');
      setEmail('');
      setSubject('');
      setMessage('');
    } catch (err) {
      showToast(err.message || 'Could not send message.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="section section-blush">
      <div className="container">
        <span className="section-eyebrow">{contactCms.subtitle || 'Elaré Concierge'}</span>
        <h1 className="section-title" style={{ marginBottom: 12 }}>
          {contactCms.title || 'Get in Touch'}
        </h1>
        <p className="section-subtitle" style={{ marginBottom: 26 }}>
          {contactCms.body ||
            'Questions about shade matching, skincare layering, or an order? Our beauty specialists are delighted to assist.'}
        </p>

        <div className="two-col-detail">
          <div style={{ display: 'grid', gap: 18 }}>
            <div className="surface-card" style={{ display: 'flex', gap: 14 }}>
              <Mail size={22} color="var(--color-deep-rose)" />
              <div>
                <strong>Client Concierge</strong>
                <p style={{ margin: '4px 0 0', color: 'var(--color-muted-text)' }}>
                  {contactCms.payload?.email || 'gelacanceranandrade@gmail.com'}
                </p>
              </div>
            </div>

            <div className="surface-card" style={{ display: 'flex', gap: 14 }}>
              <Phone size={22} color="var(--color-deep-rose)" />
              <div>
                <strong>Atelier Line</strong>
                <p style={{ margin: '4px 0 0', color: 'var(--color-muted-text)' }}>
                  {contactCms.payload?.hours || 'Mon – Fri, 9:00 AM – 6:00 PM PHT'}
                </p>
              </div>
            </div>

            <div className="surface-card" style={{ display: 'flex', gap: 14 }}>
              <MapPin size={22} color="var(--color-deep-rose)" />
              <div>
                <strong>Elaré Flagship Studio</strong>
                <p style={{ margin: '4px 0 0', color: 'var(--color-muted-text)' }}>
                  {contactCms.payload?.address || 'Cabuyao City, Laguna, Philippines'}
                </p>
              </div>
            </div>
          </div>

          <form className="surface-card" onSubmit={handleSubmit}>
            <div className="form-field">
              <label className="form-label" htmlFor="contact-name">
                Your Name
              </label>
              <input
                id="contact-name"
                className="form-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="contact-email">
                Email Address
              </label>
              <input
                id="contact-email"
                type="email"
                className="form-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="contact-subject">
                Subject
              </label>
              <input
                id="contact-subject"
                className="form-input"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                required
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="contact-message">
                Message
              </label>
              <textarea
                id="contact-message"
                rows={4}
                className="form-textarea"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                required
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={busy}
            >
              <Send size={16} />
              {busy ? 'Sending...' : 'Send Message'}
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
