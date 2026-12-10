import crypto from 'node:crypto';
import { Router } from 'express';
import type Database from 'better-sqlite3';
import { createNotification } from '../db.ts';
import type { AuthedRequest } from '../middleware.ts';
import { requireAuth } from '../middleware.ts';
import {
  generateToken,
  hashPassword,
  isValidEmail,
  isValidPhone,
  isValidUsername,
  LoginRateLimiter,
  sanitizeText,
  validatePasswordStrength,
  verifyPassword,
} from '../security.ts';

export function createAuthRouter(db: Database.Database): Router {
  const router = Router();
  const limiter = new LoginRateLimiter(10, 15 * 60 * 1000);

  function createSession(userId: number): string {
    const token = generateToken();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(
      token,
      userId,
      expiresAt
    );
    return token;
  }

  function getProfilePayload(userId: number, role: string) {
    if (role === 'buyer') {
      return db.prepare('SELECT * FROM buyer_profiles WHERE user_id = ?').get(userId) || {};
    }
    if (role === 'seller') {
      return db.prepare('SELECT * FROM seller_profiles WHERE user_id = ?').get(userId) || {};
    }
    if (role === 'delivery') {
      return db.prepare('SELECT * FROM delivery_persons WHERE user_id = ?').get(userId) || {};
    }
    return {};
  }

  router.get('/status', (req: AuthedRequest, res) => {
    const adminRow = db
      .prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin'")
      .get() as { count: number };
    const envPasscodeSet = Boolean((process.env.ADMIN_SETUP_PASSCODE || '').trim());

    res.json({
      needsAdminSetup: adminRow.count === 0,
      requiresSetupPasscode: envPasscodeSet,
      user: req.user || null,
      profile: req.user ? getProfilePayload(req.user.id, req.user.role) : null,
    });
  });

  // One-time initial Administrator setup (locks permanently once an admin exists)
  router.post('/admin-setup', (req, res) => {
    const adminCount = (
      db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin'").get() as {
        count: number;
      }
    ).count;
    if (adminCount > 0) {
      return res
        .status(409)
        .json({ error: 'Administrator account has already been configured.' });
    }

    const expectedPasscode = (process.env.ADMIN_SETUP_PASSCODE || '').trim();
    const providedPasscode = sanitizeText(req.body?.setupPasscode, 128);
    if (expectedPasscode) {
      const a = Buffer.from(providedPasscode);
      const b = Buffer.from(expectedPasscode);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return res.status(403).json({ error: 'Invalid administrator setup passcode.' });
      }
    }

    const username = sanitizeText(req.body?.username, 32).toLowerCase();
    const email = sanitizeText(req.body?.email, 160).toLowerCase();
    const fullName = sanitizeText(req.body?.fullName, 100);
    const phone = sanitizeText(req.body?.phone, 20);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const confirmPassword =
      typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : '';

    if (!isValidUsername(username)) {
      return res.status(400).json({
        error: 'Username must be 3–32 characters (letters, numbers, _, ., -).',
      });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (!fullName || fullName.length < 2) {
      return res.status(400).json({ error: 'Full name is required.' });
    }
    if (phone && !isValidPhone(phone)) {
      return res.status(400).json({ error: 'Please enter a valid contact number.' });
    }
    const pwdError = validatePasswordStrength(password);
    if (pwdError) return res.status(400).json({ error: pwdError });
    if (password !== confirmPassword) {
      return res.status(400).json({ error: 'Passwords do not match.' });
    }

    const existing = db
      .prepare('SELECT id FROM users WHERE username = ? OR email = ?')
      .get(username, email);
    if (existing) {
      return res.status(409).json({ error: 'Username or email is already taken.' });
    }

    const passwordHash = hashPassword(password);
    const tx = db.transaction(() => {
      const stillZero = (
        db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin'").get() as {
          count: number;
        }
      ).count;
      if (stillZero > 0) {
        throw new Error('ADMIN_EXISTS');
      }
      const result = db
        .prepare(
          `INSERT INTO users (username, email, password_hash, full_name, phone, role, approval_status, is_active)
           VALUES (?, ?, ?, ?, ?, 'admin', 'approved', 1)`
        )
        .run(username, email, passwordHash, fullName, phone);
      const userId = Number(result.lastInsertRowid);
      db.prepare(
        `INSERT INTO admin_audit_logs (admin_id, action, target_type, target_id, details)
         VALUES (?, 'ADMIN_SETUP', 'user', ?, 'Initial administrator account configured')`
      ).run(userId, String(userId));
      return userId;
    });

    try {
      const userId = tx();
      const token = createSession(userId);
      res.status(201).json({
        token,
        user: {
          id: userId,
          username,
          email,
          fullName,
          phone,
          role: 'admin',
          approvalStatus: 'approved',
          isActive: true,
          isDemo: false,
        },
        profile: {},
      });
    } catch (err) {
      if ((err as Error).message === 'ADMIN_EXISTS') {
        return res
          .status(409)
          .json({ error: 'Administrator account has already been configured.' });
      }
      throw err;
    }
  });

  // Public registration for Buyer, Seller, and Delivery Partner (Delivery Partner requires Admin approval)
  router.post('/register', (req, res) => {
    const roleRaw = sanitizeText(req.body?.role, 20).toLowerCase();
    if (roleRaw !== 'buyer' && roleRaw !== 'seller' && roleRaw !== 'delivery') {
      return res.status(400).json({
        error: 'Public registration is available for Buyer, Seller, or Delivery Partner roles only.',
      });
    }

    const username = sanitizeText(req.body?.username, 32).toLowerCase();
    const email = sanitizeText(req.body?.email, 160).toLowerCase();
    const fullName = sanitizeText(req.body?.fullName, 100);
    const phone = sanitizeText(req.body?.phone, 20);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const confirmPassword =
      typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : '';

    // Role-specific profile fields
    const address = sanitizeText(req.body?.address, 250);
    const city = sanitizeText(req.body?.city, 80);
    const district = sanitizeText(req.body?.district, 80);
    const state = sanitizeText(req.body?.state, 80);
    const pincode = sanitizeText(req.body?.pincode, 12);
    const vehicleType = sanitizeText(req.body?.vehicleType, 60) || 'Two-Wheeler';
    const licenseNumber = sanitizeText(req.body?.licenseNumber, 60);
    const serviceArea = sanitizeText(req.body?.serviceArea, 120);

    if (!isValidUsername(username)) {
      return res.status(400).json({
        error: 'Username must be 3–32 characters using letters, numbers, underscores, dots, or hyphens.',
      });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (!fullName || fullName.length < 2) {
      return res.status(400).json({ error: 'Full name is required.' });
    }
    if (!phone || !isValidPhone(phone)) {
      return res.status(400).json({ error: 'Please enter a valid mobile number.' });
    }
    const pwdError = validatePasswordStrength(password);
    if (pwdError) return res.status(400).json({ error: pwdError });
    if (password !== confirmPassword) {
      return res.status(400).json({ error: 'Password and confirmation password do not match.' });
    }

    if (roleRaw === 'seller' && !address) {
      return res.status(400).json({ error: 'Pickup address is required for seller registration.' });
    }
    if (roleRaw === 'delivery' && (!licenseNumber || !serviceArea)) {
      return res.status(400).json({
        error: 'Driving license / ID number and preferred service area are required for delivery partners.',
      });
    }

    const duplicate = db
      .prepare('SELECT username, email FROM users WHERE username = ? OR email = ?')
      .get(username, email) as { username: string; email: string } | undefined;
    if (duplicate) {
      if (duplicate.username === username) {
        return res.status(409).json({ error: 'This username is already taken.' });
      }
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const approvalStatus = roleRaw === 'delivery' ? 'pending_approval' : 'approved';
    const passwordHash = hashPassword(password);

    const userId = db.transaction(() => {
      const info = db
        .prepare(
          `INSERT INTO users (username, email, password_hash, full_name, phone, role, approval_status, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
        )
        .run(username, email, passwordHash, fullName, phone, roleRaw, approvalStatus);
      const id = Number(info.lastInsertRowid);

      if (roleRaw === 'buyer') {
        db.prepare(
          `INSERT INTO buyer_profiles (user_id, default_address, city, district, state, pincode)
           VALUES (?, ?, ?, ?, ?, ?)`
        ).run(id, address, city, district, state, pincode);
        db.prepare('INSERT INTO wishlists (buyer_id) VALUES (?)').run(id);
        db.prepare('INSERT INTO carts (buyer_id) VALUES (?)').run(id);
      } else if (roleRaw === 'seller') {
        db.prepare(
          `INSERT INTO seller_profiles (user_id, pickup_address, city, district, state, pincode)
           VALUES (?, ?, ?, ?, ?, ?)`
        ).run(id, address, city, district, state, pincode);
      } else if (roleRaw === 'delivery') {
        db.prepare(
          `INSERT INTO delivery_persons (user_id, vehicle_type, license_number, service_area, is_available, approval_note)
           VALUES (?, ?, ?, ?, 0, 'Pending Administrator verification')`
        ).run(id, vehicleType, licenseNumber, serviceArea);

        const admins = db.prepare("SELECT id FROM users WHERE role = 'admin' AND is_active = 1").all() as Array<{ id: number }>;
        for (const admin of admins) {
          createNotification(db, {
            userId: admin.id,
            title: 'New Delivery Partner Application',
            message: `${fullName} (@${username}) applied as a Delivery Partner for ${serviceArea}. Review and approve in User Management.`,
            type: 'delivery_approval',
          });
        }
      }
      return id;
    })();

    if (roleRaw === 'delivery') {
      return res.status(201).json({
        pendingApproval: true,
        message:
          'Your Delivery Partner application has been submitted. An Administrator must approve your account before you can sign in.',
      });
    }

    const token = createSession(userId);
    return res.status(201).json({
      token,
      user: {
        id: userId,
        username,
        email,
        fullName,
        phone,
        role: roleRaw,
        approvalStatus: 'approved',
        isActive: true,
        isDemo: false,
      },
      profile: getProfilePayload(userId, roleRaw),
    });
  });

  router.post('/login', (req, res) => {
    const identifier = sanitizeText(req.body?.identifier, 160).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const ipKey = `${req.ip || 'unknown'}:${identifier}`;

    const rate = limiter.check(ipKey);
    if (!rate.allowed) {
      return res.status(429).json({
        error: `Too many sign-in attempts. Please wait ${rate.retryAfterSec} seconds before trying again.`,
      });
    }

    if (!identifier || !password) {
      return res.status(400).json({ error: 'Username/email and password are required.' });
    }

    const userRow = db
      .prepare(
        `SELECT id, username, email, password_hash, full_name, phone, role, approval_status, is_active, is_demo
         FROM users
         WHERE username = ? OR email = ?`
      )
      .get(identifier, identifier) as
      | {
          id: number;
          username: string;
          email: string;
          password_hash: string | null;
          full_name: string;
          phone: string;
          role: 'buyer' | 'seller' | 'delivery' | 'admin';
          approval_status: 'approved' | 'pending_approval' | 'rejected';
          is_active: number;
          is_demo: number;
        }
      | undefined;

    if (!userRow || !verifyPassword(password, userRow.password_hash)) {
      limiter.recordFailure(ipKey);
      return res.status(401).json({ error: 'Invalid username/email or password.' });
    }

    if (!userRow.is_active) {
      return res.status(403).json({
        error: 'Your account has been deactivated by an Administrator.',
      });
    }

    if (userRow.approval_status === 'pending_approval') {
      return res.status(403).json({
        code: 'PENDING_ADMIN_APPROVAL',
        error:
          'Your account is still awaiting Administrator approval. Please check back once approved.',
      });
    }

    if (userRow.approval_status === 'rejected') {
      return res.status(403).json({
        code: 'ACCOUNT_REJECTED',
        error: 'Your delivery partner application was declined by an Administrator.',
      });
    }

    limiter.reset(ipKey);
    const token = createSession(userRow.id);
    return res.json({
      token,
      user: {
        id: userRow.id,
        username: userRow.username,
        email: userRow.email,
        fullName: userRow.full_name,
        phone: userRow.phone,
        role: userRow.role,
        approvalStatus: userRow.approval_status,
        isActive: Boolean(userRow.is_active),
        isDemo: Boolean(userRow.is_demo),
      },
      profile: getProfilePayload(userRow.id, userRow.role),
    });
  });

  // Demo role explorer for non-admin sample accounts (never grants admin)
  router.post('/demo-session', (req, res) => {
    const role = sanitizeText(req.body?.role, 20).toLowerCase();
    if (role !== 'buyer' && role !== 'seller' && role !== 'delivery') {
      return res.status(400).json({ error: 'Demo session is only available for Buyer, Seller, or Delivery Partner.' });
    }
    const demoUser = db
      .prepare(
        `SELECT id, username, email, full_name, phone, role, approval_status, is_active, is_demo
         FROM users
         WHERE role = ? AND is_demo = 1 AND approval_status = 'approved' AND is_active = 1
         LIMIT 1`
      )
      .get(role) as
      | {
          id: number;
          username: string;
          email: string;
          full_name: string;
          phone: string;
          role: 'buyer' | 'seller' | 'delivery';
          approval_status: 'approved';
          is_active: number;
          is_demo: number;
        }
      | undefined;

    if (!demoUser) {
      return res.status(404).json({ error: 'Demo profile is not available.' });
    }

    const token = createSession(demoUser.id);
    res.json({
      token,
      user: {
        id: demoUser.id,
        username: demoUser.username,
        email: demoUser.email,
        fullName: demoUser.full_name,
        phone: demoUser.phone,
        role: demoUser.role,
        approvalStatus: demoUser.approval_status,
        isActive: true,
        isDemo: true,
      },
      profile: getProfilePayload(demoUser.id, demoUser.role),
    });
  });

  router.post('/logout', (req: AuthedRequest, res) => {
    if (req.authToken) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(req.authToken);
    }
    res.json({ ok: true });
  });

  router.get('/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({
      user: req.user,
      profile: getProfilePayload(req.user!.id, req.user!.role),
    });
  });

  router.put('/profile', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    const fullName = sanitizeText(req.body?.fullName, 100);
    const phone = sanitizeText(req.body?.phone, 20);
    const email = sanitizeText(req.body?.email, 160).toLowerCase();

    if (!fullName || fullName.length < 2) {
      return res.status(400).json({ error: 'Full name is required.' });
    }
    if (phone && !isValidPhone(phone)) {
      return res.status(400).json({ error: 'Please enter a valid contact number.' });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }

    const dupEmail = db
      .prepare('SELECT id FROM users WHERE email = ? AND id != ?')
      .get(email, user.id);
    if (dupEmail) {
      return res.status(409).json({ error: 'Another account already uses this email.' });
    }

    db.prepare(
      'UPDATE users SET full_name = ?, phone = ?, email = ? WHERE id = ?'
    ).run(fullName, phone, email, user.id);

    if (user.role === 'buyer') {
      db.prepare(
        `UPDATE buyer_profiles
         SET default_address = ?, city = ?, district = ?, state = ?, pincode = ?, updated_at = datetime('now')
         WHERE user_id = ?`
      ).run(
        sanitizeText(req.body?.defaultAddress, 250),
        sanitizeText(req.body?.city, 80),
        sanitizeText(req.body?.district, 80),
        sanitizeText(req.body?.state, 80),
        sanitizeText(req.body?.pincode, 12),
        user.id
      );
    } else if (user.role === 'seller') {
      db.prepare(
        `UPDATE seller_profiles
         SET pickup_address = ?, city = ?, district = ?, state = ?, pincode = ?, upi_id = ?, updated_at = datetime('now')
         WHERE user_id = ?`
      ).run(
        sanitizeText(req.body?.pickupAddress, 250),
        sanitizeText(req.body?.city, 80),
        sanitizeText(req.body?.district, 80),
        sanitizeText(req.body?.state, 80),
        sanitizeText(req.body?.pincode, 12),
        sanitizeText(req.body?.upiId, 100),
        user.id
      );
    } else if (user.role === 'delivery') {
      db.prepare(
        `UPDATE delivery_persons
         SET vehicle_type = ?, service_area = ?, is_available = ?, updated_at = datetime('now')
         WHERE user_id = ?`
      ).run(
        sanitizeText(req.body?.vehicleType, 60) || 'Two-Wheeler',
        sanitizeText(req.body?.serviceArea, 120),
        req.body?.isAvailable === false ? 0 : 1,
        user.id
      );
    }

    const updated = db
      .prepare('SELECT id, username, email, full_name, phone, role, approval_status, is_active, is_demo FROM users WHERE id = ?')
      .get(user.id) as any;

    res.json({
      user: {
        id: updated.id,
        username: updated.username,
        email: updated.email,
        fullName: updated.full_name,
        phone: updated.phone,
        role: updated.role,
        approvalStatus: updated.approval_status,
        isActive: Boolean(updated.is_active),
        isDemo: Boolean(updated.is_demo),
      },
      profile: getProfilePayload(user.id, user.role),
    });
  });

  router.post('/change-password', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    const currentPassword =
      typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    const confirmPassword =
      typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : '';

    const row = db
      .prepare('SELECT password_hash FROM users WHERE id = ?')
      .get(user.id) as { password_hash: string | null } | undefined;

    if (row?.password_hash && !verifyPassword(currentPassword, row.password_hash)) {
      return res.status(400).json({ error: 'Current password is incorrect.' });
    }

    const pwdErr = validatePasswordStrength(newPassword);
    if (pwdErr) return res.status(400).json({ error: pwdErr });
    if (newPassword !== confirmPassword) {
      return res.status(400).json({ error: 'New passwords do not match.' });
    }

    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
      hashPassword(newPassword),
      user.id
    );
    res.json({ ok: true, message: 'Password updated successfully.' });
  });

  router.get('/notifications', requireAuth, (req: AuthedRequest, res) => {
    const items = db
      .prepare(
        `SELECT id, title, message, type, related_order_id, related_book_id, is_read, created_at
         FROM notifications
         WHERE user_id = ?
         ORDER BY created_at DESC, id DESC
         LIMIT 50`
      )
      .all(req.user!.id);
    const unreadCount = (
      db
        .prepare('SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = 0')
        .get(req.user!.id) as { count: number }
    ).count;
    res.json({ notifications: items, unreadCount });
  });

  router.post('/notifications/read', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.body?.id);
    if (Number.isInteger(id) && id > 0) {
      db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(
        id,
        req.user!.id
      );
    } else {
      db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user!.id);
    }
    res.json({ ok: true });
  });

  return router;
}
