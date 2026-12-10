import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

export type UserRole = 'buyer' | 'seller' | 'delivery' | 'admin';

export const DELIVERY_CHARGE_INR = 30;
export const PLATFORM_COMMISSION_RATE = 0.05; // 5% platform fee on completed settlements

export function createDatabase(dbFilePath?: string): Database.Database {
  const resolvedPath =
    dbFilePath || path.resolve(process.cwd(), 'instance', 'bookloop.db');

  if (resolvedPath !== ':memory:') {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const db = new Database(resolvedPath);
  db.pragma('foreign_keys = ON');
  if (resolvedPath !== ':memory:') {
    db.pragma('journal_mode = WAL');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT,
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL CHECK (role IN ('buyer', 'seller', 'delivery', 'admin')),
      approval_status TEXT NOT NULL DEFAULT 'approved' CHECK (approval_status IN ('approved', 'pending_approval', 'rejected')),
      is_active INTEGER NOT NULL DEFAULT 1,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS buyer_profiles (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      default_address TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      district TEXT NOT NULL DEFAULT '',
      state TEXT NOT NULL DEFAULT '',
      pincode TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS seller_profiles (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      pickup_address TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      district TEXT NOT NULL DEFAULT '',
      state TEXT NOT NULL DEFAULT '',
      pincode TEXT NOT NULL DEFAULT '',
      upi_id TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS delivery_persons (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      vehicle_type TEXT NOT NULL DEFAULT 'Two-Wheeler',
      license_number TEXT NOT NULL DEFAULT '',
      service_area TEXT NOT NULL DEFAULT '',
      is_available INTEGER NOT NULL DEFAULT 1,
      approval_note TEXT NOT NULL DEFAULT '',
      approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      approved_at TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS books (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      seller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
      title TEXT NOT NULL,
      author TEXT NOT NULL,
      isbn TEXT NOT NULL DEFAULT '',
      edition TEXT NOT NULL DEFAULT '',
      subject TEXT NOT NULL DEFAULT '',
      original_price REAL NOT NULL CHECK (original_price > 0),
      selling_price REAL NOT NULL CHECK (selling_price > 0),
      condition TEXT NOT NULL CHECK (condition IN ('Like New', 'Good', 'Fair', 'Acceptable')),
      description TEXT NOT NULL DEFAULT '',
      approval_status TEXT NOT NULL DEFAULT 'pending' CHECK (approval_status IN ('pending', 'approved', 'rejected')),
      rejection_reason TEXT NOT NULL DEFAULT '',
      availability_status TEXT NOT NULL DEFAULT 'available' CHECK (availability_status IN ('available', 'reserved', 'sold', 'unavailable')),
      is_featured INTEGER NOT NULL DEFAULT 0,
      is_demo INTEGER NOT NULL DEFAULT 0,
      reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reviewed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS book_images (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
      image_url TEXT NOT NULL,
      is_primary INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS addresses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      recipient_name TEXT NOT NULL,
      mobile TEXT NOT NULL,
      address_line TEXT NOT NULL,
      city TEXT NOT NULL,
      district TEXT NOT NULL,
      state TEXT NOT NULL,
      pincode TEXT NOT NULL,
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS wishlists (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      buyer_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS wishlist_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      wishlist_id INTEGER NOT NULL REFERENCES wishlists(id) ON DELETE CASCADE,
      book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (wishlist_id, book_id)
    );

    CREATE TABLE IF NOT EXISTS carts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      buyer_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS cart_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cart_id INTEGER NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
      book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
      quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity = 1),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (cart_id, book_id)
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT NOT NULL UNIQUE,
      buyer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      recipient_name TEXT NOT NULL,
      mobile TEXT NOT NULL,
      delivery_address TEXT NOT NULL,
      city TEXT NOT NULL,
      district TEXT NOT NULL,
      state TEXT NOT NULL,
      pincode TEXT NOT NULL,
      pickup_instructions TEXT NOT NULL DEFAULT '',
      subtotal_amount REAL NOT NULL,
      delivery_charge REAL NOT NULL,
      total_amount REAL NOT NULL,
      payment_method TEXT NOT NULL CHECK (payment_method IN ('cod', 'upi_on_delivery')),
      payment_status TEXT NOT NULL DEFAULT 'Pending Collection' CHECK (payment_status IN ('Pending Collection', 'Collected', 'Verified', 'Failed', 'Refunded')),
      order_status TEXT NOT NULL DEFAULT 'Placed' CHECK (order_status IN ('Placed', 'Confirmed', 'Assigned', 'Out for Delivery', 'Completed', 'Cancelled', 'Delivery Failed')),
      cancellation_reason TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
      book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE RESTRICT,
      seller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      book_title TEXT NOT NULL,
      unit_price REAL NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 1,
      item_status TEXT NOT NULL DEFAULT 'Active' CHECK (item_status IN ('Active', 'Cancelled', 'Delivered'))
    );

    CREATE TABLE IF NOT EXISTS order_status_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      status TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      changed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS deliveries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL UNIQUE REFERENCES orders(id) ON DELETE RESTRICT,
      delivery_person_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      delivery_status TEXT NOT NULL DEFAULT 'Unassigned' CHECK (delivery_status IN (
        'Unassigned',
        'Assigned',
        'Accepted',
        'Assignment Rejected',
        'Pickup Completed',
        'Pickup Failed',
        'Out for Delivery',
        'Delivered',
        'Delivery Failed',
        'Delivery Rescheduled',
        'Return to Seller'
      )),
      assigned_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      assigned_at TEXT,
      picked_up_at TEXT,
      delivered_at TEXT,
      failure_reason TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS delivery_status_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      delivery_id INTEGER NOT NULL REFERENCES deliveries(id) ON DELETE CASCADE,
      status TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      changed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL UNIQUE REFERENCES orders(id) ON DELETE RESTRICT,
      buyer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      seller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      delivery_person_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      total_amount REAL NOT NULL,
      payment_method TEXT NOT NULL CHECK (payment_method IN ('cod', 'upi_on_delivery')),
      payment_status TEXT NOT NULL DEFAULT 'Pending Collection' CHECK (payment_status IN ('Pending Collection', 'Collected', 'Verified', 'Failed', 'Refunded')),
      transaction_ref TEXT NOT NULL DEFAULT '',
      collected_at TEXT,
      verified_at TEXT,
      verified_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS seller_settlements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
      order_item_id INTEGER NOT NULL UNIQUE REFERENCES order_items(id) ON DELETE RESTRICT,
      seller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      gross_amount REAL NOT NULL,
      commission_rate REAL NOT NULL,
      commission_amount REAL NOT NULL,
      net_payable REAL NOT NULL,
      settlement_status TEXT NOT NULL DEFAULT 'Pending Settlement' CHECK (settlement_status IN ('Pending Settlement', 'Settled')),
      settlement_ref TEXT NOT NULL DEFAULT '',
      settled_at TEXT,
      settled_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_item_id INTEGER NOT NULL UNIQUE REFERENCES order_items(id) ON DELETE CASCADE,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
      buyer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      seller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      book_rating INTEGER NOT NULL CHECK (book_rating BETWEEN 1 AND 5),
      seller_rating INTEGER NOT NULL CHECK (seller_rating BETWEEN 1 AND 5),
      comment TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'info',
      related_order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
      related_book_id INTEGER REFERENCES books(id) ON DELETE SET NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admin_audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_books_market ON books(approval_status, availability_status, category_id);
    CREATE INDEX IF NOT EXISTS idx_books_seller ON books(seller_id);
    CREATE INDEX IF NOT EXISTS idx_book_images_book ON book_images(book_id, sort_order);
    CREATE INDEX IF NOT EXISTS idx_orders_buyer ON orders(buyer_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_order_items_seller ON order_items(seller_id, order_id);
    CREATE INDEX IF NOT EXISTS idx_deliveries_person ON deliveries(delivery_person_id, delivery_status);
    CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(payment_status, payment_method);
    CREATE INDEX IF NOT EXISTS idx_settlements_seller ON seller_settlements(seller_id, settlement_status);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read, created_at);
  `);

  seedCategories(db);
  return db;
}

function seedCategories(db: Database.Database): void {
  const count = (db.prepare('SELECT COUNT(*) AS c FROM categories').get() as { c: number }).c;
  if (count > 0) return;

  const insert = db.prepare(
    'INSERT INTO categories (name, slug, description) VALUES (?, ?, ?)'
  );
  const categories = [
    ['Computer Science', 'computer-science', 'Algorithms, systems, software engineering, and AI'],
    ['Literature & Fiction', 'literature-fiction', 'Classic novels, contemporary fiction, and essays'],
    ['Science & Chemistry', 'science-chemistry', 'Chemistry, physics, biology, and lab references'],
    ['Design & Architecture', 'design-architecture', 'Graphic design, Swiss typography, and urbanism'],
    ['Economics & Finance', 'economics-finance', 'Macroeconomics, markets, and quantitative finance'],
    ['Engineering & Math', 'engineering-math', 'Calculus, linear algebra, mechanical and electrical'],
    ['Competitive Exams', 'competitive-exams', 'GATE, UPSC, JEE, NEET, and aptitude preparation'],
  ];
  const tx = db.transaction(() => {
    for (const [name, slug, description] of categories) {
      insert.run(name, slug, description);
    }
  });
  tx();
}

export function seedDemoMarketplaceData(db: Database.Database): void {
  const existingBooks = (db.prepare('SELECT COUNT(*) AS c FROM books').get() as { c: number }).c;
  if (existingBooks > 0) return;

  const tx = db.transaction(() => {
    // Non-admin demo accounts (explicitly flagged is_demo = 1, zero hardcoded passwords)
    const insertUser = db.prepare(`
      INSERT INTO users (username, email, password_hash, full_name, phone, role, approval_status, is_active, is_demo)
      VALUES (?, ?, NULL, ?, ?, ?, ?, 1, 1)
    `);

    const buyerRes = insertUser.run(
      'demo_buyer',
      'buyer.demo@bookloop.local',
      'Aarav Mehta (Demo Buyer)',
      '9840112233',
      'buyer',
      'approved'
    );
    const buyerId = Number(buyerRes.lastInsertRowid);
    db.prepare(
      `INSERT INTO buyer_profiles (user_id, default_address, city, district, state, pincode)
       VALUES (?, '42 Park Avenue, Indiranagar', 'Bengaluru', 'Bengaluru Urban', 'Karnataka', '560038')`
    ).run(buyerId);
    db.prepare('INSERT INTO wishlists (buyer_id) VALUES (?)').run(buyerId);
    db.prepare('INSERT INTO carts (buyer_id) VALUES (?)').run(buyerId);

    const sellerRes = insertUser.run(
      'demo_seller',
      'seller.demo@bookloop.local',
      'Ananya Rao (Demo Seller)',
      '9840556677',
      'seller',
      'approved'
    );
    const sellerId = Number(sellerRes.lastInsertRowid);
    db.prepare(
      `INSERT INTO seller_profiles (user_id, pickup_address, city, district, state, pincode, upi_id)
       VALUES (?, '18 Greenways Road, Adyar', 'Chennai', 'Chennai', 'Tamil Nadu', '600020', 'ananya.demo@okicici')`
    ).run(sellerId);

    const deliveryRes = insertUser.run(
      'demo_delivery',
      'delivery.demo@bookloop.local',
      'Karthik Nair (Demo Courier)',
      '9840998877',
      'delivery',
      'approved'
    );
    const deliveryId = Number(deliveryRes.lastInsertRowid);
    db.prepare(
      `INSERT INTO delivery_persons (user_id, vehicle_type, license_number, service_area, is_available, approval_note)
       VALUES (?, 'Electric Scooter', 'TN-07-DL-4821', 'South & Central City Zone', 1, 'Demo courier active')`
    ).run(deliveryId);

    const pendingDeliveryRes = insertUser.run(
      'demo_delivery_applicant',
      'applicant.demo@bookloop.local',
      'Vikram Das (Demo Applicant)',
      '9840774411',
      'delivery',
      'pending_approval'
    );
    const pendingDeliveryId = Number(pendingDeliveryRes.lastInsertRowid);
    db.prepare(
      `INSERT INTO delivery_persons (user_id, vehicle_type, license_number, service_area, is_available, approval_note)
       VALUES (?, 'Bicycle & Backpack', 'KA-01-DL-9032', 'University Campus Zone', 0, 'Awaiting Administrator verification')`
    ).run(pendingDeliveryId);

    const getCat = db.prepare('SELECT id FROM categories WHERE slug = ?');
    const csId = (getCat.get('computer-science') as { id: number }).id;
    const litId = (getCat.get('literature-fiction') as { id: number }).id;
    const chemId = (getCat.get('science-chemistry') as { id: number }).id;
    const desId = (getCat.get('design-architecture') as { id: number }).id;
    const econId = (getCat.get('economics-finance') as { id: number }).id;

    const insertBook = db.prepare(`
      INSERT INTO books (
        seller_id, category_id, title, author, isbn, edition, subject,
        original_price, selling_price, condition, description,
        approval_status, availability_status, is_featured, is_demo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'available', ?, 1)
    `);
    const insertImg = db.prepare(
      'INSERT INTO book_images (book_id, image_url, is_primary, sort_order) VALUES (?, ?, 1, 0)'
    );

    const demoBooks: Array<{
      catId: number;
      title: string;
      author: string;
      isbn: string;
      edition: string;
      subject: string;
      orig: number;
      sell: number;
      cond: 'Like New' | 'Good' | 'Fair' | 'Acceptable';
      desc: string;
      status: 'approved' | 'pending';
      featured: number;
      img: string;
    }> = [
      {
        catId: csId,
        title: 'Algorithms: Theory & Practice',
        author: 'Dr. Elizabeth Chen & Dr. David Kim',
        isbn: '978-0-262-04630-5',
        edition: '4th Edition',
        subject: 'Data Structures & Algorithms',
        orig: 850,
        sell: 390,
        cond: 'Like New',
        desc: 'Demo listing: Clean hardcover with unmarked pages, tight binding, and crisp diagrams on graph theory and dynamic programming.',
        status: 'approved',
        featured: 1,
        img: '/src/assets/images/book_algorithms_textbook_1796740847906.jpg',
      },
      {
        catId: litId,
        title: 'Jane Eyre (Clothbound Collector Edition)',
        author: 'Charlotte Brontë',
        isbn: '978-0-141-19885-9',
        edition: 'Collector Hardcover',
        subject: 'Classic English Literature',
        orig: 699,
        sell: 250,
        cond: 'Like New',
        desc: 'Demo listing: Woven sage linen spine with ribbon bookmark, read once and stored away from sunlight.',
        status: 'approved',
        featured: 1,
        img: '/src/assets/images/book_classic_literature_1796740848045.jpg',
      },
      {
        catId: chemId,
        title: 'Organic Chemistry & Molecular Science',
        author: 'David R. Klein, Maria V. Gomez',
        isbn: '978-1-119-65959-4',
        edition: '4th Edition',
        subject: 'Organic Chemistry',
        orig: 1200,
        sell: 520,
        cond: 'Good',
        desc: 'Demo listing: University edition with clean reaction mechanism charts and minor corner wear on cover.',
        status: 'approved',
        featured: 1,
        img: '/src/assets/images/book_organic_chemistry_1796740847281.jpg',
      },
      {
        catId: desId,
        title: 'Modern Form & Grid: Architectural Compositions',
        author: 'Elias Vogt & Anna Müller',
        isbn: '978-3-721-20911-0',
        edition: '2nd Revised Print',
        subject: 'Swiss Typography & Spatial Design',
        orig: 950,
        sell: 430,
        cond: 'Like New',
        desc: 'Demo listing: Heavyweight matte art paper with crisp Swiss grid exercises and architectural elevation plates.',
        status: 'approved',
        featured: 1,
        img: '/src/assets/images/book_design_architecture_1796740848704.jpg',
      },
      {
        catId: econId,
        title: 'Macroeconomics & Quantitative Finance',
        author: 'Dr. Elizabeth Chen & Dr. David Lee',
        isbn: '978-0-691-19982-4',
        edition: '3rd Edition',
        subject: 'Quantitative Economics',
        orig: 1100,
        sell: 480,
        cond: 'Good',
        desc: 'Demo listing: Complete graduate reference on monetary policy, stochastic models, and asset pricing.',
        status: 'approved',
        featured: 0,
        img: '/src/assets/images/book_economics_finance_1796740849059.jpg',
      },
      {
        catId: csId,
        title: 'Operating Systems & Distributed Kernels',
        author: 'Prof. R. Subramanian',
        isbn: '978-9-352-86114-2',
        edition: '5th Edition',
        subject: 'Systems Engineering',
        orig: 780,
        sell: 310,
        cond: 'Fair',
        desc: 'Demo listing (Pending Admin Approval): Includes neat pencil margin notes on concurrency and virtual memory paging.',
        status: 'pending',
        featured: 0,
        img: '/src/assets/images/book_algorithms_textbook_1796740847906.jpg',
      },
    ];

    for (const b of demoBooks) {
      const r = insertBook.run(
        sellerId,
        b.catId,
        b.title,
        b.author,
        b.isbn,
        b.edition,
        b.subject,
        b.orig,
        b.sell,
        b.cond,
        b.desc,
        b.status,
        b.featured
      );
      insertImg.run(Number(r.lastInsertRowid), b.img);
    }
  });

  tx();
}

export function createNotification(
  db: Database.Database,
  params: {
    userId: number;
    title: string;
    message: string;
    type?: string;
    relatedOrderId?: number | null;
    relatedBookId?: number | null;
  }
): void {
  db.prepare(
    `INSERT INTO notifications (user_id, title, message, type, related_order_id, related_book_id)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    params.userId,
    params.title,
    params.message,
    params.type || 'info',
    params.relatedOrderId ?? null,
    params.relatedBookId ?? null
  );
}
