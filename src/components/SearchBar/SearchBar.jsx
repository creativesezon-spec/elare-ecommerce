import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Clock, Search, X } from 'lucide-react';
import { productService } from '../../services/productService';
import { formatCurrency } from '../../utils/formatters';

const RECENT_SEARCHES_KEY = 'elare_recent_searches';

function readRecentSearches() {
  try {
    const raw = sessionStorage.getItem(RECENT_SEARCHES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.slice(0, 5) : [];
  } catch {
    return [];
  }
}

export default function SearchBar({
  onSearchComplete,
  className = '',
  placeholder = 'Search serums, lipsticks...',
  showSuggestions = false,
}) {
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const [searching, setSearching] = useState(false);
  const [recentSearches, setRecentSearches] = useState(readRecentSearches);
  const wrapRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    const handleOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setFocused(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    if (!showSuggestions) return undefined;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setSearching(false);
      return undefined;
    }

    let active = true;
    setSearching(true);
    const timer = setTimeout(() => {
      productService
        .getProducts({ search: trimmed, sort: 'relevance' })
        .then((res) => {
          if (active) setSuggestions((res.products || []).slice(0, 5));
        })
        .catch(() => {
          if (active) setSuggestions([]);
        })
        .finally(() => {
          if (active) setSearching(false);
        });
    }, 220);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, showSuggestions]);

  const recordRecentSearch = (term) => {
    if (!term) return;
    const updated = [term, ...recentSearches.filter((t) => t !== term)].slice(0, 5);
    setRecentSearches(updated);
    try {
      sessionStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(updated));
    } catch {
      // Ignore storage failures
    }
  };

  const executeSearch = (term) => {
    const trimmed = term.trim();
    if (trimmed) {
      recordRecentSearch(trimmed);
      navigate(`/shop?search=${encodeURIComponent(trimmed)}&sort=relevance`);
    } else {
      navigate('/shop');
    }
    setFocused(false);
    onSearchComplete?.();
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    executeSearch(query);
  };

  const handleClear = () => {
    setQuery('');
    setSuggestions([]);
  };

  const showDropdown =
    showSuggestions &&
    focused &&
    (query.trim().length >= 2 || recentSearches.length > 0);

  return (
    <div className="search-bar-container" ref={wrapRef}>
      <form
        className={`search-bar-form ${className}`}
        onSubmit={handleSubmit}
        role="search"
        aria-label="Search cosmetics"
      >
        <Search size={16} color="var(--color-dusty-rose)" aria-hidden="true" />
        <input
          type="search"
          className="search-bar-input"
          placeholder={placeholder}
          value={query}
          onFocus={() => setFocused(true)}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search products"
        />
        {query && (
          <button
            type="button"
            className="search-clear-btn"
            onClick={handleClear}
            aria-label="Clear search"
          >
            <X size={14} />
          </button>
        )}
      </form>

      {showDropdown && (
        <div className="search-suggestions-panel" role="listbox">
          {query.trim().length >= 2 ? (
            searching ? (
              <div className="search-suggestion-empty">Searching Elaré catalog...</div>
            ) : suggestions.length === 0 ? (
              <div className="search-suggestion-empty">
                No beauty essentials matched &ldquo;{query.trim()}&rdquo;.
              </div>
            ) : (
              <>
                {suggestions.map((p) => (
                  <Link
                    key={p.id}
                    to={`/product/${p.slug}`}
                    className="search-suggestion-item"
                    onClick={() => {
                      recordRecentSearch(query.trim());
                      setFocused(false);
                    }}
                  >
                    <img src={p.imageUrl} alt={p.name} />
                    <div style={{ flex: 1 }}>
                      <strong>{p.name}</strong>
                      <span>{p.categoryName}</span>
                    </div>
                    <strong style={{ color: 'var(--color-deep-rose)' }}>
                      {formatCurrency(p.price)}
                    </strong>
                  </Link>
                ))}
                <button
                  type="button"
                  className="search-view-all-btn"
                  onClick={() => executeSearch(query)}
                >
                  View all results for &ldquo;{query.trim()}&rdquo;
                </button>
              </>
            )
          ) : (
            <div>
              <div className="search-recent-header">Recent Searches</div>
              {recentSearches.map((term) => (
                <button
                  key={term}
                  type="button"
                  className="search-recent-item"
                  onClick={() => {
                    setQuery(term);
                    executeSearch(term);
                  }}
                >
                  <Clock size={14} color="var(--color-dusty-rose)" />
                  <span>{term}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
