const HISTORY_STACK_KEY = 'elare_nav_trail_v1';

const CATEGORY_LABELS = {
  skincare: 'Skincare',
  'face-makeup': 'Face Makeup',
  'lip-products': 'Lip Products',
  'eye-makeup': 'Eye Makeup',
  'beauty-essentials': 'Beauty Essentials',
  accessories: 'Makeup Accessories',
};

const COLLECTION_LABELS = {
  'rose-collection': 'Rose Collection',
  'everyday-elegance': 'Everyday Elegance',
  'skincare-ritual': 'Skincare Ritual',
  'beauty-edit': 'The Beauty Edit',
};

/**
 * Classifies routes so parent-child back links never loop between
 * sibling/detail pages (e.g. Product Details -> Shop -> Categories/Home).
 */
export function getRouteTier(pathname) {
  if (pathname === '/admin' || pathname === '/admin/dashboard') return 0;
  if (pathname === '/admin/products' || pathname === '/admin/orders' || pathname === '/admin/inventory') return 2;
  if (pathname.startsWith('/admin/products/') || pathname.startsWith('/admin/orders/')) return 3;
  if (pathname === '/') return 0;
  if (pathname === '/categories' || pathname === '/about' || pathname === '/contact') return 1;
  if (pathname === '/shop' || pathname === '/account' || pathname === '/wishlist' || pathname === '/orders') return 2;
  if (pathname === '/cart' || pathname === '/tracking' || pathname === '/addresses' || pathname === '/settings' || pathname === '/reviews' || pathname === '/notifications' || pathname === '/help') return 2;
  if (pathname.startsWith('/product/') || pathname.startsWith('/orders/') || pathname === '/checkout') return 3;
  return 2;
}

export function readNavTrail() {
  try {
    const raw = sessionStorage.getItem(HISTORY_STACK_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function recordNavLocation(pathname, search = '') {
  if (typeof window === 'undefined') return;
  const full = `${pathname}${search || ''}`;
  try {
    const trail = readNavTrail();
    const last = trail[trail.length - 1];
    if (last && last.full === full) return;

    const next = [...trail, { pathname, search: search || '', full, tier: getRouteTier(pathname) }].slice(-20);
    sessionStorage.setItem(HISTORY_STACK_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Resolves the most relevant preceding browse/list destination for a page
 * (works reliably even after a full browser refresh).
 */
export function resolvePreviousDestination(currentPathname, fallbackTo = '/', fallbackLabel = 'Back') {
  const currentTier = getRouteTier(currentPathname);
  const trail = readNavTrail();

  // Walk backwards past current page to find nearest valid lower-or-browse tier entry
  for (let i = trail.length - 1; i >= 0; i -= 1) {
    const entry = trail[i];
    if (entry.pathname === currentPathname) continue;
    // Prevent loops: never return to a higher tier (e.g. Shop -> Product Details)
    if (entry.tier > currentTier) continue;
    // For /shop -> only return to /categories or / (not back into /shop variants)
    if (currentPathname === '/shop' && entry.pathname === '/shop') continue;
    // For /categories -> return to /shop or /
    if (currentPathname === '/categories' && entry.pathname === '/categories') continue;

    return {
      to: entry.full,
      label: describeDestinationLabel(entry.pathname, entry.search, fallbackLabel),
    };
  }

  return {
    to: fallbackTo,
    label: fallbackLabel,
  };
}

export function describeDestinationLabel(pathname, search = '', defaultLabel = 'Back') {
  if (pathname === '/') return 'Back to Home';
  if (pathname === '/categories') return 'Back to Categories';
  if (pathname === '/wishlist') return 'Back to Wishlist';
  if (pathname === '/orders') return 'Back to My Orders';
  if (pathname === '/account') return 'Back to My Account';
  if (pathname === '/cart') return 'Back to Cart';

  if (pathname === '/shop') {
    const params = new URLSearchParams(search);
    if (params.get('search')) return 'Back to Search Results';
    if (params.get('newArrival') === 'true') return 'Back to New Arrivals';
    if (params.get('bestseller') === 'true') return 'Back to Best Sellers';
    const col = params.get('collection');
    if (col) return `Back to ${COLLECTION_LABELS[col] || 'Collection'}`;
    const cat = params.get('category');
    if (cat && CATEGORY_LABELS[cat]) return `Back to ${CATEGORY_LABELS[cat]}`;
    return 'Back to Shop';
  }

  return defaultLabel;
}
