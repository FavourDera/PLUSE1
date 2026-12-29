import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  fullName: text('full_name').notNull().default(''),
  role: text('role').notNull().default('consumer'), // 'consumer' | 'business' | 'admin'
  avatarUrl: text('avatar_url'),
  onboardingCompleted: boolean('onboarding_completed').notNull().default(false),
  isSuspended: boolean('is_suspended').notNull().default(false),
  deletedAt: timestamp('deleted_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const consumerProfiles = pgTable('consumer_profiles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: 'cascade' }),
  displayName: text('display_name').notNull().default(''),
  bio: text('bio').notNull().default(''),
  location: text('location').notNull().default(''),
  interests: jsonb('interests').$type<string[]>().notNull().default([]),
  allowIdentifiableFeedback: boolean('allow_identifiable_feedback').notNull().default(false),
  reassessmentFrequency: text('reassessment_frequency').notNull().default('monthly'),
  notifyUpdates: boolean('notify_updates').notNull().default(true),
  notifyReassessments: boolean('notify_reassessments').notNull().default(true),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const businesses = pgTable(
  'businesses',
  {
    id: serial('id').primaryKey(),
    slug: text('slug').notNull().unique(),
    ownerUserId: integer('owner_user_id').references(() => users.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    tagline: text('tagline').notNull().default(''),
    description: text('description').notNull(),
    industry: text('industry').notNull(),
    category: text('category').notNull(),
    location: text('location').notNull().default('Global'),
    website: text('website'),
    socialHandle: text('social_handle'),
    logoInitials: text('logo_initials').notNull(),
    accentColor: text('accent_color').notNull().default('#101C2C'),
    productsSummary: jsonb('products_summary').$type<string[]>().notNull().default([]),
    verificationStatus: text('verification_status').notNull().default('unverified'), // 'unverified' | 'pending' | 'verified' | 'rejected' | 'suspended'
    subscriptionPlan: text('subscription_plan').notNull().default('free'), // 'free' | 'pro' | 'enterprise'
    isSeeded: boolean('is_seeded').notNull().default(false),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => [index('businesses_industry_idx').on(table.industry)],
);

export const businessMembers = pgTable(
  'business_members',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role').notNull().default('member'), // 'owner' | 'admin' | 'analyst' | 'member'
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [uniqueIndex('business_members_unique_idx').on(table.businessId, table.userId)],
);

export const businessVerifications = pgTable('business_verifications', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .notNull()
    .references(() => businesses.id, { onDelete: 'cascade' }),
  registrationNumber: text('registration_number').notNull(),
  jurisdiction: text('jurisdiction').notNull(),
  documentSummary: text('document_summary').notNull(),
  websiteDomain: text('website_domain'),
  status: text('status').notNull().default('pending'), // 'pending' | 'verified' | 'rejected'
  reviewerUserId: integer('reviewer_user_id').references(() => users.id, { onDelete: 'set null' }),
  reviewerNote: text('reviewer_note'),
  submittedAt: timestamp('submitted_at').notNull().defaultNow(),
  reviewedAt: timestamp('reviewed_at'),
});

export const follows = pgTable(
  'follows',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    businessId: integer('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [uniqueIndex('follows_user_business_idx').on(table.userId, table.businessId)],
);

export const topics = pgTable(
  'topics',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    description: text('description').notNull().default(''),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [uniqueIndex('topics_business_slug_idx').on(table.businessId, table.slug)],
);

export const businessUpdates = pgTable('business_updates', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .notNull()
    .references(() => businesses.id, { onDelete: 'cascade' }),
  topicId: integer('topic_id').references(() => topics.id, { onDelete: 'set null' }),
  authorUserId: integer('author_user_id').references(() => users.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  summary: text('summary').notNull(),
  updateType: text('update_type').notNull().default('feature'), // 'pricing' | 'feature' | 'policy' | 'service' | 'product'
  versionLabel: text('version_label'),
  triggersReassessment: boolean('triggers_reassessment').notNull().default(true),
  reassessmentPrompt: text('reassessment_prompt'),
  publishedAt: timestamp('published_at').notNull().defaultNow(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const posts = pgTable(
  'posts',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    authorUserId: integer('author_user_id').references(() => users.id, { onDelete: 'set null' }),
    topicId: integer('topic_id').references(() => topics.id, { onDelete: 'set null' }),
    businessUpdateId: integer('business_update_id').references(() => businessUpdates.id, {
      onDelete: 'set null',
    }),
    postType: text('post_type').notNull().default('announcement'), // 'announcement' | 'feature_release' | 'question' | 'improvement' | 'policy_change' | 'public_response'
    title: text('title').notNull(),
    body: text('body').notNull(),
    isPinned: boolean('is_pinned').notNull().default(false),
    moderationStatus: text('moderation_status').notNull().default('active'), // 'active' | 'flagged' | 'removed'
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => [index('posts_business_created_idx').on(table.businessId, table.createdAt)],
);

export const comments = pgTable('comments', {
  id: serial('id').primaryKey(),
  postId: integer('post_id')
    .notNull()
    .references(() => posts.id, { onDelete: 'cascade' }),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  parentCommentId: integer('parent_comment_id'),
  body: text('body').notNull(),
  isOfficialResponse: boolean('is_official_response').notNull().default(false),
  moderationStatus: text('moderation_status').notNull().default('active'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const reactions = pgTable(
  'reactions',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    reactionType: text('reaction_type').notNull().default('like'), // 'like' | 'helpful' | 'agree' | 'concern'
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [uniqueIndex('reactions_post_user_idx').on(table.postId, table.userId)],
);

export const polls = pgTable('polls', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .notNull()
    .references(() => businesses.id, { onDelete: 'cascade' }),
  topicId: integer('topic_id').references(() => topics.id, { onDelete: 'set null' }),
  authorUserId: integer('author_user_id').references(() => users.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  description: text('description').notNull(),
  pollType: text('poll_type').notNull().default('single_choice'), // 'single_choice' | 'multiple_choice' | 'rating' | 'satisfaction' | 'feature_request'
  audience: text('audience').notNull().default('public'),
  isAnonymous: boolean('is_anonymous').notNull().default(false),
  resultsVisibility: text('results_visibility').notNull().default('after_vote'),
  startsAt: timestamp('starts_at').notNull().defaultNow(),
  endsAt: timestamp('ends_at'),
  status: text('status').notNull().default('active'), // 'active' | 'closed'
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const pollOptions = pgTable('poll_options', {
  id: serial('id').primaryKey(),
  pollId: integer('poll_id')
    .notNull()
    .references(() => polls.id, { onDelete: 'cascade' }),
  label: text('label').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const pollResponses = pgTable(
  'poll_responses',
  {
    id: serial('id').primaryKey(),
    pollId: integer('poll_id')
      .notNull()
      .references(() => polls.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    optionIds: jsonb('option_ids').$type<number[]>().notNull().default([]),
    ratingValue: integer('rating_value'),
    commentText: text('comment_text'),
    isAnonymous: boolean('is_anonymous').notNull().default(false),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [uniqueIndex('poll_responses_poll_user_idx').on(table.pollId, table.userId)],
);

export const audioSubmissions = pgTable('audio_submissions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  businessId: integer('business_id')
    .notNull()
    .references(() => businesses.id, { onDelete: 'cascade' }),
  topicId: integer('topic_id').references(() => topics.id, { onDelete: 'set null' }),
  mimeType: text('mime_type').notNull(),
  durationSeconds: integer('duration_seconds').notNull().default(0),
  fileSizeBytes: integer('file_size_bytes').notNull().default(0),
  audioDataBase64: text('audio_data_base64').notNull(),
  transcript: text('transcript'),
  transcriptionStatus: text('transcription_status').notNull().default('pending'), // 'pending' | 'completed' | 'failed'
  aiSentiment: text('ai_sentiment'),
  aiSummary: text('ai_summary'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// CORE IMMUTABLE TABLE: Every meaningful customer opinion is stored as a separate historical record.
// Never overwrite previous opinion rows when a customer changes their mind.
export const customerOpinions = pgTable(
  'customer_opinions',
  {
    id: serial('id').primaryKey(),
    consumerUserId: integer('consumer_user_id').references(() => users.id, { onDelete: 'set null' }),
    consumerLabel: text('consumer_label').notNull().default('Verified Customer'),
    businessId: integer('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    topicId: integer('topic_id').references(() => topics.id, { onDelete: 'set null' }),
    businessUpdateId: integer('business_update_id').references(() => businessUpdates.id, {
      onDelete: 'set null',
    }),
    audioSubmissionId: integer('audio_submission_id').references(() => audioSubmissions.id, {
      onDelete: 'set null',
    }),
    questionOrStatement: text('question_or_statement').notNull(),
    responseText: text('response_text').notNull(),
    sentiment: text('sentiment').notNull(), // 'positive' | 'neutral' | 'negative'
    sentimentConfidence: real('sentiment_confidence').notNull().default(0.85),
    sourceMethod: text('source_method').notNull().default('text'), // 'text' | 'voice' | 'poll' | 'reassessment'
    sourceOrigin: text('source_origin').notNull().default('native_pluse1'), // 'native_pluse1' | 'external_review'
    relatedFeature: text('related_feature'),
    reasonTag: text('reason_tag'),
    isAnonymous: boolean('is_anonymous').notNull().default(false),
    reassessmentStatus: text('reassessment_status').notNull().default('open'), // 'open' | 'requested' | 'reassessed' | 'skipped'
    isSeeded: boolean('is_seeded').notNull().default(false),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [
    index('opinions_business_topic_idx').on(table.businessId, table.topicId),
    index('opinions_consumer_idx').on(table.consumerUserId, table.createdAt),
  ],
);

export const opinionReassessments = pgTable('opinion_reassessments', {
  id: serial('id').primaryKey(),
  previousOpinionId: integer('previous_opinion_id')
    .notNull()
    .references(() => customerOpinions.id, { onDelete: 'cascade' }),
  newOpinionId: integer('new_opinion_id').references(() => customerOpinions.id, {
    onDelete: 'set null',
  }),
  consumerUserId: integer('consumer_user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  businessId: integer('business_id')
    .notNull()
    .references(() => businesses.id, { onDelete: 'cascade' }),
  topicId: integer('topic_id').references(() => topics.id, { onDelete: 'set null' }),
  businessUpdateId: integer('business_update_id').references(() => businessUpdates.id, {
    onDelete: 'set null',
  }),
  promptText: text('prompt_text').notNull(),
  status: text('status').notNull().default('pending'), // 'pending' | 'completed' | 'skipped'
  changeOutcome: text('change_outcome'), // 'improved' | 'unchanged' | 'worsened' | 'undecided' | 'stopped_using'
  previousSentiment: text('previous_sentiment').notNull(),
  newSentiment: text('new_sentiment'),
  explanation: text('explanation'),
  requestedAt: timestamp('requested_at').notNull().defaultNow(),
  respondedAt: timestamp('responded_at'),
});

export const externalIntegrations = pgTable('external_integrations', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .notNull()
    .references(() => businesses.id, { onDelete: 'cascade' }),
  provider: text('provider').notNull(), // 'csv_import' | 'google_play' | 'app_store' | 'x_social' | 'linkedin' | 'website_widget' | 'gmail'
  displayName: text('display_name').notNull(),
  status: text('status').notNull().default('not_connected'), // 'not_connected' | 'configured' | 'active' | 'error'
  configSummary: text('config_summary').notNull().default(''),
  lastSyncedAt: timestamp('last_synced_at'),
  recordCount: integer('record_count').notNull().default(0),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const importedReviews = pgTable(
  'imported_reviews',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    integrationId: integer('integration_id').references(() => externalIntegrations.id, {
      onDelete: 'set null',
    }),
    sourcePlatform: text('source_platform').notNull(),
    externalId: text('external_id').notNull(),
    authorLabel: text('author_label').notNull().default('External Reviewer'),
    rating: integer('rating'),
    body: text('body').notNull(),
    aiSentiment: text('ai_sentiment').notNull().default('neutral'),
    topicGuess: text('topic_guess').notNull().default('General'),
    originalTimestamp: timestamp('original_timestamp'),
    retrievedAt: timestamp('retrieved_at').notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('imported_reviews_unique_idx').on(
      table.businessId,
      table.sourcePlatform,
      table.externalId,
    ),
  ],
);

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  type: text('type').notNull(), // 'reassessment_request' | 'business_update' | 'official_response' | 'poll_invite' | 'verification_status' | 'system'
  title: text('title').notNull(),
  body: text('body').notNull(),
  linkTab: text('link_tab'),
  relatedId: integer('related_id'),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const subscriptions = pgTable('subscriptions', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .notNull()
    .unique()
    .references(() => businesses.id, { onDelete: 'cascade' }),
  plan: text('plan').notNull().default('free'), // 'free' | 'pro' | 'enterprise'
  billingCycle: text('billing_cycle').notNull().default('monthly'),
  currency: text('currency').notNull().default('USD'),
  amountCents: integer('amount_cents').notNull().default(0),
  provider: text('provider').notNull().default('pluse1_billing'),
  status: text('status').notNull().default('active'),
  currentPeriodEnd: timestamp('current_period_end'),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorUserId: integer('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id'),
  details: jsonb('details').$type<Record<string, unknown>>(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const moderationReports = pgTable('moderation_reports', {
  id: serial('id').primaryKey(),
  reporterUserId: integer('reporter_user_id').references(() => users.id, { onDelete: 'set null' }),
  targetType: text('target_type').notNull(), // 'post' | 'comment' | 'business'
  targetId: integer('target_id').notNull(),
  reason: text('reason').notNull(),
  status: text('status').notNull().default('open'), // 'open' | 'resolved' | 'dismissed'
  resolutionNote: text('resolution_note'),
  resolvedByUserId: integer('resolved_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  resolvedAt: timestamp('resolved_at'),
});
