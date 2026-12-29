import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { consumerProfiles, users, auditLogs } from './schema.ts';

export async function getOrCreateConsumerProfile(userId: number, fallbackName: string) {
  try {
    const existing = await db
      .select()
      .from(consumerProfiles)
      .where(eq(consumerProfiles.userId, userId))
      .limit(1);
    if (existing.length > 0) return existing[0];

    const created = await db
      .insert(consumerProfiles)
      .values({
        userId,
        displayName: fallbackName,
      })
      .onConflictDoNothing()
      .returning();

    if (created.length > 0) return created[0];
    const refetch = await db
      .select()
      .from(consumerProfiles)
      .where(eq(consumerProfiles.userId, userId))
      .limit(1);
    return refetch[0];
  } catch (error) {
    console.error('Database consumer profile error:', error);
    throw new Error('Unable to load user profile.', { cause: error });
  }
}

export async function logAudit(
  actorUserId: number | null,
  action: string,
  entityType: string,
  entityId?: string | number | null,
  details?: Record<string, unknown>,
) {
  try {
    await db.insert(auditLogs).values({
      actorUserId,
      action,
      entityType,
      entityId: entityId != null ? String(entityId) : null,
      details: details ?? null,
    });
  } catch (error) {
    console.error('Audit log insert failed:', error);
  }
}

export async function updateUserRoleAndOnboarding(
  userId: number,
  role: 'consumer' | 'business' | 'admin',
  fullName?: string,
) {
  try {
    const [updated] = await db
      .update(users)
      .set({
        role,
        ...(fullName ? { fullName } : {}),
        onboardingCompleted: true,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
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
    return updated;
  } catch (error) {
    console.error('Database user update failed:', error);
    throw new Error('Unable to update account settings.', { cause: error });
  }
}
