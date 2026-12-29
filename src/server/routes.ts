import { Router } from 'express';
import { and, count, desc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  audioSubmissions,
  auditLogs,
  businesses,
  businessMembers,
  businessUpdates,
  businessVerifications,
  comments,
  consumerProfiles,
  customerOpinions,
  externalIntegrations,
  follows,
  importedReviews,
  moderationReports,
  notifications,
  opinionReassessments,
  pollOptions,
  pollResponses,
  polls,
  posts,
  reactions,
  subscriptions,
  topics,
  users,
} from '../db/schema.ts';
import { getOrCreateConsumerProfile, logAudit, updateUserRoleAndOnboarding } from '../db/users.ts';
import { optionalAuth, requireAuth, requireRole, type AuthRequest } from '../middleware/auth.ts';
import {
  answerAssistantQuestion,
  classifyFeedbackSentiment,
  transcribeAudioFeedback,
} from './gemini.ts';
import { seedSampleNetwork } from './seed-data.ts';

export const apiRouter = Router();

function toSlug(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) || `biz-${Date.now()}`
  );
}

async function isBusinessManager(userId: number, businessId: number, userRole: string): Promise<boolean> {
  if (userRole === 'admin') return true;
  const [biz] = await db
    .select({ ownerUserId: businesses.ownerUserId })
    .from(businesses)
    .where(eq(businesses.id, businessId))
    .limit(1);
  if (biz?.ownerUserId === userId) return true;
  const membership = await db
    .select({ id: businessMembers.id })
    .from(businessMembers)
    .where(and(eq(businessMembers.businessId, businessId), eq(businessMembers.userId, userId)))
    .limit(1);
  return membership.length > 0;
}

// Health check
apiRouter.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'PLUSE1 API', timestamp: new Date().toISOString() });
});

// Explicit idempotent sample pilot bootstrap
apiRouter.post('/bootstrap/seed', async (_req, res) => {
  try {
    const result = await seedSampleNetwork();
    res.json(result);
  } catch (error) {
    console.error('Seed error:', error);
    res.status(500).json({ error: 'Unable to initialize sample pilot network.' });
  }
});

// Current authenticated user + profile + owned businesses + counts
apiRouter.get('/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const profile = await getOrCreateConsumerProfile(user.id, user.fullName || user.email);

    const ownedBiz = await db
      .select()
      .from(businesses)
      .where(eq(businesses.ownerUserId, user.id))
      .orderBy(desc(businesses.createdAt));

    const memberRows = await db
      .select({ businessId: businessMembers.businessId })
      .from(businessMembers)
      .where(eq(businessMembers.userId, user.id));

    const ownedIds = new Set(ownedBiz.map((b) => b.id));
    const extraIds = memberRows.map((m) => m.businessId).filter((id) => !ownedIds.has(id));
    let extraBiz: typeof ownedBiz = [];
    if (extraIds.length > 0) {
      extraBiz = await db.select().from(businesses).where(inArray(businesses.id, extraIds));
    }

    const [{ unread }] = await db
      .select({ unread: count() })
      .from(notifications)
      .where(and(eq(notifications.userId, user.id), eq(notifications.isRead, false)));

    const [{ pending }] = await db
      .select({ pending: count() })
      .from(opinionReassessments)
      .where(
        and(
          eq(opinionReassessments.consumerUserId, user.id),
          eq(opinionReassessments.status, 'pending'),
        ),
      );

    res.json({
      user,
      profile,
      businesses: [...ownedBiz, ...extraBiz],
      unreadNotifications: unread ?? 0,
      pendingReassessments: pending ?? 0,
    });
  } catch (error) {
    console.error('GET /api/me error:', error);
    res.status(500).json({ error: 'Failed to load account.' });
  }
});

const onboardingSchema = z.object({
  role: z.enum(['consumer', 'business']),
  fullName: z.string().trim().min(1).max(120).optional(),
  bio: z.string().max(400).optional(),
  location: z.string().max(120).optional(),
  interests: z.array(z.string().max(40)).max(12).optional(),
  allowIdentifiableFeedback: z.boolean().optional(),
  reassessmentFrequency: z.enum(['weekly', 'monthly', 'updates_only', 'paused']).optional(),
});

apiRouter.patch('/me/onboarding', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = onboardingSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid onboarding details.' });
      return;
    }
    const { role, fullName, bio, location, interests, allowIdentifiableFeedback, reassessmentFrequency } =
      parsed.data;
    const updatedUser = await updateUserRoleAndOnboarding(req.dbUser!.id, role, fullName);
    await getOrCreateConsumerProfile(req.dbUser!.id, updatedUser.fullName);

    await db
      .update(consumerProfiles)
      .set({
        ...(fullName ? { displayName: fullName } : {}),
        ...(bio !== undefined ? { bio } : {}),
        ...(location !== undefined ? { location } : {}),
        ...(interests !== undefined ? { interests } : {}),
        ...(allowIdentifiableFeedback !== undefined ? { allowIdentifiableFeedback } : {}),
        ...(reassessmentFrequency !== undefined ? { reassessmentFrequency } : {}),
        updatedAt: new Date(),
      })
      .where(eq(consumerProfiles.userId, req.dbUser!.id));

    await logAudit(req.dbUser!.id, 'onboarding_completed', 'user', req.dbUser!.id, { role });
    res.json({ user: updatedUser });
  } catch (error) {
    console.error('PATCH /api/me/onboarding error:', error);
    res.status(500).json({ error: 'Failed to save onboarding settings.' });
  }
});

const privacySchema = z.object({
  displayName: z.string().trim().min(1).max(120).optional(),
  bio: z.string().max(400).optional(),
  location: z.string().max(120).optional(),
  allowIdentifiableFeedback: z.boolean().optional(),
  reassessmentFrequency: z.enum(['weekly', 'monthly', 'updates_only', 'paused']).optional(),
  notifyUpdates: z.boolean().optional(),
  notifyReassessments: z.boolean().optional(),
});

apiRouter.patch('/me/privacy', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = privacySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid privacy preferences.' });
      return;
    }
    await getOrCreateConsumerProfile(req.dbUser!.id, req.dbUser!.fullName);
    const [updated] = await db
      .update(consumerProfiles)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(consumerProfiles.userId, req.dbUser!.id))
      .returning();

    if (parsed.data.displayName) {
      await db
        .update(users)
        .set({ fullName: parsed.data.displayName, updatedAt: new Date() })
        .where(eq(users.id, req.dbUser!.id));
    }

    await logAudit(req.dbUser!.id, 'privacy_updated', 'consumer_profile', req.dbUser!.id);
    res.json({ profile: updated });
  } catch (error) {
    console.error('PATCH /api/me/privacy error:', error);
    res.status(500).json({ error: 'Failed to update privacy settings.' });
  }
});

// Privacy & NDPA personal data deletion workflow (anonymizes historical opinions while removing PII)
apiRouter.delete('/me/data', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    await db
      .update(customerOpinions)
      .set({
        consumerUserId: null,
        consumerLabel: 'Deleted Account',
        isAnonymous: true,
      })
      .where(eq(customerOpinions.consumerUserId, userId));

    await db.delete(follows).where(eq(follows.userId, userId));
    await db.delete(notifications).where(eq(notifications.userId, userId));
    await db.delete(opinionReassessments).where(eq(opinionReassessments.consumerUserId, userId));
    await db.delete(audioSubmissions).where(eq(audioSubmissions.userId, userId));
    await db
      .update(consumerProfiles)
      .set({
        displayName: 'Deleted Member',
        bio: '',
        location: '',
        interests: [],
        allowIdentifiableFeedback: false,
        notifyUpdates: false,
        notifyReassessments: false,
        updatedAt: new Date(),
      })
      .where(eq(consumerProfiles.userId, userId));
    await db
      .update(users)
      .set({
        fullName: 'Deleted Member',
        avatarUrl: null,
        deletedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));

    await logAudit(userId, 'personal_data_deleted', 'user', userId);
    res.json({ ok: true, message: 'Personal profile data deleted and historical records anonymized.' });
  } catch (error) {
    console.error('DELETE /api/me/data error:', error);
    res.status(500).json({ error: 'Failed to complete personal data deletion.' });
  }
});

