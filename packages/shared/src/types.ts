import { UserRole, PlatformType, ApprovalMode, AccessTier, PinStatus, JobStatus } from './enums.js';

export interface UserDto {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  isActive: boolean;
}

export interface WebsiteDto {
  id: string;
  name: string;
  domain: string;
  baseUrl: string;
  platform: PlatformType;
  rssUrl?: string | null;
  sitemapUrl?: string | null;
  wpRestUrl?: string | null;
  defaultLanguage: string;
  targetCountry: string;
  timezone: string;
  importFrequencyMin: number;
  isActive: boolean;
  articlesCount?: number;
  lastSyncAt?: string | null;
  lastSyncError?: string | null;
}

export interface ArticleDto {
  id: string;
  websiteId: string;
  canonicalUrl: string;
  title: string;
  excerpt?: string | null;
  content: string;
  featuredImage?: string | null;
  author?: string | null;
  categories: string[];
  tags: string[];
  publishDate?: string | null;
  wordCount: number;
  contentHash: string;
  healthStatus: 'HEALTHY' | 'UNCHECKED' | 'WARNING' | 'ERROR';
  creativesCount?: number;
  createdAt: string;
}

export interface NicheDto {
  id: string;
  name: string;
  description?: string | null;
  audienceProfile?: string | null;
  targetCountry: string;
  language: string;
  keywordSeeds: string[];
  brandVoice?: string | null;
  visualStyle?: string | null;
}

export interface CampaignDto {
  id: string;
  websiteId: string;
  nicheId: string;
  name: string;
  approvalMode: ApprovalMode;
  qualityThreshold: number;
  dailyPinCap: number;
  creativeCount: number;
  utmTemplate?: string | null;
  isActive: boolean;
  websiteName?: string;
  nicheName?: string;
  scheduledPinsCount?: number;
}

export interface PinterestAccountDto {
  id: string;
  pinterestUserId: string;
  username?: string | null;
  displayName?: string | null;
  avatarUrl?: string | null;
  accessTier: AccessTier;
  grantedScopes: string[];
  isActive: boolean;
  lastApiCheckAt?: string | null;
  lastPublishAt?: string | null;
  boardsCount?: number;
}

export interface BoardDto {
  id: string;
  accountId: string;
  externalBoardId: string;
  name: string;
  description?: string | null;
  privacy: string;
  pinCount: number;
}

export interface QualityScoreBreakdown {
  totalScore: number;
  relevanceScore: number;
  accuracyScore: number;
  visualScore: number;
  copyScore: number;
  keywordScore: number;
  originalityScore: number;
  technicalScore: number;
  hardFails: string[];
  reasons: string[];
}

export interface PinCreativeDto {
  id: string;
  articleId: string;
  campaignId: string;
  conceptId?: string | null;
  title: string;
  description: string;
  altText?: string | null;
  destinationUrl: string;
  templateId: string;
  imageUrl: string;
  thumbnailUrl?: string | null;
  qualityScore?: number | null;
  status: PinStatus;
  qualityBreakdown?: QualityScoreBreakdown | null;
  rejectionReason?: string | null;
  articleTitle?: string;
  campaignName?: string;
  createdAt: string;
}

export interface ScheduledPinDto {
  id: string;
  creativeId: string;
  accountId: string;
  boardId: string;
  status: PinStatus;
  externalPinId?: string | null;
  externalPinUrl?: string | null;
  scheduledFor: string;
  publishedAt?: string | null;
  lastError?: string | null;
  creative?: PinCreativeDto;
  boardName?: string;
}

export interface AutomationRuleDto {
  id: string;
  campaignId: string;
  name: string;
  triggerEvent: string;
  conditionsJson: Record<string, any>;
  actionsJson: Record<string, any>;
  isEnabled: boolean;
  maxSpendUsd?: number | null;
  currentSpendUsd: number;
  runCount: number;
}

export interface OverviewMetricsDto {
  websitesCount: number;
  articlesCount: number;
  draftsCount: number;
  needsReviewCount: number;
  approvedCount: number;
  scheduledCount: number;
  publishedCount: number;
  failedCount: number;
  pinterestImpressions: number;
  pinterestOutboundClicks: number;
  ga4Sessions: number;
  ga4Pageviews: number;
  adSenseEstimatedEarnings: number;
  aiComputeSpend: number;
  netEstimatedProfit: number;
  accountSafetyStatus: 'HEALTHY' | 'WARNING' | 'CRITICAL';
}
