import { NavLink } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Boxes,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  FileBarChart,
  FolderKanban,
  HelpCircle,
  History,
  Image,
  LayoutDashboard,
  Layers,
  MessageSquare,
  Package,
  Settings,
  ShoppingBag,
  Sparkles,
  Tag,
  Users,
  UserCog,
  X,
} from 'lucide-react';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { ADMIN_ROUTE_PERMISSIONS } from '../../config/adminPermissions';
import ElareLogo from '../common/ElareLogo';

const NAV_SECTIONS = [
  {
    group: 'MAIN',
    items: [
      { to: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard, perm: ADMIN_ROUTE_PERMISSIONS.dashboard },
      { to: '/admin/analytics', label: 'Sales Analytics', icon: BarChart3, perm: ADMIN_ROUTE_PERMISSIONS.analytics },
    ],
  },
  {
    group: 'STORE MANAGEMENT',
    items: [
      { to: '/admin/products', label: 'Products', icon: Package, perm: ADMIN_ROUTE_PERMISSIONS.products },
      { to: '/admin/categories', label: 'Categories', icon: FolderKanban, perm: ADMIN_ROUTE_PERMISSIONS.categories },
      { to: '/admin/inventory', label: 'Inventory', icon: Boxes, perm: ADMIN_ROUTE_PERMISSIONS.inventory },
      { to: '/admin/stock-movements', label: 'Stock Movements', icon: History, perm: ADMIN_ROUTE_PERMISSIONS.stockMovements },
      { to: '/admin/orders', label: 'Orders', icon: ShoppingBag, perm: ADMIN_ROUTE_PERMISSIONS.orders },
      { to: '/admin/payments', label: 'Payments', icon: CreditCard, perm: ADMIN_ROUTE_PERMISSIONS.payments },
      { to: '/admin/customers', label: 'Customers', icon: Users, perm: ADMIN_ROUTE_PERMISSIONS.customers },
    ],
  },
  {
    group: 'WEBSITE MANAGEMENT',
    items: [
      { to: '/admin/content', label: 'Homepage Content', icon: Layers, perm: ADMIN_ROUTE_PERMISSIONS.cms },
      { to: '/admin/atelier', label: 'Signature Atelier', icon: Sparkles, perm: ADMIN_ROUTE_PERMISSIONS.cms },
      { to: '/admin/collections', label: 'Collections', icon: Layers, perm: ADMIN_ROUTE_PERMISSIONS.collections },
      { to: '/admin/promotions', label: 'Promotions', icon: Tag, perm: ADMIN_ROUTE_PERMISSIONS.promotions },
      { to: '/admin/media', label: 'Media Library', icon: Image, perm: ADMIN_ROUTE_PERMISSIONS.media },
      { to: '/admin/reviews', label: 'Reviews', icon: MessageSquare, perm: ADMIN_ROUTE_PERMISSIONS.reviews },
    ],
  },
  {
    group: 'CUSTOMER SERVICE',
    items: [
      { to: '/admin/support', label: 'Support Tickets', icon: HelpCircle, perm: ADMIN_ROUTE_PERMISSIONS.support },
    ],
  },
  {
    group: 'ADMINISTRATION',
    items: [
      { to: '/admin/staff', label: 'Staff & Roles', icon: UserCog, perm: ADMIN_ROUTE_PERMISSIONS.staff },
      { to: '/admin/reports', label: 'Reports', icon: FileBarChart, perm: ADMIN_ROUTE_PERMISSIONS.reports },
      { to: '/admin/audit-logs', label: 'Audit Logs', icon: Activity, perm: ADMIN_ROUTE_PERMISSIONS.auditLogs },
      { to: '/admin/settings', label: 'System Settings', icon: Settings, perm: ADMIN_ROUTE_PERMISSIONS.settings },
    ],
  },
];

export default function AdminSidebar({ collapsed, onToggleCollapse, mobileOpen, onCloseMobile }) {
  const { hasPermission } = useAdminAuth();

  const navBody = (isMobile = false) => (
    <>
      <div className="admin-sidebar-head">
        <div className="admin-brand-wrap">
          <ElareLogo size="sm" />
          <span className="admin-brand-badge">Admin</span>
        </div>
        {isMobile ? (
          <button type="button" className="icon-btn" onClick={onCloseMobile} aria-label="Close navigation">
            <X size={18} />
          </button>
        ) : (
          <button
            type="button"
            className="icon-btn"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight size={17} /> : <ChevronLeft size={17} />}
          </button>
        )}
      </div>

      <nav className="admin-nav-groups" aria-label="Administrator navigation">
        {NAV_SECTIONS.map((sec) => {
          const visibleItems = sec.items.filter((item) => hasPermission(item.perm));
          if (visibleItems.length === 0) return null;
          return (
            <div key={sec.group}>
              <div className="admin-nav-group-label">{sec.group}</div>
              <ul className="admin-nav-list">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <li key={item.to}>
                      <NavLink
                        to={item.to}
                        onClick={isMobile ? onCloseMobile : undefined}
                        className={({ isActive }) =>
                          `admin-nav-link ${isActive ? 'active' : ''}`
                        }
                        title={collapsed && !isMobile ? item.label : undefined}
                      >
                        <Icon size={17} style={{ flexShrink: 0 }} />
                        <span className="admin-nav-text">{item.label}</span>
                      </NavLink>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>
    </>
  );

  return (
    <>
      <aside className="admin-sidebar admin-sidebar--desktop">
        {navBody(false)}
      </aside>

      {mobileOpen && (
        <div
          className="admin-drawer-backdrop"
          onClick={onCloseMobile}
          role="dialog"
          aria-modal="true"
          aria-label="Mobile Admin Navigation"
        >
          <aside
            className="admin-sidebar"
            style={{ width: 270 }}
            onClick={(e) => e.stopPropagation()}
          >
            {navBody(true)}
          </aside>
        </div>
      )}
    </>
  );
}
