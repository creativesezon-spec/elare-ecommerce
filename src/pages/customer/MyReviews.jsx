import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Edit3, Star, Trash2 } from 'lucide-react';
import { customerService } from '../../services/customerService';
import { useToast } from '../../context/ToastContext';
import { formatDate } from '../../utils/formatters';
import BackButton from '../../components/common/BackButton';

export default function MyReviews() {
  const { showToast } = useToast();
  const [reviews, setReviews] = useState([]);
  const [editingId, setEditingId] = useState(null);
  const [rating, setRating] = useState(5);
  const [title, setTitle] = useState('');
  const [comment, setComment] = useState('');
  const [loading, setLoading] = useState(true);

  const loadReviews = () => {
    customerService
      .getMyReviews()
      .then((res) => setReviews(res.reviews || []))
      .catch(() => setReviews([]))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadReviews();
  }, []);

  const startEdit = (rev) => {
    setEditingId(rev.id);
    setRating(rev.rating);
    setTitle(rev.title);
    setComment(rev.comment);
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    try {
      const res = await customerService.editReview(editingId, {
        rating,
        title: title.trim(),
        comment: comment.trim(),
      });
      showToast(res.message, 'success');
      setEditingId(null);
      loadReviews();
    } catch (err) {
      showToast(err.message || 'Could not update review.', 'error');
    }
  };

  const handleDelete = async (reviewId) => {
    try {
      const res = await customerService.deleteReview(reviewId);
      showToast(res.message, 'info');
      loadReviews();
    } catch (err) {
      showToast(err.message || 'Could not delete review.', 'error');
    }
  };

  return (
    <section className="section section-blush">
      <div className="container">
        <BackButton fallbackTo="/account" fallbackLabel="Back to My Account" />
        <span className="section-eyebrow">Community Feedback</span>
        <h1 className="section-title" style={{ marginBottom: 28 }}>
          My Reviews
        </h1>

        {loading ? (
          <div
            className="skeleton-shimmer"
            style={{ height: 220, borderRadius: 'var(--radius-md)' }}
          />
        ) : reviews.length === 0 ? (
          <div
            className="surface-card"
            style={{ textAlign: 'center', padding: '52px 24px' }}
          >
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.7rem' }}>
              You haven&apos;t written any reviews yet.
            </h2>
            <p style={{ color: 'var(--color-muted-text)', marginBottom: 20 }}>
              Visit any Elaré product page to share your thoughts with the
              community.
            </p>
            <Link to="/shop" className="btn btn-primary">
              Browse Products
            </Link>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 18 }}>
            {reviews.map((rev) => (
              <article key={rev.id} className="surface-card">
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 16,
                    alignItems: 'center',
                    marginBottom: 14,
                  }}
                >
                  <img
                    src={rev.productImage}
                    alt={rev.productName}
                    style={{
                      width: 64,
                      height: 64,
                      borderRadius: 10,
                      objectFit: 'cover',
                    }}
                  />
                  <div style={{ flex: 1 }}>
                    <Link
                      to={`/product/${rev.productSlug}`}
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontSize: '1.35rem',
                        fontWeight: 600,
                      }}
                    >
                      {rev.productName}
                    </Link>
                    <div
                      style={{
                        fontSize: '0.8rem',
                        color: 'var(--color-dusty-rose)',
                      }}
                    >
                      {rev.verifiedPurchase ? 'Verified Purchase • ' : ''}
                      {formatDate(rev.createdAt)}
                    </div>
                  </div>
                  <span className="rating-pill">
                    <Star
                      size={15}
                      fill="var(--color-deep-rose)"
                      color="var(--color-deep-rose)"
                    />
                    {rev.rating}.0
                  </span>
                </div>

                {editingId === rev.id ? (
                  <form onSubmit={handleSaveEdit}>
                    <div className="form-field">
                      <label className="form-label">Rating</label>
                      <select
                        className="form-select"
                        value={rating}
                        onChange={(e) => setRating(Number(e.target.value))}
                      >
                        <option value={5}>5 Stars</option>
                        <option value={4}>4 Stars</option>
                        <option value={3}>3 Stars</option>
                        <option value={2}>2 Stars</option>
                        <option value={1}>1 Star</option>
                      </select>
                    </div>
                    <div className="form-field">
                      <label className="form-label">Headline</label>
                      <input
                        className="form-input"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        required
                      />
                    </div>
                    <div className="form-field">
                      <label className="form-label">Comment</label>
                      <textarea
                        rows={3}
                        className="form-textarea"
                        value={comment}
                        onChange={(e) => setComment(e.target.value)}
                        required
                      />
                    </div>
                    <div style={{ display: 'flex', gap: 10 }}>
                      <button type="submit" className="btn btn-primary btn-sm">
                        Save Review
                      </button>
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        onClick={() => setEditingId(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <h3 style={{ margin: '0 0 6px', fontSize: '1rem' }}>
                      {rev.title}
                    </h3>
                    <p
                      style={{
                        margin: '0 0 14px',
                        color: 'var(--color-muted-text)',
                      }}
                    >
                      {rev.comment}
                    </p>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => startEdit(rev)}
                      >
                        <Edit3 size={14} /> Edit
                      </button>
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        onClick={() => handleDelete(rev.id)}
                      >
                        <Trash2 size={14} /> Delete
                      </button>
                    </div>
                  </>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