// Discover businesses
apiRouter.get('/businesses', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const search = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const industry = typeof req.query.industry === 'string' ? req.query.industry.trim() : '';

    const allBiz = await db.select().from(businesses).orderBy(desc(businesses.createdAt));

    const followerRows = await db
      .select({ businessId: follows.businessId, total: count() })
      .from(follows)
      .groupBy(follows.businessId);
    const followerMap = new Map(followerRows.map((r) => [r.businessId, Number(r.total)]));

    const opinionRows = await db
      .select({
        businessId: customerOpinions.businessId,
        sentiment: customerOpinions.sentiment,
        total: count(),
      })
      .from(customerOpinions)
      .groupBy(customerOpinions.businessId, customerOpinions.sentiment);

    const opinionStats = new Map<number, { pos: number; neu: number; neg: number; total: number }>();
    for (const r of opinionRows) {
      const curr = opinionStats.get(r.businessId) ?? { pos: 0, neu: 0, neg: 0, total: 0 };
      const n = Number(r.total);
      curr.total += n;
      if (r.sentiment === 'positive') curr.pos += n;
      else if (r.sentiment === 'negative') curr.neg += n;
      else curr.neu += n;
      opinionStats.set(r.businessId, curr);
    }

    const userFollowSet = new Set<number>();
    if (req.dbUser) {
      const myFollows = await db
        .select({ businessId: follows.businessId })
        .from(follows)
        .where(eq(follows.userId, req.dbUser.id));
      for (const f of myFollows) userFollowSet.add(f.businessId);
    }

    const filtered = allBiz
      .filter((b) => {
        if (industry && industry !== 'All' && b.industry !== industry) return false;
        if (search) {
          const hay = `${b.name} ${b.description} ${b.industry} ${b.category} ${b.location}`.toLowerCase();
          return hay.includes(search);
        }
        return true;
      })
      .map((b) => {
        const stats = opinionStats.get(b.id) ?? { pos: 0, neu: 0, neg: 0, total: 0 };
        return {
          ...b,
          followerCount: followerMap.get(b.id) ?? 0,
          isFollowing: userFollowSet.has(b.id),
          opinionSummary: {
            sampleSize: stats.total,
            positivePct: stats.total ? Math.round((stats.pos / stats.total) * 100) : 0,
            neutralPct: stats.total ? Math.round((stats.neu / stats.total) * 100) : 0,
            negativePct: stats.total ? Math.round((stats.neg / stats.total) * 100) : 0,
          },
        };
      });

    res.json({ businesses: filtered });
  } catch (error) {
    console.error('GET /api/businesses error:', error);
    res.status(500).json({ error: 'Failed to load businesses.' });
  }
});

// Single business detail
apiRouter.get('/businesses/:id', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const bizId = Number(req.params.id);
    if (!Number.isInteger(bizId)) {
      res.status(400).json({ error: 'Invalid business ID.' });
      return;
    }
    const [biz] = await db.select().from(businesses).where(eq(businesses.id, bizId)).limit(1);
    if (!biz) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }

    const [bizTopics, bizUpdates, bizPosts, bizPolls, followerCountRow, followCheck, recentOpinions] =
      await Promise.all([
        db.select().from(topics).where(eq(topics.businessId, bizId)).orderBy(topics.name),
        db
          .select()
          .from(businessUpdates)
          .where(eq(businessUpdates.businessId, bizId))
          .orderBy(desc(businessUpdates.publishedAt)),
        db
          .select()
          .from(posts)
          .where(and(eq(posts.businessId, bizId), eq(posts.moderationStatus, 'active')))
          .orderBy(desc(posts.isPinned), desc(posts.createdAt)),
        db
          .select()
          .from(polls)
          .where(eq(polls.businessId, bizId))
          .orderBy(desc(polls.createdAt)),
        db.select({ total: count() }).from(follows).where(eq(follows.businessId, bizId)),
        req.dbUser
          ? db
              .select({ id: follows.id })
              .from(follows)
              .where(and(eq(follows.userId, req.dbUser.id), eq(follows.businessId, bizId)))
              .limit(1)
          : Promise.resolve([]),
        db
          .select()
          .from(customerOpinions)
          .where(eq(customerOpinions.businessId, bizId))
          .orderBy(desc(customerOpinions.createdAt))
          .limit(30),
      ]);

    const safeOpinions = recentOpinions.map((o) => ({
      id: o.id,
      businessId: o.businessId,
      topicId: o.topicId,
      businessUpdateId: o.businessUpdateId,
      audioSubmissionId: o.audioSubmissionId,
      consumerLabel: o.isAnonymous ? 'Anonymous Customer' : o.consumerLabel,
      questionOrStatement: o.questionOrStatement,
      responseText: o.responseText,
      sentiment: o.sentiment,
      sentimentConfidence: o.sentimentConfidence,
      sourceMethod: o.sourceMethod,
      sourceOrigin: o.sourceOrigin,
      relatedFeature: o.relatedFeature,
      reasonTag: o.reasonTag,
      reassessmentStatus: o.reassessmentStatus,
      isSeeded: o.isSeeded,
      createdAt: o.createdAt,
    }));

    const canManage = req.dbUser
      ? await isBusinessManager(req.dbUser.id, bizId, req.dbUser.role)
      : false;

    res.json({
      business: {
        ...biz,
        followerCount: Number(followerCountRow[0]?.total ?? 0),
        isFollowing: followCheck.length > 0,
        canManage,
      },
      topics: bizTopics,
      updates: bizUpdates,
      posts: bizPosts,
      polls: bizPolls,
      opinions: safeOpinions,
    });
  } catch (error) {
    console.error('GET /api/businesses/:id error:', error);
    res.status(500).json({ error: 'Failed to load business profile.' });
  }
});

const createBusinessSchema = z.object({
  name: z.string().trim().min(2).max(100),
  tagline: z.string().trim().max(160).optional(),
  description: z.string().trim().min(10).max(1000),
  industry: z.string().trim().min(2).max(60),
  category: z.string().trim().min(2).max(60),
  location: z.string().trim().max(120).optional(),
  website: z.string().trim().max(240).optional(),
  productsSummary: z.array(z.string().trim().max(60)).max(8).optional(),
  initialTopics: z.array(z.string().trim().min(2).max(60)).max(6).optional(),
});

apiRouter.post('/businesses', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = createBusinessSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete all required business fields.' });
      return;
    }
    const data = parsed.data;
    const baseSlug = toSlug(data.name);
    const slug = `${baseSlug}-${Math.floor(Math.random() * 900 + 100)}`;
    const initials = data.name
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('') || 'B';

    // Always starts unverified — never auto-verify on registration!
    const [created] = await db
      .insert(businesses)
      .values({
        slug,
        ownerUserId: req.dbUser!.id,
        name: data.name,
        tagline: data.tagline ?? '',
        description: data.description,
        industry: data.industry,
        category: data.category,
        location: data.location || 'Global',
        website: data.website || null,
        logoInitials: initials,
        accentColor: '#101C2C',
        productsSummary: data.productsSummary ?? [],
        verificationStatus: 'unverified',
        subscriptionPlan: 'free',
        isSeeded: false,
      })
      .returning();

    await db.insert(businessMembers).values({
      businessId: created.id,
      userId: req.dbUser!.id,
      role: 'owner',
    });

    await db.insert(subscriptions).values({
      businessId: created.id,
      plan: 'free',
      billingCycle: 'monthly',
      currency: 'USD',
      amountCents: 0,
      provider: 'pluse1_billing',
      status: 'active',
    });

    await db.insert(externalIntegrations).values([
      {
        businessId: created.id,
        provider: 'csv_import',
        displayName: 'CSV Review Upload',
        status: 'not_connected',
        configSummary: 'Upload CSV exports of external app reviews.',
      },
      {
        businessId: created.id,
        provider: 'google_play',
        displayName: 'Google Play Console',
        status: 'not_connected',
        configSummary: 'Requires authorized Play Developer API setup.',
      },
      {
        businessId: created.id,
        provider: 'website_widget',
        displayName: 'Website Feedback Widget',
        status: 'not_connected',
        configSummary: 'Consent-based first-party web feedback snippet.',
      },
    ]);

    const topicNames = data.initialTopics?.length
      ? data.initialTopics
      : ['Pricing', 'Product Quality', 'Customer Support'];
    for (const tName of topicNames) {
      await db
        .insert(topics)
        .values({
          businessId: created.id,
          name: tName,
          slug: toSlug(tName),
          description: `Customer feedback regarding ${tName}.`,
        })
        .onConflictDoNothing();
    }

    await updateUserRoleAndOnboarding(req.dbUser!.id, 'business');
    await logAudit(req.dbUser!.id, 'business_registered', 'business', created.id, { name: data.name });

    res.status(201).json({ business: created });
  } catch (error) {
    console.error('POST /api/businesses error:', error);
    res.status(500).json({ error: 'Failed to create business profile.' });
  }
});

// Follow / Unfollow
apiRouter.post('/businesses/:id/follow', requireAuth, async (req: AuthRequest, res) => {
  try {
    const bizId = Number(req.params.id);
    if (!Number.isInteger(bizId)) {
      res.status(400).json({ error: 'Invalid business ID.' });
      return;
    }
    await db
      .insert(follows)
      .values({ userId: req.dbUser!.id, businessId: bizId })
      .onConflictDoNothing();
    res.json({ following: true });
  } catch (error) {
    console.error('POST follow error:', error);
    res.status(500).json({ error: 'Failed to follow business.' });
  }
});

apiRouter.delete('/businesses/:id/follow', requireAuth, async (req: AuthRequest, res) => {
  try {
    const bizId = Number(req.params.id);
    await db
      .delete(follows)
      .where(and(eq(follows.userId, req.dbUser!.id), eq(follows.businessId, bizId)));
    res.json({ following: false });
  } catch (error) {
    console.error('DELETE follow error:', error);
    res.status(500).json({ error: 'Failed to unfollow business.' });
  }
});

// Verification submission -> sets status to 'pending' (never auto-verifies!)
const verificationSchema = z.object({
  registrationNumber: z.string().trim().min(3).max(80),
  jurisdiction: z.string().trim().min(2).max(120),
  documentSummary: z.string().trim().min(10).max(800),
  websiteDomain: z.string().trim().max(180).optional(),
});

