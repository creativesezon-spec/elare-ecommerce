import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ChevronDown, Heart, ShoppingBag, Star } from 'lucide-react';
import { productService } from '../../services/productService';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import { formatCurrency, formatDate } from '../../utils/formatters';
import ProductGrid from '../../components/ProductGrid/ProductGrid';
import ProductDetailsGallery from '../../components/products/ProductDetailsGallery';
import BackButton from '../../components/common/BackButton';

function getShadeOptions(product) {
  if (!product) return [];
  const base = product.shadeOrSize;
  const slug = product.categorySlug;

  if (slug === 'face-makeup') {
    return [base, '01 Porcelain Petal', '03 Warm Rose Beige', '04 Golden Silk'].filter(
      (v, i, arr) => arr.indexOf(v) === i
    );
  }
  if (slug === 'lip-products') {
    return [base, '#102 Soft Peony', '#106 Vintage Mauve', '#108 Velvet Berry'].filter(
      (v, i, arr) => arr.indexOf(v) === i
    );
  }
  if (slug === 'eye-makeup') {
    return [base, 'Rosewood Edit', 'Champagne Dusk'].filter(
      (v, i, arr) => arr.indexOf(v) === i
    );
  }
  return [base];
}

export default function ProductDetails() {
  const { slug } = useParams();
  const { user, wishlistIds, toggleWishlist } = useAuth();
  const { addItem, openDrawer } = useCart();
  const { showToast } = useToast();

  const [product, setProduct] = useState(null);
  const [relatedProducts, setRelatedProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [quantity, setQuantity] = useState(1);
  const [selectedVariant, setSelectedVariant] = useState('');
  const [openMobileInfo, setOpenMobileInfo] = useState({ howToUse: true, ingredients: false });

  // Review state
  const [rating, setRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setQuantity(1);
    productService
      .getProductBySlug(slug)
      .then(async (res) => {
        if (!active) return;
        const loaded = res.product;
        setProduct(loaded);
        setSelectedVariant(loaded.shadeOrSize);

        try {
          if (user) {
            productService.recordView(slug).catch(() => {});
          }
          const relRes = await productService.getProducts({
            category: loaded.categorySlug,
          });
          if (active) {
            setRelatedProducts(
              (relRes.products || [])
                .filter((p) => p.id !== loaded.id)
                .slice(0, 4)
            );
          }
        } catch {
          if (active) setRelatedProducts([]);
        }
      })
      .catch(() => {
        if (active) {
          setProduct(null);
          setRelatedProducts([]);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  if (loading) {
    return (
      <div className="container section">
        <div
          className="skeleton-shimmer"
          style={{ height: 420, borderRadius: 'var(--radius-lg)' }}
        />
      </div>
    );
  }

  if (!product) {
    return (
      <div className="container section" style={{ textAlign: 'center' }}>
        <h1 className="section-title">Product Not Found</h1>
        <p style={{ color: 'var(--color-muted-text)', marginBottom: 24 }}>
          The beauty item you requested could not be found.
        </p>
        <Link to="/shop" className="btn btn-primary">
          Return to Boutique
        </Link>
      </div>
    );
  }

  const isWishlisted = wishlistIds.includes(product.id);
  const shadeOptions = getShadeOptions(product);
  const hasReviews = Number(product.reviewCount) > 0;

  const handleAddToCart = async () => {
    try {
      await addItem(
        {
          ...product,
          shadeOrSize: selectedVariant || product.shadeOrSize,
        },
        quantity
      );
      showToast(`${quantity} × ${product.name} added to your bag.`, 'success');
      openDrawer();
    } catch (err) {
      showToast(err.message || 'Could not add item to bag.', 'error');
    }
  };

  const handleToggleWishlist = async () => {
    if (!user) {
      showToast('Please sign in to save items to your wishlist.', 'info');
      return;
    }
    try {
      const res = await toggleWishlist(product.id);
      showToast(res.message, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleReviewSubmit = async (e) => {
    e.preventDefault();
    if (!user) {
      showToast('Please sign in to leave a product review.', 'info');
      return;
    }
    setReviewBusy(true);
    try {
      const res = await productService.addReview(product.slug, {
        rating,
        title: reviewTitle.trim(),
        comment: reviewComment.trim(),
      });
      setProduct(res.product);
      setReviewTitle('');
      setReviewComment('');
      showToast(res.message, 'success');
    } catch (err) {
      showToast(err.message || 'Could not submit review.', 'error');
    } finally {
      setReviewBusy(false);
    }
  };

  return (
    <section className="section section-blush product-details-section">
      <div className="container">
        <BackButton fallbackTo="/shop" fallbackLabel="Back to Shop" />

        <div className="two-col-detail two-col-detail--gallery">
          <ProductDetailsGallery
            images={product.images}
            fallbackUrl={product.imageUrl}
            productName={product.name}
          />

          <div>
            <span className="section-eyebrow">{product.categoryName}</span>
            <h1 className="section-title" style={{ marginBottom: 10 }}>
              {product.name}
            </h1>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 16,
                marginBottom: 18,
              }}
            >
              <span
                style={{
                  fontSize: '1.6rem',
                  fontWeight: 700,
                  color: 'var(--color-deep-rose)',
                }}
              >
                {formatCurrency(product.price)}
              </span>
              {product.originalPrice && (
                <span className="product-price-old" style={{ fontSize: '1.1rem' }}>
                  {formatCurrency(product.originalPrice)}
                </span>
              )}
              {product.discountPercent > 0 && (
                <span className="badge-discount">Save {product.discountPercent}%</span>
              )}
              {hasReviews && (
                <span className="rating-pill">
                  <Star
                    size={16}
                    fill="var(--color-dusty-rose)"
                    color="var(--color-dusty-rose)"
                  />
                  {Number(product.rating).toFixed(1)} ({product.reviewCount} reviews)
                </span>
              )}
            </div>

            <p style={{ color: 'var(--color-muted-text)', marginBottom: 20 }}>
              {product.fullDescription}
            </p>

            {/* Available Shades / Variations */}
            {shadeOptions.length > 1 && (
              <div style={{ marginBottom: 20 }}>
                <span
                  style={{
                    display: 'block',
                    fontSize: '0.84rem',
                    fontWeight: 600,
                    marginBottom: 8,
                  }}
                >
                  Available Shades / Variations:
                </span>
                <div className="filter-pills" role="group" aria-label="Choose shade or variation">
                  {shadeOptions.map((option) => (
                    <button
                      key={option}
                      type="button"
                      className={`filter-pill ${selectedVariant === option ? 'active' : ''}`}
                      onClick={() => setSelectedVariant(option)}
                    >
                      {option}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div
              className="surface-card"
              style={{ padding: 16, marginBottom: 22, background: 'var(--color-white)' }}
            >
              <div style={{ fontSize: '0.88rem', marginBottom: 6 }}>
                <strong>Selected Variation:</strong> {selectedVariant || product.shadeOrSize}
              </div>
              <div style={{ fontSize: '0.88rem', marginBottom: 6 }}>
                <strong>Category:</strong> {product.categoryName}
              </div>
              <div style={{ fontSize: '0.88rem', color: 'var(--color-success)' }}>
                <strong>Availability:</strong>{' '}
                {product.stock > 0 ? `${product.stock} in stock` : 'Out of stock'}
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: 14,
                marginBottom: 28,
              }}
            >
              <div className="qty-stepper" style={{ height: 46 }}>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  aria-label="Decrease quantity"
                  style={{ height: '100%', width: 40 }}
                >
                  -
                </button>
                <span style={{ minWidth: 36 }}>{quantity}</span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(25, q + 1))}
                  aria-label="Increase quantity"
                  style={{ height: '100%', width: 40 }}
                >
                  +
                </button>
              </div>

              <button
                type="button"
                className="btn btn-primary btn-lg"
                onClick={handleAddToCart}
                disabled={product.stock <= 0}
              >
                <ShoppingBag size={18} />
                Add to Cart
              </button>

              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleToggleWishlist}
                aria-label="Toggle wishlist"
              >
                <Heart
                  size={17}
                  fill={isWishlisted ? 'var(--color-deep-rose)' : 'none'}
                />
                {isWishlisted ? 'Saved' : 'Wishlist'}
              </button>
            </div>

            <div style={{ display: 'grid', gap: 14 }}>
              <div className={`surface-card details-collapsible-card ${openMobileInfo.howToUse ? 'is-open' : ''}`} style={{ padding: 18 }}>
                <button
                  type="button"
                  className="details-collapsible-trigger"
                  onClick={() =>
                    setOpenMobileInfo((prev) => ({ ...prev, howToUse: !prev.howToUse }))
                  }
                  aria-expanded={openMobileInfo.howToUse}
                >
                  <h2
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: '1.25rem',
                      margin: 0,
                    }}
                  >
                    How to Apply
                  </h2>
                  <ChevronDown size={18} className="details-collapsible-chevron" />
                </button>
                <p
                  className="details-collapsible-body"
                  style={{ margin: '6px 0 0', fontSize: '0.9rem', color: 'var(--color-muted-text)' }}
                >
                  {product.howToUse}
                </p>
              </div>
              <div className={`surface-card details-collapsible-card ${openMobileInfo.ingredients ? 'is-open' : ''}`} style={{ padding: 18 }}>
                <button
                  type="button"
                  className="details-collapsible-trigger"
                  onClick={() =>
                    setOpenMobileInfo((prev) => ({ ...prev, ingredients: !prev.ingredients }))
                  }
                  aria-expanded={openMobileInfo.ingredients}
                >
                  <h2
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: '1.25rem',
                      margin: 0,
                    }}
                  >
                    Key Ingredients &amp; Specifications
                  </h2>
                  <ChevronDown size={18} className="details-collapsible-chevron" />
                </button>
                <p
                  className="details-collapsible-body"
                  style={{ margin: '6px 0 0', fontSize: '0.9rem', color: 'var(--color-muted-text)' }}
                >
                  {product.ingredients}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Reviews Section */}
        <div style={{ marginTop: 64 }}>
          <h2 className="section-title" style={{ marginBottom: 24 }}>
            Client Reviews ({product.reviews?.length || 0})
          </h2>

          <div className="two-col-detail">
            <div style={{ display: 'grid', gap: 16 }}>
              {(product.reviews || []).length === 0 ? (
                <div className="surface-card">
                  <p style={{ margin: 0, color: 'var(--color-muted-text)' }}>
                    No reviews yet for this product. Be the first to share your thoughts.
                  </p>
                </div>
              ) : (
                (product.reviews || []).map((rev) => (
                  <article key={rev.id} className="surface-card">
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        marginBottom: 8,
                      }}
                    >
                      <strong>{rev.authorName}</strong>
                      <span className="rating-pill">
                        <Star
                          size={14}
                          fill="var(--color-deep-rose)"
                          color="var(--color-deep-rose)"
                        />
                        {rev.rating}.0
                      </span>
                    </div>
                    <h3 style={{ margin: '0 0 6px', fontSize: '1rem' }}>
                      {rev.title}
                    </h3>
                    <p
                      style={{
                        margin: '0 0 8px',
                        color: 'var(--color-muted-text)',
                        fontSize: '0.9rem',
                      }}
                    >
                      {rev.comment}
                    </p>
                    <span style={{ fontSize: '0.78rem', color: 'var(--color-dusty-rose)' }}>
                      {rev.verifiedPurchase ? 'Verified Buyer • ' : ''}
                      {formatDate(rev.createdAt)}
                    </span>
                  </article>
                ))
              )}
            </div>

            <div className="surface-card">
              <h3
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: '1.55rem',
                  margin: '0 0 8px',
                }}
              >
                Write a Review
              </h3>
              {user ? (
                <form onSubmit={handleReviewSubmit}>
                  <div className="form-field">
                    <label className="form-label" htmlFor="review-rating">
                      Rating
                    </label>
                    <select
                      id="review-rating"
                      className="form-select"
                      value={rating}
                      onChange={(e) => setRating(Number(e.target.value))}
                    >
                      <option value={5}>5 Stars — Extraordinary</option>
                      <option value={4}>4 Stars — Lovely</option>
                      <option value={3}>3 Stars — Good</option>
                      <option value={2}>2 Stars — Fair</option>
                      <option value={1}>1 Star — Needs Improvement</option>
                    </select>
                  </div>
                  <div className="form-field">
                    <label className="form-label" htmlFor="review-title">
                      Headline
                    </label>
                    <input
                      id="review-title"
                      type="text"
                      className="form-input"
                      placeholder="Summarize your impression"
                      value={reviewTitle}
                      onChange={(e) => setReviewTitle(e.target.value)}
                      required
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label" htmlFor="review-comment">
                      Your Experience
                    </label>
                    <textarea
                      id="review-comment"
                      rows={4}
                      className="form-textarea"
                      placeholder="Share texture, finish, and wear details..."
                      value={reviewComment}
                      onChange={(e) => setReviewComment(e.target.value)}
                      required
                    />
                  </div>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={reviewBusy}
                  >
                    {reviewBusy ? 'Submitting...' : 'Submit Review'}
                  </button>
                </form>
              ) : (
                <p style={{ color: 'var(--color-muted-text)' }}>
                  Please{' '}
                  <Link
                    to="/login"
                    style={{
                      color: 'var(--color-deep-rose)',
                      fontWeight: 600,
                      textDecoration: 'underline',
                    }}
                  >
                    sign in
                  </Link>{' '}
                  to leave a review for {product.name}.
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Related Products Section */}
        {relatedProducts.length > 0 && (
          <div style={{ marginTop: 72 }}>
            <div className="section-header">
              <div>
                <span className="section-eyebrow">Complete Your Ritual</span>
                <h2 className="section-title">Related Products</h2>
              </div>
              <Link
                to={`/shop?category=${encodeURIComponent(product.categorySlug)}`}
                className="btn btn-secondary btn-sm"
              >
                Explore {product.categoryName}
              </Link>
            </div>
            <ProductGrid products={relatedProducts} />
          </div>
        )}
      </div>

      {/* Mobile Sticky Quick Add to Cart Bar (hidden on tablet/desktop >=768px) */}
      <div className="mobile-sticky-atc" aria-label="Quick purchase bar">
        <div className="mobile-sticky-atc-meta">
          <span className="mobile-sticky-atc-name">{product.name}</span>
          <strong className="mobile-sticky-atc-price">{formatCurrency(product.price)}</strong>
        </div>
        <div className="mobile-sticky-atc-actions">
          <button
            type="button"
            className="icon-btn"
            onClick={handleToggleWishlist}
            aria-label={isWishlisted ? 'Remove from wishlist' : 'Add to wishlist'}
          >
            <Heart
              size={18}
              fill={isWishlisted ? 'var(--color-deep-rose)' : 'none'}
            />
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={handleAddToCart}
            disabled={product.stock <= 0}
          >
            <ShoppingBag size={16} />
            {product.stock > 0 ? 'Add to Cart' : 'Out of Stock'}
          </button>
        </div>
      </div>
    </section>
  );
}
