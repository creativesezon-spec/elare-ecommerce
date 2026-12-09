import crypto from 'node:crypto';
import { getDb } from '../config/db.js';
import { ADMIN_ROLES, ROLE_LABELS } from '../config/roles.js';
import { recordAuditLog } from '../models/auditModel.js';
import { createNotification } from '../models/userModel.js';
import { syncProductAggregateStock } from '../models/productModel.js';
import {
  hashPassword,
  normalizeEmail,
  revokeAllUserSessions,
} from '../services/securityService.js';
import {
  isValidEmail,
  sanitizeText,
  validatePasswordStrength,
} from '../middleware/validation.js';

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
    paidAt: row.paid_at || null,
    subtotal: Number(row.subtotal),
    discountAmount: Number(row.discount_amount || 0),
    shippingCost: Number(row.shipping_cost),
    taxAmount: Number(row.tax_amount),
    totalAmount: Number(row.total_amount),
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
    createdAt: row.created_at,
    updatedAt: row.updated_at || row.created_at,
    items: (items || []).map((i) => ({
      id: i.id,
      productId: i.product_id,
      productName: i.product_name,
      productImage: i.product_image,
      selectedVariant: i.selected_variant || '',
      unitPrice: Number(i.unit_price),
      quantity: i.quantity,
    })),
  };
}

/* ===========================
   ORDER MANAGEMENT
   =========================== */
