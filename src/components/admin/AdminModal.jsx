import { X } from 'lucide-react';

export default function AdminModal({ open, onClose, title, subtitle, maxWidth = 620, children }) {
  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="modal-card"
        style={{ maxWidth, padding: '26px 28px', maxHeight: '90vh', overflowY: 'auto' }}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="icon-btn"
          onClick={onClose}
          aria-label="Close modal"
          style={{ position: 'absolute', top: 16, right: 16 }}
        >
          <X size={18} />
        </button>

        <div style={{ marginBottom: 18, paddingRight: 36 }}>
          <h2 className="admin-panel-title" style={{ marginBottom: 4 }}>
            {title}
          </h2>
          {subtitle && (
            <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--color-muted-text)' }}>
              {subtitle}
            </p>
          )}
        </div>

        {children}
      </div>
    </div>
  );
}
