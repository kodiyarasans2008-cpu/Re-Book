import { Router } from 'express';
import type Database from 'better-sqlite3';
import { createNotification, DELIVERY_CHARGE_INR } from '../db.ts';
import type { AuthedRequest } from '../middleware.ts';
import { requireRole } from '../middleware.ts';
import { isValidPhone, isValidPincode, sanitizeText } from '../security.ts';

export function createMarketplaceRouter(db: Database.Database): Router {
  const router = Router();

  router.get('/categories', (_req, res) => {
    const categories = db
      .prepare(
        `SELECT c.id, c.name, c.slug, c.description,
                COUNT(CASE WHEN b.approval_status = 'approved' AND b.availability_status = 'available' THEN 1 END) AS book_count
         FROM categories c
         LEFT JOIN books b ON b.category_id = c.id
         GROUP BY c.id
         ORDER BY c.name ASC`
      )
      .all();
    res.json({ categories });
  });

  // Public Marketplace Search & Filter (ONLY approved books)
  router.get('/books', (req, res) => {
    const q = sanitizeText(req.query.q, 120);
    const categoryId = Number(req.query.categoryId);
    const condition = sanitizeText(req.query.condition, 30);
    const minPrice = Number(req.query.minPrice);
    const maxPrice = Number(req.query.maxPrice);
    const featured = req.query.featured === '1' || req.query.featured === 'true';
    const includeReserved = req.query.includeReserved === '1';
    const sort = sanitizeText(req.query.sort, 20) || 'newest';

    const where: string[] = ["b.approval_status = 'approved'"];
    const params: unknown[] = [];

    if (includeReserved) {
      where.push("b.availability_status IN ('available', 'reserved')");
    } else {
      where.push("b.availability_status = 'available'");
    }

    if (q) {
      where.push('(b.title LIKE ? OR b.author LIKE ? OR b.subject LIKE ? OR b.isbn LIKE ?)');
      const like = `%${q}%`;
      params.push(like, like, like, like);
    }
    if (Number.isInteger(categoryId) && categoryId > 0) {
      where.push('b.category_id = ?');
      params.push(categoryId);
    }
    if (condition && ['Like New', 'Good', 'Fair', 'Acceptable'].includes(condition)) {
      where.push('b.condition = ?');
      params.push(condition);
    }
    if (!Number.isNaN(minPrice) && minPrice > 0) {
      where.push('b.selling_price >= ?');
      params.push(minPrice);
    }
    if (!Number.isNaN(maxPrice) && maxPrice > 0) {
      where.push('b.selling_price <= ?');
      params.push(maxPrice);
    }
    if (featured) {
      where.push('b.is_featured = 1');
    }

    let orderBy = 'b.created_at DESC, b.id DESC';
    if (sort === 'price_asc') orderBy = 'b.selling_price ASC, b.id DESC';
    else if (sort === 'price_desc') orderBy = 'b.selling_price DESC, b.id DESC';

    const rows = db
      .prepare(
        `SELECT b.id, b.seller_id, b.category_id, c.name AS category_name, c.slug AS category_slug,
                b.title, b.author, b.isbn, b.edition, b.subject,
                b.original_price, b.selling_price, b.condition, b.description,
                b.availability_status, b.is_featured, b.is_demo, b.created_at,
                u.full_name AS seller_name, sp.city AS seller_city,
                (SELECT image_url FROM book_images bi WHERE bi.book_id = b.id ORDER BY bi.is_primary DESC, bi.sort_order ASC LIMIT 1) AS primary_image,
                (SELECT ROUND(AVG(r.book_rating), 1) FROM reviews r WHERE r.seller_id = b.seller_id) AS seller_rating
         FROM books b
         JOIN categories c ON c.id = b.category_id
         JOIN users u ON u.id = b.seller_id
         LEFT JOIN seller_profiles sp ON sp.user_id = b.seller_id
         WHERE ${where.join(' AND ')}
         ORDER BY ${orderBy}`
      )
      .all(...params);

    res.json({ books: rows });
  });

  // Public Book Details
  router.get('/books/:id', (req, res) => {
    const bookId = Number(req.params.id);
    if (!Number.isInteger(bookId) || bookId <= 0) {
      return res.status(400).json({ error: 'Invalid book ID.' });
    }

    const book = db
      .prepare(
        `SELECT b.*, c.name AS category_name, u.full_name AS seller_name, u.username AS seller_username,
                sp.city AS seller_city, sp.state AS seller_state,
                (SELECT ROUND(AVG(r.seller_rating), 1) FROM reviews r WHERE r.seller_id = b.seller_id) AS seller_rating,
                (SELECT COUNT(*) FROM reviews r WHERE r.seller_id = b.seller_id) AS seller_review_count
         FROM books b
         JOIN categories c ON c.id = b.category_id
         JOIN users u ON u.id = b.seller_id
         LEFT JOIN seller_profiles sp ON sp.user_id = b.seller_id
         WHERE b.id = ?`
      )
      .get(bookId) as any;

    if (!book || book.approval_status !== 'approved') {
      return res.status(404).json({ error: 'Book listing not found.' });
    }

    const images = db
      .prepare('SELECT id, image_url, is_primary, sort_order FROM book_images WHERE book_id = ? ORDER BY is_primary DESC, sort_order ASC')
      .all(bookId);

    const reviews = db
      .prepare(
        `SELECT r.id, r.book_rating, r.seller_rating, r.comment, r.created_at, u.full_name AS buyer_name
         FROM reviews r
         JOIN users u ON u.id = r.buyer_id
         WHERE r.seller_id = ?
         ORDER BY r.created_at DESC
         LIMIT 10`
      )
      .all(book.seller_id);

    res.json({ book, images, reviews });
  });

  // ---------------- BUYER AUTHENTICATED FEATURES ----------------

  function ensureBuyerContainers(buyerId: number) {
    db.prepare('INSERT OR IGNORE INTO wishlists (buyer_id) VALUES (?)').run(buyerId);
    db.prepare('INSERT OR IGNORE INTO carts (buyer_id) VALUES (?)').run(buyerId);
    const wishlist = db.prepare('SELECT id FROM wishlists WHERE buyer_id = ?').get(buyerId) as { id: number };
    const cart = db.prepare('SELECT id FROM carts WHERE buyer_id = ?').get(buyerId) as { id: number };
    return { wishlistId: wishlist.id, cartId: cart.id };
  }

  router.get('/buyer/wishlist', requireRole('buyer'), (req: AuthedRequest, res) => {
    const { wishlistId } = ensureBuyerContainers(req.user!.id);
    const items = db
      .prepare(
        `SELECT wi.id AS wishlist_item_id, b.id, b.title, b.author, b.selling_price, b.original_price,
                b.condition, b.availability_status, b.approval_status, c.name AS category_name,
                (SELECT image_url FROM book_images bi WHERE bi.book_id = b.id ORDER BY bi.is_primary DESC, bi.sort_order ASC LIMIT 1) AS primary_image
         FROM wishlist_items wi
         JOIN books b ON b.id = wi.book_id
         JOIN categories c ON c.id = b.category_id
         WHERE wi.wishlist_id = ?
         ORDER BY wi.created_at DESC`
      )
      .all(wishlistId);
    res.json({ items });
  });

  router.post('/buyer/wishlist/:bookId', requireRole('buyer'), (req: AuthedRequest, res) => {
    const bookId = Number(req.params.bookId);
    const book = db.prepare("SELECT id FROM books WHERE id = ? AND approval_status = 'approved'").get(bookId);
    if (!book) return res.status(404).json({ error: 'Book not found.' });

    const { wishlistId } = ensureBuyerContainers(req.user!.id);
    db.prepare('INSERT OR IGNORE INTO wishlist_items (wishlist_id, book_id) VALUES (?, ?)').run(
      wishlistId,
      bookId
    );
    res.status(201).json({ ok: true });
  });

  router.delete('/buyer/wishlist/:bookId', requireRole('buyer'), (req: AuthedRequest, res) => {
    const bookId = Number(req.params.bookId);
    const { wishlistId } = ensureBuyerContainers(req.user!.id);
    db.prepare('DELETE FROM wishlist_items WHERE wishlist_id = ? AND book_id = ?').run(
      wishlistId,
      bookId
    );
    res.json({ ok: true });
  });

  router.get('/buyer/cart', requireRole('buyer'), (req: AuthedRequest, res) => {
    const { cartId } = ensureBuyerContainers(req.user!.id);
    const items = db
      .prepare(
        `SELECT ci.id AS cart_item_id, ci.quantity, b.id AS book_id, b.title, b.author, b.edition,
                b.selling_price, b.original_price, b.condition, b.availability_status, b.approval_status,
                b.seller_id, u.full_name AS seller_name,
                (SELECT image_url FROM book_images bi WHERE bi.book_id = b.id ORDER BY bi.is_primary DESC, bi.sort_order ASC LIMIT 1) AS primary_image
         FROM cart_items ci
         JOIN books b ON b.id = ci.book_id
         JOIN users u ON u.id = b.seller_id
         WHERE ci.cart_id = ?
         ORDER BY ci.created_at DESC`
      )
      .all(cartId) as Array<any>;

    const availableItems = items.filter(
      (i) => i.approval_status === 'approved' && i.availability_status === 'available'
    );
    const subtotal = availableItems.reduce((sum, i) => sum + Number(i.selling_price), 0);
    const deliveryCharge = availableItems.length > 0 ? DELIVERY_CHARGE_INR : 0;

    res.json({
      items,
      summary: {
        itemCount: items.length,
        availableCount: availableItems.length,
        subtotal,
        deliveryCharge,
        total: subtotal + deliveryCharge,
      },
    });
  });

  router.post('/buyer/cart', requireRole('buyer'), (req: AuthedRequest, res) => {
    const bookId = Number(req.body?.bookId);
    const book = db
      .prepare('SELECT id, seller_id, approval_status, availability_status FROM books WHERE id = ?')
      .get(bookId) as
      | { id: number; seller_id: number; approval_status: string; availability_status: string }
      | undefined;

    if (!book || book.approval_status !== 'approved') {
      return res.status(404).json({ error: 'This book listing is not available.' });
    }
    if (book.availability_status !== 'available') {
      return res.status(409).json({ error: 'This physical book copy is currently reserved or sold.' });
    }
    if (book.seller_id === req.user!.id) {
      return res.status(400).json({ error: 'You cannot purchase your own book listing.' });
    }

    const { cartId } = ensureBuyerContainers(req.user!.id);
    const existing = db
      .prepare('SELECT id FROM cart_items WHERE cart_id = ? AND book_id = ?')
      .get(cartId, bookId);
    if (existing) {
      return res.status(200).json({ ok: true, message: 'Book is already in your cart (single physical copy).' });
    }

    db.prepare('INSERT INTO cart_items (cart_id, book_id, quantity) VALUES (?, ?, 1)').run(
      cartId,
      bookId
    );
    res.status(201).json({ ok: true, message: 'Book added to cart.' });
  });

  router.delete('/buyer/cart/:bookId', requireRole('buyer'), (req: AuthedRequest, res) => {
    const bookId = Number(req.params.bookId);
    const { cartId } = ensureBuyerContainers(req.user!.id);
    db.prepare('DELETE FROM cart_items WHERE cart_id = ? AND book_id = ?').run(cartId, bookId);
    res.json({ ok: true });
  });

  router.get('/buyer/addresses', requireRole('buyer'), (req: AuthedRequest, res) => {
    const addresses = db
      .prepare('SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC')
      .all(req.user!.id);
    res.json({ addresses });
  });

  router.post('/buyer/orders', requireRole('buyer'), (req: AuthedRequest, res) => {
    const buyerId = req.user!.id;
    const recipientName = sanitizeText(req.body?.recipientName, 100);
    const mobile = sanitizeText(req.body?.mobile, 20);
    const deliveryAddress = sanitizeText(req.body?.deliveryAddress, 250);
    const city = sanitizeText(req.body?.city, 80);
    const district = sanitizeText(req.body?.district, 80);
    const state = sanitizeText(req.body?.state, 80);
    const pincode = sanitizeText(req.body?.pincode, 12);
    const pickupInstructions = sanitizeText(req.body?.pickupInstructions, 300);
    const paymentMethod = sanitizeText(req.body?.paymentMethod, 30);

    if (!recipientName || !deliveryAddress || !city || !district || !state) {
      return res.status(400).json({ error: 'Complete delivery name, address, city, district, and state are required.' });
    }
    if (!isValidPhone(mobile)) {
      return res.status(400).json({ error: 'Please enter a valid 10-digit mobile number.' });
    }
    if (!isValidPincode(pincode)) {
      return res.status(400).json({ error: 'Please enter a valid PIN code.' });
    }
    if (paymentMethod !== 'cod' && paymentMethod !== 'upi_on_delivery') {
      return res.status(400).json({
        error: 'Only Cash on Delivery or GPay / UPI on Delivery are supported.',
      });
    }

    const { cartId } = ensureBuyerContainers(buyerId);

    const placeOrderTx = db.transaction(() => {
      const cartItems = db
        .prepare(
          `SELECT ci.book_id, b.title, b.selling_price, b.seller_id, b.approval_status, b.availability_status
           FROM cart_items ci
           JOIN books b ON b.id = ci.book_id
           WHERE ci.cart_id = ?`
        )
        .all(cartId) as Array<{
        book_id: number;
        title: string;
        selling_price: number;
        seller_id: number;
        approval_status: string;
        availability_status: string;
      }>;

      if (cartItems.length === 0) {
        throw new Error('CART_EMPTY');
      }

      for (const item of cartItems) {
        if (item.approval_status !== 'approved' || item.availability_status !== 'available') {
          throw new Error(`UNAVAILABLE:${item.title}`);
        }
        if (item.seller_id === buyerId) {
          throw new Error(`OWN_BOOK:${item.title}`);
        }
      }

      // Reserve each physical book atomically with WHERE availability_status = 'available'
      const reserveStmt = db.prepare(
        `UPDATE books SET availability_status = 'reserved', updated_at = datetime('now')
         WHERE id = ? AND availability_status = 'available' AND approval_status = 'approved'`
      );
      for (const item of cartItems) {
        const resUpdate = reserveStmt.run(item.book_id);
        if (resUpdate.changes !== 1) {
          throw new Error(`UNAVAILABLE:${item.title}`);
        }
      }

      const subtotal = cartItems.reduce((sum, item) => sum + Number(item.selling_price), 0);
      const deliveryCharge = DELIVERY_CHARGE_INR;
      const totalAmount = subtotal + deliveryCharge;
      const orderNumber = `BL-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

      const orderRes = db
        .prepare(
          `INSERT INTO orders (
             order_number, buyer_id, recipient_name, mobile, delivery_address,
             city, district, state, pincode, pickup_instructions,
             subtotal_amount, delivery_charge, total_amount, payment_method,
             payment_status, order_status
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending Collection', 'Placed')`
        )
        .run(
          orderNumber,
          buyerId,
          recipientName,
          mobile,
          deliveryAddress,
          city,
          district,
          state,
          pincode,
          pickupInstructions,
          subtotal,
          deliveryCharge,
          totalAmount,
          paymentMethod
        );
      const orderId = Number(orderRes.lastInsertRowid);

      const insertItem = db.prepare(
        `INSERT INTO order_items (order_id, book_id, seller_id, book_title, unit_price, quantity, item_status)
         VALUES (?, ?, ?, ?, ?, 1, 'Active')`
      );
      for (const item of cartItems) {
        insertItem.run(orderId, item.book_id, item.seller_id, item.title, item.selling_price);
      }

      db.prepare(
        `INSERT INTO order_status_history (order_id, status, note, changed_by)
         VALUES (?, 'Placed', 'Order placed by buyer. Payment due at delivery.', ?)`
      ).run(orderId, buyerId);

      const deliveryRes = db
        .prepare(
          `INSERT INTO deliveries (order_id, delivery_status) VALUES (?, 'Unassigned')`
        )
        .run(orderId);
      const deliveryId = Number(deliveryRes.lastInsertRowid);
      db.prepare(
        `INSERT INTO delivery_status_history (delivery_id, status, note, changed_by)
         VALUES (?, 'Unassigned', 'Awaiting administrator courier assignment', ?)`
      ).run(deliveryId, buyerId);

      // Record payment record linked to primary seller (multi-seller order items settle individually)
      db.prepare(
        `INSERT INTO payments (
           order_id, buyer_id, seller_id, total_amount, payment_method, payment_status
         ) VALUES (?, ?, ?, ?, ?, 'Pending Collection')`
      ).run(orderId, buyerId, cartItems[0].seller_id, totalAmount, paymentMethod);

      // Save address for buyer convenience
      db.prepare(
        `INSERT INTO addresses (user_id, recipient_name, mobile, address_line, city, district, state, pincode, is_default)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`
      ).run(buyerId, recipientName, mobile, deliveryAddress, city, district, state, pincode);

      // Clear cart
      db.prepare('DELETE FROM cart_items WHERE cart_id = ?').run(cartId);

      // Notifications
      createNotification(db, {
        userId: buyerId,
        title: `Order ${orderNumber} Placed`,
        message: `Your order for ${cartItems.length} book(s) (Total ₹${totalAmount}) is confirmed. Pay via ${paymentMethod === 'cod' ? 'Cash' : 'GPay/UPI'} at delivery.`,
        type: 'order_placed',
        relatedOrderId: orderId,
      });

      const notifiedSellers = new Set<number>();
      for (const item of cartItems) {
        if (!notifiedSellers.has(item.seller_id)) {
          notifiedSellers.add(item.seller_id);
          createNotification(db, {
            userId: item.seller_id,
            title: `New Order ${orderNumber}`,
            message: `A buyer ordered "${item.title}". Please prepare it for ReBook pickup.`,
            type: 'seller_order',
            relatedOrderId: orderId,
            relatedBookId: item.book_id,
          });
        }
      }

      const admins = db.prepare("SELECT id FROM users WHERE role = 'admin' AND is_active = 1").all() as Array<{ id: number }>;
      for (const admin of admins) {
        createNotification(db, {
          userId: admin.id,
          title: `New Order ${orderNumber} Needs Courier`,
          message: `Order ${orderNumber} (₹${totalAmount}) placed in ${city}. Assign a delivery partner.`,
          type: 'admin_order',
          relatedOrderId: orderId,
        });
      }

      return { orderId, orderNumber, totalAmount };
    });

    try {
      const result = placeOrderTx();
      res.status(201).json(result);
    } catch (err) {
      const msg = (err as Error).message;
      if (msg === 'CART_EMPTY') {
        return res.status(400).json({ error: 'Your cart is empty.' });
      }
      if (msg.startsWith('UNAVAILABLE:')) {
        return res.status(409).json({
          error: `"${msg.slice('UNAVAILABLE:'.length)}" is no longer available. Please remove it from your cart.`,
        });
      }
      if (msg.startsWith('OWN_BOOK:')) {
        return res.status(400).json({
          error: `You cannot purchase your own listing "${msg.slice('OWN_BOOK:'.length)}".`,
        });
      }
      throw err;
    }
  });

  router.get('/buyer/orders', requireRole('buyer'), (req: AuthedRequest, res) => {
    const orders = db
      .prepare(
        `SELECT o.*, d.delivery_status, d.delivery_person_id, dp_u.full_name AS delivery_person_name,
                dp_u.phone AS delivery_person_phone, p.transaction_ref, p.collected_at, p.verified_at
         FROM orders o
         LEFT JOIN deliveries d ON d.order_id = o.id
         LEFT JOIN users dp_u ON dp_u.id = d.delivery_person_id
         LEFT JOIN payments p ON p.order_id = o.id
         WHERE o.buyer_id = ?
         ORDER BY o.created_at DESC, o.id DESC`
      )
      .all(req.user!.id) as Array<any>;

    const itemsStmt = db.prepare(
      `SELECT oi.*, b.author, b.condition, u.full_name AS seller_name,
              (SELECT image_url FROM book_images bi WHERE bi.book_id = b.id ORDER BY bi.is_primary DESC, bi.sort_order ASC LIMIT 1) AS primary_image,
              (SELECT id FROM reviews r WHERE r.order_item_id = oi.id) AS review_id
       FROM order_items oi
       JOIN books b ON b.id = oi.book_id
       JOIN users u ON u.id = oi.seller_id
       WHERE oi.order_id = ?`
    );

    const historyStmt = db.prepare(
      `SELECT status, note, created_at FROM order_status_history WHERE order_id = ? ORDER BY id ASC`
    );

    const enriched = orders.map((o) => ({
      ...o,
      items: itemsStmt.all(o.id),
      history: historyStmt.all(o.id),
    }));

    res.json({ orders: enriched });
  });

  router.post('/buyer/orders/:id/cancel', requireRole('buyer'), (req: AuthedRequest, res) => {
    const orderId = Number(req.params.id);
    const reason = sanitizeText(req.body?.reason, 200) || 'Cancelled by buyer before dispatch';

    const order = db
      .prepare(
        `SELECT o.*, d.delivery_status, d.delivery_person_id
         FROM orders o
         LEFT JOIN deliveries d ON d.order_id = o.id
         WHERE o.id = ? AND o.buyer_id = ?`
      )
      .get(orderId, req.user!.id) as any;

    if (!order) {
      return res.status(404).json({ error: 'Order not found.' });
    }

    const cancellableOrderStates = ['Placed', 'Confirmed', 'Assigned'];
    const blockedDeliveryStates = ['Pickup Completed', 'Out for Delivery', 'Delivered'];
    if (
      !cancellableOrderStates.includes(order.order_status) ||
      blockedDeliveryStates.includes(order.delivery_status)
    ) {
      return res.status(409).json({
        error: 'This order can no longer be cancelled because pickup or delivery is already underway.',
      });
    }

    db.transaction(() => {
      db.prepare(
        `UPDATE orders SET order_status = 'Cancelled', cancellation_reason = ?, payment_status = 'Failed', updated_at = datetime('now')
         WHERE id = ?`
      ).run(reason, orderId);

      db.prepare("UPDATE order_items SET item_status = 'Cancelled' WHERE order_id = ?").run(orderId);
      db.prepare(
        `UPDATE books SET availability_status = 'available', updated_at = datetime('now')
         WHERE id IN (SELECT book_id FROM order_items WHERE order_id = ?) AND availability_status = 'reserved'`
      ).run(orderId);

      db.prepare(
        `UPDATE payments SET payment_status = 'Failed', notes = ? WHERE order_id = ?`
      ).run(reason, orderId);

      db.prepare(
        `INSERT INTO order_status_history (order_id, status, note, changed_by)
         VALUES (?, 'Cancelled', ?, ?)`
      ).run(orderId, reason, req.user!.id);

      const items = db
        .prepare('SELECT DISTINCT seller_id FROM order_items WHERE order_id = ?')
        .all(orderId) as Array<{ seller_id: number }>;
      for (const s of items) {
        createNotification(db, {
          userId: s.seller_id,
          title: `Order ${order.order_number} Cancelled`,
          message: `The buyer cancelled order ${order.order_number}. Your book has been returned to Available status.`,
          type: 'cancellation',
          relatedOrderId: orderId,
        });
      }
      if (order.delivery_person_id) {
        createNotification(db, {
          userId: order.delivery_person_id,
          title: `Delivery ${order.order_number} Cancelled`,
          message: `Order ${order.order_number} was cancelled by the buyer. No pickup required.`,
          type: 'cancellation',
          relatedOrderId: orderId,
        });
      }
    })();

    res.json({ ok: true, message: 'Order cancelled and book availability restored.' });
  });

  router.post('/buyer/reviews', requireRole('buyer'), (req: AuthedRequest, res) => {
    const orderItemId = Number(req.body?.orderItemId);
    const bookRating = Number(req.body?.bookRating);
    const sellerRating = Number(req.body?.sellerRating);
    const comment = sanitizeText(req.body?.comment, 500);

    if (
      !Number.isInteger(orderItemId) ||
      !Number.isInteger(bookRating) ||
      !Number.isInteger(sellerRating) ||
      bookRating < 1 ||
      bookRating > 5 ||
      sellerRating < 1 ||
      sellerRating > 5
    ) {
      return res.status(400).json({ error: 'Valid book rating and seller rating (1–5) are required.' });
    }

    const row = db
      .prepare(
        `SELECT oi.id AS order_item_id, oi.order_id, oi.book_id, oi.seller_id, o.buyer_id, o.order_status
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         WHERE oi.id = ? AND o.buyer_id = ?`
      )
      .get(orderItemId, req.user!.id) as any;

    if (!row) {
      return res.status(404).json({ error: 'Order item not found.' });
    }
    if (row.order_status !== 'Completed') {
      return res.status(409).json({ error: 'You can submit a review only after delivery is completed.' });
    }

    const existing = db
      .prepare('SELECT id FROM reviews WHERE order_item_id = ?')
      .get(orderItemId);
    if (existing) {
      return res.status(409).json({ error: 'You have already reviewed this order item.' });
    }

    db.prepare(
      `INSERT INTO reviews (order_item_id, order_id, book_id, buyer_id, seller_id, book_rating, seller_rating, comment)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(orderItemId, row.order_id, row.book_id, req.user!.id, row.seller_id, bookRating, sellerRating, comment);

    res.status(201).json({ ok: true, message: 'Thank you for your review!' });
  });

  return router;
}
