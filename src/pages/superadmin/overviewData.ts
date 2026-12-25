import type { AdImpressions, AdminAuditItem, AdminBusiness, BillingExceptionSummary, PublishGateMarket, PublishGateSummary, TrialIntentOverview } from '../../api/adminApi';
import { modelName } from './adminFormat';

// AGF-S2-51: turns what the existing admin APIs return into the Overview's figures. No estimates: what isn't known is left out.

export const plural = (n: number, one: string, many: string) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
const MARKET: Record<PublishGateMarket, string> = { ET: 'Ethiopia', US: 'the United States' };

export type Series = { values: number[]; short: string[]; full: string[]; period: string };

/** Registered restaurants at the end of each of the last 12 months, in the reader's time zone. */
export function growth(list: AdminBusiness[], now = new Date()): Series & { newThisMonth: number; unknown: number } {
  const months = Array.from({ length: 12 }, (_, k) => new Date(now.getFullYear(), now.getMonth() - 11 + k, 1));
  const known = list.map((b) => (b.createdAt ? new Date(b.createdAt).getTime() : NaN)).filter((t) => !Number.isNaN(t));
  const values = months.map((m) => known.filter((t) => t < new Date(m.getFullYear(), m.getMonth() + 1, 1).getTime()).length);
  const full = months.map((m) => m.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }));
  return { values, short: months.map((m) => m.toLocaleDateString('en-US', { month: 'short' })), full: full.map((f, k) => (k === 11 ? `${f} (so far)` : f)),
    period: `${full[0]} to ${full[11]}`, newThisMonth: values[11] - values[10], unknown: list.length - known.length };
}

const isTrial = (b: AdminBusiness) => b.subscriptionStatus === 'TRIAL';
export const planCounts = (list: AdminBusiness[]) => ({ total: list.length, onPlan: list.filter((b) => b.planCode && !isTrial(b)).length, trial: list.filter(isTrial).length,
  none: list.filter((b) => !b.planCode && !isTrial(b)).length, grandfathered: list.filter((b) => b.grandfathered).length });

export type Bar = { name: string; sub?: string; value: number; gray?: boolean };
/** Every restaurant is in exactly one bar. */
export function planBars(list: AdminBusiness[]): Bar[] {
  const { trial, none, total } = planCounts(list);
  const on = (code: string) => list.filter((b) => b.planCode === code && !isTrial(b)).length;
  const bars: Bar[] = [{ name: 'Model 1', sub: 'active', value: on('MODEL_1') }, { name: 'Model 1', sub: 'trial', value: trial },
    ...['MODEL_2', 'MODEL_3', 'MODEL_4'].map((code) => ({ name: modelName(code), value: on(code) }))];
  const other = total - none - bars.reduce((sum, b) => sum + b.value, 0);
  return [...bars, ...(other > 0 ? [{ name: 'Other', value: other }] : []), { name: 'No plan', value: none, gray: true }];
}

const DAY = 86_400_000;
/** 30 days of deliveries. Days are the restaurants' own dates, so the last one can already be tomorrow in UTC. */
export function dailySeries(ads: AdImpressions['days'][], now = new Date()): Series & { total: number } {
  const served = new Map<string, number>();
  for (const { date, served: n } of ads.flat()) served.set(date, (served.get(date) ?? 0) + n);
  const end = [now.toISOString().slice(0, 10), ...served.keys()].reduce((a, b) => (a > b ? a : b));
  const days = Array.from({ length: 30 }, (_, k) => new Date(Date.parse(end) - (29 - k) * DAY));
  const text = (d: Date, month: 'long' | 'short') => d.toLocaleDateString('en-US', { month, day: 'numeric', timeZone: 'UTC', ...(month === 'long' ? { year: 'numeric' } : {}) });
  const values = days.map((d) => served.get(d.toISOString().slice(0, 10)) ?? 0);
  return { values, short: days.map((d) => text(d, 'short')), full: days.map((d, k) => text(d, 'long') + (k === 29 ? ' (so far)' : '')),
    period: `${text(days[0], 'long')} to ${text(days[29], 'long')}`, total: values.reduce((a, b) => a + b, 0) };
}

const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
export const daysOld = (iso: string, now = new Date()) => Math.max(0, Math.round((midnight(now) - midnight(new Date(iso))) / DAY));

