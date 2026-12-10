import { getPool } from '../config/db.js';
import {
  cancelOrderForUser,
  createOrder,
  getOrderByNumberForUser,
  listOrdersByUser,
} from '../models/orderModel.js';

export async function placeOrder(req, res) {
  const pool = getPool();
  const { items, shipping, deliveryMethod, paymentMethod } = req.validated;

  try {
    const order = await createOrder(pool, {
      userId: req.user.id,
      items,
      shipping,
      deliveryMethod,
      paymentMethod,
    });
    return res.status(201).json({
      message: 'Your Elaré order has been placed!',
      order,
    });
  } catch (err) {
    return res.status(400).json({
      error: err.message || 'Unable to place order.',
    });
  }
}

export async function getMyOrders(req, res) {
  const pool = getPool();
  const orders = await listOrdersByUser(pool, req.user.id);
  return res.json({ orders });
}

export async function getOrderDetails(req, res) {
  const pool = getPool();
  const order = await getOrderByNumberForUser(pool, req.params.orderNumber, req.user.id);
  if (!order) {
    return res.status(404).json({ error: 'Order not found.' });
  }
  return res.json({ order });
}

export async function cancelOrder(req, res) {
  const pool = getPool();
  try {
    const result = await cancelOrderForUser(pool, req.params.orderNumber, req.user.id);
    if (result.error) {
      return res.status(result.status || 400).json({ error: result.error });
    }
    return res.json({
      message: `Order ${req.params.orderNumber} has been cancelled.`,
      order: result.order,
    });
  } catch (err) {
    return res.status(400).json({ error: err.message || 'Unable to cancel order.' });
  }
}
