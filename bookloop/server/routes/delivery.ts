import { Router } from 'express';
import type Database from 'better-sqlite3';
import QRCode from 'qrcode';
import { createNotification, PLATFORM_COMMISSION_RATE } from '../db.ts';
import type { AuthedRequest } from '../middleware.ts';
import { requireRole } from '../middleware.ts';
import { sanitizeText } from '../security.ts';

const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  Assigned: ['Accepted', 'Assignment Rejected'],
  Accepted: ['Pickup Completed', 'Pickup Failed'],
  'Pickup Completed': ['Out for Delivery', 'Pickup Failed'],
  'Out for Delivery': ['Delivery Failed', 'Delivery Rescheduled'],
  'Delivery Rescheduled': ['Out for Delivery', 'Delivery Failed', 'Return to Seller'],
  'Delivery Failed': ['Delivery Rescheduled', 'Return to Seller'],
  'Pickup Failed': ['Accepted', 'Return to Seller'],
};

export function createDeliveryRouter(db: Database.Database): Router {
  const router = Router();
  router.use(requireRole('delivery'));

  router.get('/orders', (req: AuthedRequest, res) => {
    const dpId = req.user!.id;
    const deliveries = db
      .prepare(
        `SELECT d.*, o.order_number, o.buyer_id, o.recipient_name, o.mobile AS buyer_phone,
                o.delivery_address, o.city, o.district, o.state, o.pincode, o.pickup_instructions,
                o.subtotal_amount, o.delivery_charge, o.total_amount, o.payment_method,
                o.payment_status, o.order_status, o.created_at AS order_created_at,
                p.transaction_ref, p.collected_at, p.verified_at
         FROM deliveries d
         JOIN orders o ON o.id = d.order_id
         LEFT JOIN payments p ON p.order_id = o.id
         WHERE d.delivery_person_id = ?
         ORDER BY d.updated_at DESC, d.id DESC`
      )
      .all(dpId) as Array<any>;

    const itemsStmt = db.prepare(
      `SELECT oi.id, oi.book_id, oi.book_title, oi.unit_price, oi.seller_id,
              u.full_name AS seller_name, u.phone AS seller_phone,
              sp.pickup_address AS seller_pickup_address, sp.city AS seller_city,
              sp.district AS seller_district, sp.state AS seller_state, sp.pincode AS seller_pincode,
              (SELECT image_url FROM book_images bi WHERE bi.book_id = oi.book_id ORDER BY bi.is_primary DESC, bi.sort_order ASC LIMIT 1) AS primary_image
       FROM order_items oi
       JOIN users u ON u.id = oi.seller_id
       LEFT JOIN seller_profiles sp ON sp.user_id = oi.seller_id
       WHERE oi.order_id = ?`
    );

    const historyStmt = db.prepare(
      `SELECT status, note, created_at FROM delivery_status_history WHERE delivery_id = ? ORDER BY id ASC`
    );

    res.json({
      deliveries: deliveries.map((d) => ({
        ...d,
        items: itemsStmt.all(d.order_id),
        history: historyStmt.all(d.id),
      })),
    });
  });

  router.post('/orders/:orderId/status', (req: AuthedRequest, res) => {
    const orderId = Number(req.params.orderId);
    const nextStatus = sanitizeText(req.body?.status, 40);
    const note = sanitizeText(req.body?.note, 300);

    const delivery = db
      .prepare(
        `SELECT d.*, o.buyer_id, o.order_number, o.order_status
         FROM deliveries d
         JOIN orders o ON o.id = d.order_id
         WHERE d.order_id = ? AND d.delivery_person_id = ?`
      )
      .get(orderId, req.user!.id) as any;

    if (!delivery) {
      return res.status(404).json({ error: 'Delivery assignment not found for your account.' });
    }
    if (delivery.order_status === 'Cancelled') {
      return res.status(409).json({ error: 'This order has already been cancelled.' });
    }

    const allowed = ALLOWED_TRANSITIONS[delivery.delivery_status] || [];
    if (!allowed.includes(nextStatus)) {
      return res.status(400).json({
        error: `Cannot transition delivery from "${delivery.delivery_status}" to "${nextStatus}".`,
      });
    }

    if (
      ['Assignment Rejected', 'Pickup Failed', 'Delivery Failed', 'Return to Seller'].includes(
        nextStatus
      ) &&
      !note
    ) {
      return res.status(400).json({ error: 'Please provide a reason/note for this delivery status.' });
    }

    db.transaction(() => {
      const assignedPersonId =
        nextStatus === 'Assignment Rejected' ? null : delivery.delivery_person_id;
      const pickedUpAtSql =
        nextStatus === 'Pickup Completed' ? ", picked_up_at = datetime('now')" : '';

      db.prepare(
        `UPDATE deliveries
         SET delivery_status = ?, delivery_person_id = ?, failure_reason = ?, updated_at = datetime('now') ${pickedUpAtSql}
         WHERE id = ?`
      ).run(
        nextStatus,
        assignedPersonId,
        ['Pickup Failed', 'Delivery Failed', 'Assignment Rejected'].includes(nextStatus) ? note : '',
        delivery.id
      );

      db.prepare(
        `INSERT INTO delivery_status_history (delivery_id, status, note, changed_by)
         VALUES (?, ?, ?, ?)`
      ).run(delivery.id, nextStatus, note || `Updated to ${nextStatus}`, req.user!.id);

      let nextOrderStatus = delivery.order_status;
      if (nextStatus === 'Out for Delivery') nextOrderStatus = 'Out for Delivery';
      else if (nextStatus === 'Delivery Failed' || nextStatus === 'Return to Seller') {
        nextOrderStatus = 'Delivery Failed';
      } else if (nextStatus === 'Assignment Rejected') {
        nextOrderStatus = 'Confirmed';
      }

      if (nextOrderStatus !== delivery.order_status) {
        db.prepare(
          `UPDATE orders SET order_status = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(nextOrderStatus, orderId);
      }

      db.prepare(
        `INSERT INTO order_status_history (order_id, status, note, changed_by)
         VALUES (?, ?, ?, ?)`
      ).run(orderId, nextOrderStatus, `Delivery update: ${nextStatus}${note ? ` — ${note}` : ''}`, req.user!.id);

      if (nextStatus === 'Return to Seller') {
        db.prepare(
          `UPDATE books SET availability_status = 'available', updated_at = datetime('now')
           WHERE id IN (SELECT book_id FROM order_items WHERE order_id = ?) AND availability_status = 'reserved'`
        ).run(orderId);
      }

      // Notify buyer, sellers, and admins on key milestones
      if (['Pickup Completed', 'Out for Delivery', 'Delivery Failed', 'Delivery Rescheduled'].includes(nextStatus)) {
        createNotification(db, {
          userId: delivery.buyer_id,
          title: `Order ${delivery.order_number}: ${nextStatus}`,
          message: note || `Your ReBook delivery is now ${nextStatus}.`,
          type: 'delivery_update',
          relatedOrderId: orderId,
        });
      }

      const sellers = db
        .prepare('SELECT DISTINCT seller_id FROM order_items WHERE order_id = ?')
        .all(orderId) as Array<{ seller_id: number }>;
      for (const s of sellers) {
        if (['Pickup Completed', 'Return to Seller', 'Pickup Failed'].includes(nextStatus)) {
          createNotification(db, {
            userId: s.seller_id,
            title: `Order ${delivery.order_number}: ${nextStatus}`,
            message: note || `Courier updated status to ${nextStatus}.`,
            type: 'delivery_update',
            relatedOrderId: orderId,
          });
        }
      }

      if (['Assignment Rejected', 'Pickup Failed', 'Delivery Failed'].includes(nextStatus)) {
        const admins = db.prepare("SELECT id FROM users WHERE role = 'admin' AND is_active = 1").all() as Array<{ id: number }>;
        for (const admin of admins) {
          createNotification(db, {
            userId: admin.id,
            title: `Delivery Alert: ${delivery.order_number}`,
            message: `Courier reported "${nextStatus}": ${note}`,
            type: 'delivery_alert',
            relatedOrderId: orderId,
          });
        }
      }
    })();

    res.json({ ok: true, message: `Delivery status updated to ${nextStatus}.` });
  });

  // Generate authorized ReBook UPI QR Code for delivery-time payment
  router.get('/orders/:orderId/upi-qr', async (req: AuthedRequest, res) => {
    const orderId = Number(req.params.orderId);
    const delivery = db
      .prepare(
        `SELECT d.id, o.order_number, o.total_amount, o.payment_method
         FROM deliveries d
         JOIN orders o ON o.id = d.order_id
         WHERE d.order_id = ? AND d.delivery_person_id = ?`
      )
      .get(orderId, req.user!.id) as
      | { id: number; order_number: string; total_amount: number; payment_method: string }
      | undefined;

    if (!delivery) {
      return res.status(404).json({ error: 'Assigned delivery order not found.' });
    }

    const upiId = (process.env.BOOKLOOP_UPI_ID || 'bookloop.merchant@okaxis').trim();
    const upiName = (process.env.BOOKLOOP_UPI_NAME || 'ReBook Books').trim();
    const amount = Number(delivery.total_amount).toFixed(2);
    const upiUri = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(
      upiName
    )}&am=${encodeURIComponent(amount)}&cu=INR&tn=${encodeURIComponent(
      `ReBook ${delivery.order_number}`
    )}`;

    const qrDataUrl = await QRCode.toDataURL(upiUri, {
      width: 280,
      margin: 2,
      color: { dark: '#0F172A', light: '#FFFFFF' },
    });

    res.json({
      qrDataUrl,
      upiId,
      upiName,
      amount: Number(delivery.total_amount),
      orderNumber: delivery.order_number,
    });
  });

  // Collect payment at delivery (Cash OR Verified GPay/UPI) and complete delivery atomically
  router.post('/orders/:orderId/collect-and-deliver', (req: AuthedRequest, res) => {
    const orderId = Number(req.params.orderId);
    const actualMethod = sanitizeText(req.body?.paymentMethod, 30);
    const transactionRef = sanitizeText(req.body?.transactionRef, 80);
    const upiVerified = Boolean(req.body?.upiVerified);
    const notes = sanitizeText(req.body?.notes, 250);

    if (actualMethod !== 'cod' && actualMethod !== 'upi_on_delivery') {
      return res.status(400).json({ error: 'Payment method must be Cash (cod) or GPay/UPI (upi_on_delivery).' });
    }
    if (actualMethod === 'upi_on_delivery') {
      if (!transactionRef || transactionRef.length < 6) {
        return res.status(400).json({
          error: 'Enter the verified UPI Transaction Reference / UTR number (minimum 6 characters).',
        });
      }
      if (!upiVerified) {
        return res.status(400).json({
          error: 'Confirm that payment has been verified in the authorized ReBook receiving account before marking delivered.',
        });
      }
    }

    const delivery = db
      .prepare(
        `SELECT d.*, o.buyer_id, o.order_number, o.total_amount, o.order_status
         FROM deliveries d
         JOIN orders o ON o.id = d.order_id
         WHERE d.order_id = ? AND d.delivery_person_id = ?`
      )
      .get(orderId, req.user!.id) as any;

    if (!delivery) {
      return res.status(404).json({ error: 'Assigned delivery order not found.' });
    }
    if (!['Out for Delivery', 'Delivery Rescheduled'].includes(delivery.delivery_status)) {
      return res.status(409).json({
        error: 'Order must be Out for Delivery before completing payment collection and handoff.',
      });
    }

    db.transaction(() => {
      const paymentStatus = actualMethod === 'upi_on_delivery' ? 'Verified' : 'Collected';

      db.prepare(
        `UPDATE payments
         SET delivery_person_id = ?, payment_method = ?, payment_status = ?,
             transaction_ref = ?, collected_at = datetime('now'),
             verified_at = CASE WHEN ? = 'Verified' THEN datetime('now') ELSE NULL END,
             verified_by = CASE WHEN ? = 'Verified' THEN ? ELSE NULL END,
             notes = ?
         WHERE order_id = ?`
      ).run(
        req.user!.id,
        actualMethod,
        paymentStatus,
        transactionRef,
        paymentStatus,
        paymentStatus,
        req.user!.id,
        notes,
        orderId
      );

      db.prepare(
        `UPDATE deliveries
         SET delivery_status = 'Delivered', delivered_at = datetime('now'), updated_at = datetime('now')
         WHERE id = ?`
      ).run(delivery.id);

      db.prepare(
        `INSERT INTO delivery_status_history (delivery_id, status, note, changed_by)
         VALUES (?, 'Delivered', ?, ?)`
      ).run(
        delivery.id,
        `Delivered & paid ₹${delivery.total_amount} via ${
          actualMethod === 'cod' ? 'Cash on Delivery' : `GPay/UPI (Ref: ${transactionRef})`
        }`,
        req.user!.id
      );

      db.prepare(
        `UPDATE orders
         SET order_status = 'Completed', payment_method = ?, payment_status = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(actualMethod, paymentStatus, orderId);

      db.prepare(
        `INSERT INTO order_status_history (order_id, status, note, changed_by)
         VALUES (?, 'Completed', ?, ?)`
      ).run(orderId, `Delivered and payment ${paymentStatus.toLowerCase()}`, req.user!.id);

      db.prepare("UPDATE order_items SET item_status = 'Delivered' WHERE order_id = ?").run(orderId);
      db.prepare(
        `UPDATE books SET availability_status = 'sold', updated_at = datetime('now')
         WHERE id IN (SELECT book_id FROM order_items WHERE order_id = ?)`
      ).run(orderId);

      // Create seller_settlements (Pending Settlement until Admin reconciles & pays seller)
      const orderItems = db
        .prepare('SELECT id, seller_id, unit_price, book_title FROM order_items WHERE order_id = ?')
        .all(orderId) as Array<{ id: number; seller_id: number; unit_price: number; book_title: string }>;

      const insertSettlement = db.prepare(
        `INSERT OR IGNORE INTO seller_settlements (
           order_id, order_item_id, seller_id, gross_amount, commission_rate,
           commission_amount, net_payable, settlement_status
         ) VALUES (?, ?, ?, ?, ?, ?, ?, 'Pending Settlement')`
      );

      for (const item of orderItems) {
        const gross = Number(item.unit_price);
        const commission = Math.round(gross * PLATFORM_COMMISSION_RATE * 100) / 100;
        const net = Math.round((gross - commission) * 100) / 100;
        insertSettlement.run(
          orderId,
          item.id,
          item.seller_id,
          gross,
          PLATFORM_COMMISSION_RATE,
          commission,
          net
        );

        createNotification(db, {
          userId: item.seller_id,
          title: `Book Delivered: "${item.book_title}"`,
          message: `Order ${delivery.order_number} was delivered and paid. Net payout ₹${net} is queued in Pending Settlements.`,
          type: 'settlement_pending',
          relatedOrderId: orderId,
        });
      }

      createNotification(db, {
        userId: delivery.buyer_id,
        title: `Order ${delivery.order_number} Delivered!`,
        message: `Thank you for giving books another story! You can now rate the book and seller in My Orders.`,
        type: 'order_completed',
        relatedOrderId: orderId,
      });
    })();

    res.json({ ok: true, message: 'Delivery confirmed and payment recorded successfully.' });
  });

  router.get('/payments', (req: AuthedRequest, res) => {
    const payments = db
      .prepare(
        `SELECT p.*, o.order_number, o.recipient_name
         FROM payments p
         JOIN orders o ON o.id = p.order_id
         WHERE p.delivery_person_id = ?
         ORDER BY p.collected_at DESC, p.id DESC`
      )
      .all(req.user!.id);
    res.json({ payments });
  });

  return router;
}
