export const ADMIN_ROLES = [
  'super_admin',
  'inventory_manager',
  'order_manager',
  'content_manager',
  'support_staff',
];

export const ROLE_LABELS = {
  super_admin: 'Super Administrator',
  inventory_manager: 'Inventory Manager',
  order_manager: 'Order Manager',
  content_manager: 'Content Manager',
  support_staff: 'Customer Support Staff',
  customer: 'Customer',
};

export const ROLE_PERMISSIONS = {
  super_admin: ['*'],
  inventory_manager: [
    'dashboard.view',
    'products.read',
    'inventory.read',
    'inventory.write',
    'reports.inventory',
    'notifications.read',
    'media.read',
  ],
  order_manager: [
    'dashboard.view',
    'orders.read',
    'orders.write',
    'payments.read',
    'payments.write',
    'customers.read',
    'reports.orders',
    'notifications.read',
  ],
  content_manager: [
    'dashboard.view',
    'products.read',
    'cms.read',
    'cms.write',
    'categories.write',
    'collections.write',
    'promotions.read',
    'promotions.write',
    'media.read',
    'media.write',
    'reviews.read',
    'reviews.write',
    'notifications.read',
  ],
  support_staff: [
    'dashboard.view',
    'customers.read',
    'orders.read',
    'support.read',
    'support.write',
    'reviews.read',
    'notifications.read',
  ],
};

export function isAdminRole(role) {
  return ADMIN_ROLES.includes(String(role || ''));
}

export function getPermissionsForRole(role) {
  return ROLE_PERMISSIONS[role] || [];
}

export function hasPermission(role, permission) {
  if (!isAdminRole(role)) return false;
  const perms = getPermissionsForRole(role);
  if (perms.includes('*')) return true;
  if (Array.isArray(permission)) {
    return permission.some((p) => perms.includes(p));
  }
  return perms.includes(permission);
}
