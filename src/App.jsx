import { Suspense, lazy, useEffect } from 'react';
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
import { ADMIN_ROUTE_PERMISSIONS } from './config/adminPermissions';
import MainLayout from './layouts/MainLayout/MainLayout';
import AuthLayout from './layouts/AuthLayout/AuthLayout';
import ProtectedRoute from './components/ProtectedRoute/ProtectedRoute';
import Home from './pages/Home/Home';
import { recordNavLocation } from './utils/navigationContext';

// Lazy-loaded storefront & customer routes
const CustomerHome = lazy(() => import('./pages/customer/CustomerHome'));
const Shop = lazy(() => import('./pages/Shop/Shop'));
const Categories = lazy(() => import('./pages/Categories/Categories'));
const ProductDetails = lazy(() => import('./pages/ProductDetails/ProductDetails'));
const AuthPanel = lazy(() => import('./pages/Login/AuthPanel'));
const ResetPassword = lazy(() => import('./pages/ResetPassword/ResetPassword'));
const Cart = lazy(() => import('./pages/Cart/Cart'));
const Checkout = lazy(() => import('./pages/Checkout/Checkout'));
const Account = lazy(() => import('./pages/Account/Account'));
const About = lazy(() => import('./pages/About/About'));
const Contact = lazy(() => import('./pages/Contact/Contact'));
const Wishlist = lazy(() => import('./pages/customer/Wishlist'));
const MyOrders = lazy(() => import('./pages/customer/MyOrders'));
const OrderDetails = lazy(() => import('./pages/customer/OrderDetails'));
const OrderTracking = lazy(() => import('./pages/customer/OrderTracking'));
const MyAddresses = lazy(() => import('./pages/customer/MyAddresses'));
const AccountSettings = lazy(() => import('./pages/customer/AccountSettings'));
const MyReviews = lazy(() => import('./pages/customer/MyReviews'));
const Notifications = lazy(() => import('./pages/customer/Notifications'));
const HelpCenter = lazy(() => import('./pages/customer/HelpCenter'));
const PolicyPage = lazy(() => import('./pages/customer/PolicyPage'));

// Lazy-loaded administrator portal routes
const AdminLayout = lazy(() => import('./layouts/AdminLayout/AdminLayout'));
const AdminLogin = lazy(() => import('./pages/admin/AdminLogin'));
const Dashboard = lazy(() => import('./pages/admin/Dashboard'));
const Products = lazy(() => import('./pages/admin/Products'));
const ProductForm = lazy(() => import('./pages/admin/ProductForm'));
const Inventory = lazy(() => import('./pages/admin/Inventory'));
const StockMovements = lazy(() => import('./pages/admin/StockMovements'));
const Orders = lazy(() => import('./pages/admin/Orders'));
const OrderDetailAdmin = lazy(() => import('./pages/admin/OrderDetailAdmin'));
const Payments = lazy(() => import('./pages/admin/Payments'));
const Customers = lazy(() => import('./pages/admin/Customers'));
const WebsiteCms = lazy(() => import('./pages/admin/WebsiteCms'));
const Promotions = lazy(() => import('./pages/admin/Promotions'));
const ReviewsAdmin = lazy(() => import('./pages/admin/ReviewsAdmin'));
const SupportAdmin = lazy(() => import('./pages/admin/SupportAdmin'));
const ReportsAdmin = lazy(() => import('./pages/admin/ReportsAdmin'));
const StaffAdmin = lazy(() => import('./pages/admin/StaffAdmin'));
const AuditLogs = lazy(() => import('./pages/admin/AuditLogs'));
const SettingsAdmin = lazy(() => import('./pages/admin/SettingsAdmin'));

