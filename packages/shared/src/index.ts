import { z } from "zod";

export * from "./hacker-news.js";

export const pollingIntervalSchema = z.number().int().min(5).max(1440);
export const fetchTimeoutSecondsSchema = z.number().int().min(5).max(60);
export const emailSchema = z.email().trim().toLowerCase();
export const passwordSchema = z.string().min(8, "Use at least 8 characters.").max(128, "Use 128 characters or fewer.");
const feedUrlSchema = z.url("Enter a full web address, such as https://example.com.");
export const nullableStringSchema = z.string().trim().min(1).nullable().optional();

export const bootstrapInputSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  instanceName: z.string().trim().min(1).max(80),
  defaultPollMinutes: pollingIntervalSchema,
});

export const loginInputSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
});

export const changePasswordInputSchema = z.object({
  currentPassword: passwordSchema,
  newPassword: passwordSchema,
});

export const createSubscriptionInputSchema = z.object({
  url: feedUrlSchema,
  displayName: nullableStringSchema,
  overridePollMinutes: pollingIntervalSchema.nullish(),
  overrideFetchTimeoutSeconds: fetchTimeoutSecondsSchema.nullish(),
  includeInAggregateViews: z.boolean().optional(),
});

export const updateSubscriptionInputSchema = z.object({
  displayName: nullableStringSchema,
  enabled: z.boolean().optional(),
  overridePollMinutes: pollingIntervalSchema.nullish(),
  overrideFetchTimeoutSeconds: fetchTimeoutSecondsSchema.nullish(),
  includeInAggregateViews: z.boolean().optional(),
  url: feedUrlSchema.optional(),
});

export const subscriptionTransferItemSchema = z.object({
  displayName: z.string().nullable(),
  enabled: z.boolean(),
  includeInAggregateViews: z.boolean().default(true),
  overridePollMinutes: z.number().int().nullable(),
  overrideFetchTimeoutSeconds: z.number().int().nullable(),
  url: z.url(),
});

export const subscriptionTransferSchema = z.object({
  exportedAt: z.iso.datetime(),
  subscriptions: z.array(subscriptionTransferItemSchema),
  type: z.literal("rss-boi/subscriptions"),
  version: z.literal(1),
});

export const subscriptionImportResultSchema = z.object({
  created: z.number().int(),
  updated: z.number().int(),
});

