import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { authService } from '../services/authService';
import { productService } from '../services/productService';
import { customerService } from '../services/customerService';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [wishlistIds, setWishlistIds] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [loading, setLoading] = useState(true);

  const refreshWishlist = useCallback(async (activeUser) => {
    if (!activeUser) {
      setWishlistIds([]);
      return;
    }
    try {
      const res = await productService.getWishlist();
      setWishlistIds((res.items || []).map((i) => i.id));
    } catch {
      setWishlistIds([]);
    }
  }, []);

  const refreshNotifications = useCallback(async (activeUser) => {
    if (!activeUser) {
      setNotifications([]);
      setUnreadNotifications(0);
      return;
    }
    try {
      const res = await customerService.getNotifications();
      setNotifications(res.notifications || []);
      setUnreadNotifications(res.unreadCount || 0);
    } catch {
      setNotifications([]);
      setUnreadNotifications(0);
    }
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      await authService.initCsrf();
      const data = await authService.getCurrentUser();
      const activeUser = data.user || null;
      setUser(activeUser);
      await Promise.all([
        refreshWishlist(activeUser),
        refreshNotifications(activeUser),
      ]);
    } catch {
      setUser(null);
      setWishlistIds([]);
      setNotifications([]);
      setUnreadNotifications(0);
    } finally {
      setLoading(false);
    }
  }, [refreshWishlist, refreshNotifications]);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = async (credentials) => {
    const data = await authService.login(credentials);
    setUser(data.user);
    await Promise.all([
      refreshWishlist(data.user),
      refreshNotifications(data.user),
    ]);
    return data;
  };

  const register = async (payload) => {
    const data = await authService.register(payload);
    setUser(data.user);
    await Promise.all([
      refreshWishlist(data.user),
      refreshNotifications(data.user),
    ]);
    return data;
  };

  const logout = async () => {
    await authService.logout();
    setUser(null);
    setWishlistIds([]);
    setNotifications([]);
    setUnreadNotifications(0);
  };

  const toggleWishlist = async (productId, variantInfo = {}) => {
    const res = await productService.toggleWishlist(productId, variantInfo);
    setWishlistIds((prev) =>
      res.wishlisted
        ? [...new Set([...prev, productId])]
        : prev.filter((id) => id !== productId)
    );
    return res;
  };

  const updateUser = (nextUser) => {
    setUser(nextUser);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        wishlistIds,
        notifications,
        unreadNotifications,
        login,
        register,
        logout,
        refreshUser,
        refreshNotifications: () => refreshNotifications(user),
        toggleWishlist,
        updateUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
