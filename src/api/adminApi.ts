import axios from 'axios';
import type { RestaurantAd } from './restaurantAdsApi';

// AGF E4-M1: the Super Admin console's own API client and session (SC5). It uses its own storage key, never sends or
// clears the owner's `token`, and a 401 ends only the admin session. The backend checks the ADMIN role on every request.

export const ADMIN_TOKEN_KEY = 'adminToken';

export type AdminSummary = { id: string; email: string; fullName?: string; role: string };
export type AdminAuditItem = {
  id: string; occurredAt: string; actorLabel: string; action: string; outcome: 'SUCCESS' | 'FAILURE';
  detail: string | null; targetType: string | null; targetId: string | null;
};
export type AdminAuditPage = { items: AdminAuditItem[]; page: number; size: number; total: number };

// AGF E4-M2: the platform monetization configuration (Setting 1 = Model 1 only; Setting 2 = Models 2-4, at least one).
export type MonetizationSetting = 'SETTING_1' | 'SETTING_2';
export type MonetizationModel = 'MODEL_1' | 'MODEL_2' | 'MODEL_3' | 'MODEL_4';
export type MonetizationConfig = {
  configured: boolean; version?: number; setting?: MonetizationSetting; models?: MonetizationModel[];
  effectiveFrom?: string; changedAt?: string; changedBy?: string;
};
/** AGF-S2-62: owners and guests have menu colors only while both released (server setting) and enabled (this switch) are true */
export type MenuColorsState = { released: boolean; enabled: boolean; rowVersion?: number; changedAt?: string; changedBy?: string; restaurantsWithColors: number };
export type MonetizationConfigChange = { setting: MonetizationSetting; models: MonetizationModel[]; expectedVersion: number };
export type MonetizationHistoryPage = { items: MonetizationConfig[]; page: number; size: number; total: number };

// AGF E4-M3: plans, a read-only restaurant list and manual subscription records (no payment verified).
export type SubscriptionPlan = { code: MonetizationModel; model: MonetizationModel; setting: MonetizationSetting;
  adSource: 'NONE' | 'AGAFARI' | 'RESTAURANT'; paid: boolean; enabledByCurrentConfiguration: boolean };
export type AdminBusiness = { id: string; name: string; slug: string; createdAt: string; subscriptionStatus: string | null; planCode: string | null;
  grandfathered?: boolean };
export type AdminBusinessPage = { items: AdminBusiness[]; page: number; size: number; total: number };
export type Subscription = {
  id: string; businessId: string; planCode: MonetizationModel; status: 'TRIAL' | 'ACTIVE' | 'GRANDFATHERED' | 'EXPIRED';
  configVersion: number; periodEnd: string | null; transitionDate: string | null; source: 'MANUAL' | 'PROVIDER' | 'TRIAL';
  paymentVerified: boolean; sourceLabel: string | null; createdAt: string; createdBy: string; updatedAt: string;
  endedAt: string | null; rowVersion: number; outsideCurrentConfiguration: boolean;
  effectiveStatus?: 'TRIAL' | 'ACTIVE' | 'GRANDFATHERED' | 'EXPIRED'; effectiveEnd?: string | null; // AGF E4-M5
  grandfathering?: GrandfatheringInfo; // AGF E4-M6: present only while grandfathered
};
// AGF E4-M6: the approved end (period end, or an open-ended subscription's valid transition date, or none). With
// transitionsEnabled false this is information only.
export type GrandfatheringInfo = { until?: string; untilSource: 'PERIOD_END' | 'TRANSITION_DATE' | 'NONE'; transitionDateIgnored: boolean;
  transitionsEnabled: boolean; overdue: boolean };
