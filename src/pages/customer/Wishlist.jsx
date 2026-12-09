import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, ShoppingBag, Trash2 } from 'lucide-react';
import { productService } from '../../services/productService';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import { formatCurrency } from '../../utils/formatters';
import ProductImageCarousel from '../../components/products/ProductImageCarousel';
import BackButton from '../../components/common/BackButton';

export default function Wishlist() {
  const { toggleWishlist } = useAuth();
  const { addItem, openDrawer } = useCart();
  const { showToast } = useToast();

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    productService
      .getWishlist()
      .then((res) => setItems(res.items || []))
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, []);

  const handleRemove = async (productId) => {
    await toggleWishlist(productId, { removeOnly: true });
    setItems((prev) => prev.filter((item) => item.id !== productId));
    showToast('Removed from your wishlist.', 'info');
  };

  const handleMoveToCart = async (item) => {
    try {
      const savedVariantObj = item.savedVariantId
        ? {
            id: item.savedVariantId,
            variantName: item.savedVariantName || item.shadeOrSize,
            shadeName: item.savedShadeName || item.savedVariantName,
            swatchColor: item.savedSwatchColor || '',
            sku: item.savedVariantSku || '',
            price: item.price,
            productImageUrl: item.imageUrl,
            stock: item.stock,
          }
        : null;
      await addItem(item, 1, savedVariantObj);
      await toggleWishlist(item.id, { removeOnly: true });
      setItems((prev) => prev.filter((i) => i.id !== item.id));
      showToast(`${item.name} moved to your beauty bag.`, 'success');
      openDrawer();
    } catch (err) {
      showToast(err.message || 'Could not move item to bag.', 'error');
    }
  };

  return (
    <section className="section section-blush">
      <div className="container">
        <BackButton fallbackTo="/shop" fallbackLabel="Back to Shop" />
        <div style={{ marginBottom: 28 }}>
          <span className="section-eyebrow">Saved Favorites</span>
          <h1 className="section-title">My Wishlist</h1>
        </div>

        {loading ? (
          <div className="product-grid">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="skeleton-shimmer"
                style={{ height: 320, borderRadius: 'var(--radius-md)' }}
              />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div
            className="surface-card"
            style={{ textAlign: 'center', padding: '56px 24px' }}
          >
            <Heart
              size={34}
              color="var(--color-dusty-rose)"
              style={{ marginInline: 'auto', marginBottom: 12 }}
            />
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.8rem' }}>
              Your favorite beauty discoveries will live here.
            </h2>
            <p style={{ color: 'var(--color-muted-text)', marginBottom: 22 }}>
              Tap the heart icon on any Elaré product to save it for later.
            </p>
            <Link to="/shop" className="btn btn-primary">
              Explore Boutique
            </Link>
          </div>
        ) : (
          <div className="product-grid">
            {items.map((item) => {
              const detailLink = `/product/${item.slug}${
                item.savedVariantId ? `?variant=${item.savedVariantId}` : ''
              }`;
              return (
              <article key={item.id} className="product-card">
                <div className="product-media">
                  <ProductImageCarousel
                    images={item.images}
                    fallbackUrl={item.imageUrl}
                    productName={item.name}
                    to={detailLink}
                  />
                </div>
                <div className="product-body">
                  <span className="product-category-label">
                    {item.categoryName}
                  </span>
                  <h2 className="product-title">
                    <Link
                      to={detailLink}
                      state={{ from: '/wishlist', backLabel: 'Back to Wishlist' }}
                    >
                      {item.name}
                    </Link>
                  </h2>
                  {item.savedVariantName && (
                    <div className="elare-swatch-compact-label" style={{ marginBottom: 4 }}>
                      {item.savedSwatchColor && (
                        <span
                          className="elare-swatch-mini-dot"
                          style={{ backgroundColor: item.savedSwatchColor }}
                          aria-hidden="true"
                        />
                      )}
                      <span>Shade: {item.savedShadeName || item.savedVariantName}</span>
                    </div>
                  )}
                  <p className="product-desc">{item.shortDescription}</p>
                  <div className="product-price" style={{ marginBottom: 14 }}>
                    {formatCurrency(item.price)}
                  </div>
                  <div className="wishlist-actions-row">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      style={{ flex: 1 }}
                      onClick={() => handleMoveToCart(item)}
                      disabled={item.stock <= 0}
                    >
                      <ShoppingBag size={14} /> Move to Bag
                    </button>
                    <button
                      type="button"
                      className="btn btn-soft btn-sm"
                      onClick={() => handleRemove(item.id)}
                      aria-label={`Remove ${item.name} from wishlist`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
