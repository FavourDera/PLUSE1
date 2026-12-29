export interface UserAccount {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  role: 'consumer' | 'business' | 'admin' | string;
  avatarUrl: string | null;
  onboardingCompleted: boolean;
  isSuspended: boolean;
}

export interface ConsumerProfile {
  id: number;
  userId: number;
  displayName: string;
  bio: string;
  location: string;
  interests: string[];
  allowIdentifiableFeedback: boolean;
  reassessmentFrequency: string;
  notifyUpdates: boolean;
  notifyReassessments: boolean;
}

export interface BusinessItem {
  id: number;
  slug: string;
  ownerUserId: number | null;
  name: string;
  tagline: string;
  description: string;
  industry: string;
  category: string;
  location: string;
  website: string | null;
  socialHandle: string | null;
  logoInitials: string;
  accentColor: string;
  productsSummary: string[];
  verificationStatus: 'unverified' | 'pending' | 'verified' | 'rejected' | 'suspended' | string;
  subscriptionPlan: 'free' | 'pro' | 'enterprise' | string;
  isSeeded: boolean;
  followerCount?: number;
  isFollowing?: boolean;
  canManage?: boolean;
  opinionSummary?: {
    sampleSize: number;
    positivePct: number;
    neutralPct: number;
    negativePct: number;
  };
}

export interface TopicItem {
  id: number;
  businessId: number;
  name: string;
  slug: string;
  description: string;
}

export interface BusinessUpdateItem {
  id: number;
  businessId: number;
  topicId: number | null;
  title: string;
  summary: string;
  updateType: string;
  versionLabel: string | null;
  triggersReassessment: boolean;
  reassessmentPrompt: string | null;
  publishedAt: string;
}

export interface FeedPost {
  id: number;
  businessId: number;
  topicId: number | null;
  businessUpdateId: number | null;
  postType: string;
  title: string;
  body: string;
  isPinned: boolean;
  createdAt: string;
  businessName: string;
  businessInitials: string;
  businessAccent: string;
  businessVerification: string;
  businessIndustry: string;
  businessIsSeeded: boolean;
  commentCount: number;
  reactionCount: number;
  myReaction: string | null;
}

export interface CommentItem {
  id: number;
  body: string;
  isOfficialResponse: boolean;
  createdAt: string;
  authorName: string;
  authorRole: string;
}

export interface PollOptionItem {
  id: number;
  label: string;
  votes: number;
}

export interface PollItem {
  id: number;
  businessId: number;
  topicId: number | null;
  title: string;
  description: string;
  pollType: string;
  isAnonymous: boolean;
  resultsVisibility: string;
  status: string;
  endsAt: string | null;
  createdAt: string;
  businessName: string;
  businessInitials: string;
  businessVerification: string;
  options: PollOptionItem[];
  totalResponses: number;
  hasVoted: boolean;
  myOptionIds: number[];
}

export interface OpinionItem {
  id: number;
  businessId: number;
  businessName?: string;
  businessInitials?: string;
  topicId: number | null;
  topicName?: string | null;
  businessUpdateId: number | null;
  audioSubmissionId: number | null;
  consumerLabel?: string;
  questionOrStatement: string;
  responseText: string;
  sentiment: 'positive' | 'neutral' | 'negative' | string;
  sentimentConfidence: number;
  sourceMethod: string;
  sourceOrigin?: string;
  relatedFeature?: string | null;
  reasonTag: string | null;
  reassessmentStatus: string;
  isAnonymous?: boolean;
  isSeeded?: boolean;
  createdAt: string;
}

export interface ReassessmentItem {
  id: number;
  previousOpinionId: number;
  newOpinionId: number | null;
  businessId: number;
  businessName: string;
  topicName: string | null;
  updateTitle: string | null;
  updateSummary: string | null;
  promptText: string;
  status: 'pending' | 'completed' | 'skipped' | string;
  changeOutcome: string | null;
  previousSentiment: string;
  newSentiment: string | null;
  explanation: string | null;
  requestedAt: string;
  respondedAt: string | null;
}

export interface IntelligenceReport {
  business: {
    id: number;
    name: string;
    subscriptionPlan: string;
    isSeeded: boolean;
  };
  period: string;
  usingFallbackAllTime: boolean;
  reportingWindowStart: string;
  reportingWindowEnd: string;
  nativeFeedback: {
    sampleSize: number;
    allTimeSampleSize: number;
    participatingCustomers: number;
    positiveCount: number;
    neutralCount: number;
    negativeCount: number;
    positivePct: number;
    neutralPct: number;
    negativePct: number;
    smallSampleWarning: boolean;
    voiceCount: number;
  };
  longitudinalChanges: {
    reassessmentsRequested: number;
    reassessmentsCompleted: number;
    reassessmentsSkipped: number;
    participationRatePct: number;
    improvedCount: number;
    unchangedCount: number;
    worsenedCount: number;
    improvementRatePct: number;
    deteriorationRatePct: number;
    unchangedRatePct: number;
  };
  externalReviews: {
    sampleSize: number;
    positiveCount: number;
    neutralCount: number;
    negativeCount: number;
    note: string;
  };
  topicBreakdown: Array<{
    topic: string;
    positive: number;
    neutral: number;
    negative: number;
    total: number;
  }>;
  recurringComplaints: Array<{ reason: string; count: number }>;
  trendSeries: Array<{ label: string; positive: number; neutral: number; negative: number }>;
}

export interface NotificationItem {
  id: number;
  type: string;
  title: string;
  body: string;
  linkTab: string | null;
  relatedId: number | null;
  isRead: boolean;
  createdAt: string;
}

export interface MeResponse {
  user: UserAccount;
  profile: ConsumerProfile;
  businesses: BusinessItem[];
  unreadNotifications: number;
  pendingReassessments: number;
}

export type ActiveTab =
  | 'feed'
  | 'discover'
  | 'polls'
  | 'voice'
  | 'opinions'
  | 'assistant'
  | 'notifications'
  | 'business_hub'
  | 'intelligence'
  | 'admin';
