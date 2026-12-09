import crypto from 'node:crypto';
import { createNotification } from './userModel.js';
import { createAdminNotification } from './auditModel.js';
import {
  applyActivePromotions,
  resolveProductVariant,
  syncProductAggregateStock,
} from './productModel.js';

const phpCurrencyFormatter = new Intl.NumberFormat('en-PH', {
  style: 'currency',
  currency: 'PHP',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export const DELIVERY_OPTIONS = {
  standard: {
    id: 'standard',
    label: 'Standard Courier Delivery',
    description: 'Tracked doorstep delivery in 3–5 business days',
    cost: 45.0,
    estimatedDays: '3–5 business days',
  },
  express: {
    id: 'express',
    label: 'Express Atelier Delivery',
    description: 'Priority dispatch & courier in 1–2 business days',
    cost: 95.0,
    estimatedDays: '1–2 business days',
  },
};

export const PAYMENT_METHODS = {
  cod: {
    id: 'cod',
    label: 'Cash on Delivery',
    initialStatus: 'Pending Payment (COD)',
  },
  bank_transfer: {
    id: 'bank_transfer',
    label: 'Bank Transfer (Order Hold)',
    initialStatus: 'Awaiting Bank Transfer',
  },
  sandbox_card: {
    id: 'sandbox_card',
    label: 'Demo Card Checkout (Local Test Mode)',
    initialStatus: 'Authorized (Demo Mode)',
  },
};

export function createOrder(
  db,
  { userId, items, shipping, deliveryMethod = 'standard', paymentMethod = 'cod' }
) {
  const getProduct = db.prepare(
    'SELECT id, name, sku, category_slug, price, stock, low_stock_threshold, status, image_url, shade_or_size FROM products WHERE id = ?'
  );

  const delivery =
    DELIVERY_OPTIONS[deliveryMethod] || DELIVERY_OPTIONS.standard;
  const payment = PAYMENT_METHODS[paymentMethod] || PAYMENT_METHODS.cod;

  let subtotal = 0;
  let totalDiscount = 0;
  const resolvedItems = [];

  db.exec('BEGIN IMMEDIATE');
  try {
    for (const item of items) {
      const product = getProduct.get(item.productId);
      if (!product || !['active', 'out_of_stock'].includes(product.status)) {
        throw new Error(`Product #${item.productId} is unavailable.`);
      }

      const hasVariants = db
        .prepare('SELECT id FROM product_variants WHERE product_id = ? AND is_active = 1 LIMIT 1')
        .get(product.id);
      let resolvedVar = resolveProductVariant(db, product.id, {
        variantId: item.variantId,
        selectedVariant: item.selectedVariant,
      });
      if (item.variantId && !resolvedVar) {
        throw new Error(`Selected variant for ${product.name} is no longer available.`);
      }
      if (!resolvedVar && hasVariants) {
        resolvedVar = db
          .prepare('SELECT * FROM product_variants WHERE product_id = ? AND is_active = 1 ORDER BY sort_order ASC, id ASC LIMIT 1')
          .get(product.id);
      }

      const activeStock = resolvedVar ? Number(resolvedVar.stock ?? 0) : Number(product.stock ?? 0);
      const variantLabel = resolvedVar
        ? resolvedVar.variant_name
        : item.selectedVariant || product.shade_or_size;

      if (activeStock < item.quantity) {
        throw new Error(
          `Insufficient stock for ${product.name}${variantLabel ? ` (${variantLabel})` : ''} (${activeStock} remaining).`
        );
      }

      const baseUnitPrice =
        resolvedVar && resolvedVar.price !== null && resolvedVar.price !== undefined
          ? Number(resolvedVar.price)
          : Number(product.price);

      const [priced] = applyActivePromotions(db, [
        {
          id: product.id,
          categorySlug: product.category_slug,
          price: baseUnitPrice,
          originalPrice: null,
          discountPercent: 0,
        },
      ]);
      const unitPrice = priced.price;
      const lineDiscount = Math.max(0, (baseUnitPrice - unitPrice) * item.quantity);
      totalDiscount += lineDiscount;
      subtotal += unitPrice * item.quantity;

      resolvedItems.push({
        productId: product.id,
        variantId: resolvedVar ? resolvedVar.id : null,
        variantSku: resolvedVar ? (resolvedVar.sku || product.sku) : product.sku,
        productName: product.name,
        productImage: (resolvedVar && resolvedVar.product_image_url) || product.image_url,
        selectedVariant: variantLabel,
        shadeName: resolvedVar ? resolvedVar.shade_name : variantLabel,
        unitPrice,
        quantity: item.quantity,
        previousStock: activeStock,
        threshold: resolvedVar
          ? resolvedVar.low_stock_threshold ?? 8
          : product.low_stock_threshold ?? 10,
      });
    }

    subtotal = Number(subtotal.toFixed(2));
    totalDiscount = Number(totalDiscount.toFixed(2));
    const shippingCost = Number(delivery.cost.toFixed(2));
    const taxAmount = Number((subtotal * 0.08).toFixed(2));
    const totalAmount = Number((subtotal + shippingCost + taxAmount).toFixed(2));
    const orderNumber = `ELR-${Date.now().toString(36).toUpperCase()}-${crypto
      .randomBytes(2)
      .toString('hex')
      .toUpperCase()}`;
    const trackingReference = `TRK-${crypto
      .randomBytes(4)
      .toString('hex')
      .toUpperCase()}`;

    const initialStatus = 'Confirmed';

    const orderInsert = db
      .prepare(`
        INSERT INTO orders (
          order_number, user_id, status, fulfillment_status, payment_status,
          delivery_method, payment_method, tracking_reference, estimated_delivery,
          subtotal, discount_amount, shipping_cost, tax_amount, total_amount,
          shipping_name, shipping_email, contact_phone, shipping_address,
          shipping_barangay, shipping_city, shipping_province,
          shipping_postal, shipping_country, payment_mode
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        orderNumber,
        userId,
        initialStatus,
        initialStatus,
        payment.initialStatus,
        delivery.id,
        payment.id,
        trackingReference,
        delivery.estimatedDays,
        subtotal,
        totalDiscount,
        shippingCost,
        taxAmount,
        totalAmount,
        shipping.fullName,
        shipping.email,
        shipping.contactPhone || '',
        shipping.address,
        shipping.barangay || '',
        shipping.city,
        shipping.province || '',
        shipping.postalCode,
        shipping.country,
        payment.id === 'sandbox_card' ? 'sandbox_demo' : payment.id
      );

    const orderId = orderInsert.lastInsertRowid;

    const insertItem = db.prepare(`
      INSERT INTO order_items (
        order_id, product_id, variant_id, variant_sku,
        product_name, product_image, selected_variant, shade_name, unit_price, quantity
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const atomicDecrementVariantStock = db.prepare(`
      UPDATE product_variants
      SET stock = stock - ?,
          updated_at = datetime('now')
      WHERE id = ? AND stock >= ?
    `);
    const atomicDecrementProductStock = db.prepare(`
      UPDATE products
      SET stock = stock - ?,
          status = CASE WHEN stock - ? <= 0 THEN 'out_of_stock' ELSE status END,
          updated_at = datetime('now')
      WHERE id = ? AND stock >= ?
    `);
    const checkMovement = db.prepare(
      "SELECT id FROM stock_movements WHERE order_id = ? AND product_id = ? AND COALESCE(variant_id, 0) = ? AND movement_type = 'sale_deduction'"
    );
    const insertMovement = db.prepare(`
      INSERT INTO stock_movements (
        product_id, variant_id, movement_type, previous_stock, quantity_delta, new_stock,
        reason, reference_number, notes, admin_name, order_id
      ) VALUES (?, ?, 'sale_deduction', ?, ?, ?, 'Customer Order Placed', ?, ?, 'Checkout System', ?)
    `);

    for (const ri of resolvedItems) {
      insertItem.run(
        orderId,
        ri.productId,
        ri.variantId,
        ri.variantSku || '',
        ri.productName,
        ri.productImage,
        ri.selectedVariant,
        ri.shadeName || '',
        ri.unitPrice,
        ri.quantity
      );

      // Guard against overselling or duplicate deduction for the same order + variant
      const alreadyDeducted = checkMovement.get(orderId, ri.productId, ri.variantId || 0);
      if (!alreadyDeducted) {
        if (ri.variantId) {
          const vUpdate = atomicDecrementVariantStock.run(ri.quantity, ri.variantId, ri.quantity);
          if (vUpdate.changes !== 1) {
            throw new Error(`Insufficient stock remaining for ${ri.productName} (${ri.selectedVariant}).`);
          }
          syncProductAggregateStock(db, ri.productId);
        } else {
          const pUpdate = atomicDecrementProductStock.run(ri.quantity, ri.quantity, ri.productId, ri.quantity);
          if (pUpdate.changes !== 1) {
            throw new Error(`Insufficient stock remaining for ${ri.productName}.`);
          }
        }

        const newStock = ri.previousStock - ri.quantity;
        insertMovement.run(
          ri.productId,
          ri.variantId,
          ri.previousStock,
          -ri.quantity,
          newStock,
          orderNumber,
          `Sold ${ri.quantity} unit(s) of ${ri.selectedVariant || ri.productName} in order ${orderNumber}`,
          orderId
        );

        if (newStock <= 0) {
          createAdminNotification(db, {
            category: 'inventory',
            severity: 'danger',
            title: `Out of Stock: ${ri.productName} (${ri.selectedVariant})`,
            message: `${ri.productName} (${ri.selectedVariant}) reached 0 units after order ${orderNumber}.`,
            linkUrl: '/admin/inventory',
            targetRole: 'inventory_manager',
          });
        } else if (newStock <= ri.threshold) {
          createAdminNotification(db, {
            category: 'inventory',
            severity: 'warning',
            title: `Low Stock Alert: ${ri.productName}`,
            message: `Low Stock Alert: ${ri.productName} (${ri.selectedVariant}) has only ${newStock} unit(s) remaining.`,
            linkUrl: '/admin/inventory',
            targetRole: 'inventory_manager',
          });
        }
      }
    }

    // Clear customer's persistent shopping bag
    db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(userId);

    // Record customer & admin notifications
    createNotification(db, {
      userId,
      type: 'order',
      title: `Order ${orderNumber} Confirmed`,
      message: `Your order of ${resolvedItems.length} beauty item(s) totaling ${phpCurrencyFormatter.format(
        totalAmount
      )} has been confirmed. Tracking ref: ${trackingReference}.`,
      linkUrl: `/orders/${orderNumber}`,
    });
    createAdminNotification(db, {
      category: 'order',
      severity: 'info',
      title: `New Order ${orderNumber}`,
      message: `${shipping.fullName} placed an order totaling ${phpCurrencyFormatter.format(totalAmount)} (${payment.label}).`,
      linkUrl: `/admin/orders/${orderNumber}`,
      targetRole: 'order_manager',
    });

    db.exec('COMMIT');

    return getOrderByIdForUser(db, orderId, userId);
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function listOrdersByUser(db, userId) {
  const orders = db
    .prepare(`
      SELECT * FROM orders
      WHERE user_id = ?
      ORDER BY id DESC
    `)
    .all(userId);

  const getItems = db.prepare(
    'SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC'
  );

  return orders.map((order) => formatOrder(order, getItems.all(order.id)));
}

export function getOrderByIdForUser(db, orderId, userId) {
  const order = db
    .prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?')
    .get(orderId, userId);
  if (!order) return null;
  const items = db
    .prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC')
    .all(order.id);
  return formatOrder(order, items);
}

export function getOrderByNumberForUser(db, orderNumber, userId) {
  const order = db
    .prepare('SELECT * FROM orders WHERE order_number = ? AND user_id = ?')
    .get(orderNumber, userId);
  if (!order) return null;
  const items = db
    .prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC')
    .all(order.id);
  return formatOrder(order, items);
}

export function cancelOrderForUser(db, orderNumber, userId) {
  const order = db
    .prepare('SELECT * FROM orders WHERE order_number = ? AND user_id = ?')
    .get(orderNumber, userId);
  if (!order) {
    return { error: 'Order not found.', status: 404 };
  }
  if (!['Pending', 'Confirmed'].includes(order.fulfillment_status)) {
    return {
      error: 'Only Pending or Confirmed orders can be cancelled.',
      status: 400,
    };
  }

  const items = db
    .prepare('SELECT product_id, variant_id, quantity FROM order_items WHERE order_id = ?')
    .all(order.id);

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(
      "UPDATE orders SET status = 'Cancelled', fulfillment_status = 'Cancelled' WHERE id = ? AND user_id = ?"
    ).run(order.id, userId);

    const getCurProd = db.prepare('SELECT stock FROM products WHERE id = ?');
    const getCurVar = db.prepare('SELECT stock FROM product_variants WHERE id = ?');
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
    const insRestoreMov = db.prepare(`
      INSERT INTO stock_movements (
        product_id, variant_id, movement_type, previous_stock, quantity_delta, new_stock,
        reason, reference_number, notes, admin_name, order_id
      ) VALUES (?, ?, 'cancellation_restore', ?, ?, ?, 'Customer Order Cancelled', ?, ?, 'Order System', ?)
    `);
    for (const item of items) {
      let before = 0;
      if (item.variant_id) {
        before = getCurVar.get(item.variant_id)?.stock ?? 0;
        restoreVarStock.run(item.quantity, item.variant_id);
        syncProductAggregateStock(db, item.product_id);
      } else {
        before = getCurProd.get(item.product_id)?.stock ?? 0;
        restoreStock.run(item.quantity, item.quantity, item.product_id);
      }
      insRestoreMov.run(
        item.product_id,
        item.variant_id || null,
        before,
        item.quantity,
        before + item.quantity,
        orderNumber,
        `Restored stock from cancelled order ${orderNumber}`,
        order.id
      );
    }

    createNotification(db, {
      userId,
      type: 'order',
      title: `Order ${orderNumber} Cancelled`,
      message: `Order ${orderNumber} has been cancelled and item stock has been restored.`,
      linkUrl: `/orders/${orderNumber}`,
    });

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return { order: getOrderByIdForUser(db, order.id, userId) };
}

function buildTrackingTimeline(fulfillmentStatus) {
  const stages = [
    { key: 'Confirmed', label: 'Order Confirmed' },
    { key: 'Processing', label: 'Preparing at Atelier' },
    { key: 'Shipped', label: 'Handed to Courier' },
    { key: 'Out for Delivery', label: 'Out for Delivery' },
    { key: 'Delivered', label: 'Delivered' },
  ];

  if (fulfillmentStatus === 'Cancelled') {
    return [
      { key: 'Confirmed', label: 'Order Confirmed', completed: true, current: false },
      { key: 'Cancelled', label: 'Order Cancelled', completed: true, current: true },
    ];
  }

  const normalized = fulfillmentStatus === 'Pending' ? 'Confirmed' : fulfillmentStatus;
  const activeIdx = Math.max(
    0,
    stages.findIndex((s) => s.key === normalized)
  );

  return stages.map((stage, idx) => ({
    ...stage,
    completed: idx <= activeIdx,
    current: idx === activeIdx,
  }));
}

function formatOrder(order, items) {
  const fulfillmentStatus = order.fulfillment_status || order.status || 'Confirmed';
  return {
    id: order.id,
    orderNumber: order.order_number,
    status: order.status,
    fulfillmentStatus,
    paymentStatus: order.payment_status || 'Pending Payment',
    deliveryMethod: order.delivery_method || 'standard',
    paymentMethod: order.payment_method || 'cod',
    trackingReference: order.tracking_reference || '',
    estimatedDelivery: order.estimated_delivery || '3–5 business days',
    subtotal: order.subtotal,
    discountAmount: order.discount_amount || 0,
    shippingCost: order.shipping_cost,
    taxAmount: order.tax_amount,
    totalAmount: order.total_amount,
    paymentMode: order.payment_mode,
    timeline: buildTrackingTimeline(fulfillmentStatus),
    shipping: {
      fullName: order.shipping_name,
      email: order.shipping_email,
      contactPhone: order.contact_phone || '',
      address: order.shipping_address,
      barangay: order.shipping_barangay || '',
      city: order.shipping_city,
      province: order.shipping_province || '',
      postalCode: order.shipping_postal,
      country: order.shipping_country,
    },
    createdAt: order.created_at,
    items: items.map((i) => ({
      id: i.id,
      productId: i.product_id,
      variantId: i.variant_id || null,
      variantSku: i.variant_sku || '',
      productName: i.product_name,
      productImage: i.product_image,
      selectedVariant: i.selected_variant || '',
      shadeName: i.shade_name || i.selected_variant || '',
      unitPrice: Number(i.unit_price),
      quantity: i.quantity,
    })),
  };
}
