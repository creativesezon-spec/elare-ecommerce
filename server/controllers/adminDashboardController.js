import { getPool, query, queryAll, queryOne, withTransaction } from '../config/db.js';
import { recordAuditLog } from '../models/auditModel.js';
import { sanitizeText } from '../middleware/validation.js';
import { toIsoStringOrNull } from '../services/securityService.js';
import { parseMoneyNumber, toCents } from '../utils/money.js';

function getPeriodWindow(period, col = 'created_at') {
  switch (period) {
    case 'daily':
      return {
        currentSql: `${col} >= NOW() - INTERVAL '1 day'`,
        previousSql: `${col} >= NOW() - INTERVAL '2 days' AND ${col} < NOW() - INTERVAL '1 day'`,
        groupExpr: `TO_CHAR(${col} AT TIME ZONE 'Asia/Manila', 'HH24:00')`,
      };
    case 'weekly':
      return {
        currentSql: `${col} >= NOW() - INTERVAL '7 days'`,
        previousSql: `${col} >= NOW() - INTERVAL '14 days' AND ${col} < NOW() - INTERVAL '7 days'`,
        groupExpr: `TO_CHAR(${col} AT TIME ZONE 'Asia/Manila', 'YYYY-MM-DD')`,
      };
    case 'annual':
      return {
        currentSql: `${col} >= NOW() - INTERVAL '365 days'`,
        previousSql: `${col} >= NOW() - INTERVAL '730 days' AND ${col} < NOW() - INTERVAL '365 days'`,
        groupExpr: `TO_CHAR(${col} AT TIME ZONE 'Asia/Manila', 'YYYY-MM')`,
      };
    case 'monthly':
    default:
      return {
        currentSql: `${col} >= NOW() - INTERVAL '30 days'`,
        previousSql: `${col} >= NOW() - INTERVAL '60 days' AND ${col} < NOW() - INTERVAL '30 days'`,
        groupExpr: `TO_CHAR(${col} AT TIME ZONE 'Asia/Manila', 'YYYY-MM-DD')`,
      };
  }
}

