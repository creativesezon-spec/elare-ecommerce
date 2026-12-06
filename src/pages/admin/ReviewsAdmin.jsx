import { useEffect, useState } from 'react';
import { Eye, EyeOff, Star } from 'lucide-react';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useToast } from '../../context/ToastContext';
import { adminService } from '../../services/adminService';
import { formatDate } from '../../utils/formatters';
import DataTable from '../../components/admin/DataTable';

export default function ReviewsAdmin() {
  const { hasPermission } = useAdminAuth();
  const { showToast } = useToast();
  const [reviews, setReviews] = useState([]);
  const [status, setStatus] = useState('all');

  const loadReviews = () => {
    adminService
      .getReviews(status)
      .then((res) => setReviews(res.reviews || []))
      .catch((err) => showToast(err.message || 'Could not load reviews.', 'error'));
  };

  useEffect(() => {
    loadReviews();
  }, [status]);

  const handleModerate = async (id, nextStatus) => {
    try {
      const res = await adminService.moderateReview(id, nextStatus);
      setReviews(res.reviews || []);
      showToast(`Review marked as ${nextStatus}.`, 'info');
    } catch (err) {
      showToast(err.message || 'Could not update review status.', 'error');
    }
  };

  const canWrite = hasPermission('reviews.write');

  const columns = [
    { key: 'productName', label: 'Product' },
    { key: 'authorName', label: 'Customer' },
    {
      key: 'rating',
      label: 'Rating',
      render: (r) => (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 700, color: 'var(--color-deep-rose)' }}>
          <Star size={14} fill="var(--color-deep-rose)" /> {r.rating}
        </span>
      ),
    },
    {
      key: 'content',
      label: 'Review',
      render: (r) => (
        <div style={{ maxWidth: 320 }}>
          <strong>{r.title}</strong>
          <div style={{ fontSize: '0.78rem', color: 'var(--color-muted-text)' }}>{r.comment}</div>
        </div>
      ),
    },
    {
      key: 'moderationStatus',
      label: 'Status',
      render: (r) => (
        <span className={`status-pill ${r.moderationStatus === 'approved' ? 'status-pill--success' : 'status-pill--danger'}`}>
          {r.moderationStatus}
        </span>
      ),
    },
    { key: 'createdAt', label: 'Submitted', render: (r) => formatDate(r.createdAt) },
    {
      key: 'actions',
      label: 'Moderation',
      render: (r) =>
        canWrite ? (
          r.moderationStatus === 'hidden' ? (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleModerate(r.id, 'approved')}>
              <Eye size={14} /> Restore
            </button>
          ) : (
            <button type="button" className="btn btn-soft btn-sm" onClick={() => handleModerate(r.id, 'hidden')}>
              <EyeOff size={14} /> Hide
            </button>
          )
        ) : (
          <span>Read Only</span>
        ),
    },
  ];

  return (
    <section className="admin-panel">
      <div className="admin-panel-header">
        <div>
          <span className="section-eyebrow" style={{ marginBottom: 4 }}>Moderation</span>
          <h2 className="admin-panel-title">Product Reviews &amp; Ratings</h2>
        </div>

        <select className="form-select" style={{ width: 'auto' }} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="all">All Reviews</option>
          <option value="approved">Approved</option>
          <option value="hidden">Hidden</option>
        </select>
      </div>

      <DataTable columns={columns} rows={reviews} pageSize={10} />
    </section>
  );
}
