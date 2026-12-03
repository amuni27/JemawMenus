import type { BillingExceptionObligations, ResolutionEvidence } from '../../api/adminApi';

// AGF D-4 (register §107, §109, §111): the structured evidence a resolution needs for each open obligation. The backend
// decides; these checks mirror it so the Super Admin sees a precise message first. They check formats and the expected
// subscription only; they don't prove a refund or cancellation happened (verify in Stripe, per the runbook).

export type EvidenceState = Required<Record<keyof ResolutionEvidence, string>>;
export const EMPTY_EVIDENCE: EvidenceState = { stripeRefundRef: '', externalRefundMethod: '', externalRefundReference: '', stripeInvoiceRef: '', refundReason: '',
  stripeSubscriptionRef: '', cancelledAt: '', cancellationReason: '' };

const REFUND_ID = /^(re|pyr)_[A-Za-z0-9]{8,}$/;
const SUBSCRIPTION_ID = /^sub_[A-Za-z0-9]{8,}$/;
const INVOICE_ID = /^in_[A-Za-z0-9]{8,}$/;
const EXTERNAL_REFERENCE = /^[A-Za-z0-9][A-Za-z0-9 ._:/#-]{1,99}$/;
const STRIPE_LIKE = /^(re|pyr|sub|in|pi|ch|cs|cus|evt)_/;
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

export const REFUND_REASON_LABELS: Record<string, string> = {
  ATTRIBUTED_BY_REPLAY: 'Attributed by replay (a verified charge is now recorded)',
  CHARGE_CONFIRMED_VALID: 'Charge confirmed valid (P-R4 hold reviewed)',
  REFUNDED_BY_AGAFARI: "Refunded by Agafari's own refund",
};
export const CANCELLATION_REASON_LABELS: Record<string, string> = {
  SUBSCRIPTION_ALREADY_ENDED: 'The subscription had already ended',
  SUBSCRIPTION_NOT_FOUND: 'No subscription was found',
  CANCELLATION_NOT_PERMITTED: 'Cancelling is not permitted (safety check)',
};

export const needsSubscriptionFor = (o: BillingExceptionObligations, reason: string) =>
  reason === 'SUBSCRIPTION_ALREADY_ENDED' || (reason === 'CANCELLATION_NOT_PERMITTED' && !!o.expectedSubscription);

export const hasObligations = (o: BillingExceptionObligations | null) => !!o && (o.refund !== 'NONE' || o.cancellation !== 'NONE');

/** The first problem with the evidence for this resolution, or null. */
export function evidenceProblem(o: BillingExceptionObligations, resolution: string, e: EvidenceState): string | null {
  if (o.refundInProgress) return 'A refund is still in progress. Resolve it once the refund has finished.';
  let external = false;
  if (o.refund !== 'NONE') {
    if (resolution === 'FUNDS_HANDLED_EXTERNALLY' && !e.refundReason) {
      if (o.refundEvidence === 'STRIPE_REFUND_ID') {
        if (!e.stripeRefundRef.trim()) return 'Give the Stripe refund id of the money returned.';
        if (!REFUND_ID.test(e.stripeRefundRef.trim())) return 'A Stripe refund id starts with re_ or pyr_ (a subscription id is not a refund).';
      } else {
        if (!e.externalRefundMethod) return 'Choose how the money was returned.';
        const ref = e.externalRefundReference.trim();
        if (STRIPE_LIKE.test(ref)) return "Use the bank or provider's own reference: not a Stripe id.";
        if (!EXTERNAL_REFERENCE.test(ref)) return 'Give the bank or provider reference of the refund (2–100 characters).';
      }
      external = true;
    } else {
      if (o.allowedRefundReasons.length === 0) return 'The refund is due: it can only be resolved with the refund evidence.';
      if (!e.refundReason) return 'Choose why no refund is owed.';
      if (e.refundReason === 'CHARGE_CONFIRMED_VALID') {
        if (!INVOICE_ID.test(e.stripeInvoiceRef.trim())) return "Give the held charge's Stripe invoice id (in_…).";
        if (o.expectedInvoice && e.stripeInvoiceRef.trim() !== o.expectedInvoice) return `Not the held charge's invoice (${o.expectedInvoice}).`;
      }
    }
  }
  if (o.cancellation !== 'NONE') {
    const sub = e.stripeSubscriptionRef.trim();
    if (!e.cancellationReason) {
      if (!o.cancellationEvidenceAllowed) return 'Choose why no cancellation was made: cancelling is not permitted here.';
      if (resolution !== 'FUNDS_HANDLED_EXTERNALLY') return 'Choose why no cancellation was made.';
      if (!SUBSCRIPTION_ID.test(sub)) return 'Give the cancelled Stripe subscription id (sub_…).';
      if (o.expectedSubscription && sub !== o.expectedSubscription) return `Not the subscription this exception concerns (${o.expectedSubscription}).`;
      if (!ISO_TIME.test(e.cancelledAt.trim())) return 'Give when it was cancelled (ISO time, for example 2026-11-28T10:15:00Z).';
      external = true;
    } else if (needsSubscriptionFor(o, e.cancellationReason)) {
      if (!SUBSCRIPTION_ID.test(sub)) return 'Give the Stripe subscription id you checked (sub_…).';
      if (o.expectedSubscription && sub !== o.expectedSubscription) return `Not the subscription this exception concerns (${o.expectedSubscription}).`;
    }
  }
  if (external && resolution !== 'FUNDS_HANDLED_EXTERNALLY') return 'Something was done in Stripe or at the bank: choose Funds handled outside Agafari.';
  if (!external && resolution === 'FUNDS_HANDLED_EXTERNALLY') return 'Nothing was done: choose No action required with its reason.';
  return null;
}

/** Only the fields that apply, trimmed. */
export function evidencePayload(o: BillingExceptionObligations, resolution: string, e: EvidenceState): ResolutionEvidence {
  const out: ResolutionEvidence = {};
  if (o.refund !== 'NONE') {
    if (resolution === 'FUNDS_HANDLED_EXTERNALLY' && !e.refundReason) {
      if (o.refundEvidence === 'STRIPE_REFUND_ID') out.stripeRefundRef = e.stripeRefundRef.trim();
      else { out.externalRefundMethod = e.externalRefundMethod; out.externalRefundReference = e.externalRefundReference.trim(); }
    } else if (e.refundReason) {
      out.refundReason = e.refundReason;
      if (e.refundReason === 'CHARGE_CONFIRMED_VALID') out.stripeInvoiceRef = e.stripeInvoiceRef.trim();
    }
  }
  if (o.cancellation !== 'NONE') {
    if (e.cancellationReason) {
      out.cancellationReason = e.cancellationReason;
      if (e.stripeSubscriptionRef.trim()) out.stripeSubscriptionRef = e.stripeSubscriptionRef.trim();
    } else {
      out.stripeSubscriptionRef = e.stripeSubscriptionRef.trim();
      out.cancelledAt = e.cancelledAt.trim();
    }
  }
  return out;
}

