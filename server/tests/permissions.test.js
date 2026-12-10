import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  ADMIN_ROLES,
  ROLE_PERMISSIONS,
  getPermissionsForRole,
  hasPermission,
  isAdminRole,
} from '../config/roles.js';
import { authorizePermission } from '../middleware/adminMiddleware.js';
import {
  ADMIN_ROUTE_PERMISSIONS,
  checkAdminPermission,
} from '../../src/config/adminPermissions.js';
import {
  assertIsolatedTestDatabaseUrl,
  isLoopbackHostname,
  shouldDisableSslForTestDatabase,
} from './testIsolation.js';

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

test('Frontend ADMIN_ROUTE_PERMISSIONS matches backend RBAC definitions with zero phantom keys', () => {
  const allDefinedRolePerms = new Set(Object.values(ROLE_PERMISSIONS).flat());
  const superAdminExclusivePerms = new Set([
    'staff.manage',
    'settings.manage',
    'audit.read',
    'products.write',
    'customers.write',
  ]);

  for (const [routeKey, required] of Object.entries(ADMIN_ROUTE_PERMISSIONS)) {
    const list = Array.isArray(required) ? required : [required];
    assert.ok(list.length > 0, `Route ${routeKey} must declare at least one permission`);
    for (const perm of list) {
      assert.ok(
        allDefinedRolePerms.has(perm) || superAdminExclusivePerms.has(perm),
        `Frontend route "${routeKey}" references unknown permission "${perm}"`
      );
    }
  }

  assert.equal(ADMIN_ROUTE_PERMISSIONS.staff, 'staff.manage');
  assert.equal(ADMIN_ROUTE_PERMISSIONS.settings, 'settings.manage');
  assert.deepEqual(ADMIN_ROUTE_PERMISSIONS.products, ['products.read', 'inventory.read']);
  assert.deepEqual(ADMIN_ROUTE_PERMISSIONS.productsWrite, ['products.write', 'inventory.write']);
  assert.deepEqual(ADMIN_ROUTE_PERMISSIONS.categories, [
    'categories.write',
    'products.read',
    'cms.read',
  ]);
  assert.deepEqual(ADMIN_ROUTE_PERMISSIONS.reports, [
    'reports.inventory',
    'reports.orders',
    'dashboard.view',
  ]);
});

test('Super Admin and all staff roles retain intended permissions across frontend and backend guards', () => {
  const superPerms = getPermissionsForRole('super_admin');
  for (const [routeKey, required] of Object.entries(ADMIN_ROUTE_PERMISSIONS)) {
    assert.equal(
      hasPermission('super_admin', required),
      true,
      `Backend super_admin must pass ${routeKey}`
    );
    assert.equal(
      checkAdminPermission(superPerms, required),
      true,
      `Frontend super_admin must pass ${routeKey}`
    );
  }

  const cases = [
    ['inventory_manager', ADMIN_ROUTE_PERMISSIONS.products, true],
    ['inventory_manager', ADMIN_ROUTE_PERMISSIONS.inventory, true],
    ['inventory_manager', ADMIN_ROUTE_PERMISSIONS.categories, true],
    ['inventory_manager', ADMIN_ROUTE_PERMISSIONS.cms, false],
    ['inventory_manager', ADMIN_ROUTE_PERMISSIONS.staff, false],
    ['inventory_manager', ADMIN_ROUTE_PERMISSIONS.settings, false],
    ['order_manager', ADMIN_ROUTE_PERMISSIONS.orders, true],
    ['order_manager', ADMIN_ROUTE_PERMISSIONS.payments, true],
    ['order_manager', ADMIN_ROUTE_PERMISSIONS.reports, true],
    ['order_manager', ADMIN_ROUTE_PERMISSIONS.staff, false],
    ['content_manager', ADMIN_ROUTE_PERMISSIONS.cms, true],
    ['content_manager', ADMIN_ROUTE_PERMISSIONS.media, true],
    ['content_manager', ADMIN_ROUTE_PERMISSIONS.promotions, true],
    ['content_manager', ADMIN_ROUTE_PERMISSIONS.reports, true],
    ['content_manager', ADMIN_ROUTE_PERMISSIONS.settings, false],
    ['support_staff', ADMIN_ROUTE_PERMISSIONS.customers, true],
    ['support_staff', ADMIN_ROUTE_PERMISSIONS.support, true],
    ['support_staff', ADMIN_ROUTE_PERMISSIONS.orders, true],
    ['support_staff', ADMIN_ROUTE_PERMISSIONS.staff, false],
  ];

  for (const [role, perm, expected] of cases) {
    assert.equal(isAdminRole(role), true);
    assert.equal(hasPermission(role, perm), expected, `Backend mismatch for ${role}: ${perm}`);
    assert.equal(
      checkAdminPermission(getPermissionsForRole(role), perm),
      expected,
      `Frontend mismatch for ${role}: ${perm}`
    );
  }

  assert.equal(hasPermission('customer', 'dashboard.view'), false);
  assert.equal(checkAdminPermission([], 'dashboard.view'), false);
  assert.equal(checkAdminPermission(null, 'dashboard.view'), false);
  assert.equal(ADMIN_ROLES.length, 5);
});