export async function getDashboardOverview(req, res) {
  const pool = getPool();
  const period = ['daily', 'weekly', 'monthly', 'annual'].includes(req.query.period)
    ? req.query.period
    : 'monthly';
  const win = getPeriodWindow(period);

  const curSales = await queryOne(
    `SELECT COALESCE(SUM(total_amount), 0) AS total, COUNT(*)::int AS orders
     FROM orders
     WHERE fulfillment_status != 'Cancelled' AND ${win.currentSql}`,
    [],
    pool
  );

  const prevSales = await queryOne(
    `SELECT COALESCE(SUM(total_amount), 0) AS total
     FROM orders
     WHERE fulfillment_status != 'Cancelled' AND ${win.previousSql}`,
    [],
    pool
  );

  const allOrdersStats = await queryOne(
    `SELECT
       COUNT(*)::int AS total_orders,
       COALESCE(SUM(CASE WHEN fulfillment_status IN ('Pending', 'Confirmed', 'Processing', 'Ready to Ship') THEN 1 ELSE 0 END), 0)::int AS pending_orders,
       COALESCE(SUM(CASE WHEN fulfillment_status = 'Delivered' THEN 1 ELSE 0 END), 0)::int AS completed_orders
     FROM orders`,
    [],
    pool
  );

  const productStats = await queryOne(
    `SELECT
       COALESCE(SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END), 0)::int AS active_products,
       COALESCE(SUM(CASE WHEN status IN ('draft', 'inactive', 'out_of_stock') THEN 1 ELSE 0 END), 0)::int AS inactive_products,
       COALESCE(SUM(CASE WHEN status != 'archived' THEN stock * cost_price ELSE 0 END), 0) AS inventory_cost_value,
       COALESCE(SUM(CASE WHEN status != 'archived' THEN stock * price ELSE 0 END), 0) AS inventory_retail_value,
       COALESCE(SUM(CASE WHEN status != 'archived' AND stock <= low_stock_threshold THEN 1 ELSE 0 END), 0)::int AS low_stock_count
     FROM products`,
    [],
    pool
  );

  const customerRow = await queryOne(
    "SELECT COUNT(*)::int AS count FROM users WHERE role = 'customer'",
    [],
    pool
  );

  const salesSeriesRows = await queryAll(
    `SELECT ${win.groupExpr} AS label,
            ROUND(COALESCE(SUM(total_amount), 0)::numeric, 2) AS sales,
            COUNT(*)::int AS orders
     FROM orders
     WHERE fulfillment_status != 'Cancelled' AND ${win.currentSql}
     GROUP BY ${win.groupExpr}
     ORDER BY label ASC`,
    [],
    pool
  );

  const topProductsRows = await queryAll(
    `SELECT oi.product_id AS "productId", oi.product_name AS name, oi.product_image AS "imageUrl",
            COALESCE(SUM(oi.quantity), 0)::int AS "unitsSold",
            ROUND(COALESCE(SUM(oi.unit_price * oi.quantity), 0)::numeric, 2) AS revenue
     FROM order_items oi
     JOIN orders o ON o.id = oi.order_id
     WHERE o.fulfillment_status != 'Cancelled'
     GROUP BY oi.product_id, oi.product_name, oi.product_image
     ORDER BY "unitsSold" DESC, revenue DESC
     LIMIT 5`,
    [],
    pool
  );

  const topCategoriesRows = await queryAll(
    `SELECT c.name AS "categoryName", c.slug AS "categorySlug",
            COALESCE(SUM(CASE WHEN o.id IS NOT NULL THEN oi.quantity ELSE 0 END), 0)::int AS "unitsSold",
            ROUND(COALESCE(SUM(CASE WHEN o.id IS NOT NULL THEN oi.unit_price * oi.quantity ELSE 0 END), 0)::numeric, 2) AS revenue
     FROM categories c
     LEFT JOIN products p ON p.category_slug = c.slug
     LEFT JOIN order_items oi ON oi.product_id = p.id
     LEFT JOIN orders o ON o.id = oi.order_id AND o.fulfillment_status != 'Cancelled'
     GROUP BY c.slug, c.name
     ORDER BY revenue DESC, "unitsSold" DESC`,
    [],
    pool
  );

  const lowStockProducts = await queryAll(
    `SELECT id, slug, sku, name, stock, low_stock_threshold AS "lowStockThreshold", status, image_url AS "imageUrl"
     FROM products
     WHERE status != 'archived' AND stock <= low_stock_threshold
     ORDER BY stock ASC, id ASC
     LIMIT 8`,
    [],
    pool
  );

  const recentOrders = await queryAll(
    `SELECT id, order_number AS reference, shipping_name AS actor, total_amount AS amount,
            fulfillment_status AS detail, created_at AS "createdAt", 'order' AS kind
     FROM orders ORDER BY id DESC LIMIT 5`,
    [],
    pool
  );

  const recentMovements = await queryAll(
    `SELECT sm.id, p.name AS reference, sm.admin_name AS actor, sm.quantity_delta AS delta,
            sm.reason AS detail, sm.created_at AS "createdAt", 'inventory' AS kind
     FROM stock_movements sm
     JOIN products p ON p.id = sm.product_id
     ORDER BY sm.id DESC LIMIT 5`,
    [],
    pool
  );

  const recentAudit = await queryAll(
    `SELECT id, action AS reference, admin_name AS actor, entity_type AS detail,
            created_at AS "createdAt", 'audit' AS kind
     FROM audit_logs ORDER BY id DESC LIMIT 5`,
    [],
    pool
  );

  const recentRegistrations = await queryAll(
    `SELECT id, email AS reference, full_name AS actor, 'Customer Registration' AS detail,
            created_at AS "createdAt", 'customer' AS kind
     FROM users WHERE role = 'customer' ORDER BY id DESC LIMIT 4`,
    [],
    pool
  );

  const recentActivities = [
    ...recentOrders.map((r) => ({ ...r, amount: parseMoneyNumber(r.amount) })),
    ...recentMovements,
    ...recentAudit,
    ...recentRegistrations,
  ]
    .map((item) => ({ ...item, createdAt: toIsoStringOrNull(item.createdAt) }))
    .sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0))
    .slice(0, 12);

  const prevCents = toCents(prevSales?.total || 0);
  const curCents = toCents(curSales?.total || 0);
  const salesDeltaPercent =
    prevCents > 0
      ? Number((((curCents - prevCents) / prevCents) * 100).toFixed(1))
      : curCents > 0
      ? 100
      : 0;

  return res.json({
    period,
    kpis: {
      totalSales: parseMoneyNumber(curSales?.total || 0),
      previousPeriodSales: parseMoneyNumber(prevSales?.total || 0),
      salesDeltaPercent,
      totalOrders: allOrdersStats?.total_orders || 0,
      pendingOrders: allOrdersStats?.pending_orders || 0,
      completedOrders: allOrdersStats?.completed_orders || 0,
      activeProducts: productStats?.active_products || 0,
      inactiveProducts: productStats?.inactive_products || 0,
      inventoryCostValue: parseMoneyNumber(productStats?.inventory_cost_value || 0),
      inventoryRetailValue: parseMoneyNumber(productStats?.inventory_retail_value || 0),
      lowStockCount: productStats?.low_stock_count || 0,
      totalCustomers: customerRow?.count || 0,
    },
    salesSeries: salesSeriesRows.map((r) => ({
      label: r.label,
      sales: parseMoneyNumber(r.sales),
      orders: r.orders,
    })),
    topProducts: topProductsRows.map((r) => ({
      ...r,
      revenue: parseMoneyNumber(r.revenue),
    })),
    topCategories: topCategoriesRows.map((r) => ({
      ...r,
      revenue: parseMoneyNumber(r.revenue),
    })),
    lowStockProducts,
    recentActivities,
  });
}

