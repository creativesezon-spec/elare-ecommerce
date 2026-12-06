import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { productService } from '../../services/productService';
import ProductGrid from '../../components/ProductGrid/ProductGrid';
import BackButton from '../../components/common/BackButton';

const PRICE_RANGES = [
  { id: 'all', label: 'All Prices', min: '', max: '' },
  { id: 'under-200', label: 'Under ₱200', min: '', max: '199.99' },
  { id: '200-350', label: '₱200 – ₱350', min: '200', max: '350' },
  { id: 'over-350', label: '₱350+', min: '350.01', max: '' },
];

export default function Shop() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);

  const activeCategory = searchParams.get('category') || 'all';
  const activeSearch = searchParams.get('search') || '';
  const activeSort = searchParams.get('sort') || 'featured';
  const activeCollection = searchParams.get('collection') || '';
  const activePriceRange = searchParams.get('price') || 'all';
  const bestseller = searchParams.get('bestseller') || '';
  const newArrival = searchParams.get('newArrival') || '';

  const [searchInput, setSearchInput] = useState(activeSearch);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  useEffect(() => {
    setSearchInput(activeSearch);
  }, [activeSearch]);

  useEffect(() => {
    productService
      .getCategories()
      .then((res) => setCategories(res.categories || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const priceCfg =
      PRICE_RANGES.find((p) => p.id === activePriceRange) || PRICE_RANGES[0];

    productService
      .getProducts({
        category: activeCategory,
        search: activeSearch,
        sort: activeSort,
        collection: activeCollection,
        minPrice: priceCfg.min,
        maxPrice: priceCfg.max,
        bestseller,
        newArrival,
      })
      .then((res) => {
        if (active) setProducts(res.products || []);
      })
      .catch(() => {
        if (active) setProducts([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [
    activeCategory,
    activeSearch,
    activeSort,
    activeCollection,
    activePriceRange,
    bestseller,
    newArrival,
  ]);

  const updateFilter = (key, value) => {
    const next = new URLSearchParams(searchParams);
    if (!value || value === 'all') next.delete(key);
    else next.set(key, value);
    if (key === 'category') {
      next.delete('bestseller');
      next.delete('newArrival');
      next.delete('collection');
    }
    setSearchParams(next);
  };

  const toggleFlag = (key) => {
    const next = new URLSearchParams(searchParams);
    if (next.get(key) === 'true') next.delete(key);
    else {
      next.delete('bestseller');
      next.delete('newArrival');
      next.delete('collection');
      next.set(key, 'true');
    }
    setSearchParams(next);
  };

  const clearAllFilters = () => {
    setSearchInput('');
    setSearchParams({});
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    updateFilter('search', searchInput.trim());
  };

  const hasActiveFilters =
    activeCategory !== 'all' ||
    activeSearch ||
    activeCollection ||
    activePriceRange !== 'all' ||
    bestseller === 'true' ||
    newArrival === 'true';

  const activeFilterCount =
    (activeCategory !== 'all' ? 1 : 0) +
    (activePriceRange !== 'all' ? 1 : 0) +
    (bestseller === 'true' ? 1 : 0) +
    (newArrival === 'true' ? 1 : 0) +
    (activeCollection ? 1 : 0);

  return (
    <section className="section section-blush">
      <div className="container">
        <BackButton fallbackTo="/" fallbackLabel="Back to Home" />
        <div style={{ marginBottom: 22 }}>
          <span className="section-eyebrow">Elaré Boutique</span>
          <h1 className="section-title">Luxury Cosmetics &amp; Skincare</h1>
          <p className="section-subtitle">
            Explore our complete collection of radiant complexion essentials,
            velvet lip colors, and rose-infused treatments.
          </p>
        </div>

        {/* Mobile-Optimized Search + Filter Drawer Trigger (Hidden on Desktop) */}
        <div className="shop-mobile-controls">
          <form
            onSubmit={handleSearchSubmit}
            className="shop-mobile-search-form"
            role="search"
          >
            <Search size={18} color="var(--color-dusty-rose)" />
            <input
              type="search"
              className="shop-mobile-search-input"
              placeholder="Search beauty essentials..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              aria-label="Filter products by keyword"
            />
            {searchInput && (
              <button
                type="button"
                className="shop-mobile-search-clear"
                onClick={() => {
                  setSearchInput('');
                  if (activeSearch) updateFilter('search', '');
                }}
                aria-label="Clear search"
              >
                <X size={16} />
              </button>
            )}
            <button type="submit" className="btn btn-primary btn-sm">
              Search
            </button>
          </form>

          <div className="shop-mobile-action-row">
            <button
              type="button"
              className="btn btn-secondary btn-sm shop-mobile-filter-trigger"
              onClick={() => setMobileFiltersOpen(true)}
            >
              <SlidersHorizontal size={16} />
              Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
            </button>

            <select
              className="form-select shop-mobile-sort-select"
              value={activeSort}
              onChange={(e) => updateFilter('sort', e.target.value)}
              aria-label="Sort products"
            >
              <option value="featured">Sort: Featured</option>
              <option value="relevance">Relevance</option>
              <option value="newest">Newest</option>
              <option value="rating">Highest Rated</option>
              <option value="price-asc">Price: Low to High</option>
              <option value="price-desc">Price: High to Low</option>
            </select>
          </div>
        </div>

        {mobileFiltersOpen && (
          <div
            className="shop-filter-sheet-backdrop"
            onClick={() => setMobileFiltersOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-label="Filter products"
          >
            <div
              className="shop-filter-sheet"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="shop-filter-sheet-header">
                <strong>Filter &amp; Sort</strong>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setMobileFiltersOpen(false)}
                  aria-label="Close filters"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="shop-filter-sheet-body">
                <div>
                  <span className="form-label" style={{ display: 'block', marginBottom: 8 }}>
                    Categories &amp; Highlights
                  </span>
                  <div className="filter-pills">
                    <button
                      type="button"
                      className={`filter-pill ${
                        activeCategory === 'all' && !bestseller && !newArrival && !activeCollection
                          ? 'active'
                          : ''
                      }`}
                      onClick={clearAllFilters}
                    >
                      All Products
                    </button>
                    {categories.map((cat) => (
                      <button
                        key={cat.slug}
                        type="button"
                        className={`filter-pill ${activeCategory === cat.slug ? 'active' : ''}`}
                        onClick={() => updateFilter('category', cat.slug)}
                      >
                        {cat.name}
                      </button>
                    ))}
                    <button
                      type="button"
                      className={`filter-pill ${newArrival === 'true' ? 'active' : ''}`}
                      onClick={() => toggleFlag('newArrival')}
                    >
                      New Arrivals
                    </button>
                    <button
                      type="button"
                      className={`filter-pill ${bestseller === 'true' ? 'active' : ''}`}
                      onClick={() => toggleFlag('bestseller')}
                    >
                      Best Sellers
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    className="form-label"
                    htmlFor="mobile-price-range"
                    style={{ display: 'block', marginBottom: 8 }}
                  >
                    Price Range (PHP)
                  </label>
                  <div className="filter-pills" id="mobile-price-range">
                    {PRICE_RANGES.map((range) => (
                      <button
                        key={range.id}
                        type="button"
                        className={`filter-pill ${activePriceRange === range.id ? 'active' : ''}`}
                        onClick={() => updateFilter('price', range.id)}
                      >
                        {range.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="shop-filter-sheet-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    clearAllFilters();
                    setMobileFiltersOpen(false);
                  }}
                >
                  Clear All
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setMobileFiltersOpen(false)}
                >
                  View {products.length} Result{products.length === 1 ? '' : 's'}
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="shop-toolbar">
          <div className="filter-pills" role="group" aria-label="Filter by category">
            <button
              type="button"
              className={`filter-pill ${
                activeCategory === 'all' && !bestseller && !newArrival && !activeCollection
                  ? 'active'
                  : ''
              }`}
              onClick={clearAllFilters}
            >
              All Products
            </button>
            {categories.map((cat) => (
              <button
                key={cat.slug}
                type="button"
                className={`filter-pill ${activeCategory === cat.slug ? 'active' : ''}`}
                onClick={() => updateFilter('category', cat.slug)}
              >
                {cat.name}
              </button>
            ))}
            <button
              type="button"
              className={`filter-pill ${newArrival === 'true' ? 'active' : ''}`}
              onClick={() => toggleFlag('newArrival')}
            >
              New Arrivals
            </button>
            <button
              type="button"
              className={`filter-pill ${bestseller === 'true' ? 'active' : ''}`}
              onClick={() => toggleFlag('bestseller')}
            >
              Best Sellers
            </button>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <form
              onSubmit={handleSearchSubmit}
              className="search-bar-form"
              style={{ background: 'var(--color-white)' }}
            >
              <Search size={16} color="var(--color-dusty-rose)" />
              <input
                type="search"
                className="search-bar-input"
                placeholder="Search products..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                aria-label="Filter products by keyword"
              />
            </form>

            <select
              className="form-select"
              style={{ width: 'auto', minWidth: 150 }}
              value={activePriceRange}
              onChange={(e) => updateFilter('price', e.target.value)}
              aria-label="Filter by price range"
            >
              {PRICE_RANGES.map((range) => (
                <option key={range.id} value={range.id}>
                  {range.label}
                </option>
              ))}
            </select>

            <select
              className="form-select"
              style={{ width: 'auto', minWidth: 180 }}
              value={activeSort}
              onChange={(e) => updateFilter('sort', e.target.value)}
              aria-label="Sort products"
            >
              <option value="featured">Sort: Featured</option>
              <option value="relevance">Relevance</option>
              <option value="newest">Newest</option>
              <option value="rating">Highest Rated</option>
              <option value="price-asc">Price: Low to High</option>
              <option value="price-desc">Price: High to Low</option>
            </select>
          </div>
        </div>

        {hasActiveFilters && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 18,
              fontSize: '0.88rem',
              color: 'var(--color-muted-text)',
            }}
          >
            <span>
              Showing {products.length} product{products.length === 1 ? '' : 's'}
              {activeSearch ? ` for "${activeSearch}"` : ''}
            </span>
            <button
              type="button"
              className="btn btn-soft btn-sm"
              onClick={clearAllFilters}
            >
              <X size={14} /> Clear Filters
            </button>
          </div>
        )}

        {loading ? (
          <div className="product-grid">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="skeleton-shimmer"
                style={{ height: 360, borderRadius: 'var(--radius-md)' }}
              />
            ))}
          </div>
        ) : (
          <ProductGrid
            products={products}
            emptyMessage="No Elaré products matched your current filter. Try clearing your filters or exploring another category."
          />
        )}
      </div>
    </section>
  );
}
