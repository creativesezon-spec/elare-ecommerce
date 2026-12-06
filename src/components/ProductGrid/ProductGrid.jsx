import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ShoppingBag, Star, X } from 'lucide-react';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import { formatCurrency } from '../../utils/formatters';
import ProductCard from '../ProductCard/ProductCard';
import ProductDetailsGallery from '../products/ProductDetailsGallery';

export default function ProductGrid({ products, emptyMessage = 'No products match your selection.' }) {
  const [quickViewProduct, setQuickViewProduct] = useState(null);
  const { addItem, openDrawer } = useCart();
  const { showToast } = useToast();

  if (!products || products.length === 0) {
    return (
      <div
        className="surface-card"
        style={{ textAlign: 'center', padding: '48px 24px' }}
      >
        <p style={{ margin: 0, color: 'var(--color-muted-text)' }}>
          {emptyMessage}
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="product-grid">
        {products.map((product) => (
          <ProductCard
            key={product.id}
            product={product}
            onQuickView={setQuickViewProduct}
          />
        ))}
      </div>

      {quickViewProduct && (
        <div
          className="modal-backdrop"
          onClick={() => setQuickViewProduct(null)}
          role="dialog"
          aria-modal="true"
          aria-label={`Quick view ${quickViewProduct.name}`}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setQuickViewProduct(null)}
              aria-label="Close quick view"
              style={{ position: 'absolute', top: 18, right: 18 }}
            >
              <X size={18} />
            </button>

            <div className="two-col-detail" style={{ gap: 28 }}>
              <ProductDetailsGallery
                images={quickViewProduct.images}
                fallbackUrl={quickViewProduct.imageUrl}
                productName={quickViewProduct.name}
                compact
              />

              <div>
                <span className="product-category-label">
                  {quickViewProduct.categoryName}
                </span>
                <h2
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: '2rem',
                    margin: '4px 0 8px',
                  }}
                >
                  {quickViewProduct.name}
                </h2>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 14,
                    marginBottom: 14,
                  }}
                >
                  <span
                    className="product-price"
                    style={{ fontSize: '1.35rem' }}
                  >
                    {formatCurrency(quickViewProduct.price)}
                  </span>
                  {quickViewProduct.originalPrice && (
                    <span className="product-price-old">
                      {formatCurrency(quickViewProduct.originalPrice)}
                    </span>
                  )}
                  {Number(quickViewProduct.reviewCount) > 0 && (
                    <span className="rating-pill">
                      <Star
                        size={15}
                        fill="var(--color-dusty-rose)"
                        color="var(--color-dusty-rose)"
                      />
                      {Number(quickViewProduct.rating).toFixed(1)} (
                      {quickViewProduct.reviewCount} reviews)
                    </span>
                  )}
                </div>

                <p style={{ color: 'var(--color-muted-text)', fontSize: '0.94rem' }}>
                  {quickViewProduct.fullDescription}
                </p>

                <p
                  style={{
                    fontSize: '0.86rem',
                    padding: '10px 14px',
                    background: 'var(--color-light-pink)',
                    borderRadius: 'var(--radius-sm)',
                    marginBottom: 20,
                  }}
                >
                  <strong>Variant:</strong> {quickViewProduct.shadeOrSize}
                </p>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={async () => {
                      try {
                        await addItem(quickViewProduct, 1);
                        showToast(
                          `${quickViewProduct.name} added to your bag.`,
                          'success'
                        );
                        setQuickViewProduct(null);
                        openDrawer();
                      } catch (err) {
                        showToast(err.message || 'Could not add item.', 'error');
                      }
                    }}
                  >
                    <ShoppingBag size={16} />
                    Add to Bag
                  </button>
                  <Link
                    to={`/product/${quickViewProduct.slug}`}
                    className="btn btn-secondary"
                    onClick={() => setQuickViewProduct(null)}
                  >
                    View Full Details
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