test('Backend authorizePermission middleware enforces role access cleanly', () => {
  const middleware = authorizePermission('staff.manage');

  let calledNext = false;
  const superReq = { adminUser: { role: 'super_admin' } };
  const superRes = createMockRes();
  middleware(superReq, superRes, () => {
    calledNext = true;
  });
  assert.equal(calledNext, true);

  let staffCalledNext = false;
  const invReq = { adminUser: { role: 'inventory_manager' } };
  const invRes = createMockRes();
  middleware(invReq, invRes, () => {
    staffCalledNext = true;
  });
  assert.equal(staffCalledNext, false);
  assert.equal(invRes.statusCode, 403);
});

test('App.jsx and AdminSidebar.jsx do not reference legacy staff.read, settings.read, or phantom report keys', () => {
  const appSrc = fs.readFileSync(path.resolve('src/App.jsx'), 'utf-8');
  const sidebarSrc = fs.readFileSync(path.resolve('src/components/admin/AdminSidebar.jsx'), 'utf-8');

  for (const forbidden of ['staff.read', 'settings.read', 'reports.sales', 'reports.customers']) {
    assert.equal(appSrc.includes(forbidden), false, `src/App.jsx still references ${forbidden}`);
    assert.equal(
      sidebarSrc.includes(forbidden),
      false,
      `AdminSidebar.jsx still references ${forbidden}`
    );
  }
});

test('Database isolation guard normalizes default ports and URL-encoded production DB names', () => {
  assert.throws(
    () =>
      assertIsolatedTestDatabaseUrl(
        'postgresql://u:p@db.render.example.com/custom_prod',
        'postgresql://u:p@db.render.example.com:5432/custom_prod'
      ),
    /same host, port, and database/i
  );
  assert.throws(
    () =>
      assertIsolatedTestDatabaseUrl(
        'postgresql://u:p@localhost:5432/elare%5Fdb',
        'postgresql://u:p@other.example.com:5432/prod_other'
      ),
    /protected database/i
  );
});

test('Loopback test database metadata normalizes hostnames and disables SSL unless sslmode requires it', () => {
  for (const hostToken of ['localhost', '127.0.0.1', '[::1]']) {
    const meta = assertIsolatedTestDatabaseUrl(
      `postgresql://u:p@${hostToken}:5432/elare_test`,
      'postgresql://u:p@render.example.com:5432/elare_db'
    );
    assert.equal(meta.hostname, hostToken);
    assert.equal(isLoopbackHostname(meta.hostname), true);
    assert.equal(shouldDisableSslForTestDatabase(meta), true);

    const sslReqMeta = assertIsolatedTestDatabaseUrl(
      `postgresql://u:p@${hostToken}:5432/elare_test?sslmode=require`,
      'postgresql://u:p@render.example.com:5432/elare_db'
    );
    assert.equal(shouldDisableSslForTestDatabase(sslReqMeta), false);
  }

  assert.equal(isLoopbackHostname('::1'), true);
  assert.equal(isLoopbackHostname('db.remote.example.com'), false);
  const remoteMeta = assertIsolatedTestDatabaseUrl(
    'postgresql://u:p@db.remote.example.com:5432/elare_test',
    'postgresql://u:p@render.example.com:5432/elare_db'
  );
  assert.equal(remoteMeta.hostname, 'db.remote.example.com');
  assert.equal(shouldDisableSslForTestDatabase(remoteMeta), false);
});
