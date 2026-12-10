import crypto from 'node:crypto';
import { query, queryAll, queryOne, withTransaction } from '../config/db.js';
import { createNotification } from './userModel.js';
import { createAdminNotification } from './auditModel.js';
import {
  applyActivePromotions,
  fetchActivePromotions,
  resolveProductVariant,
  syncProductAggregateStock,
} from './productModel.js';
import { toIsoStringOrNull } from '../services/securityService.js';
import {
  calculateOrderTotals,
  centsToFixed,
  parseMoneyNumber,
  toCents,
} from '../utils/money.js';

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

export async function createOrder(
  db,
  { userId, items, shipping, deliveryMethod = 'standard', paymentMethod = 'cod' }
) {
  const delivery =
    DELIVERY_OPTIONS[deliveryMethod] || DELIVERY_OPTIONS.standard;
  const payment = PAYMENT_METHODS[paymentMethod] || PAYMENT_METHODS.cod;

  const orderId = await withTransaction(
    async (client) => {
      // Load active promotions once inside the same transaction
      const activePromos = await fetchActivePromotions(client);
      const resolvedItems = [];

      // Deterministic sort avoids lock-order deadlocks under concurrent orders
      const orderedInputs = [...items].sort(
        (a, b) => a.productId - b.productId || (a.variantId || 0) - (b.variantId || 0)
      );

      for (const item of orderedInputs) {
        const product = await queryOne(
          `SELECT id, name, sku, category_slug, price, stock, low_stock_threshold, status, image_url, shade_or_size
           FROM products
           WHERE id = $1
           FOR UPDATE`,
          [item.productId],
          client
        );

        if (!product || !['active', 'out_of_stock'].includes(product.status)) {
          throw new Error(`Product #${item.productId} is unavailable.`);
        }

        const hasVariants = await queryOne(
          'SELECT id FROM product_variants WHERE product_id = $1 AND is_active = TRUE LIMIT 1',
          [product.id],
          client
        );

        let resolvedVar = await resolveProductVariant(client, product.id, {
          variantId: item.variantId,
          selectedVariant: item.selectedVariant,
        });
        if (item.variantId && !resolvedVar) {
          throw new Error(`Selected variant for ${product.name} is no longer available.`);
        }
        if (!resolvedVar && hasVariants) {
          resolvedVar = await queryOne(
            'SELECT * FROM product_variants WHERE product_id = $1 AND is_active = TRUE ORDER BY sort_order ASC, id ASC LIMIT 1 FOR UPDATE',
            [product.id],
            client
          );
        } else if (resolvedVar) {
          resolvedVar = await queryOne(
            'SELECT * FROM product_variants WHERE id = $1 FOR UPDATE',
            [resolvedVar.id],
            client
          );
        }

        const activeStock = resolvedVar
          ? Number(resolvedVar.stock ?? 0)
          : Number(product.stock ?? 0);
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
            ? parseMoneyNumber(resolvedVar.price)
            : parseMoneyNumber(product.price);

        const [priced] = await applyActivePromotions(
          client,
          [
            {
              id: product.id,
              categorySlug: product.category_slug,
              price: baseUnitPrice,
              originalPrice: null,
              discountPercent: 0,
            },
          ],
          { preloadedPromotions: activePromos }
        );

        const unitPrice = priced.price;

        resolvedItems.push({
          productId: product.id,
          variantId: resolvedVar ? resolvedVar.id : null,
          variantSku: resolvedVar ? resolvedVar.sku || product.sku : product.sku,
          productName: product.name,
          productImage: (resolvedVar && resolvedVar.product_image_url) || product.image_url,
          selectedVariant: variantLabel,
          shadeName: resolvedVar ? resolvedVar.shade_name : variantLabel,
          baseUnitPrice,
          unitPrice,
          unitPriceFixed: centsToFixed(toCents(unitPrice)),
          quantity: item.quantity,
          previousStock: activeStock,
          threshold: resolvedVar
            ? resolvedVar.low_stock_threshold ?? 8
            : product.low_stock_threshold ?? 10,
        });
      }

      const totals = calculateOrderTotals(resolvedItems, delivery.cost, 8);
      const totalAmount = parseMoneyNumber(totals.totalFixed);

      const orderNumber = `ELR-${Date.now().toString(36).toUpperCase()}-${crypto
        .randomBytes(2)
        .toString('hex')
        .toUpperCase()}`;
      const trackingReference = `TRK-${crypto
        .randomBytes(4)
        .toString('hex')
        .toUpperCase()}`;

      const initialStatus = 'Confirmed';

      const orderRow = await queryOne(
        `INSERT INTO orders (
          order_number, user_id, status, fulfillment_status, payment_status,
          delivery_method, payment_method, tracking_reference, estimated_delivery,
          subtotal, discount_amount, shipping_cost, tax_amount, total_amount,
          shipping_name, shipping_email, contact_phone, shipping_address,
          shipping_barangay, shipping_city, shipping_province,
          shipping_postal, shipping_country, payment_mode
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24)
        RETURNING id`,
        [
          orderNumber,
          userId,
          initialStatus,
          initialStatus,
          payment.initialStatus,
          delivery.id,
          payment.id,
          trackingReference,
          delivery.estimatedDays,
          totals.subtotalFixed,
          totals.discountFixed,
          totals.shippingFixed,
          totals.taxFixed,
          totals.totalFixed,
          shipping.fullName,
          shipping.email,
          shipping.contactPhone || '',
          shipping.address,
          shipping.barangay || '',
          shipping.city,
          shipping.province || '',
          shipping.postalCode,
          shipping.country,
          payment.id === 'sandbox_card' ? 'sandbox_demo' : payment.id,
        ],
        client
      );

      const createdOrderId = orderRow.id;

      for (const ri of resolvedItems) {
        await query(
          `INSERT INTO order_items (
            order_id, product_id, variant_id, variant_sku,
            product_name, product_image, selected_variant, shade_name, unit_price, quantity
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [
            createdOrderId,
            ri.productId,
            ri.variantId,
            ri.variantSku || '',
            ri.productName,
            ri.productImage,
            ri.selectedVariant,
            ri.shadeName || '',
            ri.unitPriceFixed,
            ri.quantity,
          ],
          client
        );

        const alreadyDeducted = await queryOne(
          `SELECT id FROM stock_movements
           WHERE order_id = $1 AND product_id = $2 AND COALESCE(variant_id, 0) = $3 AND movement_type = 'sale_deduction'`,
          [createdOrderId, ri.productId, ri.variantId || 0],
          client
        );

        if (!alreadyDeducted) {
          if (ri.variantId) {
            const vUpdate = await query(
              `UPDATE product_variants
               SET stock = stock - $1,
                   updated_at = NOW()
               WHERE id = $2 AND stock >= $1`,
              [ri.quantity, ri.variantId],
              client
            );
            if (vUpdate.rowCount !== 1) {
              throw new Error(
                `Insufficient stock remaining for ${ri.productName} (${ri.selectedVariant}).`
              );
            }
            await syncProductAggregateStock(client, ri.productId);
          } else {
            const pUpdate = await query(
              `UPDATE products
               SET stock = stock - $1,
                   status = CASE WHEN stock - $1 <= 0 THEN 'out_of_stock' ELSE status END,
                   updated_at = NOW()
               WHERE id = $2 AND stock >= $1`,
              [ri.quantity, ri.productId],
              client
            );
            if (pUpdate.rowCount !== 1) {
              throw new Error(`Insufficient stock remaining for ${ri.productName}.`);
            }
          }

          const newStock = ri.previousStock - ri.quantity;
          await query(
            `INSERT INTO stock_movements (
              product_id, variant_id, movement_type, previous_stock, quantity_delta, new_stock,
              reason, reference_number, notes, admin_name, order_id
            ) VALUES ($1, $2, 'sale_deduction', $3, $4, $5, 'Customer Order Placed', $6, $7, 'Checkout System', $8)`,
            [
              ri.productId,
              ri.variantId,
              ri.previousStock,
              -ri.quantity,
              newStock,
              orderNumber,
              `Sold ${ri.quantity} unit(s) of ${ri.selectedVariant || ri.productName} in order ${orderNumber}`,
              createdOrderId,
            ],
            client
          );

          if (newStock <= 0) {
            await createAdminNotification(client, {
              category: 'inventory',
              severity: 'danger',
              title: `Out of Stock: ${ri.productName} (${ri.selectedVariant})`,
              message: `${ri.productName} (${ri.selectedVariant}) reached 0 units after order ${orderNumber}.`,
              linkUrl: '/admin/inventory',
              targetRole: 'inventory_manager',
            });
          } else if (newStock <= ri.threshold) {
            await createAdminNotification(client, {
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

      await query('DELETE FROM cart_items WHERE user_id = $1', [userId], client);

      await createNotification(client, {
        userId,
        type: 'order',
        title: `Order ${orderNumber} Confirmed`,
        message: `Your order of ${resolvedItems.length} beauty item(s) totaling ${phpCurrencyFormatter.format(
          totalAmount
        )} has been confirmed. Tracking ref: ${trackingReference}.`,
        linkUrl: `/orders/${orderNumber}`,
      });
      await createAdminNotification(client, {
        category: 'order',
        severity: 'info',
        title: `New Order ${orderNumber}`,
        message: `${shipping.fullName} placed an order totaling ${phpCurrencyFormatter.format(
          totalAmount
        )} (${payment.label}).`,
        linkUrl: `/admin/orders/${orderNumber}`,
        targetRole: 'order_manager',
      });

      return createdOrderId;
    },
    { executor: db }
  );

  return getOrderByIdForUser(db, orderId, userId);
}

export async function listOrdersByUser(db, userId) {
  const orders = await queryAll(
    'SELECT * FROM orders WHERE user_id = $1 ORDER BY id DESC',
    [userId],
    db
  );
  if (orders.length === 0) return [];

  const orderIds = orders.map((o) => Number(o.id));
  const allItems = await queryAll(
    'SELECT * FROM order_items WHERE order_id = ANY($1::int[]) ORDER BY id ASC',
    [orderIds],
    db
  );
  const itemsByOrder = new Map();
  for (const item of allItems) {
    if (!itemsByOrder.has(item.order_id)) itemsByOrder.set(item.order_id, []);
    itemsByOrder.get(item.order_id).push(item);
  }

  return orders.map((order) => formatOrder(order, itemsByOrder.get(order.id) || []));
}

export async function getOrderByIdForUser(db, orderId, userId) {
  const order = await queryOne(
    'SELECT * FROM orders WHERE id = $1 AND user_id = $2',
    [orderId, userId],
    db
  );
  if (!order) return null;
  const items = await queryAll(
    'SELECT * FROM order_items WHERE order_id = $1 ORDER BY id ASC',
    [order.id],
    db
  );
  return formatOrder(order, items);
}

export async function getOrderByNumberForUser(db, orderNumber, userId) {
  const order = await queryOne(
    'SELECT * FROM orders WHERE order_number = $1 AND user_id = $2',
    [orderNumber, userId],
    db
  );
  if (!order) return null;
  const items = await queryAll(
    'SELECT * FROM order_items WHERE order_id = $1 ORDER BY id ASC',
    [order.id],
    db
  );
  return formatOrder(order, items);
}

export async function cancelOrderForUser(db, orderNumber, userId) {
  const outcome = await withTransaction(
    async (client) => {
      const order = await queryOne(
        'SELECT * FROM orders WHERE order_number = $1 AND user_id = $2 FOR UPDATE',
        [orderNumber, userId],
        client
      );
      if (!order) {
        return { error: 'Order not found.', status: 404 };
      }
      if (!['Pending', 'Confirmed'].includes(order.fulfillment_status)) {
        return {
          error: 'Only Pending or Confirmed orders can be cancelled.',
          status: 400,
        };
      }

      const items = await queryAll(
        'SELECT product_id, variant_id, quantity FROM order_items WHERE order_id = $1 ORDER BY id ASC',
        [order.id],
        client
      );

      await query(
        "UPDATE orders SET status = 'Cancelled', fulfillment_status = 'Cancelled', updated_at = NOW() WHERE id = $1 AND user_id = $2",
        [order.id, userId],
        client
      );

      for (const item of items) {
        const alreadyRestored = await queryOne(
          `SELECT id FROM stock_movements
           WHERE order_id = $1 AND product_id = $2 AND COALESCE(variant_id, 0) = $3 AND movement_type = 'cancellation_restore'`,
          [order.id, item.product_id, item.variant_id || 0],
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
            reason, reference_number, notes, admin_name, order_id
          ) VALUES ($1, $2, 'cancellation_restore', $3, $4, $5, 'Customer Order Cancelled', $6, $7, 'Order System', $8)`,
          [
            item.product_id,
            item.variant_id || null,
            before,
            item.quantity,
            before + item.quantity,
            orderNumber,
            `Restored stock from cancelled order ${orderNumber}`,
            order.id,
          ],
          client
        );
      }

      await createNotification(client, {
        userId,
        type: 'order',
        title: `Order ${orderNumber} Cancelled`,
        message: `Order ${orderNumber} has been cancelled and item stock has been restored.`,
        linkUrl: `/orders/${orderNumber}`,
      });

      return { orderId: order.id };
    },
    { executor: db }
  );

  if (outcome.error) return outcome;
  return { order: await getOrderByIdForUser(db, outcome.orderId, userId) };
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
    subtotal: parseMoneyNumber(order.subtotal),
    discountAmount: parseMoneyNumber(order.discount_amount || 0),
    shippingCost: parseMoneyNumber(order.shipping_cost),
    taxAmount: parseMoneyNumber(order.tax_amount),
    totalAmount: parseMoneyNumber(order.total_amount),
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
    createdAt: toIsoStringOrNull(order.created_at),
    items: items.map((i) => ({
      id: i.id,
      productId: i.product_id,
      variantId: i.variant_id || null,
      variantSku: i.variant_sku || '',
      productName: i.product_name,
      productImage: i.product_image,
      selectedVariant: i.selected_variant || '',
      shadeName: i.shade_name || i.selected_variant || '',
      unitPrice: parseMoneyNumber(i.unit_price),
      quantity: Number(i.quantity),
    })),
  };
}