apiRouter.post('/businesses/:id/verification', requireAuth, async (req: AuthRequest, res) => {
  try {
    const bizId = Number(req.params.id);
    const allowed = await isBusinessManager(req.dbUser!.id, bizId, req.dbUser!.role);
    if (!allowed) {
      res.status(403).json({ error: 'Only authorized business managers can submit verification.' });
      return;
    }
    const parsed = verificationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete all verification fields.' });
      return;
    }
    const [submission] = await db
      .insert(businessVerifications)
      .values({
        businessId: bizId,
        ...parsed.data,
        status: 'pending',
      })
      .returning();

    await db
      .update(businesses)
      .set({ verificationStatus: 'pending', updatedAt: new Date() })
      .where(eq(businesses.id, bizId));

    await logAudit(req.dbUser!.id, 'verification_submitted', 'business', bizId, {
      registrationNumber: parsed.data.registrationNumber,
    });
    res.status(201).json({ verification: submission, status: 'pending' });
  } catch (error) {
    console.error('POST verification error:', error);
    res.status(500).json({ error: 'Failed to submit verification application.' });
  }
});

// Create topic
apiRouter.post('/businesses/:id/topics', requireAuth, async (req: AuthRequest, res) => {
  try {
    const bizId = Number(req.params.id);
    const allowed = await isBusinessManager(req.dbUser!.id, bizId, req.dbUser!.role);
    if (!allowed) {
      res.status(403).json({ error: 'Permission denied.' });
      return;
    }
    const schema = z.object({
      name: z.string().trim().min(2).max(60),
      description: z.string().trim().max(240).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid topic name.' });
      return;
    }
    const [created] = await db
      .insert(topics)
      .values({
        businessId: bizId,
        name: parsed.data.name,
        slug: toSlug(parsed.data.name),
        description: parsed.data.description ?? '',
      })
      .returning();
    res.status(201).json({ topic: created });
  } catch (error) {
    console.error('POST topic error:', error);
    res.status(500).json({ error: 'Failed to create topic (may already exist).' });
  }
});

// Business Update + Longitudinal Reassessment Trigger!
const updateSchema = z.object({
  topicId: z.number().int().positive().nullable().optional(),
  title: z.string().trim().min(3).max(160),
  summary: z.string().trim().min(10).max(1200),
  updateType: z.enum(['pricing', 'feature', 'policy', 'service', 'product']),
  versionLabel: z.string().trim().max(40).optional(),
  triggersReassessment: z.boolean().default(true),
  reassessmentPrompt: z.string().trim().max(320).optional(),
});

apiRouter.post('/businesses/:id/updates', requireAuth, async (req: AuthRequest, res) => {
  try {
    const bizId = Number(req.params.id);
    const allowed = await isBusinessManager(req.dbUser!.id, bizId, req.dbUser!.role);
    if (!allowed) {
      res.status(403).json({ error: 'Only business managers can publish updates.' });
      return;
    }
    const parsed = updateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide a valid title and summary.' });
      return;
    }

    const promptText =
      parsed.data.reassessmentPrompt?.trim() ||
      `Following our update "${parsed.data.title}", has your opinion changed?`;

    const [created] = await db
      .insert(businessUpdates)
      .values({
        businessId: bizId,
        topicId: parsed.data.topicId ?? null,
        authorUserId: req.dbUser!.id,
        title: parsed.data.title,
        summary: parsed.data.summary,
        updateType: parsed.data.updateType,
        versionLabel: parsed.data.versionLabel || null,
        triggersReassessment: parsed.data.triggersReassessment,
        reassessmentPrompt: promptText,
      })
      .returning();

    // Also create a public announcement post so followers see it in the feed
    await db.insert(posts).values({
      businessId: bizId,
      authorUserId: req.dbUser!.id,
      topicId: parsed.data.topicId ?? null,
      businessUpdateId: created.id,
      postType: parsed.data.updateType === 'policy' ? 'policy_change' : 'feature_release',
      title: parsed.data.title,
      body: parsed.data.summary,
      isPinned: false,
    });

    // Identify prior opinions on matching topic (or business) and create reassessment requests
    let triggeredCount = 0;
    if (parsed.data.triggersReassessment) {
      const priorQuery = parsed.data.topicId
        ? and(
            eq(customerOpinions.businessId, bizId),
            eq(customerOpinions.topicId, parsed.data.topicId),
          )
        : eq(customerOpinions.businessId, bizId);

      const priorOpinions = await db
        .select()
        .from(customerOpinions)
        .where(priorQuery)
        .orderBy(desc(customerOpinions.createdAt));

      const seenConsumers = new Set<number>();
      for (const op of priorOpinions) {
        if (!op.consumerUserId || seenConsumers.has(op.consumerUserId)) continue;
        seenConsumers.add(op.consumerUserId);

        await db.insert(opinionReassessments).values({
          previousOpinionId: op.id,
          consumerUserId: op.consumerUserId,
          businessId: bizId,
          topicId: op.topicId,
          businessUpdateId: created.id,
          promptText,
          status: 'pending',
          previousSentiment: op.sentiment,
        });

        await db
          .update(customerOpinions)
          .set({ reassessmentStatus: 'requested' })
          .where(eq(customerOpinions.id, op.id));

        await db.insert(notifications).values({
          userId: op.consumerUserId,
          type: 'reassessment_request',
          title: `Update: ${parsed.data.title}`,
          body: promptText,
          linkTab: 'opinions',
          relatedId: created.id,
        });

        triggeredCount += 1;
      }
    }

    await logAudit(req.dbUser!.id, 'business_update_published', 'business_update', created.id, {
      triggeredReassessments: triggeredCount,
    });

    res.status(201).json({ update: created, triggeredReassessments: triggeredCount });
  } catch (error) {
    console.error('POST update error:', error);
    res.status(500).json({ error: 'Failed to publish business update.' });
  }
});

// Social feed
apiRouter.get('/feed', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const filter = typeof req.query.filter === 'string' ? req.query.filter : 'all';

    let followedIds: number[] = [];
    if (req.dbUser) {
      const fRows = await db
        .select({ businessId: follows.businessId })
        .from(follows)
        .where(eq(follows.userId, req.dbUser.id));
      followedIds = fRows.map((r) => r.businessId);
    }

    const allPosts = await db
      .select({
        id: posts.id,
        businessId: posts.businessId,
        topicId: posts.topicId,
        businessUpdateId: posts.businessUpdateId,
        postType: posts.postType,
        title: posts.title,
        body: posts.body,
        isPinned: posts.isPinned,
        createdAt: posts.createdAt,
        businessName: businesses.name,
        businessInitials: businesses.logoInitials,
        businessAccent: businesses.accentColor,
        businessVerification: businesses.verificationStatus,
        businessIndustry: businesses.industry,
        businessIsSeeded: businesses.isSeeded,
      })
      .from(posts)
      .innerJoin(businesses, eq(posts.businessId, businesses.id))
      .where(eq(posts.moderationStatus, 'active'))
      .orderBy(desc(posts.isPinned), desc(posts.createdAt))
      .limit(50);

    const filtered = allPosts.filter((p) => {
      if (filter === 'following') return followedIds.includes(p.businessId);
      if (filter === 'announcements')
        return p.postType === 'announcement' || p.postType === 'feature_release' || p.postType === 'policy_change';
      if (filter === 'questions') return p.postType === 'question';
      return true;
    });

    const postIds = filtered.map((p) => p.id);
    const commentCounts = new Map<number, number>();
    const reactionCounts = new Map<number, number>();
    const myReactions = new Map<number, string>();

    if (postIds.length > 0) {
      const cRows = await db
        .select({ postId: comments.postId, total: count() })
        .from(comments)
        .where(inArray(comments.postId, postIds))
        .groupBy(comments.postId);
      for (const r of cRows) commentCounts.set(r.postId, Number(r.total));

      const rRows = await db
        .select({ postId: reactions.postId, total: count() })
        .from(reactions)
        .where(inArray(reactions.postId, postIds))
        .groupBy(reactions.postId);
      for (const r of rRows) reactionCounts.set(r.postId, Number(r.total));

      if (req.dbUser) {
        const myR = await db
          .select({ postId: reactions.postId, reactionType: reactions.reactionType })
          .from(reactions)
          .where(and(inArray(reactions.postId, postIds), eq(reactions.userId, req.dbUser.id)));
        for (const r of myR) myReactions.set(r.postId, r.reactionType);
      }
    }

    res.json({
      posts: filtered.map((p) => ({
        ...p,
        commentCount: commentCounts.get(p.id) ?? 0,
        reactionCount: reactionCounts.get(p.id) ?? 0,
        myReaction: myReactions.get(p.id) ?? null,
      })),
    });
  } catch (error) {
    console.error('GET /api/feed error:', error);
    res.status(500).json({ error: 'Failed to load community feed.' });
  }
});

// Create post
const postSchema = z.object({
  businessId: z.number().int().positive(),
  topicId: z.number().int().positive().nullable().optional(),
  postType: z.enum(['announcement', 'feature_release', 'question', 'improvement', 'policy_change', 'public_response']),
  title: z.string().trim().min(3).max(160),
  body: z.string().trim().min(10).max(2000),
});