// AGF E4-M7: an Agafari ad. Schedule = UTC instants plus the same moments as local time and offset in scheduleTimeZone
// (D-M7-1). servedImpressions: deliveries with a guest menu (not confirmed on-screen visibility).
export type AgafariAd = {
  id: string; title: string; body: string; titleAm?: string; bodyAm?: string; linkUrl: string; imageUrl?: string; imageAlt?: string;
  startsAt: string; endsAt?: string; scheduleTimeZone: string; startLocal: string; startOffset: string; endLocal?: string; endOffset?: string;
  status: 'ACTIVE' | 'PAUSED' | 'ARCHIVED'; servedImpressions: number; createdAt: string; updatedAt: string; rowVersion: number;
};
// AGF-S2-51: an ad's deliveries: all time, per restaurant-local day (last 30 days, days without any left out) and per restaurant
export type AdImpressions = { adId: string; total: number; days: { date: string; served: number }[];
  restaurants: { businessId: string; businessName: string; served: number }[] };
export type AdInput = {
  title: string; body: string; titleAm?: string; bodyAm?: string; linkUrl: string; timeZone: string; startLocal: string; endLocal?: string;
  startOffset?: string; endOffset?: string; rowVersion?: number;
};
export type GrandfatheringPreview = { grandfathered: number; byPlan: Record<string, number>; overdue: number; openEndedWithoutDate: number;
  transitionDatesNotApplying: number };
export type Entitlements = { mode: 'INACTIVE' | 'ACTIVE'; planCode: string | null; status: string | null;
  adSource: 'NONE' | 'AGAFARI' | 'RESTAURANT'; restaurantAdManager: boolean; limits: Record<string, number>; source: string | null; degraded: boolean };
export type PlanRequestSummary = { id: string; planCode: MonetizationModel; configVersion: number; requestedAt: string;
  rowVersion: number; outsideCurrentConfiguration: boolean };
export type BusinessSubscriptionView = { businessId: string; businessName: string; current?: Subscription;
  entitlements: Entitlements; monetizationActive: boolean; pendingRequest?: PlanRequestSummary; trialIntent?: TrialIntentSummary;
  timeZone?: string }; // AGF E4-M5: the restaurant's time zone, in which trial end dates are shown
// AGF E4-M5 recovery: a registration's trial intent; PENDING until the trial is created (after commit or by the daily retry)
export type TrialIntentSummary = { businessId: string; businessName?: string; status: 'PENDING' | 'STARTED' | 'NOT_STARTED';
  resolution?: string; configVersion: number; failedAttempts: number; lastAttemptAt?: string; lastError?: string; createdAt: string;
  resolvedAt?: string; needsAttention: boolean };
export type TrialIntentOverview = { pending: number; needsAttention: number; items: TrialIntentSummary[] };
// AGF E4-M4: owner plan requests; fulfilling records the E4-M3 manual subscription (no payment verified).
export type PlanRequest = { id: string; businessId: string; businessName?: string; planCode: MonetizationModel; configVersion: number;
  status: 'PENDING' | 'FULFILLED' | 'DECLINED' | 'WITHDRAWN'; requestedAt: string; requestedBy?: string; resolvedAt?: string;
  subscriptionId?: string; rowVersion: number; outsideCurrentConfiguration: boolean };
export type PlanRequestPage = { items: PlanRequest[]; page: number; size: number; total: number };
// AGF-S2-52: current manual subscriptions with a past or missing period end (read-only)
export type PeriodEndReportPage = { items: { subscriptionId: string; businessId: string; businessName: string | null; planCode: MonetizationModel; status: string;
  periodEnd: string | null; reason: 'PAST' | 'MISSING'; openEnded: boolean; rowVersion: number }[]; page: number; size: number; total: number };
export type SubscriptionRecord = { planCode: MonetizationModel; periodEnd?: string; expectedConfigVersion: number };

// AGF FE-4 (backend BE-6): the read-only publishing-gate dry run per market and its sign-off (register §56–§58)
export type PublishGateMarket = 'ET' | 'US';
export type PublishGateSection = 'EXEMPT' | 'ALLOWED' | 'BLOCKED' | 'PUBLISHED_WITHOUT_PLAN' | 'REVIEW' | 'NOT_GATED';
export type PublishGateCounts = { exempt: number; allowed: number; blocked: number; errors: number; total: number;
  publishedWithoutPlan: number; review: number; notGated: number };
