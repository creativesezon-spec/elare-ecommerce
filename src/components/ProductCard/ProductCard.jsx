import { Link, useLocation } from 'react-router-dom';
import { Eye, Heart, ShoppingBag, Star } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import { formatCurrency } from '../../utils/formatters';
import { describeDestinationLabel } from '../../utils/navigationContext';
import ProductImageCarousel from '../products/ProductImageCarousel';

export default function ProductCard({ product, onQuickView }) {
  const { user, wishlistIds, toggleWishlist } = useAuth();
  const { addItem, openDrawer } = useCart();
  const { showToast } = useToast();
  const location = useLocation();

  const linkState = {
    from: `${location.pathname}${location.search}`,
    backLabel: describeDestinationLabel(location.pathname, location.search, 'Back'),
  };

  const isWishlisted = wishlistIds.includes(product.id);
  const hasReviews = Number(product.reviewCount) > 0;

  const handleAddToCart = async () => {
    try {
      await addItem(product, 1);
      showToast(`${product.name} added to your bag.`, 'success');
      openDrawer();
    } catch (err) {
      showToast(err.message || 'Could not add item to bag.', 'error');
    }
  };

  const handleWishlist = async () => {
    if (!user) {
      showToast('Please sign in to save favorites to your wishlist.', 'info');
      return;
    }
    try {
      const res = await toggleWishlist(product.id);
      showToast(res.message, 'success');
    } catch (err) {
      showToast(err.message || 'Could not update wishlist.', 'error');
    }
  };

  return (
    <article className="product-card animate-fade-up">
      <div className="product-media">
        <div className="product-badges">
          {product.discountPercent > 0 && (
            <span className="badge-discount">-{product.discountPercent}%</span>
          )}
          {product.isBestseller && <span className="badge-tag">Best Seller</span>}
          {!product.isBestseller && product.isNewArrival && (
            <span className="badge-tag">New Arrival</span>
          )}
        </div>

        <div className="product-card-overlay-actions">
          <button
            type="button"
            className={`card-circle-btn ${isWishlisted ? 'active' : ''}`}
            onClick={handleWishlist}
            aria-label={isWishlisted ? 'Remove from wishlist' : 'Add to wishlist'}
            title="Save to Wishlist"
          >
            <Heart size={16} fill={isWishlisted ? 'currentColor' : 'none'} />
          </button>
          {onQuickView && (
            <button
              type="button"
              className="card-circle-btn"
              onClick={() => onQuickView(product)}
              aria-label={`Quick view ${product.name}`}
              title="Quick View"
            >
              <Eye size={16} />
            </button>
          )}
        </div>

        <ProductImageCarousel
          images={product.images}
          fallbackUrl={product.imageUrl}
          productName={product.name}
          to={`/product/${product.slug}`}
        />
      </div>

      <div className="product-body">
        <span className="product-category-label">{product.categoryName}</span>
        <h3 className="product-title">
          <Link to={`/product/${product.slug}`} state={linkState}>
            {product.name}
          </Link>
        </h3>
        <p className="product-desc">{product.shortDescription}</p>

        <div className="product-meta-row">
          <div className="product-price-wrap">
            <span className="product-price">{formatCurrency(product.price)}</span>
            {product.originalPrice && (
              <span className="product-price-old">
                {formatCurrency(product.originalPrice)}
              </span>
            )}
          </div>
          {hasReviews && (
            <div
              className="rating-pill"
              aria-label={`Rated ${product.rating} out of 5 from ${product.reviewCount} reviews`}
            >
              <Star
                size={14}
                fill="var(--color-dusty-rose)"
                color="var(--color-dusty-rose)"
              />
              <span>{Number(product.rating).toFixed(1)}</span>
            </div>
          )}
        </div>

        <div className="product-actions-row">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={handleAddToCart}
            disabled={product.stock <= 0}
          >
            <ShoppingBag size={15} />
            {product.stock > 0 ? 'Add to Cart' : 'Out of Stock'}
          </button>
          {onQuickView && (
            <button
              type="button"
              className="btn btn-soft btn-sm"
              onClick={() => onQuickView(product)}
            >
              Quick View
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
