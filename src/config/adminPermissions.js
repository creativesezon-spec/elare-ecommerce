/**
 * Frontend route & navigation permission requirements aligned directly with
 * `server/config/roles.js` and `server/routes/adminRoutes.js`.
 */
export const ADMIN_ROUTE_PERMISSIONS = {
  dashboard: 'dashboard.view',
  analytics: 'dashboard.view',
  products: ['products.read', 'inventory.read'],
  productsWrite: ['products.write', 'inventory.write'],
  categories: ['categories.write', 'products.read', 'cms.read'],
  inventory: 'inventory.read',
  stockMovements: 'inventory.read',
  orders: 'orders.read',
  payments: 'payments.read',
  customers: 'customers.read',
  cms: 'cms.read',
  collections: ['collections.write', 'cms.read'],
  promotions: 'promotions.read',
  media: 'media.read',
  reviews: 'reviews.read',
  support: 'support.read',
  reports: ['reports.inventory', 'reports.orders', 'dashboard.view'],
  staff: 'staff.manage',
  auditLogs: 'audit.read',
  settings: 'settings.manage',
};

export function checkAdminPermission(grantedPermissions, requiredPermission) {
  if (!Array.isArray(grantedPermissions)) return false;
  if (grantedPermissions.includes('*')) return true;
  if (!requiredPermission) return true;
  if (Array.isArray(requiredPermission)) {
    return requiredPermission.some((perm) => grantedPermissions.includes(perm));
  }
  return grantedPermissions.includes(requiredPermission);
}
