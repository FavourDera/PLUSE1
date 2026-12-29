import { count, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  businesses,
  businessUpdates,
  businessVerifications,
  comments,
  customerOpinions,
  externalIntegrations,
  importedReviews,
  opinionReassessments,
  pollOptions,
  pollResponses,
  polls,
  posts,
  subscriptions,
  topics,
  users,
} from '../db/schema.ts';

function daysAgo(days: number): Date {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d;
}

export async function seedSampleNetwork(): Promise<{ seeded: boolean; message: string }> {
  const existing = await db.select({ total: count() }).from(businesses);
  if ((existing[0]?.total ?? 0) > 0) {
    return { seeded: false, message: 'Sample pilot network already exists.' };
  }

  // Create clearly labeled sample participant accounts (non-login UIDs for historical example integrity)
  const sampleUsersData = [
    { uid: 'sample-consumer-amaka', email: 'amaka.sample@pluse1.local', fullName: 'Amaka Okafor (Sample)', role: 'consumer' },
    { uid: 'sample-consumer-kwame', email: 'kwame.sample@pluse1.local', fullName: 'Kwame Mensah (Sample)', role: 'consumer' },
    { uid: 'sample-consumer-wanjiku', email: 'wanjiku.sample@pluse1.local', fullName: 'Wanjiku Mwangi (Sample)', role: 'consumer' },
    { uid: 'sample-consumer-tunde', email: 'tunde.sample@pluse1.local', fullName: 'Tunde Adeyemi (Sample)', role: 'consumer' },
    { uid: 'sample-biz-koraflow', email: 'team.koraflow@pluse1.local', fullName: 'KoraFlow Product Team (Sample)', role: 'business' },
    { uid: 'sample-biz-zuri', email: 'team.zuri@pluse1.local', fullName: 'Zuri Express Ops (Sample)', role: 'business' },
  ];

  const userIds: Record<string, number> = {};
  for (const su of sampleUsersData) {
    const [row] = await db
      .insert(users)
      .values({ ...su, onboardingCompleted: true })
      .onConflictDoNothing()
      .returning({ id: users.id, uid: users.uid });
    if (row) {
      userIds[row.uid] = row.id;
    } else {
      const [found] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.uid, su.uid))
        .limit(1);
      if (found) userIds[su.uid] = found.id;
    }
  }

  const amakaId = userIds['sample-consumer-amaka'];
  const kwameId = userIds['sample-consumer-kwame'];
  const wanjikuId = userIds['sample-consumer-wanjiku'];
  const tundeId = userIds['sample-consumer-tunde'];
  const koraOwnerId = userIds['sample-biz-koraflow'];
  const zuriOwnerId = userIds['sample-biz-zuri'];

  // 1. KoraFlow (Fintech, Lagos)
  const [kora] = await db
    .insert(businesses)
    .values({
      slug: 'koraflow-payments',
      ownerUserId: koraOwnerId,
      name: 'KoraFlow',
      tagline: 'Cross-border merchant billing and instant local settlements',
      description:
        'Sample pilot workspace demonstrating PLUSE1 longitudinal opinion tracking. KoraFlow serves growing digital merchants across West and East Africa with multi-currency checkout and automated payouts.',
      industry: 'Fintech',
      category: 'Payments & Billing',
      location: 'Lagos, Nigeria',
      website: 'https://example.org/koraflow',
      socialHandle: '@koraflow',
      logoInitials: 'KF',
      accentColor: '#101C2C',
      productsSummary: ['Merchant Checkout API', 'Starter Lite Plan', 'Instant Settlement Wallet'],
      verificationStatus: 'verified',
      subscriptionPlan: 'pro',
      isSeeded: true,
      createdAt: daysAgo(120),
    })
    .returning();

  await db.insert(subscriptions).values({
    businessId: kora.id,
    plan: 'pro',
    billingCycle: 'monthly',
    currency: 'USD',
    amountCents: 7900,
    provider: 'sample_seed',
    status: 'active',
  });

  await db.insert(businessVerifications).values({
    businessId: kora.id,
    registrationNumber: 'RC-SAMPLE-10492',
    jurisdiction: 'CAC Nigeria (Sample)',
    documentSummary: 'Sample verified merchant registration record for demonstration.',
    websiteDomain: 'example.org/koraflow',
    status: 'verified',
    submittedAt: daysAgo(115),
    reviewedAt: daysAgo(112),
  });

  const koraTopics = await db
    .insert(topics)
    .values([
      { businessId: kora.id, name: 'Subscription Pricing', slug: 'subscription-pricing', description: 'Monthly plan value and transaction fee fairness.' },
      { businessId: kora.id, name: 'Settlement Speed', slug: 'settlement-speed', description: 'Time from payment capture to bank payout.' },
      { businessId: kora.id, name: 'Mobile Dashboard', slug: 'mobile-dashboard', description: 'Usability of the merchant app on Android and iOS.' },
      { businessId: kora.id, name: 'Customer Support', slug: 'customer-support', description: 'Response time and dispute resolution quality.' },
    ])
    .returning();

  const kPricing = koraTopics[0];
  const kSpeed = koraTopics[1];
  const kMobile = koraTopics[2];

  const [pricingUpdate] = await db
    .insert(businessUpdates)
    .values({
      businessId: kora.id,
      topicId: kPricing.id,
      authorUserId: koraOwnerId,
      title: 'New Starter Lite Plan — 35% Lower Monthly Fee',
      summary:
        'Following three months of merchant feedback about entry-tier pricing, we introduced Starter Lite at ₦9,500/month with zero hidden FX surcharges on domestic payouts.',
      updateType: 'pricing',
      versionLabel: 'Pricing v2.4',
      triggersReassessment: true,
      reassessmentPrompt:
        'You previously shared feedback on our monthly subscription pricing. Following the launch of our 35% cheaper Starter Lite plan, has your opinion changed?',
      publishedAt: daysAgo(14),
    })
    .returning();

  const [speedUpdate] = await db
    .insert(businessUpdates)
    .values({
      businessId: kora.id,
      topicId: kSpeed.id,
      authorUserId: koraOwnerId,
      title: 'Same-Day Settlement Window Expanded to 7 PM WAT',
      summary: 'All local bank transfers initiated before 7 PM WAT now settle the same business day.',
      updateType: 'feature',
      versionLabel: 'Payouts v3.1',
      triggersReassessment: true,
      reassessmentPrompt:
        'Has same-day settlement until 7 PM WAT changed how you feel about our payout speed?',
      publishedAt: daysAgo(7),
    })
    .returning();

  const [koraPost1] = await db
    .insert(posts)
    .values({
      businessId: kora.id,
      authorUserId: koraOwnerId,
      topicId: kPricing.id,
      businessUpdateId: pricingUpdate.id,
      postType: 'policy_change',
      title: 'We listened on subscription pricing: Introducing Starter Lite',
      body: 'Over 60% of small merchants told us our previous base tier felt too heavy before reaching steady monthly volume. Starter Lite lowers the base fee by 35% and unlocks full invoicing and reconciliation tools. Tell us honestly whether this changes your view.',
      isPinned: true,
      createdAt: daysAgo(14),
    })
    .returning();

  await db.insert(posts).values({
    businessId: kora.id,
    authorUserId: koraOwnerId,
    topicId: kSpeed.id,
    businessUpdateId: speedUpdate.id,
    postType: 'feature_release',
    title: 'Same-day payouts now stay open until 7 PM WAT',
    body: 'Merchants asked for later cutoff times to pay suppliers before weekends. We upgraded our clearing rail partner so payouts initiated up to 7 PM WAT settle the same day.',
    createdAt: daysAgo(7),
  });

  await db.insert(comments).values([
    {
      postId: koraPost1.id,
      userId: amakaId,
      body: 'This makes a huge difference for smaller Lagos shops testing online checkout. Glad you lowered the floor instead of removing features.',
      createdAt: daysAgo(12),
    },
    {
      postId: koraPost1.id,
      userId: koraOwnerId,
      body: 'Thank you Amaka — we kept invoicing and automated receipts inside Starter Lite specifically because merchants flagged them as essential.',
      isOfficialResponse: true,
      createdAt: daysAgo(11),
    },
    {
      postId: koraPost1.id,
      userId: kwameId,
      body: 'Appreciate the NGN cut. Hoping you roll out a matching GHS small-merchant tier next quarter.',
      createdAt: daysAgo(10),
    },
  ]);

  // Longitudinal Opinions for KoraFlow (before & after updates)
  const [op1] = await db
    .insert(customerOpinions)
    .values({
      consumerUserId: amakaId,
      consumerLabel: 'Amaka O.',
      businessId: kora.id,
      topicId: kPricing.id,
      questionOrStatement: 'How do you feel about our monthly subscription price?',
      responseText: 'Too expensive for what early-stage stores process each month.',
      sentiment: 'negative',
      sentimentConfidence: 0.92,
      sourceMethod: 'text',
      relatedFeature: 'Monthly Plan',
      reasonTag: 'Pricing Value',
      reassessmentStatus: 'reassessed',
      isSeeded: true,
      createdAt: daysAgo(92),
    })
    .returning();

  const [op1New] = await db
    .insert(customerOpinions)
    .values({
      consumerUserId: amakaId,
      consumerLabel: 'Amaka O.',
      businessId: kora.id,
      topicId: kPricing.id,
      businessUpdateId: pricingUpdate.id,
      questionOrStatement: pricingUpdate.reassessmentPrompt!,
      responseText: 'Starter Lite fits my margins much better now. I plan to stay subscribed.',
      sentiment: 'positive',
      sentimentConfidence: 0.94,
      sourceMethod: 'reassessment',
      relatedFeature: 'Starter Lite Plan',
      reasonTag: 'Pricing Value',
      reassessmentStatus: 'open',
      isSeeded: true,
      createdAt: daysAgo(10),
    })
    .returning();

  const [op2] = await db
    .insert(customerOpinions)
    .values({
      consumerUserId: kwameId,
      consumerLabel: 'Kwame M.',
      businessId: kora.id,
      topicId: kPricing.id,
      questionOrStatement: 'How do you feel about our monthly subscription price?',
      responseText: 'Base fee feels steep compared to local alternatives.',
      sentiment: 'negative',
      sentimentConfidence: 0.87,
      sourceMethod: 'text',
      relatedFeature: 'Monthly Plan',
      reasonTag: 'Pricing Value',
      reassessmentStatus: 'reassessed',
      isSeeded: true,
      createdAt: daysAgo(88),
    })
    .returning();

  const [op2New] = await db
    .insert(customerOpinions)
    .values({
      consumerUserId: kwameId,
      consumerLabel: 'Kwame M.',
      businessId: kora.id,
      topicId: kPricing.id,
      businessUpdateId: pricingUpdate.id,
      questionOrStatement: pricingUpdate.reassessmentPrompt!,
      responseText: 'Good improvement for Nigeria, still waiting for GHS local tier parity.',
      sentiment: 'neutral',
      sentimentConfidence: 0.78,
      sourceMethod: 'reassessment',
      relatedFeature: 'Starter Lite Plan',
      reasonTag: 'Regional Pricing',
      reassessmentStatus: 'open',
      isSeeded: true,
      createdAt: daysAgo(9),
    })
    .returning();

  const [op3] = await db
    .insert(customerOpinions)
    .values({
      consumerUserId: tundeId,
      consumerLabel: 'Tunde A.',
      businessId: kora.id,
      topicId: kPricing.id,
      questionOrStatement: 'How do you feel about our monthly subscription price?',
      responseText: 'Monthly plan is high relative to our refund tooling.',
      sentiment: 'negative',
      sentimentConfidence: 0.85,
      sourceMethod: 'text',
      relatedFeature: 'Monthly Plan',
      reasonTag: 'Pricing Value',
      reassessmentStatus: 'reassessed',
      isSeeded: true,
      createdAt: daysAgo(80),
    })
    .returning();

  const [op3New] = await db
    .insert(customerOpinions)
    .values({
      consumerUserId: tundeId,
      consumerLabel: 'Tunde A.',
      businessId: kora.id,
      topicId: kPricing.id,
      businessUpdateId: pricingUpdate.id,
      questionOrStatement: pricingUpdate.reassessmentPrompt!,
      responseText: 'Still feels high until chargeback fees are also reduced.',
      sentiment: 'negative',
      sentimentConfidence: 0.81,
      sourceMethod: 'reassessment',
      relatedFeature: 'Starter Lite Plan',
      reasonTag: 'Chargeback Fees',
      reassessmentStatus: 'open',
      isSeeded: true,
      createdAt: daysAgo(8),
    })
    .returning();

  await db.insert(customerOpinions).values([
    {
      consumerUserId: wanjikuId,
      consumerLabel: 'Wanjiku M.',
      businessId: kora.id,
      topicId: kSpeed.id,
      questionOrStatement: 'How reliable is same-day settlement?',
      responseText: 'The new 7 PM cutoff saved us twice this week with vendor orders.',
      sentiment: 'positive',
      sentimentConfidence: 0.93,
      sourceMethod: 'text',
      relatedFeature: 'Instant Settlement Wallet',
      reasonTag: 'Settlement Speed',
      isSeeded: true,
      createdAt: daysAgo(5),
    },
    {
      consumerUserId: amakaId,
      consumerLabel: 'Amaka O.',
      businessId: kora.id,
      topicId: kMobile.id,
      questionOrStatement: 'How easy is reconciliation in the mobile app?',
      responseText: 'Receipt filters sometimes reset when switching between NGN and USD wallets.',
      sentiment: 'negative',
      sentimentConfidence: 0.82,
      sourceMethod: 'text',
      relatedFeature: 'Mobile Dashboard',
      reasonTag: 'Filter Bug',
      isSeeded: true,
      createdAt: daysAgo(18),
    },
    {
      consumerUserId: kwameId,
      consumerLabel: 'Kwame M.',
      businessId: kora.id,
      topicId: kSpeed.id,
      questionOrStatement: 'How reliable is same-day settlement?',
      responseText: 'Fast on weekdays, would appreciate Saturday morning clearance.',
      sentiment: 'neutral',
      sentimentConfidence: 0.76,
      sourceMethod: 'text',
      relatedFeature: 'Instant Settlement Wallet',
      reasonTag: 'Weekend Payouts',
      isSeeded: true,
      createdAt: daysAgo(4),
    },
  ]);

  await db.insert(opinionReassessments).values([
    {
      previousOpinionId: op1.id,
      newOpinionId: op1New.id,
      consumerUserId: amakaId,
      businessId: kora.id,
      topicId: kPricing.id,
      businessUpdateId: pricingUpdate.id,
      promptText: pricingUpdate.reassessmentPrompt!,
      status: 'completed',
      changeOutcome: 'improved',
      previousSentiment: 'negative',
      newSentiment: 'positive',
      explanation: 'Lower monthly fee aligns with early-stage store volume.',
      requestedAt: daysAgo(14),
      respondedAt: daysAgo(10),
    },
    {
      previousOpinionId: op2.id,
      newOpinionId: op2New.id,
      consumerUserId: kwameId,
      businessId: kora.id,
      topicId: kPricing.id,
      businessUpdateId: pricingUpdate.id,
      promptText: pricingUpdate.reassessmentPrompt!,
      status: 'completed',
      changeOutcome: 'improved',
      previousSentiment: 'negative',
      newSentiment: 'neutral',
      explanation: 'Meaningful NGN drop; waiting on GHS parity.',
      requestedAt: daysAgo(14),
      respondedAt: daysAgo(9),
    },
    {
      previousOpinionId: op3.id,
      newOpinionId: op3New.id,
      consumerUserId: tundeId,
      businessId: kora.id,
      topicId: kPricing.id,
      businessUpdateId: pricingUpdate.id,
      promptText: pricingUpdate.reassessmentPrompt!,
      status: 'completed',
      changeOutcome: 'unchanged',
      previousSentiment: 'negative',
      newSentiment: 'negative',
      explanation: 'Chargeback fees remain a barrier.',
      requestedAt: daysAgo(14),
      respondedAt: daysAgo(8),
    },
  ]);

  // Poll for KoraFlow
  const [koraPoll] = await db
    .insert(polls)
    .values({
      businessId: kora.id,
      topicId: kMobile.id,
      authorUserId: koraOwnerId,
      title: 'Which Q1 merchant dashboard improvement matters most to you?',
      description: 'Help us rank engineering focus for the next release cycle.',
      pollType: 'single_choice',
      audience: 'public',
      isAnonymous: false,
      resultsVisibility: 'always',
      endsAt: daysAgo(-14),
    })
    .returning();

  const kPollOpts = await db
    .insert(pollOptions)
    .values([
      { pollId: koraPoll.id, label: 'Multi-currency filter persistence & CSV export', sortOrder: 0 },
      { pollId: koraPoll.id, label: 'Saturday morning automated payouts', sortOrder: 1 },
      { pollId: koraPoll.id, label: 'Lower dispute / chargeback handling fees', sortOrder: 2 },
      { pollId: koraPoll.id, label: 'WhatsApp instant payment notifications', sortOrder: 3 },
    ])
    .returning();

  await db.insert(pollResponses).values([
    { pollId: koraPoll.id, userId: amakaId, optionIds: [kPollOpts[0].id] },
    { pollId: koraPoll.id, userId: kwameId, optionIds: [kPollOpts[1].id] },
    { pollId: koraPoll.id, userId: tundeId, optionIds: [kPollOpts[2].id] },
    { pollId: koraPoll.id, userId: wanjikuId, optionIds: [kPollOpts[0].id] },
  ]);

  // Sample CSV integration + clearly separated external reviews
  const [csvInt] = await db
    .insert(externalIntegrations)
    .values({
      businessId: kora.id,
      provider: 'csv_import',
      displayName: 'CSV Review Upload',
      status: 'active',
      configSummary: 'Manual CSV import with duplicate detection on source ID.',
      lastSyncedAt: daysAgo(6),
      recordCount: 2,
    })
    .returning();

  await db.insert(externalIntegrations).values([
    {
      businessId: kora.id,
      provider: 'google_play',
      displayName: 'Google Play Console',
      status: 'not_connected',
      configSummary: 'Connect authorized Play Developer API credentials when ready.',
    },
    {
      businessId: kora.id,
      provider: 'website_widget',
      displayName: 'Website Feedback Widget',
      status: 'not_connected',
      configSummary: 'Embed first-party feedback capture snippet on your site.',
    },
  ]);

  await db.insert(importedReviews).values([
    {
      businessId: kora.id,
      integrationId: csvInt.id,
      sourcePlatform: 'Google Play (CSV Sample)',
      externalId: 'gp-sample-101',
      authorLabel: 'Merchant Reviewer',
      rating: 4,
      body: 'Payouts landed quickly today, though receipt PDF formatting needs spacing polish.',
      aiSentiment: 'positive',
      topicGuess: 'Settlement Speed',
      originalTimestamp: daysAgo(15),
    },
    {
      businessId: kora.id,
      integrationId: csvInt.id,
      sourcePlatform: 'App Store (CSV Sample)',
      externalId: 'as-sample-204',
      authorLabel: 'Store Reviewer',
      rating: 3,
      body: 'Good dashboard overall; support took a full day to clarify an international hold.',
      aiSentiment: 'neutral',
      topicGuess: 'Customer Support',
      originalTimestamp: daysAgo(11),
    },
  ]);

  // 2. Zuri Express (Logistics, Nairobi)
  const [zuri] = await db
    .insert(businesses)
    .values({
      slug: 'zuri-express',
      ownerUserId: zuriOwnerId,
      name: 'Zuri Express',
      tagline: 'Same-day urban courier & cold-chain dispatch',
      description:
        'Sample pilot workspace showcasing consumer delivery feedback and reassessment tracking across Nairobi and Mombasa.',
      industry: 'Logistics',
      category: 'Delivery & Mobility',
      location: 'Nairobi, Kenya',
      website: 'https://example.org/zuri',
      socialHandle: '@zuriexpress',
      logoInitials: 'ZE',
      accentColor: '#16A37A',
      productsSummary: ['Express Parcel', 'Cold-Chain Groceries', 'Business API Dispatch'],
      verificationStatus: 'verified',
      subscriptionPlan: 'free',
      isSeeded: true,
      createdAt: daysAgo(90),
    })
    .returning();

  await db.insert(subscriptions).values({
    businessId: zuri.id,
    plan: 'free',
    billingCycle: 'monthly',
    currency: 'USD',
    amountCents: 0,
    provider: 'sample_seed',
    status: 'active',
  });

  const zuriTopics = await db
    .insert(topics)
    .values([
      { businessId: zuri.id, name: 'Delivery Windows', slug: 'delivery-windows', description: 'On-time pickup and drop-off predictability.' },
      { businessId: zuri.id, name: 'Live Tracking', slug: 'live-tracking', description: 'Map pin accuracy and SMS ETA updates.' },
    ])
    .returning();

  await db.insert(posts).values({
    businessId: zuri.id,
    authorUserId: zuriOwnerId,
    topicId: zuriTopics[0].id,
    postType: 'question',
    title: 'Should we add guaranteed 2-hour evening delivery windows?',
    body: 'Several Nairobi shoppers mentioned missing midday drop-offs. Would you pay a small surcharge for a guaranteed 6–8 PM arrival window, or prefer free standard next-day delivery?',
    createdAt: daysAgo(6),
  });

  const [zuriPoll] = await db
    .insert(polls)
    .values({
      businessId: zuri.id,
      topicId: zuriTopics[0].id,
      authorUserId: zuriOwnerId,
      title: 'Preferred evening delivery option?',
      description: 'Vote to shape our pilot route schedule.',
      pollType: 'single_choice',
      resultsVisibility: 'always',
      endsAt: daysAgo(-10),
    })
    .returning();

  const zOpts = await db
    .insert(pollOptions)
    .values([
      { pollId: zuriPoll.id, label: 'Guaranteed 6–8 PM slot (small fee)', sortOrder: 0 },
      { pollId: zuriPoll.id, label: 'Keep free standard next-day window', sortOrder: 1 },
      { pollId: zuriPoll.id, label: 'Pickup locker near transit hubs', sortOrder: 2 },
    ])
    .returning();

  await db.insert(pollResponses).values([
    { pollId: zuriPoll.id, userId: wanjikuId, optionIds: [zOpts[0].id] },
    { pollId: zuriPoll.id, userId: tundeId, optionIds: [zOpts[2].id] },
  ]);

  await db.insert(customerOpinions).values([
    {
      consumerUserId: wanjikuId,
      consumerLabel: 'Wanjiku M.',
      businessId: zuri.id,
      topicId: zuriTopics[1].id,
      questionOrStatement: 'How accurate is live rider tracking?',
      responseText: 'SMS ETAs are reliable, though the map marker freezes near Westlands.',
      sentiment: 'neutral',
      sentimentConfidence: 0.79,
      sourceMethod: 'text',
      reasonTag: 'Map Accuracy',
      isSeeded: true,
      createdAt: daysAgo(20),
    },
    {
      consumerUserId: kwameId,
      consumerLabel: 'Kwame M.',
      businessId: zuri.id,
      topicId: zuriTopics[0].id,
      questionOrStatement: 'How satisfied are you with delivery speed?',
      responseText: 'Parcels arrived intact and riders called 10 minutes ahead.',
      sentiment: 'positive',
      sentimentConfidence: 0.91,
      sourceMethod: 'text',
      reasonTag: 'Rider Communication',
      isSeeded: true,
      createdAt: daysAgo(8),
    },
  ]);

  // 3. Savanna Desk (Verification pending SaaS)
  const [savanna] = await db
    .insert(businesses)
    .values({
      slug: 'savanna-desk',
      ownerUserId: koraOwnerId,
      name: 'Savanna Desk',
      tagline: 'Lightweight inventory & invoicing for retail teams',
      description:
        'Sample unverified/pending business showing how PLUSE1 distinguishes verification states instead of granting badges automatically.',
      industry: 'SaaS',
      category: 'Business Software',
      location: 'Accra, Ghana',
      website: 'https://example.org/savanna',
      logoInitials: 'SD',
      accentColor: '#334155',
      productsSummary: ['POS Lite', 'Stock Alerts', 'VAT Reporting'],
      verificationStatus: 'pending',
      subscriptionPlan: 'free',
      isSeeded: true,
      createdAt: daysAgo(30),
    })
    .returning();

  await db.insert(subscriptions).values({
    businessId: savanna.id,
    plan: 'free',
    billingCycle: 'monthly',
    currency: 'USD',
    amountCents: 0,
    provider: 'sample_seed',
    status: 'active',
  });

  await db.insert(businessVerifications).values({
    businessId: savanna.id,
    registrationNumber: 'CS-SAMPLE-8821',
    jurisdiction: 'RGD Ghana (Sample)',
    documentSummary: 'Awaiting administrator review of registration certificate.',
    websiteDomain: 'example.org/savanna',
    status: 'pending',
    submittedAt: daysAgo(5),
  });

  await db.insert(topics).values([
    { businessId: savanna.id, name: 'Offline Mode', slug: 'offline-mode', description: 'Sync resilience during intermittent connectivity.' },
    { businessId: savanna.id, name: 'Onboarding', slug: 'onboarding', description: 'Ease of importing initial store catalogs.' },
  ]);

  await db.insert(posts).values({
    businessId: savanna.id,
    authorUserId: koraOwnerId,
    postType: 'announcement',
    title: 'Testing offline-first receipt queueing',
    body: 'Retailers asked for uninterrupted checkout during network drops. Our beta queue stores sales locally and syncs automatically when connection returns.',
    createdAt: daysAgo(4),
  });

  return { seeded: true, message: 'Sample pilot network seeded successfully.' };
}