export const entryQuerySchema = z.object({
  feedId: z.string().cuid().optional(),
  status: z.enum(["all", "unread"]).default("all"),
  publishedAfter: z.iso.datetime().optional(),
  publishedBefore: z.iso.datetime().optional(),
  cursor: z.string().max(256).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const bulkMarkReadInputSchema = z.object({
  feedId: z.string().cuid().optional(),
  publishedAfter: z.iso.datetime().optional(),
  publishedBefore: z.iso.datetime().optional(),
});

// `markedAt` identifies the batch, so the same request can be undone.
export const bulkMarkReadResultSchema = z.object({
  count: z.number().int(),
  markedAt: z.iso.datetime(),
});

export const undoMarkReadInputSchema = z.object({
  markedAt: z.iso.datetime(),
});

export const hexColorSchema = z.string().regex(/^#[0-9a-f]{6}$/i);

export const customThemeSchema = z.object({
  id: z.string().regex(/^custom-[a-z0-9]{1,24}$/),
  name: z.string().trim().min(1).max(40),
  background: hexColorSchema,
  text: hexColorSchema,
  accent: hexColorSchema,
});

export const readingPreferencesSchema = z.object({
  typeface: z.enum([
    "literata",
    "sans",
    "atkinson",
    "google",
  ]).default("literata"),
  googleFont: z.string().trim().min(1).max(80).nullable().default(null),
  size: z.enum([
    "xs",
    "s",
    "m",
    "l",
    "xl",
    "xxl",
    "xxxl",
  ]).default("m"),
  lineSpacing: z.enum(["compact", "comfortable", "airy"]).default("comfortable"),
  width: z.enum(["narrow", "standard", "wide"]).default("standard"),
  themeMode: z.enum(["system", "fixed"]).default("system"),
  theme: z.string().min(1).max(40).default("midnight"),
  lightTheme: z.string().min(1).max(40).default("daylight"),
  darkTheme: z.string().min(1).max(40).default("midnight"),
  customThemes: z.array(customThemeSchema).max(12).default([]),
  feedSort: z.enum(["alphabetical", "unread-first"]).default("alphabetical"),
  accentColor: hexColorSchema.nullable().default(null),
});

export const updateSettingsInputSchema = z.object({
  defaultPollMinutes: pollingIntervalSchema.optional(),
  readingPreferences: readingPreferencesSchema.optional(),
});

export const fontCatalogSchema = z.object({
  available: z.boolean(),
  families: z.array(z.object({
    category: z.string(),
    family: z.string(),
  })),
  onServer: z.array(z.string()),
});

export const setupStatusSchema = z.object({
  instanceName: z.string().nullable(),
  setupCompleted: z.boolean(),
});

export const userSchema = z.object({
  id: z.string().cuid(),
  email: z.string(),
  role: z.enum(["ADMIN", "USER"]),
  status: z.enum(["ACTIVE", "DISABLED"]),
  defaultPollMinutes: z.number().int(),
  mustChangePassword: z.boolean(),
});

export const authSessionSchema = z.object({
  user: userSchema.nullable(),
});

export const feedSummarySchema = z.object({
  id: z.string().cuid(),
  url: z.string(),
  title: z.string().nullable(),
  siteUrl: z.string().nullable(),
  description: z.string().nullable(),
  lastFetchedAt: z.string().nullable(),
  lastSuccessAt: z.string().nullable(),
  nextFetchAt: z.string().nullable(),
  lastError: z.string().nullable(),
  failureCount: z.number().int(),
});

export const subscriptionSchema = z.object({
  id: z.string().cuid(),
  displayName: z.string().nullable(),
  enabled: z.boolean(),
  includeInAggregateViews: z.boolean(),
  overridePollMinutes: z.number().int().nullable(),
  overrideFetchTimeoutSeconds: z.number().int().nullable(),
  effectivePollMinutes: z.number().int(),
  unreadCount: z.number().int(),
  feed: feedSummarySchema,
});

export const feedDebugSchema = z.object({
  subscriptionId: z.string().cuid(),
  feed: feedSummarySchema.extend({
    lastResponseBody: z.string().nullable(),
    lastResponseContentType: z.string().nullable(),
    lastResponseStatus: z.number().int().nullable(),
  }),
});

const entryBaseSchema = z.object({
  id: z.string().cuid(),
  title: z.string().nullable(),
  url: z.string().nullable(),
  author: z.string().nullable(),
  publishedAt: z.string().nullable(),
  // Not on the page its feed follows, so left out of the feed's unread count.
  isDelisted: z.boolean(),
  isRead: z.boolean(),
  feed: z.object({
    id: z.string().cuid(),
    title: z.string().nullable(),
    siteUrl: z.string().nullable(),
  }),
});

// The list omits article bodies and carries a short plain-text preview
// instead; the full article is fetched per entry when it is opened.
export const entryListItemSchema = entryBaseSchema.extend({
  preview: z.string(),
});

export const entrySchema = entryBaseSchema.extend({
  summary: z.string().nullable(),
  contentHtml: z.string().nullable(),
  // Only set when the entry's comments can be loaded to read in the app.
  commentsUrl: z.string().nullable(),
});

// `html` is null for a deleted comment that still has replies.
export const commentSchema = z.object({
  id: z.number().int(),
  author: z.string().nullable(),
  html: z.string().nullable(),
  publishedAt: z.string(),
  get replies() {
    return z.array(commentSchema);
  },
});

export const entryCommentsSchema = z.object({
  comments: z.array(commentSchema),
  count: z.number().int(),
});

export const entryListSchema = z.object({
  entries: z.array(entryListItemSchema),
  // Whether the entries are in the site's own order rather than newest first.
  isRanked: z.boolean(),
  nextCursor: z.string().nullable(),
});

export const settingsSchema = z.object({
  defaultPollMinutes: z.number().int(),
  readingPreferences: readingPreferencesSchema,
});

export type BootstrapInput = z.infer<typeof bootstrapInputSchema>;
export type LoginInput = z.infer<typeof loginInputSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordInputSchema>;
export type CreateSubscriptionInput = z.infer<typeof createSubscriptionInputSchema>;
export type UpdateSubscriptionInput = z.infer<typeof updateSubscriptionInputSchema>;
export type SubscriptionTransferDto = z.infer<typeof subscriptionTransferSchema>;
export type SubscriptionImportResultDto = z.infer<typeof subscriptionImportResultSchema>;
export type EntryQuery = z.infer<typeof entryQuerySchema>;
export type BulkMarkReadInput = z.infer<typeof bulkMarkReadInputSchema>;
export type BulkMarkReadResult = z.infer<typeof bulkMarkReadResultSchema>;
export type UpdateSettingsInput = z.infer<typeof updateSettingsInputSchema>;
export type SetupStatus = z.infer<typeof setupStatusSchema>;
export type UserDto = z.infer<typeof userSchema>;
export type AuthSession = z.infer<typeof authSessionSchema>;
export type FeedSummary = z.infer<typeof feedSummarySchema>;
export type SubscriptionDto = z.infer<typeof subscriptionSchema>;
export type FeedDebugDto = z.infer<typeof feedDebugSchema>;
export type EntryDto = z.infer<typeof entrySchema>;
export type EntryListItemDto = z.infer<typeof entryListItemSchema>;
export type EntryListDto = z.infer<typeof entryListSchema>;
export type CommentDto = z.infer<typeof commentSchema>;
export type EntryCommentsDto = z.infer<typeof entryCommentsSchema>;
export type SettingsDto = z.infer<typeof settingsSchema>;
export type ReadingPreferences = z.infer<typeof readingPreferencesSchema>;
export type CustomTheme = z.infer<typeof customThemeSchema>;
export type FontCatalogDto = z.infer<typeof fontCatalogSchema>;
