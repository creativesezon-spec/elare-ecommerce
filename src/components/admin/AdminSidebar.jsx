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
import ElareLogo from '../common/ElareLogo';

const NAV_SECTIONS = [
  {
    group: 'MAIN',
    items: [
      { to: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard, perm: 'dashboard.view' },
      { to: '/admin/analytics', label: 'Sales Analytics', icon: BarChart3, perm: 'dashboard.view' },
    ],
  },
  {
    group: 'STORE MANAGEMENT',
    items: [
      { to: '/admin/products', label: 'Products', icon: Package, perm: ['products.read', 'inventory.read'] },
      { to: '/admin/categories', label: 'Categories', icon: FolderKanban, perm: ['categories.write', 'products.read', 'cms.read'] },
      { to: '/admin/inventory', label: 'Inventory', icon: Boxes, perm: 'inventory.read' },
      { to: '/admin/stock-movements', label: 'Stock Movements', icon: History, perm: 'inventory.read' },
      { to: '/admin/orders', label: 'Orders', icon: ShoppingBag, perm: 'orders.read' },
      { to: '/admin/payments', label: 'Payments', icon: CreditCard, perm: 'payments.read' },
      { to: '/admin/customers', label: 'Customers', icon: Users, perm: 'customers.read' },
    ],
  },
  {
    group: 'WEBSITE MANAGEMENT',
    items: [
      { to: '/admin/content', label: 'Homepage Content', icon: Layers, perm: 'cms.read' },
      { to: '/admin/atelier', label: 'Signature Atelier', icon: Sparkles, perm: 'cms.read' },
      { to: '/admin/collections', label: 'Collections', icon: Layers, perm: ['collections.write', 'cms.read'] },
      { to: '/admin/promotions', label: 'Promotions', icon: Tag, perm: 'promotions.read' },
      { to: '/admin/media', label: 'Media Library', icon: Image, perm: 'media.read' },
      { to: '/admin/reviews', label: 'Reviews', icon: MessageSquare, perm: 'reviews.read' },
    ],
  },
  {
    group: 'CUSTOMER SERVICE',
    items: [
      { to: '/admin/support', label: 'Support Tickets', icon: HelpCircle, perm: 'support.read' },
    ],
  },
  {
    group: 'ADMINISTRATION',
    items: [
      { to: '/admin/staff', label: 'Staff & Roles', icon: UserCog, perm: 'staff.manage' },
      { to: '/admin/reports', label: 'Reports', icon: FileBarChart, perm: ['reports.inventory', 'reports.orders', 'dashboard.view'] },
      { to: '/admin/audit-logs', label: 'Audit Logs', icon: Activity, perm: 'audit.read' },
      { to: '/admin/settings', label: 'System Settings', icon: Settings, perm: 'settings.manage' },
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
