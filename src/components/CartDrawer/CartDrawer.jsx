import { Link } from 'react-router-dom';
import { ShoppingBag, Trash2, X } from 'lucide-react';
import { useCart } from '../../context/CartContext';
import { formatCurrency } from '../../utils/formatters';

export default function CartDrawer() {
  const {
    items,
    subtotal,
    shippingEstimate,
    isDrawerOpen,
    closeDrawer,
    updateQuantity,
    removeItem,
  } = useCart();

  if (!isDrawerOpen) return null;

  return (
    <div
      className="drawer-backdrop"
      onClick={closeDrawer}
      role="dialog"
      aria-modal="true"
      aria-label="Shopping Bag"
    >
      <aside className="cart-drawer" onClick={(e) => e.stopPropagation()}>
        <div
          className="cart-drawer-header"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <ShoppingBag size={20} color="var(--color-deep-rose)" />
            <h2
              style={{
                margin: 0,
                fontFamily: 'var(--font-display)',
                fontSize: '1.5rem',
              }}
            >
              Your Beauty Bag
            </h2>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={closeDrawer}
            aria-label="Close shopping bag"
          >
            <X size={18} />
          </button>
        </div>

        <div className="cart-drawer-body">
          {items.length === 0 ? (
            <div style={{ textAlign: 'center', marginBlock: 'auto' }}>
              <p style={{ color: 'var(--color-muted-text)', marginBottom: 18 }}>
                Your beauty bag is waiting for something lovely.
              </p>
              <Link to="/shop" className="btn btn-primary" onClick={closeDrawer}>
                Continue Shopping
              </Link>
            </div>
          ) : (
            items.map((item) => (
              <div
                key={item.cartItemId || `${item.productId}-${item.shadeOrSize}`}
                style={{
                  display: 'flex',
                  gap: 14,
                  paddingBottom: 16,
                  borderBottom: '1px solid var(--color-subtle-border)',
                }}
              >
                <img
                  src={item.imageUrl}
                  alt={item.name}
                  style={{
                    width: 78,
                    height: 78,
                    borderRadius: 'var(--radius-sm)',
                    objectFit: 'cover',
                    background: 'var(--color-light-pink)',
                    flexShrink: 0,
                  }}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <Link
                    to={`/product/${item.slug}${item.variantId ? `?variant=${item.variantId}` : ''}`}
                    onClick={closeDrawer}
                    style={{ fontWeight: 600, fontSize: '0.94rem' }}
                  >
                    {item.name}
                  </Link>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: '0.78rem',
                      color: 'var(--color-muted-text)',
                      marginBlock: '2px 8px',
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
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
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
                    <strong style={{ color: 'var(--color-deep-rose)' }}>
                      {formatCurrency(item.price * item.quantity)}
                    </strong>
                    <button
                      type="button"
                      onClick={() =>
                        removeItem(
                          item.productId,
                          item.cartItemId,
                          item.shadeOrSize
                        )
                      }
                      aria-label={`Remove ${item.name}`}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: 'var(--color-muted-text)',
                      }}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {items.length > 0 && (
          <div className="cart-drawer-footer">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                marginBottom: 6,
                fontSize: '0.9rem',
              }}
            >
              <span>Subtotal</span>
              <strong>{formatCurrency(subtotal)}</strong>
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                marginBottom: 16,
                fontSize: '0.84rem',
                color: 'var(--color-muted-text)',
              }}
            >
              <span>Estimated Standard Shipping</span>
              <span>{formatCurrency(shippingEstimate)}</span>
            </div>
            <div style={{ display: 'grid', gap: 10 }}>
              <Link
                to="/checkout"
                className="btn btn-primary"
                onClick={closeDrawer}
              >
                Proceed to Checkout
              </Link>
              <Link
                to="/cart"
                className="btn btn-secondary"
                onClick={closeDrawer}
              >
                View Full Bag
              </Link>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
