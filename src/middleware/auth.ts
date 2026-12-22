import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { siteSettings, users } from '../db/schema.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  dbUser?: {
    id: number;
    uid: string;
    email: string;
    role: string;
    name: string;
    isPrimary?: boolean;
  };
}

export const MAX_ADMIN_FELLOWS = 3;

export const ADMIN_EMAIL = (process.env['ADMIN_EMAIL'] || 'realworldtalks2031@gmail.com')
  .toLowerCase()
  .trim();

const ENV_EXTRA_ADMINS = (process.env['ADMIN_EMAILS'] || '')
  .split(',')
  .map((e) => e.toLowerCase().trim())
  .filter((e) => e && e.includes('@') && e !== ADMIN_EMAIL)
  .slice(0, MAX_ADMIN_FELLOWS - 1);

const SESSION_SECRET =
  process.env['SESSION_SECRET'] || crypto.randomBytes(32).toString('hex');

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

export interface AdminFellowRecord {
  email: string;
  name: string;
  passwordHash: string;
  salt: string;
  isPrimary: boolean;
  addedAt: string;
}

export function hashPassword(password: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

export function verifyPassword(password: string, salt: string, storedHash: string): boolean {
  if (!salt || !storedHash) return false;
  const computed = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(storedHash, 'hex');
  if (computed.length !== expected.length) return false;
  return crypto.timingSafeEqual(computed, expected);
}

export function signAdminSession(email: string): string {
  const payload = {
    email: email.toLowerCase().trim(),
    role: 'admin',
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `pcs.${encoded}.${sig}`;
}

export function verifyAdminSession(token: string): { email: string; role: string } | null {
  if (!token.startsWith('pcs.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      email?: string;
      role?: string;
      exp?: number;
    };
    if (!payload.email || payload.role !== 'admin' || !payload.exp || Date.now() > payload.exp) {
      return null;
    }
    return { email: payload.email.toLowerCase().trim(), role: payload.role };
  } catch {
    return null;
  }
}

export async function getAdminFellows(): Promise<AdminFellowRecord[]> {
  const [fellowRow] = await db
    .select()
    .from(siteSettings)
    .where(eq(siteSettings.settingKey, 'admin_fellows'))
    .limit(1);

  let records: AdminFellowRecord[] = [];

  if (fellowRow?.valueJson && Array.isArray(fellowRow.valueJson['fellows'])) {
    records = (fellowRow.valueJson['fellows'] as Array<Record<string, unknown>>)
      .filter((f) => typeof f?.['email'] === 'string' && f['email'].includes('@'))
      .map((f) => ({
        email: String(f['email']).toLowerCase().trim(),
        name: typeof f['name'] === 'string' && f['name'].trim() ? f['name'].trim() : 'Admin Fellow',
        passwordHash: typeof f['passwordHash'] === 'string' ? f['passwordHash'] : '',
        salt: typeof f['salt'] === 'string' ? f['salt'] : '',
        isPrimary: String(f['email']).toLowerCase().trim() === ADMIN_EMAIL,
        addedAt: typeof f['addedAt'] === 'string' ? f['addedAt'] : '',
      }));
  }

  // Backward compatibility: migrate legacy single admin_auth record as primary fellow
  if (!records.some((r) => r.email === ADMIN_EMAIL)) {
    const [legacyRow] = await db
      .select()
      .from(siteSettings)
      .where(eq(siteSettings.settingKey, 'admin_auth'))
      .limit(1);
    const val = legacyRow?.valueJson as Record<string, unknown> | undefined;
    if (
      val &&
      typeof val['email'] === 'string' &&
      val['email'].toLowerCase().trim() === ADMIN_EMAIL &&
      typeof val['passwordHash'] === 'string' &&
      typeof val['salt'] === 'string'
    ) {
      records.unshift({
        email: ADMIN_EMAIL,
        name: 'Lead Admin',
        passwordHash: val['passwordHash'],
        salt: val['salt'],
        isPrimary: true,
        addedAt: typeof val['updatedAt'] === 'string' ? val['updatedAt'] : new Date().toISOString(),
      });
    } else {
      records.unshift({
        email: ADMIN_EMAIL,
        name: 'Lead Admin',
        passwordHash: '',
        salt: '',
        isPrimary: true,
        addedAt: new Date().toISOString(),
      });
    }
  }

  // Merge any extra env-defined admins (strictly capped at 3 total)
  for (const envEmail of ENV_EXTRA_ADMINS) {
    if (records.length >= MAX_ADMIN_FELLOWS) break;
    if (!records.some((r) => r.email === envEmail)) {
      records.push({
        email: envEmail,
        name: 'Admin Fellow',
        passwordHash: '',
        salt: '',
        isPrimary: false,
        addedAt: new Date().toISOString(),
      });
    }
  }

  // Primary first, strictly max 3
  records.sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
  return records.slice(0, MAX_ADMIN_FELLOWS);
}

export async function saveAdminFellowsList(fellows: AdminFellowRecord[]): Promise<void> {
  const dedup = new Map<string, AdminFellowRecord>();
  for (const f of fellows) {
    const e = f.email.toLowerCase().trim();
    if (!e) continue;
    dedup.set(e, {
      ...f,
      email: e,
      isPrimary: e === ADMIN_EMAIL,
    });
  }
  const finalList = Array.from(dedup.values())
    .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary))
    .slice(0, MAX_ADMIN_FELLOWS);

  await db
    .insert(siteSettings)
    .values({
      settingKey: 'admin_fellows',
      valueJson: { fellows: finalList, maxAdmins: MAX_ADMIN_FELLOWS },
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: siteSettings.settingKey,
      set: {
        valueJson: { fellows: finalList, maxAdmins: MAX_ADMIN_FELLOWS },
        updatedAt: new Date(),
      },
    });
}

