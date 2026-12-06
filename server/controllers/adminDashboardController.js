import { getDb } from '../config/db.js';
import { recordAuditLog } from '../models/auditModel.js';
import { sanitizeText } from '../middleware/validation.js';

function getPeriodWindow(period, col = 'created_at') {
  switch (period) {
    case 'daily':
      return {
        currentSql: `datetime(${col}) >= datetime('now', '-1 day')`,
        previousSql:
          `datetime(${col}) >= datetime('now', '-2 days') AND datetime(${col}) < datetime('now', '-1 day')`,
        groupExpr: `strftime('%H:00', ${col})`,
      };
    case 'weekly':
      return {
        currentSql: `datetime(${col}) >= datetime('now', '-7 days')`,
        previousSql:
          `datetime(${col}) >= datetime('now', '-14 days') AND datetime(${col}) < datetime('now', '-7 days')`,
        groupExpr: `strftime('%Y-%m-%d', ${col})`,
      };
    case 'annual':
      return {
        currentSql: `datetime(${col}) >= datetime('now', '-365 days')`,
        previousSql:
          `datetime(${col}) >= datetime('now', '-730 days') AND datetime(${col}) < datetime('now', '-365 days')`,
        groupExpr: `strftime('%Y-%m', ${col})`,
      };
    case 'monthly':
    default:
      return {
        currentSql: `datetime(${col}) >= datetime('now', '-30 days')`,
        previousSql:
          `datetime(${col}) >= datetime('now', '-60 days') AND datetime(${col}) < datetime('now', '-30 days')`,
        groupExpr: `strftime('%Y-%m-%d', ${col})`,
      };
  }
}

