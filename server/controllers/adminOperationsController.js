import crypto from 'node:crypto';
import { getPool, query, queryAll, queryOne, withTransaction } from '../config/db.js';
import { ADMIN_ROLES, ROLE_LABELS } from '../config/roles.js';
import { recordAuditLog } from '../models/auditModel.js';
import { createNotification } from '../models/userModel.js';
import { syncProductAggregateStock } from '../models/productModel.js';
import {
  hashPassword,
  normalizeEmail,
  revokeAllUserSessions,
  toIsoStringOrNull,
} from '../services/securityService.js';
import {
  isValidEmail,
  sanitizeText,
  validatePasswordStrength,
} from '../middleware/validation.js';
import { parseMoneyNumber } from '../utils/money.js';

const VALID_ORDER_TRANSITIONS = {
  Pending: ['Confirmed', 'Processing', 'Cancelled'],
  Confirmed: ['Processing', 'Ready to Ship', 'Cancelled'],
  Processing: ['Ready to Ship', 'Shipped', 'Cancelled'],
  'Ready to Ship': ['Shipped', 'Cancelled'],
  Shipped: ['Out for Delivery', 'Delivered'],
  'Out for Delivery': ['Delivered'],
  Delivered: [],
  Cancelled: [],
};

function formatAdminOrder(row, items) {
  return {
    id: row.id,
    orderNumber: row.order_number,
    userId: row.user_id,
    status: row.status,
    fulfillmentStatus: row.fulfillment_status || row.status,
    paymentStatus: row.payment_status,
    deliveryMethod: row.delivery_method,
    paymentMethod: row.payment_method,
    trackingReference: row.tracking_reference || '',
    estimatedDelivery: row.estimated_delivery || '',
    transactionRef: row.transaction_ref || '',
    paymentVerified: Boolean(row.payment_verified),
    paidAt: toIsoStringOrNull(row.paid_at),
    subtotal: parseMoneyNumber(row.subtotal),
    discountAmount: parseMoneyNumber(row.discount_amount || 0),
    shippingCost: parseMoneyNumber(row.shipping_cost),
    taxAmount: parseMoneyNumber(row.tax_amount),
    totalAmount: parseMoneyNumber(row.total_amount),
    shipping: {
      fullName: row.shipping_name,
      email: row.shipping_email,
      contactPhone: row.contact_phone || '',
      address: row.shipping_address,
      barangay: row.shipping_barangay || '',
      city: row.shipping_city,
      province: row.shipping_province || '',
      postalCode: row.shipping_postal,
      country: row.shipping_country,
    },
    createdAt: toIsoStringOrNull(row.created_at),
    updatedAt: toIsoStringOrNull(row.updated_at || row.created_at),
    items: (items || []).map((i) => ({
      id: i.id,
      productId: i.product_id,
      productName: i.product_name,
      productImage: i.product_image,
      selectedVariant: i.selected_variant || '',
      unitPrice: parseMoneyNumber(i.unit_price),
      quantity: Number(i.quantity),
    })),
  };
}

/* ===========================
   ORDER MANAGEMENT
   =========================== */
