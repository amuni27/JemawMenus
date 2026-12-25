// AGF-S2-54: an audit entry's action in plain words. Used by the Overview and the Audit log; the log also shows the exact code.

// Codes whose words, simply written out, would not say enough; every other code is written out as it is.
const WORDS: Record<string, string> = {
  ADMIN_LOGIN_SUCCEEDED: 'Admin signed in', ADMIN_LOGIN_FAILED: 'Failed admin sign-in', ADMIN_BOOTSTRAP_CREATED: 'First admin created', MONETIZATION_CONFIG_CHANGED: 'Monetization changed',
  MONETIZATION_CONFIG_CHANGE_REJECTED: 'Monetization change refused', OWNER_PLAN_REQUESTED: 'Plan requested by an owner', OWNER_PLAN_REQUEST_WITHDRAWN: 'Plan request withdrawn by the owner',
  OWNER_SUBSCRIPTION_ACTIVATED: 'Plan started by an owner', SUBSCRIPTION_CREATED: 'Subscription recorded', PUBLISH_DRY_RUN_SIGNED_OFF: 'Publishing gate report signed off',
  PLAN_PRICE_VERSION_CREATED: 'Price version added', PLAN_PRICE_ACTIVATED: 'Price activated', RESTAURANT_AD_ADMIN_REJECTED: 'Restaurant ad change refused', TRIAL_INTENT_RESOLVED: 'Waiting trial settled',
};
export function actionWords(code: string): string {
  if (WORDS[code]) return WORDS[code];
  const words = (code.startsWith('AD_') ? `AGAFARI_${code}` : code).replace(/_/g, ' ');
  return words.charAt(0) + words.slice(1).toLowerCase();
}
