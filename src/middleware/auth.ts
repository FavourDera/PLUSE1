import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';

export interface DbUser {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  role: string;
  avatarUrl: string | null;
  onboardingCompleted: boolean;
  isSuspended: boolean;
}

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  dbUser?: DbUser;
}

async function resolveAuth(req: AuthRequest): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return;

  const decoded = await adminAuth.verifyIdToken(token);
  req.firebaseUser = decoded;

  const existing = await db
    .select({
      id: users.id,
      uid: users.uid,
      email: users.email,
      fullName: users.fullName,
      role: users.role,
      avatarUrl: users.avatarUrl,
      onboardingCompleted: users.onboardingCompleted,
      isSuspended: users.isSuspended,
    })
    .from(users)
    .where(eq(users.uid, decoded.uid))
    .limit(1);

  if (existing.length > 0) {
    req.dbUser = existing[0];
  } else {
    const inserted = await db
      .insert(users)
      .values({
        uid: decoded.uid,
        email: decoded.email ?? '',
        fullName: decoded.name ?? (decoded.email ? decoded.email.split('@')[0] : 'PLUSE1 Member'),
        avatarUrl: decoded.picture ?? null,
        role: 'consumer',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: decoded.email ?? '',
          updatedAt: new Date(),
        },
      })
      .returning({
        id: users.id,
        uid: users.uid,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
        avatarUrl: users.avatarUrl,
        onboardingCompleted: users.onboardingCompleted,
        isSuspended: users.isSuspended,
      });
    req.dbUser = inserted[0];
  }
}

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    await resolveAuth(req);
  } catch (err) {
    // Public endpoints proceed anonymously if token is invalid/expired
    console.warn('Optional auth token ignored:', err instanceof Error ? err.message : err);
  }
  next();
};

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Please sign in to perform this action.' });
    return;
  }

  try {
    await resolveAuth(req);
    if (!req.dbUser) {
      res.status(401).json({ error: 'Unable to verify user session.' });
      return;
    }
    if (req.dbUser.isSuspended) {
      res.status(403).json({ error: 'Your account is currently suspended.' });
      return;
    }
    next();
  } catch (error) {
    console.error('Auth verification error:', error);
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
};

export const requireRole = (...allowedRoles: string[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.dbUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.dbUser.role)) {
      res.status(403).json({ error: 'You do not have permission for this action.' });
      return;
    }
    next();
  };
};