function RouteLoadingFallback() {
  return (
    <div className="container section" style={{ textAlign: 'center' }}>
      <div
        className="skeleton-shimmer"
        style={{ height: 320, borderRadius: 'var(--radius-xl)' }}
      />
    </div>
  );
}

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
                  <Suspense fallback={<RouteLoadingFallback />}>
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
                            <AdminPermGuard perm={ADMIN_ROUTE_PERMISSIONS.dashboard}>
                              <Dashboard />
                            </AdminPermGuard>
                          }
                        />
                        <Route
                          path="analytics"
                          element={
                            <AdminPermGuard perm={ADMIN_ROUTE_PERMISSIONS.analytics}>
                              <Dashboard analyticsOnly />
                            </AdminPermGuard>
                          }
                        />
                        <Route
                          path="products"
                          element={
                            <AdminPermGuard perm={ADMIN_ROUTE_PERMISSIONS.products}>
                              <Products />
                            </AdminPermGuard>
                          }
                        />
                        <Route
                          path="products/new"
                          element={
                            <AdminPermGuard perm={ADMIN_ROUTE_PERMISSIONS.productsWrite}>
                              <ProductForm />
                            </AdminPermGuard>
                          }
                        />
                        <Route
                          path="products/:id/edit"
                          element={
                            <AdminPermGuard perm={ADMIN_ROUTE_PERMISSIONS.productsWrite}>
                              <ProductForm />
                            </AdminPermGuard>
                          }
                        />
                        <Route
                          path="inventory"
                          element={
                            <AdminPermGuard perm={ADMIN_ROUTE_PERMISSIONS.inventory}>
                              <Inventory />
                            </AdminPermGuard>
                          }
                        />
                        <Route
                          path="stock-movements"
                          element={
                            <AdminPermGuard perm={ADMIN_ROUTE_PERMISSIONS.stockMovements}>
                              <StockMovements />
                            </AdminPermGuard>
                          }
                        />
                        <Route
                          path="orders"
                          element={
                            <AdminPermGuard perm={ADMIN_ROUTE_PERMISSIONS.orders}>
                              <Orders />
                            </AdminPermGuard>
                          }
                        />
                        <Route
                          path="orders/:orderNumber"
                          element={
                            <AdminPermGuard perm={ADMIN_ROUTE_PERMISSIONS.orders}>
                              <OrderDetailAdmin />
                            </AdminPermGuard>
                          }
                        />
                        <Route
                          path="payments"
                          element={
                            <AdminPermGuard perm={ADMIN_ROUTE_PERMISSIONS.payments}>
                              <Payments />
                            </AdminPermGuard>
                          }
                        />
                        <Route
                          path="customers"
                          element={
                            <AdminPermGuard perm={ADMIN_ROUTE_PERMISSIONS.customers}>
                              <Customers />
                            </AdminPermGuard>
                          }
                        />
                        <Route
                          path="content"
                          element={
                            <AdminPermGuard perm={ADMIN_ROUTE_PERMISSIONS.cms}>
                              <WebsiteCms initialTab="content" />
                            </AdminPermGuard>
                          }
                        />
                        <Route
                          path="atelier"
                          element={
                            <AdminPermGuard perm={ADMIN_ROUTE_PERMISSIONS.cms}>
                              <WebsiteCms initialTab="atelier" />
                            </AdminPermGuard>
                          }
                        />
                        <Route
                          path="categories"
                          element={
                            <AdminPermGuard perm={ADMIN_ROUTE_PERMISSIONS.categories}>
                              <WebsiteCms initialTab="categories" />
                            </AdminPermGuard>
                          }
                        />
                        <Route
                          path="collections"
                          element={
                            <AdminPermGuard perm={ADMIN_ROUTE_PERMISSIONS.collections}>
                              <WebsiteCms initialTab="collections" />
                            </AdminPermGuard>
                          }
                        />
                        <Route
                          path="media"
                          element={
                            <AdminPermGuard perm={ADMIN_ROUTE_PERMISSIONS.media}>
                              <WebsiteCms initialTab="media" />
                            </AdminPermGuard>
                          }
                        />
                        <Route
                          path="promotions"
                          element={
                            <AdminPermGuard perm={ADMIN_ROUTE_PERMISSIONS.promotions}>
                              <Promotions />
                            </AdminPermGuard>
                          }
                        />
                        <Route
                          path="reviews"
                          element={
                            <AdminPermGuard perm={ADMIN_ROUTE_PERMISSIONS.reviews}>
                              <ReviewsAdmin />
                            </AdminPermGuard>
                          }
                        />
                        <Route
                          path="support"
                          element={
                            <AdminPermGuard perm={ADMIN_ROUTE_PERMISSIONS.support}>
                              <SupportAdmin />
                            </AdminPermGuard>
                          }
                        />
                        <Route
                          path="reports"
                          element={
                            <AdminPermGuard perm={ADMIN_ROUTE_PERMISSIONS.reports}>
                              <ReportsAdmin />
                            </AdminPermGuard>
                          }
                        />
                        <Route
                          path="staff"
                          element={
                            <AdminPermGuard perm={ADMIN_ROUTE_PERMISSIONS.staff}>
                              <StaffAdmin />
                            </AdminPermGuard>
                          }
                        />
                        <Route
                          path="audit-logs"
                          element={
                            <AdminPermGuard perm={ADMIN_ROUTE_PERMISSIONS.auditLogs}>
                              <AuditLogs />
                            </AdminPermGuard>
                          }
                        />
                        <Route
                          path="settings"
                          element={
                            <AdminPermGuard perm={ADMIN_ROUTE_PERMISSIONS.settings}>
                              <SettingsAdmin />
                            </AdminPermGuard>
                          }
                        />
                      </Route>

                      <Route path="*" element={<Navigate to="/" replace />} />
                    </Routes>
                  </Suspense>
                </CartProvider>
              </AdminAuthProvider>
            </AuthProvider>
          </SiteConfigProvider>
        </ToastProvider>
      </BrowserRouter>
    </MotionConfig>
  );
}