export type PublishGateSignOff = { signedAt?: string; by?: string; cutOver?: string; fingerprint?: string; valid: boolean };
export type PublishGateSummary = { market: PublishGateMarket; generatedAt: string; cutOver?: string;
  config?: { version: number; setting: MonetizationSetting; models: MonetizationModel[] };
  ownerPlansVisible: boolean; trialsEnabled: boolean; selfServiceEnabled: boolean; periodEndEnabled: boolean; gateEnabled: boolean;
  billingEnabled: boolean; blockers: string[]; counts: PublishGateCounts; fingerprint: string; latestSignOff?: PublishGateSignOff };
export type PublishGateRow = { businessId?: string; name?: string; country?: string; createdAt?: string; ownerStatus?: string;
  emailVerified?: boolean; publishedMenus?: number; plan?: string; reason?: string; pendingRequest?: boolean; openCheckout?: boolean;
  paymentUnderReview?: boolean; flags?: string[]; menuId?: string; menuName?: string; restaurantSection?: string };
export type PublishGatePage = { section: PublishGateSection; items: PublishGateRow[]; page: number; size: number; total: number };
export type PublishGateSignOffResult = { market: PublishGateMarket; signedAt: string; cutOver: string; fingerprint: string };

// AGF SA-P1 (backend SUB-R3-01 /api/admin/prices): paid-plan price versions; the currency follows the market, amounts in minor units
export type PriceMarket = 'US' | 'ET';
export type PriceInterval = 'MONTH' | 'YEAR';
export type PlanPriceVersion = { id: string; planCode: MonetizationModel; market: PriceMarket; currency: string; interval: PriceInterval;
  amountMinor: number; version: number; providerPriceRef?: string | null; active: boolean; validFrom: string };
export type PlanPriceCreate = { planCode: MonetizationModel; market: PriceMarket; interval: PriceInterval; amountMinor: number;
  providerPriceRef: string | null; validFrom: string | null };

// AGF EX-F (register §91): billing exceptions for the Super Admin; businessId is null for a platform exception
// AGF D-4 (register §107, §109, §111): what resolving an exception must account for, and the structured evidence it sends
export type BillingExceptionObligations = { paymentProvider: string | null; refundEvidence: 'STRIPE_REFUND_ID' | 'EXTERNAL_METHOD_AND_REFERENCE';
  refund: 'NONE' | 'DUE' | 'HOLD'; refundSource: string | null; refundInProgress: boolean; refundedByAgafari: boolean; allowedRefundReasons: string[];
  expectedInvoice: string | null; cancellation: 'NONE' | 'REVIEW' | 'FORBIDDEN' | 'NOT_FOUND' | 'UNCLASSIFIED'; cancellationReasonCode: string | null;
  expectedSubscription: string | null; historicalHandBack: boolean; cancellationEvidenceAllowed: boolean; allowedCancellationReasons: string[]; verificationNote: string };
export type ResolutionEvidence = Partial<Record<'stripeRefundRef' | 'externalRefundMethod' | 'externalRefundReference' | 'stripeInvoiceRef' | 'refundReason'
  | 'stripeSubscriptionRef' | 'cancelledAt' | 'cancellationReason', string>>;
export type BillingExceptionSummary = { unresolved: number; open: number; escalated: number; autoHandling: number; overdue: number };
export type BillingExceptionItem = { id: string; code: string; status: string; businessId: string | null; businessName: string | null; amountMinor: number | null;
  currency: string | null; involvesCustomerFunds: boolean; createdAt: string; dueAt: string | null; overdue: boolean; claimedBy: string | null;
  escalatedTo: string | null; providerEventId: string | null; sourceJobId: string | null };