export async function getReports(req, res) {
  const pool = getPool();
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
    orderParams.push(status);
    orderClauses.push(`fulfillment_status = $${orderParams.length}`);
  }
  const orderWhere = `WHERE ${orderClauses.join(' AND ')}`;

  const finRow = await queryOne(
    `SELECT
       ROUND(COALESCE(SUM(CASE WHEN fulfillment_status != 'Cancelled' THEN subtotal ELSE 0 END), 0)::numeric, 2) AS gross_sales,
       ROUND(COALESCE(SUM(CASE WHEN fulfillment_status != 'Cancelled' THEN discount_amount ELSE 0 END), 0)::numeric, 2) AS discounts,
       ROUND(COALESCE(SUM(CASE WHEN fulfillment_status != 'Cancelled' THEN shipping_cost ELSE 0 END), 0)::numeric, 2) AS shipping_revenue,
       ROUND(COALESCE(SUM(CASE WHEN fulfillment_status != 'Cancelled' THEN tax_amount ELSE 0 END), 0)::numeric, 2) AS tax_collected,
       ROUND(COALESCE(SUM(CASE WHEN fulfillment_status != 'Cancelled' THEN total_amount ELSE 0 END), 0)::numeric, 2) AS net_sales_total,
       ROUND(COALESCE(SUM(CASE WHEN fulfillment_status = 'Cancelled' OR payment_status = 'Refunded' THEN total_amount ELSE 0 END), 0)::numeric, 2) AS refunded_or_cancelled,
       COUNT(*)::int AS order_count,
       COALESCE(SUM(CASE WHEN fulfillment_status = 'Delivered' THEN 1 ELSE 0 END), 0)::int AS delivered_count,
       COALESCE(SUM(CASE WHEN fulfillment_status = 'Cancelled' THEN 1 ELSE 0 END), 0)::int AS cancelled_count,
       COALESCE(SUM(CASE WHEN fulfillment_status NOT IN ('Delivered', 'Cancelled') THEN 1 ELSE 0 END), 0)::int AS pending_count
     FROM orders
     ${orderWhere}`,
    orderParams,
    pool
  );

  const byPaymentMethod = (
    await queryAll(
      `SELECT payment_method AS method, COUNT(*)::int AS orders,
              ROUND(COALESCE(SUM(total_amount), 0)::numeric, 2) AS total
       FROM orders
       WHERE fulfillment_status != 'Cancelled' AND ${win.currentSql}
       GROUP BY payment_method`,
      [],
      pool
    )
  ).map((r) => ({
    method: r.method,
    orders: r.orders,
    total: parseMoneyNumber(r.total),
  }));

  const hasCat = Boolean(category && category !== 'all');
  const productFilterClause = hasCat ? 'AND p.category_slug = $1' : '';
  const productParams = hasCat ? [category] : [];

  const byProduct = (
    await queryAll(
      `SELECT p.id, p.sku, p.name, c.name AS "categoryName", p.price, p.cost_price AS "costPrice", p.stock,
              COALESCE(SUM(CASE WHEN o.id IS NOT NULL AND o.fulfillment_status != 'Cancelled' THEN oi.quantity ELSE 0 END), 0)::int AS "unitsSold",
              ROUND(COALESCE(SUM(CASE WHEN o.id IS NOT NULL AND o.fulfillment_status != 'Cancelled' THEN oi.unit_price * oi.quantity ELSE 0 END), 0)::numeric, 2) AS "grossRevenue"
       FROM products p
       JOIN categories c ON c.slug = p.category_slug
       LEFT JOIN order_items oi ON oi.product_id = p.id
       LEFT JOIN orders o ON o.id = oi.order_id AND ${winOrders.currentSql}
       WHERE p.status != 'archived' ${productFilterClause}
       GROUP BY p.id, p.sku, p.name, c.name, p.price, p.cost_price, p.stock
       ORDER BY "grossRevenue" DESC, "unitsSold" DESC`,
      productParams,
      pool
    )
  ).map((r) => ({
    ...r,
    price: parseMoneyNumber(r.price),
    costPrice: parseMoneyNumber(r.costPrice),
    grossRevenue: parseMoneyNumber(r.grossRevenue),
  }));

  const byCategory = (
    await queryAll(
      `SELECT c.slug, c.name,
              COALESCE(SUM(CASE WHEN o.id IS NOT NULL AND o.fulfillment_status != 'Cancelled' THEN oi.quantity ELSE 0 END), 0)::int AS "unitsSold",
              ROUND(COALESCE(SUM(CASE WHEN o.id IS NOT NULL AND o.fulfillment_status != 'Cancelled' THEN oi.unit_price * oi.quantity ELSE 0 END), 0)::numeric, 2) AS "grossRevenue"
       FROM categories c
       LEFT JOIN products p ON p.category_slug = c.slug
       LEFT JOIN order_items oi ON oi.product_id = p.id
       LEFT JOIN orders o ON o.id = oi.order_id AND ${winOrders.currentSql}
       GROUP BY c.slug, c.name
       ORDER BY "grossRevenue" DESC`,
      [],
      pool
    )
  ).map((r) => ({
    ...r,
    grossRevenue: parseMoneyNumber(r.grossRevenue),
  }));

  const inventorySummary = (
    await queryAll(
      `SELECT id, sku, name, category_slug AS "categorySlug", stock, reserved_stock AS "reservedStock",
              low_stock_threshold AS "lowStockThreshold", cost_price AS "costPrice", price,
              ROUND((stock * cost_price)::numeric, 2) AS "costValuation",
              ROUND((stock * price)::numeric, 2) AS "retailValuation",
              status
       FROM products
       WHERE status != 'archived' ${productFilterClause}
       ORDER BY stock ASC, id ASC`,
      productParams,
      pool
    )
  ).map((r) => ({
    ...r,
    costPrice: parseMoneyNumber(r.costPrice),
    price: parseMoneyNumber(r.price),
    costValuation: parseMoneyNumber(r.costValuation),
    retailValuation: parseMoneyNumber(r.retailValuation),
  }));

  const custMetricsRow = await queryOne(
    `SELECT
       (SELECT COUNT(*)::int FROM users WHERE role = 'customer') AS total_customers,
       (SELECT COUNT(*)::int FROM users WHERE role = 'customer' AND ${win.currentSql}) AS new_registrations,
       (SELECT COUNT(*)::int FROM users WHERE role = 'customer' AND account_status = 'active') AS active_accounts,
       (SELECT COUNT(*)::int FROM (SELECT user_id FROM orders WHERE fulfillment_status != 'Cancelled' GROUP BY user_id HAVING COUNT(*) >= 2) AS repeat_buyers) AS repeat_buyers`,
    [],
    pool
  );

  return res.json({
    period,
    financials: {
      grossSales: parseMoneyNumber(finRow?.gross_sales || 0),
      discounts: parseMoneyNumber(finRow?.discounts || 0),
      shippingRevenue: parseMoneyNumber(finRow?.shipping_revenue || 0),
      taxCollected: parseMoneyNumber(finRow?.tax_collected || 0),
      netSalesTotal: parseMoneyNumber(finRow?.net_sales_total || 0),
      refundedOrCancelled: parseMoneyNumber(finRow?.refunded_or_cancelled || 0),
      orderCount: finRow?.order_count || 0,
      deliveredCount: finRow?.delivered_count || 0,
      cancelledCount: finRow?.cancelled_count || 0,
      pendingCount: finRow?.pending_count || 0,
    },
    byPaymentMethod,
    byProduct,
    byCategory,
    inventorySummary,
    customerMetrics: {
      totalCustomers: custMetricsRow?.total_customers || 0,
      newRegistrations: custMetricsRow?.new_registrations || 0,
      activeAccounts: custMetricsRow?.active_accounts || 0,
      repeatBuyers: custMetricsRow?.repeat_buyers || 0,
    },
  });
}