apiRouter.post('/posts', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = postSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide a valid title and post body.' });
      return;
    }
    const allowed = await isBusinessManager(req.dbUser!.id, parsed.data.businessId, req.dbUser!.role);
    if (!allowed) {
      res.status(403).json({ error: 'Only authorized business team members can publish posts.' });
      return;
    }
    const [created] = await db
      .insert(posts)
      .values({
        businessId: parsed.data.businessId,
        authorUserId: req.dbUser!.id,
        topicId: parsed.data.topicId ?? null,
        postType: parsed.data.postType,
        title: parsed.data.title,
        body: parsed.data.body,
      })
      .returning();

    res.status(201).json({ post: created });
  } catch (error) {
    console.error('POST /api/posts error:', error);
    res.status(500).json({ error: 'Failed to publish post.' });
  }
});

// Post thread details
apiRouter.get('/posts/:id', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const postId = Number(req.params.id);
    if (!Number.isInteger(postId)) {
      res.status(400).json({ error: 'Invalid post ID.' });
      return;
    }
    const [postRow] = await db
      .select({
        id: posts.id,
        businessId: posts.businessId,
        topicId: posts.topicId,
        postType: posts.postType,
        title: posts.title,
        body: posts.body,
        createdAt: posts.createdAt,
        businessName: businesses.name,
        businessInitials: businesses.logoInitials,
        businessVerification: businesses.verificationStatus,
      })
      .from(posts)
      .innerJoin(businesses, eq(posts.businessId, businesses.id))
      .where(eq(posts.id, postId))
      .limit(1);

    if (!postRow) {
      res.status(404).json({ error: 'Discussion not found.' });
      return;
    }

    const threadComments = await db
      .select({
        id: comments.id,
        body: comments.body,
        isOfficialResponse: comments.isOfficialResponse,
        createdAt: comments.createdAt,
        authorName: users.fullName,
        authorRole: users.role,
      })
      .from(comments)
      .innerJoin(users, eq(comments.userId, users.id))
      .where(and(eq(comments.postId, postId), eq(comments.moderationStatus, 'active')))
      .orderBy(comments.createdAt);

    res.json({ post: postRow, comments: threadComments });
  } catch (error) {
    console.error('GET /api/posts/:id error:', error);
    res.status(500).json({ error: 'Failed to load discussion.' });
  }
});

// Add comment
apiRouter.post('/posts/:id/comments', requireAuth, async (req: AuthRequest, res) => {
  try {
    const postId = Number(req.params.id);
    const schema = z.object({ body: z.string().trim().min(2).max(1200) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Comment cannot be empty.' });
      return;
    }
    const [postRow] = await db.select().from(posts).where(eq(posts.id, postId)).limit(1);
    if (!postRow) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }
    const official = await isBusinessManager(req.dbUser!.id, postRow.businessId, req.dbUser!.role);
    const [created] = await db
      .insert(comments)
      .values({
        postId,
        userId: req.dbUser!.id,
        body: parsed.data.body,
        isOfficialResponse: official,
      })
      .returning();

    res.status(201).json({
      comment: {
        ...created,
        authorName: req.dbUser!.fullName || req.dbUser!.email,
        authorRole: req.dbUser!.role,
      },
    });
  } catch (error) {
    console.error('POST comment error:', error);
    res.status(500).json({ error: 'Failed to post comment.' });
  }
});

// Toggle reaction
apiRouter.post('/posts/:id/reactions', requireAuth, async (req: AuthRequest, res) => {
  try {
    const postId = Number(req.params.id);
    const schema = z.object({ reactionType: z.enum(['like', 'helpful', 'agree', 'concern']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid reaction.' });
      return;
    }
    const existing = await db
      .select()
      .from(reactions)
      .where(and(eq(reactions.postId, postId), eq(reactions.userId, req.dbUser!.id)))
      .limit(1);

    if (existing.length > 0 && existing[0].reactionType === parsed.data.reactionType) {
      await db.delete(reactions).where(eq(reactions.id, existing[0].id));
      res.json({ active: null });
      return;
    }
    await db
      .insert(reactions)
      .values({
        postId,
        userId: req.dbUser!.id,
        reactionType: parsed.data.reactionType,
      })
      .onConflictDoUpdate({
        target: [reactions.postId, reactions.userId],
        set: { reactionType: parsed.data.reactionType },
      });

    res.json({ active: parsed.data.reactionType });
  } catch (error) {
    console.error('POST reaction error:', error);
    res.status(500).json({ error: 'Failed to save reaction.' });
  }
});

// Moderation report
apiRouter.post('/reports', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      targetType: z.enum(['post', 'comment', 'business']),
      targetId: z.number().int().positive(),
      reason: z.string().trim().min(5).max(500),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please explain why you are reporting this item.' });
      return;
    }
    const [created] = await db
      .insert(moderationReports)
      .values({
        reporterUserId: req.dbUser!.id,
        ...parsed.data,
      })
      .returning();
    res.status(201).json({ report: created });
  } catch (error) {
    console.error('POST report error:', error);
    res.status(500).json({ error: 'Failed to submit report.' });
  }
});

// Polls list
apiRouter.get('/polls', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const bizFilter = req.query.businessId ? Number(req.query.businessId) : null;
    const rows = await db
      .select({
        id: polls.id,
        businessId: polls.businessId,
        topicId: polls.topicId,
        title: polls.title,
        description: polls.description,
        pollType: polls.pollType,
        isAnonymous: polls.isAnonymous,
        resultsVisibility: polls.resultsVisibility,
        status: polls.status,
        endsAt: polls.endsAt,
        createdAt: polls.createdAt,
        businessName: businesses.name,
        businessInitials: businesses.logoInitials,
        businessVerification: businesses.verificationStatus,
      })
      .from(polls)
      .innerJoin(businesses, eq(polls.businessId, businesses.id))
      .orderBy(desc(polls.createdAt));

    const scoped = bizFilter ? rows.filter((p) => p.businessId === bizFilter) : rows;
    const ids = scoped.map((p) => p.id);

    const optionsByPoll = new Map<number, { id: number; label: string; votes: number }[]>();
    const totalByPoll = new Map<number, number>();
    const myVoteByPoll = new Map<number, number[]>();

    if (ids.length > 0) {
      const optRows = await db
        .select()
        .from(pollOptions)
        .where(inArray(pollOptions.pollId, ids))
        .orderBy(pollOptions.sortOrder);

      const respRows = await db
        .select()
        .from(pollResponses)
        .where(inArray(pollResponses.pollId, ids));

      const voteCounter = new Map<number, number>();
      for (const r of respRows) {
        totalByPoll.set(r.pollId, (totalByPoll.get(r.pollId) ?? 0) + 1);
        for (const oid of r.optionIds) {
          voteCounter.set(oid, (voteCounter.get(oid) ?? 0) + 1);
        }
        if (req.dbUser && r.userId === req.dbUser.id) {
          myVoteByPoll.set(r.pollId, r.optionIds);
        }
      }

      for (const opt of optRows) {
        const list = optionsByPoll.get(opt.pollId) ?? [];
        list.push({ id: opt.id, label: opt.label, votes: voteCounter.get(opt.id) ?? 0 });
        optionsByPoll.set(opt.pollId, list);
      }
    }

    res.json({
      polls: scoped.map((p) => ({
        ...p,
        options: optionsByPoll.get(p.id) ?? [],
        totalResponses: totalByPoll.get(p.id) ?? 0,
        hasVoted: myVoteByPoll.has(p.id),
        myOptionIds: myVoteByPoll.get(p.id) ?? [],
      })),
    });
  } catch (error) {
    console.error('GET /api/polls error:', error);
    res.status(500).json({ error: 'Failed to load polls.' });
  }
});

// Create poll
apiRouter.post('/polls', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      businessId: z.number().int().positive(),
      topicId: z.number().int().positive().nullable().optional(),
      title: z.string().trim().min(5).max(160),
      description: z.string().trim().min(5).max(600),
      pollType: z.enum(['single_choice', 'multiple_choice', 'rating', 'satisfaction', 'feature_request']),
      isAnonymous: z.boolean().default(false),
      resultsVisibility: z.enum(['always', 'after_vote', 'closed']).default('after_vote'),
      options: z.array(z.string().trim().min(1).max(120)).min(2).max(8),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a title, description, and at least 2 poll options.' });
      return;
    }
    const allowed = await isBusinessManager(req.dbUser!.id, parsed.data.businessId, req.dbUser!.role);
    if (!allowed) {
      res.status(403).json({ error: 'Only business team members can create polls.' });
      return;
    }
    const [created] = await db
      .insert(polls)
      .values({
        businessId: parsed.data.businessId,
        topicId: parsed.data.topicId ?? null,
        authorUserId: req.dbUser!.id,
        title: parsed.data.title,
        description: parsed.data.description,
        pollType: parsed.data.pollType,
        isAnonymous: parsed.data.isAnonymous,
        resultsVisibility: parsed.data.resultsVisibility,
      })
      .returning();

    const optValues = parsed.data.options.map((label, idx) => ({
      pollId: created.id,
      label,
      sortOrder: idx,
    }));
    const createdOptions = await db.insert(pollOptions).values(optValues).returning();
    res.status(201).json({ poll: created, options: createdOptions });
  } catch (error) {
    console.error('POST /api/polls error:', error);
    res.status(500).json({ error: 'Failed to create poll.' });
  }
});