export type BillingExceptionPage = { items: BillingExceptionItem[]; page: number; size: number; total: number };
export type BillingExceptionView = { id: string; businessId: string | null; code: string; status: string; paymentId: string | null; checkoutId: string | null;
  providerEventId: string | null; refundRequestId: string | null; amountMinor: number | null; currency: string | null; paidAt: string | null;
  involvesCustomerFunds: boolean; ownerUserId: string | null; claimedAt: string | null; escalatedAt: string | null; escalationReason: string | null;
  escalatedTo: string | null; resolution: string | null; resolutionNote: string | null; resolvedBy: string | null; resolvedAt: string | null; createdAt: string;
  rowVersion: number; dueAt: string | null; immediate: boolean | null; overdue: boolean | null; calendarIncomplete: boolean | null; sourceJobId: string | null };
export type BillingExceptionHistoryItem = { id: string; occurredAt: string; actorLabel: string; action: string; targetType: string; targetId: string;
  outcome: string; detail: string | null };
export type ExceptionState = 'UNRESOLVED' | 'RESOLVED' | 'ALL';

export const adminClient = axios.create({
  baseURL: `${import.meta.env.VITE_API_BASE_URL ?? 'https://jemaw-menu-backend-spring.onrender.com'}/api`,
});

adminClient.interceptors.request.use((config) => {
  const token = localStorage.getItem(ADMIN_TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

adminClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const url: string = error?.config?.url ?? '';
    if (error?.response?.status === 401 && !url.startsWith('/admin/auth/login')) {
      localStorage.removeItem(ADMIN_TOKEN_KEY);
    }
    return Promise.reject(error);
  }
);

export const adminApi = {
  login: (email: string, password: string) =>
    adminClient.post<{ token: string; admin: AdminSummary }>('/admin/auth/login', { email, password }),
  me: () => adminClient.get<AdminSummary>('/admin/me'),
  // AGF FE-4 (BE-6): read only, except the sign-off; nothing here turns the gate on
  publishGateSummary: (market: PublishGateMarket) => adminClient.get<PublishGateSummary>('/admin/publish-gate/dry-run', { params: { market } }),
  publishGateSection: (market: PublishGateMarket, section: PublishGateSection, page: number, size: number) =>
    adminClient.get<PublishGatePage>(`/admin/publish-gate/dry-run/sections/${section}`, { params: { market, page, size } }),
  publishGateCsv: (market: PublishGateMarket) => adminClient.get<Blob>('/admin/publish-gate/dry-run.csv', { params: { market }, responseType: 'blob' }),
  signOffPublishGate: (market: PublishGateMarket, fingerprint: string) =>
    adminClient.post<PublishGateSignOffResult>('/admin/publish-gate/dry-run/sign-off', { market, fingerprint }),
  auditEvents: (page: number, size: number) => adminClient.get<AdminAuditPage>('/admin/audit-events', { params: { page, size } }),
  menuColors: () => adminClient.get<MenuColorsState>('/admin/menu-colors'),
  turnMenuColors: (enabled: boolean, rowVersion: number | null) => adminClient.put<MenuColorsState>('/admin/menu-colors', { enabled, rowVersion }),
  monetizationConfig: () => adminClient.get<MonetizationConfig>('/admin/monetization-config'),
  saveMonetizationConfig: (change: MonetizationConfigChange) => adminClient.put<MonetizationConfig>('/admin/monetization-config', change),
  monetizationHistory: (page: number, size: number) =>
    adminClient.get<MonetizationHistoryPage>('/admin/monetization-config/history', { params: { page, size } }),
  plans: () => adminClient.get<SubscriptionPlan[]>('/admin/plans'),
  businesses: (query: string, page: number, size: number, grandfathered?: boolean) =>
    adminClient.get<AdminBusinessPage>('/admin/businesses', { params: grandfathered ? { query, page, size, grandfathered } : { query, page, size } }),
  businessSubscription: (businessId: string) => adminClient.get<BusinessSubscriptionView>(`/admin/businesses/${businessId}/subscription`),
  subscriptionHistory: (businessId: string) => adminClient.get<Subscription[]>(`/admin/businesses/${businessId}/subscriptions`),
  periodEndReport: (page: number, size: number) => adminClient.get<PeriodEndReportPage>('/admin/subscriptions/period-end-report', { params: { page, size } }), // AGF-S2-52
  recordSubscription: (businessId: string, record: SubscriptionRecord) =>
    adminClient.post<Subscription>(`/admin/businesses/${businessId}/subscription`, record),
  endSubscription: (businessId: string, rowVersion: number) =>
    adminClient.patch<Subscription>(`/admin/businesses/${businessId}/subscription`, { status: 'EXPIRED', rowVersion }),
  // AGF E4-M5: trials (extend and end use the subscription PATCH)
  startTrial: (businessId: string, expectedConfigVersion: number) =>
    adminClient.post<Subscription>(`/admin/businesses/${businessId}/trial`, { expectedConfigVersion }),
  // the trial runs through this calendar day (YYYY-MM-DD) in the restaurant's time zone; the backend converts it
  extendTrial: (businessId: string, periodEndDate: string, rowVersion: number) =>
    adminClient.patch<Subscription>(`/admin/businesses/${businessId}/subscription`, { periodEndDate, rowVersion }),
  convertTrial: (businessId: string, expectedConfigVersion: number, rowVersion: number) =>
    adminClient.post<Subscription>(`/admin/businesses/${businessId}/trial/convert`, { expectedConfigVersion, rowVersion }),
  trialIntents: () => adminClient.get<TrialIntentOverview>('/admin/trial-intents'),
  // AGF E4-M7: Agafari ads (no delete: archive)
  ads: () => adminClient.get<AgafariAd[]>('/admin/ads'),
  adImpressions: (id: string) => adminClient.get<AdImpressions>(`/admin/ads/${id}/impressions`), // AGF-S2-51
  createAd: (input: AdInput) => adminClient.post<AgafariAd>('/admin/ads', input),
  updateAd: (id: string, input: AdInput) => adminClient.put<AgafariAd>(`/admin/ads/${id}`, input),
  pauseAd: (id: string, rowVersion: number) => adminClient.post<AgafariAd>(`/admin/ads/${id}/pause`, { rowVersion }),
  resumeAd: (id: string, rowVersion: number) => adminClient.post<AgafariAd>(`/admin/ads/${id}/resume`, { rowVersion }),
  archiveAd: (id: string, rowVersion: number) => adminClient.post<AgafariAd>(`/admin/ads/${id}/archive`, { rowVersion }),
  presignAdImage: (id: string, contentType: string) =>
    adminClient.post<{ uploadUrl: string; objectKey: string; expiresInSeconds: number }>(`/admin/ads/${id}/image/presign`, { contentType }),
  confirmAdImage: (id: string, objectKey: string, imageAlt: string, rowVersion: number) =>
    adminClient.post<AgafariAd>(`/admin/ads/${id}/image/confirm`, { objectKey, imageAlt, rowVersion }),
  removeAdImage: (id: string, rowVersion: number) => adminClient.post<AgafariAd>(`/admin/ads/${id}/image/remove`, { rowVersion }),
  // AGF E4-M8: oversight of restaurant ads (list, suspend with a reason, reinstate to Paused; no create, edit or archive)
  restaurantAds: (params: { businessId?: string; status?: string } = {}) => adminClient.get<RestaurantAd[]>('/admin/restaurant-ads', { params }),
  suspendRestaurantAd: (id: string, reason: string, rowVersion: number) =>
    adminClient.post<RestaurantAd>(`/admin/restaurant-ads/${id}/suspend`, { reason, rowVersion }),
  reinstateRestaurantAd: (id: string, rowVersion: number) => adminClient.post<RestaurantAd>(`/admin/restaurant-ads/${id}/reinstate`, { rowVersion }),
  // AGF E4-M6: the transition date of an open-ended grandfathered subscription (a calendar date, restaurant time zone)
  setTransitionDate: (businessId: string, transitionDate: string, rowVersion: number) =>
    adminClient.put<Subscription>(`/admin/businesses/${businessId}/subscription/transition-date`, { transitionDate, rowVersion }),
  clearTransitionDate: (businessId: string, rowVersion: number) =>
    adminClient.post<Subscription>(`/admin/businesses/${businessId}/subscription/transition-date/clear`, { rowVersion }),
  grandfatheringPreview: (setting: MonetizationSetting, models: MonetizationModel[]) =>
    adminClient.get<GrandfatheringPreview>('/admin/grandfathering/preview', { params: { setting, models: models.join(',') } }),
  planRequests: (status: string, page: number, size: number) =>
    adminClient.get<PlanRequestPage>('/admin/plan-requests', { params: { status, page, size } }),
  fulfilPlanRequest: (id: string, expectedConfigVersion: number, rowVersion: number) =>
    adminClient.post<PlanRequest>(`/admin/plan-requests/${id}/fulfil`, { expectedConfigVersion, rowVersion }),
  declinePlanRequest: (id: string, rowVersion: number) =>
    adminClient.post<PlanRequest>(`/admin/plan-requests/${id}/decline`, { rowVersion }),
  // AGF SA-P1: price versions (append-only; a new version is inactive until activated)
  prices: () => adminClient.get<PlanPriceVersion[]>('/admin/prices'),
  createPrice: (body: PlanPriceCreate) => adminClient.post<PlanPriceVersion>('/admin/prices', body),
  activatePrice: (id: string) => adminClient.post<PlanPriceVersion>(`/admin/prices/${encodeURIComponent(id)}/activate`),
  // AGF EX-F: billing exceptions (read, and the existing audited actions; each sends the row version back)
  exceptionSummary: () => adminClient.get<BillingExceptionSummary>('/admin/billing/exceptions/summary'),
  exceptions: (state: ExceptionState, page: number, size: number) =>
    adminClient.get<BillingExceptionPage>('/admin/billing/exceptions', { params: { state, page, size } }),
  exception: (id: string) => adminClient.get<BillingExceptionView>(`/admin/billing/exceptions/${encodeURIComponent(id)}`),
  exceptionHistory: (id: string) => adminClient.get<BillingExceptionHistoryItem[]>(`/admin/billing/exceptions/${encodeURIComponent(id)}/history`),
  claimException: (id: string, rowVersion: number) =>
    adminClient.post<BillingExceptionView>(`/admin/billing/exceptions/${encodeURIComponent(id)}/claim`, { rowVersion }),
  addExceptionNote: (id: string, rowVersion: number, note: string) =>
    adminClient.post<BillingExceptionView>(`/admin/billing/exceptions/${encodeURIComponent(id)}/notes`, { rowVersion, note }),
  escalateException: (id: string, rowVersion: number, reason: string, escalatedTo: string | null) =>
    adminClient.post<BillingExceptionView>(`/admin/billing/exceptions/${encodeURIComponent(id)}/escalate`, { rowVersion, reason, escalatedTo }),
  exceptionObligations: (id: string) => adminClient.get<BillingExceptionObligations>(`/admin/billing/exceptions/${encodeURIComponent(id)}/obligations`),
  resolveException: (id: string, rowVersion: number, resolution: string, note: string, evidence?: ResolutionEvidence) =>
    adminClient.post<BillingExceptionView>(`/admin/billing/exceptions/${encodeURIComponent(id)}/resolve`, { rowVersion, resolution, note, ...(evidence ?? {}) }),
  replayException: (id: string, rowVersion: number) =>
    adminClient.post<{ exception: BillingExceptionView; eventResult: string }>(`/admin/billing/exceptions/${encodeURIComponent(id)}/replay`, { rowVersion }),
};