export async function getAdminNotifications(req, res) {
  const pool = getPool();
  const category = req.query.category || '';
  const hasCategory = Boolean(category && category !== 'all');
  const where = hasCategory ? 'WHERE category = $1' : '';
  const params = hasCategory ? [category] : [];

  const rows = await queryAll(
    `SELECT * FROM admin_notifications ${where} ORDER BY id DESC LIMIT 60`,
    params,
    pool
  );

  const unreadRow = await queryOne(
    'SELECT COUNT(*)::int AS count FROM admin_notifications WHERE is_read = FALSE',
    [],
    pool
  );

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
      createdAt: toIsoStringOrNull(n.created_at),
    })),
    unreadCount: unreadRow?.count || 0,
  });
}

export async function markAdminNotificationRead(req, res) {
  const id = Number.parseInt(req.params.id, 10);
  if (!Number.isFinite(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid notification ID.' });
  }
  const pool = getPool();
  await query(
    'UPDATE admin_notifications SET is_read = TRUE WHERE id = $1',
    [id],
    pool
  );
  return res.json({ success: true });
}

export async function markAllAdminNotificationsRead(req, res) {
  const pool = getPool();
  await query(
    'UPDATE admin_notifications SET is_read = TRUE WHERE is_read = FALSE',
    [],
    pool
  );
  return res.json({ success: true });
}

export async function getAuditLogs(req, res) {
  const pool = getPool();
  const search = String(req.query.search || '').trim();
  const entityType = String(req.query.entityType || '').trim();
  const clauses = [];
  const params = [];

  if (entityType && entityType !== 'all') {
    params.push(entityType);
    clauses.push(`entity_type = $${params.length}`);
  }
  if (search) {
    params.push(`%${search}%`);
    const pRef = `$${params.length}`;
    clauses.push(
      `(admin_name ILIKE ${pRef} OR action ILIKE ${pRef} OR reference ILIKE ${pRef} OR entity_type ILIKE ${pRef})`
    );
  }
  const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const logs = await queryAll(
    `SELECT * FROM audit_logs ${whereSql} ORDER BY id DESC LIMIT 120`,
    params,
    pool
  );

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
      createdAt: toIsoStringOrNull(l.created_at),
    })),
  });
}