export async function getAdminOrders(req, res) {
  const pool = getPool();
  const status = String(req.query.status || '').trim();
  const paymentStatus = String(req.query.paymentStatus || '').trim();
  const search = String(req.query.search || '').trim();

  const clauses = [];
  const params = [];
  if (status && status !== 'all') {
    params.push(status);
    clauses.push(`fulfillment_status = $${params.length}`);
  }
  if (paymentStatus && paymentStatus !== 'all') {
    params.push(paymentStatus);
    clauses.push(`payment_status = $${params.length}`);
  }
  if (search) {
    params.push(`%${search}%`);
    const pRef = `$${params.length}`;
    clauses.push(
      `(order_number ILIKE ${pRef} OR shipping_name ILIKE ${pRef} OR shipping_email ILIKE ${pRef} OR tracking_reference ILIKE ${pRef})`
    );
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const orders = await queryAll(
    `SELECT * FROM orders ${where} ORDER BY id DESC LIMIT 150`,
    params,
    pool
  );
  if (orders.length === 0) {
    return res.json({ orders: [] });
  }

  const orderIds = orders.map((o) => Number(o.id));
  const allItems = await queryAll(
    'SELECT * FROM order_items WHERE order_id = ANY($1::int[]) ORDER BY id ASC',
    [orderIds],
    pool
  );
  const itemsMap = new Map();
  for (const i of allItems) {
    if (!itemsMap.has(i.order_id)) itemsMap.set(i.order_id, []);
    itemsMap.get(i.order_id).push(i);
  }

  return res.json({
    orders: orders.map((o) => formatAdminOrder(o, itemsMap.get(o.id) || [])),
  });
}

export async function getAdminOrderDetail(req, res) {
  const pool = getPool();
  const row = await queryOne(
    'SELECT * FROM orders WHERE order_number = $1',
    [req.params.orderNumber],
    pool
  );
  if (!row) return res.status(404).json({ error: 'Order not found.' });
  const items = await queryAll(
    'SELECT * FROM order_items WHERE order_id = $1 ORDER BY id ASC',
    [row.id],
    pool
  );
  const logs = await queryAll(
    "SELECT * FROM audit_logs WHERE entity_type = 'order' AND entity_id = $1 ORDER BY id DESC",
    [row.order_number],
    pool
  );

  return res.json({
    order: formatAdminOrder(row, items),
    validNextStatuses: VALID_ORDER_TRANSITIONS[row.fulfillment_status || row.status] || [],
    history: logs.map((l) => ({
      ...l,
      created_at: toIsoStringOrNull(l.created_at),
    })),
  });
}

export async function updateAdminOrderStatus(req, res) {
  const pool = getPool();
  const orderNumber = req.params.orderNumber;
  const nextStatus = sanitizeText(req.body?.status, 40);
  const trackingReference =
    req.body?.trackingReference !== undefined
      ? sanitizeText(req.body.trackingReference, 80)
      : undefined;

  const outcome = await withTransaction(
    async (client) => {
      const existing = await queryOne(
        'SELECT * FROM orders WHERE order_number = $1 FOR UPDATE',
        [orderNumber],
        client
      );
      if (!existing) return { error: 'Order not found.', status: 404 };

      const currentStatus = existing.fulfillment_status || existing.status;
      if (nextStatus && nextStatus !== currentStatus) {
        const allowed = VALID_ORDER_TRANSITIONS[currentStatus] || [];
        if (!allowed.includes(nextStatus)) {
          return {
            error: `Invalid order transition from "${currentStatus}" to "${nextStatus}". Allowed: ${allowed.join(', ') || 'none'}.`,
            status: 400,
          };
        }
      }

      const finalStatus = nextStatus || currentStatus;
      const finalTracking =
        trackingReference !== undefined ? trackingReference : existing.tracking_reference;

      await query(
        `UPDATE orders
         SET status = $1,
             fulfillment_status = $2,
             tracking_reference = $3,
             updated_by_admin_id = $4,
             updated_at = NOW()
         WHERE id = $5`,
        [finalStatus, finalStatus, finalTracking, req.adminUser.id, existing.id],
        client
      );

      if (finalStatus === 'Cancelled' && currentStatus !== 'Cancelled') {
        const items = await queryAll(
          'SELECT product_id, variant_id, quantity FROM order_items WHERE order_id = $1 ORDER BY id ASC',
          [existing.id],
          client
        );

        for (const item of items) {
          const alreadyRestored = await queryOne(
            `SELECT id FROM stock_movements
             WHERE order_id = $1 AND product_id = $2 AND COALESCE(variant_id, 0) = $3 AND movement_type = 'cancellation_restore'`,
            [existing.id, item.product_id, item.variant_id || 0],
            client
          );
          if (alreadyRestored) continue;

          let before = 0;
          if (item.variant_id) {
            const curVar = await queryOne(
              'SELECT stock FROM product_variants WHERE id = $1 FOR UPDATE',
              [item.variant_id],
              client
            );
            before = Number(curVar?.stock ?? 0);
            await query(
              'UPDATE product_variants SET stock = stock + $1, updated_at = NOW() WHERE id = $2',
              [item.quantity, item.variant_id],
              client
            );
            await syncProductAggregateStock(client, item.product_id);
          } else {
            const curProd = await queryOne(
              'SELECT stock FROM products WHERE id = $1 FOR UPDATE',
              [item.product_id],
              client
            );
            before = Number(curProd?.stock ?? 0);
            await query(
              `UPDATE products
               SET stock = stock + $1,
                   status = CASE WHEN status = 'out_of_stock' AND stock + $1 > 0 THEN 'active' ELSE status END,
                   updated_at = NOW()
               WHERE id = $2`,
              [item.quantity, item.product_id],
              client
            );
          }

          await query(
            `INSERT INTO stock_movements (
              product_id, variant_id, movement_type, previous_stock, quantity_delta, new_stock,
              reason, reference_number, notes, admin_id, admin_name, order_id
            ) VALUES ($1, $2, 'cancellation_restore', $3, $4, $5, 'Admin Order Cancellation', $6, $7, $8, $9, $10)`,
            [
              item.product_id,
              item.variant_id || null,
              before,
              item.quantity,
              before + item.quantity,
              orderNumber,
              `Order ${orderNumber} cancelled by ${req.adminUser.fullName}`,
              req.adminUser.id,
              req.adminUser.fullName,
              existing.id,
            ],
            client
          );
        }
      }

      await createNotification(client, {
        userId: existing.user_id,
        type: 'order',
        title: `Order ${orderNumber}: ${finalStatus}`,
        message: `Your order ${orderNumber} is now ${finalStatus}.${finalTracking ? ` Tracking: ${finalTracking}.` : ''}`,
        linkUrl: `/orders/${orderNumber}`,
      });

      await recordAuditLog(client, {
        admin: req.adminUser,
        action: 'ORDER_STATUS_UPDATED',
        entityType: 'order',
        entityId: orderNumber,
        previousValue: { status: currentStatus, tracking: existing.tracking_reference },
        newValue: { status: finalStatus, tracking: finalTracking },
        reference: orderNumber,
        ipAddress: req.ip,
      });

      return { ok: true };
    },
    { executor: pool }
  );

  if (outcome.error) {
    return res.status(outcome.status).json({ error: outcome.error });
  }

  return getAdminOrderDetail({ params: { orderNumber } }, res);
}

/* ===========================
   PAYMENT MANAGEMENT
   =========================== */
export async function getAdminPayments(req, res) {
  const pool = getPool();
  const method = String(req.query.method || '').trim();
  const paymentStatus = String(req.query.paymentStatus || '').trim();
  const search = String(req.query.search || '').trim();

  const clauses = [];
  const params = [];
  if (method && method !== 'all') {
    params.push(method);
    clauses.push(`payment_method = $${params.length}`);
  }
  if (paymentStatus && paymentStatus !== 'all') {
    params.push(paymentStatus);
    clauses.push(`payment_status = $${params.length}`);
  }
  if (search) {
    params.push(`%${search}%`);
    const pRef = `$${params.length}`;
    clauses.push(
      `(order_number ILIKE ${pRef} OR shipping_name ILIKE ${pRef} OR transaction_ref ILIKE ${pRef})`
    );
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = await queryAll(
    `SELECT * FROM orders ${where} ORDER BY id DESC LIMIT 150`,
    params,
    pool
  );

  return res.json({
    payments: rows.map((r) => ({
      id: r.id,
      orderNumber: r.order_number,
      customerName: r.shipping_name,
      customerEmail: r.shipping_email,
      paymentMethod: r.payment_method,
      amount: parseMoneyNumber(r.total_amount),
      paymentStatus: r.payment_status,
      transactionRef: r.transaction_ref || r.tracking_reference || '',
      paymentVerified: Boolean(r.payment_verified),
      paidAt: toIsoStringOrNull(r.paid_at),
      createdAt: toIsoStringOrNull(r.created_at),
    })),
  });
}

export async function reconcileAdminPayment(req, res) {
  const pool = getPool();
  const orderNumber = req.params.orderNumber;
  const paymentStatus = sanitizeText(req.body?.paymentStatus, 50);
  const transactionRef = sanitizeText(req.body?.transactionRef || '', 80);

  const allowedStatuses = [
    'Unpaid',
    'Pending Payment (COD)',
    'Awaiting Bank Transfer',
    'Paid',
    'Failed',
    'Refunded',
    'Partially Refunded',
  ];
  if (!allowedStatuses.includes(paymentStatus)) {
    return res.status(400).json({ error: 'Invalid payment status.' });
  }

  const outcome = await withTransaction(
    async (client) => {
      const existing = await queryOne(
        'SELECT * FROM orders WHERE order_number = $1 FOR UPDATE',
        [orderNumber],
        client
      );
      if (!existing) return { error: 'Order not found.', status: 404 };

      if (paymentStatus === 'Paid' && transactionRef.length < 4 && !existing.transaction_ref) {
        return {
          error:
            'A verified payment transaction reference (min 4 characters) is required before marking an order Paid.',
          status: 400,
        };
      }

      const finalRef = transactionRef || existing.transaction_ref;
      const isVerified = paymentStatus === 'Paid' ? true : Boolean(existing.payment_verified);
      const paidAt = paymentStatus === 'Paid' ? existing.paid_at || new Date() : existing.paid_at;

      await query(
        `UPDATE orders
         SET payment_status = $1,
             transaction_ref = $2,
             payment_verified = $3,
             paid_at = $4,
             updated_by_admin_id = $5,
             updated_at = NOW()
         WHERE id = $6`,
        [paymentStatus, finalRef, isVerified, paidAt, req.adminUser.id, existing.id],
        client
      );

      await recordAuditLog(client, {
        admin: req.adminUser,
        action: 'PAYMENT_RECONCILED',
        entityType: 'payment',
        entityId: orderNumber,
        previousValue: {
          paymentStatus: existing.payment_status,
          transactionRef: existing.transaction_ref,
        },
        newValue: { paymentStatus, transactionRef: finalRef },
        reference: orderNumber,
        ipAddress: req.ip,
      });

      return { ok: true };
    },
    { executor: pool }
  );

  if (outcome.error) {
    return res.status(outcome.status).json({ error: outcome.error });
  }

  return res.json({
    message: `Payment status for ${orderNumber} updated to ${paymentStatus}.`,
  });
}

/* ===========================
   CUSTOMER MANAGEMENT
   =========================== */
export async function getAdminCustomers(req, res) {
  const pool = getPool();
  const search = String(req.query.search || '').trim();
  const status = String(req.query.status || '').trim();

  const clauses = ["u.role = 'customer'"];
  const params = [];
  if (status && status !== 'all') {
    params.push(status);
    clauses.push(`u.account_status = $${params.length}`);
  }
  if (search) {
    params.push(`%${search}%`);
    const pRef = `$${params.length}`;
    clauses.push(`(u.full_name ILIKE ${pRef} OR u.email ILIKE ${pRef} OR u.phone ILIKE ${pRef})`);
  }
  const where = `WHERE ${clauses.join(' AND ')}`;
  const rows = await queryAll(
    `SELECT
       u.id, u.full_name, u.email, u.phone, u.account_status, u.last_login_at, u.created_at,
       COUNT(o.id)::int AS total_orders,
       ROUND(COALESCE(SUM(CASE WHEN o.id IS NOT NULL AND o.fulfillment_status != 'Cancelled' THEN o.total_amount ELSE 0 END), 0)::numeric, 2) AS total_spent
     FROM users u
     LEFT JOIN orders o ON o.user_id = u.id
     ${where}
     GROUP BY u.id, u.full_name, u.email, u.phone, u.account_status, u.last_login_at, u.created_at
     ORDER BY u.id DESC`,
    params,
    pool
  );

  return res.json({
    customers: rows.map((c) => ({
      id: c.id,
      fullName: c.full_name,
      email: c.email,
      phone: c.phone || '',
      accountStatus: c.account_status || 'active',
      lastLoginAt: toIsoStringOrNull(c.last_login_at),
      createdAt: toIsoStringOrNull(c.created_at),
      totalOrders: c.total_orders || 0,
      totalSpent: parseMoneyNumber(c.total_spent || 0),
    })),
  });
}

export async function getAdminCustomerDetail(req, res) {
  const pool = getPool();
  const id = Number.parseInt(req.params.id, 10);
  const cust = await queryOne(
    "SELECT id, full_name, email, phone, account_status, last_login_at, created_at FROM users WHERE id = $1 AND role = 'customer'",
    [id],
    pool
  );
  if (!cust) return res.status(404).json({ error: 'Customer not found.' });

  const orders = await queryAll(
    'SELECT * FROM orders WHERE user_id = $1 ORDER BY id DESC',
    [id],
    pool
  );
  const orderIds = orders.map((o) => Number(o.id));
  const allItems =
    orderIds.length > 0
      ? await queryAll(
          'SELECT * FROM order_items WHERE order_id = ANY($1::int[]) ORDER BY id ASC',
          [orderIds],
          pool
        )
      : [];
  const itemsMap = new Map();
  for (const i of allItems) {
    if (!itemsMap.has(i.order_id)) itemsMap.set(i.order_id, []);
    itemsMap.get(i.order_id).push(i);
  }

  const addresses = await queryAll(
    'SELECT id, label, recipient_name, city, province, country, is_default FROM addresses WHERE user_id = $1',
    [id],
    pool
  );
  const inquiries = await queryAll(
    'SELECT id, ticket_number, category, subject, status, created_at FROM contact_messages WHERE email = $1 ORDER BY id DESC',
    [cust.email],
    pool
  );

  return res.json({
    customer: {
      id: cust.id,
      fullName: cust.full_name,
      email: cust.email,
      phone: cust.phone || '',
      accountStatus: cust.account_status || 'active',
      lastLoginAt: toIsoStringOrNull(cust.last_login_at),
      createdAt: toIsoStringOrNull(cust.created_at),
    },
    orders: orders.map((o) => formatAdminOrder(o, itemsMap.get(o.id) || [])),
    addresses: addresses.map((a) => ({
      ...a,
      is_default: Boolean(a.is_default),
    })),
    inquiries: inquiries.map((inq) => ({
      ...inq,
      created_at: toIsoStringOrNull(inq.created_at),
    })),
  });
}

export async function updateCustomerAccountStatus(req, res) {
  const pool = getPool();
  const id = Number.parseInt(req.params.id, 10);
  const nextStatus = req.body?.accountStatus === 'deactivated' ? 'deactivated' : 'active';

  const outcome = await withTransaction(
    async (client) => {
      const existing = await queryOne(
        "SELECT id, full_name, email, account_status FROM users WHERE id = $1 AND role = 'customer' FOR UPDATE",
        [id],
        client
      );
      if (!existing) return { error: 'Customer not found.', status: 404 };

      await query(
        'UPDATE users SET account_status = $1, updated_at = NOW() WHERE id = $2',
        [nextStatus, id],
        client
      );
      if (nextStatus === 'deactivated') {
        await revokeAllUserSessions(client, id);
      }

      await recordAuditLog(client, {
        admin: req.adminUser,
        action: nextStatus === 'deactivated' ? 'CUSTOMER_DEACTIVATED' : 'CUSTOMER_RESTORED',
        entityType: 'customer',
        entityId: id,
        previousValue: { accountStatus: existing.account_status },
        newValue: { accountStatus: nextStatus },
        reference: existing.email,
        ipAddress: req.ip,
      });

      return {
        message: `Customer ${existing.full_name} is now ${nextStatus}.`,
        accountStatus: nextStatus,
      };
    },
    { executor: pool }
  );

  if (outcome.error) {
    return res.status(outcome.status).json({ error: outcome.error });
  }
  return res.json(outcome);
}

/* ===========================
   SUPPORT TICKETS
   =========================== */
export async function getAdminSupportTickets(req, res) {
  const pool = getPool();
  const status = String(req.query.status || '').trim();
  const category = String(req.query.category || '').trim();
  const search = String(req.query.search || '').trim();

  const clauses = [];
  const params = [];
  if (status && status !== 'all') {
    params.push(status);
    clauses.push(`cm.status = $${params.length}`);
  }
  if (category && category !== 'all') {
    params.push(category);
    clauses.push(`cm.category = $${params.length}`);
  }
  if (search) {
    params.push(`%${search}%`);
    const pRef = `$${params.length}`;
    clauses.push(
      `(cm.ticket_number ILIKE ${pRef} OR cm.name ILIKE ${pRef} OR cm.email ILIKE ${pRef} OR cm.subject ILIKE ${pRef})`
    );
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = await queryAll(
    `SELECT cm.*, u.full_name AS assigned_name
     FROM contact_messages cm
     LEFT JOIN users u ON u.id = cm.assigned_admin_id
     ${where}
     ORDER BY cm.id DESC`,
    params,
    pool
  );

  return res.json({
    tickets: rows.map((t) => ({
      id: t.id,
      ticketNumber: t.ticket_number || `TKT-${String(t.id).padStart(5, '0')}`,
      name: t.name,
      email: t.email,
      category: t.category,
      subject: t.subject,
      message: t.message,
      status: t.status || 'New',
      assignedAdminId: t.assigned_admin_id,
      assignedAdminName: t.assigned_name || 'Unassigned',
      adminReply: t.admin_reply || '',
      respondedAt: toIsoStringOrNull(t.responded_at),
      createdAt: toIsoStringOrNull(t.created_at),
    })),
  });
}

export async function updateAdminSupportTicket(req, res) {
  const pool = getPool();
  const id = Number.parseInt(req.params.id, 10);

  const outcome = await withTransaction(
    async (client) => {
      const existing = await queryOne(
        'SELECT * FROM contact_messages WHERE id = $1 FOR UPDATE',
        [id],
        client
      );
      if (!existing) return { error: 'Support ticket not found.', status: 404 };

      const status = ['New', 'Open', 'In Progress', 'Resolved', 'Closed'].includes(
        req.body?.status
      )
        ? req.body.status
        : existing.status;
      const adminReply =
        req.body?.adminReply !== undefined
          ? sanitizeText(req.body.adminReply, 2000)
          : existing.admin_reply;
      const assignedAdminId =
        req.body?.assignedAdminId !== undefined
          ? Number.parseInt(req.body.assignedAdminId, 10) || null
          : existing.assigned_admin_id || req.adminUser.id;
      const respondedAt =
        adminReply && adminReply !== existing.admin_reply ? new Date() : existing.responded_at;

      await query(
        `UPDATE contact_messages
         SET status = $1, admin_reply = $2, assigned_admin_id = $3, responded_at = $4
         WHERE id = $5`,
        [status, adminReply, assignedAdminId, respondedAt, id],
        client
      );

      if (adminReply && adminReply !== existing.admin_reply) {
        const cust = await queryOne(
          'SELECT id FROM users WHERE LOWER(email) = LOWER($1)',
          [existing.email],
          client
        );
        if (cust) {
          await createNotification(client, {
            userId: cust.id,
            type: 'support',
            title: `Concierge Reply (${existing.ticket_number || `TKT-${id}`})`,
            message: adminReply.slice(0, 180),
            linkUrl: '/help',
          });
        }
      }

      await recordAuditLog(client, {
        admin: req.adminUser,
        action: 'SUPPORT_TICKET_UPDATED',
        entityType: 'support',
        entityId: existing.ticket_number || id,
        newValue: { status, assignedAdminId },
        ipAddress: req.ip,
      });

      return { ok: true };
    },
    { executor: pool }
  );

  if (outcome.error) {
    return res.status(outcome.status).json({ error: outcome.error });
  }

  return getAdminSupportTickets({ query: {} }, res);
}

/* ===========================
   SUPER ADMIN: STAFF & ROLES
   =========================== */
export async function getAdminStaffList(req, res) {
  const pool = getPool();
  const staff = await queryAll(
    `SELECT id, full_name, email, phone, role, account_status, last_login_at, created_at
     FROM users
     WHERE role = ANY($1::text[])
     ORDER BY id ASC`,
    [ADMIN_ROLES],
    pool
  );

  return res.json({
    staff: staff.map((s) => ({
      id: s.id,
      fullName: s.full_name,
      email: s.email,
      phone: s.phone || '',
      role: s.role,
      roleLabel: ROLE_LABELS[s.role] || s.role,
      accountStatus: s.account_status || 'active',
      lastLoginAt: toIsoStringOrNull(s.last_login_at),
      createdAt: toIsoStringOrNull(s.created_at),
    })),
    availableRoles: ADMIN_ROLES.map((r) => ({ id: r, label: ROLE_LABELS[r] })),
  });
}

export async function createAdminStaff(req, res) {
  const pool = getPool();
  const fullName = sanitizeText(req.body?.fullName, 100);
  const email = normalizeEmail(req.body?.email);
  const phone = sanitizeText(req.body?.phone || '', 40);
  const role = req.body?.role;
  const password = String(req.body?.password || '');

  if (fullName.length < 2 || !isValidEmail(email)) {
    return res.status(400).json({ error: 'Valid staff name and email are required.' });
  }
  if (!ADMIN_ROLES.includes(role)) {
    return res.status(400).json({ error: 'Invalid administrator role selected.' });
  }
  const pwError = validatePasswordStrength(password);
  if (pwError) {
    return res.status(400).json({ error: pwError });
  }

  const hash = await hashPassword(password);
  const outcome = await withTransaction(
    async (client) => {
      const dup = await queryOne(
        'SELECT id FROM users WHERE LOWER(email) = LOWER($1)',
        [email],
        client
      );
      if (dup) {
        return { error: 'An account with this email already exists.', status: 409 };
      }

      const ins = await queryOne(
        "INSERT INTO users (full_name, email, password_hash, phone, role, account_status) VALUES ($1, $2, $3, $4, $5, 'active') RETURNING id",
        [fullName, email, hash, phone, role],
        client
      );

      await recordAuditLog(client, {
        admin: req.adminUser,
        action: 'STAFF_CREATED',
        entityType: 'staff',
        entityId: ins.id,
        newValue: { fullName, email, role },
        ipAddress: req.ip,
      });

      return { ok: true };
    },
    { executor: pool }
  );

  if (outcome.error) {
    return res.status(outcome.status).json({ error: outcome.error });
  }

  return getAdminStaffList(req, res);
}

export async function updateAdminStaff(req, res) {
  const pool = getPool();
  const id = Number.parseInt(req.params.id, 10);

  let temporaryPasswordIssued = null;
  let newHash = null;
  if (req.body?.resetPassword) {
    const newPass = req.body?.newPassword
      ? String(req.body.newPassword)
      : `ElareStaff!9${crypto.randomBytes(3).toString('hex')}`;
    const pwError = validatePasswordStrength(newPass);
    if (pwError) {
      return res.status(400).json({ error: pwError });
    }
    newHash = await hashPassword(newPass);
    temporaryPasswordIssued = newPass;
  }

  const outcome = await withTransaction(
    async (client) => {
      const target = await queryOne(
        'SELECT * FROM users WHERE id = $1 FOR UPDATE',
        [id],
        client
      );
      if (!target || !ADMIN_ROLES.includes(target.role)) {
        return { error: 'Staff account not found.', status: 404 };
      }

      const fullName =
        req.body?.fullName !== undefined ? sanitizeText(req.body.fullName, 100) : target.full_name;
      const role = req.body?.role !== undefined ? req.body.role : target.role;
      const accountStatus =
        req.body?.accountStatus !== undefined ? req.body.accountStatus : target.account_status;
      const phone =
        req.body?.phone !== undefined ? sanitizeText(req.body.phone, 40) : target.phone;

      if (!ADMIN_ROLES.includes(role)) {
        return { error: 'Invalid administrator role.', status: 400 };
      }
      if (id === req.adminUser.id && accountStatus === 'deactivated') {
        return {
          error: 'You cannot deactivate your own active Super Administrator account.',
          status: 400,
        };
      }

      await query(
        'UPDATE users SET full_name = $1, phone = $2, role = $3, account_status = $4, updated_at = NOW() WHERE id = $5',
        [fullName, phone, role, accountStatus, id],
        client
      );

      if (accountStatus === 'deactivated') {
        await revokeAllUserSessions(client, id);
      }

      if (newHash) {
        await query(
          'UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2',
          [newHash, id],
          client
        );
        await revokeAllUserSessions(client, id);
      }

      await recordAuditLog(client, {
        admin: req.adminUser,
        action: target.role !== role ? 'STAFF_ROLE_CHANGED' : 'STAFF_UPDATED',
        entityType: 'staff',
        entityId: id,
        previousValue: { role: target.role, accountStatus: target.account_status },
        newValue: {
          role,
          accountStatus,
          passwordReset: Boolean(temporaryPasswordIssued),
        },
        reference: target.email,
        ipAddress: req.ip,
      });

      return { fullName };
    },
    { executor: pool }
  );

  if (outcome.error) {
    return res.status(outcome.status).json({ error: outcome.error });
  }

  const staffPayload = await queryAll(
    `SELECT id, full_name, email, phone, role, account_status, last_login_at, created_at
     FROM users
     WHERE role = ANY($1::text[])
     ORDER BY id ASC`,
    [ADMIN_ROLES],
    pool
  );

  return res.json({
    message: `Staff account ${outcome.fullName} updated.`,
    temporaryPasswordIssued,
    staff: staffPayload.map((s) => ({
      id: s.id,
      fullName: s.full_name,
      email: s.email,
      phone: s.phone || '',
      role: s.role,
      roleLabel: ROLE_LABELS[s.role] || s.role,
      accountStatus: s.account_status || 'active',
      lastLoginAt: toIsoStringOrNull(s.last_login_at),
      createdAt: toIsoStringOrNull(s.created_at),
    })),
  });
}