// Respond to poll (prevents duplicate voting!)
apiRouter.post('/polls/:id/respond', requireAuth, async (req: AuthRequest, res) => {
  try {
    const pollId = Number(req.params.id);
    const schema = z.object({
      optionIds: z.array(z.number().int().positive()).min(1).max(8),
      commentText: z.string().trim().max(400).optional(),
      isAnonymous: z.boolean().default(false),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Select at least one option.' });
      return;
    }
    const existing = await db
      .select({ id: pollResponses.id })
      .from(pollResponses)
      .where(and(eq(pollResponses.pollId, pollId), eq(pollResponses.userId, req.dbUser!.id)))
      .limit(1);
    if (existing.length > 0) {
      res.status(409).json({ error: 'You have already participated in this poll.' });
      return;
    }
    const [created] = await db
      .insert(pollResponses)
      .values({
        pollId,
        userId: req.dbUser!.id,
        optionIds: parsed.data.optionIds,
        commentText: parsed.data.commentText || null,
        isAnonymous: parsed.data.isAnonymous,
      })
      .returning();

    res.status(201).json({ response: created });
  } catch (error) {
    console.error('POST poll response error:', error);
    res.status(500).json({ error: 'Failed to record vote.' });
  }
});

// Voice feedback upload (transcription NOT required before submit!)
apiRouter.post('/voice', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      businessId: z.number().int().positive(),
      topicId: z.number().int().positive().nullable().optional(),
      mimeType: z.string().trim().min(3).max(80),
      durationSeconds: z.number().int().min(0).max(600),
      audioDataBase64: z.string().min(20),
      questionOrStatement: z.string().trim().max(240).optional(),
      isAnonymous: z.boolean().default(false),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid voice recording payload.' });
      return;
    }
    const byteSize = Math.ceil((parsed.data.audioDataBase64.length * 3) / 4);
    if (byteSize > 6 * 1024 * 1024) {
      res.status(413).json({ error: 'Audio clip exceeds the 6 MB upload limit.' });
      return;
    }

    const [audioRow] = await db
      .insert(audioSubmissions)
      .values({
        userId: req.dbUser!.id,
        businessId: parsed.data.businessId,
        topicId: parsed.data.topicId ?? null,
        mimeType: parsed.data.mimeType,
        durationSeconds: parsed.data.durationSeconds,
        fileSizeBytes: byteSize,
        audioDataBase64: parsed.data.audioDataBase64,
        transcriptionStatus: 'pending',
      })
      .returning({
        id: audioSubmissions.id,
        businessId: audioSubmissions.businessId,
        topicId: audioSubmissions.topicId,
        mimeType: audioSubmissions.mimeType,
        durationSeconds: audioSubmissions.durationSeconds,
        fileSizeBytes: audioSubmissions.fileSizeBytes,
        transcriptionStatus: audioSubmissions.transcriptionStatus,
        createdAt: audioSubmissions.createdAt,
      });

    // Save linked historical opinion immediately (does not block on AI transcription!)
    const [opinion] = await db
      .insert(customerOpinions)
      .values({
        consumerUserId: req.dbUser!.id,
        consumerLabel: parsed.data.isAnonymous ? 'Anonymous Customer' : req.dbUser!.fullName || 'Member',
        businessId: parsed.data.businessId,
        topicId: parsed.data.topicId ?? null,
        audioSubmissionId: audioRow.id,
        questionOrStatement: parsed.data.questionOrStatement || 'Voice feedback submission',
        responseText: `[Voice recording · ${parsed.data.durationSeconds}s — awaiting transcription]`,
        sentiment: 'neutral',
        sentimentConfidence: 0.5,
        sourceMethod: 'voice',
        sourceOrigin: 'native_pluse1',
        isAnonymous: parsed.data.isAnonymous,
        reasonTag: 'Voice Feedback',
      })
      .returning();

    res.status(201).json({ audio: audioRow, opinion });
  } catch (error) {
    console.error('POST /api/voice error:', error);
    res.status(500).json({ error: 'Failed to store voice recording.' });
  }
});

// Stream/serve stored audio playback
apiRouter.get('/voice/:id/audio', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [row] = await db
      .select({ mimeType: audioSubmissions.mimeType, data: audioSubmissions.audioDataBase64 })
      .from(audioSubmissions)
      .where(eq(audioSubmissions.id, id))
      .limit(1);
    if (!row) {
      res.status(404).json({ error: 'Audio recording not found.' });
      return;
    }
    const buffer = Buffer.from(row.data, 'base64');
    res.setHeader('Content-Type', row.mimeType || 'audio/webm');
    res.setHeader('Content-Length', String(buffer.length));
    res.send(buffer);
  } catch (error) {
    console.error('GET /api/voice/:id/audio error:', error);
    res.status(500).json({ error: 'Unable to play audio recording.' });
  }
});

// Explicit server-side Gemini transcription + sentiment classification for a voice opinion
apiRouter.post('/voice/:id/transcribe', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const [row] = await db
      .select()
      .from(audioSubmissions)
      .where(eq(audioSubmissions.id, id))
      .limit(1);
    if (!row) {
      res.status(404).json({ error: 'Audio submission not found.' });
      return;
    }
    const transcript = await transcribeAudioFeedback(row.audioDataBase64, row.mimeType);
    if (!transcript) {
      res.status(422).json({ error: 'No speech could be transcribed from this clip.' });
      return;
    }
    const classified = await classifyFeedbackSentiment(transcript, 'Customer voice feedback');

    await db
      .update(audioSubmissions)
      .set({
        transcript,
        transcriptionStatus: 'completed',
        aiSentiment: classified.sentiment,
        aiSummary: classified.summary,
      })
      .where(eq(audioSubmissions.id, id));

    await db
      .update(customerOpinions)
      .set({
        responseText: transcript,
        sentiment: classified.sentiment,
        sentimentConfidence: classified.confidence,
        reasonTag: classified.reasonTag,
      })
      .where(eq(customerOpinions.audioSubmissionId, id));

    res.json({ transcript, sentiment: classified });
  } catch (error) {
    console.error('POST /api/voice/:id/transcribe error:', error);
    const message = error instanceof Error ? error.message : 'Transcription failed.';
    res.status(500).json({ error: message });
  }
});

// CORE OPINION TRACKING — Consumer's immutable history + pending reassessments
apiRouter.get('/opinions/mine', requireAuth, async (req: AuthRequest, res) => {
  try {
    const myOpinions = await db
      .select({
        id: customerOpinions.id,
        businessId: customerOpinions.businessId,
        businessName: businesses.name,
        businessInitials: businesses.logoInitials,
        topicId: customerOpinions.topicId,
        topicName: topics.name,
        businessUpdateId: customerOpinions.businessUpdateId,
        audioSubmissionId: customerOpinions.audioSubmissionId,
        questionOrStatement: customerOpinions.questionOrStatement,
        responseText: customerOpinions.responseText,
        sentiment: customerOpinions.sentiment,
        sentimentConfidence: customerOpinions.sentimentConfidence,
        sourceMethod: customerOpinions.sourceMethod,
        reasonTag: customerOpinions.reasonTag,
        reassessmentStatus: customerOpinions.reassessmentStatus,
        isAnonymous: customerOpinions.isAnonymous,
        createdAt: customerOpinions.createdAt,
      })
      .from(customerOpinions)
      .innerJoin(businesses, eq(customerOpinions.businessId, businesses.id))
      .leftJoin(topics, eq(customerOpinions.topicId, topics.id))
      .where(eq(customerOpinions.consumerUserId, req.dbUser!.id))
      .orderBy(desc(customerOpinions.createdAt));

    const myReassessments = await db
      .select({
        id: opinionReassessments.id,
        previousOpinionId: opinionReassessments.previousOpinionId,
        newOpinionId: opinionReassessments.newOpinionId,
        businessId: opinionReassessments.businessId,
        businessName: businesses.name,
        topicName: topics.name,
        updateTitle: businessUpdates.title,
        updateSummary: businessUpdates.summary,
        promptText: opinionReassessments.promptText,
        status: opinionReassessments.status,
        changeOutcome: opinionReassessments.changeOutcome,
        previousSentiment: opinionReassessments.previousSentiment,
        newSentiment: opinionReassessments.newSentiment,
        explanation: opinionReassessments.explanation,
        requestedAt: opinionReassessments.requestedAt,
        respondedAt: opinionReassessments.respondedAt,
      })
      .from(opinionReassessments)
      .innerJoin(businesses, eq(opinionReassessments.businessId, businesses.id))
      .leftJoin(topics, eq(opinionReassessments.topicId, topics.id))
      .leftJoin(businessUpdates, eq(opinionReassessments.businessUpdateId, businessUpdates.id))
      .where(eq(opinionReassessments.consumerUserId, req.dbUser!.id))
      .orderBy(desc(opinionReassessments.requestedAt));

    res.json({ opinions: myOpinions, reassessments: myReassessments });
  } catch (error) {
    console.error('GET /api/opinions/mine error:', error);
    res.status(500).json({ error: 'Failed to load opinion history.' });
  }
});

