import { Link } from 'react-router-dom';
import { ArrowRight, Trash2 } from 'lucide-react';
import { useCart } from '../../context/CartContext';
import { formatCurrency } from '../../utils/formatters';
import BackButton from '../../components/common/BackButton';

export default function Cart() {
  const {
    items,
    subtotal,
    shippingEstimate,
    taxEstimate,
    totalEstimate,
    updateQuantity,
    removeItem,
  } = useCart();

  return (
    <section className="section section-blush">
      <div className="container">
        <BackButton fallbackTo="/shop" label="Continue Shopping" />
        <span className="section-eyebrow">Beauty Bag</span>
        <h1 className="section-title" style={{ marginBottom: 28 }}>
          Your Shopping Bag
        </h1>

        {items.length === 0 ? (
          <div
            className="surface-card"
            style={{ textAlign: 'center', padding: '56px 24px' }}
          >
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.8rem' }}>
              Your beauty bag is waiting for something lovely.
            </h2>
            <p style={{ color: 'var(--color-muted-text)', marginBottom: 22 }}>
              Discover skincare serums, velvet lipsticks, and luminous face
              essentials crafted by Elaré.
            </p>
            <Link to="/shop" className="btn btn-primary">
              Continue Shopping
            </Link>
          </div>
        ) : (
          <div className="cart-page-layout">
            <div className="surface-card" style={{ display: 'grid', gap: 18 }}>
              {items.map((item) => (
                <div
                  key={item.cartItemId || `${item.productId}-${item.shadeOrSize}`}
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    gap: 18,
                    paddingBottom: 18,
                    borderBottom: '1px solid var(--color-subtle-border)',
                  }}
                >
                  <img
                    src={item.imageUrl}
                    alt={item.name}
                    style={{
                      width: 96,
                      height: 96,
                      borderRadius: 'var(--radius-sm)',
                      objectFit: 'cover',
                      background: 'var(--color-light-pink)',
                    }}
                  />
                  <div style={{ flex: 1, minWidth: 180 }}>
                    <Link
                      to={`/product/${item.slug}${item.variantId ? `?variant=${item.variantId}` : ''}`}
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontSize: '1.35rem',
                        fontWeight: 600,
                      }}
                    >
                      {item.name}
                    </Link>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 6,
                        fontSize: '0.84rem',
                        color: 'var(--color-muted-text)',
                      }}
                    >
                      {item.swatchColor && (
                        <span
                          className="elare-swatch-mini-dot"
                          style={{ backgroundColor: item.swatchColor }}
                          aria-hidden="true"
                        />
                      )}
                      <span>{item.shadeOrSize}</span>
                      {item.variantSku && (
                        <span style={{ opacity: 0.72 }}>&bull; {item.variantSku}</span>
                      )}
                    </div>
                    <div
                      style={{
                        fontSize: '0.9rem',
                        color: 'var(--color-deep-rose)',
                        fontWeight: 600,
                        marginTop: 4,
                      }}
                    >
                      {formatCurrency(item.price)} each
                    </div>
                  </div>

                  <div className="qty-stepper">
                    <button
                      type="button"
                      onClick={() =>
                        updateQuantity(
                          item.productId,
                          item.quantity - 1,
                          item.cartItemId,
                          item.shadeOrSize
                        )
                      }
                      aria-label="Decrease quantity"
                    >
                      -
                    </button>
                    <span>{item.quantity}</span>
                    <button
                      type="button"
                      onClick={() =>
                        updateQuantity(
                          item.productId,
                          item.quantity + 1,
                          item.cartItemId,
                          item.shadeOrSize
                        )
                      }
                      aria-label="Increase quantity"
                    >
                      +
                    </button>
                  </div>

                  <strong
                    style={{
                      minWidth: 80,
                      textAlign: 'right',
                      color: 'var(--color-deep-rose)',
                    }}
                  >
                    {formatCurrency(item.price * item.quantity)}
                  </strong>

                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() =>
                      removeItem(
                        item.productId,
                        item.cartItemId,
                        item.shadeOrSize
                      )
                    }
                    aria-label={`Remove ${item.name}`}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
            </div>

            <aside className="surface-card">
              <h2
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: '1.65rem',
                  margin: '0 0 18px',
                }}
              >
                Order Summary
              </h2>

              <div style={{ display: 'grid', gap: 10, fontSize: '0.94rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Subtotal</span>
                  <strong>{formatCurrency(subtotal)}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Estimated Standard Shipping</span>
                  <span>{formatCurrency(shippingEstimate)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Estimated Tax (8%)</span>
                  <span>{formatCurrency(taxEstimate)}</span>
                </div>
                <hr
                  style={{
                    border: 0,
                    borderTop: '1px solid var(--color-subtle-border)',
                    marginBlock: 6,
                  }}
                />
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: '1.12rem',
                  }}
                >
                  <strong>Estimated Total</strong>
                  <strong style={{ color: 'var(--color-deep-rose)' }}>
                    {formatCurrency(totalEstimate)}
                  </strong>
                </div>
              </div>

              <Link
                to="/checkout"
                className="btn btn-primary"
                style={{ width: '100%', marginTop: 18 }}
              >
                Proceed to Checkout
                <ArrowRight size={17} />
              </Link>
              <Link
                to="/shop"
                className="btn btn-secondary"
                style={{ width: '100%', marginTop: 10 }}
              >
                Continue Shopping
              </Link>
            </aside>
          </div>
        )}
      </div>
    </section>
  );
}
