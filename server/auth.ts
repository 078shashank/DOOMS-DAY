import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import type { NextFunction, Request, Response } from 'express';
import type { UserRole } from '../shared/types.ts';
import {
  buildCreateWrite,
  buildUpdateWrite,
  fsCommit,
  fsGetDoc,
  getFirebaseConfig,
} from './firestoreRest.ts';

export interface VerifiedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  idToken: string;
  role: UserRole;
  isAdmin: boolean;
}

declare global {
  namespace Express {
    interface Request {
      user?: VerifiedUser;
    }
  }
}

function getAdminAuth() {
  const cfg = getFirebaseConfig();
  const app = getApps().length ? getApp() : initializeApp({ projectId: cfg.projectId });
  return getAuth(app);
}

interface StoredUserDoc {
  uid?: string;
  email?: string;
  displayName?: string;
  role?: string;
  lastReplannedAt?: string;
}

/**
 * Ensures the signed-in user has a users/{uid} document with role: 'user' (never 'admin'),
 * and resolves whether their DB record has been manually elevated to role: 'admin'.
 */
export async function resolveUserRoleAndProfile(params: {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  idToken: string;
}): Promise<{ role: UserRole; isAdmin: boolean }> {
  const { uid, email, emailVerified, displayName, idToken } = params;
  if (!uid) return { role: 'user', isAdmin: false };

  try {
    const userDoc = await fsGetDoc<StoredUserDoc>(`users/${uid}`, idToken);

    if (!userDoc) {
      if (emailVerified) {
        try {
          await fsCommit(
            [
              buildCreateWrite(
                `users/${uid}`,
                {
                  uid,
                  email: email.slice(0, 254),
                  displayName: displayName.slice(0, 120),
                  role: 'user',
                  lastReplannedAt: new Date().toISOString(),
                },
                ['createdAt', 'updatedAt']
              ),
            ],
            idToken
          );
        } catch {
          // Handle race condition if another concurrent request just created users/{uid}
          const retryDoc = await fsGetDoc<StoredUserDoc>(`users/${uid}`, idToken).catch(() => null);
          const retryAdmin = emailVerified && retryDoc?.role === 'admin';
          return { role: retryAdmin ? 'admin' : 'user', isAdmin: retryAdmin };
        }
      }
      return { role: 'user', isAdmin: false };
    }

    // Backfill legacy user docs created before role/email fields existed (strictly as 'user')
    if (emailVerified && !userDoc.role) {
      try {
        await fsCommit(
          [
            buildUpdateWrite(
              `users/${uid}`,
              {
                role: 'user',
                email: (userDoc.email || email).slice(0, 254),
                displayName: (userDoc.displayName || displayName).slice(0, 120),
              },
              ['updatedAt']
            ),
          ],
          idToken
        );
      } catch {
        // Non-fatal if concurrent backfill succeeded
      }
      return { role: 'user', isAdmin: false };
    }

    // Backfill missing email on existing user doc without touching role
    if (emailVerified && !userDoc.email && email) {
      await fsCommit(
        [
          buildUpdateWrite(
            `users/${uid}`,
            {
              email: email.slice(0, 254),
            },
            ['updatedAt']
          ),
        ],
        idToken
      ).catch(() => {});
    }

    const isAdmin = emailVerified && userDoc.role === 'admin';
    return { role: isAdmin ? 'admin' : 'user', isAdmin };
  } catch {
    return { role: 'user', isAdmin: false };
  }
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token.length > 20 ? token : null;
}

export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const token = extractBearerToken(req);
  if (!token) {
    return next();
  }
  try {
    const decoded = await getAdminAuth().verifyIdToken(token);
    const email = decoded.email || '';
    const emailVerified = Boolean(decoded.email_verified);
    const displayName = decoded.name || email.split('@')[0] || 'User';
    const { role, isAdmin } = await resolveUserRoleAndProfile({
      uid: decoded.uid,
      email,
      emailVerified,
      displayName,
      idToken: token,
    });
    req.user = {
      uid: decoded.uid,
      email,
      emailVerified,
      displayName,
      idToken: token,
      role,
      isAdmin,
    };
  } catch {
    // Invalid token on optional route falls back to guest
  }
  return next();
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Sign in with Google first.' });
  }
  try {
    const decoded = await getAdminAuth().verifyIdToken(token);
    const email = decoded.email || '';
    const emailVerified = Boolean(decoded.email_verified);
    if (!emailVerified) {
      return res.status(401).json({ error: 'A verified email address is required.', code: 'EMAIL_UNVERIFIED' });
    }
    const displayName = decoded.name || email.split('@')[0] || 'User';
    const { role, isAdmin } = await resolveUserRoleAndProfile({
      uid: decoded.uid,
      email,
      emailVerified,
      displayName,
      idToken: token,
    });
    req.user = {
      uid: decoded.uid,
      email,
      emailVerified,
      displayName,
      idToken: token,
      role,
      isAdmin,
    };
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired Firebase ID token.' });
  }
}

export async function requireAdmin(req: Request, res: Response, next: NextFunction) {
  return requireAuth(req, res, () => {
    if (!req.user?.isAdmin) {
      return res.status(401).json({ error: 'Admin privileges required for this endpoint.', code: 'ADMIN_REQUIRED' });
    }
    return next();
  });
}

// Sliding-window rate limiter

interface RateWindow {
  timestamps: number[];
}

export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
}) {
  const store = new Map<string, RateWindow>();
  let lastCleanup = Date.now();

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    if (now - lastCleanup > options.windowMs * 2) {
      for (const [k, v] of store.entries()) {
        if (v.timestamps.length === 0 || now - v.timestamps[v.timestamps.length - 1] > options.windowMs) {
          store.delete(k);
        }
      }
      lastCleanup = now;
    }

    const actorKey = req.user?.uid || req.ip || 'anonymous';
    const key = `${options.keyPrefix}:${actorKey}`;
    const entry = store.get(key) || { timestamps: [] };
    entry.timestamps = entry.timestamps.filter((t) => now - t < options.windowMs);

    if (entry.timestamps.length >= options.maxRequests) {
      const oldest = entry.timestamps[0];
      const retryAfterSec = Math.max(1, Math.ceil((options.windowMs - (now - oldest)) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: 'Too many requests. Please wait before retrying.',
        retryAfterSec,
      });
    }

    entry.timestamps.push(now);
    store.set(key, entry);
    return next();
  };
}