// Submit a brand-new opinion record (never overwrites!)
apiRouter.post('/opinions', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      businessId: z.number().int().positive(),
      topicId: z.number().int().positive().nullable().optional(),
      questionOrStatement: z.string().trim().min(3).max(240),
      responseText: z.string().trim().min(5).max(1500),
      sentiment: z.enum(['auto', 'positive', 'neutral', 'negative']).default('auto'),
      relatedFeature: z.string().trim().max(100).optional(),
      isAnonymous: z.boolean().default(false),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please share a clear opinion (at least 5 characters).' });
      return;
    }

    let finalSentiment: 'positive' | 'neutral' | 'negative' = 'neutral';
    let confidence = 0.9;
    let reasonTag = 'Customer Feedback';

    if (parsed.data.sentiment === 'auto') {
      try {
        const aiRes = await classifyFeedbackSentiment(
          parsed.data.responseText,
          parsed.data.questionOrStatement,
        );
        finalSentiment = aiRes.sentiment;
        confidence = aiRes.confidence;
        reasonTag = aiRes.reasonTag;
      } catch (aiErr) {
        console.warn('Auto sentiment unavailable, defaulting to neutral:', aiErr);
        finalSentiment = 'neutral';
        confidence = 0.5;
        reasonTag = 'Unclassified';
      }
    } else {
      finalSentiment = parsed.data.sentiment;
      confidence = 1.0;
    }

    const [created] = await db
      .insert(customerOpinions)
      .values({
        consumerUserId: req.dbUser!.id,
        consumerLabel: parsed.data.isAnonymous
          ? 'Anonymous Customer'
          : req.dbUser!.fullName || req.dbUser!.email.split('@')[0],
        businessId: parsed.data.businessId,
        topicId: parsed.data.topicId ?? null,
        questionOrStatement: parsed.data.questionOrStatement,
        responseText: parsed.data.responseText,
        sentiment: finalSentiment,
        sentimentConfidence: confidence,
        sourceMethod: 'text',
        sourceOrigin: 'native_pluse1',
        relatedFeature: parsed.data.relatedFeature || null,
        reasonTag,
        isAnonymous: parsed.data.isAnonymous,
      })
      .returning();

    res.status(201).json({ opinion: created });
  } catch (error) {
    console.error('POST /api/opinions error:', error);
    res.status(500).json({ error: 'Failed to record opinion.' });
  }
});

// Respond to a pending reassessment -> creates a NEW linked customer_opinions row!
apiRouter.post('/reassessments/:id/respond', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const schema = z.object({
      changeOutcome: z.enum(['improved', 'unchanged', 'worsened', 'undecided', 'stopped_using']),
      explanation: z.string().trim().max(1200).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please select how your opinion changed.' });
      return;
    }

    const [reqRow] = await db
      .select()
      .from(opinionReassessments)
      .where(
        and(eq(opinionReassessments.id, id), eq(opinionReassessments.consumerUserId, req.dbUser!.id)),
      )
      .limit(1);

    if (!reqRow) {
      res.status(404).json({ error: 'Reassessment request not found.' });
      return;
    }
    if (reqRow.status !== 'pending') {
      res.status(409).json({ error: 'This reassessment has already been answered.' });
      return;
    }

    const prev = reqRow.previousSentiment;
    let newSentiment = prev;
    if (parsed.data.changeOutcome === 'improved') {
      newSentiment = prev === 'negative' ? 'neutral' : 'positive';
      if (prev === 'negative' && parsed.data.explanation?.toLowerCase().match(/great|love|much better|stay|happy|excellent|satisfied/)) {
        newSentiment = 'positive';
      }
    } else if (parsed.data.changeOutcome === 'worsened') {
      newSentiment = 'negative';
    } else if (parsed.data.changeOutcome === 'undecided') {
      newSentiment = 'neutral';
    } else if (parsed.data.changeOutcome === 'stopped_using') {
      newSentiment = 'negative';
    }

    const labelMap: Record<string, string> = {
      improved: 'My opinion has improved.',
      unchanged: 'I still feel the same.',
      worsened: 'My opinion has become worse.',
      undecided: 'I am undecided.',
      stopped_using: 'I no longer use this product.',
    };

    // Always append a brand new opinion row — NEVER overwrite the old row!
    const [newOpinion] = await db
      .insert(customerOpinions)
      .values({
        consumerUserId: req.dbUser!.id,
        consumerLabel: req.dbUser!.fullName || 'Verified Member',
        businessId: reqRow.businessId,
        topicId: reqRow.topicId,
        businessUpdateId: reqRow.businessUpdateId,
        questionOrStatement: reqRow.promptText,
        responseText: parsed.data.explanation?.trim()
          ? `${labelMap[parsed.data.changeOutcome]} ${parsed.data.explanation.trim()}`
          : labelMap[parsed.data.changeOutcome],
        sentiment: newSentiment,
        sentimentConfidence: 0.9,
        sourceMethod: 'reassessment',
        sourceOrigin: 'native_pluse1',
        reasonTag: `Reassessment: ${parsed.data.changeOutcome}`,
      })
      .returning();

    const [updatedReq] = await db
      .update(opinionReassessments)
      .set({
        newOpinionId: newOpinion.id,
        status: 'completed',
        changeOutcome: parsed.data.changeOutcome,
        newSentiment,
        explanation: parsed.data.explanation?.trim() || labelMap[parsed.data.changeOutcome],
        respondedAt: new Date(),
      })
      .where(eq(opinionReassessments.id, id))
      .returning();

    await db
      .update(customerOpinions)
      .set({ reassessmentStatus: 'reassessed' })
      .where(eq(customerOpinions.id, reqRow.previousOpinionId));

    res.json({ reassessment: updatedReq, newOpinion });
  } catch (error) {
    console.error('POST reassessment respond error:', error);
    res.status(500).json({ error: 'Failed to submit reassessment.' });
  }
});

apiRouter.post('/reassessments/:id/skip', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const [updated] = await db
      .update(opinionReassessments)
      .set({ status: 'skipped', respondedAt: new Date() })
      .where(
        and(eq(opinionReassessments.id, id), eq(opinionReassessments.consumerUserId, req.dbUser!.id)),
      )
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Reassessment request not found.' });
      return;
    }
    res.json({ reassessment: updated });
  } catch (error) {
    console.error('POST skip reassessment error:', error);
    res.status(500).json({ error: 'Failed to skip reassessment.' });
  }
});

