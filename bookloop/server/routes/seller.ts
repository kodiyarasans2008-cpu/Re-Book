import { Router } from 'express';
import type Database from 'better-sqlite3';
import { createNotification } from '../db.ts';
import type { AuthedRequest } from '../middleware.ts';
import { requireRole } from '../middleware.ts';
import { sanitizeText, saveBase64BookImage } from '../security.ts';

export function createSellerRouter(db: Database.Database): Router {
  const router = Router();
  router.use(requireRole('seller'));

  router.get('/books', (req: AuthedRequest, res) => {
    const books = db
      .prepare(
        `SELECT b.*, c.name AS category_name
         FROM books b
         JOIN categories c ON c.id = b.category_id
         WHERE b.seller_id = ?
         ORDER BY b.created_at DESC, b.id DESC`
      )
      .all(req.user!.id) as Array<any>;

    const imgStmt = db.prepare(
      'SELECT id, image_url, is_primary, sort_order FROM book_images WHERE book_id = ? ORDER BY is_primary DESC, sort_order ASC'
    );
    res.json({
      books: books.map((b) => ({
        ...b,
        images: imgStmt.all(b.id),
      })),
    });
  });

  router.post('/books', (req: AuthedRequest, res) => {
    const sellerId = req.user!.id;
    const title = sanitizeText(req.body?.title, 180);
    const author = sanitizeText(req.body?.author, 140);
    const isbn = sanitizeText(req.body?.isbn, 40);
    const edition = sanitizeText(req.body?.edition, 60);
    const subject = sanitizeText(req.body?.subject, 120);
    const categoryId = Number(req.body?.categoryId);
    const originalPrice = Number(req.body?.originalPrice);
    const sellingPrice = Number(req.body?.sellingPrice);
    const condition = sanitizeText(req.body?.condition, 30);
    const description = sanitizeText(req.body?.description, 1500);
    const rawImages = Array.isArray(req.body?.images) ? req.body.images : [];

    if (!title || !author || !subject) {
      return res.status(400).json({ error: 'Book title, author, and subject are required.' });
    }
    if (!Number.isInteger(categoryId) || categoryId <= 0) {
      return res.status(400).json({ error: 'Please select a valid category.' });
    }
    const category = db.prepare('SELECT id FROM categories WHERE id = ?').get(categoryId);
    if (!category) {
      return res.status(400).json({ error: 'Selected category does not exist.' });
    }
    if (
      Number.isNaN(originalPrice) ||
      Number.isNaN(sellingPrice) ||
      originalPrice <= 0 ||
      sellingPrice <= 0
    ) {
      return res.status(400).json({ error: 'Original price and selling price must be greater than ₹0.' });
    }
    if (sellingPrice > originalPrice) {
      return res.status(400).json({ error: 'Selling price cannot exceed the original MRP.' });
    }
    if (!['Like New', 'Good', 'Fair', 'Acceptable'].includes(condition)) {
      return res.status(400).json({ error: 'Please select a valid book condition.' });
    }
    if (rawImages.length === 0 || rawImages.length > 5) {
      return res.status(400).json({
        error: 'Please capture or upload between 1 and 5 photos of the book.',
      });
    }

    let savedPaths: string[] = [];
    try {
      savedPaths = rawImages.map((img: unknown) => saveBase64BookImage(String(img)));
    } catch (err) {
      return res.status(400).json({ error: (err as Error).message });
    }

    const bookId = db.transaction(() => {
      // Strictly sets approval_status = 'pending' — seller can NEVER self-approve
      const resBook = db
        .prepare(
          `INSERT INTO books (
             seller_id, category_id, title, author, isbn, edition, subject,
             original_price, selling_price, condition, description,
             approval_status, availability_status
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'available')`
        )
        .run(
          sellerId,
          categoryId,
          title,
          author,
          isbn,
          edition,
          subject,
          originalPrice,
          sellingPrice,
          condition,
          description
        );
      const id = Number(resBook.lastInsertRowid);
      const insertImg = db.prepare(
        'INSERT INTO book_images (book_id, image_url, is_primary, sort_order) VALUES (?, ?, ?, ?)'
      );
      savedPaths.forEach((url, idx) => {
        insertImg.run(id, url, idx === 0 ? 1 : 0, idx);
      });

      const admins = db.prepare("SELECT id FROM users WHERE role = 'admin' AND is_active = 1").all() as Array<{ id: number }>;
      for (const admin of admins) {
        createNotification(db, {
          userId: admin.id,
          title: 'New Book Awaiting Approval',
          message: `"${title}" by ${author} (₹${sellingPrice}) was submitted for review.`,
          type: 'book_approval',
          relatedBookId: id,
        });
      }
      return id;
    })();

    res.status(201).json({
      id: bookId,
      message: 'Book submitted! It is now Pending Administrator Approval before appearing in the marketplace.',
    });
  });

  router.put('/books/:id', (req: AuthedRequest, res) => {
    const bookId = Number(req.params.id);
    const existing = db
      .prepare('SELECT * FROM books WHERE id = ? AND seller_id = ?')
      .get(bookId, req.user!.id) as any;

    if (!existing) {
      return res.status(404).json({ error: 'Book listing not found.' });
    }
    if (existing.availability_status === 'reserved' || existing.availability_status === 'sold') {
      return res.status(409).json({
        error: 'Reserved or sold books cannot be edited.',
      });
    }

    const title = sanitizeText(req.body?.title, 180);
    const author = sanitizeText(req.body?.author, 140);
    const isbn = sanitizeText(req.body?.isbn, 40);
    const edition = sanitizeText(req.body?.edition, 60);
    const subject = sanitizeText(req.body?.subject, 120);
    const categoryId = Number(req.body?.categoryId);
    const originalPrice = Number(req.body?.originalPrice);
    const sellingPrice = Number(req.body?.sellingPrice);
    const condition = sanitizeText(req.body?.condition, 30);
    const description = sanitizeText(req.body?.description, 1500);
    const newImages = Array.isArray(req.body?.newImages) ? req.body.newImages : [];
    const keepImageIds = Array.isArray(req.body?.keepImageIds)
      ? req.body.keepImageIds.map(Number).filter((n: number) => Number.isInteger(n) && n > 0)
      : null;

    if (!title || !author || !subject) {
      return res.status(400).json({ error: 'Book title, author, and subject are required.' });
    }
    if (
      Number.isNaN(originalPrice) ||
      Number.isNaN(sellingPrice) ||
      originalPrice <= 0 ||
      sellingPrice <= 0 ||
      sellingPrice > originalPrice
    ) {
      return res.status(400).json({ error: 'Check original and selling price values.' });
    }
    if (!['Like New', 'Good', 'Fair', 'Acceptable'].includes(condition)) {
      return res.status(400).json({ error: 'Invalid book condition.' });
    }

    let savedNewPaths: string[] = [];
    if (newImages.length > 0) {
      try {
        savedNewPaths = newImages.map((img: unknown) => saveBase64BookImage(String(img)));
      } catch (err) {
        return res.status(400).json({ error: (err as Error).message });
      }
    }

    db.transaction(() => {
      // Editing or resubmitting always puts the book back to 'pending' for Admin review
      db.prepare(
        `UPDATE books
         SET category_id = ?, title = ?, author = ?, isbn = ?, edition = ?, subject = ?,
             original_price = ?, selling_price = ?, condition = ?, description = ?,
             approval_status = 'pending', rejection_reason = '', updated_at = datetime('now')
         WHERE id = ? AND seller_id = ?`
      ).run(
        categoryId,
        title,
        author,
        isbn,
        edition,
        subject,
        originalPrice,
        sellingPrice,
        condition,
        description,
        bookId,
        req.user!.id
      );

      if (keepImageIds !== null) {
        const currentImgs = db
          .prepare('SELECT id FROM book_images WHERE book_id = ?')
          .all(bookId) as Array<{ id: number }>;
        for (const img of currentImgs) {
          if (!keepImageIds.includes(img.id)) {
            db.prepare('DELETE FROM book_images WHERE id = ?').run(img.id);
          }
        }
      }

      if (savedNewPaths.length > 0) {
        const existingCount = (
          db.prepare('SELECT COUNT(*) AS c FROM book_images WHERE book_id = ?').get(bookId) as {
            c: number;
          }
        ).c;
        const insertImg = db.prepare(
          'INSERT INTO book_images (book_id, image_url, is_primary, sort_order) VALUES (?, ?, ?, ?)'
        );
        savedNewPaths.forEach((url, idx) => {
          insertImg.run(bookId, url, existingCount === 0 && idx === 0 ? 1 : 0, existingCount + idx);
        });
      }
    })();

    res.json({ ok: true, message: 'Listing updated and submitted for Administrator approval.' });
  });

  router.patch('/books/:id/availability', (req: AuthedRequest, res) => {
    const bookId = Number(req.params.id);
    const nextStatus = sanitizeText(req.body?.availabilityStatus, 20);
    if (nextStatus !== 'available' && nextStatus !== 'unavailable') {
      return res.status(400).json({ error: 'Status must be available or unavailable.' });
    }

    const book = db
      .prepare('SELECT id, availability_status FROM books WHERE id = ? AND seller_id = ?')
      .get(bookId, req.user!.id) as { id: number; availability_status: string } | undefined;
    if (!book) return res.status(404).json({ error: 'Book not found.' });
    if (book.availability_status === 'reserved' || book.availability_status === 'sold') {
      return res.status(409).json({ error: 'Cannot change availability of a reserved or sold book.' });
    }

    db.prepare(
      "UPDATE books SET availability_status = ?, updated_at = datetime('now') WHERE id = ?"
    ).run(nextStatus, bookId);
    res.json({ ok: true });
  });

  router.get('/orders', (req: AuthedRequest, res) => {
    const items = db
      .prepare(
        `SELECT oi.id AS order_item_id, oi.order_id, oi.book_id, oi.book_title, oi.unit_price, oi.item_status,
                o.order_number, o.order_status, o.payment_method, o.payment_status, o.pickup_instructions,
                o.city AS buyer_city, o.created_at,
                d.delivery_status, dp_u.full_name AS delivery_person_name, dp_u.phone AS delivery_person_phone,
                (SELECT image_url FROM book_images bi WHERE bi.book_id = oi.book_id ORDER BY bi.is_primary DESC, bi.sort_order ASC LIMIT 1) AS primary_image
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         LEFT JOIN deliveries d ON d.order_id = o.id
         LEFT JOIN users dp_u ON dp_u.id = d.delivery_person_id
         WHERE oi.seller_id = ?
         ORDER BY o.created_at DESC`
      )
      .all(req.user!.id);
    res.json({ orders: items });
  });

  router.post('/orders/:orderId/mark-ready', (req: AuthedRequest, res) => {
    const orderId = Number(req.params.orderId);
    const ownsItem = db
      .prepare('SELECT id FROM order_items WHERE order_id = ? AND seller_id = ?')
      .get(orderId, req.user!.id);
    if (!ownsItem) return res.status(404).json({ error: 'Order not found for your listings.' });

    const order = db.prepare('SELECT order_status, order_number FROM orders WHERE id = ?').get(orderId) as any;
    if (!order || order.order_status !== 'Placed') {
      return res.status(409).json({ error: 'Order is already confirmed or further along.' });
    }

    db.transaction(() => {
      db.prepare("UPDATE orders SET order_status = 'Confirmed', updated_at = datetime('now') WHERE id = ?").run(orderId);
      db.prepare(
        `INSERT INTO order_status_history (order_id, status, note, changed_by)
         VALUES (?, 'Confirmed', 'Seller packed and marked book ready for ReBook pickup', ?)`
      ).run(orderId, req.user!.id);
    })();

    res.json({ ok: true, message: `Order ${order.order_number} marked ready for pickup.` });
  });

  router.get('/earnings', (req: AuthedRequest, res) => {
    const sellerId = req.user!.id;
    const settlements = db
      .prepare(
        `SELECT ss.*, o.order_number, oi.book_title, o.payment_method, o.created_at AS order_date
         FROM seller_settlements ss
         JOIN orders o ON o.id = ss.order_id
         JOIN order_items oi ON oi.id = ss.order_item_id
         WHERE ss.seller_id = ?
         ORDER BY ss.created_at DESC`
      )
      .all(sellerId) as Array<any>;

    const totals = settlements.reduce(
      (acc, s) => {
        acc.totalGross += Number(s.gross_amount);
        acc.totalCommission += Number(s.commission_amount);
        acc.totalNet += Number(s.net_payable);
        if (s.settlement_status === 'Settled') {
          acc.settledAmount += Number(s.net_payable);
        } else {
          acc.pendingAmount += Number(s.net_payable);
        }
        return acc;
      },
      { totalGross: 0, totalCommission: 0, totalNet: 0, settledAmount: 0, pendingAmount: 0 }
    );

    res.json({ settlements, totals });
  });

  return router;
}