export function getDashboardOverview(req, res) {
  const db = getDb();
  const period = ['daily', 'weekly', 'monthly', 'annual'].includes(req.query.period)
    ? req.query.period
    : 'monthly';
  const win = getPeriodWindow(period);

  const curSales = db
    .prepare(
      `SELECT COALESCE(SUM(total_amount), 0) AS total, COUNT(*) AS orders
       FROM orders
       WHERE fulfillment_status != 'Cancelled' AND ${win.currentSql}`
    )
    .get();

  const prevSales = db
    .prepare(
      `SELECT COALESCE(SUM(total_amount), 0) AS total
       FROM orders
       WHERE fulfillment_status != 'Cancelled' AND ${win.previousSql}`
    )
    .get();

  const allOrdersStats = db
    .prepare(
      `SELECT
         COUNT(*) AS totalOrders,
         SUM(CASE WHEN fulfillment_status IN ('Pending', 'Confirmed', 'Processing', 'Ready to Ship') THEN 1 ELSE 0 END) AS pendingOrders,
         SUM(CASE WHEN fulfillment_status = 'Delivered' THEN 1 ELSE 0 END) AS completedOrders
       FROM orders`
    )
    .get();

  const productStats = db
    .prepare(
      `SELECT
         SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS activeProducts,
         SUM(CASE WHEN status IN ('draft', 'inactive', 'out_of_stock') THEN 1 ELSE 0 END) AS inactiveProducts,
         COALESCE(SUM(CASE WHEN status != 'archived' THEN stock * cost_price ELSE 0 END), 0) AS inventoryCostValue,
         COALESCE(SUM(CASE WHEN status != 'archived' THEN stock * price ELSE 0 END), 0) AS inventoryRetailValue,
         SUM(CASE WHEN status != 'archived' AND stock <= low_stock_threshold THEN 1 ELSE 0 END) AS lowStockCount
       FROM products`
    )
    .get();

  const customerCount = db
    .prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'customer'")
    .get().count;

  const salesSeries = db
    .prepare(
      `SELECT ${win.groupExpr} AS label,
              ROUND(COALESCE(SUM(total_amount), 0), 2) AS sales,
              COUNT(*) AS orders
       FROM orders
       WHERE fulfillment_status != 'Cancelled' AND ${win.currentSql}
       GROUP BY ${win.groupExpr}
       ORDER BY label ASC`
    )
    .all();

  const topProducts = db
    .prepare(
      `SELECT oi.product_id AS productId, oi.product_name AS name, oi.product_image AS imageUrl,
              SUM(oi.quantity) AS unitsSold,
              ROUND(SUM(oi.unit_price * oi.quantity), 2) AS revenue
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE o.fulfillment_status != 'Cancelled'
       GROUP BY oi.product_id, oi.product_name, oi.product_image
       ORDER BY unitsSold DESC, revenue DESC
       LIMIT 5`
    )
    .all();

  const topCategories = db
    .prepare(
      `SELECT c.name AS categoryName, c.slug AS categorySlug,
              COALESCE(SUM(oi.quantity), 0) AS unitsSold,
              ROUND(COALESCE(SUM(oi.unit_price * oi.quantity), 0), 2) AS revenue
       FROM categories c
       LEFT JOIN products p ON p.category_slug = c.slug
       LEFT JOIN order_items oi ON oi.product_id = p.id
       LEFT JOIN orders o ON o.id = oi.order_id AND o.fulfillment_status != 'Cancelled'
       GROUP BY c.slug, c.name
       ORDER BY revenue DESC, unitsSold DESC`
    )
    .all();

  const lowStockProducts = db
    .prepare(
      `SELECT id, slug, sku, name, stock, low_stock_threshold AS lowStockThreshold, status, image_url AS imageUrl
       FROM products
       WHERE status != 'archived' AND stock <= low_stock_threshold
       ORDER BY stock ASC, id ASC
       LIMIT 8`
    )
    .all();

  const recentOrders = db
    .prepare(
      `SELECT id, order_number AS reference, shipping_name AS actor, total_amount AS amount,
              fulfillment_status AS detail, created_at AS createdAt, 'order' AS kind
       FROM orders ORDER BY id DESC LIMIT 5`
    )
    .all();

  const recentMovements = db
    .prepare(
      `SELECT sm.id, p.name AS reference, sm.admin_name AS actor, sm.quantity_delta AS delta,
              sm.reason AS detail, sm.created_at AS createdAt, 'inventory' AS kind
       FROM stock_movements sm
       JOIN products p ON p.id = sm.product_id
       ORDER BY sm.id DESC LIMIT 5`
    )
    .all();

  const recentAudit = db
    .prepare(
      `SELECT id, action AS reference, admin_name AS actor, entity_type AS detail,
              created_at AS createdAt, 'audit' AS kind
       FROM audit_logs ORDER BY id DESC LIMIT 5`
    )
    .all();

  const recentRegistrations = db
    .prepare(
      `SELECT id, email AS reference, full_name AS actor, 'Customer Registration' AS detail,
              created_at AS createdAt, 'customer' AS kind
       FROM users WHERE role = 'customer' ORDER BY id DESC LIMIT 4`
    )
    .all();

  const recentActivities = [
    ...recentOrders,
    ...recentMovements,
    ...recentAudit,
    ...recentRegistrations,
  ]
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, 12);

  const prevTotal = Number(prevSales.total || 0);
  const curTotal = Number(curSales.total || 0);
  const salesDeltaPercent =
    prevTotal > 0 ? Number((((curTotal - prevTotal) / prevTotal) * 100).toFixed(1)) : curTotal > 0 ? 100 : 0;

  return res.json({
    period,
    kpis: {
      totalSales: Number(curTotal.toFixed(2)),
      previousPeriodSales: Number(prevTotal.toFixed(2)),
      salesDeltaPercent,
      totalOrders: allOrdersStats.totalOrders || 0,
      pendingOrders: allOrdersStats.pendingOrders || 0,
      completedOrders: allOrdersStats.completedOrders || 0,
      activeProducts: productStats.activeProducts || 0,
      inactiveProducts: productStats.inactiveProducts || 0,
      inventoryCostValue: Number((productStats.inventoryCostValue || 0).toFixed(2)),
      inventoryRetailValue: Number((productStats.inventoryRetailValue || 0).toFixed(2)),
      lowStockCount: productStats.lowStockCount || 0,
      totalCustomers: customerCount,
    },
    salesSeries,
    topProducts,
    topCategories,
    lowStockProducts,
    recentActivities,
  });
}