// BUSINESS INTELLIGENCE & REPORTING (backend subscription enforcement!)
apiRouter.get('/businesses/:id/intelligence', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const bizId = Number(req.params.id);
    const period = typeof req.query.period === 'string' ? req.query.period : 'monthly';

    const [biz] = await db.select().from(businesses).where(eq(businesses.id, bizId)).limit(1);
    if (!biz) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }

    // Backend enforcement: Daily & Weekly reports require Pro or Enterprise plan!
    if ((period === 'daily' || period === 'weekly') && biz.subscriptionPlan === 'free') {
      res.status(403).json({
        error: 'Daily and weekly intelligence reports require a Pro or Enterprise subscription.',
        requiredPlan: 'pro',
        currentPlan: biz.subscriptionPlan,
      });
      return;
    }

    const cutoff = new Date();
    if (period === 'daily') cutoff.setDate(cutoff.getDate() - 1);
    else if (period === 'weekly') cutoff.setDate(cutoff.getDate() - 7);
    else if (period === 'yearly') cutoff.setDate(cutoff.getDate() - 365);
    else cutoff.setDate(cutoff.getDate() - 30);

    const allOpinions = await db
      .select({
        id: customerOpinions.id,
        consumerUserId: customerOpinions.consumerUserId,
        topicId: customerOpinions.topicId,
        topicName: topics.name,
        sentiment: customerOpinions.sentiment,
        sourceMethod: customerOpinions.sourceMethod,
        sourceOrigin: customerOpinions.sourceOrigin,
        reasonTag: customerOpinions.reasonTag,
        createdAt: customerOpinions.createdAt,
      })
      .from(customerOpinions)
      .leftJoin(topics, eq(customerOpinions.topicId, topics.id))
      .where(eq(customerOpinions.businessId, bizId));

    const periodOpinions = allOpinions.filter((o) => new Date(o.createdAt) >= cutoff);
    // Keep longitudinal baseline visible alongside active reporting period
    const activeOpinions = periodOpinions.length > 0 ? periodOpinions : allOpinions;
    const sampleSize = activeOpinions.length;

    const pos = activeOpinions.filter((o) => o.sentiment === 'positive').length;
    const neu = activeOpinions.filter((o) => o.sentiment === 'neutral').length;
    const neg = activeOpinions.filter((o) => o.sentiment === 'negative').length;

    const uniqueParticipants = new Set(
      activeOpinions.map((o) => (o.consumerUserId ? `u:${o.consumerUserId}` : `o:${o.id}`)),
    ).size;

    const reassessments = await db
      .select()
      .from(opinionReassessments)
      .where(eq(opinionReassessments.businessId, bizId));

    const requested = reassessments.length;
    const completed = reassessments.filter((r) => r.status === 'completed');
    const improved = completed.filter((r) => r.changeOutcome === 'improved').length;
    const worsened = completed.filter((r) => r.changeOutcome === 'worsened').length;
    const unchanged = completed.filter((r) => r.changeOutcome === 'unchanged').length;
    const skipped = reassessments.filter((r) => r.status === 'skipped').length;

    // External imported reviews kept strictly separate!
    const extReviews = await db
      .select()
      .from(importedReviews)
      .where(eq(importedReviews.businessId, bizId));

    const extPos = extReviews.filter((r) => r.aiSentiment === 'positive').length;
    const extNeu = extReviews.filter((r) => r.aiSentiment === 'neutral').length;
    const extNeg = extReviews.filter((r) => r.aiSentiment === 'negative').length;

    // Topic breakdown
    const topicMap = new Map<
      string,
      { topic: string; positive: number; neutral: number; negative: number; total: number }
    >();
    const complaintMap = new Map<string, number>();

    for (const o of activeOpinions) {
      const tName = o.topicName || 'General';
      const entry = topicMap.get(tName) ?? {
        topic: tName,
        positive: 0,
        neutral: 0,
        negative: 0,
        total: 0,
      };
      entry.total += 1;
      if (o.sentiment === 'positive') entry.positive += 1;
      else if (o.sentiment === 'negative') entry.negative += 1;
      else entry.neutral += 1;
      topicMap.set(tName, entry);

      if (o.sentiment === 'negative' && o.reasonTag) {
        complaintMap.set(o.reasonTag, (complaintMap.get(o.reasonTag) ?? 0) + 1);
      }
    }

    // Monthly sentiment buckets for chart (using all opinions for longitudinal trajectory)
    const bucketMap = new Map<string, { label: string; positive: number; neutral: number; negative: number }>();
    const sorted = [...allOpinions].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
    );
    for (const o of sorted) {
      const d = new Date(o.createdAt);
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' });
      const b = bucketMap.get(key) ?? { label, positive: 0, neutral: 0, negative: 0 };
      if (o.sentiment === 'positive') b.positive += 1;
      else if (o.sentiment === 'negative') b.negative += 1;
      else b.neutral += 1;
      bucketMap.set(key, b);
    }

    const totalPct = (n: number, denom: number) => (denom > 0 ? Math.round((n / denom) * 100) : 0);

    res.json({
      business: {
        id: biz.id,
        name: biz.name,
        subscriptionPlan: biz.subscriptionPlan,
        isSeeded: biz.isSeeded,
      },
      period,
      usingFallbackAllTime: periodOpinions.length === 0 && allOpinions.length > 0,
      reportingWindowStart: cutoff.toISOString(),
      reportingWindowEnd: new Date().toISOString(),
      nativeFeedback: {
        sampleSize,
        allTimeSampleSize: allOpinions.length,
        participatingCustomers: uniqueParticipants,
        positiveCount: pos,
        neutralCount: neu,
        negativeCount: neg,
        positivePct: totalPct(pos, sampleSize),
        neutralPct: totalPct(neu, sampleSize),
        negativePct: totalPct(neg, sampleSize),
        smallSampleWarning: sampleSize < 15,
        voiceCount: activeOpinions.filter((o) => o.sourceMethod === 'voice').length,
      },
      longitudinalChanges: {
        reassessmentsRequested: requested,
        reassessmentsCompleted: completed.length,
        reassessmentsSkipped: skipped,
        participationRatePct: totalPct(completed.length, requested),
        improvedCount: improved,
        unchangedCount: unchanged,
        worsenedCount: worsened,
        improvementRatePct: totalPct(improved, completed.length),
        deteriorationRatePct: totalPct(worsened, completed.length),
        unchangedRatePct: totalPct(unchanged, completed.length),
      },
      externalReviews: {
        sampleSize: extReviews.length,
        positiveCount: extPos,
        neutralCount: extNeu,
        negativeCount: extNeg,
        note: 'Externally imported reviews are tracked separately from native PLUSE1 feedback.',
      },
      topicBreakdown: Array.from(topicMap.values()).sort((a, b) => b.total - a.total),
      recurringComplaints: Array.from(complaintMap.entries())
        .map(([reason, countVal]) => ({ reason, count: countVal }))
        .sort((a, b) => b.count - a.count),
      trendSeries: Array.from(bucketMap.values()),
    });
  } catch (error) {
    console.error('GET intelligence error:', error);
    res.status(500).json({ error: 'Failed to calculate customer intelligence.' });
  }
});

// External integrations & CSV import (Pro/Enterprise enforced!)
apiRouter.get('/businesses/:id/integrations', requireAuth, async (req: AuthRequest, res) => {
  try {
    const bizId = Number(req.params.id);
    const allowed = await isBusinessManager(req.dbUser!.id, bizId, req.dbUser!.role);
    if (!allowed) {
      res.status(403).json({ error: 'Only business team members can manage integrations.' });
      return;
    }
    const items = await db
      .select()
      .from(externalIntegrations)
      .where(eq(externalIntegrations.businessId, bizId));
    const recent = await db
      .select()
      .from(importedReviews)
      .where(eq(importedReviews.businessId, bizId))
      .orderBy(desc(importedReviews.retrievedAt))
      .limit(20);
    res.json({ integrations: items, recentReviews: recent });
  } catch (error) {
    console.error('GET integrations error:', error);
    res.status(500).json({ error: 'Failed to load integrations.' });
  }
});

