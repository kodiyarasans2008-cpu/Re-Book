import type { NextFunction, Request, Response } from 'express';
import type Database from 'better-sqlite3';
import type { UserRole } from './db.ts';

export interface AuthUser {
  id: number;
  username: string;
  email: string;
  fullName: string;
  phone: string;
  role: UserRole;
  approvalStatus: 'approved' | 'pending_approval' | 'rejected';
  isActive: boolean;
  isDemo: boolean;
}

export interface AuthedRequest extends Request {
  user?: AuthUser;
  authToken?: string;
}

export function attachAuth(db: Database.Database) {
  return (req: AuthedRequest, _res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return next();
    }
    const token = authHeader.slice(7).trim();
    if (!token) return next();

    const row = db
      .prepare(
        `SELECT u.id, u.username, u.email, u.full_name, u.phone, u.role, u.approval_status, u.is_active, u.is_demo, s.expires_at
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token = ?`
      )
      .get(token) as
      | {
          id: number;
          username: string;
          email: string;
          full_name: string;
          phone: string;
          role: UserRole;
          approval_status: 'approved' | 'pending_approval' | 'rejected';
          is_active: number;
          is_demo: number;
          expires_at: string;
        }
      | undefined;

    if (!row) return next();

    if (new Date(row.expires_at).getTime() < Date.now()) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
      return next();
    }

    if (!row.is_active || row.approval_status !== 'approved') {
      return next();
    }

    req.authToken = token;
    req.user = {
      id: row.id,
      username: row.username,
      email: row.email,
      fullName: row.full_name,
      phone: row.phone,
      role: row.role,
      approvalStatus: row.approval_status,
      isActive: Boolean(row.is_active),
      isDemo: Boolean(row.is_demo),
    };
    next();
  };
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }
  next();
}

export function requireRole(...roles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required. Please sign in.' });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        error: `Access denied. This section requires ${roles.join(' or ')} permissions.`,
      });
    }
    next();
  };
}
