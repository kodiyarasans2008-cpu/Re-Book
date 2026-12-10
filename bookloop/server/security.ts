import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const UPLOADS_BOOKS_DIR = path.resolve(process.cwd(), 'uploads', 'books');

export function ensureUploadsDir(): void {
  fs.mkdirSync(UPLOADS_BOOKS_DIR, { recursive: true });
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null): boolean {
  if (!storedHash || !storedHash.includes(':')) {
    return false;
  }
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derivedBuf = crypto.scryptSync(password, salt, 64);
    if (keyBuf.length !== derivedBuf.length) return false;
    return crypto.timingSafeEqual(keyBuf, derivedBuf);
  } catch {
    return false;
  }
}

export function generateToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function sanitizeText(value: unknown, maxLen = 500): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 160;
}

export function isValidUsername(username: string): boolean {
  return /^[a-zA-Z0-9_.-]{3,32}$/.test(username);
}

export function isValidPhone(phone: string): boolean {
  return /^[0-9+\-\s()]{7,18}$/.test(phone.trim());
}

export function isValidPincode(pin: string): boolean {
  return /^[0-9]{4,10}$/.test(pin.trim());
}

export function validatePasswordStrength(password: string): string | null {
  if (typeof password !== 'string' || password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (password.length > 128) {
    return 'Password must be 128 characters or fewer.';
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Password must include at least one letter and one number.';
  }
  return null;
}

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export function saveBase64BookImage(dataUrl: string): string {
  if (typeof dataUrl !== 'string') {
    throw new Error('Invalid image payload.');
  }
  const match = dataUrl.match(/^data:(image\/(jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    throw new Error('Only JPEG, PNG, and WebP images are supported.');
  }
  const mime = match[1].toLowerCase();
  const base64Body = match[3];
  const buffer = Buffer.from(base64Body, 'base64');

  if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
    throw new Error('Image size must be between 1 byte and 5 MB.');
  }

  // Validate magic bytes
  let ext = '';
  if (
    (mime === 'image/jpeg' || mime === 'image/jpg') &&
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    ext = 'jpg';
  } else if (
    mime === 'image/png' &&
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    ext = 'png';
  } else if (
    mime === 'image/webp' &&
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    ext = 'webp';
  } else {
    throw new Error('Image content does not match declared file format.');
  }

  ensureUploadsDir();
  const filename = `${crypto.randomUUID()}.${ext}`;
  const resolved = path.resolve(UPLOADS_BOOKS_DIR, filename);
  if (!resolved.startsWith(UPLOADS_BOOKS_DIR + path.sep)) {
    throw new Error('Invalid upload destination.');
  }

  fs.writeFileSync(resolved, buffer);
  return `/uploads/books/${filename}`;
}

export class LoginRateLimiter {
  private attempts = new Map<string, number[]>();
  private readonly windowMs: number;
  private readonly maxAttempts: number;

  constructor(maxAttempts = 10, windowMs = 15 * 60 * 1000) {
    this.maxAttempts = maxAttempts;
    this.windowMs = windowMs;
  }

  check(key: string): { allowed: boolean; retryAfterSec: number } {
    const now = Date.now();
    const list = (this.attempts.get(key) || []).filter((t) => now - t < this.windowMs);
    this.attempts.set(key, list);
    if (list.length >= this.maxAttempts) {
      const oldest = list[0];
      const retryAfterSec = Math.max(1, Math.ceil((this.windowMs - (now - oldest)) / 1000));
      return { allowed: false, retryAfterSec };
    }
    return { allowed: true, retryAfterSec: 0 };
  }

  recordFailure(key: string): void {
    const now = Date.now();
    const list = (this.attempts.get(key) || []).filter((t) => now - t < this.windowMs);
    list.push(now);
    this.attempts.set(key, list);
  }

  reset(key: string): void {
    this.attempts.delete(key);
  }
}
