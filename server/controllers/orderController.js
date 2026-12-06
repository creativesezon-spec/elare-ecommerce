import { getDb } from '../config/db.js';
import {
  cancelOrderForUser,
  createOrder,
  getOrderByNumberForUser,
  listOrdersByUser,
} from '../models/orderModel.js';

export function placeOrder(req, res) {
  const db = getDb();
  const { items, shipping, deliveryMethod, paymentMethod } = req.validated;

  try {
    const order = createOrder(db, {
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

export function getMyOrders(req, res) {
  const db = getDb();
  const orders = listOrdersByUser(db, req.user.id);
  return res.json({ orders });
}

export function getOrderDetails(req, res) {
  const db = getDb();
  const order = getOrderByNumberForUser(db, req.params.orderNumber, req.user.id);
  if (!order) {
    return res.status(404).json({ error: 'Order not found.' });
  }
  return res.json({ order });
}

export function cancelOrder(req, res) {
  const db = getDb();
  try {
    const result = cancelOrderForUser(db, req.params.orderNumber, req.user.id);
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