export async function getSystemSettings(req, res) {
  const pool = getPool();
  const rows = await queryAll(
    'SELECT setting_key, setting_json, updated_at FROM system_settings',
    [],
    pool
  );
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

export async function updateSystemSettings(req, res) {
  const pool = getPool();
  const incoming = req.body?.settings;
  if (!incoming || typeof incoming !== 'object') {
    return res.status(400).json({ error: 'Invalid settings payload.' });
  }

  const allowedKeys = ['store', 'currency', 'inventory', 'orders', 'website'];

  await withTransaction(
    async (client) => {
      const prevRows = await queryAll(
        'SELECT setting_key, setting_json FROM system_settings',
        [],
        client
      );
      const prevMap = Object.fromEntries(
        prevRows.map((r) => [r.setting_key, JSON.parse(r.setting_json || '{}')])
      );

      for (const key of allowedKeys) {
        if (!incoming[key] || typeof incoming[key] !== 'object') continue;
        const merged = { ...(prevMap[key] || {}), ...incoming[key] };
        if (key === 'currency') {
          merged.code = 'PHP';
          merged.symbol = '₱';
          merged.locale = 'en-PH';
          merged.minProductPrice = Math.max(149, Number(merged.minProductPrice) || 149);
          merged.maxProductPrice = Math.min(
            499,
            Math.max(merged.minProductPrice, Number(merged.maxProductPrice) || 499)
          );
        }
        if (key === 'store' && merged.storeName) {
          merged.storeName = sanitizeText(merged.storeName, 60) || 'Elaré';
          merged.tagline =
            sanitizeText(merged.tagline, 160) || 'Breathe in beauty. Wear Elaré.';
        }

        await query(
          `INSERT INTO system_settings (setting_key, setting_json, updated_by, updated_at)
           VALUES ($1, $2, $3, NOW())
           ON CONFLICT (setting_key) DO UPDATE SET
             setting_json = EXCLUDED.setting_json,
             updated_by = EXCLUDED.updated_by,
             updated_at = NOW()`,
          [key, JSON.stringify(merged), req.adminUser.id],
          client
        );
      }

      await recordAuditLog(client, {
        admin: req.adminUser,
        action: 'SYSTEM_SETTINGS_UPDATED',
        entityType: 'settings',
        entityId: 'global',
        reference: Object.keys(incoming).join(', '),
        ipAddress: req.ip,
      });
    },
    { executor: pool }
  );

  return getSystemSettings(req, res);
}
