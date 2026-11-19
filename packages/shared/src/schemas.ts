import { z } from 'zod';
import { PlatformType, ApprovalMode, PinStatus } from './enums.js';

export const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

export const CreateWebsiteSchema = z.object({
  name: z.string().min(2).max(100),
  domain: z.string().min(3).max(255),
  baseUrl: z.string().url(),
  platform: z.nativeEnum(PlatformType).default(PlatformType.WORDPRESS),
  rssUrl: z.string().url().optional().nullable(),
  sitemapUrl: z.string().url().optional().nullable(),
  wpRestUrl: z.string().url().optional().nullable(),
  defaultLanguage: z.string().default('en'),
  targetCountry: z.string().default('US'),
  timezone: z.string().default('UTC'),
  importFrequencyMin: z.number().int().min(15).max(1440).default(60),
});

export const ImportUrlSchema = z.object({
  url: z.string().url(),
});

export const CreateNicheSchema = z.object({
  name: z.string().min(2).max(100),
  description: z.string().optional().nullable(),
  audienceProfile: z.string().optional().nullable(),
  targetCountry: z.string().default('US'),
  language: z.string().default('en'),
  keywordSeeds: z.array(z.string()).default([]),
  brandVoice: z.string().optional().nullable(),
  visualStyle: z.string().optional().nullable(),
});

export const CreateCampaignSchema = z.object({
  websiteId: z.string().uuid(),
  nicheId: z.string().uuid(),
  name: z.string().min(2).max(100),
  approvalMode: z.nativeEnum(ApprovalMode).default(ApprovalMode.MANUAL_REVIEW),
  qualityThreshold: z.number().int().min(50).max(100).default(80),
  dailyPinCap: z.number().int().min(1).max(50).default(5),
  creativeCount: z.number().int().min(1).max(15).default(5),
  utmTemplate: z.string().optional().nullable(),
});

export const GenerateCreativesSchema = z.object({
  articleId: z.string().uuid(),
  campaignId: z.string().uuid(),
  count: z.number().int().min(1).max(15).default(5),
});

export const UpdateCreativeSchema = z.object({
  title: z.string().min(5).max(100).optional(),
  description: z.string().min(20).max(500).optional(),
  altText: z.string().max(500).optional().nullable(),
  destinationUrl: z.string().url().optional(),
  templateId: z.string().optional(),
});