export function getAdminOrders(req, res) {
  const db = getDb();
  const status = String(req.query.status || '').trim();
  const paymentStatus = String(req.query.paymentStatus || '').trim();
  const search = String(req.query.search || '').trim();

  const clauses = [];
  const params = [];
  if (status && status !== 'all') {
    clauses.push('fulfillment_status = ?');
    params.push(status);
  }
  if (paymentStatus && paymentStatus !== 'all') {
    clauses.push('payment_status = ?');
    params.push(paymentStatus);
  }
  if (search) {
    const q = `%${search}%`;
    clauses.push('(order_number LIKE ? OR shipping_name LIKE ? OR shipping_email LIKE ? OR tracking_reference LIKE ?)');
    params.push(q, q, q, q);
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const orders = db
    .prepare(`SELECT * FROM orders ${where} ORDER BY id DESC LIMIT 150`)
    .all(...params);
  const getItems = db.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC');

  return res.json({
    orders: orders.map((o) => formatAdminOrder(o, getItems.all(o.id))),
  });
}

export function getAdminOrderDetail(req, res) {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM orders WHERE order_number = ?')
    .get(req.params.orderNumber);
  if (!row) return res.status(404).json({ error: 'Order not found.' });
  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC').all(row.id);
  const logs = db
    .prepare("SELECT * FROM audit_logs WHERE entity_type = 'order' AND entity_id = ? ORDER BY id DESC")
    .all(row.order_number);

  return res.json({
    order: formatAdminOrder(row, items),
    validNextStatuses: VALID_ORDER_TRANSITIONS[row.fulfillment_status || row.status] || [],
    history: logs,
  });
}

export function updateAdminOrderStatus(req, res) {
  const db = getDb();
  const orderNumber = req.params.orderNumber;
  const nextStatus = sanitizeText(req.body?.status, 40);
  const trackingReference =
    req.body?.trackingReference !== undefined
      ? sanitizeText(req.body.trackingReference, 80)
      : undefined;

  const existing = db.prepare('SELECT * FROM orders WHERE order_number = ?').get(orderNumber);
  if (!existing) return res.status(404).json({ error: 'Order not found.' });

  const currentStatus = existing.fulfillment_status || existing.status;
  if (nextStatus && nextStatus !== currentStatus) {
    const allowed = VALID_ORDER_TRANSITIONS[currentStatus] || [];
    if (!allowed.includes(nextStatus)) {
      return res.status(400).json({
        error: `Invalid order transition from "${currentStatus}" to "${nextStatus}". Allowed: ${allowed.join(', ') || 'none'}.`,
      });
    }
  }

  const finalStatus = nextStatus || currentStatus;
  const finalTracking =
    trackingReference !== undefined ? trackingReference : existing.tracking_reference;

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(`
      UPDATE orders
      SET status = ?,
          fulfillment_status = ?,
          tracking_reference = ?,
          updated_by_admin_id = ?,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(finalStatus, finalStatus, finalTracking, req.adminUser.id, existing.id);

    // If cancelled by admin, restore stock safely once (variant-aware)
    if (finalStatus === 'Cancelled' && currentStatus !== 'Cancelled') {
      const items = db
        .prepare('SELECT product_id, variant_id, quantity FROM order_items WHERE order_id = ?')
        .all(existing.id);
      const getStock = db.prepare('SELECT stock FROM products WHERE id = ?');
      const getVarStock = db.prepare('SELECT stock FROM product_variants WHERE id = ?');
      const restoreVarStock = db.prepare(
        "UPDATE product_variants SET stock = stock + ?, updated_at = datetime('now') WHERE id = ?"
      );
      const restoreStock = db.prepare(`
        UPDATE products
        SET stock = stock + ?,
            status = CASE WHEN status = 'out_of_stock' AND stock + ? > 0 THEN 'active' ELSE status END,
            updated_at = datetime('now')
        WHERE id = ?
      `);
      const hasRestore = db.prepare(
        "SELECT id FROM stock_movements WHERE order_id = ? AND product_id = ? AND COALESCE(variant_id, 0) = ? AND movement_type = 'cancellation_restore'"
      );
      const insMov = db.prepare(`
        INSERT INTO stock_movements (
          product_id, variant_id, movement_type, previous_stock, quantity_delta, new_stock,
          reason, reference_number, notes, admin_id, admin_name, order_id
        ) VALUES (?, ?, 'cancellation_restore', ?, ?, ?, 'Admin Order Cancellation', ?, ?, ?, ?, ?)
      `);
      for (const item of items) {
        if (hasRestore.get(existing.id, item.product_id, item.variant_id || 0)) continue;
        let before = 0;
        if (item.variant_id) {
          before = getVarStock.get(item.variant_id)?.stock ?? 0;
          restoreVarStock.run(item.quantity, item.variant_id);
          syncProductAggregateStock(db, item.product_id);
        } else {
          before = getStock.get(item.product_id)?.stock ?? 0;
          restoreStock.run(item.quantity, item.quantity, item.product_id);
        }
        insMov.run(
          item.product_id,
          item.variant_id || null,
          before,
          item.quantity,
          before + item.quantity,
          orderNumber,
          `Order ${orderNumber} cancelled by ${req.adminUser.fullName}`,
          req.adminUser.id,
          req.adminUser.fullName,
          existing.id
        );
      }
    }

    createNotification(db, {
      userId: existing.user_id,
      type: 'order',
      title: `Order ${orderNumber}: ${finalStatus}`,
      message: `Your order ${orderNumber} is now ${finalStatus}.${finalTracking ? ` Tracking: ${finalTracking}.` : ''}`,
      linkUrl: `/orders/${orderNumber}`,
    });

    recordAuditLog(db, {
      admin: req.adminUser,
      action: 'ORDER_STATUS_UPDATED',
      entityType: 'order',
      entityId: orderNumber,
      previousValue: { status: currentStatus, tracking: existing.tracking_reference },
      newValue: { status: finalStatus, tracking: finalTracking },
      reference: orderNumber,
      ipAddress: req.ip,
    });

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    return res.status(500).json({ error: 'Unable to update order status.' });
  }

  return getAdminOrderDetail({ params: { orderNumber } }, res);
}

/* ===========================
   PAYMENT MANAGEMENT
   =========================== */
export function getAdminPayments(req, res) {
  const db = getDb();
  const method = String(req.query.method || '').trim();
  const paymentStatus = String(req.query.paymentStatus || '').trim();
  const search = String(req.query.search || '').trim();

  const clauses = [];
  const params = [];
  if (method && method !== 'all') {
    clauses.push('payment_method = ?');
    params.push(method);
  }
  if (paymentStatus && paymentStatus !== 'all') {
    clauses.push('payment_status = ?');
    params.push(paymentStatus);
  }
  if (search) {
    const q = `%${search}%`;
    clauses.push('(order_number LIKE ? OR shipping_name LIKE ? OR transaction_ref LIKE ?)');
    params.push(q, q, q);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(`SELECT * FROM orders ${where} ORDER BY id DESC LIMIT 150`)
    .all(...params);

  return res.json({
    payments: rows.map((r) => ({
      id: r.id,
      orderNumber: r.order_number,
      customerName: r.shipping_name,
      customerEmail: r.shipping_email,
      paymentMethod: r.payment_method,
      amount: Number(r.total_amount),
      paymentStatus: r.payment_status,
      transactionRef: r.transaction_ref || r.tracking_reference || '',
      paymentVerified: Boolean(r.payment_verified),
      paidAt: r.paid_at,
      createdAt: r.created_at,
    })),
  });
}

export function reconcileAdminPayment(req, res) {
  const db = getDb();
  const orderNumber = req.params.orderNumber;
  const paymentStatus = sanitizeText(req.body?.paymentStatus, 50);
  const transactionRef = sanitizeText(req.body?.transactionRef || '', 80);

  const allowedStatuses = ['Unpaid', 'Pending Payment (COD)', 'Awaiting Bank Transfer', 'Paid', 'Failed', 'Refunded', 'Partially Refunded'];
  if (!allowedStatuses.includes(paymentStatus)) {
    return res.status(400).json({ error: 'Invalid payment status.' });
  }

  const existing = db.prepare('SELECT * FROM orders WHERE order_number = ?').get(orderNumber);
  if (!existing) return res.status(404).json({ error: 'Order not found.' });

  // Safeguard: never mark an order Paid without a verified transaction reference
  if (paymentStatus === 'Paid' && transactionRef.length < 4 && !existing.transaction_ref) {
    return res.status(400).json({
      error: 'A verified payment transaction reference (min 4 characters) is required before marking an order Paid.',
    });
  }

  const finalRef = transactionRef || existing.transaction_ref;
  const isVerified = paymentStatus === 'Paid' ? 1 : existing.payment_verified;
  const paidAt = paymentStatus === 'Paid' ? (existing.paid_at || new Date().toISOString()) : existing.paid_at;

  db.prepare(`
    UPDATE orders
    SET payment_status = ?,
        transaction_ref = ?,
        payment_verified = ?,
        paid_at = ?,
        updated_by_admin_id = ?,
        updated_at = datetime('now')
    WHERE id = ?
  `).run(paymentStatus, finalRef, isVerified, paidAt, req.adminUser.id, existing.id);

  recordAuditLog(db, {
    admin: req.adminUser,
    action: 'PAYMENT_RECONCILED',
    entityType: 'payment',
    entityId: orderNumber,
    previousValue: { paymentStatus: existing.payment_status, transactionRef: existing.transaction_ref },
    newValue: { paymentStatus, transactionRef: finalRef },
    reference: orderNumber,
    ipAddress: req.ip,
  });

  return res.json({ message: `Payment status for ${orderNumber} updated to ${paymentStatus}.` });
}

/* ===========================
   CUSTOMER MANAGEMENT
   =========================== */
export function getAdminCustomers(req, res) {
  const db = getDb();
  const search = String(req.query.search || '').trim();
  const status = String(req.query.status || '').trim();

  const clauses = ["u.role = 'customer'"];
  const params = [];
  if (status && status !== 'all') {
    clauses.push('u.account_status = ?');
    params.push(status);
  }
  if (search) {
    const q = `%${search}%`;
    clauses.push('(u.full_name LIKE ? OR u.email LIKE ? OR u.phone LIKE ?)');
    params.push(q, q, q);
  }
  const where = `WHERE ${clauses.join(' AND ')}`;
  const rows = db
    .prepare(`
      SELECT
        u.id, u.full_name, u.email, u.phone, u.account_status, u.last_login_at, u.created_at,
        COUNT(o.id) AS total_orders,
        ROUND(COALESCE(SUM(CASE WHEN o.fulfillment_status != 'Cancelled' THEN o.total_amount ELSE 0 END), 0), 2) AS total_spent
      FROM users u
      LEFT JOIN orders o ON o.user_id = u.id
      ${where}
      GROUP BY u.id
      ORDER BY u.id DESC
    `)
    .all(...params);

  return res.json({
    customers: rows.map((c) => ({
      id: c.id,
      fullName: c.full_name,
      email: c.email,
      phone: c.phone || '',
      accountStatus: c.account_status || 'active',
      lastLoginAt: c.last_login_at,
      createdAt: c.created_at,
      totalOrders: c.total_orders || 0,
      totalSpent: Number(c.total_spent || 0),
    })),
  });
}

export function getAdminCustomerDetail(req, res) {
  const db = getDb();
  const id = Number.parseInt(req.params.id, 10);
  const cust = db
    .prepare(
      "SELECT id, full_name, email, phone, account_status, last_login_at, created_at FROM users WHERE id = ? AND role = 'customer'"
    )
    .get(id);
  if (!cust) return res.status(404).json({ error: 'Customer not found.' });

  const orders = db
    .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC')
    .all(id);
  const getItems = db.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC');
  const addresses = db
    .prepare('SELECT id, label, recipient_name, city, province, country, is_default FROM addresses WHERE user_id = ?')
    .all(id);
  const inquiries = db
    .prepare('SELECT id, ticket_number, category, subject, status, created_at FROM contact_messages WHERE email = ? ORDER BY id DESC')
    .all(cust.email);

  return res.json({
    customer: {
      id: cust.id,
      fullName: cust.full_name,
      email: cust.email,
      phone: cust.phone || '',
      accountStatus: cust.account_status || 'active',
      lastLoginAt: cust.last_login_at,
      createdAt: cust.created_at,
    },
    orders: orders.map((o) => formatAdminOrder(o, getItems.all(o.id))),
    addresses,
    inquiries,
  });
}

export function updateCustomerAccountStatus(req, res) {
  const db = getDb();
  const id = Number.parseInt(req.params.id, 10);
  const nextStatus = req.body?.accountStatus === 'deactivated' ? 'deactivated' : 'active';
  const existing = db
    .prepare("SELECT id, full_name, email, account_status FROM users WHERE id = ? AND role = 'customer'")
    .get(id);
  if (!existing) return res.status(404).json({ error: 'Customer not found.' });

  db.prepare("UPDATE users SET account_status = ?, updated_at = datetime('now') WHERE id = ?").run(
    nextStatus,
    id
  );
  if (nextStatus === 'deactivated') {
    revokeAllUserSessions(db, id);
  }

  recordAuditLog(db, {
    admin: req.adminUser,
    action: nextStatus === 'deactivated' ? 'CUSTOMER_DEACTIVATED' : 'CUSTOMER_RESTORED',
    entityType: 'customer',
    entityId: id,
    previousValue: { accountStatus: existing.account_status },
    newValue: { accountStatus: nextStatus },
    reference: existing.email,
    ipAddress: req.ip,
  });

  return res.json({
    message: `Customer ${existing.full_name} is now ${nextStatus}.`,
    accountStatus: nextStatus,
  });
}

/* ===========================
   SUPPORT TICKETS
   =========================== */
export function getAdminSupportTickets(req, res) {
  const db = getDb();
  const status = String(req.query.status || '').trim();
  const category = String(req.query.category || '').trim();
  const search = String(req.query.search || '').trim();

  const clauses = [];
  const params = [];
  if (status && status !== 'all') {
    clauses.push('cm.status = ?');
    params.push(status);
  }
  if (category && category !== 'all') {
    clauses.push('cm.category = ?');
    params.push(category);
  }
  if (search) {
    const q = `%${search}%`;
    clauses.push('(cm.ticket_number LIKE ? OR cm.name LIKE ? OR cm.email LIKE ? OR cm.subject LIKE ?)');
    params.push(q, q, q, q);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(`
      SELECT cm.*, u.full_name AS assigned_name
      FROM contact_messages cm
      LEFT JOIN users u ON u.id = cm.assigned_admin_id
      ${where}
      ORDER BY cm.id DESC
    `)
    .all(...params);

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
      respondedAt: t.responded_at,
      createdAt: t.created_at,
    })),
  });
}

export function updateAdminSupportTicket(req, res) {
  const db = getDb();
  const id = Number.parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT * FROM contact_messages WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Support ticket not found.' });

  const status = ['New', 'Open', 'In Progress', 'Resolved', 'Closed'].includes(req.body?.status)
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
    adminReply && adminReply !== existing.admin_reply
      ? new Date().toISOString()
      : existing.responded_at;

  db.prepare(`
    UPDATE contact_messages
    SET status = ?, admin_reply = ?, assigned_admin_id = ?, responded_at = ?
    WHERE id = ?
  `).run(status, adminReply, assignedAdminId, respondedAt, id);

  // If ticket belongs to a registered customer, deliver notification on reply
  if (adminReply && adminReply !== existing.admin_reply) {
    const cust = db.prepare('SELECT id FROM users WHERE email = ?').get(existing.email);
    if (cust) {
      createNotification(db, {
        userId: cust.id,
        type: 'support',
        title: `Concierge Reply (${existing.ticket_number || `TKT-${id}`})`,
        message: adminReply.slice(0, 180),
        linkUrl: '/help',
      });
    }
  }

  recordAuditLog(db, {
    admin: req.adminUser,
    action: 'SUPPORT_TICKET_UPDATED',
    entityType: 'support',
    entityId: existing.ticket_number || id,
    newValue: { status, assignedAdminId },
    ipAddress: req.ip,
  });

  return getAdminSupportTickets({ query: {} }, res);
}

/* ===========================
   SUPER ADMIN: STAFF & ROLES
   =========================== */
export function getAdminStaffList(req, res) {
  const db = getDb();
  const placeholders = ADMIN_ROLES.map(() => '?').join(',');
  const staff = db
    .prepare(`
      SELECT id, full_name, email, phone, role, account_status, last_login_at, created_at
      FROM users
      WHERE role IN (${placeholders})
      ORDER BY id ASC
    `)
    .all(...ADMIN_ROLES);

  return res.json({
    staff: staff.map((s) => ({
      id: s.id,
      fullName: s.full_name,
      email: s.email,
      phone: s.phone || '',
      role: s.role,
      roleLabel: ROLE_LABELS[s.role] || s.role,
      accountStatus: s.account_status || 'active',
      lastLoginAt: s.last_login_at,
      createdAt: s.created_at,
    })),
    availableRoles: ADMIN_ROLES.map((r) => ({ id: r, label: ROLE_LABELS[r] })),
  });
}

export async function createAdminStaff(req, res) {
  const db = getDb();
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
  const dup = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (dup) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  const hash = await hashPassword(password);
  const ins = db
    .prepare(
      "INSERT INTO users (full_name, email, password_hash, phone, role, account_status) VALUES (?, ?, ?, ?, ?, 'active')"
    )
    .run(fullName, email, hash, phone, role);

  recordAuditLog(db, {
    admin: req.adminUser,
    action: 'STAFF_CREATED',
    entityType: 'staff',
    entityId: ins.lastInsertRowid,
    newValue: { fullName, email, role },
    ipAddress: req.ip,
  });

  return getAdminStaffList(req, res);
}

export async function updateAdminStaff(req, res) {
  const db = getDb();
  const id = Number.parseInt(req.params.id, 10);
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!target || !ADMIN_ROLES.includes(target.role)) {
    return res.status(404).json({ error: 'Staff account not found.' });
  }

  const fullName = req.body?.fullName !== undefined ? sanitizeText(req.body.fullName, 100) : target.full_name;
  const role = req.body?.role !== undefined ? req.body.role : target.role;
  const accountStatus = req.body?.accountStatus !== undefined ? req.body.accountStatus : target.account_status;
  const phone = req.body?.phone !== undefined ? sanitizeText(req.body.phone, 40) : target.phone;

  if (!ADMIN_ROLES.includes(role)) {
    return res.status(400).json({ error: 'Invalid administrator role.' });
  }
  if (id === req.adminUser.id && accountStatus === 'deactivated') {
    return res.status(400).json({ error: 'You cannot deactivate your own active Super Administrator account.' });
  }

  db.prepare(
    "UPDATE users SET full_name = ?, phone = ?, role = ?, account_status = ?, updated_at = datetime('now') WHERE id = ?"
  ).run(fullName, phone, role, accountStatus, id);

  if (accountStatus === 'deactivated') {
    revokeAllUserSessions(db, id);
  }

  let temporaryPasswordIssued = null;
  if (req.body?.resetPassword) {
    const newPass = req.body?.newPassword
      ? String(req.body.newPassword)
      : `ElareStaff!9${crypto.randomBytes(3).toString('hex')}`;
    const pwError = validatePasswordStrength(newPass);
    if (pwError) {
      return res.status(400).json({ error: pwError });
    }
    const hash = await hashPassword(newPass);
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, id);
    revokeAllUserSessions(db, id);
    temporaryPasswordIssued = newPass;
  }

  recordAuditLog(db, {
    admin: req.adminUser,
    action: target.role !== role ? 'STAFF_ROLE_CHANGED' : 'STAFF_UPDATED',
    entityType: 'staff',
    entityId: id,
    previousValue: { role: target.role, accountStatus: target.account_status },
    newValue: { role, accountStatus, passwordReset: Boolean(temporaryPasswordIssued) },
    reference: target.email,
    ipAddress: req.ip,
  });

  const staffPayload = db
    .prepare(`SELECT id, full_name, email, phone, role, account_status, last_login_at, created_at FROM users WHERE role IN (${ADMIN_ROLES.map(() => '?').join(',')}) ORDER BY id ASC`)
    .all(...ADMIN_ROLES);

  return res.json({
    message: `Staff account ${fullName} updated.`,
    temporaryPasswordIssued,
    staff: staffPayload.map((s) => ({
      id: s.id,
      fullName: s.full_name,
      email: s.email,
      phone: s.phone || '',
      role: s.role,
      roleLabel: ROLE_LABELS[s.role] || s.role,
      accountStatus: s.account_status || 'active',
      lastLoginAt: s.last_login_at,
      createdAt: s.created_at,
    })),
  });
}
