import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useAuth } from './AuthContext';
import { cartService } from '../services/cartService';

const CartContext = createContext(null);
const CART_STORAGE_KEY = 'elare_shopping_bag_php_v2';

function readGuestCart() {
  try {
    const saved = localStorage.getItem(CART_STORAGE_KEY);
    const parsed = saved ? JSON.parse(saved) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function CartProvider({ children }) {
  const { user } = useAuth();
  const [items, setItems] = useState(readGuestCart);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const prevUserIdRef = useRef(null);

  // Sync with backend database cart when authenticated
  const syncFromServer = useCallback(async () => {
    try {
      const data = await cartService.getCart();
      setItems(data.items || []);
    } catch {
      // Keep current state if transient error
    }
  }, []);

  useEffect(() => {
    if (user?.id) {
      const guestItems = readGuestCart();
      if (prevUserIdRef.current !== user.id) {
        prevUserIdRef.current = user.id;
        if (guestItems.length > 0) {
          cartService
            .mergeGuestCart(guestItems)
            .then((res) => {
              setItems(res.items || []);
              localStorage.removeItem(CART_STORAGE_KEY);
            })
            .catch(() => syncFromServer());
        } else {
          syncFromServer();
        }
      }
    } else {
      prevUserIdRef.current = null;
      setItems(readGuestCart());
    }
  }, [user?.id, syncFromServer]);

  // Persist guest cart in localStorage only when unauthenticated
  useEffect(() => {
    if (!user) {
      try {
        localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
      } catch {
        // Ignore storage quota issues
      }
    }
  }, [items, user]);

  const addItem = async (product, quantity = 1, variant = null) => {
    const resolvedVariantObj =
      variant ||
      (Array.isArray(product.variants) && product.variants.length > 0
        ? product.variants.find((v) => v.isActive && v.stock > 0) || product.variants[0]
        : null);

    const selectedVariant =
      resolvedVariantObj?.variantName ||
      (typeof product.shadeOrSize === 'string' ? product.shadeOrSize : '') ||
      '';
    const variantId = resolvedVariantObj?.id || product.variantId || null;
    const variantSku = resolvedVariantObj?.sku || product.sku || '';
    const unitPrice = Number(
      resolvedVariantObj?.effectivePrice ?? resolvedVariantObj?.price ?? product.price
    );
    const itemImage = resolvedVariantObj?.productImageUrl || product.imageUrl;
    const availStock =
      resolvedVariantObj !== null && resolvedVariantObj !== undefined
        ? Number(resolvedVariantObj.stock ?? 0)
        : Number(product.stock ?? 0);

    if (user) {
      const data = await cartService.addItem({
        productId: product.id,
        variantId,
        quantity,
        selectedVariant,
      });
      setItems(data.items || []);
      return;
    }

    setItems((prev) => {
      const existing = prev.find(
        (i) => i.productId === product.id && i.shadeOrSize === selectedVariant
      );
      if (existing) {
        return prev.map((i) =>
          i.productId === product.id && i.shadeOrSize === selectedVariant
            ? { ...i, quantity: Math.min(availStock || 25, 25, i.quantity + quantity) }
            : i
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          variantId,
          variantSku,
          slug: product.slug,
          name: product.name,
          price: unitPrice,
          imageUrl: itemImage,
          shadeOrSize: selectedVariant,
          shadeName: resolvedVariantObj?.shadeName || selectedVariant,
          swatchColor: resolvedVariantObj?.swatchColor || '',
          stock: availStock,
          quantity: Math.min(availStock || 25, 25, Math.max(1, quantity)),
        },
      ];
    });
  };

  const updateQuantity = async (productId, nextQuantity, cartItemId = null, shadeOrSize = null) => {
    if (user && cartItemId) {
      const data = await cartService.updateItem(cartItemId, nextQuantity);
      setItems(data.items || []);
      return;
    }

    if (nextQuantity <= 0) {
      await removeItem(productId, cartItemId, shadeOrSize);
      return;
    }
    setItems((prev) =>
      prev.map((i) =>
        i.productId === productId && (!shadeOrSize || i.shadeOrSize === shadeOrSize)
          ? { ...i, quantity: Math.min(25, nextQuantity) }
          : i
      )
    );
  };

  const removeItem = async (productId, cartItemId = null, shadeOrSize = null) => {
    if (user && cartItemId) {
      const data = await cartService.removeItem(cartItemId);
      setItems(data.items || []);
      return;
    }

    setItems((prev) =>
      prev.filter(
        (i) =>
          !(i.productId === productId && (!shadeOrSize || i.shadeOrSize === shadeOrSize))
      )
    );
  };

  const clearCart = async () => {
    if (user) {
      await cartService.clearCart().catch(() => {});
    } else {
      localStorage.removeItem(CART_STORAGE_KEY);
    }
    setItems([]);
  };

  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = Number(
    items.reduce((sum, item) => sum + item.price * item.quantity, 0).toFixed(2)
  );
  const shippingEstimate = subtotal === 0 ? 0 : 45;
  const taxEstimate = Number((subtotal * 0.08).toFixed(2));
  const totalEstimate = Number(
    (subtotal + shippingEstimate + taxEstimate).toFixed(2)
  );

  return (
    <CartContext.Provider
      value={{
        items,
        itemCount,
        subtotal,
        shippingEstimate,
        taxEstimate,
        totalEstimate,
        isDrawerOpen,
        openDrawer: () => setIsDrawerOpen(true),
        closeDrawer: () => setIsDrawerOpen(false),
        addItem,
        updateQuantity,
        removeItem,
        clearCart,
        syncFromServer,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used within CartProvider');
  return ctx;
}