apiRouter.post('/businesses/:id/integrations/csv-import', requireAuth, async (req: AuthRequest, res) => {
  try {
    const bizId = Number(req.params.id);
    const allowed = await isBusinessManager(req.dbUser!.id, bizId, req.dbUser!.role);
    if (!allowed) {
      res.status(403).json({ error: 'Permission denied.' });
      return;
    }
    const [biz] = await db.select().from(businesses).where(eq(businesses.id, bizId)).limit(1);
    if (!biz) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }
    if (biz.subscriptionPlan === 'free') {
      res.status(403).json({
        error: 'External review imports require a Pro or Enterprise subscription.',
        requiredPlan: 'pro',
      });
      return;
    }

    const schema = z.object({
      sourcePlatform: z.string().trim().min(2).max(60).default('CSV Upload'),
      csvText: z.string().min(5).max(100000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please paste valid CSV rows (externalId,rating,author,review).' });
      return;
    }

    const lines = parsed.data.csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    let importedCount = 0;
    let skippedDuplicates = 0;

    for (let i = 0; i < lines.length && i < 100; i += 1) {
      const line = lines[i];
      if (i === 0 && line.toLowerCase().includes('externalid') && line.toLowerCase().includes('review')) {
        continue;
      }
      const parts = line.split(',').map((s) => s.replace(/^"|"$/g, '').trim());
      if (parts.length < 2) continue;
      const externalId = parts[0] || `csv-${Date.now()}-${i}`;
      const ratingNum = parts[1] && !Number.isNaN(Number(parts[1])) ? Number(parts[1]) : null;
      const authorLabel = parts.length >= 4 ? parts[2] || 'External Reviewer' : 'External Reviewer';
      const body = parts.length >= 4 ? parts.slice(3).join(', ') : parts.slice(2).join(', ') || parts[1];
      if (!body || body.length < 3) continue;

      const guessSentiment =
        ratingNum !== null ? (ratingNum >= 4 ? 'positive' : ratingNum <= 2 ? 'negative' : 'neutral') : 'neutral';

      const inserted = await db
        .insert(importedReviews)
        .values({
          businessId: bizId,
          sourcePlatform: parsed.data.sourcePlatform,
          externalId,
          authorLabel,
          rating: ratingNum,
          body,
          aiSentiment: guessSentiment,
          topicGuess: 'External Review',
        })
        .onConflictDoNothing()
        .returning({ id: importedReviews.id });

      if (inserted.length > 0) importedCount += 1;
      else skippedDuplicates += 1;
    }

    await db
      .update(externalIntegrations)
      .set({
        status: 'active',
        lastSyncedAt: new Date(),
        recordCount: sql`${externalIntegrations.recordCount} + ${importedCount}`,
        updatedAt: new Date(),
      })
      .where(and(eq(externalIntegrations.businessId, bizId), eq(externalIntegrations.provider, 'csv_import')));

    await logAudit(req.dbUser!.id, 'csv_reviews_imported', 'business', bizId, {
      importedCount,
      skippedDuplicates,
    });
    res.json({ importedCount, skippedDuplicates });
  } catch (error) {
    console.error('POST csv import error:', error);
    res.status(500).json({ error: 'Failed to import CSV reviews.' });
  }
});

// Subscription management (provider-independent billing abstraction)
apiRouter.post('/businesses/:id/subscription', requireAuth, async (req: AuthRequest, res) => {
  try {
    const bizId = Number(req.params.id);
    const allowed = await isBusinessManager(req.dbUser!.id, bizId, req.dbUser!.role);
    if (!allowed) {
      res.status(403).json({ error: 'Only business owners or admins can update plans.' });
      return;
    }
    const schema = z.object({
      plan: z.enum(['free', 'pro', 'enterprise']),
      currency: z.enum(['USD', 'NGN']).default('USD'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid subscription tier.' });
      return;
    }
    const priceMap = {
      USD: { free: 0, pro: 7900, enterprise: 29900 },
      NGN: { free: 0, pro: 4500000, enterprise: 18500000 },
    };
    const amountCents = priceMap[parsed.data.currency][parsed.data.plan];

    await db
      .update(businesses)
      .set({ subscriptionPlan: parsed.data.plan, updatedAt: new Date() })
      .where(eq(businesses.id, bizId));

    const [sub] = await db
      .insert(subscriptions)
      .values({
        businessId: bizId,
        plan: parsed.data.plan,
        currency: parsed.data.currency,
        amountCents,
        provider: 'sandbox_provider_switch',
        status: 'active',
      })
      .onConflictDoUpdate({
        target: subscriptions.businessId,
        set: {
          plan: parsed.data.plan,
          currency: parsed.data.currency,
          amountCents,
          provider: 'sandbox_provider_switch',
          updatedAt: new Date(),
        },
      })
      .returning();

    await logAudit(req.dbUser!.id, 'subscription_updated', 'business', bizId, {
      plan: parsed.data.plan,
      currency: parsed.data.currency,
    });
    res.json({ subscription: sub });
  } catch (error) {
    console.error('POST subscription error:', error);
    res.status(500).json({ error: 'Failed to update subscription plan.' });
  }
});

// Grounded Conversational AI Assistant (Consumer & Business modes)
apiRouter.post('/ai/assistant', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      mode: z.enum(['consumer', 'business']),
      businessId: z.number().int().positive(),
      question: z.string().trim().min(3).max(600),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a question for the assistant.' });
      return;
    }

    const [biz] = await db
      .select()
      .from(businesses)
      .where(eq(businesses.id, parsed.data.businessId))
      .limit(1);
    if (!biz) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }

    // Backend plan enforcement for business intelligence AI assistant
    if (parsed.data.mode === 'business' && biz.subscriptionPlan === 'free') {
      res.status(403).json({
        error: 'The AI Business Intelligence Assistant requires a Pro or Enterprise subscription.',
        requiredPlan: 'pro',
      });
      return;
    }

    const [bizUpdates, bizOpinions, bizReassessments, extReviews] = await Promise.all([
      db
        .select()
        .from(businessUpdates)
        .where(eq(businessUpdates.businessId, biz.id))
        .orderBy(desc(businessUpdates.publishedAt))
        .limit(8),
      db
        .select({
          sentiment: customerOpinions.sentiment,
          responseText: customerOpinions.responseText,
          reasonTag: customerOpinions.reasonTag,
          sourceMethod: customerOpinions.sourceMethod,
          createdAt: customerOpinions.createdAt,
        })
        .from(customerOpinions)
        .where(eq(customerOpinions.businessId, biz.id))
        .orderBy(desc(customerOpinions.createdAt))
        .limit(40),
      db
        .select()
        .from(opinionReassessments)
        .where(eq(opinionReassessments.businessId, biz.id))
        .limit(30),
      db
        .select({ sourcePlatform: importedReviews.sourcePlatform, body: importedReviews.body, rating: importedReviews.rating })
        .from(importedReviews)
        .where(eq(importedReviews.businessId, biz.id))
        .limit(10),
    ]);

    const contextLines = [
      `Business: ${biz.name} (${biz.industry}, ${biz.location})`,
      `Verification Status: ${biz.verificationStatus}`,
      `Description: ${biz.description}`,
      `Sample Network Marker: ${biz.isSeeded ? 'Sample pilot workspace data' : 'Live workspace data'}`,
      `Recent Updates (${bizUpdates.length}):`,
      ...bizUpdates.map((u) => `- [${u.updateType}] ${u.title}: ${u.summary}`),
    ];

    if (parsed.data.mode === 'business') {
      const pos = bizOpinions.filter((o) => o.sentiment === 'positive').length;
      const neu = bizOpinions.filter((o) => o.sentiment === 'neutral').length;
      const neg = bizOpinions.filter((o) => o.sentiment === 'negative').length;
      const completed = bizReassessments.filter((r) => r.status === 'completed');
      const improved = completed.filter((r) => r.changeOutcome === 'improved').length;
      const worsened = completed.filter((r) => r.changeOutcome === 'worsened').length;
      const unchanged = completed.filter((r) => r.changeOutcome === 'unchanged').length;

      contextLines.push(
        `Native PLUSE1 Feedback Sample (n=${bizOpinions.length}): Positive=${pos}, Neutral=${neu}, Negative=${neg}`,
        `Reassessments Completed (n=${completed.length} of ${bizReassessments.length} requested): Improved=${improved}, Unchanged=${unchanged}, Worsened=${worsened}`,
        `Recent Direct Opinions (anonymized):`,
        ...bizOpinions.slice(0, 15).map((o) => `- [${o.sentiment} | ${o.sourceMethod} | ${o.reasonTag || 'General'}] "${o.responseText}"`),
        `Separate Imported External Reviews (n=${extReviews.length}):`,
        ...extReviews.map((e) => `- [${e.sourcePlatform} | ${e.rating ?? 'n/a'}*] "${e.body}"`),
      );
    }

    const answer = await answerAssistantQuestion({
      mode: parsed.data.mode,
      question: parsed.data.question,
      groundedContext: contextLines.join('\n'),
    });

    res.json({
      answer,
      sources: {
        nativeOpinionsCount: parsed.data.mode === 'business' ? bizOpinions.length : 0,
        updatesCount: bizUpdates.length,
        externalReviewsCount: parsed.data.mode === 'business' ? extReviews.length : 0,
      },
    });
  } catch (error) {
    console.error('POST /api/ai/assistant error:', error);
    const message = error instanceof Error ? error.message : 'Assistant request failed.';
    res.status(500).json({ error: message });
  }
});

// Notifications
apiRouter.get('/notifications', requireAuth, async (req: AuthRequest, res) => {
  try {
    const items = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, req.dbUser!.id))
      .orderBy(desc(notifications.createdAt))
      .limit(40);
    res.json({ notifications: items });
  } catch (error) {
    console.error('GET notifications error:', error);
    res.status(500).json({ error: 'Failed to load notifications.' });
  }
});

apiRouter.post('/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.userId, req.dbUser!.id));
    res.json({ ok: true });
  } catch (error) {
    console.error('POST read-all error:', error);
    res.status(500).json({ error: 'Failed to mark notifications read.' });
  }
});

// ADMIN ROUTES (strictly protected by RBAC role === 'admin')
apiRouter.get('/admin/overview', requireAuth, requireRole('admin'), async (_req, res) => {
  try {
    const [pendingVerifications, openReports, recentLogs, totalUsersRow, totalBizRow, totalOpinionsRow] =
      await Promise.all([
        db
          .select({
            id: businessVerifications.id,
            businessId: businessVerifications.businessId,
            businessName: businesses.name,
            registrationNumber: businessVerifications.registrationNumber,
            jurisdiction: businessVerifications.jurisdiction,
            documentSummary: businessVerifications.documentSummary,
            status: businessVerifications.status,
            submittedAt: businessVerifications.submittedAt,
          })
          .from(businessVerifications)
          .innerJoin(businesses, eq(businessVerifications.businessId, businesses.id))
          .orderBy(desc(businessVerifications.submittedAt))
          .limit(30),
        db
          .select()
          .from(moderationReports)
          .where(eq(moderationReports.status, 'open'))
          .orderBy(desc(moderationReports.createdAt))
          .limit(30),
        db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(30),
        db.select({ total: count() }).from(users),
        db.select({ total: count() }).from(businesses),
        db.select({ total: count() }).from(customerOpinions),
      ]);

    res.json({
      stats: {
        users: Number(totalUsersRow[0]?.total ?? 0),
        businesses: Number(totalBizRow[0]?.total ?? 0),
        opinions: Number(totalOpinionsRow[0]?.total ?? 0),
      },
      verifications: pendingVerifications,
      reports: openReports,
      auditLogs: recentLogs,
    });
  } catch (error) {
    console.error('GET /api/admin/overview error:', error);
    res.status(500).json({ error: 'Failed to load admin overview.' });
  }
});

apiRouter.post(
  '/admin/verifications/:id/review',
  requireAuth,
  requireRole('admin'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const schema = z.object({
        status: z.enum(['verified', 'rejected']),
        reviewerNote: z.string().trim().max(400).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid review action.' });
        return;
      }
      const [row] = await db
        .update(businessVerifications)
        .set({
          status: parsed.data.status,
          reviewerUserId: req.dbUser!.id,
          reviewerNote: parsed.data.reviewerNote || null,
          reviewedAt: new Date(),
        })
        .where(eq(businessVerifications.id, id))
        .returning();

      if (!row) {
        res.status(404).json({ error: 'Verification record not found.' });
        return;
      }

      await db
        .update(businesses)
        .set({ verificationStatus: parsed.data.status, updatedAt: new Date() })
        .where(eq(businesses.id, row.businessId));

      await logAudit(req.dbUser!.id, `verification_${parsed.data.status}`, 'business', row.businessId);
      res.json({ verification: row });
    } catch (error) {
      console.error('POST admin review error:', error);
      res.status(500).json({ error: 'Failed to review verification.' });
    }
  },
);
