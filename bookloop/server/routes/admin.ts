import { Router } from 'express';
import type Database from 'better-sqlite3';
import { createNotification } from '../db.ts';
import type { AuthedRequest } from '../middleware.ts';
import { requireRole } from '../middleware.ts';
import {
  hashPassword,
  isValidEmail,
  isValidPhone,
  isValidUsername,
  sanitizeText,
  validatePasswordStrength,
} from '../security.ts';

export function createAdminRouter(db: Database.Database): Router {
  const router = Router();
  router.use(requireRole('admin'));

  function logAudit(adminId: number, action: string, targetType: string, targetId: string, details: string) {
    db.prepare(
      `INSERT INTO admin_audit_logs (admin_id, action, target_type, target_id, details)
       VALUES (?, ?, ?, ?, ?)`
    ).run(adminId, action, targetType, targetId, details);
  }

  router.get('/analytics', (_req, res) => {
    const userStats = db
      .prepare(
        `SELECT
           COUNT(*) AS total_users,
           SUM(CASE WHEN role = 'buyer' THEN 1 ELSE 0 END) AS total_buyers,
           SUM(CASE WHEN role = 'seller' THEN 1 ELSE 0 END) AS total_sellers,
           SUM(CASE WHEN role = 'delivery' AND approval_status = 'approved' THEN 1 ELSE 0 END) AS total_delivery,
           SUM(CASE WHEN role = 'delivery' AND approval_status = 'pending_approval' THEN 1 ELSE 0 END) AS pending_delivery_approvals
         FROM users`
      )
      .get();

    const bookStats = db
      .prepare(
        `SELECT
           COUNT(*) AS total_books,
           SUM(CASE WHEN approval_status = 'pending' THEN 1 ELSE 0 END) AS pending_books,
           SUM(CASE WHEN approval_status = 'approved' THEN 1 ELSE 0 END) AS approved_books,
           SUM(CASE WHEN approval_status = 'rejected' THEN 1 ELSE 0 END) AS rejected_books,
           SUM(CASE WHEN availability_status = 'sold' THEN 1 ELSE 0 END) AS sold_books
         FROM books`
      )
      .get();

    const orderStats = db
      .prepare(
        `SELECT
           COUNT(*) AS total_orders,
           SUM(CASE WHEN order_status = 'Completed' THEN 1 ELSE 0 END) AS completed_orders,
           SUM(CASE WHEN order_status = 'Cancelled' THEN 1 ELSE 0 END) AS cancelled_orders,
           SUM(CASE WHEN order_status NOT IN ('Completed', 'Cancelled') THEN 1 ELSE 0 END) AS active_orders
         FROM orders`
      )
      .get();

    const paymentStats = db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN payment_status IN ('Collected', 'Verified') THEN total_amount ELSE 0 END), 0) AS total_collected,
           COALESCE(SUM(CASE WHEN payment_method = 'cod' AND payment_status IN ('Collected', 'Verified') THEN total_amount ELSE 0 END), 0) AS cod_collected,
           COALESCE(SUM(CASE WHEN payment_method = 'upi_on_delivery' AND payment_status IN ('Collected', 'Verified') THEN total_amount ELSE 0 END), 0) AS upi_collected,
           COALESCE(SUM(CASE WHEN payment_status = 'Pending Collection' THEN total_amount ELSE 0 END), 0) AS pending_collection
         FROM payments`
      )
      .get();

    const settlementStats = db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN settlement_status = 'Pending Settlement' THEN net_payable ELSE 0 END), 0) AS pending_settlements,
           COALESCE(SUM(CASE WHEN settlement_status = 'Settled' THEN net_payable ELSE 0 END), 0) AS completed_settlements
         FROM seller_settlements`
      )
      .get();

    res.json({
      users: userStats,
      books: bookStats,
      orders: orderStats,
      payments: paymentStats,
      settlements: settlementStats,
    });
  });

  // Book Approvals
  router.get('/books', (req, res) => {
    const status = sanitizeText(req.query.status, 20) || 'all';
    const where =
      status !== 'all' && ['pending', 'approved', 'rejected'].includes(status)
        ? 'WHERE b.approval_status = ?'
        : '';
    const params = where ? [status] : [];

    const books = db
      .prepare(
        `SELECT b.*, c.name AS category_name, u.full_name AS seller_name, u.email AS seller_email,
                u.phone AS seller_phone, rev.full_name AS reviewed_by_name
         FROM books b
         JOIN categories c ON c.id = b.category_id
         JOIN users u ON u.id = b.seller_id
         LEFT JOIN users rev ON rev.id = b.reviewed_by
         ${where}
         ORDER BY CASE WHEN b.approval_status = 'pending' THEN 0 ELSE 1 END, b.created_at DESC`
      )
      .all(...params) as Array<any>;

    const imgStmt = db.prepare(
      'SELECT id, image_url, is_primary FROM book_images WHERE book_id = ? ORDER BY is_primary DESC, sort_order ASC'
    );
    res.json({
      books: books.map((b) => ({ ...b, images: imgStmt.all(b.id) })),
    });
  });

  router.post('/books/:id/review', (req: AuthedRequest, res) => {
    const bookId = Number(req.params.id);
    const decision = sanitizeText(req.body?.decision, 20);
    const reason = sanitizeText(req.body?.reason, 300);

    if (decision !== 'approve' && decision !== 'reject') {
      return res.status(400).json({ error: 'Decision must be approve or reject.' });
    }
    if (decision === 'reject' && !reason) {
      return res.status(400).json({ error: 'Please provide a rejection reason for the seller.' });
    }

    const book = db.prepare('SELECT id, seller_id, title FROM books WHERE id = ?').get(bookId) as
      | { id: number; seller_id: number; title: string }
      | undefined;
    if (!book) return res.status(404).json({ error: 'Book not found.' });

    const nextStatus = decision === 'approve' ? 'approved' : 'rejected';
    db.transaction(() => {
      db.prepare(
        `UPDATE books
         SET approval_status = ?, rejection_reason = ?, reviewed_by = ?, reviewed_at = datetime('now'), updated_at = datetime('now')
         WHERE id = ?`
      ).run(nextStatus, decision === 'reject' ? reason : '', req.user!.id, bookId);

      logAudit(
        req.user!.id,
        decision === 'approve' ? 'APPROVE_BOOK' : 'REJECT_BOOK',
        'book',
        String(bookId),
        decision === 'approve' ? `Approved "${book.title}"` : `Rejected "${book.title}": ${reason}`
      );

      createNotification(db, {
        userId: book.seller_id,
        title:
          decision === 'approve'
            ? `Book Approved: "${book.title}"`
            : `Book Needs Changes: "${book.title}"`,
        message:
          decision === 'approve'
            ? 'Your listing is now live on the ReBook marketplace.'
            : `Listing rejected: ${reason}. You can edit and resubmit anytime.`,
        type: decision === 'approve' ? 'book_approved' : 'book_rejected',
        relatedBookId: bookId,
      });
    })();

    res.json({ ok: true, message: `Book ${nextStatus} successfully.` });
  });

  // User Management + Delivery Partner Approvals
  router.get('/users', (_req, res) => {
    const users = db
      .prepare(
        `SELECT u.id, u.username, u.email, u.full_name, u.phone, u.role,
                u.approval_status, u.is_active, u.is_demo, u.created_at,
                dp.vehicle_type, dp.license_number, dp.service_area, dp.is_available, dp.approval_note
         FROM users u
         LEFT JOIN delivery_persons dp ON dp.user_id = u.id
         ORDER BY CASE WHEN u.approval_status = 'pending_approval' THEN 0 ELSE 1 END, u.created_at DESC`
      )
      .all();
    res.json({ users });
  });

  router.post('/users/delivery', (req: AuthedRequest, res) => {
    const username = sanitizeText(req.body?.username, 32).toLowerCase();
    const email = sanitizeText(req.body?.email, 160).toLowerCase();
    const fullName = sanitizeText(req.body?.fullName, 100);
    const phone = sanitizeText(req.body?.phone, 20);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const vehicleType = sanitizeText(req.body?.vehicleType, 60) || 'Two-Wheeler';
    const licenseNumber = sanitizeText(req.body?.licenseNumber, 60);
    const serviceArea = sanitizeText(req.body?.serviceArea, 120);

    if (!isValidUsername(username)) return res.status(400).json({ error: 'Invalid username format.' });
    if (!isValidEmail(email)) return res.status(400).json({ error: 'Invalid email address.' });
    if (!fullName || !isValidPhone(phone)) return res.status(400).json({ error: 'Full name and valid phone are required.' });
    if (!licenseNumber || !serviceArea) return res.status(400).json({ error: 'License number and service area are required.' });
    const pwdErr = validatePasswordStrength(password);
    if (pwdErr) return res.status(400).json({ error: pwdErr });

    const dup = db.prepare('SELECT id FROM users WHERE username = ? OR email = ?').get(username, email);
    if (dup) return res.status(409).json({ error: 'Username or email already exists.' });

    const userId = db.transaction(() => {
      const r = db
        .prepare(
          `INSERT INTO users (username, email, password_hash, full_name, phone, role, approval_status, is_active)
           VALUES (?, ?, ?, ?, ?, 'delivery', 'approved', 1)`
        )
        .run(username, email, hashPassword(password), fullName, phone);
      const id = Number(r.lastInsertRowid);
      db.prepare(
        `INSERT INTO delivery_persons (user_id, vehicle_type, license_number, service_area, is_available, approval_note, approved_by, approved_at)
         VALUES (?, ?, ?, ?, 1, 'Created by Administrator', ?, datetime('now'))`
      ).run(id, vehicleType, licenseNumber, serviceArea, req.user!.id);

      logAudit(req.user!.id, 'CREATE_DELIVERY_PERSON', 'user', String(id), `Created courier ${fullName}`);
      return id;
    })();

    res.status(201).json({ id: userId, message: 'Delivery partner account created and activated.' });
  });

  router.post('/users/:id/delivery-approval', (req: AuthedRequest, res) => {
    const targetId = Number(req.params.id);
    const decision = sanitizeText(req.body?.decision, 20);
    const note = sanitizeText(req.body?.note, 250);

    if (decision !== 'approve' && decision !== 'reject') {
      return res.status(400).json({ error: 'Decision must be approve or reject.' });
    }

    const user = db
      .prepare("SELECT id, full_name, role, approval_status FROM users WHERE id = ? AND role = 'delivery'")
      .get(targetId) as { id: number; full_name: string; role: string; approval_status: string } | undefined;
    if (!user) return res.status(404).json({ error: 'Delivery partner account not found.' });

    const nextApproval = decision === 'approve' ? 'approved' : 'rejected';
    db.transaction(() => {
      db.prepare('UPDATE users SET approval_status = ? WHERE id = ?').run(nextApproval, targetId);
      db.prepare(
        `UPDATE delivery_persons
         SET is_available = ?, approval_note = ?, approved_by = ?, approved_at = datetime('now'), updated_at = datetime('now')
         WHERE user_id = ?`
      ).run(
        decision === 'approve' ? 1 : 0,
        note || (decision === 'approve' ? 'Approved by Administrator' : 'Declined by Administrator'),
        req.user!.id,
        targetId
      );

      logAudit(
        req.user!.id,
        decision === 'approve' ? 'APPROVE_DELIVERY_PARTNER' : 'REJECT_DELIVERY_PARTNER',
        'user',
        String(targetId),
        `${decision} delivery partner ${user.full_name}${note ? `: ${note}` : ''}`
      );
    })();

    res.json({
      ok: true,
      message: `Delivery partner application ${decision === 'approve' ? 'approved' : 'rejected'}.`,
    });
  });

  router.patch('/users/:id/status', (req: AuthedRequest, res) => {
    const targetId = Number(req.params.id);
    const isActive = Boolean(req.body?.isActive);
    if (targetId === req.user!.id && !isActive) {
      return res.status(400).json({ error: 'You cannot deactivate your own administrator account.' });
    }
    const target = db.prepare('SELECT id, username FROM users WHERE id = ?').get(targetId) as any;
    if (!target) return res.status(404).json({ error: 'User not found.' });

    db.transaction(() => {
      db.prepare('UPDATE users SET is_active = ? WHERE id = ?').run(isActive ? 1 : 0, targetId);
      if (!isActive) {
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetId);
      }
      logAudit(
        req.user!.id,
        isActive ? 'ACTIVATE_USER' : 'DEACTIVATE_USER',
        'user',
        String(targetId),
        `${isActive ? 'Activated' : 'Deactivated'} @${target.username}`
      );
    })();
    res.json({ ok: true });
  });

  // Order & Delivery Management
  router.get('/orders', (_req, res) => {
    const orders = db
      .prepare(
        `SELECT o.*, b_u.full_name AS buyer_name, b_u.email AS buyer_email,
                d.id AS delivery_id, d.delivery_status, d.delivery_person_id, d.failure_reason,
                dp_u.full_name AS delivery_person_name, dp_u.phone AS delivery_person_phone,
                p.id AS payment_id, p.transaction_ref, p.collected_at, p.verified_at
         FROM orders o
         JOIN users b_u ON b_u.id = o.buyer_id
         LEFT JOIN deliveries d ON d.order_id = o.id
         LEFT JOIN users dp_u ON dp_u.id = d.delivery_person_id
         LEFT JOIN payments p ON p.order_id = o.id
         ORDER BY o.created_at DESC, o.id DESC`
      )
      .all() as Array<any>;

    const itemsStmt = db.prepare(
      `SELECT oi.*, s_u.full_name AS seller_name, s_u.phone AS seller_phone, sp.pickup_address, sp.city AS seller_city
       FROM order_items oi
       JOIN users s_u ON s_u.id = oi.seller_id
       LEFT JOIN seller_profiles sp ON sp.user_id = oi.seller_id
       WHERE oi.order_id = ?`
    );

    res.json({
      orders: orders.map((o) => ({ ...o, items: itemsStmt.all(o.id) })),
    });
  });

  router.post('/orders/:orderId/assign-delivery', (req: AuthedRequest, res) => {
    const orderId = Number(req.params.orderId);
    const deliveryPersonId = Number(req.body?.deliveryPersonId);

    const order = db.prepare('SELECT id, order_number, buyer_id, order_status FROM orders WHERE id = ?').get(orderId) as any;
    if (!order) return res.status(404).json({ error: 'Order not found.' });
    if (order.order_status === 'Completed' || order.order_status === 'Cancelled') {
      return res.status(409).json({ error: 'Cannot assign courier to a completed or cancelled order.' });
    }

    const courier = db
      .prepare(
        `SELECT u.id, u.full_name, dp.is_available
         FROM users u
         JOIN delivery_persons dp ON dp.user_id = u.id
         WHERE u.id = ? AND u.role = 'delivery' AND u.approval_status = 'approved' AND u.is_active = 1`
      )
      .get(deliveryPersonId) as { id: number; full_name: string; is_available: number } | undefined;

    if (!courier) {
      return res.status(400).json({ error: 'Selected courier is not an approved, active delivery partner.' });
    }

    db.transaction(() => {
      const delivery = db.prepare('SELECT id FROM deliveries WHERE order_id = ?').get(orderId) as { id: number };
      db.prepare(
        `UPDATE deliveries
         SET delivery_person_id = ?, delivery_status = 'Assigned', assigned_by = ?,
             assigned_at = datetime('now'), failure_reason = '', updated_at = datetime('now')
         WHERE id = ?`
      ).run(deliveryPersonId, req.user!.id, delivery.id);

      db.prepare(
        `INSERT INTO delivery_status_history (delivery_id, status, note, changed_by)
         VALUES (?, 'Assigned', ?, ?)`
      ).run(delivery.id, `Assigned to ${courier.full_name}`, req.user!.id);

      db.prepare(
        `UPDATE orders SET order_status = 'Assigned', updated_at = datetime('now') WHERE id = ?`
      ).run(orderId);

      db.prepare(
        `INSERT INTO order_status_history (order_id, status, note, changed_by)
         VALUES (?, 'Assigned', ?, ?)`
      ).run(orderId, `Delivery partner ${courier.full_name} assigned`, req.user!.id);

      logAudit(
        req.user!.id,
        'ASSIGN_DELIVERY',
        'order',
        String(orderId),
        `Assigned ${courier.full_name} to ${order.order_number}`
      );

      createNotification(db, {
        userId: deliveryPersonId,
        title: `New Delivery Assigned: ${order.order_number}`,
        message: `You have been assigned order ${order.order_number}. Open your Delivery Console to accept and view pickup details.`,
        type: 'delivery_assigned',
        relatedOrderId: orderId,
      });

      createNotification(db, {
        userId: order.buyer_id,
        title: `Courier Assigned for ${order.order_number}`,
        message: `${courier.full_name} has been assigned to pick up and deliver your book.`,
        type: 'delivery_assigned',
        relatedOrderId: orderId,
      });
    })();

    res.json({ ok: true, message: `Assigned ${courier.full_name} to ${order.order_number}.` });
  });

  // Payments & Settlements
  router.get('/payments', (_req, res) => {
    const payments = db
      .prepare(
        `SELECT p.*, o.order_number, o.order_status, b_u.full_name AS buyer_name,
                dp_u.full_name AS delivery_person_name
         FROM payments p
         JOIN orders o ON o.id = p.order_id
         JOIN users b_u ON b_u.id = p.buyer_id
         LEFT JOIN users dp_u ON dp_u.id = p.delivery_person_id
         ORDER BY p.created_at DESC`
      )
      .all();
    res.json({ payments });
  });

  router.post('/payments/:paymentId/verify', (req: AuthedRequest, res) => {
    const paymentId = Number(req.params.paymentId);
    const payment = db.prepare('SELECT * FROM payments WHERE id = ?').get(paymentId) as any;
    if (!payment) return res.status(404).json({ error: 'Payment record not found.' });
    if (payment.payment_status !== 'Collected' && payment.payment_status !== 'Verified') {
      return res.status(409).json({ error: 'Only collected payments can be verified.' });
    }

    db.transaction(() => {
      db.prepare(
        `UPDATE payments SET payment_status = 'Verified', verified_at = datetime('now'), verified_by = ? WHERE id = ?`
      ).run(req.user!.id, paymentId);
      db.prepare("UPDATE orders SET payment_status = 'Verified', updated_at = datetime('now') WHERE id = ?").run(
        payment.order_id
      );
      logAudit(req.user!.id, 'VERIFY_PAYMENT', 'payment', String(paymentId), `Verified payment #${paymentId}`);
    })();

    res.json({ ok: true, message: 'Payment verified in ledger.' });
  });

  router.get('/settlements', (_req, res) => {
    const settlements = db
      .prepare(
        `SELECT ss.*, o.order_number, o.payment_status, oi.book_title,
                s_u.full_name AS seller_name, sp.upi_id AS seller_upi
         FROM seller_settlements ss
         JOIN orders o ON o.id = ss.order_id
         JOIN order_items oi ON oi.id = ss.order_item_id
         JOIN users s_u ON s_u.id = ss.seller_id
         LEFT JOIN seller_profiles sp ON sp.user_id = ss.seller_id
         ORDER BY CASE WHEN ss.settlement_status = 'Pending Settlement' THEN 0 ELSE 1 END, ss.created_at DESC`
      )
      .all();
    res.json({ settlements });
  });

  router.post('/settlements/:id/settle', (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const settlementRef = sanitizeText(req.body?.settlementRef, 80);
    if (!settlementRef || settlementRef.length < 4) {
      return res.status(400).json({ error: 'Enter payout / bank / UPI reference number to settle.' });
    }

    const row = db.prepare('SELECT * FROM seller_settlements WHERE id = ?').get(id) as any;
    if (!row) return res.status(404).json({ error: 'Settlement record not found.' });
    if (row.settlement_status === 'Settled') {
      return res.status(409).json({ error: 'This settlement has already been completed.' });
    }

    db.transaction(() => {
      db.prepare(
        `UPDATE seller_settlements
         SET settlement_status = 'Settled', settlement_ref = ?, settled_at = datetime('now'), settled_by = ?
         WHERE id = ?`
      ).run(settlementRef, req.user!.id, id);

      logAudit(
        req.user!.id,
        'SETTLE_SELLER_PAYOUT',
        'seller_settlement',
        String(id),
        `Settled ₹${row.net_payable} (Ref: ${settlementRef})`
      );

      createNotification(db, {
        userId: row.seller_id,
        title: `Payout Settled: ₹${row.net_payable}`,
        message: `Your seller settlement of ₹${row.net_payable} has been transferred (Ref: ${settlementRef}).`,
        type: 'settlement_completed',
        relatedOrderId: row.order_id,
      });
    })();

    res.json({ ok: true, message: 'Seller settlement recorded as Settled.' });
  });

  router.get('/reports', (_req, res) => {
    const auditLogs = db
      .prepare(
        `SELECT l.*, u.username AS admin_username
         FROM admin_audit_logs l
         JOIN users u ON u.id = l.admin_id
         ORDER BY l.created_at DESC, l.id DESC
         LIMIT 50`
      )
      .all();

    const categorySales = db
      .prepare(
        `SELECT c.name AS category_name,
                COUNT(DISTINCT b.id) AS listed_books,
                COUNT(DISTINCT CASE WHEN b.availability_status = 'sold' THEN b.id END) AS sold_books,
                COALESCE(SUM(CASE WHEN oi.item_status = 'Delivered' THEN oi.unit_price ELSE 0 END), 0) AS revenue
         FROM categories c
         LEFT JOIN books b ON b.category_id = c.id
         LEFT JOIN order_items oi ON oi.book_id = b.id
         GROUP BY c.id
         ORDER BY revenue DESC, listed_books DESC`
      )
      .all();

    res.json({ auditLogs, categorySales });
  });

  return router;
}