export type Requests = { waiting: number; oldest: string | null };
export type AttentionItem = { label: string; tone: 'bad' | 'warn' | 'none'; title: string; text: string; to: string; link: string };
/** Only what applies, most urgent first; a source that isn't there (yet) adds nothing. */
export function attention(s: { exceptions?: BillingExceptionSummary; requests?: Requests; trials?: TrialIntentOverview; gate?: PublishGateSummary[]; endDates?: number }, now = new Date()): AttentionItem[] {
  const items: AttentionItem[] = [];
  const e = s.exceptions;
  if (e && e.unresolved > 0) {
    const split = `${e.open} open, ${e.escalated} escalated, ${e.autoHandling} handled automatically`;
    items.push({ to: 'exceptions', link: 'Review exceptions', ...(e.overdue > 0
      ? { label: 'Overdue', tone: 'bad' as const, title: plural(e.overdue, 'exception is overdue', 'exceptions are overdue'), text: `${e.unresolved} unresolved: ${split}` }
      : { label: 'Unresolved', tone: 'warn' as const, title: plural(e.unresolved, 'exception is unresolved', 'exceptions are unresolved'), text: split }) });
  }
  if (s.requests && s.requests.waiting > 0) {
    const old = s.requests.oldest ? daysOld(s.requests.oldest, now) : null;
    const age = old === null ? '' : old > 0 ? `${plural(old, 'day', 'days')} old` : '';
    items.push({ label: 'Waiting', tone: 'warn', title: plural(s.requests.waiting, 'plan request is waiting', 'plan requests are waiting'),
      text: age ? (s.requests.waiting === 1 ? `It is ${age}` : `The oldest is ${age}`) : old === 0 ? 'Requested today' : '', to: 'plan-requests', link: 'Review requests' });
  }
  if (s.trials && s.trials.needsAttention > 0) {
    items.push({ label: 'Retrying', tone: 'warn', title: plural(s.trials.needsAttention, "trial couldn't be started", "trials couldn't be started"), text: 'Agafari keeps retrying every day',
      to: 'monetization', link: 'See trials' });
  }
  const open = s.gate?.map((g) => ({ market: MARKET[g.market], n: g.counts.publishedWithoutPlan })) ?? [];
  const sum = open.reduce((a, g) => a + g.n, 0);
  if (sum > 0) {
    items.push({ label: 'Review', tone: 'none', title: plural(sum, 'restaurant has published menus without a plan', 'restaurants have published menus without a plan'),
      text: `${open.map((g) => `${g.n} in ${g.market}`).join(', ')}. The menus stay published`, to: 'publishing-gate', link: 'Open the report' });
  }
  if (s.endDates) { // AGF-S2-52
    items.push({ label: 'Review', tone: 'none', title: plural(s.endDates, 'manual subscription has a past or missing end date', 'manual subscriptions have a past or missing end date'),
      text: 'Check them before period-end processing is switched on', to: 'subscriptions?list=end-dates', link: 'Review end dates' });
  }
  return items;
}

export function signOffText(gate: PublishGateSummary[]): string {
  const valid = gate.filter((g) => g.latestSignOff?.valid);
  if (valid.length > 0) return valid.map((g) => MARKET[g.market].replace('the ', '')).join(', ');
  return gate.some((g) => g.latestSignOff) ? 'No longer valid' : 'None';
}
export const configText = (config: PublishGateSummary['config']) => !config ? 'Not configured'
  : `Setting ${config.setting.slice(-1)}: ${config.models.length === 1 ? 'Model' : 'Models'} ${config.models.map((m) => m.slice(-1)).join(', ')}`;

// Codes whose words, simply written out, would not say enough; every other code is written out as it is.
const WORDS: Record<string, string> = {
  ADMIN_LOGIN_FAILED: 'Failed admin sign-in', ADMIN_BOOTSTRAP_CREATED: 'First admin created', MONETIZATION_CONFIG_CHANGED: 'Monetization changed', MONETIZATION_CONFIG_CHANGE_REJECTED: 'Monetization change refused',
  OWNER_PLAN_REQUESTED: 'Plan requested by an owner', OWNER_PLAN_REQUEST_WITHDRAWN: 'Plan request withdrawn by the owner', OWNER_SUBSCRIPTION_ACTIVATED: 'Plan started by an owner',
  SUBSCRIPTION_CREATED: 'Subscription recorded', PUBLISH_DRY_RUN_SIGNED_OFF: 'Publishing gate report signed off', PLAN_PRICE_VERSION_CREATED: 'Price version added', PLAN_PRICE_ACTIVATED: 'Price activated',
  RESTAURANT_AD_ADMIN_REJECTED: 'Restaurant ad change refused', TRIAL_INTENT_RESOLVED: 'Waiting trial settled',
};
const actionWords = (code: string) => WORDS[code] ?? (code.startsWith('AD_') ? `Agafari ad ${code.slice(3)}` : code[0] + code.slice(1)).replace(/_/g, ' ').replace(/(?<=^.)(.*)$/, (rest) => rest.toLowerCase());

export type Names = { ads?: { id: string; title: string }[]; restaurantAds?: { id: string; title: string; businessName?: string }[] };
/** The latest five entries, without successful sign-ins. Entries hold ids, so only ads (whose lists are loaded) get a name. */
export function recentActivity(items: AdminAuditItem[], names: Names) {
  const about = (e: AdminAuditItem) => {
    const theirs = names.restaurantAds?.find((a) => a.id === e.targetId);
    if (theirs) return [theirs.title, theirs.businessName].filter(Boolean).join(', ');
    const ours = names.ads?.find((a) => a.id === e.targetId);
    if (ours) return ours.title;
    if (e.action === 'MONETIZATION_CONFIG_CHANGED') {
      const [to, from] = e.detail?.match(/SETTING_\d/g) ?? [];
      return to && from && to !== from ? `Setting ${from.slice(-1)} to Setting ${to.slice(-1)}` : to ? `Setting ${to.slice(-1)}` : '';
    }
    const plan = e.detail?.match(/\bMODEL_\d\b/)?.[0];
    return plan ? modelName(plan) : '';
  };
  return items.filter((e) => e.action !== 'ADMIN_LOGIN_SUCCEEDED').slice(0, 5).map((e) => ({ id: e.id, what: actionWords(e.action), about: about(e), at: e.occurredAt }));
}
