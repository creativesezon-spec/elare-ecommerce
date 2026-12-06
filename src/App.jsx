import { useEffect } from 'react';
import { MotionConfig } from 'framer-motion';
import {
  BrowserRouter,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AdminAuthProvider, useAdminAuth } from './context/AdminAuthContext';
import { SiteConfigProvider } from './context/SiteConfigContext';
import { CartProvider } from './context/CartContext';
import { ToastProvider } from './context/ToastContext';
import MainLayout from './layouts/MainLayout/MainLayout';
import AuthLayout from './layouts/AuthLayout/AuthLayout';
import AdminLayout from './layouts/AdminLayout/AdminLayout';
import ProtectedRoute from './components/ProtectedRoute/ProtectedRoute';
import AdminLogin from './pages/admin/AdminLogin';
import Dashboard from './pages/admin/Dashboard';
import Products from './pages/admin/Products';
import ProductForm from './pages/admin/ProductForm';
import Inventory from './pages/admin/Inventory';
import StockMovements from './pages/admin/StockMovements';
import Orders from './pages/admin/Orders';
import OrderDetailAdmin from './pages/admin/OrderDetailAdmin';
import Payments from './pages/admin/Payments';
import Customers from './pages/admin/Customers';
import WebsiteCms from './pages/admin/WebsiteCms';
import Promotions from './pages/admin/Promotions';
import ReviewsAdmin from './pages/admin/ReviewsAdmin';
import SupportAdmin from './pages/admin/SupportAdmin';
import ReportsAdmin from './pages/admin/ReportsAdmin';
import StaffAdmin from './pages/admin/StaffAdmin';
import AuditLogs from './pages/admin/AuditLogs';
import SettingsAdmin from './pages/admin/SettingsAdmin';
import Home from './pages/Home/Home';
import CustomerHome from './pages/customer/CustomerHome';
import Shop from './pages/Shop/Shop';
import Categories from './pages/Categories/Categories';
import ProductDetails from './pages/ProductDetails/ProductDetails';
import AuthPanel from './pages/Login/AuthPanel';
import ResetPassword from './pages/ResetPassword/ResetPassword';
import Cart from './pages/Cart/Cart';
import Checkout from './pages/Checkout/Checkout';
import Account from './pages/Account/Account';
import About from './pages/About/About';
import Contact from './pages/Contact/Contact';
import Wishlist from './pages/customer/Wishlist';
import MyOrders from './pages/customer/MyOrders';
import OrderDetails from './pages/customer/OrderDetails';
import OrderTracking from './pages/customer/OrderTracking';
import MyAddresses from './pages/customer/MyAddresses';
import AccountSettings from './pages/customer/AccountSettings';
import MyReviews from './pages/customer/MyReviews';
import Notifications from './pages/customer/Notifications';
import HelpCenter from './pages/customer/HelpCenter';
import PolicyPage from './pages/customer/PolicyPage';
import { recordNavLocation } from './utils/navigationContext';

function ScrollToTop() {
  const { pathname, search } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [pathname]);

  useEffect(() => {
    recordNavLocation(pathname, search);
  }, [pathname, search]);

  return null;
}

/**
 * Auth-aware Homepage Switcher:
 * - Guest mode (!user): displays the original Elaré public marketing landing page.
 * - Authenticated mode (user): displays the personalized Elaré customer shopping homepage.
 */
function AuthAwareHome() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="container section" style={{ textAlign: 'center' }}>
        <div
          className="skeleton-shimmer"
          style={{ height: 380, borderRadius: 'var(--radius-xl)' }}
        />
      </div>
    );
  }

  return user ? <CustomerHome /> : <Home />;
}

/**
 * Keeps AuthLayout + AuthPanel mounted across /login <-> /register
 * so the glassmorphism sliding transition plays without remounting.
 */
function AuthPortalShell() {
  return (
    <AuthLayout>
      <AuthPanel />
      <Outlet />
    </AuthLayout>
  );
}