export async function getAdminAuthRecord(): Promise<AdminFellowRecord | null> {
  const fellows = await getAdminFellows();
  const primary = fellows.find((f) => f.isPrimary);
  return primary && primary.passwordHash && primary.salt ? primary : null;
}

export async function saveAdminAuthRecord(email: string, password: string): Promise<void> {
  const normalized = email.toLowerCase().trim();
  const { salt, hash } = hashPassword(password);
  const fellows = await getAdminFellows();
  const idx = fellows.findIndex((f) => f.email === normalized);
  if (idx >= 0) {
    fellows[idx] = {
      ...fellows[idx]!,
      passwordHash: hash,
      salt,
      addedAt: new Date().toISOString(),
    };
  } else {
    if (fellows.length >= MAX_ADMIN_FELLOWS) {
      throw new Error(`Maximum of ${MAX_ADMIN_FELLOWS} admin fellows allowed.`);
    }
    fellows.push({
      email: normalized,
      name: normalized === ADMIN_EMAIL ? 'Lead Admin' : 'Admin Fellow',
      passwordHash: hash,
      salt,
      isPrimary: normalized === ADMIN_EMAIL,
      addedAt: new Date().toISOString(),
    });
  }
  await saveAdminFellowsList(fellows);

  // Also keep legacy admin_auth synced for primary admin
  if (normalized === ADMIN_EMAIL) {
    await db
      .insert(siteSettings)
      .values({
        settingKey: 'admin_auth',
        valueJson: {
          email: normalized,
          passwordHash: hash,
          salt,
          updatedAt: new Date().toISOString(),
        },
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: siteSettings.settingKey,
        set: {
          valueJson: {
            email: normalized,
            passwordHash: hash,
            salt,
            updatedAt: new Date().toISOString(),
          },
          updatedAt: new Date(),
        },
      });
  }
}

export async function isAuthorizedAdminEmail(email: string): Promise<boolean> {
  const normalized = email.toLowerCase().trim();
  if (!normalized) return false;
  const fellows = await getAdminFellows();
  return fellows.some((f) => f.email === normalized);
}

export async function verifyFellowCredentials(
  email: string,
  password: string,
  envPasscode?: string
): Promise<AdminFellowRecord | null> {
  const normalized = email.toLowerCase().trim();
  const fellows = await getAdminFellows();
  const fellow = fellows.find((f) => f.email === normalized);
  if (!fellow) return null;

  // Primary admin can use ADMIN_PASSCODE env override if set
  if (fellow.isPrimary && envPasscode) {
    const a = Buffer.from(password);
    const b = Buffer.from(envPasscode);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return fellow;
    }
    // Also allow personal hashed password if configured
  }

  if (fellow.passwordHash && fellow.salt && verifyPassword(password, fellow.salt, fellow.passwordHash)) {
    return fellow;
  }

  return null;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Please sign in as an authorized admin fellow to continue.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Missing authentication token.' });
    return;
  }

  // Path 1: Gmail + Password signed server session token
  if (token.startsWith('pcs.')) {
    const session = verifyAdminSession(token);
    if (!session) {
      res.status(401).json({ error: 'Your admin session expired. Please sign in again.' });
      return;
    }
    const allowed = await isAuthorizedAdminEmail(session.email);
    if (!allowed) {
      res.status(403).json({ error: 'This account is no longer in the 3 authorized admin fellows list.' });
      return;
    }
    const fellows = await getAdminFellows();
    const record = fellows.find((f) => f.email === session.email);
    const [synced] = await db
      .insert(users)
      .values({
        uid: `email:${session.email}`,
        email: session.email,
        name: record?.name || 'Punarchakra Admin',
        role: 'admin',
        lastLoginAt: new Date(),
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email: session.email, name: record?.name || 'Punarchakra Admin', role: 'admin', lastLoginAt: new Date() },
      })
      .returning({
        id: users.id,
        uid: users.uid,
        email: users.email,
        role: users.role,
        name: users.name,
      });

    req.dbUser = {
      ...synced!,
      isPrimary: session.email === ADMIN_EMAIL,
    };
    next();
    return;
  }

  // Path 2: Firebase Google Sign-In ID token
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.user = decoded;
    const email = (decoded.email || '').toLowerCase().trim();
    const displayName =
      typeof decoded.name === 'string' ? decoded.name : email.split('@')[0] || 'Admin';

    const isConfiguredAdmin = await isAuthorizedAdminEmail(email);

    const [synced] = await db
      .insert(users)
      .values({
        uid: decoded.uid,
        email,
        name: displayName,
        role: isConfiguredAdmin ? 'admin' : 'member',
        lastLoginAt: new Date(),
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          name: displayName,
          role: isConfiguredAdmin ? 'admin' : 'member',
          lastLoginAt: new Date(),
        },
      })
      .returning({
        id: users.id,
        uid: users.uid,
        email: users.email,
        role: users.role,
        name: users.name,
      });

    req.dbUser = {
      ...synced!,
      isPrimary: email === ADMIN_EMAIL,
    };
    next();
  } catch (error) {
    console.error('Auth verification failed:', error);
    res.status(401).json({ error: 'Your session expired. Please sign in again.' });
  }
};

export const requireAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  await requireAuth(req, res, () => {
    if (!req.dbUser || req.dbUser.role !== 'admin') {
      res.status(403).json({
        error: 'Access is restricted to the 3 authorized Punarchakra admin fellows.',
      });
      return;
    }
    next();
  });
};
