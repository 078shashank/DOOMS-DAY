import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import type { UserRole } from '../shared/types.js';
import {
  buildCreateWrite,
  buildUpdateWrite,
  fsCommit,
  fsGetDoc,
  getFirebaseConfig,
} from './firestoreRest.js';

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

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

interface CertCache {
  certs: Record<string, string>;
  expiresAtMs: number;
}

let certCache: CertCache | null = null;

async function fetchGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  if (!forceRefresh && certCache && Date.now() < certCache.expiresAtMs) {
    return certCache.certs;
  }
  const res = await fetch(GOOGLE_CERTS_URL);
  if (!res.ok) {
    throw new Error(`Failed to fetch Firebase public certificates (${res.status}).`);
  }
  const certs = (await res.json()) as Record<string, string>;
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
  const ttlSec = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) : 3600;
  certCache = {
    certs,
    expiresAtMs: Date.now() + ttlSec * 1000,
  };
  return certs;
}

interface DecodedFirebaseJwt {
  uid: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const raw = Buffer.from(padded + '='.repeat(padLen), 'base64').toString('utf8');
  return JSON.parse(raw) as T;
}

async function verifyFirebaseIdToken(token: string): Promise<DecodedFirebaseJwt> {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed JWT.');
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported JWT algorithm or missing kid.');
  }

  let certs = await fetchGooglePublicCerts(false);
  let certPem = certs[header.kid];
  if (!certPem) {
    certs = await fetchGooglePublicCerts(true);
    certPem = certs[header.kid];
  }
  if (!certPem) {
    throw new Error('Unknown Firebase signing key.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();

  const sigPadded = sigB64.replace(/-/g, '+').replace(/_/g, '/');
  const sigPadLen = (4 - (sigPadded.length % 4)) % 4;
  const signatureBuf = Buffer.from(sigPadded + '='.repeat(sigPadLen), 'base64');

  if (!verifier.verify(certPem, signatureBuf)) {
    throw new Error('Invalid Firebase ID token signature.');
  }

  const payload = decodeBase64UrlJson<{
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
  }>(payloadB64);

  const cfg = getFirebaseConfig();
  const projectId = cfg.projectId;
  const nowSec = Math.floor(Date.now() / 1000);

  if (!projectId || payload.aud !== projectId) {
    throw new Error('Invalid Firebase token audience.');
  }
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error('Invalid Firebase token issuer.');
  }
  if (typeof payload.sub !== 'string' || payload.sub.length === 0 || payload.sub.length > 128) {
    throw new Error('Invalid Firebase token subject.');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Firebase token expired.');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Invalid Firebase token issued-at time.');
  }
  if (typeof payload.auth_time === 'number' && payload.auth_time > nowSec + 300) {
    throw new Error('Invalid Firebase token auth_time.');
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : undefined,
    email_verified: Boolean(payload.email_verified),
    name: typeof payload.name === 'string' ? payload.name : undefined,
  };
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
    const decoded = await verifyFirebaseIdToken(token);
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
    const decoded = await verifyFirebaseIdToken(token);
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
