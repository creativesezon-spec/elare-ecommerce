import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { adminService } from '../services/adminService';
import { authService } from '../services/authService';

const AdminAuthContext = createContext(null);

export function AdminAuthProvider({ children }) {
  const [adminUser, setAdminUser] = useState(null);
  const [adminLoading, setAdminLoading] = useState(true);
  const [adminNotifications, setAdminNotifications] = useState([]);
  const [unreadAdminCount, setUnreadAdminCount] = useState(0);

  const refreshAdminNotifications = useCallback(async (activeAdmin) => {
    if (!activeAdmin) {
      setAdminNotifications([]);
      setUnreadAdminCount(0);
      return;
    }
    try {
      const data = await adminService.getNotifications();
      setAdminNotifications(data.notifications || []);
      setUnreadAdminCount(data.unreadCount || 0);
    } catch {
      // Preserve last known state silently
    }
  }, []);

  const refreshAdmin = useCallback(async () => {
    try {
      await authService.initCsrf();
      const res = await adminService.getMe();
      const loaded = res.admin || null;
      setAdminUser(loaded);
      await refreshAdminNotifications(loaded);
    } catch {
      setAdminUser(null);
      setAdminNotifications([]);
      setUnreadAdminCount(0);
    } finally {
      setAdminLoading(false);
    }
  }, [refreshAdminNotifications]);

  useEffect(() => {
    refreshAdmin();
  }, [refreshAdmin]);

  const adminLogin = async (credentials) => {
    const res = await adminService.login(credentials);
    setAdminUser(res.admin);
    await refreshAdminNotifications(res.admin);
    return res;
  };

  const adminLogout = async () => {
    await adminService.logout();
    setAdminUser(null);
    setAdminNotifications([]);
    setUnreadAdminCount(0);
  };

  const hasPermission = useCallback(
    (perm) => {
      if (!adminUser) return false;
      const perms = adminUser.permissions || [];
      if (perms.includes('*')) return true;
      if (Array.isArray(perm)) return perm.some((p) => perms.includes(p));
      return perms.includes(perm);
    },
    [adminUser]
  );

  return (
    <AdminAuthContext.Provider
      value={{
        adminUser,
        adminLoading,
        adminNotifications,
        unreadAdminCount,
        hasPermission,
        adminLogin,
        adminLogout,
        refreshAdmin,
        refreshAdminNotifications: () => refreshAdminNotifications(adminUser),
      }}
    >
      {children}
    </AdminAuthContext.Provider>
  );
}

export function useAdminAuth() {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) throw new Error('useAdminAuth must be used within AdminAuthProvider');
  return ctx;
}