function AdminPermGuard({ perm, children }) {
  const { hasPermission } = useAdminAuth();
  if (perm && !hasPermission(perm)) {
    return (
      <div className="admin-card" style={{ textAlign: 'center', padding: '3rem 1.5rem' }}>
        <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.5rem', marginBottom: '0.5rem' }}>
          Access Restricted
        </h2>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
          Your administrator role does not include permission to access this module.
        </p>
      </div>
    );
  }
  return children;
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <ToastProvider>
          <SiteConfigProvider>
            <AuthProvider>
              <AdminAuthProvider>
                <CartProvider>
                  <ScrollToTop />
                  <Routes>
                <Route element={<MainLayout />}>
                  <Route path="/" element={<AuthAwareHome />} />
                  <Route path="/shop" element={<Shop />} />
                  <Route path="/categories" element={<Categories />} />
                  <Route path="/product/:slug" element={<ProductDetails />} />
                  <Route path="/cart" element={<Cart />} />
                  <Route path="/about" element={<About />} />
                  <Route path="/contact" element={<Contact />} />
                  <Route path="/privacy" element={<PolicyPage mode="privacy" />} />
                  <Route path="/terms" element={<PolicyPage mode="terms" />} />

                  {/* Protected Customer Routes */}
                  <Route
                    path="/checkout"
                    element={
                      <ProtectedRoute>
                        <Checkout />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/account"
                    element={
                      <ProtectedRoute>
                        <Account />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/wishlist"
                    element={
                      <ProtectedRoute>
                        <Wishlist />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/orders"
                    element={
                      <ProtectedRoute>
                        <MyOrders />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/orders/:orderNumber"
                    element={
                      <ProtectedRoute>
                        <OrderDetails />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/tracking"
                    element={
                      <ProtectedRoute>
                        <OrderTracking />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/addresses"
                    element={
                      <ProtectedRoute>
                        <MyAddresses />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/settings"
                    element={
                      <ProtectedRoute>
                        <AccountSettings />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/reviews"
                    element={
                      <ProtectedRoute>
                        <MyReviews />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/notifications"
                    element={
                      <ProtectedRoute>
                        <Notifications />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/help"
                    element={
                      <ProtectedRoute>
                        <HelpCenter />
                      </ProtectedRoute>
                    }
                  />
                </Route>

                <Route element={<AuthPortalShell />}>
                  <Route path="/login" element={null} />
                  <Route path="/register" element={null} />
                </Route>

                <Route path="/reset-password" element={<ResetPassword />} />

                {/* Isolated Elaré Administrator Portal */}
                <Route path="/admin/login" element={<AdminLogin />} />
                <Route path="/admin" element={<AdminLayout />}>
                  <Route index element={<Navigate to="/admin/dashboard" replace />} />
                  <Route
                    path="dashboard"
                    element={
                      <AdminPermGuard perm="dashboard.view">
                        <Dashboard />
                      </AdminPermGuard>
                    }
                  />
                  <Route
                    path="analytics"
                    element={
                      <AdminPermGuard perm="dashboard.view">
                        <Dashboard analyticsOnly />
                      </AdminPermGuard>
                    }
                  />
                  <Route
                    path="products"
                    element={
                      <AdminPermGuard perm="products.read">
                        <Products />
                      </AdminPermGuard>
                    }
                  />
                  <Route
                    path="products/new"
                    element={
                      <AdminPermGuard perm="products.write">
                        <ProductForm />
                      </AdminPermGuard>
                    }
                  />
                  <Route
                    path="products/:id/edit"
                    element={
                      <AdminPermGuard perm="products.write">
                        <ProductForm />
                      </AdminPermGuard>
                    }
                  />
                  <Route
                    path="inventory"
                    element={
                      <AdminPermGuard perm="inventory.read">
                        <Inventory />
                      </AdminPermGuard>
                    }
                  />
                  <Route
                    path="stock-movements"
                    element={
                      <AdminPermGuard perm="inventory.read">
                        <StockMovements />
                      </AdminPermGuard>
                    }
                  />
                  <Route
                    path="orders"
                    element={
                      <AdminPermGuard perm="orders.read">
                        <Orders />
                      </AdminPermGuard>
                    }
                  />
                  <Route
                    path="orders/:orderNumber"
                    element={
                      <AdminPermGuard perm="orders.read">
                        <OrderDetailAdmin />
                      </AdminPermGuard>
                    }
                  />
                  <Route
                    path="payments"
                    element={
                      <AdminPermGuard perm="payments.read">
                        <Payments />
                      </AdminPermGuard>
                    }
                  />
                  <Route
                    path="customers"
                    element={
                      <AdminPermGuard perm="customers.read">
                        <Customers />
                      </AdminPermGuard>
                    }
                  />
                  <Route
                    path="content"
                    element={
                      <AdminPermGuard perm="cms.read">
                        <WebsiteCms initialTab="content" />
                      </AdminPermGuard>
                    }
                  />
                  <Route
                    path="atelier"
                    element={
                      <AdminPermGuard perm="cms.read">
                        <WebsiteCms initialTab="atelier" />
                      </AdminPermGuard>
                    }
                  />
                  <Route
                    path="categories"
                    element={
                      <AdminPermGuard perm={['cms.read', 'categories.write']}>
                        <WebsiteCms initialTab="categories" />
                      </AdminPermGuard>
                    }
                  />
                  <Route
                    path="collections"
                    element={
                      <AdminPermGuard perm={['cms.read', 'collections.write']}>
                        <WebsiteCms initialTab="collections" />
                      </AdminPermGuard>
                    }
                  />
                  <Route
                    path="media"
                    element={
                      <AdminPermGuard perm="media.read">
                        <WebsiteCms initialTab="media" />
                      </AdminPermGuard>
                    }
                  />
                  <Route
                    path="promotions"
                    element={
                      <AdminPermGuard perm="promotions.read">
                        <Promotions />
                      </AdminPermGuard>
                    }
                  />
                  <Route
                    path="reviews"
                    element={
                      <AdminPermGuard perm="reviews.read">
                        <ReviewsAdmin />
                      </AdminPermGuard>
                    }
                  />
                  <Route
                    path="support"
                    element={
                      <AdminPermGuard perm="support.read">
                        <SupportAdmin />
                      </AdminPermGuard>
                    }
                  />
                  <Route
                    path="reports"
                    element={
                      <AdminPermGuard
                        perm={['reports.sales', 'reports.inventory', 'reports.orders', 'reports.customers']}
                      >
                        <ReportsAdmin />
                      </AdminPermGuard>
                    }
                  />
                  <Route
                    path="staff"
                    element={
                      <AdminPermGuard perm="staff.read">
                        <StaffAdmin />
                      </AdminPermGuard>
                    }
                  />
                  <Route
                    path="audit-logs"
                    element={
                      <AdminPermGuard perm="audit.read">
                        <AuditLogs />
                      </AdminPermGuard>
                    }
                  />
                  <Route
                    path="settings"
                    element={
                      <AdminPermGuard perm="settings.read">
                        <SettingsAdmin />
                      </AdminPermGuard>
                    }
                  />
                </Route>

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
                </CartProvider>
              </AdminAuthProvider>
            </AuthProvider>
          </SiteConfigProvider>
        </ToastProvider>
      </BrowserRouter>
    </MotionConfig>
  );
}