export function getReports(req, res) {
  const db = getDb();
  const period = ['daily', 'weekly', 'monthly', 'annual'].includes(req.query.period)
    ? req.query.period
    : 'monthly';
  const category = req.query.category || '';
  const status = req.query.status || '';
  const win = getPeriodWindow(period);
  const winOrders = getPeriodWindow(period, 'o.created_at');

  const orderClauses = [win.currentSql];
  const orderParams = [];
  if (status) {
    orderClauses.push('fulfillment_status = ?');
    orderParams.push(status);
  }
  const orderWhere = `WHERE ${orderClauses.join(' AND ')}`;

  const financials = db
    .prepare(
      `SELECT
         ROUND(COALESCE(SUM(CASE WHEN fulfillment_status != 'Cancelled' THEN subtotal ELSE 0 END), 0), 2) AS grossSales,
         ROUND(COALESCE(SUM(CASE WHEN fulfillment_status != 'Cancelled' THEN discount_amount ELSE 0 END), 0), 2) AS discounts,
         ROUND(COALESCE(SUM(CASE WHEN fulfillment_status != 'Cancelled' THEN shipping_cost ELSE 0 END), 0), 2) AS shippingRevenue,
         ROUND(COALESCE(SUM(CASE WHEN fulfillment_status != 'Cancelled' THEN tax_amount ELSE 0 END), 0), 2) AS taxCollected,
         ROUND(COALESCE(SUM(CASE WHEN fulfillment_status != 'Cancelled' THEN total_amount ELSE 0 END), 0), 2) AS netSalesTotal,
         ROUND(COALESCE(SUM(CASE WHEN fulfillment_status = 'Cancelled' OR payment_status = 'Refunded' THEN total_amount ELSE 0 END), 0), 2) AS refundedOrCancelled,
         COUNT(*) AS orderCount,
         SUM(CASE WHEN fulfillment_status = 'Delivered' THEN 1 ELSE 0 END) AS deliveredCount,
         SUM(CASE WHEN fulfillment_status = 'Cancelled' THEN 1 ELSE 0 END) AS cancelledCount,
         SUM(CASE WHEN fulfillment_status NOT IN ('Delivered', 'Cancelled') THEN 1 ELSE 0 END) AS pendingCount
       FROM orders
       ${orderWhere}`
    )
    .get(...orderParams);

  const byPaymentMethod = db
    .prepare(
      `SELECT payment_method AS method, COUNT(*) AS orders,
              ROUND(COALESCE(SUM(total_amount), 0), 2) AS total
       FROM orders
       WHERE fulfillment_status != 'Cancelled' AND ${win.currentSql}
       GROUP BY payment_method`
    )
    .all();

  const productFilterClause = category && category !== 'all' ? 'AND p.category_slug = ?' : '';
  const productParams = category && category !== 'all' ? [category] : [];

  const byProduct = db
    .prepare(
      `SELECT p.id, p.sku, p.name, c.name AS categoryName, p.price, p.cost_price AS costPrice, p.stock,
              COALESCE(SUM(CASE WHEN o.fulfillment_status != 'Cancelled' THEN oi.quantity ELSE 0 END), 0) AS unitsSold,
              ROUND(COALESCE(SUM(CASE WHEN o.fulfillment_status != 'Cancelled' THEN oi.unit_price * oi.quantity ELSE 0 END), 0), 2) AS grossRevenue
       FROM products p
       JOIN categories c ON c.slug = p.category_slug
       LEFT JOIN order_items oi ON oi.product_id = p.id
       LEFT JOIN orders o ON o.id = oi.order_id AND ${winOrders.currentSql}
       WHERE p.status != 'archived' ${productFilterClause}
       GROUP BY p.id
       ORDER BY grossRevenue DESC, unitsSold DESC`
    )
    .all(...productParams);

  const byCategory = db
    .prepare(
      `SELECT c.slug, c.name,
              COALESCE(SUM(CASE WHEN o.fulfillment_status != 'Cancelled' THEN oi.quantity ELSE 0 END), 0) AS unitsSold,
              ROUND(COALESCE(SUM(CASE WHEN o.fulfillment_status != 'Cancelled' THEN oi.unit_price * oi.quantity ELSE 0 END), 0), 2) AS grossRevenue
       FROM categories c
       LEFT JOIN products p ON p.category_slug = c.slug
       LEFT JOIN order_items oi ON oi.product_id = p.id
       LEFT JOIN orders o ON o.id = oi.order_id AND ${winOrders.currentSql}
       GROUP BY c.slug, c.name
       ORDER BY grossRevenue DESC`
    )
    .all();

  const inventorySummary = db
    .prepare(
      `SELECT id, sku, name, category_slug AS categorySlug, stock, reserved_stock AS reservedStock,
              low_stock_threshold AS lowStockThreshold, cost_price AS costPrice, price,
              ROUND(stock * cost_price, 2) AS costValuation,
              ROUND(stock * price, 2) AS retailValuation,
              status
       FROM products
       WHERE status != 'archived' ${productFilterClause}
       ORDER BY stock ASC, id ASC`
    )
    .all(...productParams);

  const customerMetrics = db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM users WHERE role = 'customer') AS totalCustomers,
         (SELECT COUNT(*) FROM users WHERE role = 'customer' AND ${win.currentSql}) AS newRegistrations,
         (SELECT COUNT(*) FROM users WHERE role = 'customer' AND account_status = 'active') AS activeAccounts,
         (SELECT COUNT(*) FROM (SELECT user_id FROM orders WHERE fulfillment_status != 'Cancelled' GROUP BY user_id HAVING COUNT(*) >= 2)) AS repeatBuyers`
    )
    .get();

  return res.json({
    period,
    financials,
    byPaymentMethod,
    byProduct,
    byCategory,
    inventorySummary,
    customerMetrics,
  });
}

export function getAdminNotifications(req, res) {
  const db = getDb();
  const category = req.query.category || '';
  const where = category && category !== 'all' ? 'WHERE category = ?' : '';
  const params = category && category !== 'all' ? [category] : [];

  const rows = db
    .prepare(`SELECT * FROM admin_notifications ${where} ORDER BY id DESC LIMIT 60`)
    .all(...params);

  const unreadCount = db
    .prepare('SELECT COUNT(*) AS count FROM admin_notifications WHERE is_read = 0')
    .get().count;

  return res.json({
    notifications: rows.map((n) => ({
      id: n.id,
      category: n.category,
      severity: n.severity,
      title: n.title,
      message: n.message,
      linkUrl: n.link_url,
      targetRole: n.target_role,
      isRead: Boolean(n.is_read),
      createdAt: n.created_at,
    })),
    unreadCount,
  });
}

export function markAdminNotificationRead(req, res) {
  const id = Number.parseInt(req.params.id, 10);
  if (!Number.isFinite(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid notification ID.' });
  }
  const db = getDb();
  db.prepare('UPDATE admin_notifications SET is_read = 1 WHERE id = ?').run(id);
  return res.json({ success: true });
}

export function markAllAdminNotificationsRead(req, res) {
  const db = getDb();
  db.prepare('UPDATE admin_notifications SET is_read = 1 WHERE is_read = 0').run();
  return res.json({ success: true });
}

export function getAuditLogs(req, res) {
  const db = getDb();
  const search = String(req.query.search || '').trim();
  const entityType = String(req.query.entityType || '').trim();
  const clauses = [];
  const params = [];

  if (entityType && entityType !== 'all') {
    clauses.push('entity_type = ?');
    params.push(entityType);
  }
  if (search) {
    const q = `%${search}%`;
    clauses.push('(admin_name LIKE ? OR action LIKE ? OR reference LIKE ? OR entity_type LIKE ?)');
    params.push(q, q, q, q);
  }
  const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const logs = db
    .prepare(`SELECT * FROM audit_logs ${whereSql} ORDER BY id DESC LIMIT 120`)
    .all(...params);

  return res.json({
    logs: logs.map((l) => ({
      id: l.id,
      adminId: l.admin_id,
      adminName: l.admin_name,
      adminRole: l.admin_role,
      action: l.action,
      entityType: l.entity_type,
      entityId: l.entity_id,
      previousValue: l.previous_value,
      newValue: l.new_value,
      reference: l.reference,
      ipAddress: l.ip_address,
      createdAt: l.created_at,
    })),
  });
}

export function getSystemSettings(req, res) {
  const db = getDb();
  const rows = db.prepare('SELECT setting_key, setting_json, updated_at FROM system_settings').all();
  const settings = {};
  for (const r of rows) {
    try {
      settings[r.setting_key] = JSON.parse(r.setting_json || '{}');
    } catch {
      settings[r.setting_key] = {};
    }
  }
  return res.json({ settings });
}

export function updateSystemSettings(req, res) {
  const db = getDb();
  const incoming = req.body?.settings;
  if (!incoming || typeof incoming !== 'object') {
    return res.status(400).json({ error: 'Invalid settings payload.' });
  }

  const allowedKeys = ['store', 'currency', 'inventory', 'orders', 'website'];
  const prevRows = db.prepare('SELECT setting_key, setting_json FROM system_settings').all();
  const prevMap = Object.fromEntries(prevRows.map((r) => [r.setting_key, JSON.parse(r.setting_json || '{}')]));

  const upsert = db.prepare(`
    INSERT INTO system_settings (setting_key, setting_json, updated_by, updated_at)
    VALUES (?, ?, ?, datetime('now'))
    ON CONFLICT(setting_key) DO UPDATE SET
      setting_json = excluded.setting_json,
      updated_by = excluded.updated_by,
      updated_at = datetime('now')
  `);

  for (const key of allowedKeys) {
    if (!incoming[key] || typeof incoming[key] !== 'object') continue;
    const merged = { ...(prevMap[key] || {}), ...incoming[key] };
    // Preserve official store PHP range constraints safely
    if (key === 'currency') {
      merged.code = 'PHP';
      merged.symbol = '₱';
      merged.locale = 'en-PH';
      merged.minProductPrice = Math.max(149, Number(merged.minProductPrice) || 149);
      merged.maxProductPrice = Math.min(499, Math.max(merged.minProductPrice, Number(merged.maxProductPrice) || 499));
    }
    if (key === 'store' && merged.storeName) {
      merged.storeName = sanitizeText(merged.storeName, 60) || 'Elaré';
      merged.tagline = sanitizeText(merged.tagline, 160) || 'Breathe in beauty. Wear Elaré.';
    }
    upsert.run(key, JSON.stringify(merged), req.adminUser.id);
  }

  recordAuditLog(db, {
    admin: req.adminUser,
    action: 'SYSTEM_SETTINGS_UPDATED',
    entityType: 'settings',
    entityId: 'global',
    reference: Object.keys(incoming).join(', '),
    ipAddress: req.ip,
  });

  return getSystemSettings(req, res);
}
